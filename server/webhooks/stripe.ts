import { Request, Response } from 'express';
import { storage } from '../storage';
import { sendMlsPaymentConfirmation, sendMagnetPaymentConfirmation } from '../services/notifyPaid';
import { generateListingServiceAgreement } from '../services/mlsPdfGenerator';

// Dynamic import for Stripe to handle ES module compatibility
let stripe: any = null;

async function getStripe() {
  if (!stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY environment variable is not set');
    }
    
    // Handle different import patterns for Stripe constructor
    const stripeModule = await import('stripe');
    const StripeCtor = stripeModule.default ?? stripeModule.Stripe ?? stripeModule;
    
    if (!StripeCtor || typeof StripeCtor !== 'function') {
      throw new Error('Failed to import Stripe constructor');
    }
    
    stripe = new StripeCtor(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2024-09-30.acacia'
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
    // TODO: Implement when magnet order storage is available
    // const magnetOrder = await storage.getMagnetOrder(orderReference.orderId);
    // if (magnetOrder) {
    //   return { order: magnetOrder, orderType: 'magnet' };
    // }
  }

  // Strategy 2: Fallback matching by email + amount for recent orders
  if (eventData.customer_details?.email && eventData.amount_total) {
    const email = eventData.customer_details.email;
    const amountCents = eventData.amount_total;
    
    console.log(`Fallback matching: email=${email}, amount=${amountCents}`);
    
    // Look for recent MLS orders with matching email and amount
    try {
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
  }
  // TODO: Add magnet order update when available
  // else if (orderType === 'magnet') {
  //   await storage.updateMagnetOrder(order.id, updateData);
  // }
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
        const existingAgreements = await storage.getMlsAgreementsByOrderId(order.id);
        if (existingAgreements.length > 0 && existingAgreements[0].pdfUrl) {
          lsaPdfUrl = existingAgreements[0].pdfUrl;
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
        plan: order.plan || 'Magnet Order',
        priceCents: order.priceCents || order.amount || 0,
        email: order.email,
        phone: order.phone || '',
        address: order.address || '',
        amountReceived: order.amountReceived,
        paymentIntentId: order.paymentIntentId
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
  // TODO: Add magnet order update when available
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
  // TODO: Add magnet order update when available
}