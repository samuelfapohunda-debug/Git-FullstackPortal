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
      text: params.text,
      html: params.html,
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