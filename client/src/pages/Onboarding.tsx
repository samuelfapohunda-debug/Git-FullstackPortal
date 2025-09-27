import { useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ChevronDown, ChevronUp } from 'lucide-react';

// Use same origin when running on Replit or in production
const API_BASE_URL = process.env.NODE_ENV === 'production' || window.location.hostname.includes('replit.dev')
  ? '' // Same origin
  : 'http://localhost:5000'; // Local development server URL

export default function Onboarding() {
  const params = useParams();
  const [, setLocation] = useLocation();
  const token = params.token;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    zip: '',
    home_type: '',
    sqft: '',
    hvac_type: '',
    water_heater: '',
    roof_age_years: '',
    email: '',
  });
  
  const [extraData, setExtraData] = useState({
    ownerType: '',
    sellWindow: '',
    yearBuilt: '',
    lotSizeAcres: '',
    flooringTypes: [] as string[],
    hasPool: '',
    poolType: '',
    recentUpdates: [] as string[],
    futureProjects: [] as string[],
    budgetRange: '',
    contractorNeeds: [] as string[],
    serviceInterests: [] as string[],
    marketingConsent: false,
    additionalNotes: '',
  });
  
  const [showExtraSection, setShowExtraSection] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // First, submit the main setup data
      const requestBody = {
        token,
        zip: formData.zip,
        home_type: formData.home_type,
        ...(formData.sqft && { sqft: parseInt(formData.sqft) }),
        ...(formData.hvac_type && { hvac_type: formData.hvac_type }),
        ...(formData.water_heater && { water_heater: formData.water_heater }),
        ...(formData.roof_age_years && { roof_age_years: parseInt(formData.roof_age_years) }),
        ...(formData.email && { email: formData.email }),
      };

      const response = await fetch(`${API_BASE_URL}/api/setup/activate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        // If extra data was provided, save it
        const hasExtraData = Object.values(extraData).some(value => {
          if (Array.isArray(value)) return value.length > 0;
          if (typeof value === 'boolean') return value;
          return value && value.toString().trim() !== '';
        });

        if (hasExtraData) {
          try {
            const extraResponse = await fetch(`${API_BASE_URL}/api/home/setup/${token}/extra`, {
              method: 'PATCH',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                ...extraData,
                ...(extraData.yearBuilt && { yearBuilt: parseInt(extraData.yearBuilt) }),
                ...(extraData.lotSizeAcres && { lotSizeAcres: parseFloat(extraData.lotSizeAcres) }),
              }),
            });
            
            if (!extraResponse.ok) {
              console.warn('Failed to save extra home data, but main setup was successful');
            }
          } catch (extraErr) {
            console.warn('Failed to save extra home data:', extraErr);
            // Don't fail the whole process if extra data save fails
          }
        }

        // Store result data for success page
        sessionStorage.setItem('setupResult', JSON.stringify(result));
        setLocation('/setup/success');
      } else {
        setError(result.error || 'Setup activation failed');
      }
    } catch (err: any) {
      // Only log actual errors, not empty objects
      if (err && (err.message || err.name || Object.keys(err).length > 0)) {
        console.error('Setup error:', err);
      }
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleExtraInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      setExtraData(prev => ({ ...prev, [name]: (e.target as HTMLInputElement).checked }));
    } else {
      setExtraData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleMultiSelectChange = (field: string, value: string, checked: boolean) => {
    setExtraData(prev => ({
      ...prev,
      [field]: checked 
        ? [...(prev[field as keyof typeof prev] as string[]), value]
        : (prev[field as keyof typeof prev] as string[]).filter(item => item !== value)
    }));
  };

  return (
    <div className="pt-16 min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-card rounded-xl border border-border shadow-sm p-8">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <i className="fas fa-home text-primary text-2xl" data-testid="setup-icon"></i>
            </div>
            <h1 className="text-3xl font-bold mb-2" data-testid="setup-title">Home Setup</h1>
            <p className="text-muted-foreground" data-testid="setup-description">Tell us about your home to get personalized maintenance schedules</p>
            {token && (
              <div className="mt-4 bg-muted px-3 py-2 rounded-md text-sm">
                <span className="text-muted-foreground">Setup Token:</span> 
                <span className="font-mono font-medium ml-1" data-testid="setup-token">{token}</span>
              </div>
            )}
          </div>

          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-md">
              <p className="text-red-600 text-sm" data-testid="error-message">{error}</p>
            </div>
          )}

          <form className="space-y-6" onSubmit={handleSubmit}>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="zip" className="block text-sm font-medium mb-2">ZIP Code *</label>
                <input 
                  type="text" 
                  id="zip" 
                  name="zip"
                  value={formData.zip}
                  onChange={handleInputChange}
                  placeholder="12345"
                  required
                  pattern="[0-9]{5}"
                  maxLength={5}
                  className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                  data-testid="input-zip"
                />
              </div>
              <div>
                <label htmlFor="home_type" className="block text-sm font-medium mb-2">Home Type *</label>
                <select 
                  id="home_type"
                  name="home_type" 
                  value={formData.home_type}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                  data-testid="select-home-type"
                >
                  <option value="">Select home type</option>
                  <option value="single-family">Single Family Home</option>
                  <option value="townhouse">Townhouse</option>
                  <option value="condo">Condominium</option>
                  <option value="apartment">Apartment</option>
                  <option value="mobile">Mobile Home</option>
                </select>
              </div>
            </div>
            
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="sqft" className="block text-sm font-medium mb-2">Square Footage</label>
                <input 
                  type="number" 
                  id="sqft"
                  name="sqft"
                  value={formData.sqft}
                  onChange={handleInputChange}
                  placeholder="2000"
                  min="100"
                  max="20000"
                  className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                  data-testid="input-sqft"
                />
              </div>
              <div>
                <label htmlFor="hvac_type" className="block text-sm font-medium mb-2">HVAC Type</label>
                <select 
                  id="hvac_type"
                  name="hvac_type"
                  value={formData.hvac_type}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                  data-testid="select-hvac-type"
                >
                  <option value="">Select HVAC type</option>
                  <option value="central-air">Central Air & Heat</option>
                  <option value="heat-pump">Heat Pump</option>
                  <option value="window-units">Window Units</option>
                  <option value="baseboard">Baseboard Heat</option>
                  <option value="radiant">Radiant Heat</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="water_heater" className="block text-sm font-medium mb-2">Water Heater Type</label>
                <select 
                  id="water_heater"
                  name="water_heater"
                  value={formData.water_heater}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                  data-testid="select-water-heater"
                >
                  <option value="">Select water heater type</option>
                  <option value="gas-tank">Gas Tank</option>
                  <option value="electric-tank">Electric Tank</option>
                  <option value="gas-tankless">Gas Tankless</option>
                  <option value="electric-tankless">Electric Tankless</option>
                  <option value="hybrid">Hybrid Heat Pump</option>
                  <option value="solar">Solar</option>
                </select>
              </div>
              <div>
                <label htmlFor="roof_age_years" className="block text-sm font-medium mb-2">Roof Age (Years)</label>
                <input 
                  type="number" 
                  id="roof_age_years"
                  name="roof_age_years"
                  value={formData.roof_age_years}
                  onChange={handleInputChange}
                  placeholder="10"
                  min="0"
                  max="100"
                  className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                  data-testid="input-roof-age"
                />
              </div>
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium mb-2">Email (Optional)</label>
              <input 
                type="email" 
                id="email"
                name="email"
                value={formData.email}
                onChange={handleInputChange}
                placeholder="homeowner@example.com"
                className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                data-testid="input-email"
              />
              <p className="text-sm text-muted-foreground mt-1">We'll send you maintenance reminders and tips</p>
            </div>

            {/* Collapsible More About Your Home Section */}
            <div className="border-t border-border pt-6">
              <button
                type="button"
                onClick={() => setShowExtraSection(!showExtraSection)}
                className="w-full flex items-center justify-between p-4 bg-muted/30 hover:bg-muted/50 rounded-lg transition-colors"
                data-testid="button-toggle-extra-section"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                    <i className="fas fa-info-circle text-blue-600 text-sm"></i>
                  </div>
                  <div className="text-left">
                    <h3 className="font-semibold text-base">More About Your Home</h3>
                    <p className="text-sm text-muted-foreground">
                      Optional: Help us understand your home better for tailored services
                    </p>
                  </div>
                </div>
                {showExtraSection ? (
                  <ChevronUp className="w-5 h-5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-muted-foreground" />
                )}
              </button>

              {showExtraSection && (
                <div className="mt-6 space-y-6 p-6 bg-muted/10 rounded-lg border border-border/50" data-testid="extra-home-section">
                  {/* Ownership & Planning */}
                  <div className="space-y-4">
                    <h4 className="font-medium text-lg border-b border-border pb-2">Ownership & Planning</h4>
                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="ownerType" className="block text-sm font-medium mb-2">I am a:</label>
                        <select
                          id="ownerType"
                          name="ownerType"
                          value={extraData.ownerType}
                          onChange={handleExtraInputChange}
                          className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                          data-testid="select-owner-type"
                        >
                          <option value="">Select ownership type</option>
                          <option value="owner">Homeowner</option>
                          <option value="renter">Renter</option>
                          <option value="investor">Investor/Landlord</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="sellWindow" className="block text-sm font-medium mb-2">Plans to sell:</label>
                        <select
                          id="sellWindow"
                          name="sellWindow"
                          value={extraData.sellWindow}
                          onChange={handleExtraInputChange}
                          className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                          data-testid="select-sell-window"
                        >
                          <option value="">Select timeframe</option>
                          <option value="none">No plans to sell</option>
                          <option value="lt12">Within 1 year</option>
                          <option value="12to24">1-2 years</option>
                          <option value="gt24">2+ years</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Property Details */}
                  <div className="space-y-4">
                    <h4 className="font-medium text-lg border-b border-border pb-2">Property Details</h4>
                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="yearBuilt" className="block text-sm font-medium mb-2">Year Built:</label>
                        <input
                          type="number"
                          id="yearBuilt"
                          name="yearBuilt"
                          value={extraData.yearBuilt}
                          onChange={handleExtraInputChange}
                          placeholder="1995"
                          min="1800"
                          max={new Date().getFullYear()}
                          className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                          data-testid="input-year-built"
                        />
                      </div>
                      <div>
                        <label htmlFor="lotSizeAcres" className="block text-sm font-medium mb-2">Lot Size (acres):</label>
                        <input
                          type="number"
                          id="lotSizeAcres"
                          name="lotSizeAcres"
                          value={extraData.lotSizeAcres}
                          onChange={handleExtraInputChange}
                          placeholder="0.25"
                          step="0.01"
                          min="0"
                          max="50"
                          className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                          data-testid="input-lot-size"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Flooring & Features */}
                  <div className="space-y-4">
                    <h4 className="font-medium text-lg border-b border-border pb-2">Flooring & Features</h4>
                    <div>
                      <label className="block text-sm font-medium mb-3">Flooring Types (check all that apply):</label>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {['hardwood', 'carpet', 'tile', 'laminate', 'vinyl', 'concrete'].map(type => (
                          <label key={type} className="flex items-center space-x-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={extraData.flooringTypes.includes(type)}
                              onChange={(e) => handleMultiSelectChange('flooringTypes', type, e.target.checked)}
                              className="rounded border-input"
                              data-testid={`checkbox-flooring-${type}`}
                            />
                            <span className="text-sm capitalize">{type}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    
                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="hasPool" className="block text-sm font-medium mb-2">Pool/Spa:</label>
                        <select
                          id="hasPool"
                          name="hasPool"
                          value={extraData.hasPool}
                          onChange={handleExtraInputChange}
                          className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                          data-testid="select-has-pool"
                        >
                          <option value="">Select option</option>
                          <option value="none">No pool/spa</option>
                          <option value="inground-pool">In-ground pool</option>
                          <option value="above-ground-pool">Above-ground pool</option>
                          <option value="spa-hot-tub">Spa/Hot tub</option>
                          <option value="both">Pool and spa</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="budgetRange" className="block text-sm font-medium mb-2">Annual home maintenance budget:</label>
                        <select
                          id="budgetRange"
                          name="budgetRange"
                          value={extraData.budgetRange}
                          onChange={handleExtraInputChange}
                          className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent"
                          data-testid="select-budget-range"
                        >
                          <option value="">Select budget range</option>
                          <option value="under-1000">Under $1,000</option>
                          <option value="1000-3000">$1,000 - $3,000</option>
                          <option value="3000-5000">$3,000 - $5,000</option>
                          <option value="5000-10000">$5,000 - $10,000</option>
                          <option value="over-10000">Over $10,000</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Recent Updates & Future Projects */}
                  <div className="space-y-4">
                    <h4 className="font-medium text-lg border-b border-border pb-2">Updates & Projects</h4>
                    <div>
                      <label className="block text-sm font-medium mb-3">Recent updates (last 5 years):</label>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {['roof', 'hvac', 'windows', 'flooring', 'kitchen', 'bathroom', 'paint', 'appliances'].map(update => (
                          <label key={update} className="flex items-center space-x-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={extraData.recentUpdates.includes(update)}
                              onChange={(e) => handleMultiSelectChange('recentUpdates', update, e.target.checked)}
                              className="rounded border-input"
                              data-testid={`checkbox-recent-${update}`}
                            />
                            <span className="text-sm capitalize">{update}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium mb-3">Future project interests:</label>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {['solar-panels', 'smart-home', 'security-system', 'landscaping', 'deck-patio', 'basement-finishing', 'energy-efficiency', 'accessibility'].map(project => (
                          <label key={project} className="flex items-center space-x-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={extraData.futureProjects.includes(project)}
                              onChange={(e) => handleMultiSelectChange('futureProjects', project, e.target.checked)}
                              className="rounded border-input"
                              data-testid={`checkbox-project-${project}`}
                            />
                            <span className="text-sm capitalize">{project.replace('-', ' ')}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Services & Communication */}
                  <div className="space-y-4">
                    <h4 className="font-medium text-lg border-b border-border pb-2">Services & Communication</h4>
                    <div>
                      <label className="block text-sm font-medium mb-3">Services I might need help finding:</label>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {['plumbing', 'electrical', 'hvac-repair', 'roofing', 'landscaping', 'cleaning', 'handyman', 'pest-control'].map(service => (
                          <label key={service} className="flex items-center space-x-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={extraData.serviceInterests.includes(service)}
                              onChange={(e) => handleMultiSelectChange('serviceInterests', service, e.target.checked)}
                              className="rounded border-input"
                              data-testid={`checkbox-service-${service}`}
                            />
                            <span className="text-sm capitalize">{service.replace('-', ' ')}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    
                    <div>
                      <label htmlFor="additionalNotes" className="block text-sm font-medium mb-2">Additional notes about your home:</label>
                      <textarea
                        id="additionalNotes"
                        name="additionalNotes"
                        value={extraData.additionalNotes}
                        onChange={handleExtraInputChange}
                        placeholder="Any special features, concerns, or details you'd like us to know..."
                        rows={3}
                        className="w-full px-3 py-2 border border-input rounded-md bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent resize-y"
                        data-testid="textarea-additional-notes"
                      />
                    </div>
                    
                    <div className="flex items-start space-x-3 p-4 bg-blue-50 rounded-lg border border-blue-200">
                      <input
                        type="checkbox"
                        id="marketingConsent"
                        name="marketingConsent"
                        checked={extraData.marketingConsent}
                        onChange={handleExtraInputChange}
                        className="mt-1 rounded border-input"
                        data-testid="checkbox-marketing-consent"
                      />
                      <label htmlFor="marketingConsent" className="text-sm text-gray-700">
                        <span className="font-medium">Stay informed:</span> I'd like to receive occasional updates about relevant home services, special offers, and maintenance tips that match my home profile.
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>
            
            <button 
              type="submit" 
              disabled={loading}
              className="w-full bg-primary text-primary-foreground py-3 rounded-md font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              data-testid="button-complete-setup"
            >
              {loading ? 'Setting up your home...' : 'Complete Setup'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}