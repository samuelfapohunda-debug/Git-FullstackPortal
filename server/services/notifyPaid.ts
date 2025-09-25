import { sendEmail } from '../emailService';
import { MlsOrder } from '@shared/schema';
import { generateListingServiceAgreement } from './mlsPdfGenerator';

export interface PaymentEmailData {
  orderId: string;
  plan: string;
  priceCents: number;
  email: string;
  phone: string;
  address: string;
  amountReceived?: number;
  paymentIntentId?: string;
}

/**
 * Send MLS payment confirmation email to customer after successful Stripe payment
 * Includes LSA PDF preview and download links
 */
export async function sendMlsPaymentConfirmation(order: MlsOrder, lsaPdfUrl?: string): Promise<boolean> {
  try {
    const serviceFee = (order.priceCents / 100).toFixed(2);
    const amountPaid = order.amountReceived ? (order.amountReceived / 100).toFixed(2) : serviceFee;
    const propertyAddress = order.unit 
      ? `${order.street}, ${order.unit}, ${order.city}, ${order.state} ${order.zip}`
      : `${order.street}, ${order.city}, ${order.state} ${order.zip}`;
    
    const planName = {
      'basic': 'Basic ($99)',
      'premium': 'Premium ($299)', 
      'full_service': 'Full Service ($999)'
    }[order.plan] || order.plan;

    const subject = `✅ UpKeepQR: MLS order confirmed - Payment received (Order #${order.id})`;
    
    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background-color: #28a745; color: white; padding: 20px; text-align: center;">
          <h1 style="margin: 0;">✅ Payment Confirmed!</h1>
          <p style="margin: 5px 0;">Your MLS listing order is now being processed</p>
        </div>
        
        <div style="padding: 30px 20px;">
          <h2 style="color: #333;">Thank You for Your Payment!</h2>
          
          <p>Great news! We've successfully received your payment for the MLS listing service. Your order is now in our queue for processing.</p>
          
          <div style="background-color: #d4edda; border: 1px solid #c3e6cb; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0; color: #155724;"><strong>✅ Payment Status: Confirmed</strong></p>
            <p style="margin: 5px 0 0 0; color: #155724;">Amount Paid: $${amountPaid}</p>
            ${order.paymentIntentId ? `<p style="margin: 5px 0 0 0; color: #155724; font-size: 12px;">Payment ID: ${order.paymentIntentId}</p>` : ''}
          </div>
          
          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0; color: #333;">Order Summary</h3>
            <p><strong>Order ID:</strong> ${order.id}</p>
            <p><strong>Service Plan:</strong> ${planName}</p>
            <p><strong>Property:</strong> ${propertyAddress}</p>
            <p><strong>Order Status:</strong> Payment Confirmed</p>
          </div>

          ${lsaPdfUrl ? `
          <div style="background-color: #e7f3ff; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #007bff;">
            <h3 style="margin-top: 0; color: #333;">📋 Listing Service Agreement</h3>
            <p style="margin: 0;">Your Listing Service Agreement is ready for review:</p>
            <div style="text-align: center; margin: 15px 0;">
              <a href="${lsaPdfUrl}" 
                 style="background-color: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
                📥 Download Agreement (PDF)
              </a>
            </div>
            <p style="margin: 10px 0 0 0; font-size: 14px; color: #666;">Please review and let us know if you have any questions.</p>
          </div>
          ` : ''}
          
          <div style="margin: 30px 0;">
            <h3 style="color: #333;">What Happens Next?</h3>
            <ol style="line-height: 1.6;">
              <li>Our team will review your order within 1-2 business days</li>
              <li>We'll prepare your Listing Service Agreement (if not already provided)</li>
              <li>You'll receive the agreement for electronic signature</li>
              <li>Your property will be listed on the MLS within 1-2 business days after completion</li>
            </ol>
          </div>
          
          <div style="background-color: #e7f3ff; padding: 15px; border-radius: 8px; border-left: 4px solid #007bff;">
            <p style="margin: 0;"><strong>Questions?</strong></p>
            <p style="margin: 5px 0 0 0;">We're here to help! Contact us at <a href="mailto:support@upkeepqr.com">support@upkeepqr.com</a> with Order #${order.id}</p>
          </div>
        </div>
        
        <div style="background-color: #f8f9fa; padding: 20px; text-align: center; color: #666;">
          <p style="margin: 0;">© 2025 UpKeepQR. All rights reserved.</p>
          <p style="margin: 5px 0 0 0;">Professional Real Estate Services</p>
        </div>
      </div>
    `;

    const textContent = `
      ✅ PAYMENT CONFIRMED - UpKeepQR MLS Listing
      
      Thank you for your payment! Your MLS listing order is now being processed.
      
      Payment Details:
      - Amount Paid: $${amountPaid}
      - Status: ✅ Confirmed
      - Order ID: ${order.id}
      ${order.paymentIntentId ? `- Payment ID: ${order.paymentIntentId}` : ''}
      
      Order Summary:
      - Service Plan: ${planName}
      - Property: ${propertyAddress}
      - Order Status: Payment Confirmed
      
      ${lsaPdfUrl ? `Listing Service Agreement: ${lsaPdfUrl}` : ''}
      
      What Happens Next:
      1. Our team will review your order within 1-2 business days
      2. We'll prepare your Listing Service Agreement (if not already provided)
      3. You'll receive the agreement for electronic signature
      4. Your property will be listed on the MLS within 1-2 business days after completion
      
      Questions? Contact support@upkeepqr.com with Order #${order.id}
    `;

    // Send to customer
    const customerEmailSuccess = await sendEmail({
      to: order.email,
      from: process.env.FROM_EMAIL || 'support@upkeepqr.com',
      subject,
      text: textContent,
      html: htmlContent
    });

    // Send admin copy
    const adminEmails = process.env.ADMIN_EMAILS?.split(',') || ['support@upkeepqr.com'];
    const adminSubject = `✅ Payment Confirmed: MLS Order #${order.id} - ${planName}`;
    
    const adminPromises = adminEmails.map(adminEmail => 
      sendEmail({
        to: adminEmail.trim(),
        from: process.env.FROM_EMAIL || 'support@upkeepqr.com',
        subject: adminSubject,
        text: `PAYMENT CONFIRMED - Order #${order.id}\n\nCustomer: ${order.email}\nPlan: ${planName}\nAmount: $${amountPaid}\nProperty: ${propertyAddress}\n\n${lsaPdfUrl ? `LSA: ${lsaPdfUrl}` : 'LSA pending'}`,
        html: `<h2>✅ Payment Confirmed - Order #${order.id}</h2>
               <p><strong>Customer:</strong> ${order.email}</p>
               <p><strong>Plan:</strong> ${planName}</p>
               <p><strong>Amount:</strong> $${amountPaid}</p>
               <p><strong>Property:</strong> ${propertyAddress}</p>
               ${lsaPdfUrl ? `<p><strong>LSA:</strong> <a href="${lsaPdfUrl}">Download PDF</a></p>` : '<p><strong>LSA:</strong> Pending generation</p>'}`
      })
    );

    const adminResults = await Promise.all(adminPromises);
    return customerEmailSuccess && adminResults.every(result => result);
  } catch (error) {
    console.error('Error sending MLS payment confirmation email:', error);
    return false;
  }
}

/**
 * Send Magnet payment confirmation email to customer after successful Stripe payment
 */
export async function sendMagnetPaymentConfirmation(orderData: PaymentEmailData): Promise<boolean> {
  try {
    const serviceFee = (orderData.priceCents / 100).toFixed(2);
    const amountPaid = orderData.amountReceived ? (orderData.amountReceived / 100).toFixed(2) : serviceFee;

    const subject = `✅ UpKeepQR: Magnet order confirmed - Payment received (Order #${orderData.orderId})`;
    
    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background-color: #28a745; color: white; padding: 20px; text-align: center;">
          <h1 style="margin: 0;">✅ Payment Confirmed!</h1>
          <p style="margin: 5px 0;">Your magnet order is now being processed</p>
        </div>
        
        <div style="padding: 30px 20px;">
          <h2 style="color: #333;">Thank You for Your Payment!</h2>
          
          <p>Great news! We've successfully received your payment for your UpKeepQR magnet order. Your order is now being prepared for production and shipping.</p>
          
          <div style="background-color: #d4edda; border: 1px solid #c3e6cb; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0; color: #155724;"><strong>✅ Payment Status: Confirmed</strong></p>
            <p style="margin: 5px 0 0 0; color: #155724;">Amount Paid: $${amountPaid}</p>
            ${orderData.paymentIntentId ? `<p style="margin: 5px 0 0 0; color: #155724; font-size: 12px;">Payment ID: ${orderData.paymentIntentId}</p>` : ''}
          </div>
          
          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0; color: #333;">Order Summary</h3>
            <p><strong>Order ID:</strong> ${orderData.orderId}</p>
            <p><strong>Plan:</strong> ${orderData.plan}</p>
            <p><strong>Amount:</strong> $${serviceFee}</p>
            <p><strong>Order Status:</strong> Payment Confirmed</p>
          </div>
          
          <div style="margin: 30px 0;">
            <h3 style="color: #333;">What Happens Next?</h3>
            <ol style="line-height: 1.6;">
              <li>Our team will prepare your magnet order for production</li>
              <li>Your magnets will be printed and quality-checked</li>
              <li>We'll ship your order to the address provided</li>
              <li>You'll receive tracking information once shipped</li>
            </ol>
          </div>
          
          <div style="background-color: #e7f3ff; padding: 15px; border-radius: 8px; border-left: 4px solid #007bff;">
            <p style="margin: 0;"><strong>Questions?</strong></p>
            <p style="margin: 5px 0 0 0;">We're here to help! Contact us at <a href="mailto:support@upkeepqr.com">support@upkeepqr.com</a> with Order #${orderData.orderId}</p>
          </div>
        </div>
        
        <div style="background-color: #f8f9fa; padding: 20px; text-align: center; color: #666;">
          <p style="margin: 0;">© 2025 UpKeepQR. All rights reserved.</p>
          <p style="margin: 5px 0 0 0;">Professional Real Estate Services</p>
        </div>
      </div>
    `;

    const textContent = `
      ✅ PAYMENT CONFIRMED - UpKeepQR Magnet Order
      
      Thank you for your payment! Your magnet order is now being processed.
      
      Payment Details:
      - Amount Paid: $${amountPaid}
      - Status: ✅ Confirmed
      - Order ID: ${orderData.orderId}
      ${orderData.paymentIntentId ? `- Payment ID: ${orderData.paymentIntentId}` : ''}
      
      Order Summary:
      - Plan: ${orderData.plan}
      - Amount: $${serviceFee}
      - Order Status: Payment Confirmed
      
      What Happens Next:
      1. Our team will prepare your magnet order for production
      2. Your magnets will be printed and quality-checked
      3. We'll ship your order to the address provided
      4. You'll receive tracking information once shipped
      
      Questions? Contact support@upkeepqr.com with Order #${orderData.orderId}
    `;

    // Send to customer
    const customerEmailSuccess = await sendEmail({
      to: orderData.email,
      from: process.env.FROM_EMAIL || 'support@upkeepqr.com',
      subject,
      text: textContent,
      html: htmlContent
    });

    // Send admin copy
    const adminEmails = process.env.ADMIN_EMAILS?.split(',') || ['support@upkeepqr.com'];
    const adminSubject = `✅ Payment Confirmed: Magnet Order #${orderData.orderId} - ${orderData.plan}`;
    
    const adminPromises = adminEmails.map(adminEmail => 
      sendEmail({
        to: adminEmail.trim(),
        from: process.env.FROM_EMAIL || 'support@upkeepqr.com',
        subject: adminSubject,
        text: `PAYMENT CONFIRMED - Order #${orderData.orderId}\n\nCustomer: ${orderData.email}\nPlan: ${orderData.plan}\nAmount: $${amountPaid}`,
        html: `<h2>✅ Payment Confirmed - Order #${orderData.orderId}</h2>
               <p><strong>Customer:</strong> ${orderData.email}</p>
               <p><strong>Plan:</strong> ${orderData.plan}</p>
               <p><strong>Amount:</strong> $${amountPaid}</p>`
      })
    );

    const adminResults = await Promise.all(adminPromises);
    return customerEmailSuccess && adminResults.every(result => result);
  } catch (error) {
    console.error('Error sending Magnet payment confirmation email:', error);
    return false;
  }
}