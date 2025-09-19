import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, MapPin, DollarSign, Clock, CheckCircle } from "lucide-react";
import { useState } from "react";

export default function MLS() {
  const [zipCode, setZipCode] = useState("");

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
          
          {/* ZIP Code Search */}
          <div className="max-w-md mx-auto mb-8">
            <div className="flex gap-2" data-testid="form-zip-search">
              <div className="relative flex-1">
                <MapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Enter ZIP code"
                  value={zipCode}
                  onChange={(e) => setZipCode(e.target.value)}
                  className="pl-10"
                  data-testid="input-zip-code"
                />
              </div>
              <Button data-testid="button-search-zip">
                <Search className="h-4 w-4 mr-2" />
                Search
              </Button>
            </div>
          </div>
        </div>

        {/* Features Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
          <Card data-testid="card-feature-exposure">
            <CardHeader>
              <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                <Search className="h-6 w-6 text-primary" />
              </div>
              <CardTitle>Maximum Exposure</CardTitle>
              <CardDescription>
                Your listing appears on all major real estate websites including Zillow, Realtor.com, and more.
              </CardDescription>
            </CardHeader>
          </Card>
          
          <Card data-testid="card-feature-savings">
            <CardHeader>
              <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                <DollarSign className="h-6 w-6 text-primary" />
              </div>
              <CardTitle>Huge Savings</CardTitle>
              <CardDescription>
                Save thousands compared to traditional realtor commissions. Pay only a flat fee to list.
              </CardDescription>
            </CardHeader>
          </Card>
          
          <Card data-testid="card-feature-fast">
            <CardHeader>
              <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                <Clock className="h-6 w-6 text-primary" />
              </div>
              <CardTitle>Quick & Easy</CardTitle>
              <CardDescription>
                Get listed on the MLS in as little as 24 hours. Simple process, professional results.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>

        {/* Pricing Preview */}
        <div className="bg-muted/30 rounded-lg p-8 mb-16">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold mb-4" data-testid="title-pricing-preview">
              Sample Pricing
            </h2>
            <p className="text-muted-foreground" data-testid="text-pricing-note">
              Enter your ZIP code above to see exact pricing for your area
            </p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <Card data-testid="card-plan-basic">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  Basic Listing
                  <Badge variant="secondary">Most Popular</Badge>
                </CardTitle>
                <div className="text-3xl font-bold">$399</div>
                <CardDescription>Perfect for most sellers</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    MLS listing for 6 months
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Photos & description
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Syndication to major sites
                  </li>
                </ul>
              </CardContent>
            </Card>
            
            <Card data-testid="card-plan-premium">
              <CardHeader>
                <CardTitle>Premium Listing</CardTitle>
                <div className="text-3xl font-bold">$599</div>
                <CardDescription>Enhanced marketing package</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Everything in Basic
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Professional photography
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Virtual tour
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Featured placement
                  </li>
                </ul>
              </CardContent>
            </Card>
            
            <Card data-testid="card-plan-deluxe">
              <CardHeader>
                <CardTitle>Full Service</CardTitle>
                <div className="text-3xl font-bold">$999</div>
                <CardDescription>Complete marketing solution</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Everything in Premium
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Yard sign & post
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Listing management
                  </li>
                  <li className="flex items-center text-sm">
                    <CheckCircle className="h-4 w-4 text-green-500 mr-2" />
                    Showing coordination
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* CTA Section */}
        <div className="text-center">
          <h2 className="text-3xl font-bold mb-4" data-testid="title-get-started">
            Ready to Get Started?
          </h2>
          <p className="text-xl text-muted-foreground mb-8" data-testid="text-get-started">
            Enter your ZIP code to see available MLS options and start your listing today.
          </p>
          <Button size="lg" data-testid="button-start-listing">
            Start Your MLS Listing
          </Button>
        </div>
      </div>
    </div>
  );
}