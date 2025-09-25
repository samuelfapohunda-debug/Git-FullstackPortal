import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, MapPin, DollarSign, Clock, CheckCircle, ExternalLink, ChevronDown, ChevronRight, Upload, X } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ObjectUploader } from "@/components/ObjectUploader";
import type { UploadResult } from "@uppy/core";

// Form validation schema
const intakeFormSchema = z.object({
  plan: z.enum(['basic', 'premium', 'full_service']),
  street: z.string().min(1, "Street address is required"),
  unit: z.string().optional(),
  city: z.string().min(1, "City is required"),
  state: z.string().length(2, "State must be 2 characters"),
  zip: z.string().regex(/^\d{5}$/, "ZIP code must be 5 digits"),
  email: z.string().email("Valid email required"),
  phone: z.string().min(10, "Phone number required"),
  photos: z.array(z.string()).default([]),
  notes: z.string().optional(),
  consentTerms: z.boolean().refine(val => val === true, "Must agree to terms")
});

type IntakeFormData = z.infer<typeof intakeFormSchema>;

// Plan configuration
const PLANS = {
  basic: {
    name: "Basic Listing",
    price: 99,
    description: "Perfect for most sellers",
    popular: true,
    features: [
      "MLS listing for 6 months",
      "Photos & description",
      "Syndication to major sites"
    ]
  },
  premium: {
    name: "Premium Listing", 
    price: 299,
    description: "Enhanced marketing package",
    popular: false,
    features: [
      "Everything in Basic",
      "Professional photography",
      "Virtual tour",
      "Featured placement"
    ]
  },
  full_service: {
    name: "Full Service",
    price: 999,
    description: "Complete marketing solution", 
    popular: false,
    features: [
      "Everything in Premium",
      "Yard sign & post",
      "Listing management",
      "Showing coordination"
    ]
  }
};

export default function MLS() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const { toast } = useToast();

  const form = useForm<IntakeFormData>({
    resolver: zodResolver(intakeFormSchema),
    defaultValues: {
      plan: 'basic',
      street: '',
      unit: '',
      city: '',
      state: '',
      zip: '',
      email: '',
      phone: '',
      photos: [],
      notes: '',
      consentTerms: false
    }
  });

  const onSubmit = async (data: IntakeFormData) => {
    setIsSubmitting(true);
    try {
      // Include uploaded photos in the submission
      const submissionData = {
        ...data,
        photos: uploadedPhotos
      };
      
      // Save data and get payment link
      const response = await apiRequest('POST', '/api/mls/orders', submissionData);
      const responseData = await response.json();
      
      console.log('Response data:', responseData);
      
      if (responseData.success && responseData.orderId && responseData.paymentLink) {
        console.log('✅ Successfully created order');
        console.log('📝 Opening payment link:', responseData.paymentLink);
        
        // Open Stripe checkout in new tab
        const popup = window.open(responseData.paymentLink, '_blank');
        
        // Check if popup was blocked
        if (!popup || popup.closed || typeof popup.closed == 'undefined') {
          console.warn('Popup blocked, redirecting directly to payment page');
          window.location.href = responseData.paymentLink;
          return; // Don't redirect to thanks page if going to payment
        }
        
        console.log('🔗 Redirecting to thank you page');
        // Redirect to thank you page with order ID
        window.location.href = `/mls/thanks?order=${responseData.orderId}`;
      } else {
        console.error('Response validation failed:', {
          success: responseData.success,
          orderId: responseData.orderId,
          paymentLink: responseData.paymentLink
        });
        throw new Error(responseData.error || 'Failed to create order');
      }
    } catch (error: any) {
      console.error('Order submission error:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to create MLS listing order",
        variant: "destructive"
      });
      setIsSubmitting(false);
    }
  };

  const handleGetUploadParameters = async (file: any) => {
    try {
      const response = await apiRequest('POST', '/api/objects/upload', {});
      const responseData = await response.json();
      return {
        method: 'PUT' as const,
        url: responseData.uploadURL,
      };
    } catch (error) {
      console.error('Error getting upload parameters:', error);
      throw error;
    }
  };

  const handleUploadComplete = (result: UploadResult<Record<string, unknown>, Record<string, unknown>>) => {
    const newPhotoPaths: string[] = [];
    for (const file of result.successful) {
      if (file.uploadURL) {
        // Extract the object path from the upload URL
        const url = new URL(file.uploadURL);
        const objectPath = `/objects/uploads/${url.pathname.split('/').pop()}`;
        newPhotoPaths.push(objectPath);
      }
    }
    setUploadedPhotos(prev => [...prev, ...newPhotoPaths]);
    toast({
      title: "Photos Uploaded",
      description: `Successfully uploaded ${newPhotoPaths.length} photo(s)`,
    });
  };

  const removePhoto = (index: number) => {
    setUploadedPhotos(prev => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="pt-16 sm:pt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Hero Section */}
        <div className="text-center mb-16">
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold mb-6" data-testid="title-mls-hero">
            Flat Fee MLS Listing
          </h1>
          <p className="text-xl text-muted-foreground mb-8 max-w-3xl mx-auto" data-testid="text-mls-description">
            List your home on the MLS for a flat fee. Get maximum exposure without paying traditional commission rates.
          </p>
        </div>

        {/* Plan Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
          {Object.entries(PLANS).map(([key, plan]) => (
            <Card key={key} className="relative" data-testid={`card-plan-${key}`}>
              {plan.popular && (
                <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                  <Badge variant="default">Most Popular</Badge>
                </div>
              )}
              <CardHeader>
                <CardTitle>{plan.name}</CardTitle>
                <div className="text-3xl font-bold">${plan.price}</div>
                <CardDescription>{plan.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 mb-6">
                  {plan.features.map((feature, idx) => (
                    <li key={idx} className="flex items-center text-sm">
                      <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                      {feature}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Property Details Form */}
        <Card id="intake-form" className="mb-16" data-testid="card-intake-form">
          <CardHeader>
            <CardTitle>Property Details - Premium Listing</CardTitle>
            <CardDescription>
              Please provide your property details. We'll save this information and contact you after payment.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {/* Plan Selection */}
              <div>
                <Label htmlFor="plan">Select Listing Plan *</Label>
                <Select
                  value={form.watch('plan')}
                  onValueChange={(value) => form.setValue('plan', value as any)}
                  data-testid="select-plan"
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose your listing plan" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="basic">Basic Listing - $99</SelectItem>
                    <SelectItem value="premium">Premium Listing - $299</SelectItem>
                    <SelectItem value="full_service">Full Service - $999</SelectItem>
                  </SelectContent>
                </Select>
                {form.formState.errors.plan && (
                  <p className="text-red-500 text-sm mt-1">{form.formState.errors.plan.message}</p>
                )}
              </div>

              {/* Address Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="street">Street Address *</Label>
                  <Input
                    id="street"
                    {...form.register('street')}
                    placeholder="123 Main St"
                    data-testid="input-street"
                  />
                  {form.formState.errors.street && (
                    <p className="text-red-500 text-sm mt-1">{form.formState.errors.street.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="unit">Unit/Apt (Optional)</Label>
                  <Input
                    id="unit"
                    {...form.register('unit')}
                    placeholder="Apt 2B"
                    data-testid="input-unit"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="city">City *</Label>
                  <Input
                    id="city"
                    {...form.register('city')}
                    placeholder="San Francisco"
                    data-testid="input-city"
                  />
                  {form.formState.errors.city && (
                    <p className="text-red-500 text-sm mt-1">{form.formState.errors.city.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="state">State *</Label>
                  <Input
                    id="state"
                    {...form.register('state')}
                    placeholder="CA"
                    maxLength={2}
                    data-testid="input-state"
                  />
                  {form.formState.errors.state && (
                    <p className="text-red-500 text-sm mt-1">{form.formState.errors.state.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="zip">ZIP Code *</Label>
                  <Input
                    id="zip"
                    {...form.register('zip')}
                    placeholder="94102"
                    maxLength={5}
                    data-testid="input-zip"
                  />
                  {form.formState.errors.zip && (
                    <p className="text-red-500 text-sm mt-1">{form.formState.errors.zip.message}</p>
                  )}
                </div>
              </div>

              {/* Contact Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="email">Email Address *</Label>
                  <Input
                    id="email"
                    type="email"
                    {...form.register('email')}
                    placeholder="john@example.com"
                    data-testid="input-email"
                  />
                  {form.formState.errors.email && (
                    <p className="text-red-500 text-sm mt-1">{form.formState.errors.email.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="phone">Phone Number *</Label>
                  <Input
                    id="phone"
                    {...form.register('phone')}
                    placeholder="(555) 123-4567"
                    data-testid="input-phone"
                  />
                  {form.formState.errors.phone && (
                    <p className="text-red-500 text-sm mt-1">{form.formState.errors.phone.message}</p>
                  )}
                </div>
              </div>

              {/* Photo Upload */}
              <div>
                <Label>Property Photos (Optional)</Label>
                <div className="space-y-4">
                  <ObjectUploader
                    maxNumberOfFiles={10}
                    maxFileSize={10485760} // 10MB
                    onGetUploadParameters={handleGetUploadParameters}
                    onComplete={handleUploadComplete}
                    buttonClassName="w-full"
                  >
                    <div className="flex items-center gap-2">
                      <Upload className="h-4 w-4" />
                      <span>Upload Property Photos</span>
                    </div>
                  </ObjectUploader>
                  
                  {uploadedPhotos.length > 0 && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      {uploadedPhotos.map((photoPath, index) => (
                        <div key={index} className="relative group">
                          <img
                            src={photoPath}
                            alt={`Property photo ${index + 1}`}
                            className="w-full h-24 object-cover rounded-md border"
                            data-testid={`img-photo-${index}`}
                          />
                          <button
                            type="button"
                            onClick={() => removePhoto(index)}
                            className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                            data-testid={`button-remove-photo-${index}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  
                  <p className="text-sm text-muted-foreground">
                    Upload up to 10 photos of your property. Supported formats: JPG, PNG, GIF. Max 10MB per photo.
                  </p>
                </div>
              </div>

              <div>
                <Label htmlFor="notes">Additional Notes (Optional)</Label>
                <Textarea
                  id="notes"
                  {...form.register('notes')}
                  placeholder="Any special requirements or information about your property..."
                  rows={3}
                  data-testid="textarea-notes"
                />
              </div>

              {/* Consent */}
              <div className="flex items-start space-x-2">
                <Checkbox
                  id="consentTerms"
                  checked={form.watch('consentTerms')}
                  onCheckedChange={(checked) => form.setValue('consentTerms', !!checked)}
                  data-testid="checkbox-consent"
                />
                <div>
                  <Label htmlFor="consentTerms" className="text-sm font-normal">
                    I agree to the terms and conditions and
                    <Button variant="link" className="h-auto p-0 ml-1 text-sm" type="button">
                      Listing Service Agreement preview
                    </Button>
                  </Label>
                  {form.formState.errors.consentTerms && (
                    <p className="text-red-500 text-sm mt-1">{form.formState.errors.consentTerms.message}</p>
                  )}
                </div>
              </div>

              <Button 
                type="submit" 
                disabled={isSubmitting}
                className="w-full"
                data-testid="button-save-info"
              >
                {isSubmitting ? 'Processing...' : 'Complete Purchase'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* FAQ Section */}
        <FAQSection />
      </div>
    </div>
  );
}

// FAQ Component
function FAQSection() {
  const [openItems, setOpenItems] = useState<Set<number>>(new Set());

  const toggleItem = (index: number) => {
    const newOpenItems = new Set(openItems);
    if (newOpenItems.has(index)) {
      newOpenItems.delete(index);
    } else {
      newOpenItems.add(index);
    }
    setOpenItems(newOpenItems);
  };

  const faqs = [
    {
      question: "What's included in the Basic/Premium/Full Service?",
      answer: "Basic includes MLS listing for 6 months, photos & description, and syndication to major sites. Premium adds professional photography, virtual tour, and featured placement. Full Service includes everything plus yard sign & post, listing management, and showing coordination."
    },
    {
      question: "How fast will my listing be reviewed?",
      answer: "We review all submissions within 1 business day. Once approved, your listing will be submitted to the MLS within 24 hours and should appear on major sites within 2-3 days."
    },
    {
      question: "Do you charge anything at closing?",
      answer: "No closing fee. You only pay the upfront flat fee for your chosen plan. There are no additional charges or commissions at closing."
    },
    {
      question: "Can I cancel before accepting an offer?",
      answer: "Yes, you can cancel your listing at any time before accepting an offer. However, the flat fee is non-refundable once your listing is live on the MLS."
    },
    {
      question: "How do I provide photos or change my price later?",
      answer: "You can submit photos through our portal or email them to us. Price changes and other updates can be requested through your dashboard or by contacting our support team."
    },
    {
      question: "Which MLS markets do you support right now?",
      answer: "We currently support most major MLS systems across the United States. Enter your ZIP code above to see if your area is covered. We're constantly expanding to new markets."
    }
  ];

  return (
    <div className="mb-16" data-testid="section-faq">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold mb-4">Frequently Asked Questions</h2>
        <p className="text-muted-foreground">Get answers to common questions about our MLS listing service</p>
      </div>
      <div className="max-w-3xl mx-auto space-y-4">
        {faqs.map((faq, index) => (
          <Card key={index} data-testid={`faq-item-${index}`}>
            <CardContent className="p-0">
              <button
                onClick={() => toggleItem(index)}
                className="w-full p-6 text-left flex items-center justify-between hover:bg-muted/50 transition-colors"
                data-testid={`faq-button-${index}`}
              >
                <span className="font-medium">{faq.question}</span>
                {openItems.has(index) ? (
                  <ChevronDown className="h-5 w-5" />
                ) : (
                  <ChevronRight className="h-5 w-5" />
                )}
              </button>
              {openItems.has(index) && (
                <div className="px-6 pb-6 text-muted-foreground" data-testid={`faq-answer-${index}`}>
                  {faq.answer}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}