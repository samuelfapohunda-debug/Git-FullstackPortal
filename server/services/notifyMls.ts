import { sendEmail } from '../emailService';
import { MlsOrder } from '@shared/schema';

export interface MlsNotificationService {
  sendOrderConfirmation(orderData: MlsOrder): Promise<boolean>;
  sendAdminOrderNotification(orderData: MlsOrder): Promise<boolean>;
  sendPaymentConfirmation(orderData: MlsOrder): Promise<boolean>;
  sendLSAGenerated(orderData: MlsOrder, lsaUrl: string): Promise<boolean>;
  sendStatusUpdate(orderData: MlsOrder, previousStatus: string, newStatus: string): Promise<boolean>;
}

export class MlsEmailService implements MlsNotificationService {
  private getServiceFee(priceCents: number): string {
    return (priceCents / 100).toFixed(2);
  }

  private getPropertyAddress(orderData: MlsOrder): string {
    return orderData.unit 
      ? `${orderData.street}, ${orderData.unit}, ${orderData.city}, ${orderData.state} ${orderData.zip}`
      : `${orderData.street}, ${orderData.city}, ${orderData.state} ${orderData.zip}`;
  }

  private formatPlanName(plan: string): string {
    switch (plan) {
      case 'basic': return 'Basic ($99)';
      case 'premium': return 'Premium ($299)';
      case 'full_service': return 'Full Service ($999)';
      default: return plan;
    }
  }

  async sendOrderConfirmation(orderData: MlsOrder): Promise<boolean> {
    try {
      const serviceFee = this.getServiceFee(orderData.priceCents);
      const propertyAddress = this.getPropertyAddress(orderData);
      const planName = this.formatPlanName(orderData.plan);

      const subject = `Order Confirmation - MLS Listing Service (Order #${orderData.id})`;
      
      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #f8f9fa; padding: 20px; text-align: center;">
            <h1 style="color: #333; margin: 0;">UpKeepQR</h1>
            <p style="color: #666; margin: 5px 0;">Professional Real Estate Services</p>
          </div>
          
          <div style="padding: 30px 20px;">
            <h2 style="color: #333;">Thank You for Your MLS Listing Order!</h2>
            
            <p>Dear Valued Customer,</p>
            
            <p>We've received your MLS listing order and are excited to help you get your property listed. Here are the details of your order:</p>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Order Details</h3>
              <p><strong>Order ID:</strong> ${orderData.id}</p>
              <p><strong>Service Plan:</strong> ${planName}</p>
              <p><strong>Service Fee:</strong> $${serviceFee}</p>
              <p><strong>Order Status:</strong> ${orderData.status}</p>
            </div>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Property Information</h3>
              <p><strong>Address:</strong> ${propertyAddress}</p>
              <p><strong>Contact Email:</strong> ${orderData.email}</p>
              <p><strong>Contact Phone:</strong> ${orderData.phone}</p>
            </div>
            
            <div style="margin: 30px 0;">
              <h3 style="color: #333;">What Happens Next?</h3>
              <ol style="line-height: 1.6;">
                <li>Complete payment using the secure checkout link provided</li>
                <li>Our team will review your order within 1-2 business days</li>
                <li>We'll generate your Listing Service Agreement for signature</li>
                <li>Your property will be listed on the MLS within 1-2 business days after completion</li>
              </ol>
            </div>
            
            <div style="background-color: #e7f3ff; padding: 15px; border-radius: 8px; border-left: 4px solid #007bff;">
              <p style="margin: 0;"><strong>Need Help?</strong></p>
              <p style="margin: 5px 0 0 0;">Contact our support team at <a href="mailto:info@upkeepqr.com">info@upkeepqr.com</a> or reference Order #${orderData.id}</p>
            </div>
          </div>
          
          <div style="background-color: #f8f9fa; padding: 20px; text-align: center; color: #666;">
            <p style="margin: 0;">© 2025 UpKeepQR. All rights reserved.</p>
            <p style="margin: 5px 0 0 0;">Professional Real Estate Services</p>
          </div>
        </div>
      `;

      const textContent = `
        UpKeepQR - Order Confirmation
        
        Thank you for your MLS listing order!
        
        Order Details:
        - Order ID: ${orderData.id}
        - Service Plan: ${planName}
        - Service Fee: $${serviceFee}
        - Order Status: ${orderData.status}
        
        Property Information:
        - Address: ${propertyAddress}
        - Contact Email: ${orderData.email}
        - Contact Phone: ${orderData.phone}
        
        What Happens Next?
        1. Complete payment using the secure checkout link provided
        2. Our team will review your order within 1-2 business days
        3. We'll generate your Listing Service Agreement for signature
        4. Your property will be listed on the MLS within 1-2 business days after completion
        
        Need help? Contact info@upkeepqr.com and reference Order #${orderData.id}
      `;

      return await sendEmail({
        to: orderData.email,
        from: process.env.FROM_EMAIL || 'info@upkeepqr.com',
        subject,
        text: textContent,
        html: htmlContent
      });
    } catch (error) {
      console.error('Error sending order confirmation email:', error);
      return false;
    }
  }

  async sendAdminOrderNotification(orderData: MlsOrder): Promise<boolean> {
    try {
      const serviceFee = this.getServiceFee(orderData.priceCents);
      const propertyAddress = this.getPropertyAddress(orderData);
      const planName = this.formatPlanName(orderData.plan);

      const subject = `New MLS Order Received - ${planName} (Order #${orderData.id})`;
      
      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #dc3545; color: white; padding: 20px; text-align: center;">
            <h1 style="margin: 0;">New MLS Order Alert</h1>
            <p style="margin: 5px 0;">Action Required - Admin Review Needed</p>
          </div>
          
          <div style="padding: 30px 20px;">
            <h2 style="color: #333;">New MLS Listing Order Received</h2>
            
            <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 8px; margin: 20px 0;">
              <p style="margin: 0; color: #856404;"><strong>Status:</strong> ${orderData.status}</p>
              <p style="margin: 5px 0 0 0; color: #856404;">This order requires admin review and processing.</p>
            </div>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Order Details</h3>
              <p><strong>Order ID:</strong> ${orderData.id}</p>
              <p><strong>Service Plan:</strong> ${planName}</p>
              <p><strong>Service Fee:</strong> $${serviceFee}</p>
              <p><strong>Created:</strong> ${new Date(orderData.createdAt || '').toLocaleString()}</p>
            </div>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Customer & Property Info</h3>
              <p><strong>Customer Email:</strong> <a href="mailto:${orderData.email}">${orderData.email}</a></p>
              <p><strong>Customer Phone:</strong> <a href="tel:${orderData.phone}">${orderData.phone}</a></p>
              <p><strong>Property Address:</strong> ${propertyAddress}</p>
              ${orderData.notes ? `<p><strong>Customer Notes:</strong> ${orderData.notes}</p>` : ''}
            </div>
            
            <div style="margin: 30px 0;">
              <h3 style="color: #333;">Required Actions:</h3>
              <ul style="line-height: 1.6;">
                <li>Review order details and customer information</li>
                <li>Verify payment status if applicable</li>
                <li>Generate and send Listing Service Agreement</li>
                <li>Update order status as processing progresses</li>
              </ul>
            </div>
            
            <div style="text-align: center; margin: 30px 0;">
              <a href="${process.env.FRONTEND_URL || 'https://upkeepqr.com'}/admin" 
                 style="background-color: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
                View Admin Dashboard
              </a>
            </div>
          </div>
          
          <div style="background-color: #f8f9fa; padding: 20px; text-align: center; color: #666;">
            <p style="margin: 0;">UpKeepQR Admin System</p>
            <p style="margin: 5px 0 0 0;">Order #${orderData.id} - ${new Date().toLocaleString()}</p>
          </div>
        </div>
      `;

      const textContent = `
        NEW MLS ORDER ALERT - Action Required
        
        Order Details:
        - Order ID: ${orderData.id}
        - Service Plan: ${planName}
        - Service Fee: $${serviceFee}
        - Status: ${orderData.status}
        - Created: ${new Date(orderData.createdAt || '').toLocaleString()}
        
        Customer & Property Info:
        - Customer Email: ${orderData.email}
        - Customer Phone: ${orderData.phone}
        - Property Address: ${propertyAddress}
        ${orderData.notes ? `- Customer Notes: ${orderData.notes}` : ''}
        
        Required Actions:
        1. Review order details and customer information
        2. Verify payment status if applicable
        3. Generate and send Listing Service Agreement
        4. Update order status as processing progresses
        
        View Admin Dashboard: ${process.env.FRONTEND_URL || 'https://upkeepqr.com'}/admin
      `;

      // Send to admin emails from environment
      const adminEmails = process.env.ADMIN_EMAILS?.split(',') || ['admin@upkeepqr.com'];
      
      const promises = adminEmails.map(adminEmail => 
        sendEmail({
          to: adminEmail.trim(),
          from: process.env.FROM_EMAIL || 'info@upkeepqr.com',
          subject,
          text: textContent,
          html: htmlContent
        })
      );

      const results = await Promise.all(promises);
      return results.every(result => result);
    } catch (error) {
      console.error('Error sending admin notification email:', error);
      return false;
    }
  }

  async sendPaymentConfirmation(orderData: MlsOrder): Promise<boolean> {
    try {
      const serviceFee = this.getServiceFee(orderData.priceCents);
      const propertyAddress = this.getPropertyAddress(orderData);
      const planName = this.formatPlanName(orderData.plan);

      const subject = `Payment Confirmed - MLS Listing Order #${orderData.id}`;
      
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
              <p style="margin: 0; color: #155724;"><strong>Payment Status:</strong> ✅ Confirmed</p>
              <p style="margin: 5px 0 0 0; color: #155724;">Amount: $${serviceFee}</p>
            </div>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Order Summary</h3>
              <p><strong>Order ID:</strong> ${orderData.id}</p>
              <p><strong>Service Plan:</strong> ${planName}</p>
              <p><strong>Property:</strong> ${propertyAddress}</p>
              <p><strong>Order Status:</strong> ${orderData.status}</p>
            </div>
            
            <div style="margin: 30px 0;">
              <h3 style="color: #333;">What Happens Next?</h3>
              <ol style="line-height: 1.6;">
                <li>Our team will review your order within 1-2 business days</li>
                <li>We'll prepare your Listing Service Agreement</li>
                <li>You'll receive the agreement for electronic signature</li>
                <li>Your property will be listed on the MLS within 1-2 business days after completion</li>
              </ol>
            </div>
            
            <div style="background-color: #e7f3ff; padding: 15px; border-radius: 8px; border-left: 4px solid #007bff;">
              <p style="margin: 0;"><strong>Questions?</strong></p>
              <p style="margin: 5px 0 0 0;">We're here to help! Contact us at <a href="mailto:info@upkeepqr.com">info@upkeepqr.com</a> with Order #${orderData.id}</p>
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
        - Amount: $${serviceFee}
        - Status: Confirmed
        - Order ID: ${orderData.id}
        
        Order Summary:
        - Service Plan: ${planName}
        - Property: ${propertyAddress}
        - Order Status: ${orderData.status}
        
        What Happens Next?
        1. Our team will review your order within 1-2 business days
        2. We'll prepare your Listing Service Agreement
        3. You'll receive the agreement for electronic signature
        4. Your property will be listed on the MLS within 1-2 business days after completion
        
        Questions? Contact info@upkeepqr.com with Order #${orderData.id}
      `;

      return await sendEmail({
        to: orderData.email,
        from: process.env.FROM_EMAIL || 'info@upkeepqr.com',
        subject,
        text: textContent,
        html: htmlContent
      });
    } catch (error) {
      console.error('Error sending payment confirmation email:', error);
      return false;
    }
  }

  async sendLSAGenerated(orderData: MlsOrder, lsaUrl: string): Promise<boolean> {
    try {
      const serviceFee = this.getServiceFee(orderData.priceCents);
      const propertyAddress = this.getPropertyAddress(orderData);

      const subject = `Listing Service Agreement Ready - Order #${orderData.id}`;
      
      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #007bff; color: white; padding: 20px; text-align: center;">
            <h1 style="margin: 0;">📋 Agreement Ready for Review</h1>
            <p style="margin: 5px 0;">Your Listing Service Agreement is ready for signature</p>
          </div>
          
          <div style="padding: 30px 20px;">
            <h2 style="color: #333;">Your Listing Service Agreement is Ready!</h2>
            
            <p>We've prepared your Listing Service Agreement based on your order details. Please review and let us know if you have any questions.</p>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Agreement Details</h3>
              <p><strong>Order ID:</strong> ${orderData.id}</p>
              <p><strong>Property:</strong> ${propertyAddress}</p>
              <p><strong>Service Fee:</strong> $${serviceFee}</p>
            </div>
            
            <div style="text-align: center; margin: 30px 0;">
              <a href="${lsaUrl}" 
                 style="background-color: #28a745; color: white; padding: 15px 30px; text-decoration: none; border-radius: 8px; display: inline-block; font-size: 16px; font-weight: bold;">
                📥 Download Agreement (PDF)
              </a>
            </div>
            
            <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 8px; margin: 20px 0;">
              <p style="margin: 0; color: #856404;"><strong>Next Steps:</strong></p>
              <ol style="margin: 10px 0 0 20px; color: #856404;">
                <li>Download and review the Listing Service Agreement</li>
                <li>Contact us if you have any questions or need modifications</li>
                <li>We'll proceed with MLS listing once everything is confirmed</li>
              </ol>
            </div>
            
            <div style="background-color: #e7f3ff; padding: 15px; border-radius: 8px; border-left: 4px solid #007bff;">
              <p style="margin: 0;"><strong>Questions or Concerns?</strong></p>
              <p style="margin: 5px 0 0 0;">Contact us at <a href="mailto:info@upkeepqr.com">info@upkeepqr.com</a> with Order #${orderData.id}</p>
            </div>
          </div>
          
          <div style="background-color: #f8f9fa; padding: 20px; text-align: center; color: #666;">
            <p style="margin: 0;">© 2025 UpKeepQR. All rights reserved.</p>
          </div>
        </div>
      `;

      const textContent = `
        📋 LISTING SERVICE AGREEMENT READY - Order #${orderData.id}
        
        Your Listing Service Agreement is ready for review!
        
        Agreement Details:
        - Order ID: ${orderData.id}
        - Property: ${propertyAddress}
        - Service Fee: $${serviceFee}
        
        Download Agreement: ${lsaUrl}
        
        Next Steps:
        1. Download and review the Listing Service Agreement
        2. Contact us if you have any questions or need modifications
        3. We'll proceed with MLS listing once everything is confirmed
        
        Questions? Contact info@upkeepqr.com with Order #${orderData.id}
      `;

      return await sendEmail({
        to: orderData.email,
        from: process.env.FROM_EMAIL || 'info@upkeepqr.com',
        subject,
        text: textContent,
        html: htmlContent
      });
    } catch (error) {
      console.error('Error sending LSA generated email:', error);
      return false;
    }
  }

  async sendStatusUpdate(orderData: MlsOrder, previousStatus: string, newStatus: string): Promise<boolean> {
    try {
      const statusMessages = {
        'info_saved': 'Order information saved - awaiting payment',
        'payment_pending': 'Payment is being processed',
        'paid': 'Payment confirmed - order in review queue',
        'needs_info': 'Additional information required',
        'in_review': 'Order under review by our team',
        'approved': 'Order approved - preparing MLS listing',
        'submitted_to_mls': 'Listing submitted to MLS',
        'live': 'Property is now live on the MLS!',
        'canceled': 'Order has been canceled'
      };

      const currentStatusMessage = statusMessages[newStatus as keyof typeof statusMessages] || newStatus;
      const propertyAddress = this.getPropertyAddress(orderData);

      const subject = `Status Update: ${currentStatusMessage} - Order #${orderData.id}`;
      
      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #007bff; color: white; padding: 20px; text-align: center;">
            <h1 style="margin: 0;">📊 Order Status Update</h1>
            <p style="margin: 5px 0;">Order #${orderData.id}</p>
          </div>
          
          <div style="padding: 30px 20px;">
            <h2 style="color: #333;">Status Update for Your MLS Listing Order</h2>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Current Status</h3>
              <p style="font-size: 18px; margin: 0;"><strong>${currentStatusMessage}</strong></p>
            </div>
            
            <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #333;">Order Information</h3>
              <p><strong>Order ID:</strong> ${orderData.id}</p>
              <p><strong>Property:</strong> ${propertyAddress}</p>
              <p><strong>Previous Status:</strong> ${statusMessages[previousStatus as keyof typeof statusMessages] || previousStatus}</p>
              <p><strong>Updated:</strong> ${new Date().toLocaleString()}</p>
            </div>
            
            ${newStatus === 'live' ? `
            <div style="background-color: #d4edda; border: 1px solid #c3e6cb; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #155724;">🎉 Congratulations!</h3>
              <p style="color: #155724; margin: 0;">Your property is now live on the MLS and being syndicated to major real estate websites. Potential buyers can now find and view your listing.</p>
            </div>
            ` : ''}
            
            ${newStatus === 'needs_info' ? `
            <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <h3 style="margin-top: 0; color: #856404;">📋 Action Required</h3>
              <p style="color: #856404; margin: 0;">We need some additional information to complete your listing. Please check your email or contact us for details on what's needed.</p>
            </div>
            ` : ''}
            
            <div style="background-color: #e7f3ff; padding: 15px; border-radius: 8px; border-left: 4px solid #007bff;">
              <p style="margin: 0;"><strong>Questions?</strong></p>
              <p style="margin: 5px 0 0 0;">Contact us at <a href="mailto:info@upkeepqr.com">info@upkeepqr.com</a> with Order #${orderData.id}</p>
            </div>
          </div>
          
          <div style="background-color: #f8f9fa; padding: 20px; text-align: center; color: #666;">
            <p style="margin: 0;">© 2025 UpKeepQR. All rights reserved.</p>
          </div>
        </div>
      `;

      const textContent = `
        STATUS UPDATE - Order #${orderData.id}
        
        Current Status: ${currentStatusMessage}
        
        Order Information:
        - Order ID: ${orderData.id}
        - Property: ${propertyAddress}
        - Previous Status: ${statusMessages[previousStatus as keyof typeof statusMessages] || previousStatus}
        - Updated: ${new Date().toLocaleString()}
        
        ${newStatus === 'live' ? '🎉 Congratulations! Your property is now live on the MLS.' : ''}
        ${newStatus === 'needs_info' ? '📋 Action Required: Additional information needed.' : ''}
        
        Questions? Contact info@upkeepqr.com with Order #${orderData.id}
      `;

      return await sendEmail({
        to: orderData.email,
        from: process.env.FROM_EMAIL || 'info@upkeepqr.com',
        subject,
        text: textContent,
        html: htmlContent
      });
    } catch (error) {
      console.error('Error sending status update email:', error);
      return false;
    }
  }
}

// Export singleton instance
export const mlsEmailService = new MlsEmailService();
export default mlsEmailService;