import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Search, MapPin, DollarSign, Clock, CheckCircle, ExternalLink, ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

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
  photosLinks: z.string().optional(),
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
    stripeUrl: "https://buy.stripe.com/test_8x25kFgOY03Pbpn7dPgIo04",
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
    stripeUrl: "https://buy.stripe.com/test_9B68wR9mw3g19hfbu5gIo05",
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
    stripeUrl: "https://buy.stripe.com/test_14A7sN0Q06sdgJH9lXgIo06",
    features: [
      "Everything in Premium",
      "Yard sign & post",
      "Listing management",
      "Showing coordination"
    ]
  }
};

export default function MLS() {
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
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
      photosLinks: '',
      notes: '',
      consentTerms: false
    }
  });

  const handlePlanSelect = (planKey: string) => {
    const plan = PLANS[planKey as keyof typeof PLANS];
    
    // Open Stripe payment link in new tab
    window.open(plan.stripeUrl, '_blank');
    
    // Show intake form with selected plan
    setSelectedPlan(planKey);
    form.setValue('plan', planKey as any);
    setShowForm(true);
    
    // Scroll to form
    setTimeout(() => {
      document.getElementById('intake-form')?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  };

  const onSubmit = async (data: IntakeFormData) => {
    setIsSubmitting(true);
    try {
      await apiRequest('POST', '/api/mls/orders', data);
      toast({
        title: "Information Saved",
        description: "We've saved your details; after payment we'll email next steps.",
      });
      form.reset();
      setShowForm(false);
      setSelectedPlan(null);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to save information",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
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
                <Button 
                  className="w-full" 
                  onClick={() => handlePlanSelect(key)}
                  data-testid={`button-get-started-${key}`}
                >
                  Get Started
                  <ExternalLink className="h-4 w-4 ml-2" />
                </Button>
                <noscript>
                  <a 
                    href={plan.stripeUrl} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="block mt-2 text-center text-sm text-blue-600 hover:underline"
                  >
                    Pay with Stripe
                  </a>
                </noscript>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Intake Form */}
        {showForm && selectedPlan && (
          <Card id="intake-form" className="mb-16" data-testid="card-intake-form">
            <CardHeader>
              <CardTitle>Property Details - {PLANS[selectedPlan as keyof typeof PLANS].name}</CardTitle>
              <CardDescription>
                Please provide your property details. We'll save this information and contact you after payment.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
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

                {/* Photos and Notes */}
                <div>
                  <Label htmlFor="photosLinks">Photo Links (Optional)</Label>
                  <Input
                    id="photosLinks"
                    {...form.register('photosLinks')}
                    placeholder="https://example.com/photo1.jpg, https://example.com/photo2.jpg"
                    data-testid="input-photos"
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    Provide comma-separated URLs to your property photos
                  </p>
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
                  {isSubmitting ? 'Saving...' : 'Save Info'}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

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