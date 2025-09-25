// SendGrid email service integration
import { MailService } from '@sendgrid/mail';

if (!process.env.SENDGRID_API_KEY) {
  throw new Error("SENDGRID_API_KEY environment variable must be set");
}

const mailService = new MailService();
mailService.setApiKey(process.env.SENDGRID_API_KEY);

interface EmailParams {
  to: string;
  from: string;
  subject: string;
  text?: string;
  html?: string;
}

export async function sendEmail(params: EmailParams): Promise<boolean> {
  try {
    await mailService.send({
      to: params.to,
      from: params.from,
      subject: params.subject,
      text: params.text || '',
      html: params.html || '',
    });
    console.log(`Email sent successfully to ${params.to}`);
    return true;
  } catch (error) {
    console.error('SendGrid email error:', error);
    return false;
  }
}

// MLS order notification template
export async function sendMlsOrderNotification(orderData: any): Promise<boolean> {
  const { FROM_EMAIL, FROM_NAME } = process.env;
  
  if (!FROM_EMAIL) {
    console.error('FROM_EMAIL environment variable not set');
    return false;
  }

  const supportEmail = "support@upkeepqr.com";
  const fromEmail = FROM_EMAIL;
  const fromName = FROM_NAME || "UpKeepQR System";

  // Create email content
  const subject = `New MLS Order Placed - ${orderData.plan.toUpperCase()} Plan`;
  
  const htmlContent = `
    <h2>New MLS Order Notification</h2>
    <p>A new MLS order has been placed on UpKeepQR.</p>
    
    <h3>Order Details:</h3>
    <ul>
      <li><strong>Order ID:</strong> ${orderData.id}</li>
      <li><strong>Plan:</strong> ${orderData.plan.toUpperCase()}</li>
      <li><strong>Price:</strong> $${(orderData.price / 100).toFixed(2)}</li>
      <li><strong>Status:</strong> ${orderData.status}</li>
    </ul>
    
    <h3>Property Information:</h3>
    <ul>
      <li><strong>Address:</strong> ${orderData.address}</li>
      <li><strong>City:</strong> ${orderData.city}</li>
      <li><strong>State:</strong> ${orderData.state}</li>
      <li><strong>ZIP:</strong> ${orderData.zip}</li>
      <li><strong>Property Type:</strong> ${orderData.property_type}</li>
      <li><strong>Bedrooms:</strong> ${orderData.bedrooms}</li>
      <li><strong>Bathrooms:</strong> ${orderData.bathrooms}</li>
      <li><strong>Square Feet:</strong> ${orderData.square_feet}</li>
    </ul>
    
    <h3>Customer Information:</h3>
    <ul>
      <li><strong>Name:</strong> ${orderData.customer_name}</li>
      <li><strong>Email:</strong> ${orderData.customer_email}</li>
      <li><strong>Phone:</strong> ${orderData.customer_phone}</li>
    </ul>
    
    <h3>Additional Details:</h3>
    <ul>
      <li><strong>Order Date:</strong> ${new Date(orderData.created_at).toLocaleString()}</li>
      ${orderData.notes ? `<li><strong>Notes:</strong> ${orderData.notes}</li>` : ''}
    </ul>
    
    <p>Please review this order and take appropriate action.</p>
    <p><em>This is an automated notification from UpKeepQR.</em></p>
  `;

  const textContent = `
New MLS Order Notification

A new MLS order has been placed on UpKeepQR.

Order Details:
- Order ID: ${orderData.id}
- Plan: ${orderData.plan.toUpperCase()}
- Price: $${(orderData.price / 100).toFixed(2)}
- Status: ${orderData.status}

Property Information:
- Address: ${orderData.address}
- City: ${orderData.city}
- State: ${orderData.state}
- ZIP: ${orderData.zip}
- Property Type: ${orderData.property_type}
- Bedrooms: ${orderData.bedrooms}
- Bathrooms: ${orderData.bathrooms}
- Square Feet: ${orderData.square_feet}

Customer Information:
- Name: ${orderData.customer_name}
- Email: ${orderData.customer_email}
- Phone: ${orderData.customer_phone}

Additional Details:
- Order Date: ${new Date(orderData.created_at).toLocaleString()}
${orderData.notes ? `- Notes: ${orderData.notes}` : ''}

Please review this order and take appropriate action.

This is an automated notification from UpKeepQR.
  `;

  return await sendEmail({
    to: supportEmail,
    from: `${fromName} <${fromEmail}>`,
    subject: subject,
    text: textContent,
    html: htmlContent,
  });
}

// Customer confirmation email template
export async function sendMlsOrderConfirmation(orderData: any): Promise<boolean> {
  const { FROM_EMAIL, FROM_NAME, REPLIT_DOMAINS } = process.env;
  
  if (!FROM_EMAIL) {
    console.error('FROM_EMAIL environment variable not set');
    return false;
  }

  const customerEmail = orderData.customer_email;
  const fromEmail = FROM_EMAIL;
  const fromName = FROM_NAME || "UpKeepQR";
  
  // Get the base URL for absolute photo URLs
  const baseUrl = REPLIT_DOMAINS ? `https://${REPLIT_DOMAINS.split(',')[0]}` : 'https://your-app.replit.app';

  // Create email content
  const subject = `Order Confirmation - ${orderData.plan.toUpperCase()} MLS Listing Service`;
  
  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background-color: #0066cc; color: white; padding: 20px; text-align: center;">
        <h1>Order Confirmation</h1>
        <p>Thank you for choosing UpKeepQR!</p>
      </div>
      
      <div style="padding: 20px;">
        <p>Dear Customer,</p>
        
        <p>We've received your MLS listing order and are excited to help you sell your property. Here are the details of your order:</p>
        
        <div style="background-color: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0;">
          <h3 style="color: #0066cc; margin-top: 0;">Order Summary</h3>
          <ul style="list-style: none; padding: 0;">
            <li><strong>Order ID:</strong> ${orderData.id}</li>
            <li><strong>Service:</strong> ${orderData.plan.toUpperCase()} MLS Listing</li>
            <li><strong>Price:</strong> $${(orderData.price / 100).toFixed(2)}</li>
            <li><strong>Status:</strong> ${orderData.status}</li>
            <li><strong>Order Date:</strong> ${new Date(orderData.created_at).toLocaleString()}</li>
          </ul>
        </div>
        
        <div style="background-color: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0;">
          <h3 style="color: #0066cc; margin-top: 0;">Property Details</h3>
          <ul style="list-style: none; padding: 0;">
            <li><strong>Address:</strong> ${orderData.address}</li>
            <li><strong>City:</strong> ${orderData.city}, ${orderData.state} ${orderData.zip}</li>
          </ul>
          ${orderData.photos && orderData.photos.length > 0 ? `
            <div style="margin-top: 15px;">
              <strong>Property Photos:</strong>
              <div style="margin-top: 10px;">
                ${orderData.photos.map((photoPath: string, index: number) => `
                  <div style="margin-bottom: 10px;">
                    <img src="${baseUrl}${photoPath}" alt="Property Photo ${index + 1}" style="max-width: 200px; height: auto; border: 1px solid #ddd; border-radius: 5px;" />
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
        
        ${orderData.notes ? `
          <div style="background-color: #f8f9fa; padding: 15px; border-radius: 5px; margin: 20px 0;">
            <h3 style="color: #0066cc; margin-top: 0;">Additional Notes</h3>
            <p>${orderData.notes}</p>
          </div>
        ` : ''}
        
        <div style="background-color: #e6f3ff; padding: 15px; border-radius: 5px; margin: 20px 0;">
          <h3 style="color: #0066cc; margin-top: 0;">What's Next?</h3>
          <p>Our team will review your order and begin processing your MLS listing within 24 hours. You'll receive updates via email as we progress through each step.</p>
          <p>If you have any questions or need to make changes to your order, please contact us at support@upkeepqr.com or reply to this email.</p>
        </div>
        
        <p style="margin-top: 30px;">Thank you for trusting UpKeepQR with your property listing needs!</p>
        
        <p>Best regards,<br>
        The UpKeepQR Team</p>
      </div>
      
      <div style="background-color: #f8f9fa; padding: 20px; text-align: center; color: #6c757d; font-size: 12px;">
        <p>This is an automated confirmation email from UpKeepQR.<br>
        If you have any questions, please contact us at support@upkeepqr.com</p>
      </div>
    </div>
  `;

  const textContent = `
Order Confirmation - ${orderData.plan.toUpperCase()} MLS Listing Service

Dear Customer,

Thank you for choosing UpKeepQR! We've received your MLS listing order and are excited to help you sell your property.

ORDER SUMMARY:
- Order ID: ${orderData.id}
- Service: ${orderData.plan.toUpperCase()} MLS Listing
- Price: $${(orderData.price / 100).toFixed(2)}
- Status: ${orderData.status}
- Order Date: ${new Date(orderData.created_at).toLocaleString()}

PROPERTY DETAILS:
- Address: ${orderData.address}
- City: ${orderData.city}, ${orderData.state} ${orderData.zip}
${orderData.photos && orderData.photos.length > 0 ? `- Photos: ${orderData.photos.length} photo(s) uploaded` : ''}

${orderData.notes ? `ADDITIONAL NOTES:\n${orderData.notes}\n\n` : ''}

WHAT'S NEXT?
Our team will review your order and begin processing your MLS listing within 24 hours. You'll receive updates via email as we progress through each step.

If you have any questions or need to make changes to your order, please contact us at support@upkeepqr.com or reply to this email.

Thank you for trusting UpKeepQR with your property listing needs!

Best regards,
The UpKeepQR Team

---
This is an automated confirmation email from UpKeepQR.
If you have any questions, please contact us at support@upkeepqr.com
  `;

  return await sendEmail({
    to: customerEmail,
    from: `${fromName} <${fromEmail}>`,
    subject: subject,
    text: textContent,
    html: htmlContent,
  });
}