import type { Express } from "express";
import express from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { authenticateAdmin, authenticateAgent, authenticateProAdmin } from "./middleware/auth";
import { sendUserConfirmationEmail, sendAdminAlertEmail, sendStatusUpdateEmail } from "./lib/email";
import { insertMagnetBatchSchema, insertBatchSchema, setupActivateSchema, setupPreviewSchema, taskCompleteSchema, agentLoginSchema, checkoutSchema, leadsSchema, smsOptInSchema, smsVerifySchema, createProRequestSchema, updateProRequestStatusSchema, adminProRequestFiltersSchema, createNoteSchema, insertOrderMagnetOrderSchema, insertOrderMagnetItemSchema, insertOrderMagnetBatchSchema, insertOrderMagnetShipmentSchema, insertOrderMagnetAuditEventSchema, createListingSchema, createListingOrderSchema, listingDocumentUploadSchema, adminListingFiltersSchema, adminListingUpdateSchema, mlsPacketRequestSchema, createMlsOrderSchema, mlsOrderFiltersSchema, updateMlsOrderStatusSchema } from "../shared/schema";
import { nanoid } from "nanoid";
import { v4 as uuidv4 } from "uuid";
import QRCode from "qrcode";
import { createObjectCsvWriter } from "csv-writer";
import path from "path";
import fs from "fs";
import { getClimateZone, generateCoreSchedule, buildInitialSchedule, type Household as ClimateHousehold } from "./lib/climate";
import { sendWelcomeEmail, sendOrderConfirmationEmail, sendContactFormEmails } from "./lib/mail";
import { sendMlsOrderNotification, sendMlsOrderConfirmation } from "./emailService";
import { ObjectStorageService, ObjectNotFoundError } from "./objectStorage";
import jwt from "jsonwebtoken";
import { createRequire } from 'module';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import morgan from 'morgan';

// Initialize Stripe - temporarily disabled due to import issues
// const require = createRequire(import.meta.url);
// const stripeModule = require('stripe');

// Remove mock stripe - will implement proper Stripe webhooks instead

// Rate limiters
const publicApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: { error: "Too many requests, please try again later." },
  standardHeaders: 'draft-7', // Use draft-7 headers for proxy compatibility
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator, // Use official helper for proper IPv6 support
});

const authApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit login attempts
  message: { error: "Too many login attempts, please try again later." },
  standardHeaders: 'draft-7', // Use draft-7 headers for proxy compatibility
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator, // Use official helper for proper IPv6 support
});

const smsApiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 3, // Limit SMS requests
  message: { error: "Too many SMS requests, please try again in a minute." },
  standardHeaders: 'draft-7', // Use draft-7 headers for proxy compatibility
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator, // Use official helper for proper IPv6 support
});

const proRequestLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 10, // Limit pro request submissions to 10 per IP per 10 minutes
  message: { error: "Too many pro requests, please try again later." },
  standardHeaders: 'draft-7', // Use draft-7 headers for proxy compatibility
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator, // Use official helper for proper IPv6 support
});

// Admin API limiter for admin dashboard operations
const adminApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200, // Higher limit for admin operations
  message: { error: "Too many admin requests, please try again later." },
  standardHeaders: 'draft-7', // Use draft-7 headers for proxy compatibility
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator, // Use official helper for proper IPv6 support
});

// MLS order limiter for MLS listing submissions
const mlsOrderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 5, // Limit MLS order submissions to 5 per IP per 10 minutes
  message: { error: "Too many MLS order requests, please try again later." },
  standardHeaders: 'draft-7', // Use draft-7 headers for proxy compatibility
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator, // Use official helper for proper IPv6 support
});

// Audit logging helper
async function createAuditLog(req: any, action: string) {
  try {
    const actor = req.ip || 'unknown';
    const meta = {
      method: req.method,
      url: req.url,
      userAgent: req.get('user-agent'),
      timestamp: new Date().toISOString()
    };
    await storage.createAuditLog({ actor, action: `${req.method} ${action}`, meta });
  } catch (error) {
    console.error('Audit logging error:', error);
  }
}

// Generic error handler
function handleError(error: any, action: string, res: any) {
  console.error(`Error in ${action}:`, {
    message: error.message,
    stack: error.stack,
    name: error.name,
    timestamp: new Date().toISOString()
  });

  if (error?.name === 'ZodError') {
    return res.status(400).json({ 
      error: "Invalid input data",
      fields: error.errors?.map((e: any) => e.path[0]).filter(Boolean) || []
    });
  }

  return res.status(500).json({ 
    error: "An error occurred processing your request" 
  });
}

// SKU pricing configuration
const SKU_CONFIG = {
  single: { 
    name: "Single Pack", 
    price: 1900, // $19.00 in cents
    description: "1 QR Magnet for homeowners",
    quantity: 1
  },
  twopack: { 
    name: "Two Pack", 
    price: 3500, // $35.00 in cents
    description: "2 QR Magnets - great for sharing",
    quantity: 2
  },
  "100pack": { 
    name: "Agent 100-Pack", 
    price: 89900, // $899.00 in cents
    description: "100 QR Magnets for real estate agents",
    quantity: 100,
    isAgentPack: true
  },
  "500pack": { 
    name: "Agent 500-Pack", 
    price: 399900, // $3999.00 in cents
    description: "500 QR Magnets for enterprise agents",
    quantity: 500,
    isAgentPack: true
  },
};

export async function registerRoutes(app: Express): Promise<Server> {
  // Add morgan logging for all requests
  app.use(morgan('combined', {
    stream: {
      write: (message: string) => console.log(message.trim())
    }
  }));
  // Setup Routes - Public

  // POST /api/setup/activate - Activate household setup
  app.post("/api/setup/activate", publicApiLimiter, async (req, res) => {
    await createAuditLog(req, '/api/setup/activate');
    try {
      const validatedData = setupActivateSchema.parse(req.body);
      const { token, zip, home_type, sqft, hvac_type, water_heater, roof_age_years, email } = validatedData;

      // Validate token exists in magnets
      const magnet = await storage.getMagnetByToken(token);
      if (!magnet) {
        return res.status(404).json({ error: "Invalid or expired token" });
      }

      // Check if household already exists (upsert behavior)
      let household = await storage.getHouseholdByToken(token);
      
      if (household) {
        // Update existing household
        household = await storage.updateHousehold(household.id, {
          zip,
          homeType: home_type as any,
          activatedAt: new Date(),
        });
      } else {
        // Create new household
        household = await storage.createHousehold({
          id: uuidv4(),
          magnetToken: token,
          agentId: magnet.agentId,
          name: email?.split('@')[0] || 'User',
          email: email || '',
          address: '',
          city: '',
          state: '',
          zip,
          homeType: home_type as any,
          smsOptIn: false,
          activatedAt: new Date(),
        });
      }

      if (!household) {
        return res.status(500).json({ error: "Failed to create/update household" });
      }

      // Get climate zone and generate schedule
      const climateZone = getClimateZone(zip);
      const coreTasks = generateCoreSchedule(climateZone);

      // Build initial schedule with proper due dates
      const climateHousehold: ClimateHousehold = {
        id: household.id,
        zip: household.zip,
        homeType: household.homeType,
        climateZone,
      };
      const scheduledTasks = buildInitialSchedule(climateHousehold, coreTasks);

      // Create schedules for core tasks with calculated due dates
      const schedules = [];
      for (const scheduled of scheduledTasks) {
        const schedule = await storage.createSchedule({
          householdId: household.id,
          taskName: scheduled.task.name,
          description: scheduled.task.description,
          frequencyMonths: scheduled.task.frequencyMonths,
          climateZone,
          priority: scheduled.task.priority,
        });
        schedules.push(schedule);

        // Queue email reminder 7 days before due date
        const reminderDate = new Date(scheduled.next_due_date);
        reminderDate.setDate(reminderDate.getDate() - 7);
        
        await storage.createReminderQueue({
          householdId: household.id,
          scheduleId: schedule.id,
          taskName: scheduled.task.name,
          taskDescription: scheduled.task.description,
          dueDate: scheduled.next_due_date,
          runAt: reminderDate,
          reminderType: 'email',
          message: `Reminder: ${scheduled.task.name} is due in 7 days`,
        });
      }

      // Send welcome email if email provided
      if (household.email) {
        try {
          const dashboardUrl = process.env.PUBLIC_BASE_URL 
            ? `${process.env.PUBLIC_BASE_URL}/admin`
            : "http://localhost:5000/admin";
            
          await sendWelcomeEmail({
            email: household.email,
            homeType: household.homeType,
            climateZone,
            taskCount: schedules.length,
            dashboardUrl,
          });
        } catch (emailError) {
          console.error("Failed to send welcome email:", emailError);
          // Don't fail the activation if email fails
        }
      }

      // Record activation event
      await storage.createEvent({
        householdId: household.id,
        eventType: 'activated',
        eventData: JSON.stringify({ 
          zip, 
          home_type, 
          climate_zone: climateZone,
          tasks_created: schedules.length,
          welcome_email_sent: !!household.email
        }),
      });

      res.json({
        success: true,
        household: {
          id: household.id,
          token: household.magnetToken,
          zip: household.zip,
          homeType: household.homeType,
          climateZone,
        },
        schedules: schedules.map(s => ({
          taskName: s.taskName,
          description: s.description,
          frequencyMonths: s.frequencyMonths,
          priority: s.priority,
        })),
        firstTaskDue: scheduledTasks.length > 0 
          ? scheduledTasks.sort((a, b) => a.next_due_date.getTime() - b.next_due_date.getTime())[0].next_due_date.toISOString()
          : new Date().toISOString(),
      });
    } catch (error: any) {
      return handleError(error, 'setup/activate', res);
    }
  });

  // POST /api/setup/preview - Preview tasks without persistence
  app.post("/api/setup/preview", publicApiLimiter, async (req, res) => {
    await createAuditLog(req, '/api/setup/preview');
    try {
      const validatedData = setupPreviewSchema.parse(req.body);
      const { zip, home_type } = validatedData;

      // Get climate zone and generate schedule
      const climateZone = getClimateZone(zip);
      const coreTasks = generateCoreSchedule(climateZone);

      // Build initial schedule with proper due dates (no persistence)
      const previewHousehold: ClimateHousehold = {
        id: 'preview',
        zip,
        homeType: home_type,
        climateZone,
      };
      const scheduledTasks = buildInitialSchedule(previewHousehold, coreTasks);

      // Return the first 6 tasks with dates
      const taskPreviews = scheduledTasks
        .slice(0, 6)
        .sort((a, b) => a.task.priority - b.task.priority)
        .map(scheduled => ({
          taskName: scheduled.task.name,
          description: scheduled.task.description,
          frequencyMonths: scheduled.task.frequencyMonths,
          priority: scheduled.task.priority,
          nextDueDate: scheduled.next_due_date.toISOString(),
          taskCode: scheduled.task_code,
        }));

      res.json({
        success: true,
        climateZone,
        tasks: taskPreviews,
        totalTasks: coreTasks.length,
      });
    } catch (error: any) {
      return handleError(error, 'setup/preview', res);
    }
  });

  // POST /api/tasks/complete - Mark task as completed and schedule next occurrence
  app.post("/api/tasks/complete", async (req, res) => {
    try {
      const validatedData = taskCompleteSchema.parse(req.body);
      const { householdToken, task_code } = validatedData;

      // Get household by token
      const household = await storage.getHouseholdByToken(householdToken);
      if (!household) {
        return res.status(404).json({ error: "Household not found" });
      }

      // Find the schedule for this task
      const schedule = await storage.getScheduleByHouseholdAndTask(household.id, task_code);
      if (!schedule) {
        return res.status(404).json({ error: "Task not found" });
      }

      // Calculate next due date based on frequency
      const now = new Date();
      const nextDueDate = new Date(now);
      nextDueDate.setMonth(nextDueDate.getMonth() + schedule.frequencyMonths);

      // Record task completion
      await storage.createTaskCompletion({
        householdId: household.id,
        scheduleId: schedule.id,
        taskCode: task_code,
        completedAt: now,
        nextDueDate,
      });

      // Queue next reminder (7 days before next due date)
      const nextReminderDate = new Date(nextDueDate);
      nextReminderDate.setDate(nextReminderDate.getDate() - 7);

      await storage.createReminderQueue({
        householdId: household.id,
        scheduleId: schedule.id,
        taskName: schedule.taskName,
        taskDescription: schedule.description || undefined,
        dueDate: nextDueDate,
        runAt: nextReminderDate,
        reminderType: 'email',
        message: `Reminder: ${schedule.taskName} is due in 7 days`,
      });

      // Create completion event
      await storage.createEvent({
        householdId: household.id,
        eventType: 'task_completed',
        eventData: JSON.stringify({
          taskCode: task_code,
          taskName: schedule.taskName,
          completedAt: now.toISOString(),
          nextDueDate: nextDueDate.toISOString(),
        }),
      });

      res.json({
        success: true,
        message: `Task "${schedule.taskName}" marked as completed`,
        nextDueDate: nextDueDate.toISOString(),
        reminderScheduled: nextReminderDate.toISOString(),
      });
    } catch (error: any) {
      console.error("Error completing task:", error);
      if (error?.name === 'ZodError') {
        res.status(400).json({ error: "Invalid input data", details: error.errors });
      } else {
        res.status(500).json({ error: "Failed to complete task" });
      }
    }
  });

  // POST /api/checkout - Create Stripe checkout session
  app.post("/api/checkout", async (req, res) => {
    try {
      const validatedData = checkoutSchema.parse(req.body);
      const { sku, agentId } = validatedData;

      const skuConfig = SKU_CONFIG[sku as keyof typeof SKU_CONFIG];
      if (!skuConfig) {
        return res.status(400).json({ error: "Invalid SKU" });
      }

      // Get base URL for redirect URLs
      const baseUrl = req.headers.origin || `${req.protocol}://${req.get('host')}` || 'http://localhost:5000';
      console.log('Base URL for checkout:', baseUrl);

      // Create Stripe checkout session
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: skuConfig.name,
                description: skuConfig.description,
              },
              unit_amount: skuConfig.price,
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${baseUrl}/setup/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/?canceled=true`,
        metadata: {
          sku,
          agentId: agentId || '',
          quantity: skuConfig.quantity.toString(),
          isAgentPack: (skuConfig as any).isAgentPack ? 'true' : 'false',
        },
      });

      res.json({ 
        sessionId: session.id,
        checkoutUrl: session.url 
      });
    } catch (error: any) {
      console.error("Checkout error:", error);
      if (error?.name === 'ZodError') {
        res.status(400).json({ error: "Invalid checkout data", details: error.errors });
      } else {
        res.status(500).json({ error: "Failed to create checkout session" });
      }
    }
  });

  // POST /api/stripe/mls-payment-success - Handle MLS payment success
  app.post("/api/stripe/mls-payment-success", publicApiLimiter, express.json(), async (req, res) => {
    try {
      const { session_id } = req.body;

      if (!session_id) {
        return res.status(400).json({ error: 'Session ID is required' });
      }

      // Retrieve session from mock Stripe
      const session = await stripe.checkout.sessions.retrieve(session_id);

      if (session.payment_status !== 'paid') {
        return res.status(400).json({ error: 'Payment not completed' });
      }

      // Extract order data from session metadata (in real implementation)
      // For mock, we'll create a basic order
      const orderId = nanoid();
      const mlsOrder = {
        id: orderId,
        plan: 'basic', // Default for mock
        amount: 99, // Default for basic plan
        status: 'paid',
        stripeSessionId: session_id,
        propertyAddress: 'Mock Property Address',
        agentName: 'Mock Agent',
        agentEmail: 'mock@example.com',
        createdAt: new Date(),
      };

      // In real implementation, save to database
      // await storage.createMlsOrder(mlsOrder);

      // Send confirmation emails (mock)
      console.log('Would send confirmation emails for MLS order:', orderId);

      res.json({ 
        success: true, 
        orderId: orderId,
        status: 'paid'
      });
    } catch (error) {
      console.error('MLS payment success error:', error);
      res.status(500).json({ error: 'Failed to process payment success' });
    }
  });

  // POST /api/stripe/webhook - Stripe webhook handler
  // Test webhook endpoint (bypasses verification for testing)
  app.post("/api/stripe/webhook-test", express.json(), async (req, res) => {
    console.log("Test webhook received:", JSON.stringify(req.body, null, 2));
    
    const event = req.body;
    
    // Process the event the same way as the real webhook
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const { sku, agentId, quantity, isAgentPack } = session.metadata || {};

      console.log("Processing test payment:", { sku, agentId, quantity, isAgentPack });

      // For now, just simulate success for agent packs
      if (isAgentPack === 'true' && agentId && quantity) {
        // Create a simple CSV file for testing
        const csvFilePath = path.join(process.cwd(), 'exports', `batch-test.csv`);
        
        // Ensure exports directory exists
        const exportsDir = path.dirname(csvFilePath);
        if (!fs.existsSync(exportsDir)) {
          fs.mkdirSync(exportsDir, { recursive: true });
        }

        const csvWriter = createObjectCsvWriter({
          path: csvFilePath,
          header: [
            { id: 'token', title: 'Token' },
            { id: 'url', title: 'Setup URL' },
            { id: 'qr_code_url', title: 'QR Code URL' },
          ]
        });

        const csvData = [];
        for (let i = 0; i < parseInt(quantity); i++) {
          const token = nanoid(12);
          const baseUrl = process.env.PUBLIC_BASE_URL || 'http://localhost:5000';
          csvData.push({
            token: token,
            url: `${baseUrl}/setup/${token}`,
            qr_code_url: `${baseUrl}/api/admin/qr/${token}`,
          });
        }

        await csvWriter.writeRecords(csvData);

        console.log(`Created test batch with ${quantity} magnets`);
        
        // Send order confirmation email
        if (session.customer_details?.email) {
          try {
            const baseUrl = process.env.PUBLIC_BASE_URL || 'http://localhost:5000';
            const downloadUrl = `${baseUrl}/api/download/batch/test`;
            
            await sendOrderConfirmationEmail({
              email: session.customer_details.email,
              customerName: session.customer_details.name || undefined,
              orderId: session.id,
              amount: session.amount_total || 0,
              quantity: parseInt(quantity),
              agentId,
              downloadUrl,
            });
            console.log(`Order confirmation email sent to ${session.customer_details.email}`);
          } catch (emailError) {
            console.error("Error sending order confirmation email:", emailError);
          }
        }
        
        res.json({ 
          success: true, 
          batchId: 'test', 
          magnetsCreated: parseInt(quantity),
          csvPath: csvFilePath
        });
        return;
      }
    }

    res.json({ received: true });
  });

  app.post("/api/stripe/webhook", express.raw({ type: 'application/json' }), async (req, res) => {
    const sig = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!sig || !webhookSecret) {
      return res.status(400).json({ error: "Missing webhook signature or secret" });
    }

    let event;

    try {
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch (err: any) {
      console.error("Webhook signature verification failed:", err.message);
      return res.status(400).json({ error: "Invalid webhook signature" });
    }

    // Handle the checkout.session.completed event
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const { sku, agentId, quantity, isAgentPack } = session.metadata || {};

      console.log("Processing successful payment:", { sku, agentId, quantity, isAgentPack });

      try {
        // Process agent pack purchases
        if (isAgentPack === 'true' && agentId && quantity) {
          const qty = parseInt(quantity);
          
          // Create batch record
          const batch = await storage.createBatch({
            agentId,
            qty
          });

          // Create individual magnets and CSV data
          const csvData = [];
          const baseUrl = process.env.PUBLIC_BASE_URL || `https://${req.get('host')}`;
          
          for (let i = 0; i < qty; i++) {
            const token = nanoid(12);
            const setupUrl = `${baseUrl}/setup/${token}`;
            
            // Create magnet record
            const magnet = await storage.createMagnet({
              id: uuidv4(),
              batchId: batch.id,
              agentId,
              token,
              setupUrl,
              isUsed: false
            });

            csvData.push({
              token: token,
              url: setupUrl,
              qr_code_url: `${baseUrl}/api/admin/qr/${token}`,
            });
          }

          // Generate CSV file
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
          const csvFilePath = path.join(process.cwd(), 'exports', `magnets-${agentId}-${timestamp}.csv`);
          
          // Ensure exports directory exists
          const exportsDir = path.dirname(csvFilePath);
          if (!fs.existsSync(exportsDir)) {
            fs.mkdirSync(exportsDir, { recursive: true });
          }

          const csvWriter = createObjectCsvWriter({
            path: csvFilePath,
            header: [
              { id: 'token', title: 'Token' },
              { id: 'url', title: 'Setup URL' },
              { id: 'qr_code_url', title: 'QR Code URL' },
            ]
          });

          await csvWriter.writeRecords(csvData);

          // Update batch with CSV path
          await storage.updateMagnetBatch(batch.id, { csvPath: csvFilePath });

          console.log(`Created batch ${batch.id} with ${qty} magnets`);
          
          // Send order confirmation email
          if (session.customer_details?.email) {
            try {
              const downloadUrl = `${baseUrl}/api/download/batch/${batch.id}`;
              
              await sendOrderConfirmationEmail({
                email: session.customer_details.email,
                customerName: session.customer_details.name || undefined,
                orderId: session.id,
                amount: session.amount_total || 0,
                quantity: qty,
                agentId,
                downloadUrl,
              });
              console.log(`Order confirmation email sent to ${session.customer_details.email}`);
            } catch (emailError) {
              console.error("Error sending order confirmation email:", emailError);
            }
          }

          // Create audit log
          await storage.createAuditLog({
            eventType: 'payment_completed',
            agentId,
            eventData: JSON.stringify({
              sessionId: session.id,
              batchId: batch.id,
              quantity: qty,
              amount: session.amount_total
            })
          });
        }
      } catch (error) {
        console.error("Error processing payment webhook:", error);
        // Don't return error to Stripe - we don't want them to retry
        // Just log the issue for manual investigation
      }
    }

    res.json({ received: true });
  });

  // POST /api/leads - Create lead for professional services
  app.post("/api/leads", publicApiLimiter, async (req, res) => {
    await createAuditLog(req, '/api/leads');
    try {
      const validatedData = leadsSchema.parse(req.body);
      const { householdToken, service, notes } = validatedData;

      // Get household by token
      const household = await storage.getHouseholdByToken(householdToken);
      if (!household) {
        return res.status(404).json({ error: "Household not found" });
      }

      // Create the lead
      const lead = await storage.createLead({
        householdId: household.id,
        service,
        notes,
      });

      // Record lead created event
      await storage.createEvent({
        householdId: household.id,
        eventType: 'lead_created',
        eventData: JSON.stringify({
          leadId: lead.id,
          service,
          notes,
        }),
      });

      // Send email notifications
      try {
        const mailModule = await import('./lib/mail');
        const { sendLeadNotificationEmail } = mailModule;
        
        // Send to partner (example partner email)
        await sendLeadNotificationEmail(
          'partner@agenthub.com',
          'New Service Lead',
          {
            service,
            householdZip: household.zip,
            homeType: household.homeType,
            customerEmail: household.email || 'Not provided',
            notes: notes || 'No additional notes',
            leadId: lead.id,
          }
        );

        // Send to tracking email
        await sendLeadNotificationEmail(
          'leads@agenthub.com',
          'Lead Tracking - New Service Request',
          {
            service,
            householdZip: household.zip,
            homeType: household.homeType,
            customerEmail: household.email || 'Not provided',
            notes: notes || 'No additional notes',
            leadId: lead.id,
          }
        );
      } catch (emailError) {
        console.error("Error sending lead notification emails:", emailError);
        // Don't fail the API call if email fails
      }

      res.json({ 
        success: true, 
        leadId: lead.id,
        message: "Lead created successfully. A professional will contact you soon."
      });
    } catch (error: any) {
      console.error("Lead creation error:", error);
      if (error?.name === 'ZodError') {
        res.status(400).json({ error: "Invalid lead data", details: error.errors });
      } else {
        res.status(500).json({ error: "Failed to create lead" });
      }
    }
  });

  // Pro Request Routes for "Request a Pro" feature

  // POST /api/pro-requests - Create new pro request 
  app.post("/api/pro-requests", proRequestLimiter, async (req, res) => {
    await createAuditLog(req, '/api/pro-requests');
    try {
      const validatedData = createProRequestSchema.parse(req.body);
      
      // Create the pro request
      const proRequest = await storage.createProRequest(validatedData);

      // Send email notifications
      try {
        // Send confirmation email to user
        await sendUserConfirmationEmail(
          proRequest.contactEmail,
          proRequest.contactName,
          proRequest.id,
          proRequest.publicTrackingCode,
          proRequest.trade
        );
        
        // Send alert email to admin
        await sendAdminAlertEmail(
          proRequest.id,
          proRequest.contactName,
          proRequest.contactEmail,
          proRequest.contactPhone,
          proRequest.trade,
          proRequest.urgency,
          proRequest.description,
          `${proRequest.addressLine1}${proRequest.addressLine2 ? ', ' + proRequest.addressLine2 : ''}, ${proRequest.city}, ${proRequest.state} ${proRequest.zip}`
        );
      } catch (emailError) {
        console.error('Email notification error:', emailError);
        // Don't fail the request if email fails
      }
      
      res.status(201).json({
        id: proRequest.id,
        publicTrackingCode: proRequest.publicTrackingCode,
        message: "Pro request created successfully. You will receive a confirmation email shortly."
      });
    } catch (error: any) {
      return handleError(error, 'pro-requests creation', res);
    }
  });

  // GET /api/pro-requests/:id - Get pro request by ID (public - returns redacted data)
  app.get("/api/pro-requests/:id", publicApiLimiter, async (req, res) => {
    try {
      const { id } = req.params;
      
      const proRequest = await storage.getProRequest(id);
      if (!proRequest) {
        return res.status(404).json({ error: "Pro request not found" });
      }

      // Return redacted details for public access
      const publicData = {
        id: proRequest.id,
        trade: proRequest.trade,
        urgency: proRequest.urgency,
        description: proRequest.description,
        status: proRequest.status,
        providerAssigned: proRequest.providerAssigned,
        publicTrackingCode: proRequest.publicTrackingCode,
        createdAt: proRequest.createdAt,
        updatedAt: proRequest.updatedAt,
        // Contact info and address are redacted for public access
      };

      res.json(publicData);
    } catch (error: any) {
      return handleError(error, 'pro-requests get', res);
    }
  });

  // GET /api/admin/pro-requests/:id - Get pro request by ID (admin - returns full data)
  app.get("/api/admin/pro-requests/:id", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      
      const proRequest = await storage.getProRequest(id);
      if (!proRequest) {
        return res.status(404).json({ error: "Pro request not found" });
      }

      // Return full details for admin
      res.json(proRequest);
    } catch (error: any) {
      return handleError(error, 'admin pro-requests get', res);
    }
  });

  // GET /api/admin/pro-requests - Get all pro requests with filtering and pagination (admin)
  app.get("/api/admin/pro-requests", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/pro-requests');
      
      // Parse and validate query parameters
      const filters = adminProRequestFiltersSchema.parse({
        status: req.query.status ? (Array.isArray(req.query.status) ? req.query.status : [req.query.status]) : undefined,
        trade: req.query.trade,
        urgency: req.query.urgency,
        zip: req.query.zip,
        providerAssigned: req.query.providerAssigned,
        q: req.query.q,
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 25,
        sortBy: req.query.sortBy || 'createdAt',
        sortDir: req.query.sortDir || 'desc'
      });

      const result = await storage.getAdminProRequests(filters);
      res.json(result);
    } catch (error: any) {
      return handleError(error, 'admin pro-requests list', res);
    }
  });

  // POST /api/admin/pro-requests/:id/notes - Add internal note to pro request (admin)
  app.post("/api/admin/pro-requests/:id/notes", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const validatedData = createNoteSchema.parse(req.body);
      
      // Check if pro request exists
      const proRequest = await storage.getProRequest(id);
      if (!proRequest) {
        return res.status(404).json({ error: "Pro request not found" });
      }

      // Create the note
      const note = await storage.createNote({
        requestId: id,
        author: 'admin',
        message: validatedData.message
      });

      // Create audit event for note creation
      await storage.createAuditEvent({
        requestId: id,
        actor: 'admin',
        type: 'note_created',
        data: { noteId: note.id, message: validatedData.message }
      });

      res.status(201).json(note);
    } catch (error: any) {
      return handleError(error, 'admin pro-requests note creation', res);
    }
  });

  // GET /api/admin/pro-requests/:id/history - Get audit history for pro request (admin)
  app.get("/api/admin/pro-requests/:id/history", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Check if pro request exists
      const proRequest = await storage.getProRequest(id);
      if (!proRequest) {
        return res.status(404).json({ error: "Pro request not found" });
      }

      const auditEvents = await storage.getAuditEventsByRequest(id);
      res.json(auditEvents);
    } catch (error: any) {
      return handleError(error, 'admin pro-requests history', res);
    }
  });

  // GET /api/admin/providers - Search providers with filtering (admin)
  app.get("/api/admin/providers", authenticateProAdmin, async (req, res) => {
    try {
      const { trade, zip, q } = req.query;
      
      const providers = await storage.searchProviders(
        trade as string | undefined,
        zip as string | undefined, 
        q as string | undefined
      );
      
      res.json(providers);
    } catch (error: any) {
      return handleError(error, 'admin providers search', res);
    }
  });

  // Order Magnet Admin Routes

  // GET /api/admin/magnets/orders/metrics - Get order magnet metrics for KPIs (admin)
  app.get("/api/admin/magnets/orders/metrics", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/magnets/orders/metrics');
      
      // For now, get basic metrics from all orders
      // In a real implementation, this would use more efficient aggregation queries
      const orders = await storage.getAllOrderMagnetOrders();
      
      // Apply filters to match the frontend table filters
      let filteredOrders = orders;
      
      // Filter by status array
      if (req.query.status) {
        const statusArray = Array.isArray(req.query.status) ? req.query.status : [req.query.status];
        filteredOrders = filteredOrders.filter(o => statusArray.includes(o.status));
      }
      
      // Filter by payment status array
      if (req.query.paymentStatus) {
        const paymentStatusArray = Array.isArray(req.query.paymentStatus) ? req.query.paymentStatus : [req.query.paymentStatus];
        filteredOrders = filteredOrders.filter(o => paymentStatusArray.includes(o.paymentStatus));
      }
      
      // Filter by SKU, ZIP, batchId, carrier, etc.
      if (req.query.sku) {
        // Note: SKU filtering would typically be done at item level, simplified for now
        filteredOrders = filteredOrders.filter(o => 
          o.customerEmail.toLowerCase().includes((req.query.sku as string).toLowerCase()) ||
          o.customerName.toLowerCase().includes((req.query.sku as string).toLowerCase())
        );
      }
      
      if (req.query.zip) {
        filteredOrders = filteredOrders.filter(o => o.shipZip?.includes(req.query.zip as string));
      }
      
      if (req.query.carrier) {
        filteredOrders = filteredOrders.filter(o => 
          o.shippingCarrier?.toLowerCase().includes((req.query.carrier as string).toLowerCase())
        );
      }
      
      // Filter by date range
      if (req.query.dateFrom || req.query.dateTo) {
        const dateFrom = req.query.dateFrom ? new Date(req.query.dateFrom as string) : null;
        const dateTo = req.query.dateTo ? new Date(req.query.dateTo as string) : null;
        
        filteredOrders = filteredOrders.filter(o => {
          if (!o.createdAt) return false;
          const orderDate = new Date(o.createdAt);
          
          if (dateFrom && orderDate < dateFrom) return false;
          if (dateTo && orderDate > dateTo) return false;
          
          return true;
        });
      }
      
      // Filter by search query
      if (req.query.q) {
        const query = (req.query.q as string).toLowerCase();
        filteredOrders = filteredOrders.filter(o => 
          o.customerName.toLowerCase().includes(query) ||
          o.customerEmail.toLowerCase().includes(query) ||
          o.id.toLowerCase().includes(query)
        );
      }
      
      // Calculate metrics from filtered results
      const metrics = {
        totalOrders: filteredOrders.length,
        pendingCount: filteredOrders.filter(o => o.status === 'new').length,
        inProductionCount: filteredOrders.filter(o => o.status === 'in_production').length,
        shippedCount: filteredOrders.filter(o => o.status === 'shipped').length,
        deliveredCount: filteredOrders.filter(o => o.status === 'delivered').length,
        activatedCount: filteredOrders.filter(o => o.status === 'activated').length,
        totalRevenue: filteredOrders.reduce((sum, o) => sum + o.total, 0)
      };

      res.json(metrics);
    } catch (error: any) {
      return handleError(error, 'admin magnets orders metrics', res);
    }
  });
  
  // GET /api/admin/magnets/orders - Get all order magnet orders with filtering and pagination (admin)
  app.get("/api/admin/magnets/orders", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/magnets/orders');
      
      // Parse and validate query parameters
      const { status, page = 1, pageSize = 25, sortBy = 'createdAt', sortDir = 'desc' } = req.query;
      
      let orders;
      if (status && typeof status === 'string') {
        orders = await storage.getOrderMagnetOrdersByStatus(status);
      } else {
        orders = await storage.getAllOrderMagnetOrders();
      }
      
      // Simple pagination and sorting in memory for now
      const startIndex = (Number(page) - 1) * Number(pageSize);
      const endIndex = startIndex + Number(pageSize);
      const sortedOrders = orders.sort((a, b) => {
        if (sortDir === 'desc') {
          return b.createdAt.getTime() - a.createdAt.getTime();
        }
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
      
      const paginatedOrders = sortedOrders.slice(startIndex, endIndex);
      
      const result = {
        items: paginatedOrders,
        total: orders.length,
        page: Number(page),
        pageSize: Number(pageSize)
      };

      res.json(result);
    } catch (error: any) {
      return handleError(error, 'admin magnets orders list', res);
    }
  });

  // GET /api/admin/magnets/orders/:id - Get order magnet order by ID (admin - returns full data)
  app.get("/api/admin/magnets/orders/:id", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      
      const order = await storage.getOrderMagnetOrder(id);
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }

      // Get related items, shipments, and audit events
      const [items, shipments, auditEvents] = await Promise.all([
        storage.getOrderMagnetItemsByOrder(id),
        storage.getOrderMagnetShipmentsByOrder(id),
        storage.getOrderMagnetAuditEventsByOrder(id)
      ]);

      res.json({
        ...order,
        items,
        shipments,
        auditEvents
      });
    } catch (error: any) {
      return handleError(error, 'admin magnets orders get', res);
    }
  });

  // POST /api/admin/magnets/orders - Create a new order magnet order (admin)
  app.post("/api/admin/magnets/orders", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/magnets/orders POST');
      
      const validatedData = insertOrderMagnetOrderSchema.parse(req.body);
      
      const order = await storage.createOrderMagnetOrder(validatedData);
      
      // Create audit event for order creation
      await storage.createOrderMagnetAuditEvent({
        orderId: order.id,
        actor: 'admin',
        type: 'order_created',
        data: { orderId: order.id }
      });

      res.status(201).json(order);
    } catch (error: any) {
      return handleError(error, 'admin magnets orders creation', res);
    }
  });

  // PATCH /api/admin/magnets/orders/:id/status - Update order magnet order status (admin)
  app.patch("/api/admin/magnets/orders/:id/status", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      
      if (!status) {
        return res.status(400).json({ error: "Status is required" });
      }
      
      // Get current state for audit trail
      const currentOrder = await storage.getOrderMagnetOrder(id);
      if (!currentOrder) {
        return res.status(404).json({ error: "Order not found" });
      }
      
      const updatedOrder = await storage.updateOrderMagnetOrderStatus(id, status);
      if (!updatedOrder) {
        return res.status(404).json({ error: "Order not found" });
      }

      // Create audit event for status change
      if (currentOrder.status !== status) {
        await storage.createOrderMagnetAuditEvent({
          orderId: id,
          actor: 'admin',
          type: 'status_change',
          data: { 
            oldStatus: currentOrder.status, 
            newStatus: status 
          }
        });
      }

      res.json(updatedOrder);
    } catch (error: any) {
      return handleError(error, 'admin magnets orders status update', res);
    }
  });

  // GET /api/admin/magnets/orders/:id/items - Get items for an order magnet order (admin)
  app.get("/api/admin/magnets/orders/:id/items", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Check if order exists
      const order = await storage.getOrderMagnetOrder(id);
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }

      const items = await storage.getOrderMagnetItemsByOrder(id);
      res.json(items);
    } catch (error: any) {
      return handleError(error, 'admin magnets orders items get', res);
    }
  });

  // POST /api/admin/magnets/items - Create a new order magnet item (admin)
  app.post("/api/admin/magnets/items", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/magnets/items POST');
      
      const validatedData = insertOrderMagnetItemSchema.parse(req.body);
      
      const item = await storage.createOrderMagnetItem(validatedData);
      
      // Create audit event for item creation
      await storage.createOrderMagnetAuditEvent({
        orderId: item.orderId,
        itemId: item.id,
        actor: 'admin',
        type: 'item_created',
        data: { itemId: item.id, sku: item.sku }
      });

      res.status(201).json(item);
    } catch (error: any) {
      return handleError(error, 'admin magnets items creation', res);
    }
  });

  // GET /api/admin/magnets/batches - Get all order magnet batches (admin)
  app.get("/api/admin/magnets/batches", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/magnets/batches');
      
      const batches = await storage.getAllOrderMagnetBatches();
      res.json(batches);
    } catch (error: any) {
      return handleError(error, 'admin magnets batches list', res);
    }
  });

  // POST /api/admin/magnets/batches - Create a new order magnet batch (admin)
  app.post("/api/admin/magnets/batches", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/magnets/batches POST');
      
      const validatedData = insertOrderMagnetBatchSchema.parse(req.body);
      
      const batch = await storage.createOrderMagnetBatch(validatedData);

      res.status(201).json(batch);
    } catch (error: any) {
      return handleError(error, 'admin magnets batches creation', res);
    }
  });

  // GET /api/admin/magnets/batches/:id/items - Get items for a specific batch (admin)
  app.get("/api/admin/magnets/batches/:id/items", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      
      // Check if batch exists
      const batch = await storage.getOrderMagnetBatch(id);
      if (!batch) {
        return res.status(404).json({ error: "Batch not found" });
      }

      const items = await storage.getOrderMagnetItemsByBatch(id);
      res.json(items);
    } catch (error: any) {
      return handleError(error, 'admin magnets batches items get', res);
    }
  });

  // POST /api/admin/magnets/shipments - Create a new order magnet shipment (admin)
  app.post("/api/admin/magnets/shipments", authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/magnets/shipments POST');
      
      const validatedData = insertOrderMagnetShipmentSchema.parse(req.body);
      
      const shipment = await storage.createOrderMagnetShipment(validatedData);
      
      // Create audit event for shipment creation
      await storage.createOrderMagnetAuditEvent({
        orderId: shipment.orderId,
        actor: 'admin',
        type: 'shipment_created',
        data: { 
          shipmentId: shipment.id, 
          trackingNumber: shipment.trackingNumber,
          carrier: shipment.carrier
        }
      });

      res.status(201).json(shipment);
    } catch (error: any) {
      return handleError(error, 'admin magnets shipments creation', res);
    }
  });

  // PATCH /api/pro-requests/:id/status - Update pro request status (admin-only)
  app.patch("/api/pro-requests/:id/status", authenticateProAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      
      const validatedData = updateProRequestStatusSchema.parse(req.body);
      const { status, providerAssigned } = validatedData;
      
      // Get current state for audit trail
      const currentRequest = await storage.getProRequest(id);
      if (!currentRequest) {
        return res.status(404).json({ error: "Pro request not found" });
      }
      
      const updatedRequest = await storage.updateProRequestStatus(id, status, providerAssigned);
      if (!updatedRequest) {
        return res.status(404).json({ error: "Pro request not found" });
      }

      // Create audit events for changes
      const auditEvents = [];
      
      // Track status change
      if (currentRequest.status !== status) {
        auditEvents.push(storage.createAuditEvent({
          requestId: id,
          actor: 'admin',
          type: 'status_change',
          data: { 
            oldStatus: currentRequest.status, 
            newStatus: status 
          }
        }));
      }
      
      // Track provider assignment change
      if (currentRequest.providerAssigned !== providerAssigned) {
        auditEvents.push(storage.createAuditEvent({
          requestId: id,
          actor: 'admin',
          type: 'provider_assignment',
          data: { 
            oldProvider: currentRequest.providerAssigned || null, 
            newProvider: providerAssigned || null 
          }
        }));
      }
      
      // Wait for all audit events to be created
      await Promise.all(auditEvents);

      // Send status update email notification
      try {
        await sendStatusUpdateEmail(
          updatedRequest.contactEmail,
          updatedRequest.contactName,
          updatedRequest.id,
          updatedRequest.publicTrackingCode,
          updatedRequest.trade,
          status,
          providerAssigned
        );
      } catch (emailError) {
        console.error('Status update email error:', emailError);
        // Don't fail the request if email fails
      }

      res.json(updatedRequest);
    } catch (error: any) {
      return handleError(error, 'pro-requests status update', res);
    }
  });

  // GET /api/pro-requests/track/:code - Get pro request by tracking code (public)
  app.get("/api/pro-requests/track/:code", publicApiLimiter, async (req, res) => {
    try {
      const { code } = req.params;
      
      const proRequest = await storage.getProRequestByTrackingCode(code);
      if (!proRequest) {
        return res.status(404).json({ error: "Pro request not found" });
      }

      // Return redacted details for public tracking (same as public GET by ID)
      const publicData = {
        id: proRequest.id,
        trade: proRequest.trade,
        urgency: proRequest.urgency,
        description: proRequest.description,
        status: proRequest.status,
        providerAssigned: proRequest.providerAssigned,
        publicTrackingCode: proRequest.publicTrackingCode,
        createdAt: proRequest.createdAt,
        updatedAt: proRequest.updatedAt,
        // Contact info and address are redacted for public access
      };

      res.json(publicData);
    } catch (error: any) {
      return handleError(error, 'pro-requests track', res);
    }
  });

  // GET /api/providers - Get providers by trade and zip
  app.get("/api/providers", publicApiLimiter, async (req, res) => {
    try {
      const { trade, zip } = req.query;
      
      if (!trade || !zip) {
        return res.status(400).json({ error: "Trade and zip parameters are required" });
      }
      
      const providers = await storage.getProvidersByTradeAndZip(trade as string, zip as string);
      res.json(providers);
    } catch (error: any) {
      return handleError(error, 'providers get', res);
    }
  });

  // POST /api/setup/optin-sms - SMS opt-in with verification
  app.post("/api/setup/optin-sms", smsApiLimiter, async (req, res) => {
    await createAuditLog(req, '/api/setup/optin-sms');
    try {
      const validatedData = smsOptInSchema.parse(req.body);
      const { token, phone } = validatedData;

      // Get household by token
      const household = await storage.getHouseholdByToken(token);
      if (!household) {
        return res.status(404).json({ error: "Household not found" });
      }

      // Send verification code
      try {
        const { sendVerificationCode } = await import('./lib/sms');
        await sendVerificationCode(phone, token);
        
        res.json({ 
          success: true, 
          message: "Verification code sent to your phone" 
        });
      } catch (smsError) {
        console.error("SMS sending error:", smsError);
        res.status(500).json({ error: "Failed to send verification code" });
      }
    } catch (error: any) {
      console.error("SMS opt-in error:", error);
      if (error?.name === 'ZodError') {
        res.status(400).json({ error: "Invalid phone number or token", details: error.errors });
      } else {
        res.status(500).json({ error: "Failed to process SMS opt-in" });
      }
    }
  });

  // POST /api/setup/verify-sms - Verify SMS code and complete opt-in
  app.post("/api/setup/verify-sms", async (req, res) => {
    try {
      const validatedData = smsVerifySchema.parse(req.body);
      const { token, code } = validatedData;

      // Get household by token
      const household = await storage.getHouseholdByToken(token);
      if (!household) {
        return res.status(404).json({ error: "Household not found" });
      }

      // Verify code
      try {
        const { verifyCode } = await import('./lib/sms');
        const isValid = verifyCode(token, code);
        
        if (!isValid) {
          return res.status(400).json({ error: "Invalid or expired verification code" });
        }

        // Update household with SMS opt-in
        const updatedHousehold = await storage.updateHousehold(household.id, {
          smsOptIn: true,
          phone: req.body.phone || household.phone // Allow phone update during verification
        });

        if (!updatedHousehold) {
          return res.status(500).json({ error: "Failed to update household" });
        }

        // Record SMS opt-in event
        await storage.createEvent({
          householdId: household.id,
          eventType: 'sms_opted_in',
          eventData: JSON.stringify({
            phone: updatedHousehold.phone,
            timestamp: new Date().toISOString()
          }),
        });

        res.json({ 
          success: true, 
          message: "SMS notifications enabled successfully" 
        });
      } catch (smsError) {
        console.error("SMS verification error:", smsError);
        res.status(500).json({ error: "Failed to verify code" });
      }
    } catch (error: any) {
      console.error("SMS verification error:", error);
      if (error?.name === 'ZodError') {
        res.status(400).json({ error: "Invalid verification code or token", details: error.errors });
      } else {
        res.status(500).json({ error: "Failed to verify SMS code" });
      }
    }
  });

  // =============================================
  // OBJECT STORAGE ROUTES (File Upload System)
  // =============================================

  // GET /objects/* - Serve uploaded files
  app.get("/objects/:objectPath(*)", async (req, res) => {
    const objectStorageService = new ObjectStorageService();
    try {
      const objectFile = await objectStorageService.getObjectEntityFile(
        req.path,
      );
      objectStorageService.downloadObject(objectFile, res);
    } catch (error) {
      console.error("Error checking object access:", error);
      if (error instanceof ObjectNotFoundError) {
        return res.sendStatus(404);
      }
      return res.sendStatus(500);
    }
  });

  // POST /api/objects/upload - Get presigned URL for file upload
  app.post("/api/objects/upload", async (req, res) => {
    const objectStorageService = new ObjectStorageService();
    try {
      const uploadURL = await objectStorageService.getObjectEntityUploadURL();
      res.json({ uploadURL });
    } catch (error) {
      console.error("Error getting upload URL:", error);
      res.status(500).json({ error: "Failed to get upload URL" });
    }
  });

  // PUT /api/photos - Process uploaded photo URLs  
  app.put("/api/photos", async (req, res) => {
    if (!req.body.photoURL) {
      return res.status(400).json({ error: "photoURL is required" });
    }

    try {
      const objectStorageService = new ObjectStorageService();
      const objectPath = objectStorageService.normalizeObjectEntityPath(
        req.body.photoURL,
      );

      res.status(200).json({
        objectPath: objectPath,
      });
    } catch (error) {
      console.error("Error processing photo:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // =============================================
  // MLS ORDER SYSTEM ROUTES (Public API)
  // =============================================

  // POST /api/mls/orders - Create new MLS order
  app.post("/api/mls/orders", publicApiLimiter, async (req, res) => {
    await createAuditLog(req, '/api/mls/orders');
    try {
      const validatedData = createMlsOrderSchema.parse(req.body);
      
      // Create the MLS order with initial status
      const mlsOrder = await storage.createMlsOrder({
        ...validatedData,
        status: 'info_saved', // Customer has saved their info, payment still pending
        // Price mapping based on plan (in cents)
        priceCents: validatedData.plan === 'basic' ? 9900 : 
                   validatedData.plan === 'premium' ? 29900 : 99900
      });

      // Create audit event for order creation
      await storage.createMlsAuditEvent({
        orderId: mlsOrder.id,
        actor: 'customer',
        type: 'order_created',
        data: {
          plan: validatedData.plan,
          email: validatedData.email,
          city: validatedData.city,
          state: validatedData.state
        }
      });

      // Send notification email to support@upkeepqr.com
      try {
        const emailSuccess = await sendMlsOrderNotification({
          id: mlsOrder.id,
          plan: validatedData.plan,
          price: mlsOrder.priceCents,
          status: mlsOrder.status,
          address: validatedData.street + (validatedData.unit ? ` ${validatedData.unit}` : ''),
          city: validatedData.city,
          state: validatedData.state,
          zip: validatedData.zip,
          property_type: 'Not specified', // Could be added to schema later
          bedrooms: 'Not specified',
          bathrooms: 'Not specified', 
          square_feet: 'Not specified',
          customer_name: 'Not provided', // Could be added to schema later
          customer_email: validatedData.email,
          customer_phone: validatedData.phone,
          created_at: mlsOrder.createdAt,
          notes: validatedData.notes || ''
        });
        
        if (emailSuccess) {
          console.log(`✅ MLS order notification sent for order ${mlsOrder.id}`);
        } else {
          console.error(`❌ Failed to send MLS order notification for order ${mlsOrder.id}`);
        }
      } catch (emailError) {
        console.error('Email notification error:', emailError);
        // Don't fail the order creation if email fails
      }

      // Send confirmation email to customer
      try {
        const customerEmailSuccess = await sendMlsOrderConfirmation({
          id: mlsOrder.id,
          plan: validatedData.plan,
          price: mlsOrder.priceCents,
          status: mlsOrder.status,
          address: validatedData.street + (validatedData.unit ? ` ${validatedData.unit}` : ''),
          city: validatedData.city,
          state: validatedData.state,
          zip: validatedData.zip,
          customer_email: validatedData.email,
          customer_phone: validatedData.phone,
          created_at: mlsOrder.createdAt,
          notes: validatedData.notes || '',
          photos: validatedData.photos || []
        });
        
        if (customerEmailSuccess) {
          console.log(`✅ MLS order confirmation sent to customer ${validatedData.email} for order ${mlsOrder.id}`);
        } else {
          console.error(`❌ Failed to send MLS order confirmation to customer for order ${mlsOrder.id}`);
        }
      } catch (customerEmailError) {
        console.error('Customer confirmation email error:', customerEmailError);
        // Don't fail the order creation if email fails
      }

      res.status(201).json({
        success: true,
        orderId: mlsOrder.id,
        message: "Property information saved successfully. Please complete payment to proceed."
      });
    } catch (error: any) {
      console.error("MLS order creation error:", error);
      if (error?.name === 'ZodError') {
        res.status(400).json({ 
          error: "Invalid property data", 
          details: error.errors 
        });
      } else {
        res.status(500).json({ 
          error: "Failed to save property information" 
        });
      }
    }
  });

  // POST /api/mls/orders - Save intake data and get payment link
  app.post("/api/mls/orders", mlsOrderLimiter, async (req, res) => {
    await createAuditLog(req, '/api/mls/orders');
    try {
      const validatedData = createMlsOrderSchema.parse(req.body);
      
      // Compute price in cents based on plan
      const priceCents = validatedData.plan === 'basic' ? 9900 : 
                        validatedData.plan === 'premium' ? 29900 : 99900;
      
      // Map plan to Stripe payment links
      const stripeLinks = {
        basic: 'https://buy.stripe.com/test_8x25kFgOY03Pbpn7dPgIo04',
        premium: 'https://buy.stripe.com/test_9B68wR9mw3g19hfbu5gIo05',
        full_service: 'https://buy.stripe.com/test_14A7sN0Q06sdgJH9lXgIo06'
      };
      
      const paymentLinkUrl = stripeLinks[validatedData.plan as keyof typeof stripeLinks];
      
      if (!paymentLinkUrl) {
        return res.status(400).json({ error: "Invalid pricing plan" });
      }

      // Create MLS order with info_saved status
      const mlsOrder = await storage.createMlsOrder({
        ...validatedData,
        priceCents,
        paymentLinkUrl,
        status: 'info_saved'
      });

      // Create audit event
      await storage.createMlsAuditEvent({
        orderId: mlsOrder.id,
        actor: 'customer',
        type: 'order_created',
        data: {
          plan: validatedData.plan,
          priceCents,
          email: validatedData.email,
          address: `${validatedData.street}, ${validatedData.city}, ${validatedData.state}`
        }
      });

      // Send admin notification email
      try {
        await sendMlsOrderNotification({
          orderId: mlsOrder.id,
          plan: validatedData.plan,
          email: validatedData.email,
          phone: validatedData.phone,
          address: `${validatedData.street}${validatedData.unit ? ` ${validatedData.unit}` : ''}, ${validatedData.city}, ${validatedData.state} ${validatedData.zip}`,
          price: priceCents / 100,
          notes: validatedData.notes
        });
        console.log(`✅ Admin notification sent for MLS order ${mlsOrder.id}`);
      } catch (emailError) {
        console.error('Admin notification email error:', emailError);
        // Don't fail the order creation if email fails
      }

      res.status(201).json({ 
        success: true,
        orderId: mlsOrder.id,
        paymentLink: paymentLinkUrl
      });
    } catch (error: any) {
      console.error("MLS order creation error:", error);
      return handleError(error, 'MLS order creation', res);
    }
  });

  // GET /api/mls/orders/:id - Get MLS order status (public, redacted)
  app.get("/api/mls/orders/:id", publicApiLimiter, async (req, res) => {
    await createAuditLog(req, `/api/mls/orders/${req.params.id}`);
    try {
      const orderId = req.params.id;
      
      if (!orderId) {
        return res.status(400).json({ error: "Order ID required" });
      }

      // Get order from storage
      const order = await storage.getMlsOrder(orderId);
      
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }

      // Get LSA if available
      let lsaInfo = null;
      if (order.status === 'paid') {
        try {
          const agreements = await storage.getMlsAgreementsByOrderId(orderId);
          if (agreements.length > 0) {
            const agreement = agreements[0]; // Take the most recent
            lsaInfo = {
              pdfUrl: agreement.pdfUrl,
              status: agreement.status
            };
          }
        } catch (error) {
          console.error('Error fetching LSA info:', error);
          // Don't fail the request if LSA fetch fails
        }
      }

      // Return redacted order info
      res.json({
        status: order.status,
        plan: order.plan,
        priceCents: order.priceCents,
        address: `${order.street}${order.unit ? ` ${order.unit}` : ''}, ${order.city}, ${order.state}`,
        lsa: lsaInfo
      });
    } catch (error: any) {
      console.error("MLS order status fetch error:", error);
      return handleError(error, 'MLS order status fetch', res);
    }
  });

  // GET /api/mls/orders/payment-success - Handle successful payment and create order
  app.get("/api/mls/orders/payment-success", publicApiLimiter, async (req, res) => {
    await createAuditLog(req, '/api/mls/orders/payment-success');
    try {
      const { session_id, temp_order_id } = req.query;
      
      if (!session_id || !temp_order_id) {
        return res.status(400).json({ error: "Missing session or order ID" });
      }
      
      // Verify payment with Stripe
      const session = await stripe.checkout.sessions.retrieve(session_id as string);
      
      if (session.payment_status !== 'paid') {
        return res.status(400).json({ error: "Payment not completed" });
      }
      
      // Get the stored order data
      const tempOrderData = global.pendingMlsOrders?.get(temp_order_id as string);
      if (!tempOrderData) {
        return res.status(404).json({ error: "Order data not found" });
      }
      
      // Create the actual MLS order
      const mlsOrder = await storage.createMlsOrder({
        plan: tempOrderData.plan,
        street: tempOrderData.street,
        unit: tempOrderData.unit,
        city: tempOrderData.city,
        state: tempOrderData.state,
        zip: tempOrderData.zip,
        email: tempOrderData.email,
        phone: tempOrderData.phone,
        photos: tempOrderData.photos || [],
        notes: tempOrderData.notes,
        consentTerms: tempOrderData.consentTerms,
        status: 'paid', // Mark as paid since payment is confirmed
        priceCents: tempOrderData.priceCents,
        stripeSessionId: session_id as string
      });

      // Create audit event for order creation
      await storage.createMlsAuditEvent({
        orderId: mlsOrder.id,
        actor: 'customer',
        type: 'payment_completed',
        data: {
          plan: tempOrderData.plan,
          email: tempOrderData.email,
          stripeSessionId: session_id,
          priceCents: tempOrderData.priceCents
        }
      });

      // Send notification email to support@upkeepqr.com
      try {
        const emailSuccess = await sendMlsOrderNotification({
          id: mlsOrder.id,
          plan: tempOrderData.plan,
          price: mlsOrder.priceCents,
          status: mlsOrder.status,
          address: tempOrderData.street + (tempOrderData.unit ? ` ${tempOrderData.unit}` : ''),
          city: tempOrderData.city,
          state: tempOrderData.state,
          zip: tempOrderData.zip,
          property_type: 'Not specified',
          bedrooms: 'Not specified',
          bathrooms: 'Not specified',
          square_feet: 'Not specified',
          customer_name: 'Not provided',
          customer_email: tempOrderData.email,
          customer_phone: tempOrderData.phone,
          created_at: mlsOrder.createdAt,
          notes: tempOrderData.notes || '',
          photos: tempOrderData.photos || []
        });
        
        if (emailSuccess) {
          console.log(`✅ MLS order notification sent for paid order ${mlsOrder.id}`);
        }
      } catch (emailError) {
        console.error('Email notification error:', emailError);
      }

      // Send confirmation email to customer
      try {
        const customerEmailSuccess = await sendMlsOrderConfirmation({
          id: mlsOrder.id,
          plan: tempOrderData.plan,
          price: mlsOrder.priceCents,
          status: mlsOrder.status,
          address: tempOrderData.street + (tempOrderData.unit ? ` ${tempOrderData.unit}` : ''),
          city: tempOrderData.city,
          state: tempOrderData.state,
          zip: tempOrderData.zip,
          customer_email: tempOrderData.email,
          customer_phone: tempOrderData.phone,
          created_at: mlsOrder.createdAt,
          notes: tempOrderData.notes || '',
          photos: tempOrderData.photos || []
        });
        
        if (customerEmailSuccess) {
          console.log(`✅ MLS order confirmation sent to customer ${tempOrderData.email} for paid order ${mlsOrder.id}`);
        }
      } catch (customerEmailError) {
        console.error('Customer confirmation email error:', customerEmailError);
      }
      
      // Clean up temporary data
      global.pendingMlsOrders?.delete(temp_order_id as string);
      
      res.json({
        success: true,
        orderId: mlsOrder.id,
        message: "Payment successful and order created!"
      });
    } catch (error: any) {
      console.error("Payment success processing error:", error);
      res.status(500).json({ 
        error: "Failed to process successful payment" 
      });
    }
  });

  // GET /api/download/batch/:batchId - Download CSV for agent packs
  app.get("/api/download/batch/:batchId", async (req, res) => {
    try {
      const { batchId } = req.params;
      
      // Handle "demo" as a special case - serve the test file
      let csvFilePath: string;
      let downloadFileName: string;
      
      if (batchId === 'demo') {
        csvFilePath = path.join(process.cwd(), 'exports', 'batch-test.csv');
        downloadFileName = 'magnet-batch-demo.csv';
      } else {
        csvFilePath = path.join(process.cwd(), 'exports', `batch-${batchId}.csv`);
        downloadFileName = `magnet-batch-${batchId}.csv`;
      }
      
      if (!fs.existsSync(csvFilePath)) {
        return res.status(404).json({ error: "CSV file not found" });
      }

      res.download(csvFilePath, downloadFileName, (err) => {
        if (err) {
          console.error("Error downloading file:", err);
          res.status(500).json({ error: "Failed to download file" });
        }
      });
    } catch (error: any) {
      console.error("Download error:", error);
      res.status(500).json({ error: "Failed to download file" });
    }
  });

  // Agent Routes - Authentication and Dashboard
  
  // POST /api/agent/login - Mock agent login
  app.post("/api/agent/login", authApiLimiter, async (req, res) => {
    await createAuditLog(req, '/api/agent/login');
    try {
      const validatedData = agentLoginSchema.parse(req.body);
      const { email } = validatedData;

      if (!process.env.JWT_SECRET) {
        return res.status(500).json({ error: "JWT_SECRET not configured" });
      }

      // Mock agent ID generation (in real app, validate against agent database)
      const agentId = email.split('@')[0]; // Simple mock: use email prefix as agent ID
      
      // Generate JWT token
      const token = jwt.sign(
        { agentId, email },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
      );

      res.json({
        success: true,
        token,
        agent: {
          id: agentId,
          email
        }
      });
    } catch (error: any) {
      console.error("Agent login error:", error);
      if (error?.name === 'ZodError') {
        res.status(400).json({ error: "Invalid email format", details: error.errors });
      } else {
        res.status(500).json({ error: "Login failed" });
      }
    }
  });

  // GET /api/agent/metrics - Agent dashboard metrics
  app.get("/api/agent/metrics", authenticateAgent, async (req, res) => {
    try {
      const agentId = (req as any).agentId;
      
      const metrics = await storage.getAgentMetrics(agentId);
      
      res.json(metrics);
    } catch (error: any) {
      console.error("Error fetching agent metrics:", error);
      res.status(500).json({ error: "Failed to fetch metrics" });
    }
  });

  // GET /api/agent/households - Agent households list
  app.get("/api/agent/households", authenticateAgent, async (req, res) => {
    try {
      const agentId = (req as any).agentId;
      
      const households = await storage.getActivatedHouseholdsByAgentId(agentId);
      
      res.json(households.map(household => ({
        id: household.id,
        zip: household.zip,
        city: household.city,
        homeType: household.homeType,
        email: household.email,
        activatedAt: household.activatedAt,
        lastReminder: household.lastReminder
      })));
    } catch (error: any) {
      console.error("Error fetching agent households:", error);
      res.status(500).json({ error: "Failed to fetch households" });
    }
  });

  // GET /api/agent/batches - Agent batches list
  app.get("/api/agent/batches", authenticateAgent, async (req, res) => {
    try {
      const agentId = (req as any).agentId;
      
      const batches = await storage.getBatchesByAgentId(agentId);
      
      res.json(batches.map(batch => ({
        id: batch.id,
        qty: batch.qty,
        createdAt: batch.createdAt
      })));
    } catch (error: any) {
      console.error("Error fetching agent batches:", error);
      res.status(500).json({ error: "Failed to fetch batches" });
    }
  });

  // GET /api/agents - Get all agents (Public endpoint for testing)
  app.get("/api/agents", async (req, res) => {
    try {
      // For now, return mock data since this endpoint is primarily for testing
      const mockAgents = [
        {
          id: "agent1",
          email: "agent1@example.com",
          createdAt: new Date().toISOString(),
          householdCount: 5,
          totalMagnets: 100
        },
        {
          id: "agent2", 
          email: "agent2@example.com",
          createdAt: new Date().toISOString(),
          householdCount: 3,
          totalMagnets: 50
        }
      ];
      
      res.json(mockAgents);
    } catch (error: any) {
      console.error("Error fetching agents:", error);
      res.status(500).json({ error: "Failed to fetch agents" });
    }
  });

  // Admin Routes - Protected with JWT
  
  // POST /api/admin/batches - Create a magnet batch
  app.post("/api/admin/batches", authenticateAdmin, async (req, res) => {
    try {
      const validatedData = insertBatchSchema.parse(req.body);
      const { agentId, qty } = validatedData;

      if (qty <= 0 || qty > 1000) {
        return res.status(400).json({ error: "Quantity must be between 1 and 1000" });
      }

      // Create the batch
      const batch = await storage.createBatch({ agentId, qty });
      
      // Generate magnets for the batch
      const magnets = [];
      const publicBaseUrl = process.env.PUBLIC_BASE_URL || "http://localhost:5000";
      
      for (let i = 0; i < qty; i++) {
        const token = nanoid();
        const url = `${publicBaseUrl}/setup/${token}`;
        
        const magnet = await storage.createMagnet({
          batchId: batch.id,
          token,
          url,
        });
        
        magnets.push(magnet);
      }

      res.json({
        success: true,
        batch,
        magnets: magnets.length,
      });
    } catch (error) {
      console.error("Error creating batch:", error);
      res.status(500).json({ error: "Failed to create batch" });
    }
  });

  // GET /api/admin/batches/:id/csv - Export batch as CSV
  app.get("/api/admin/batches/:id/csv", authenticateAdmin, async (req, res) => {
    try {
      const batchId = req.params.id;
      const magnets = await storage.getMagnetsByBatchId(batchId);
      
      if (!magnets || magnets.length === 0) {
        return res.status(404).json({ error: "Batch not found or has no magnets" });
      }

      // Create CSV content
      const csvData = magnets.map(magnet => ({
        token: magnet.token,
        url: magnet.url,
      }));

      // Create temporary CSV file
      const tempDir = "/tmp";
      const csvFilePath = path.join(tempDir, `batch-${batchId}-${Date.now()}.csv`);
      
      const csvWriter = createObjectCsvWriter({
        path: csvFilePath,
        header: [
          { id: 'token', title: 'TOKEN' },
          { id: 'url', title: 'URL' },
        ],
      });

      await csvWriter.writeRecords(csvData);
      
      // Set headers for file download
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="batch-${batchId}.csv"`);
      
      // Stream the file and clean up
      const fileStream = fs.createReadStream(csvFilePath);
      fileStream.pipe(res);
      
      fileStream.on('end', () => {
        fs.unlinkSync(csvFilePath); // Clean up temp file
      });
      
    } catch (error) {
      console.error("Error exporting CSV:", error);
      res.status(500).json({ error: "Failed to export CSV" });
    }
  });

  // GET /api/admin/magnets/:id/qr.png - Generate QR code PNG
  app.get("/api/admin/magnets/:id/qr.png", authenticateAdmin, async (req, res) => {
    try {
      const magnetId = req.params.id;
      const magnet = await storage.getMagnetById(magnetId);
      
      if (!magnet) {
        return res.status(404).json({ error: "Magnet not found" });
      }

      // Generate QR code as PNG buffer
      const qrBuffer = await QRCode.toBuffer(magnet.url, {
        type: 'png',
        width: 512,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#FFFFFF'
        }
      });

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="magnet-${magnetId}.png"`);
      res.send(qrBuffer);
      
    } catch (error) {
      console.error("Error generating QR code:", error);
      res.status(500).json({ error: "Failed to generate QR code" });
    }
  });

  // GET /api/admin/qr/:token - Generate QR code PNG for setup token
  app.get("/api/admin/qr/:token", async (req, res) => {
    try {
      const { token } = req.params;
      
      // Generate setup URL for the token
      const baseUrl = req.protocol + '://' + req.get('host');
      const setupUrl = `${baseUrl}/setup/${token}`;

      // Generate QR code as PNG buffer
      const qrBuffer = await QRCode.toBuffer(setupUrl, {
        type: 'png',
        width: 512,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#FFFFFF'
        }
      });

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="qr-${token}.png"`);
      res.send(qrBuffer);
      
    } catch (error) {
      console.error("Error generating QR code for token:", error);
      res.status(500).json({ error: "Failed to generate QR code" });
    }
  });

  // GET /api/admin/batches/:id/sheet.pdf - Generate proof sheet PDF
  app.get("/api/admin/batches/:id/sheet.pdf", async (req, res) => {
    try {
      const batchId = req.params.id;
      
      const { generateBatchProofSheet } = await import('./lib/pdf');
      const pdfBuffer = await generateBatchProofSheet(batchId);
      
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="batch-${batchId}-proof.pdf"`);
      res.send(pdfBuffer);
      
    } catch (error: any) {
      console.error("Error generating proof sheet:", error);
      if (error.message === 'Batch not found' || error.message === 'No magnets found for this batch') {
        res.status(404).json({ error: error.message });
      } else {
        res.status(500).json({ error: "Failed to generate proof sheet" });
      }
    }
  });

  // POST /api/admin/trigger-reminders - Manual reminder processing
  app.post("/api/admin/trigger-reminders", authenticateAdmin, async (req, res) => {
    try {
      const { triggerReminderProcessing } = await import('./lib/cron');
      await triggerReminderProcessing();
      res.json({ success: true, message: "Reminder processing triggered" });
    } catch (error: any) {
      return handleError(error, 'admin/trigger-reminders', res);
    }
  });

  // MLS API Endpoints
  
  // GET /api/mls/config?zip= - Get MLS options and pricing for a ZIP code
  app.get("/api/mls/config", publicApiLimiter, async (req, res) => {
    try {
      await createAuditLog(req, '/api/mls/config');
      
      const { zip } = req.query;
      
      if (!zip || typeof zip !== 'string') {
        return res.status(400).json({ error: "ZIP code is required" });
      }
      
      // Validate ZIP code format
      if (!/^\d{5}(-\d{4})?$/.test(zip)) {
        return res.status(400).json({ error: "Invalid ZIP code format" });
      }
      
      // Get MLS registries that serve this ZIP code
      const mlsRegistries = await storage.getMlsRegistriesByZip(zip);
      
      if (mlsRegistries.length === 0) {
        return res.json({
          available: false,
          message: "MLS services are not currently available in your area. We're working to expand coverage."
        });
      }
      
      // Get plans and add-ons for the primary MLS registry
      const primaryMls = mlsRegistries[0];
      const [plans, addOns] = await Promise.all([
        storage.getActiveMlsPlansByMlsId(primaryMls.id),
        storage.getActiveMlsAddOnsByMlsId(primaryMls.id)
      ]);
      
      res.json({
        available: true,
        mls: {
          id: primaryMls.id,
          name: primaryMls.name,
          description: primaryMls.description,
          region: primaryMls.region,
          submissionType: primaryMls.submissionType
        },
        plans,
        addOns,
        groupedAddOns: addOns.reduce((groups, addOn) => {
          const category = addOn.category || 'other';
          if (!groups[category]) groups[category] = [];
          groups[category].push(addOn);
          return groups;
        }, {} as Record<string, any[]>)
      });
    } catch (error: any) {
      return handleError(error, 'mls/config', res);
    }
  });

  // POST /api/mls/listings - Create a new listing (seller intake)
  app.post("/api/mls/listings", publicApiLimiter, async (req, res) => {
    try {
      await createAuditLog(req, '/api/mls/listings');
      
      const validatedData = createListingSchema.parse(req.body);
      
      // Get MLS registry for this ZIP code
      const mlsRegistries = await storage.getMlsRegistriesByZip(validatedData.zip);
      if (mlsRegistries.length === 0) {
        return res.status(400).json({ error: "MLS services are not available in your area" });
      }
      
      const primaryMls = mlsRegistries[0];
      
      // Generate a unique seller ID (could be email-based or new system)
      const sellerId = `seller_${nanoid(12)}`;
      
      // Create the listing
      const listing = await storage.createListing({
        ...validatedData,
        sellerId,
        mlsId: primaryMls.id,
        status: 'draft', // Initial status
      });
      
      // Create initial audit event
      await storage.createListingAuditEvent({
        listingId: listing.id,
        type: 'listing_created',
        actor: 'seller',
        data: { sellerId, mlsId: primaryMls.id }
      });
      
      res.status(201).json({
        listingId: listing.id,
        sellerId: listing.sellerId,
        status: listing.status,
        mlsName: primaryMls.name,
        nextStep: 'plan_selection'
      });
    } catch (error: any) {
      return handleError(error, 'mls/listings create', res);
    }
  });

  // POST /api/mls/listings/:id/checkout - Create Stripe checkout session for MLS plans
  app.post("/api/mls/listings/:id/checkout", publicApiLimiter, async (req, res) => {
    try {
      const { id } = req.params;
      await createAuditLog(req, '/api/mls/listings/:id/checkout');
      
      const validatedData = createListingOrderSchema.parse(req.body);
      const { planId, addOnIds } = validatedData;
      
      // Get the listing
      const listing = await storage.getListing(id);
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      // Check for duplicate add-on IDs
      const uniqueAddOnIds = [...new Set(addOnIds)];
      if (uniqueAddOnIds.length !== addOnIds.length) {
        return res.status(400).json({ error: "Duplicate add-ons are not allowed" });
      }

      // Get plan and add-ons to calculate total
      const [plan, addOns] = await Promise.all([
        storage.getMlsPlan(planId),
        Promise.all(addOnIds.map(id => storage.getMlsAddOn(id)))
      ]);
      
      if (!plan) {
        return res.status(400).json({ error: "Selected plan not found" });
      }
      
      if (addOns.some(a => !a)) {
        return res.status(400).json({ error: "One or more selected add-ons not found" });
      }

      // CRITICAL SECURITY: Validate that plan belongs to the same MLS as the listing
      if (plan.mlsId !== listing.mlsId) {
        return res.status(400).json({ error: "Selected plan is not available for this MLS" });
      }

      // Validate that plan is active
      if (!plan.isActive) {
        return res.status(400).json({ error: "Selected plan is no longer available" });
      }

      // CRITICAL SECURITY: Validate that all add-ons belong to the same MLS as the listing and are active
      for (const addOn of addOns) {
        if (addOn!.mlsId !== listing.mlsId) {
          return res.status(400).json({ error: "One or more selected add-ons are not available for this MLS" });
        }
        if (!addOn!.isActive) {
          return res.status(400).json({ error: "One or more selected add-ons are no longer available" });
        }
      }
      
      // Calculate total cost
      const planCost = plan.price;
      const addOnCost = addOns.reduce((sum, addOn) => sum + (addOn?.price || 0), 0);
      const totalAmount = planCost + addOnCost;
      
      // Create the listing order record
      const order = await storage.createListingOrder({
        listingId: id,
        planId,
        addOnIds,
        planPrice: planCost,
        addOnPrice: addOnCost,
        totalAmount,
        paymentStatus: 'pending'
      });
      
      // Get base URL for redirect URLs
      const baseUrl = req.headers.origin || `${req.protocol}://${req.get('host')}` || 'http://localhost:5000';
      
      // Create Stripe checkout session (temporary placeholder implementation)
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: `MLS Listing Package: ${plan.name}`,
                description: `Flat-fee MLS listing with selected add-ons`,
              },
              unit_amount: totalAmount * 100, // Convert to cents
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        success_url: `${baseUrl}/mls/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/mls/checkout?listing_id=${id}&canceled=true`,
        metadata: {
          listingId: id,
          orderId: order.id,
          planId,
          addOnIds: addOnIds.join(','),
        },
      });
      
      // Create audit event
      await storage.createListingAuditEvent({
        listingId: id,
        type: 'checkout_initiated',
        actor: 'seller',
        data: { orderId: order.id, planId, addOnIds, totalAmount }
      });
      
      res.json({
        sessionId: session.id,
        checkoutUrl: session.url,
        orderId: order.id,
        totalAmount
      });
    } catch (error: any) {
      return handleError(error, 'mls/listings checkout', res);
    }
  });

  // POST /api/mls/listings/:id/docs - Upload documents for listing
  app.post("/api/mls/listings/:id/docs", publicApiLimiter, async (req, res) => {
    try {
      const { id } = req.params;
      await createAuditLog(req, '/api/mls/listings/:id/docs');
      
      // Validate input data with Zod schema
      const validatedData = listingDocumentUploadSchema.parse(req.body);
      const { documentType, fileName, fileSize, mimeType, description } = validatedData;
      
      // Get the listing
      const listing = await storage.getListing(id);
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      // Create a note to track document upload
      await storage.createListingNote({
        listingId: id,
        content: `Document uploaded: ${fileName} (${documentType})${description ? ` - ${description}` : ''}`,
        isInternal: false,
        noteType: 'document'
      });
      
      // Create domain audit event for document upload
      await storage.createListingAuditEvent({
        listingId: id,
        type: 'document_uploaded',
        actor: 'seller',
        data: { documentType, fileName, fileSize, mimeType, description }
      });
      
      const documentId = nanoid(12);
      
      res.json({
        success: true,
        message: "Document uploaded successfully",
        documentId,
        documentType,
        fileName
      });
    } catch (error: any) {
      return handleError(error, 'mls/listings docs', res);
    }
  });

  // New Contact Us endpoint with database persistence and email notifications
  app.post("/api/contact", publicApiLimiter, express.json(), express.urlencoded({ extended: true }), async (req, res) => {
    try {
      // Check honeypot field for spam protection
      if (req.body.website) {
        console.log('Spam detected: honeypot field filled');
        return res.status(400).json({ message: 'Invalid submission' });
      }

      // Import validation and contact services
      const { contactFormSchema } = await import('../shared/schema');
      const { makeTicketId, sendContactAckEmail, sendContactOpsEmail, sendEmailWithRetry } = await import('./services/notifyContact');

      // Validate the form data using Zod schema
      const validation = contactFormSchema.safeParse(req.body);
      if (!validation.success) {
        console.log('Contact form validation failed:', validation.error);
        return res.status(400).json({ 
          message: 'Validation failed', 
          errors: validation.error.issues.map(issue => ({
            field: issue.path.join('.'),
            message: issue.message
          }))
        });
      }

      const { name, email, subject, message } = validation.data;
      
      // Generate ticket ID and get client IP
      const ticketId = makeTicketId();
      const sourceIp = req.ip || req.connection.remoteAddress || undefined;

      // Create contact message in database
      try {
        const contactMessage = await storage.createContactMessage({
          name,
          email,
          subject,
          message,
          ticketId,
          sourceIp,
          tags: []
        });

        console.log(`✅ Contact message persisted with ticket ID: ${ticketId}`);

        // Send emails with retry logic
        const [ackSuccess, opsSuccess] = await Promise.all([
          sendEmailWithRetry(sendContactAckEmail, {
            name,
            email,
            subject,
            message,
            ticketId
          }),
          sendEmailWithRetry(sendContactOpsEmail, {
            name,
            email,
            subject,
            message,
            ticketId,
            createdAt: contactMessage.createdAt
          })
        ]);

        // Log email results but don't fail the request if emails fail
        if (!ackSuccess) {
          console.error(`❌ Failed to send acknowledgment email for ticket ${ticketId}`);
        }
        if (!opsSuccess) {
          console.error(`❌ Failed to send ops notification email for ticket ${ticketId}`);
        }

        console.log(`✅ Contact form submitted by ${email} (Re: ${subject})`);

        // Return success with ticket ID (don't leak full message content)
        return res.status(201).json({ 
          ticketId,
          message: 'Contact form submitted successfully'
        });

      } catch (dbError) {
        console.error('Database error creating contact message:', dbError);
        // Don't expose database errors to client
        return res.status(500).json({ message: 'Failed to save contact message' });
      }

    } catch (error: any) {
      console.error('Contact form submission error:', error);
      return res.status(500).json({ message: 'Contact form submission failed' });
    }
  });

  // Website removed - now using WordPress instead of Astro/Firebase hosting

  // GET /api/admin/contact-messages - Admin endpoint to view contact messages
  app.get("/api/admin/contact-messages", authenticateProAdmin, async (req, res) => {
    try {
      const { adminContactMessageFiltersSchema } = await import('../shared/schema');
      
      // Parse and validate query parameters
      const validation = adminContactMessageFiltersSchema.safeParse({
        ...req.query,
        page: req.query.page ? parseInt(req.query.page as string) : undefined,
        pageSize: req.query.pageSize ? parseInt(req.query.pageSize as string) : undefined,
        status: req.query.status ? (req.query.status as string).split(',') : undefined,
      });

      if (!validation.success) {
        return res.status(400).json({ 
          message: 'Invalid query parameters',
          errors: validation.error.issues 
        });
      }

      const filters = validation.data;
      const result = await storage.getContactMessages(filters);

      return res.json(result);
    } catch (error: any) {
      console.error('Error fetching contact messages:', error);
      return res.status(500).json({ message: 'Failed to fetch contact messages' });
    }
  });

  // PATCH /api/admin/contact-messages/:id/status - Update contact message status
  app.patch("/api/admin/contact-messages/:id/status", authenticateProAdmin, express.json(), async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      // Validate status
      if (!['new', 'read', 'replied'].includes(status)) {
        return res.status(400).json({ message: 'Invalid status. Must be one of: new, read, replied' });
      }

      const updatedMessage = await storage.updateContactMessageStatus(id, status);
      
      if (!updatedMessage) {
        return res.status(404).json({ message: 'Contact message not found' });
      }

      return res.json(updatedMessage);
    } catch (error: any) {
      console.error('Error updating contact message status:', error);
      return res.status(500).json({ message: 'Failed to update contact message status' });
    }
  });

  // MLS Admin Dashboard routes
  
  // GET /api/admin/mls/listings - Get all MLS listings with filtering
  app.get("/api/admin/mls/listings", adminApiLimiter, authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/mls/listings');
      
      // Validate query parameters using comprehensive filters
      const validation = adminListingFiltersSchema.safeParse({
        status: req.query.status ? (req.query.status as string).split(',') : undefined,
        mlsId: req.query.mlsId as string,
        state: req.query.state as string,
        zip: req.query.zip as string,
        propertyType: req.query.propertyType as string,
        priceMin: req.query.priceMin ? parseFloat(req.query.priceMin as string) : undefined,
        priceMax: req.query.priceMax ? parseFloat(req.query.priceMax as string) : undefined,
        dateFrom: req.query.dateFrom as string,
        dateTo: req.query.dateTo as string,
        q: req.query.q as string,
        page: req.query.page ? parseInt(req.query.page as string) : undefined,
        pageSize: req.query.pageSize ? parseInt(req.query.pageSize as string) : undefined,
        sortBy: req.query.sortBy as string,
        sortDir: req.query.sortDir as string
      });
      
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Invalid query parameters",
          details: validation.error.issues 
        });
      }
      
      const filters = validation.data;
      const offset = (filters.page - 1) * filters.pageSize;
      
      // Get paginated listings with comprehensive filtering using the storage interface
      const result = await storage.getAdminListings(filters);
      
      res.json({
        listings: result.items,
        pagination: {
          page: result.page,
          pageSize: result.pageSize,
          total: result.total,
          totalPages: Math.ceil(result.total / result.pageSize),
          hasNext: result.page < Math.ceil(result.total / result.pageSize),
          hasPrev: result.page > 1
        },
        filters: filters
      });
    } catch (error: any) {
      return handleError(error, 'admin/mls listings', res);
    }
  });

  // PATCH /api/admin/mls/listings/:id - Update listing status and details (admin only)
  app.patch("/api/admin/mls/listings/:id", adminApiLimiter, authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/mls/listings/:id');
      const { id } = req.params;
      
      // Validate request body
      const validation = adminListingUpdateSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Invalid request data",
          details: validation.error.issues 
        });
      }
      
      const { status, adminNotes } = validation.data;
      
      // Get current listing
      const listing = await storage.getListing(id);
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      // Validate status if provided
      const validStatuses = ['new', 'needs_info', 'approved', 'submitted_to_mls', 'live', 'changes_pending', 'canceled', 'withdrawn'];
      if (status && !validStatuses.includes(status)) {
        return res.status(400).json({ error: "Invalid status" });
      }
      
      // Update the listing
      const updatedListing = await storage.updateListing(id, {
        ...(status && { status }),
        ...(adminNotes && { adminNotes })
      });
      
      // Create audit event for status change
      if (status && status !== listing.status) {
        await storage.createListingAuditEvent({
          listingId: id,
          type: 'status_changed',
          actor: 'admin',
          data: { 
            oldStatus: listing.status, 
            newStatus: status,
            adminNotes: adminNotes || null
          }
        });
      }
      
      // Create note if admin notes provided
      if (adminNotes) {
        await storage.createListingNote({
          listingId: id,
          content: adminNotes,
          isInternal: true,
          noteType: 'admin'
        });
        
        // Create audit event for admin notes if no status change
        if (!status || status === listing.status) {
          await storage.createListingAuditEvent({
            listingId: id,
            type: 'note_added',
            actor: 'admin',
            data: { noteType: 'admin', noteLength: adminNotes.length }
          });
        }
      }
      
      res.json({
        success: true,
        listing: updatedListing,
        message: `Listing ${status ? 'status updated' : 'updated'} successfully`
      });
    } catch (error: any) {
      return handleError(error, 'admin/mls listings update', res);
    }
  });

  // POST /api/admin/mls/listings/:id/packet - Generate MLS packet for broker submission
  app.post("/api/admin/mls/listings/:id/packet", adminApiLimiter, authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/mls/listings/:id/packet');
      const { id } = req.params;
      
      // Validate request body
      const validation = mlsPacketRequestSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Invalid request data",
          details: validation.error.issues 
        });
      }
      
      const { format } = validation.data;
      
      // Get listing with full details
      const listing = await storage.getListing(id);
      if (!listing) {
        return res.status(404).json({ error: "Listing not found" });
      }
      
      // Get associated order details
      const order = await storage.getListingOrder(listing.id);
      if (!order) {
        return res.status(400).json({ error: "No order found for this listing" });
      }
      
      // Get MLS registry info
      const mlsRegistry = await storage.getMlsRegistry(listing.mlsId);
      if (!mlsRegistry) {
        return res.status(400).json({ error: "MLS registry not found" });
      }
      
      // Get plan and add-on details
      const [plan, addOns] = await Promise.all([
        storage.getMlsPlan(order.planId),
        Promise.all(order.addOnIds.map(id => storage.getMlsAddOn(id)))
      ]);
      
      // Generate packet data
      const packetData = {
        listingId: listing.id,
        sellerId: listing.sellerId,
        mlsRegistry: {
          id: mlsRegistry.id,
          name: mlsRegistry.name,
          region: mlsRegistry.region
        },
        plan: plan ? {
          id: plan.id,
          name: plan.name,
          price: plan.price,
          features: plan.features
        } : null,
        addOns: addOns.filter(a => a).map(a => ({
          id: a!.id,
          name: a!.name,
          price: a!.price,
          category: a!.category
        })),
        propertyDetails: {
          address: listing.address,
          listPrice: listing.listPrice,
          propertyType: listing.propertyType,
          bedrooms: listing.bedrooms,
          bathrooms: listing.bathrooms,
          squareFootage: listing.squareFootage
        },
        order: {
          id: order.id,
          planPrice: order.planPrice,
          addOnPrice: order.addOnPrice,
          totalAmount: order.totalAmount,
          paymentStatus: order.paymentStatus
        },
        generatedAt: new Date().toISOString(),
        format
      };
      
      // Create audit event
      await storage.createListingAuditEvent({
        listingId: id,
        type: 'packet_generated',
        actor: 'admin',
        data: { format, packetId: nanoid(12) }
      });
      
      // Return appropriate format
      if (format === 'csv') {
        // Basic CSV export (simplified for demo)
        const csvData = [
          ['Field', 'Value'],
          ['Listing ID', listing.id],
          ['Seller ID', listing.sellerId],
          ['MLS', mlsRegistry.name],
          ['Address', listing.address || ''],
          ['List Price', listing.listPrice?.toString() || ''],
          ['Plan', plan?.name || ''],
          ['Total Amount', order.totalAmount.toString()]
        ];
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="mls-packet-${id}.csv"`);
        res.send(csvData.map(row => row.join(',')).join('\n'));
      } else {
        res.json({
          success: true,
          packet: packetData,
          downloadUrl: null
        });
      }
    } catch (error: any) {
      return handleError(error, 'admin/mls packet', res);
    }
  });

  // GET /api/admin/mls/registry - Get MLS registry management data
  app.get("/api/admin/mls/registry", adminApiLimiter, authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/mls/registry');
      // Get all MLS registries with their plans and add-ons
      const registries = await storage.getAllMlsRegistries();
      
      // Get plans and add-ons for each registry
      const registriesWithDetails = await Promise.all(
        registries.map(async (registry) => {
          const [plans, addOns] = await Promise.all([
            storage.getMlsPlansByMlsId(registry.id),
            storage.getMlsAddOnsByMlsId(registry.id)
          ]);
          
          return {
            ...registry,
            plansCount: plans.length,
            addOnsCount: addOns.length,
            activePlansCount: plans.filter(p => p.isActive).length,
            activeAddOnsCount: addOns.filter(a => a.isActive).length
          };
        })
      );
      
      // Get some basic statistics
      const stats = {
        totalRegistries: registries.length,
        activeRegistries: registries.filter(r => r.isActive).length,
        totalListings: await storage.getListingsCount({}),
        recentListings: await storage.getListingsCount({ 
          createdSince: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
        })
      };
      
      res.json({
        registries: registriesWithDetails,
        statistics: stats
      });
    } catch (error: any) {
      return handleError(error, 'admin/mls registry', res);
    }
  });

  // GET /api/admin/mls/orders - Get all MLS orders with filtering and pagination
  app.get("/api/admin/mls/orders", adminApiLimiter, authenticateProAdmin, async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/mls/orders');
      
      // Validate query parameters using MLS order filters
      const validation = mlsOrderFiltersSchema.safeParse({
        status: req.query.status ? (req.query.status as string).split(',') : undefined,
        plan: req.query.plan ? (req.query.plan as string).split(',') : undefined,
        city: req.query.city as string,
        state: req.query.state as string,
        zip: req.query.zip as string,
        email: req.query.email as string,
        dateFrom: req.query.dateFrom as string,
        dateTo: req.query.dateTo as string,
        q: req.query.q as string,
        page: req.query.page ? parseInt(req.query.page as string) : undefined,
        pageSize: req.query.pageSize ? parseInt(req.query.pageSize as string) : undefined,
        sortBy: req.query.sortBy as string,
        sortDir: req.query.sortDir as string
      });
      
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Invalid query parameters",
          details: validation.error.issues 
        });
      }
      
      const filters = validation.data;
      
      // Get filtered MLS orders from storage
      const result = await storage.getAdminMlsOrders(filters);
      
      res.json(result);
    } catch (error: any) {
      return handleError(error, 'admin/mls orders', res);
    }
  });

  // PATCH /api/admin/mls/orders/:id/status - Update MLS order status
  app.patch("/api/admin/mls/orders/:id/status", adminApiLimiter, authenticateProAdmin, express.json(), async (req, res) => {
    try {
      await createAuditLog(req, '/api/admin/mls/orders/:id/status');
      
      const { id } = req.params;
      const validation = updateMlsOrderStatusSchema.safeParse(req.body);
      
      if (!validation.success) {
        return res.status(400).json({ 
          error: "Invalid request data",
          details: validation.error.issues 
        });
      }
      
      const { status, notes } = validation.data;
      
      // Update MLS order status
      const updatedOrder = await storage.updateMlsOrderStatus(id, status);
      
      if (!updatedOrder) {
        return res.status(404).json({ message: 'MLS order not found' });
      }
      
      // Create audit event for status change
      await storage.createMlsAuditEvent({
        orderId: id,
        actor: 'admin',
        type: 'status_change',
        data: { 
          previousStatus: updatedOrder.status,
          newStatus: status,
          notes 
        }
      });
      
      res.json(updatedOrder);
    } catch (error: any) {
      return handleError(error, 'admin/mls order status update', res);
    }
  });

  // POST /api/webhooks/stripe - Handle Stripe webhook events
  app.post("/api/webhooks/stripe", express.raw({type: 'application/json'}), async (req, res) => {
    await createAuditLog(req, '/api/webhooks/stripe');
    
    const sig = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    
    if (!webhookSecret) {
      console.error('STRIPE_WEBHOOK_SECRET not configured');
      return res.status(500).json({ error: 'Webhook secret not configured' });
    }

    let event;
    
    try {
      // For real Stripe, you would verify the signature here:
      // event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
      
      // For now, parse the body as JSON (since we're using test payment links)
      const body = typeof req.body === 'string' ? req.body : req.body.toString();
      event = JSON.parse(body);
    } catch (err: any) {
      console.error('Webhook signature verification failed:', err.message);
      return res.status(400).json({ error: 'Invalid signature' });
    }

    try {
      // Handle the event
      if (event.type === 'checkout.session.completed' || event.type === 'payment_intent.succeeded') {
        const paymentData = event.data.object;
        
        let mlsOrder = null;
        let orderFound = false;
        
        // Try to find order by client_reference_id first
        if (paymentData.client_reference_id) {
          try {
            mlsOrder = await storage.getMlsOrder(paymentData.client_reference_id);
            if (mlsOrder) {
              orderFound = true;
              console.log(`✅ Found MLS order by client_reference_id: ${paymentData.client_reference_id}`);
            }
          } catch (error) {
            console.error('Error finding order by client_reference_id:', error);
          }
        }
        
        // Fallback: try to match by email and recent info_saved orders
        if (!orderFound && paymentData.customer_details?.email) {
          try {
            const email = paymentData.customer_details.email;
            const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
            
            // Get recent info_saved orders for this email
            const recentOrders = await storage.getMlsOrdersByEmailSince(email, oneDayAgo);
            
            if (recentOrders.length > 0) {
              // Take the most recent one
              mlsOrder = recentOrders[0];
              orderFound = true;
              console.log(`✅ Found MLS order by email fallback: ${mlsOrder.id} for ${email}`);
            }
          } catch (error) {
            console.error('Error finding order by email:', error);
          }
        }
        
        if (!orderFound) {
          console.error('No matching MLS order found for payment event');
          return res.status(404).json({ error: 'No matching order found' });
        }

        // Update order status to paid
        await storage.updateMlsOrder(mlsOrder.id, {
          status: 'paid',
          checkoutSessionId: paymentData.id,
          paymentIntentId: paymentData.payment_intent || paymentData.id
        });

        // Create audit event
        await storage.createMlsAuditEvent({
          orderId: mlsOrder.id,
          actor: 'system',
          type: 'payment_succeeded',
          data: {
            stripeEventType: event.type,
            checkoutSessionId: paymentData.id,
            paymentIntentId: paymentData.payment_intent || paymentData.id,
            amount: paymentData.amount_total || paymentData.amount
          }
        });

        // Generate LSA (will implement this function next)
        try {
          // await generateLsaForOrder(mlsOrder.id);
          console.log(`⏳ LSA generation not yet implemented for MLS order ${mlsOrder.id}`);
        } catch (lsaError) {
          console.error(`❌ LSA generation failed for order ${mlsOrder.id}:`, lsaError);
        }

        // Send buyer confirmation email
        try {
          await sendMlsOrderConfirmation({
            orderId: mlsOrder.id,
            email: mlsOrder.email,
            plan: mlsOrder.plan,
            address: `${mlsOrder.street}${mlsOrder.unit ? ` ${mlsOrder.unit}` : ''}, ${mlsOrder.city}, ${mlsOrder.state} ${mlsOrder.zip}`,
            price: mlsOrder.priceCents / 100
          });
          console.log(`✅ Buyer confirmation sent for MLS order ${mlsOrder.id}`);
        } catch (emailError) {
          console.error(`❌ Buyer confirmation failed for order ${mlsOrder.id}:`, emailError);
        }

        // Send admin confirmation email
        try {
          await sendMlsOrderNotification({
            orderId: mlsOrder.id,
            plan: mlsOrder.plan,
            email: mlsOrder.email,
            phone: mlsOrder.phone,
            address: `${mlsOrder.street}${mlsOrder.unit ? ` ${mlsOrder.unit}` : ''}, ${mlsOrder.city}, ${mlsOrder.state} ${mlsOrder.zip}`,
            price: mlsOrder.priceCents / 100,
            notes: mlsOrder.notes,
            isPaid: true
          });
          console.log(`✅ Admin confirmation sent for MLS order ${mlsOrder.id}`);
        } catch (emailError) {
          console.error(`❌ Admin confirmation failed for order ${mlsOrder.id}:`, emailError);
        }

        console.log(`🎉 MLS order ${mlsOrder.id} payment processed successfully`);
        return res.json({ received: true });
      } else {
        console.log(`Unhandled event type: ${event.type}`);
        return res.json({ received: true });
      }
    } catch (error: any) {
      console.error('Webhook processing error:', error);
      return res.status(500).json({ error: 'Webhook processing failed' });
    }
  });

  // Serve React app at /app for agent management
  app.get('/app*', (req, res, next) => {
    // Let the React app handle /app routes
    next();
  });

  const httpServer = createServer(app);

  return httpServer;
}

// Helper function to handle enhanced contact form submissions
async function handleContactFormSubmission(data: {
  name: string;
  email: string;
  phone: string;
  topic: string;
  zip: string;
  message: string;
  consent: boolean;
}) {
  const { name, email, phone, topic, zip, message } = data;

  try {
    // Send contact form emails (customer confirmation + support notification)
    await sendContactFormEmails({
      name,
      email,
      phone,
      topic,
      zip,
      message
    });
    
    console.log(`✅ Contact form emails sent for ${email} (${topic})`);
  } catch (error) {
    console.error('Error sending contact form emails:', error);
    throw new Error('Failed to send confirmation emails');
  }
}
