import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, ExternalLink, Home, FileText } from 'lucide-react';

interface OrderInfo {
  id: string;
  plan: string;
  priceCents: number;
  email: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  paymentLinkUrl?: string;
}

export default function MlsThanks() {
  const [orderData, setOrderData] = useState<OrderInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    const fetchOrderData = async () => {
      try {
        // Parse query parameters from URL
        const urlParams = new URLSearchParams(window.location.search);
        const orderId = urlParams.get('order');

        if (!orderId) {
          throw new Error('Order ID missing from URL');
        }

        // Fetch the order details
        const response = await fetch(`/api/mls/orders/${orderId}`);
        
        if (!response.ok) {
          if (response.status === 404) {
            throw new Error('Order not found');
          }
          const errorData = await response.json();
          throw new Error(errorData.error || 'Failed to fetch order details');
        }

        const data: OrderInfo = await response.json();
        setOrderData(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchOrderData();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <div className="animate-spin h-8 w-8 border-b-2 border-blue-600 rounded-full mx-auto"></div>
            <p className="mt-4 text-gray-600">Loading order details...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <div className="text-red-600 mb-4">
              <svg className="h-12 w-12 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16c-.77.833.192 2.5 1.732 2.5z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Oops! Something went wrong</h3>
            <p className="text-gray-600 mb-4">{error}</p>
            <Button 
              onClick={() => window.location.href = '/mls'}
              className="w-full"
            >
              <Home className="h-4 w-4 mr-2" />
              Back to MLS Form
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!orderData) {
    return null;
  }

  const planDetails = {
    basic: { name: 'Basic', price: '$99' },
    premium: { name: 'Premium', price: '$299' },
    full_service: { name: 'Full Service', price: '$999' }
  };

  const plan = planDetails[orderData.plan as keyof typeof planDetails] || { name: orderData.plan, price: `$${(orderData.priceCents / 100).toFixed(2)}` };
  const propertyAddress = `${orderData.street}, ${orderData.city}, ${orderData.state} ${orderData.zip}`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 h-16 w-16 rounded-full bg-green-100 flex items-center justify-center">
            <CheckCircle className="h-8 w-8 text-green-600" />
          </div>
          <CardTitle className="text-2xl font-bold text-gray-900">
            Order Created Successfully!
          </CardTitle>
          <p className="text-gray-600 mt-2">
            Thank you for choosing UpKeepQR's MLS listing service. Your order has been saved and is ready for payment.
          </p>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* Order Summary */}
          <div className="bg-gray-50 rounded-lg p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Order Summary</h3>
            <div className="grid grid-cols-1 gap-3 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Order ID:</span>
                <span className="font-mono text-xs">{orderData.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Service Plan:</span>
                <span className="font-semibold">{plan.name} ({plan.price})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Property:</span>
                <span className="text-right max-w-xs">{propertyAddress}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Contact Email:</span>
                <span>{orderData.email}</span>
              </div>
            </div>
          </div>

          {/* Next Steps */}
          <div className="space-y-4">
            <h3 className="font-semibold text-gray-900">What happens next?</h3>
            <div className="space-y-3">
              <div className="flex items-start space-x-3">
                <div className="flex-shrink-0 w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                  <span className="text-blue-600 text-sm font-semibold">1</span>
                </div>
                <div>
                  <p className="font-medium text-gray-900">Complete Payment</p>
                  <p className="text-gray-600 text-sm">Click the payment button below to securely pay for your MLS listing service.</p>
                </div>
              </div>
              <div className="flex items-start space-x-3">
                <div className="flex-shrink-0 w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                  <span className="text-blue-600 text-sm font-semibold">2</span>
                </div>
                <div>
                  <p className="font-medium text-gray-900">Receive Confirmation</p>
                  <p className="text-gray-600 text-sm">After payment, you'll receive a confirmation email with your Listing Service Agreement.</p>
                </div>
              </div>
              <div className="flex items-start space-x-3">
                <div className="flex-shrink-0 w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                  <span className="text-blue-600 text-sm font-semibold">3</span>
                </div>
                <div>
                  <p className="font-medium text-gray-900">MLS Processing</p>
                  <p className="text-gray-600 text-sm">Our team will review your order and list your property on the MLS within 1-2 business days.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-3">
            {orderData.paymentLinkUrl && (
              <Button 
                onClick={() => window.open(orderData.paymentLinkUrl, '_blank')}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3"
                data-testid="button-complete-payment"
              >
                <ExternalLink className="h-5 w-5 mr-2" />
                Complete Payment - {plan.price}
              </Button>
            )}
            
            <div className="flex space-x-3">
              <Button 
                variant="outline" 
                onClick={() => window.location.href = '/'}
                className="flex-1"
                data-testid="button-home"
              >
                <Home className="h-4 w-4 mr-2" />
                Back to Home
              </Button>
              <Button 
                variant="outline" 
                onClick={() => window.location.href = '/mls'}
                className="flex-1"
                data-testid="button-new-listing"
              >
                <FileText className="h-4 w-4 mr-2" />
                New Listing
              </Button>
            </div>
          </div>

          {/* Important Note */}
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <h4 className="font-semibold text-yellow-800 mb-2">Important Note</h4>
            <p className="text-yellow-700 text-sm">
              Your order has been saved but is not yet active. Please complete payment to begin the MLS listing process. 
              You will receive detailed confirmation and next steps via email once payment is processed.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}