import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle, Loader2, XCircle, Home, FileText, Clock } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface OrderStatus {
  status: string;
  plan: string;
  priceCents: number;
  address: string;
  lsa?: {
    pdfUrl?: string;
    status: string;
  };
}

export default function MlsPaymentSuccess() {
  const [location, setLocation] = useLocation();
  const [status, setStatus] = useState<'loading' | 'info_saved' | 'paid' | 'error'>('loading');
  const [orderData, setOrderData] = useState<OrderStatus | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [pollingCount, setPollingCount] = useState(0);
  const { toast } = useToast();

  useEffect(() => {
    const pollOrderStatus = async () => {
      try {
        // Parse query parameters from URL
        const urlParams = new URLSearchParams(window.location.search);
        const orderId = urlParams.get('order');

        if (!orderId) {
          throw new Error('Order ID missing from URL');
        }

        // Poll the order status
        const response = await fetch(`/api/mls/orders/${orderId}`);
        
        if (!response.ok) {
          if (response.status === 404) {
            throw new Error('Order not found');
          }
          const errorData = await response.json();
          throw new Error(errorData.error || 'Failed to fetch order status');
        }

        const data: OrderStatus = await response.json();
        setOrderData(data);
        setStatus(data.status as any);
        
        // Show success toast when payment is confirmed
        if (data.status === 'paid' && pollingCount === 0) {
          toast({
            title: "Payment Successful!",
            description: "Your MLS listing order payment has been confirmed. Check your email for confirmation details.",
          });
        }
        
      } catch (error: any) {
        console.error('Order status fetch error:', error);
        setErrorMessage(error.message || 'Failed to fetch order status');
        setStatus('error');
        
        if (pollingCount === 0) {
          toast({
            title: "Order Status Error",
            description: error.message || 'Failed to fetch order status',
            variant: "destructive",
          });
        }
      }
    };

    // Initial fetch
    pollOrderStatus();
    
    // Set up polling every 3 seconds for up to 2 minutes if payment not confirmed
    const pollInterval = setInterval(() => {
      setPollingCount(prev => prev + 1);
      if (status === 'info_saved' && pollingCount < 40) { // Poll for 2 minutes max
        pollOrderStatus();
      } else {
        clearInterval(pollInterval);
      }
    }, 3000);

    return () => clearInterval(pollInterval);
  }, [toast, status, pollingCount]);

  const handleBackToHome = () => {
    setLocation('/');
  };

  const handleNewListing = () => {
    setLocation('/mls');
  };

  const getStatusDisplay = () => {
    switch (status) {
      case 'loading':
        return {
          icon: <Loader2 className="h-16 w-16 text-blue-500 animate-spin" />,
          title: "Loading Order Details...",
          description: "Please wait while we retrieve your order information.",
          color: "text-blue-600"
        };
      case 'info_saved':
        return {
          icon: <Clock className="h-16 w-16 text-amber-500 animate-pulse" />,
          title: "Waiting for Payment Confirmation",
          description: "Your order details have been saved. We're waiting for payment confirmation from Stripe. This usually takes a few moments.",
          color: "text-amber-600"
        };
      case 'paid':
        return {
          icon: <CheckCircle className="h-16 w-16 text-green-500" />,
          title: "Payment Successful!",
          description: "Your MLS listing order has been confirmed and processed. Check your email for confirmation details and next steps.",
          color: "text-green-600"
        };
      case 'error':
        return {
          icon: <XCircle className="h-16 w-16 text-red-500" />,
          title: "Order Status Error",
          description: errorMessage || "Unable to retrieve order status.",
          color: "text-red-600"
        };
    }
  };

  const statusDisplay = getStatusDisplay();

  if (status === 'loading' || status === 'info_saved') {
    return (
      <div className="pt-16 sm:pt-20">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <Card className="text-center" data-testid="card-payment-processing">
            <CardHeader>
              <div className="flex justify-center mb-4">
                {statusDisplay.icon}
              </div>
              <CardTitle className={`text-2xl font-bold ${statusDisplay.color}`}>
                {statusDisplay.title}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-lg text-gray-600 dark:text-gray-300">
                {statusDisplay.description}
              </p>
              
              {orderData && (
                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg text-left">
                  <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">Order Details:</h3>
                  <div className="space-y-1 text-sm text-gray-600 dark:text-gray-400">
                    <p><span className="font-medium">Plan:</span> {orderData.plan.toUpperCase()}</p>
                    <p><span className="font-medium">Price:</span> ${(orderData.priceCents / 100).toFixed(2)}</p>
                    <p><span className="font-medium">Property:</span> {orderData.address}</p>
                  </div>
                </div>
              )}
              
              {status === 'info_saved' && (
                <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4 rounded-lg">
                  <p className="text-sm text-amber-800 dark:text-amber-200">
                    <strong>Note:</strong> If you completed your payment, it may take up to 2 minutes for the confirmation to appear here. 
                    We're automatically checking for updates.
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
                <Button
                  onClick={handleBackToHome}
                  variant="outline"
                  className="flex items-center gap-2"
                  data-testid="button-home"
                >
                  <Home className="h-4 w-4" />
                  Back to Home
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (status === 'paid') {
    return (
      <div className="pt-16 sm:pt-20">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <Card className="text-center" data-testid="card-payment-success">
            <CardHeader>
              <div className="flex justify-center mb-4">
                {statusDisplay.icon}
              </div>
              <CardTitle className={`text-2xl font-bold ${statusDisplay.color}`}>
                {statusDisplay.title}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <p className="text-lg text-gray-600 dark:text-gray-300">
                {statusDisplay.description}
              </p>
              
              {orderData && (
                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg text-left">
                  <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">Order Summary:</h3>
                  <div className="space-y-1 text-sm text-gray-600 dark:text-gray-400">
                    <p><span className="font-medium">Plan:</span> {orderData.plan.toUpperCase()}</p>
                    <p><span className="font-medium">Amount Paid:</span> ${(orderData.priceCents / 100).toFixed(2)}</p>
                    <p><span className="font-medium">Property:</span> {orderData.address}</p>
                  </div>
                </div>
              )}

              {orderData?.lsa?.pdfUrl && (
                <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-4 rounded-lg">
                  <h3 className="font-semibold text-green-800 dark:text-green-200 mb-2">📄 Listing Service Agreement</h3>
                  <p className="text-sm text-green-700 dark:text-green-300 mb-3">
                    Your Listing Service Agreement is ready for review and signature.
                  </p>
                  <Button
                    asChild
                    variant="outline"
                    className="border-green-600 text-green-600 hover:bg-green-50"
                    data-testid="button-download-lsa"
                  >
                    <a href={orderData.lsa.pdfUrl} target="_blank" rel="noopener noreferrer">
                      <FileText className="h-4 w-4 mr-2" />
                      Download LSA
                    </a>
                  </Button>
                </div>
              )}

              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-4 rounded-lg">
                <h3 className="font-semibold text-blue-800 dark:text-blue-200 mb-2">📧 What's Next?</h3>
                <ul className="text-sm text-blue-700 dark:text-blue-300 text-left space-y-1">
                  <li>• Check your email for detailed confirmation</li>
                  <li>• Our team will contact you within 1 business day</li>
                  <li>• Review and sign your Listing Service Agreement</li>
                  <li>• We'll begin preparing your MLS listing</li>
                </ul>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
                <Button
                  onClick={handleBackToHome}
                  variant="outline"
                  className="flex items-center gap-2"
                  data-testid="button-home"
                >
                  <Home className="h-4 w-4" />
                  Back to Home
                </Button>
                <Button
                  onClick={handleNewListing}
                  className="flex items-center gap-2"
                  data-testid="button-new-listing"
                >
                  Create Another Listing
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // Error state
  return (
    <div className="pt-16 sm:pt-20">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Card className="text-center" data-testid="card-payment-error">
          <CardHeader>
            <div className="flex justify-center mb-4">
              {statusDisplay.icon}
            </div>
            <CardTitle className={`text-2xl font-bold ${statusDisplay.color}`}>
              {statusDisplay.title}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-lg text-gray-600 dark:text-gray-300">
              {statusDisplay.description}
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
              <Button
                onClick={handleBackToHome}
                variant="outline"
                className="flex items-center gap-2"
                data-testid="button-home"
              >
                <Home className="h-4 w-4" />
                Back to Home
              </Button>
              <Button
                onClick={handleNewListing}
                className="flex items-center gap-2"
                data-testid="button-try-again"
              >
                Try Again
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}