import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, Loader2, XCircle, Home, FileText } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export default function MlsPaymentSuccess() {
  const [location, setLocation] = useLocation();
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');
  const [orderData, setOrderData] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const { toast } = useToast();

  useEffect(() => {
    const processPayment = async () => {
      try {
        // Parse query parameters from URL
        const urlParams = new URLSearchParams(window.location.search);
        const sessionId = urlParams.get('session_id');
        const tempOrderId = urlParams.get('temp_order_id');

        if (!sessionId) {
          throw new Error('Missing payment session information');
        }

        // Call the backend to process the successful payment using Stripe endpoint
        const response = await fetch('/api/stripe/mls-payment-success', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ session_id: sessionId }),
        });
        
        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || 'Payment processing failed');
        }

        const data = await response.json();
        setOrderData(data);
        setStatus('success');
        
        toast({
          title: "Payment Successful!",
          description: "Your MLS listing order has been created and confirmation emails have been sent.",
        });
      } catch (error: any) {
        console.error('Payment processing error:', error);
        setErrorMessage(error.message || 'Failed to process payment');
        setStatus('error');
        
        toast({
          title: "Payment Processing Error",
          description: error.message || 'Failed to process payment',
          variant: "destructive",
        });
      }
    };

    processPayment();
  }, [toast]);

  const handleBackToHome = () => {
    setLocation('/');
  };

  const handleNewListing = () => {
    setLocation('/mls');
  };

  if (status === 'processing') {
    return (
      <div className="pt-16 sm:pt-20">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <Card className="text-center" data-testid="card-payment-processing">
            <CardHeader>
              <div className="flex justify-center mb-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
              </div>
              <CardTitle>Processing Payment...</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground">
                Please wait while we confirm your payment and create your MLS listing order.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="pt-16 sm:pt-20">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <Card className="text-center" data-testid="card-payment-error">
            <CardHeader>
              <div className="flex justify-center mb-4">
                <XCircle className="h-12 w-12 text-red-500" />
              </div>
              <CardTitle className="text-red-600">Payment Processing Failed</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-muted-foreground">
                {errorMessage}
              </p>
              <p className="text-sm text-muted-foreground">
                If you believe this is an error, please contact our support team.
              </p>
              <div className="flex gap-4 justify-center">
                <Button onClick={handleBackToHome} variant="outline" data-testid="button-back-home">
                  <Home className="w-4 h-4 mr-2" />
                  Back to Home
                </Button>
                <Button onClick={handleNewListing} data-testid="button-try-again">
                  Try Again
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-16 sm:pt-20">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Card className="text-center" data-testid="card-payment-success">
          <CardHeader>
            <div className="flex justify-center mb-4">
              <CheckCircle className="h-12 w-12 text-green-500" />
            </div>
            <CardTitle className="text-green-600">Payment Successful!</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground">
              Thank you for your purchase! Your MLS listing order has been successfully created.
            </p>
            
            {orderData && (
              <div className="bg-muted p-4 rounded-lg text-left" data-testid="order-details">
                <h3 className="font-semibold mb-2">Order Details:</h3>
                <p className="text-sm text-muted-foreground">
                  <strong>Order ID:</strong> {orderData.orderId}
                </p>
                <p className="text-sm text-muted-foreground">
                  <strong>Status:</strong> Payment Confirmed
                </p>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                📧 Confirmation emails have been sent to your email address and our support team.
              </p>
              <p className="text-sm text-muted-foreground">
                📋 Our team will begin processing your MLS listing request within 1-2 business days.
              </p>
            </div>

            <div className="flex gap-4 justify-center pt-4">
              <Button onClick={handleBackToHome} variant="outline" data-testid="button-home">
                <Home className="w-4 h-4 mr-2" />
                Back to Home
              </Button>
              <Button onClick={handleNewListing} data-testid="button-new-listing">
                <FileText className="w-4 h-4 mr-2" />
                Create Another Listing
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}