import { Request, Response } from 'express';
// Use dynamic import to work around ES module issues
let StripeConstructor: any = null;

async function getStripeConstructor() {
  if (!StripeConstructor) {
    const stripeModule = await import('stripe');
    // Handle different export patterns
    StripeConstructor = stripeModule.default || stripeModule.Stripe || stripeModule;
  }
  return StripeConstructor;
}
import { storage } from '../storage';
import { sendMlsPaymentConfirmation, sendMagnetPaymentConfirmation } from '../services/notifyPaid';
import { generateListingServiceAgreement } from '../services/mlsPdfGenerator';

// Initialize Stripe instance
let stripe: any | null = null;

async function getStripe(): Promise<any> {
  if (!stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY environment variable is not set');
    }
    
    const StripeClass = await getStripeConstructor();
    stripe = new StripeClass(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2025-08-27.basil'
    });
  }
  return stripe;
}

/**
 * Stripe webhook handler for payment confirmation
 * Only sends confirmation emails after successful payment verification
 */
export async function handleStripeWebhook(req: Request, res: Response): Promise<void> {
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET not set');
    res.status(500).json({ error: 'Webhook secret not configured' });
    return;
  }

  let event: Stripe.Event;

  try {
    // Verify webhook signature
    const stripeInstance = await getStripe();
    event = stripeInstance.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    res.status(400).json({ error: 'Invalid signature' });
    return;
  }

  console.log(`Processing Stripe webhook: ${event.type} (${event.id})`);

  try {
    // Only handle success events
    if (event.type === 'checkout.session.completed' || event.type === 'payment_intent.succeeded') {
      await handlePaymentSuccess(event);
    } else {
      console.log(`Ignoring non-success event: ${event.type}`);
    }

    res.status(200).json({ received: true });
  } catch (error) {
    console.error('Error processing webhook:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}

/**
 * Handle successful payment events
 */
async function handlePaymentSuccess(event: Stripe.Event): Promise<void> {
  const eventData = event.data.object as any;
  
  // Extract order reference from client_reference_id or metadata
  const orderReference = extractOrderReference(eventData);
  
  if (!orderReference) {
    console.log('No order reference found in webhook event, skipping');
    return;
  }

  console.log(`Found order reference: ${JSON.stringify(orderReference)}`);

  // Find the matching order
  const { order, orderType } = await findMatchingOrder(orderReference, eventData);
  
  if (!order) {
    console.log('No matching order found for payment event');
    return;
  }

  console.log(`Found ${orderType} order: ${order.id}`);

  // Only process if we found a valid order type
  if (!orderType) {
    console.log('No valid order type found, skipping processing');
    return;
  }

  // Check idempotency to prevent duplicate processing
  if (await isEventAlreadyProcessed(order, event.id)) {
    console.log(`Event ${event.id} already processed for order ${order.id}`);
    return;
  }

  // Update order status and payment information
  await markOrderAsPaid(order, orderType, event, eventData);

  // Send payment confirmation emails and only mark as processed if successful
  const emailSuccess = await sendPaymentConfirmationEmails(order, orderType);
  
  // Only mark emails as sent if they actually succeeded
  if (emailSuccess) {
    await markEventAsProcessed(order, orderType, event.id);
  } else {
    console.error(`❌ Email sending failed for ${orderType} order ${order.id} - NOT marking as sent`);
    // Mark order as paid but NOT emails as sent
    await markEventAsProcessedWithoutEmail(order, orderType, event.id);
  }

  console.log(`✅ Payment confirmation complete for ${orderType} order ${order.id}`);
}

/**
 * Determine if this is a magnet purchase using multiple indicators
 */
async function isMagnetPurchase(eventData: any): Promise<boolean> {
  // Strategy 1: Check metadata for explicit order type
  if (eventData.metadata?.order_type === 'magnet' || eventData.metadata?.orderType === 'magnet') {
    console.log('Magnet order detected via metadata order_type');
    return true;
  }
  
  // Strategy 2: Check for magnet-related line items or descriptions
  if (eventData.line_items?.data) {
    for (const item of eventData.line_items.data) {
      const description = item.description?.toLowerCase() || '';
      const productName = item.price?.product?.name?.toLowerCase() || '';
      
      if (description.includes('magnet') || description.includes('qr') || 
          productName.includes('magnet') || productName.includes('qr')) {
        console.log('Magnet order detected via line item description/product name');
        return true;
      }
    }
  }
  
  // Strategy 3: Check metadata for magnet-specific keys
  if (eventData.metadata) {
    const metadataKeys = Object.keys(eventData.metadata).join(' ').toLowerCase();
    if (metadataKeys.includes('magnet') || metadataKeys.includes('qr')) {
      console.log('Magnet order detected via metadata keys');
      return true;
    }
  }
  
  // Strategy 4: Fallback to amount-based detection (more flexible)
  if (eventData.amount_total) {
    const amountCents = eventData.amount_total;
    
    // Allow for common magnet prices with some tax/discount tolerance (+/- $5)
    const magnetPrices = [1900, 3500, 89900]; // $19, $35, $899
    const tolerance = 500; // $5 tolerance
    
    for (const price of magnetPrices) {
      if (Math.abs(amountCents - price) <= tolerance) {
        console.log(`Magnet order detected via amount (${amountCents} ≈ ${price})`);
        return true;
      }
    }
  }
  
  return false;
}

/**
 * Extract order reference from Stripe event data
 */
function extractOrderReference(eventData: any): any {
  // Try client_reference_id first (preferred)
  if (eventData.client_reference_id) {
    return { orderId: eventData.client_reference_id };
  }

  // Try metadata
  if (eventData.metadata) {
    if (eventData.metadata.order_id) {
      return { orderId: eventData.metadata.order_id, orderType: eventData.metadata.order_type };
    }
    if (eventData.metadata.orderId) {
      return { orderId: eventData.metadata.orderId, orderType: eventData.metadata.orderType };
    }
  }

  // Try payment_intent metadata if this is a checkout session
  if (eventData.payment_intent && typeof eventData.payment_intent === 'string') {
    // We'd need to fetch the payment intent to get its metadata
    // For now, return null and implement if needed
  }

  return null;
}

/**
 * Find matching order using various strategies
 */
async function findMatchingOrder(orderReference: any, eventData: any): Promise<{ order: any; orderType: 'mls' | 'magnet' | null }> {
  // Strategy 1: Direct order ID lookup
  if (orderReference.orderId) {
    // Try MLS orders first
    try {
      const mlsOrder = await storage.getMlsOrder(orderReference.orderId);
      if (mlsOrder) {
        return { order: mlsOrder, orderType: 'mls' };
      }
    } catch (error) {
      console.log('Order not found in MLS orders:', orderReference.orderId);
    }

    // Try magnet orders
    try {
      const magnetOrder = await storage.getOrderMagnetOrder(orderReference.orderId);
      if (magnetOrder) {
        console.log(`Found existing magnet order: ${magnetOrder.id}`);
        return { order: magnetOrder, orderType: 'magnet' };
      }
    } catch (error) {
      console.log('Order not found in magnet orders:', orderReference.orderId);
    }
  }

  // Strategy 2: Create magnet order from Stripe checkout session
  if (eventData.mode === 'payment' && eventData.customer_details?.email) {
    const email = eventData.customer_details.email;
    
    console.log(`Checking for magnet purchase: email=${email}`);
    
    // Check if this is a magnet purchase using multiple indicators
    const isMagnetOrder = await isMagnetPurchase(eventData);
    
    if (isMagnetOrder) {
      console.log('Creating magnet order from Stripe session');
      
      try {
        // Create a new magnet order based on the Stripe session
        const magnetOrder = await createMagnetOrderFromStripeSession(eventData);
        return { order: magnetOrder, orderType: 'magnet' };
      } catch (error) {
        console.error('Error creating magnet order from Stripe session:', error);
      }
    }
    
    // Look for recent MLS orders with matching email and amount
    try {
      const amountCents = eventData.amount_total || 0;
      const recentMlsOrders = await storage.getMlsOrdersByEmailAndAmount(email, amountCents);
      if (recentMlsOrders.length > 0) {
        // Use the most recent order with 'info_saved' status
        const pendingOrder = recentMlsOrders.find(o => o.status === 'info_saved') || recentMlsOrders[0];
        return { order: pendingOrder, orderType: 'mls' };
      }
    } catch (error) {
      console.log('Error in fallback MLS order matching:', error);
    }
  }

  return { order: null, orderType: null };
}

/**
 * Create order with retry mechanism and audit logging
 */
async function createOrderWithRetry(orderData: any, sessionData: any, maxRetries: number = 3): Promise<any> {
  let lastError: Error;
  let attempt = 0;

  for (attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`📝 Order creation attempt ${attempt}/${maxRetries} for customer: ${orderData.customerEmail}`);
      
      // Create the main order
      const magnetOrder = await storage.createOrderMagnetOrder(orderData);
      
      // Create audit trail for successful order creation
      try {
        await storage.createOrderMagnetAuditEvent({
          orderId: magnetOrder.id,
          actor: 'system',
          type: 'order_created',
          data: {
            source: 'stripe_webhook',
            stripeSessionId: sessionData.id,
            customerEmail: orderData.customerEmail,
            totalAmount: orderData.total,
            attempt: attempt,
            timestamp: new Date().toISOString()
          }
        });
        console.log(`📋 Created audit trail for order: ${magnetOrder.id}`);
      } catch (auditError) {
        // Audit failure shouldn't block order creation
        console.error(`⚠️  Failed to create audit trail for order ${magnetOrder.id}:`, auditError);
      }

      console.log(`✅ Order created successfully on attempt ${attempt}: ${magnetOrder.id}`);
      return magnetOrder;
      
    } catch (error) {
      lastError = error as Error;
      console.error(`❌ Order creation attempt ${attempt} failed:`, {
        error: lastError.message,
        stack: lastError.stack,
        customerEmail: orderData.customerEmail,
        sessionId: sessionData.id,
        attempt: attempt
      });

      // If this isn't the last attempt, wait before retrying
      if (attempt < maxRetries) {
        const delay = Math.pow(2, attempt) * 1000; // Exponential backoff: 2s, 4s, 8s
        console.log(`⏳ Retrying order creation in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  // All retries failed - log comprehensive error and throw
  const errorContext = {
    message: 'Failed to create magnet order after all retry attempts',
    attempts: maxRetries,
    customerEmail: orderData.customerEmail,
    customerName: orderData.customerName,
    totalAmount: orderData.total,
    stripeSessionId: sessionData.id,
    lastError: lastError.message,
    timestamp: new Date().toISOString()
  };

  console.error('🚨 CRITICAL: Order creation failed completely:', errorContext);
  
  // TODO: Consider sending alert to admin about failed order creation
  // This represents lost revenue and requires immediate attention
  
  throw new Error(`Order creation failed after ${maxRetries} attempts: ${lastError.message}`);
}

/**
 * Create a magnet order from Stripe checkout session data
 */
async function createMagnetOrderFromStripeSession(sessionData: any): Promise<any> {
  const { customer_details, amount_total, metadata } = sessionData;
  
  if (!customer_details?.email || !customer_details?.name) {
    throw new Error('Missing required customer details from Stripe session');
  }
  
  // Determine quantity and SKU based on amount
  let quantity = 1;
  let sku = 'magnet-single';
  let unitPrice = 19;
  
  if (amount_total === 3500) {
    quantity = 2;
    sku = 'magnet-double';
    unitPrice = 17.5; // $35/2
  } else if (amount_total === 89900) {
    quantity = 50;
    sku = 'magnet-bulk';
    unitPrice = 17.98; // $899/50
  }
  
  // Extract shipping address from metadata or use billing address
  const shippingAddress = metadata || customer_details.address || {};
  
  const magnetOrderData = {
    customerName: customer_details.name,
    customerEmail: customer_details.email,
    customerPhone: customer_details.phone || '',
    shipAddressLine1: shippingAddress.line1 || 'Address pending',
    shipAddressLine2: shippingAddress.line2 || null,
    shipCity: shippingAddress.city || 'City pending',
    shipState: shippingAddress.state || 'State pending',
    shipZip: shippingAddress.postal_code || '00000',
    shipCountry: shippingAddress.country || 'US',
    subtotal: amount_total / 100, // Convert cents to dollars
    shippingFee: 0,
    discount: 0,
    tax: 0,
    total: amount_total / 100,
    paymentStatus: 'paid',
    paymentProvider: 'stripe',
    paymentRef: sessionData.id,
    status: 'new',
    source: 'stripe_webhook',
  };
  
  console.log('Creating magnet order with data:', JSON.stringify(magnetOrderData, null, 2));
  
  // Create the main order with retry mechanism
  const magnetOrder = await createOrderWithRetry(magnetOrderData, sessionData);
  
  console.log('✅ Successfully created magnet order:', magnetOrder.id);
  
  return magnetOrder;
}

/**
 * Check if event has already been processed for this order
 */
async function isEventAlreadyProcessed(order: any, eventId: string): Promise<boolean> {
  if (order.lastProcessedEventId === eventId) {
    return true;
  }
  
  // Also check if payment confirmation emails were already sent
  if (order.emailConfirmationsSentAt) {
    return true;
  }
  
  return false;
}

/**
 * Mark order as paid and update payment information
 */
async function markOrderAsPaid(order: any, orderType: 'mls' | 'magnet', event: Stripe.Event, eventData: any): Promise<void> {
  const updateData: any = {
    status: 'paid',
    paidAt: new Date(),
    lastProcessedEventId: event.id
  };

  // Extract payment information from event
  if (eventData.payment_intent) {
    updateData.paymentIntentId = typeof eventData.payment_intent === 'string' 
      ? eventData.payment_intent 
      : eventData.payment_intent.id;
  }

  if (eventData.id && event.type === 'checkout.session.completed') {
    updateData.checkoutSessionId = eventData.id;
  }

  if (eventData.amount_total) {
    updateData.amountReceived = eventData.amount_total;
  } else if (eventData.amount) {
    updateData.amountReceived = eventData.amount;
  }

  if (orderType === 'mls') {
    await storage.updateMlsOrder(order.id, updateData);
    
    // Create audit event
    await storage.createMlsAuditEvent({
      orderId: order.id,
      actor: 'system',
      type: 'payment_succeeded',
      data: {
        eventId: event.id,
        eventType: event.type,
        amountReceived: updateData.amountReceived,
        paymentIntentId: updateData.paymentIntentId,
        checkoutSessionId: updateData.checkoutSessionId
      }
    });
  } else if (orderType === 'magnet') {
    // Magnet orders are created as 'confirmed' and 'paid' from Stripe session
    // No additional status update needed as they start in the correct state
    console.log(`Magnet order ${order.id} already in correct state: confirmed/paid`);
  }
}

/**
 * Send payment confirmation emails for the order
 */
async function sendPaymentConfirmationEmails(order: any, orderType: 'mls' | 'magnet'): Promise<boolean> {
  try {
    if (orderType === 'mls') {
      // Generate LSA PDF if not already generated
      let lsaPdfUrl: string | undefined;
      try {
        const existingAgreements = await storage.getMlsAgreementByOrderId(order.id);
        if (existingAgreements && existingAgreements.pdfUrl) {
          lsaPdfUrl = existingAgreements.pdfUrl;
        } else {
          // Generate new LSA
          const agreement = await generateListingServiceAgreement(order);
          lsaPdfUrl = agreement?.pdfUrl;
        }
      } catch (error) {
        console.error('Error generating/retrieving LSA:', error);
        // Continue without LSA - can be generated later
      }

      // Send MLS payment confirmation
      const emailSuccess = await sendMlsPaymentConfirmation(order, lsaPdfUrl);
      
      if (emailSuccess) {
        console.log(`✅ MLS payment confirmation emails sent for order ${order.id}`);
        return true;
      } else {
        console.error(`❌ Failed to send MLS payment confirmation emails for order ${order.id}`);
        return false;
      }
    } else if (orderType === 'magnet') {
      // Send Magnet payment confirmation
      const orderData = {
        orderId: order.id,
        plan: order.status || 'Magnet Order',
        priceCents: Math.round((order.total || 0) * 100), // Convert dollars to cents
        email: order.customerEmail,
        phone: order.customerPhone || '',
        address: `${order.shipAddressLine1 || ''} ${order.shipCity || ''} ${order.shipState || ''} ${order.shipZip || ''}`.trim(),
        amountReceived: Math.round((order.total || 0) * 100),
        paymentIntentId: order.paymentRef || 'magnet_order'
      };

      const emailSuccess = await sendMagnetPaymentConfirmation(orderData);
      
      if (emailSuccess) {
        console.log(`✅ Magnet payment confirmation emails sent for order ${order.id}`);
        return true;
      } else {
        console.error(`❌ Failed to send Magnet payment confirmation emails for order ${order.id}`);
        return false;
      }
    }
  } catch (error) {
    console.error('Error sending payment confirmation emails:', error);
    return false;
  }
  
  return false; // Default fallback
}

/**
 * Mark event as processed WITHOUT marking emails as sent (for failed email attempts)
 */
async function markEventAsProcessedWithoutEmail(order: any, orderType: 'mls' | 'magnet', eventId: string): Promise<void> {
  const updateData = {
    lastProcessedEventId: eventId
    // NOT setting emailConfirmationsSentAt since emails failed
  };

  if (orderType === 'mls') {
    await storage.updateMlsOrder(order.id, updateData);
    
    // Create audit event for failed email
    await storage.createMlsAuditEvent({
      orderId: order.id,
      actor: 'system',
      type: 'email_failed',
      data: {
        emailType: 'payment_confirmation',
        eventId: eventId,
        failedAt: new Date()
      }
    });
  }
  // Magnet orders handled above
}

/**
 * Mark event as processed for idempotency
 */
async function markEventAsProcessed(order: any, orderType: 'mls' | 'magnet', eventId: string): Promise<void> {
  const updateData = {
    emailConfirmationsSentAt: new Date(),
    lastProcessedEventId: eventId
  };

  if (orderType === 'mls') {
    await storage.updateMlsOrder(order.id, updateData);
    
    // Create audit event for email sent
    await storage.createMlsAuditEvent({
      orderId: order.id,
      actor: 'system',
      type: 'email_sent',
      data: {
        emailType: 'payment_confirmation',
        eventId: eventId,
        sentAt: updateData.emailConfirmationsSentAt
      }
    });
  }
  // Magnet orders handled above
}