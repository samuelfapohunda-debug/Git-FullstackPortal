import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { MlsOrder } from '@shared/schema';

export class MlsPdfGenerator {
  static async generateLSA(orderData: MlsOrder): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      try {
        // Create a new PDF document
        const doc = new PDFDocument({
          size: 'A4',
          margins: {
            top: 50,
            bottom: 50,
            left: 50,
            right: 50
          }
        });

        const chunks: Buffer[] = [];
        
        // Collect PDF data
        doc.on('data', (chunk) => {
          chunks.push(chunk);
        });
        
        doc.on('end', () => {
          const result = Buffer.concat(chunks);
          resolve(result);
        });

        doc.on('error', (error) => {
          reject(error);
        });

        // Generate the PDF content
        this.generatePDFContent(doc, orderData);
        
        // Finalize the PDF
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  private static generatePDFContent(doc: typeof PDFDocument, orderData: MlsOrder) {
    const currentDate = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    // Calculate service fee from price in cents
    const serviceFee = (orderData.priceCents / 100).toFixed(2);
    const propertyAddress = orderData.unit ? `${orderData.street}, ${orderData.unit}` : orderData.street;

    // Header
    doc.fontSize(20).font('Helvetica-Bold')
       .text('UpKeepQR', { align: 'center' })
       .fontSize(12).font('Helvetica')
       .text('Professional Real Estate Services', { align: 'center' })
       .text('Email: info@upkeepqr.com | Phone: (555) 123-4567', { align: 'center' })
       .moveDown();

    // Agreement Title
    doc.fontSize(16).font('Helvetica-Bold')
       .text('FLAT-FEE MLS LISTING SERVICE AGREEMENT', { align: 'center' })
       .moveDown();

    // Agreement Date
    doc.fontSize(12).font('Helvetica-Bold')
       .text('Agreement Date')
       .font('Helvetica')
       .text(`This agreement is executed on ${currentDate}.`)
       .moveDown();

    // Parties
    doc.font('Helvetica-Bold')
       .text('Parties')
       .font('Helvetica')
       .text(`Service Provider: UpKeepQR`)
       .text(`Client/Property Owner: [Customer Name]`)
       .text('Contact Information:')
       .text(`  Email: ${orderData.email}`)
       .text(`  Phone: ${orderData.phone}`)
       .moveDown();

    // Property Information
    doc.font('Helvetica-Bold')
       .text('Property Information')
       .font('Helvetica');
    
    const propertyInfo = [
      `Property Address: ${propertyAddress}`,
      `City: ${orderData.city}`,
      `State: ${orderData.state}`,
      `ZIP Code: ${orderData.zip}`,
      `Property Type: [To be determined during review]`,
      `Bedrooms: [To be determined during review]`,
      `Bathrooms: [To be determined during review]`,
      `Square Footage: [To be determined during review]`,
      `Listing Price: [To be determined during review]`
    ];

    propertyInfo.forEach(info => {
      doc.text(info);
    });
    doc.moveDown();

    // Service Package Details
    doc.font('Helvetica-Bold')
       .text('Service Package Details')
       .font('Helvetica')
       .text(`Service Tier: ${orderData.plan}`)
       .text(`Service Fee: $${serviceFee}`)
       .text(`Payment Status: ${orderData.status}`)
       .text(`Order ID: ${orderData.id}`)
       .moveDown();

    // Services Included
    doc.font('Helvetica-Bold')
       .text('Services Included')
       .font('Helvetica');

    const services = this.getServicesForPackage(orderData.plan);
    services.forEach(service => {
      doc.text(`• ${service}`);
    });
    doc.moveDown();

    // Add a new page for terms
    doc.addPage();

    // Terms and Conditions
    doc.fontSize(12).font('Helvetica-Bold')
       .text('Terms and Conditions')
       .moveDown();

    const terms = [
      {
        title: '1. Service Commitment',
        content: 'UpKeepQR agrees to provide the selected MLS listing services as outlined in this agreement. The property will be listed on the Multiple Listing Service (MLS) within 1-2 business days of receiving all required documentation and payment confirmation.'
      },
      {
        title: '2. Client Responsibilities',
        content: 'The Client agrees to:\n• Provide accurate and complete property information\n• Supply all required documentation (deed, disclosures, etc.)\n• Maintain the property in showing-ready condition\n• Respond promptly to showing requests and communications\n• Handle all showings and negotiations directly with potential buyers'
      },
      {
        title: '3. Payment Terms',
        content: `Payment of $${serviceFee} is required in full before listing services begin. This is a flat fee and no additional MLS or administrative fees will be charged.`
      },
      {
        title: '4. Listing Duration',
        content: 'The initial listing period is 90 days. Client may request listing extensions or modifications by contacting UpKeepQR support.'
      },
      {
        title: '5. Cancellation Policy',
        content: 'This agreement may be cancelled by either party with 48 hours written notice. If cancelled after MLS entry, a partial refund may be issued at UpKeepQR\'s discretion.'
      },
      {
        title: '6. Limitation of Liability',
        content: 'UpKeepQR\'s liability is limited to the refund of fees paid. UpKeepQR is not responsible for the sale outcome, market conditions, or buyer financing issues.'
      },
      {
        title: '7. Governing Law',
        content: 'This agreement is governed by the laws of the state where the property is located.'
      }
    ];

    terms.forEach(term => {
      doc.font('Helvetica-Bold')
         .text(term.title)
         .font('Helvetica')
         .text(term.content)
         .moveDown();
    });

    // Signatures
    doc.font('Helvetica-Bold')
       .text('Signatures')
       .font('Helvetica')
       .text('By signing below, both parties acknowledge they have read, understood, and agree to all terms and conditions of this Listing Service Agreement.')
       .moveDown(2);

    // Signature lines
    const signatureY = doc.y;
    doc.text('_________________________________', 50, signatureY + 50)
       .text('Client Signature', 50, signatureY + 70)
       .text('[Customer Name]', 50, signatureY + 85)
       .text('Date: _________________', 50, signatureY + 100);

    doc.text('_________________________________', 300, signatureY + 50)
       .text('UpKeepQR Representative', 300, signatureY + 70)
       .text('Authorized Agent', 300, signatureY + 85)
       .text(`Date: ${currentDate}`, 300, signatureY + 100);

    // Footer
    doc.moveDown(3)
       .fontSize(10)
       .text(`This agreement was generated electronically on ${currentDate} for Order ID: ${orderData.id}`, { align: 'center' })
       .text('For questions or support, contact info@upkeepqr.com', { align: 'center' });
  }

  private static getServicesForPackage(packageType: string): string[] {
    switch (packageType) {
      case 'basic':
        return [
          'MLS listing entry and publication',
          'Basic property description',
          'Up to 5 property photos',
          'Standard listing duration (90 days)'
        ];
      case 'premium':
        return [
          'All Basic services',
          'Professional property description',
          'Up to 15 property photos',
          'Virtual tour integration',
          'Social media promotion',
          'Listing syndication to major real estate websites'
        ];
      case 'full_service':
        return [
          'All Premium services',
          'Professional photography session',
          'Staging consultation',
          'Market analysis report',
          'Showing coordination support',
          'Contract negotiation guidance',
          'Transaction management support'
        ];
      default:
        return ['MLS listing services'];
    }
  }
}

// Wrapper function for compatibility with webhook handler
export async function generateListingServiceAgreement(order: MlsOrder): Promise<{ pdfUrl?: string; buffer?: Buffer } | null> {
  try {
    // Generate the PDF buffer
    const pdfBuffer = await MlsPdfGenerator.generateLSA(order);
    
    // TODO: Upload to object storage and get public URL
    // For now, return the buffer - this will be enhanced when object storage is integrated
    return {
      buffer: pdfBuffer,
      pdfUrl: undefined // Will be set when object storage upload is implemented
    };
  } catch (error) {
    console.error('Error generating LSA:', error);
    return null;
  }
}

export default MlsPdfGenerator;