import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { MlsOrder, MlsOrderFilters } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search, Filter, Eye, Home, Clock, CheckCircle, DollarSign } from "lucide-react";

const statusColors: Record<string, string> = {
  info_saved: "bg-blue-500",
  payment_pending: "bg-yellow-500",
  paid: "bg-green-500",
  needs_info: "bg-orange-500",
  in_review: "bg-purple-500",
  approved: "bg-teal-500",
  submitted_to_mls: "bg-indigo-500",
  live: "bg-emerald-500",
  canceled: "bg-gray-500"
};

const planColors: Record<string, string> = {
  basic: "bg-blue-100 text-blue-800",
  premium: "bg-purple-100 text-purple-800", 
  full_service: "bg-amber-100 text-amber-800"
};

export default function MlsDashboard() {
  const [token, setToken] = useState<string>("");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [selectedOrder, setSelectedOrder] = useState<MlsOrder | null>(null);
  
  // Filters state for MLS orders
  const [filters, setFilters] = useState<MlsOrderFilters>({
    status: [],
    plan: [],
    city: "",
    state: "",
    zip: "",
    email: "",
    dateFrom: "",
    dateTo: "",
    q: "",
    page: 1,
    pageSize: 25,
    sortBy: "createdAt",
    sortDir: "desc"
  });

  const { toast } = useToast();

  // Check for existing token on mount
  useEffect(() => {
    const storedToken = localStorage.getItem("adminToken");
    if (storedToken) {
      setToken(storedToken);
      setIsAuthenticated(true);
    }
  }, []);

  // Test token validity
  const testAuth = async (testToken: string) => {
    try {
      const response = await fetch("/api/admin/mls/orders?page=1&pageSize=1", {
        headers: {
          "Authorization": `Bearer ${testToken}`
        }
      });
      return response.ok;
    } catch {
      return false;
    }
  };

  // Handle login
  const handleLogin = async () => {
    if (!token.trim()) {
      toast({
        title: "Error",
        description: "Please enter an admin token",
        variant: "destructive",
      });
      return;
    }

    const isValid = await testAuth(token);
    if (isValid) {
      localStorage.setItem("adminToken", token);
      setIsAuthenticated(true);
      toast({
        title: "Success",
        description: "Successfully authenticated as admin",
      });
    } else {
      toast({
        title: "Error", 
        description: "Invalid admin token",
        variant: "destructive",
      });
    }
  };

  // Handle logout
  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    setToken("");
    setIsAuthenticated(false);
    setSelectedOrder(null);
  };

  // Configure API request headers for authenticated calls
  useEffect(() => {
    if (isAuthenticated && token) {
      queryClient.setDefaultOptions({
        queries: {
          queryFn: async ({ queryKey }) => {
            const url = Array.isArray(queryKey) ? queryKey[0] : queryKey;
            const response = await fetch(url as string, {
              headers: {
                "Authorization": `Bearer ${token}`
              }
            });
            
            if (response.status === 401) {
              handleLogout();
              throw new Error("Unauthorized");
            }
            
            if (!response.ok) {
              throw new Error("Request failed");
            }
            
            return response.json();
          }
        }
      });
    }
  }, [isAuthenticated, token]);

  // Helper function to build query string from filters
  const buildQueryString = (filters: MlsOrderFilters) => {
    const params = new URLSearchParams();
    
    if (filters.status?.length) params.set("status", filters.status.join(","));
    if (filters.plan?.length) params.set("plan", filters.plan.join(","));
    if (filters.city) params.set("city", filters.city);
    if (filters.state) params.set("state", filters.state);
    if (filters.zip) params.set("zip", filters.zip);
    if (filters.email) params.set("email", filters.email);
    if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
    if (filters.dateTo) params.set("dateTo", filters.dateTo);
    if (filters.q) params.set("q", filters.q);
    params.set("page", filters.page.toString());
    params.set("pageSize", filters.pageSize.toString());
    params.set("sortBy", filters.sortBy);
    params.set("sortDir", filters.sortDir);
    
    return params.toString();
  };

  // Fetch MLS orders with filters
  const queryString = buildQueryString(filters);
  const { data: ordersData, isLoading: ordersLoading } = useQuery({
    queryKey: [`/api/admin/mls/orders?${queryString}`, filters],
    enabled: isAuthenticated,
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  // Update order status mutation
  const updateStatusMutation = useMutation({
    mutationFn: async ({ orderId, status }: { orderId: string; status: string }) => {
      const response = await fetch(`/api/admin/mls/orders/${orderId}/status`, {
        method: "PATCH",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      });
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || 'Failed to update status');
      }
      
      return response.json();
    },
    onSuccess: () => {
      // Invalidate all MLS orders queries regardless of filter parameters
      queryClient.invalidateQueries({ 
        predicate: (query) => {
          const queryKey = query.queryKey;
          return Array.isArray(queryKey) && 
                 typeof queryKey[0] === 'string' && 
                 queryKey[0].startsWith('/api/admin/mls/orders');
        }
      });
      toast({
        title: "Success",
        description: "Order status updated successfully",
      });
      setSelectedOrder(null);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update order status",
        variant: "destructive",
      });
    },
  });

  const formatPrice = (cents: number) => {
    return `$${(cents / 100).toFixed(2)}`;
  };

  const formatDate = (date: string | Date | null) => {
    if (!date) return "N/A";
    return new Date(date).toLocaleDateString();
  };

  // Query automatically updates when filters change due to the queryKey dependency

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-center">MLS Orders Admin</CardTitle>
            <CardDescription className="text-center">
              Enter your admin token to access the MLS orders dashboard
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="token">Admin Token</Label>
              <Input
                id="token"
                type="password"
                placeholder="Enter admin token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLogin()}
                data-testid="input-admin-token"
              />
            </div>
            <Button 
              onClick={handleLogin} 
              className="w-full"
              data-testid="button-login"
            >
              Login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">MLS Orders Dashboard</h1>
            <p className="text-gray-600 dark:text-gray-400">Manage flat-fee MLS listing orders</p>
          </div>
          <Button onClick={handleLogout} variant="outline" data-testid="button-logout">
            Logout
          </Button>
        </div>

        {/* Filters */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Filter className="h-5 w-5" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
              <div>
                <Label htmlFor="search">Search</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <Input
                    id="search"
                    placeholder="Search orders..."
                    value={filters.q}
                    onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                    className="pl-10"
                    data-testid="input-search"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="status">Status</Label>
                <Select
                  value={filters.status?.length ? filters.status.join(",") : "all"}
                  onValueChange={(value) => setFilters({ ...filters, status: value === "all" ? [] : value.split(",") })}
                >
                  <SelectTrigger data-testid="select-status">
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="info_saved">Info Saved</SelectItem>
                    <SelectItem value="payment_pending">Payment Pending</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="needs_info">Needs Info</SelectItem>
                    <SelectItem value="in_review">In Review</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="submitted_to_mls">Submitted to MLS</SelectItem>
                    <SelectItem value="live">Live</SelectItem>
                    <SelectItem value="canceled">Canceled</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="plan">Plan</Label>
                <Select
                  value={filters.plan?.length ? filters.plan.join(",") : "all"}
                  onValueChange={(value) => setFilters({ ...filters, plan: value === "all" ? [] : value.split(",") })}
                >
                  <SelectTrigger data-testid="select-plan">
                    <SelectValue placeholder="All plans" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All plans</SelectItem>
                    <SelectItem value="basic">Basic ($99)</SelectItem>
                    <SelectItem value="premium">Premium ($299)</SelectItem>
                    <SelectItem value="full_service">Full Service ($999)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="state">State</Label>
                <Input
                  id="state"
                  placeholder="State"
                  value={filters.state}
                  onChange={(e) => setFilters({ ...filters, state: e.target.value })}
                  data-testid="input-state"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Orders List */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Home className="h-5 w-5" />
              MLS Orders ({ordersData?.total || 0})
            </CardTitle>
            <CardDescription>
              Manage flat-fee MLS listing orders and their status
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ordersLoading ? (
              <div className="text-center py-8">Loading orders...</div>
            ) : ordersData?.items?.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                No MLS orders found
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order ID</TableHead>
                      <TableHead>Property Address</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>Price</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ordersData?.items?.map((order: MlsOrder) => (
                      <TableRow key={order.id}>
                        <TableCell className="font-mono text-sm" data-testid={`text-order-id-${order.id}`}>
                          {order.id.slice(0, 8)}...
                        </TableCell>
                        <TableCell data-testid={`text-address-${order.id}`}>
                          <div className="max-w-xs">
                            <div className="font-medium">{order.street}</div>
                            <div className="text-sm text-gray-500">
                              {order.city}, {order.state} {order.zip}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge className={planColors[order.plan]} data-testid={`badge-plan-${order.id}`}>
                            {order.plan.replace('_', ' ').toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-semibold" data-testid={`text-price-${order.id}`}>
                          {formatPrice(order.priceCents)}
                        </TableCell>
                        <TableCell>
                          <Badge className={`${statusColors[order.status]} text-white`} data-testid={`badge-status-${order.id}`}>
                            {order.status.replace('_', ' ').toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell data-testid={`text-customer-${order.id}`}>
                          <div className="max-w-xs">
                            <div className="font-medium">{order.email}</div>
                            <div className="text-sm text-gray-500">{order.phone}</div>
                          </div>
                        </TableCell>
                        <TableCell data-testid={`text-created-${order.id}`}>
                          {formatDate(order.createdAt)}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedOrder(order)}
                            data-testid={`button-view-${order.id}`}
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Pagination */}
            {ordersData?.total && ordersData.total > filters.pageSize && (
              <div className="mt-4 flex justify-between items-center">
                <div className="text-sm text-gray-600">
                  Showing {((filters.page - 1) * filters.pageSize) + 1} to {Math.min(filters.page * filters.pageSize, ordersData.total)} of {ordersData.total} orders
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={filters.page <= 1}
                    onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                    data-testid="button-previous-page"
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={filters.page >= Math.ceil(ordersData.total / filters.pageSize)}
                    onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                    data-testid="button-next-page"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Order Details Dialog */}
        {selectedOrder && (
          <Dialog open={!!selectedOrder} onOpenChange={() => setSelectedOrder(null)}>
            <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>MLS Order Details</DialogTitle>
                <DialogDescription>
                  Order ID: {selectedOrder.id}
                </DialogDescription>
              </DialogHeader>
              
              <div className="space-y-6">
                {/* Order Info */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-sm font-medium">Plan</Label>
                    <div className="mt-1">
                      <Badge className={planColors[selectedOrder.plan]}>
                        {selectedOrder.plan.replace('_', ' ').toUpperCase()}
                      </Badge>
                    </div>
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Price</Label>
                    <div className="mt-1 font-semibold">
                      {formatPrice(selectedOrder.priceCents)}
                    </div>
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Status</Label>
                    <div className="mt-1">
                      <Badge className={`${statusColors[selectedOrder.status]} text-white`}>
                        {selectedOrder.status.replace('_', ' ').toUpperCase()}
                      </Badge>
                    </div>
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Created</Label>
                    <div className="mt-1">{formatDate(selectedOrder.createdAt)}</div>
                  </div>
                </div>

                {/* Property Details */}
                <div>
                  <Label className="text-sm font-medium">Property Address</Label>
                  <div className="mt-1">
                    <div>{selectedOrder.street}</div>
                    {selectedOrder.unit && <div>Unit {selectedOrder.unit}</div>}
                    <div>{selectedOrder.city}, {selectedOrder.state} {selectedOrder.zip}</div>
                  </div>
                </div>

                {/* Customer Info */}
                <div>
                  <Label className="text-sm font-medium">Customer Information</Label>
                  <div className="mt-1 space-y-1">
                    <div>Email: {selectedOrder.email}</div>
                    <div>Phone: {selectedOrder.phone}</div>
                  </div>
                </div>

                {/* Notes */}
                {selectedOrder.notes && (
                  <div>
                    <Label className="text-sm font-medium">Notes</Label>
                    <div className="mt-1 p-3 bg-gray-50 dark:bg-gray-800 rounded-md text-sm">
                      {selectedOrder.notes}
                    </div>
                  </div>
                )}

                {/* Status Update */}
                <div>
                  <Label className="text-sm font-medium">Update Status</Label>
                  <div className="mt-2 flex gap-2">
                    <Select
                      defaultValue={selectedOrder.status}
                      onValueChange={(newStatus) => {
                        updateStatusMutation.mutate({
                          orderId: selectedOrder.id,
                          status: newStatus
                        });
                      }}
                      disabled={updateStatusMutation.isPending}
                    >
                      <SelectTrigger className="w-48" data-testid="select-update-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="info_saved">Info Saved</SelectItem>
                        <SelectItem value="payment_pending">Payment Pending</SelectItem>
                        <SelectItem value="paid">Paid</SelectItem>
                        <SelectItem value="needs_info">Needs Info</SelectItem>
                        <SelectItem value="in_review">In Review</SelectItem>
                        <SelectItem value="approved">Approved</SelectItem>
                        <SelectItem value="submitted_to_mls">Submitted to MLS</SelectItem>
                        <SelectItem value="live">Live</SelectItem>
                        <SelectItem value="canceled">Canceled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </div>
  );
}