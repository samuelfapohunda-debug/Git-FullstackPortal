import { z } from "zod";
import { pgTable, serial, varchar, text, integer, boolean, timestamp, json, numeric, jsonb, pgEnum } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";

// Firebase Timestamp type
export interface FirebaseTimestamp {
  seconds: number;
  nanoseconds: number;
}

// Agent schema for Firebase
export const agentSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  password: z.string().optional(), // Not stored in Firestore, handled by Firebase Auth
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type Agent = z.infer<typeof agentSchema>;
export type InsertAgent = z.infer<typeof agentSchema>;

// Magnet schema for Firebase
export const magnetSchema = z.object({
  id: z.string(), // UUID
  batchId: z.string(),
  agentId: z.string(),
  token: z.string(),
  isUsed: z.boolean().default(false),
  setupUrl: z.string().optional(),
  url: z.string().optional(), // Legacy support for some routes
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type Magnet = z.infer<typeof magnetSchema>;
export type InsertMagnet = z.infer<typeof magnetSchema>;

// Magnet batch schema for Firebase
export const magnetBatchSchema = z.object({
  id: z.string(), // UUID
  agentId: z.string(),
  qty: z.number(),
  csvPath: z.string().optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type MagnetBatch = z.infer<typeof magnetBatchSchema>;
export type InsertMagnetBatch = z.infer<typeof magnetBatchSchema>;

// Household schema for Firebase
export const householdSchema = z.object({
  id: z.string(), // UUID
  magnetToken: z.string(),
  agentId: z.string(),
  name: z.string(),
  email: z.string().email(),
  address: z.string(),
  city: z.string(),
  state: z.string(),
  zip: z.string(),
  homeType: z.enum(['single_family', 'condo', 'townhouse', 'apartment', 'mobile', 'other']),
  climateZone: z.string().optional(),
  phone: z.string().optional(),
  smsOptIn: z.boolean().optional().default(false),
  activatedAt: z.date().optional(),
  lastReminder: z.date().optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type Household = z.infer<typeof householdSchema>;
export type InsertHousehold = z.infer<typeof householdSchema>;

// Task schema for Firebase
export const taskSchema = z.object({
  id: z.string(), // UUID
  householdId: z.string(),
  agentId: z.string(),
  title: z.string(),
  description: z.string().optional(),
  category: z.enum(['hvac', 'plumbing', 'electrical', 'roofing', 'gutters', 'windows', 'doors', 'flooring', 'exterior', 'interior', 'appliances', 'other']),
  frequency: z.enum(['once', 'monthly', 'quarterly', 'biannually', 'annually', 'custom']),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  status: z.enum(['pending', 'completed', 'skipped', 'overdue']).default('pending'),
  scheduledDate: z.date(),
  completedAt: z.date().optional(),
  notes: z.string().optional(),
  reminderSent: z.boolean().default(false),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type Task = z.infer<typeof taskSchema>;
export type InsertTask = z.infer<typeof taskSchema>;

// Lead schema for Firebase
export const leadSchema = z.object({
  id: z.string(), // UUID
  agentId: z.string(),
  householdId: z.string().optional(),
  name: z.string(),
  email: z.string().email(),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zip: z.string().optional(),
  homeType: z.enum(['single_family', 'condo', 'townhouse', 'apartment', 'mobile', 'other']).optional(),
  serviceInterest: z.enum(['hvac', 'plumbing', 'electrical', 'roofing', 'gutters', 'windows', 'doors', 'flooring', 'exterior', 'interior', 'appliances', 'general']).optional(),
  service: z.string().optional(), // Legacy support
  status: z.enum(['new', 'contacted', 'qualified', 'proposal_sent', 'won', 'lost']).default('new'),
  source: z.enum(['magnet_setup', 'referral', 'website', 'social', 'advertising', 'other']).default('magnet_setup'),
  notes: z.string().optional(),
  estimatedValue: z.number().optional(),
  followUpDate: z.date().optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type Lead = z.infer<typeof leadSchema>;
export type InsertLead = z.infer<typeof leadSchema>;

// Helper functions for Firebase Timestamp conversion
export function timestampToDate(timestamp: FirebaseTimestamp | Date | undefined): Date | undefined {
  if (!timestamp) return undefined;
  if (timestamp instanceof Date) return timestamp;
  return new Date(timestamp.seconds * 1000 + timestamp.nanoseconds / 1000000);
}

export function dateToTimestamp(date: Date | undefined): FirebaseTimestamp | undefined {
  if (!date) return undefined;
  const seconds = Math.floor(date.getTime() / 1000);
  const nanoseconds = (date.getTime() % 1000) * 1000000;
  return { seconds, nanoseconds };
}

// Collection names for Firebase
export const COLLECTIONS = {
  AGENTS: 'agents',
  MAGNETS: 'magnets', 
  MAGNET_BATCHES: 'magnetBatches',
  HOUSEHOLDS: 'households',
  TASKS: 'tasks',
  LEADS: 'leads'
} as const;

// Insert schemas
export const insertAgentSchema = agentSchema.omit({ createdAt: true, updatedAt: true });
export const insertMagnetBatchSchema = magnetBatchSchema.omit({ createdAt: true, updatedAt: true });
export const insertMagnetSchema = magnetSchema.omit({ createdAt: true, updatedAt: true });
export const insertHouseholdSchema = householdSchema.omit({ createdAt: true, updatedAt: true });
export const insertTaskSchema = taskSchema.omit({ createdAt: true, updatedAt: true });
export const insertLeadSchema = leadSchema.omit({ createdAt: true, updatedAt: true });

// Batch creation schema for admin API
export const insertBatchSchema = z.object({
  agentId: z.string().min(1),
  qty: z.number().positive().max(1000),
});

// Setup and API schemas
export const setupActivateSchema = z.object({
  token: z.string().min(1),
  zip: z.string().regex(/^\d{5}$/, "ZIP code must be 5 digits"),
  home_type: z.string().min(1),
  sqft: z.number().positive().optional(),
  hvac_type: z.string().optional(),
  water_heater: z.string().optional(),
  roof_age_years: z.number().min(0).max(100).optional(),
  email: z.string().email().optional(),
});

export const setupPreviewSchema = z.object({
  zip: z.string().regex(/^\d{5}$/, "ZIP code must be 5 digits"),
  home_type: z.string().min(1),
  sqft: z.number().positive().optional(),
  hvac_type: z.string().optional(),
  water_heater: z.string().optional(),
  roof_age_years: z.number().min(0).max(100).optional(),
});

export const taskCompleteSchema = z.object({
  householdToken: z.string().min(1),
  task_code: z.string().min(1),
});

export const agentLoginSchema = z.object({
  email: z.string().email(),
});

export const checkoutSchema = z.object({
  sku: z.enum(['100pack', '500pack', 'single', 'twopack']),
  agentId: z.string().optional(),
});

export const leadsSchema = z.object({
  householdToken: z.string().min(1),
  service: z.enum(['hvac', 'gutter', 'plumbing', 'electrical', 'roofing', 'flooring', 'painting', 'landscaping']),
  notes: z.string().optional(),
});

export const smsOptInSchema = z.object({
  token: z.string().min(1),
  phone: z.string().regex(/^\+?[1-9]\d{1,14}$/, "Invalid phone number format"),
});

export const smsVerifySchema = z.object({
  token: z.string().min(1),
  code: z.string().length(6, "Verification code must be 6 digits"),
});

// Home Maintenance Task schema for PostgreSQL
export const homeMaintenanceTaskSchema = z.object({
  id: z.number(),
  taskCode: z.string(),
  category: z.string(),
  taskName: z.string(),
  baseFrequency: z.string(),
  monthsHotHumid: z.string().nullable(),
  monthsColdSnow: z.string().nullable(),
  monthsMixed: z.string().nullable(),
  monthsAridMountain: z.string().nullable(),
  seasonalTag: z.string().nullable(),
  howTo: z.string(),
  whyItMatters: z.string(),
  estMinutes: z.number(),
  materials: z.string().nullable(),
  safetyNote: z.string().nullable(),
  appliesIfFreeze: z.boolean(),
  appliesIfHurricane: z.boolean(),
  appliesIfWildfire: z.boolean(),
  appliesIfHardWater: z.boolean(),
  appliesIfHasSprinklers: z.boolean(),
  proServiceRecommended: z.boolean(),
  diyOk: z.boolean(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type HomeMaintenanceTask = z.infer<typeof homeMaintenanceTaskSchema>;

// Drizzle table definitions for PostgreSQL
export const homeMaintenanceTasksTable = pgTable("home_maintenance_tasks", {
  id: serial("id").primaryKey(),
  taskCode: varchar("task_code", { length: 100 }).notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  taskName: varchar("task_name", { length: 255 }).notNull(),
  baseFrequency: varchar("base_frequency", { length: 50 }).notNull(),
  monthsHotHumid: varchar("months_hot_humid", { length: 50 }),
  monthsColdSnow: varchar("months_cold_snow", { length: 50 }),
  monthsMixed: varchar("months_mixed", { length: 50 }),
  monthsAridMountain: varchar("months_arid_mountain", { length: 50 }),
  seasonalTag: varchar("seasonal_tag", { length: 50 }),
  howTo: text("how_to").notNull(),
  whyItMatters: text("why_it_matters").notNull(),
  estMinutes: integer("est_minutes").notNull(),
  materials: text("materials"),
  safetyNote: text("safety_note"),
  appliesIfFreeze: boolean("applies_if_freeze").notNull().default(false),
  appliesIfHurricane: boolean("applies_if_hurricane").notNull().default(false),
  appliesIfWildfire: boolean("applies_if_wildfire").notNull().default(false),
  appliesIfHardWater: boolean("applies_if_hard_water").notNull().default(false),
  appliesIfHasSprinklers: boolean("applies_if_has_sprinklers").notNull().default(false),
  proServiceRecommended: boolean("pro_service_recommended").notNull().default(false),
  diyOk: boolean("diy_ok").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Create insert schema using drizzle-zod
export const insertHomeMaintenanceTaskSchema = createInsertSchema(homeMaintenanceTasksTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertHomeMaintenanceTask = z.infer<typeof insertHomeMaintenanceTaskSchema>;

// Type exports
export type SetupActivateRequest = z.infer<typeof setupActivateSchema>;
export type SetupPreviewRequest = z.infer<typeof setupPreviewSchema>;
export type TaskCompleteRequest = z.infer<typeof taskCompleteSchema>;
export type LeadsRequest = z.infer<typeof leadsSchema>;
export type SmsOptInRequest = z.infer<typeof smsOptInSchema>;
export type SmsVerifyRequest = z.infer<typeof smsVerifySchema>;

// Pro Request schema for "Request a Pro" feature
export const proRequestSchema = z.object({
  id: z.string(), // UUID
  trade: z.enum(['roofing', 'plumbing', 'electrical', 'hvac', 'general']),
  urgency: z.enum(['emergency', '24h', '3days', 'flexible']),
  description: z.string().min(1).max(2000),
  photos: z.array(z.string()).max(5).default([]), // Array of URLs
  addressLine1: z.string().min(1),
  addressLine2: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  zip: z.string().regex(/^\d{5}$/, "ZIP code must be 5 digits"),
  contactName: z.string().min(1),
  contactEmail: z.string().email(),
  contactPhone: z.string().min(1),
  preferredWindows: z.string().optional(),
  status: z.enum(['new', 'assigned', 'in_progress', 'completed', 'canceled']).default('new'),
  providerAssigned: z.string().optional(),
  publicTrackingCode: z.string(), // Short slug for public tracking
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type ProRequest = z.infer<typeof proRequestSchema>;

// Provider schema for directory
export const providerSchema = z.object({
  id: z.string(), // UUID
  name: z.string().min(1),
  trade: z.enum(['roofing', 'plumbing', 'electrical', 'hvac', 'general']),
  coverageZips: z.array(z.string()),
  email: z.string().email(),
  phone: z.string().min(1),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type Provider = z.infer<typeof providerSchema>;

// Pro Request Drizzle table definition
export const proRequestsTable = pgTable("pro_requests", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  trade: varchar("trade", { length: 50 }).notNull(),
  urgency: varchar("urgency", { length: 50 }).notNull(),
  description: text("description").notNull(),
  photos: json("photos").$type<string[]>().default([]),
  addressLine1: varchar("address_line_1", { length: 255 }).notNull(),
  addressLine2: varchar("address_line_2", { length: 255 }),
  city: varchar("city", { length: 100 }).notNull(),
  state: varchar("state", { length: 50 }).notNull(),
  zip: varchar("zip", { length: 5 }).notNull(),
  contactName: varchar("contact_name", { length: 255 }).notNull(),
  contactEmail: varchar("contact_email", { length: 255 }).notNull(),
  contactPhone: varchar("contact_phone", { length: 50 }).notNull(),
  preferredWindows: text("preferred_windows"),
  status: varchar("status", { length: 50 }).notNull().default('new'),
  providerAssigned: varchar("provider_assigned", { length: 255 }),
  publicTrackingCode: varchar("public_tracking_code", { length: 20 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Provider Drizzle table definition
export const providersTable = pgTable("providers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: varchar("name", { length: 255 }).notNull(),
  trade: varchar("trade", { length: 50 }).notNull(),
  coverageZips: json("coverage_zips").$type<string[]>().notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 50 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Insert schemas for Pro Requests
export const insertProRequestSchema = proRequestSchema.omit({ 
  id: true, 
  createdAt: true, 
  updatedAt: true,
  publicTrackingCode: true,
  status: true 
});
export type InsertProRequest = z.infer<typeof insertProRequestSchema>;

// Insert schemas for Providers  
export const insertProviderSchema = providerSchema.omit({ 
  id: true, 
  createdAt: true, 
  updatedAt: true 
});
export type InsertProvider = z.infer<typeof insertProviderSchema>;

// API request schemas
export const createProRequestSchema = z.object({
  trade: z.enum(['roofing', 'plumbing', 'electrical', 'hvac', 'general']),
  urgency: z.enum(['emergency', '24h', '3days', 'flexible']),
  description: z.string().min(1).max(2000),
  addressLine1: z.string().min(1),
  addressLine2: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  zip: z.string().regex(/^\d{5}$/, "ZIP code must be 5 digits"),
  contactName: z.string().min(1),
  contactEmail: z.string().email(),
  contactPhone: z.string().min(1),
  preferredWindows: z.string().optional(),
});

export const updateProRequestStatusSchema = z.object({
  status: z.enum(['new', 'assigned', 'in_progress', 'completed', 'canceled']),
  providerAssigned: z.string().optional(),
});

// Type exports for API
export type CreateProRequestRequest = z.infer<typeof createProRequestSchema>;
export type UpdateProRequestStatusRequest = z.infer<typeof updateProRequestStatusSchema>;

// Audit Event schema for tracking changes
export const auditEventSchema = z.object({
  id: z.string(), // UUID
  requestId: z.string(), // Foreign key to pro_requests
  actor: z.string().default('admin'),
  type: z.enum(['status_change', 'provider_assignment', 'note_created']),
  data: z.record(z.any()), // JSON data for storing diff or payload
  createdAt: z.date().optional(),
});

export type AuditEvent = z.infer<typeof auditEventSchema>;

// Note schema for internal notes
export const noteSchema = z.object({
  id: z.string(), // UUID
  requestId: z.string(), // Foreign key to pro_requests
  author: z.string().default('admin'),
  message: z.string().min(1).max(2000),
  createdAt: z.date().optional(),
});

export type Note = z.infer<typeof noteSchema>;

// Audit Event Drizzle table definition
export const auditEventsTable = pgTable("audit_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  requestId: varchar("request_id", { length: 255 }).notNull(),
  actor: varchar("actor", { length: 100 }).notNull().default('admin'),
  type: varchar("type", { length: 50 }).notNull(),
  data: json("data").$type<Record<string, any>>().notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Note Drizzle table definition
export const notesTable = pgTable("notes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  requestId: varchar("request_id", { length: 255 }).notNull(),
  author: varchar("author", { length: 100 }).notNull().default('admin'),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Insert schemas for new tables
export const insertAuditEventSchema = auditEventSchema.omit({ 
  id: true, 
  createdAt: true 
});
export type InsertAuditEvent = z.infer<typeof insertAuditEventSchema>;

export const insertNoteSchema = noteSchema.omit({ 
  id: true, 
  createdAt: true 
});
export type InsertNote = z.infer<typeof insertNoteSchema>;

// Admin API request schemas
export const createNoteSchema = z.object({
  message: z.string().min(1).max(2000),
});

export const adminProRequestFiltersSchema = z.object({
  status: z.array(z.enum(['new', 'assigned', 'in_progress', 'completed', 'canceled'])).optional(),
  trade: z.enum(['roofing', 'plumbing', 'electrical', 'hvac', 'general']).optional(),
  urgency: z.enum(['emergency', '24h', '3days', 'flexible']).optional(),
  zip: z.string().regex(/^\d{5}$/).optional(),
  providerAssigned: z.string().optional(),
  q: z.string().optional(), // Search query
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(25),
  sortBy: z.enum(['createdAt', 'updatedAt', 'urgency', 'status']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export type AdminProRequestFilters = z.infer<typeof adminProRequestFiltersSchema>;
export type CreateNoteRequest = z.infer<typeof createNoteSchema>;

// =====================================================
// ORDER MAGNET SYSTEM SCHEMAS (E-COMMERCE)
// =====================================================

// Order Magnet System - Using Drizzle table definitions as source of truth

// Enums for Order Magnet System
export const orderMagnetPaymentStatusEnum = pgEnum('order_magnet_payment_status', [
  'unpaid', 'paid', 'failed', 'refunded'
]);

export const orderMagnetOrderStatusEnum = pgEnum('order_magnet_order_status', [
  'new', 'processing', 'shipped', 'delivered', 'canceled'
]);

export const orderMagnetActivationStatusEnum = pgEnum('order_magnet_activation_status', [
  'inactive', 'active'
]);

export const orderMagnetBatchStatusEnum = pgEnum('order_magnet_batch_status', [
  'open', 'submitted', 'completed', 'canceled'
]);

export const orderMagnetShipmentStatusEnum = pgEnum('order_magnet_shipment_status', [
  'pending', 'shipped', 'delivered', 'failed'
]);

// Drizzle table definitions for Order Magnet System
export const orderMagnetOrdersTable = pgTable("order_magnet_orders", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  customerName: varchar("customer_name", { length: 255 }).notNull(),
  customerEmail: varchar("customer_email", { length: 255 }).notNull(),
  customerPhone: varchar("customer_phone", { length: 50 }).notNull(),
  shipAddressLine1: varchar("ship_address_line_1", { length: 255 }).notNull(),
  shipAddressLine2: varchar("ship_address_line_2", { length: 255 }),
  shipCity: varchar("ship_city", { length: 100 }).notNull(),
  shipState: varchar("ship_state", { length: 50 }).notNull(),
  shipZip: varchar("ship_zip", { length: 5 }).notNull(),
  shipCountry: varchar("ship_country", { length: 10 }).notNull().default('US'),
  subtotal: numeric("subtotal", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  shippingFee: numeric("shipping_fee", { precision: 10, scale: 2, mode: 'number' }).notNull().default(0),
  discount: numeric("discount", { precision: 10, scale: 2, mode: 'number' }).notNull().default(0),
  tax: numeric("tax", { precision: 10, scale: 2, mode: 'number' }).notNull().default(0),
  total: numeric("total", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  paymentStatus: orderMagnetPaymentStatusEnum("payment_status").notNull().default('unpaid'),
  paymentProvider: varchar("payment_provider", { length: 20 }).notNull().default('stripe'),
  paymentRef: varchar("payment_ref", { length: 255 }),
  status: orderMagnetOrderStatusEnum("status").notNull().default('new'),
  source: varchar("source", { length: 100 }),
  utmSource: varchar("utm_source", { length: 100 }),
  utmMedium: varchar("utm_medium", { length: 100 }),
  utmCampaign: varchar("utm_campaign", { length: 100 }),
  notes: text("notes"),
});

export const orderMagnetItemsTable = pgTable("order_magnet_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  orderId: varchar("order_id").notNull(),
  sku: varchar("sku", { length: 100 }).notNull(),
  quantity: integer("quantity").notNull().default(1),
  unitPrice: numeric("unit_price", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  activationCode: varchar("activation_code", { length: 20 }).notNull().unique(),
  qrUrl: varchar("qr_url", { length: 500 }).notNull(),
  activationStatus: orderMagnetActivationStatusEnum("activation_status").notNull().default('inactive'),
  activatedAt: timestamp("activated_at"),
  activatedByEmail: varchar("activated_by_email", { length: 255 }),
  scanCount: integer("scan_count").notNull().default(0),
  lastScanAt: timestamp("last_scan_at"),
  printBatchId: varchar("print_batch_id"),
  serialNumber: varchar("serial_number", { length: 50 }),
  printFileUrl: varchar("print_file_url", { length: 500 }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const orderMagnetBatchesTable = pgTable("order_magnet_batches", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: varchar("name", { length: 255 }).notNull(),
  printerName: varchar("printer_name", { length: 255 }),
  status: orderMagnetBatchStatusEnum("status").notNull().default('open'),
  unitCost: numeric("unit_cost", { precision: 10, scale: 2, mode: 'number' }),
  quantity: integer("quantity").notNull().default(0),
  submittedAt: timestamp("submitted_at"),
  completedAt: timestamp("completed_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const orderMagnetShipmentsTable = pgTable("order_magnet_shipments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  orderId: varchar("order_id").notNull(),
  carrier: varchar("carrier", { length: 100 }),
  trackingNumber: varchar("tracking_number", { length: 100 }),
  labelUrl: varchar("label_url", { length: 500 }),
  status: orderMagnetShipmentStatusEnum("status").notNull().default('pending'),
  shippedAt: timestamp("shipped_at"),
  expectedDelivery: timestamp("expected_delivery"),
  deliveredAt: timestamp("delivered_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const orderMagnetAuditEventsTable = pgTable("order_magnet_audit_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  orderId: varchar("order_id"),
  itemId: varchar("item_id"),
  createdAt: timestamp("created_at").defaultNow(),
  actor: varchar("actor", { length: 100 }).notNull().default('admin'),
  type: varchar("type", { length: 50 }).notNull(),
  data: jsonb("data").notNull(),
});

// Contact Messages table
export const contactMessagesTable = pgTable("contact_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  subject: varchar("subject", { length: 160 }).notNull(),
  message: text("message").notNull(),
  sourceIp: varchar("source_ip", { length: 45 }), // IPv6 can be up to 45 chars
  status: varchar("status", { length: 20 }).notNull().default('new'),
  ticketId: varchar("ticket_id", { length: 20 }).notNull(),
  tags: jsonb("tags").$type<string[]>().default([]),
});

// Drizzle-generated insert schemas and types for Order Magnet system
export const insertOrderMagnetOrderSchema = createInsertSchema(orderMagnetOrdersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertOrderMagnetOrder = z.infer<typeof insertOrderMagnetOrderSchema>;
export type OrderMagnetOrder = typeof orderMagnetOrdersTable.$inferSelect;

export const insertOrderMagnetItemSchema = createInsertSchema(orderMagnetItemsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertOrderMagnetItem = z.infer<typeof insertOrderMagnetItemSchema>;
export type OrderMagnetItem = typeof orderMagnetItemsTable.$inferSelect;

export const insertOrderMagnetBatchSchema = createInsertSchema(orderMagnetBatchesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertOrderMagnetBatch = z.infer<typeof insertOrderMagnetBatchSchema>;
export type OrderMagnetBatch = typeof orderMagnetBatchesTable.$inferSelect;

export const insertOrderMagnetShipmentSchema = createInsertSchema(orderMagnetShipmentsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertOrderMagnetShipment = z.infer<typeof insertOrderMagnetShipmentSchema>;
export type OrderMagnetShipment = typeof orderMagnetShipmentsTable.$inferSelect;

export const insertOrderMagnetAuditEventSchema = createInsertSchema(orderMagnetAuditEventsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertOrderMagnetAuditEvent = z.infer<typeof insertOrderMagnetAuditEventSchema>;
export type OrderMagnetAuditEvent = typeof orderMagnetAuditEventsTable.$inferSelect;

// Contact Message schemas and types
export const insertContactMessageSchema = createInsertSchema(contactMessagesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  ticketId: true, // Generated by API
  sourceIp: true, // Set by API
  status: true, // Defaults to 'new'
});
export type InsertContactMessage = z.infer<typeof insertContactMessageSchema>;
export type ContactMessage = typeof contactMessagesTable.$inferSelect;

// Contact form validation schema (for API endpoint)
export const contactFormSchema = z.object({
  name: z.string().min(1, "Name is required").max(120, "Name must be 120 characters or less"),
  email: z.string().email("Please enter a valid email address"),
  subject: z.string().min(1, "Subject is required").max(160, "Subject must be 160 characters or less"),
  message: z.string().min(1, "Message is required").max(5000, "Message must be 5000 characters or less"),
});
export type ContactFormData = z.infer<typeof contactFormSchema>;

// Admin contact message filters
export const adminContactMessageFiltersSchema = z.object({
  status: z.array(z.enum(['new', 'read', 'replied'])).optional(),
  q: z.string().optional(), // Search query
  dateFrom: z.string().optional(), // ISO date string
  dateTo: z.string().optional(), // ISO date string
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(25),
  sortBy: z.enum(['createdAt', 'updatedAt', 'status']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});
export type AdminContactMessageFilters = z.infer<typeof adminContactMessageFiltersSchema>;

// API request schemas for Order Magnet system
export const updateOrderMagnetOrderStatusSchema = z.object({
  status: z.enum(['paid', 'in_production', 'shipped', 'delivered', 'activated', 'canceled', 'refunded']),
  paymentStatus: z.enum(['paid', 'refunded', 'partial_refund']).optional(),
  paymentRef: z.string().optional(),
});

export const updateOrderMagnetShipmentSchema = z.object({
  carrier: z.string().optional(),
  trackingNumber: z.string().optional(),
  labelUrl: z.string().optional(),
  status: z.enum(['label_created', 'in_transit', 'out_for_delivery', 'delivered', 'exception', 'lost']),
  shippedAt: z.string().optional(), // ISO date string
  expectedDelivery: z.string().optional(), // ISO date string
  deliveredAt: z.string().optional(), // ISO date string
});

export const createOrderMagnetBatchSchema = z.object({
  name: z.string().min(1),
  printerName: z.string().optional(),
  unitCost: z.number().min(0).optional(),
  notes: z.string().optional(),
  itemIds: z.array(z.string()).optional(), // Items to add to batch
});

export const updateOrderMagnetBatchStatusSchema = z.object({
  status: z.enum(['submitted', 'printing', 'complete', 'canceled']),
  unitCost: z.number().min(0).optional(),
  submittedAt: z.string().optional(), // ISO date string
  completedAt: z.string().optional(), // ISO date string
});

export const activateItemSchema = z.object({
  itemId: z.string().optional(),
  activationEmail: z.string().email().optional(),
});

export const resendEmailSchema = z.object({
  type: z.enum(['confirmation', 'shipped', 'delivered', 'activation_reminder']),
});

export const adminOrderMagnetFiltersSchema = z.object({
  status: z.array(z.enum(['new', 'paid', 'in_production', 'shipped', 'delivered', 'activated', 'canceled', 'refunded'])).optional(),
  paymentStatus: z.array(z.enum(['unpaid', 'paid', 'refunded', 'partial_refund'])).optional(),
  dateFrom: z.string().optional(), // ISO date string
  dateTo: z.string().optional(), // ISO date string
  sku: z.string().optional(),
  zip: z.string().regex(/^\d{5}$/).optional(),
  batchId: z.string().optional(),
  carrier: z.string().optional(),
  activationStatus: z.enum(['inactive', 'activated', 'deactivated']).optional(),
  q: z.string().optional(), // Search query
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(25),
  sortBy: z.enum(['createdAt', 'updatedAt', 'status', 'total']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

// Type exports for Order Magnet API
export type UpdateOrderMagnetOrderStatusRequest = z.infer<typeof updateOrderMagnetOrderStatusSchema>;
export type UpdateOrderMagnetShipmentRequest = z.infer<typeof updateOrderMagnetShipmentSchema>;
export type CreateOrderMagnetBatchRequest = z.infer<typeof createOrderMagnetBatchSchema>;
export type UpdateOrderMagnetBatchStatusRequest = z.infer<typeof updateOrderMagnetBatchStatusSchema>;
export type ActivateItemRequest = z.infer<typeof activateItemSchema>;
export type ResendEmailRequest = z.infer<typeof resendEmailSchema>;
export type AdminOrderMagnetFilters = z.infer<typeof adminOrderMagnetFiltersSchema>;

// =====================================================
// FLAT-FEE MLS SYSTEM SCHEMAS
// =====================================================

// MLS Registry table - per-MLS configuration and rules
export const mlsRegistryTable = pgTable("mls_registry", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  mlsId: varchar("mls_id", { length: 50 }).notNull().unique(), // External MLS identifier
  name: varchar("name", { length: 255 }).notNull(),
  states: jsonb("states").$type<string[]>().notNull().default([]),
  zips: jsonb("zips").$type<string[]>().notNull().default([]),
  baseFee: numeric("base_fee", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  listingPeriodMin: integer("listing_period_min").notNull().default(1), // months
  listingPeriodMax: integer("listing_period_max").notNull().default(12), // months
  photoLimitMin: integer("photo_limit_min").notNull().default(1),
  photoLimitMax: integer("photo_limit_max").notNull().default(50),
  remarksRulesRef: text("remarks_rules_ref"), // URL or reference to content rules
  domResetRulesRef: text("dom_reset_rules_ref"), // Days on market reset rules
  showingVendors: jsonb("showing_vendors").$type<string[]>().notNull().default([]), // ShowingTime, BrokerBay, etc.
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// MLS Plans table - plans associated with each MLS
export const mlsPlansTable = pgTable("mls_plans", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  mlsId: varchar("mls_id", { length: 50 }).notNull(), // FK to mls_registry.mls_id
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  price: numeric("price", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  isDefault: boolean("is_default").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// MLS Add-ons table - add-ons associated with each MLS
export const mlsAddOnsTable = pgTable("mls_addons", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  mlsId: varchar("mls_id", { length: 50 }).notNull(), // FK to mls_registry.mls_id
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  price: numeric("price", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  category: varchar("category", { length: 50 }).notNull(), // listing_help, showing_management, yard_sign, etc.
  settings: jsonb("settings").$type<Record<string, any>>().notNull().default({}), // Config for the add-on
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Main Listings table - comprehensive property listing data
export const listingsTable = pgTable("listings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  sellerId: varchar("seller_id", { length: 255 }).notNull(), // User who created listing
  mlsId: varchar("mls_id", { length: 50 }).notNull(), // FK to mls_registry.mls_id
  
  // Address and location
  addressLine1: varchar("address_line_1", { length: 255 }).notNull(),
  addressLine2: varchar("address_line_2", { length: 255 }),
  city: varchar("city", { length: 100 }).notNull(),
  state: varchar("state", { length: 50 }).notNull(),
  zip: varchar("zip", { length: 10 }).notNull(),
  latitude: numeric("latitude", { precision: 10, scale: 7, mode: 'number' }),
  longitude: numeric("longitude", { precision: 10, scale: 7, mode: 'number' }),
  
  // Property details
  propertyType: varchar("property_type", { length: 50 }).notNull(), // single_family, condo, etc.
  beds: integer("beds"),
  baths: numeric("baths", { precision: 3, scale: 1, mode: 'number' }),
  squareFootage: integer("square_footage"),
  lotSize: numeric("lot_size", { precision: 10, scale: 2, mode: 'number' }),
  yearBuilt: integer("year_built"),
  
  // Pricing and terms
  listPrice: numeric("list_price", { precision: 12, scale: 2, mode: 'number' }).notNull(),
  buyerAgentCommissionPct: numeric("buyer_agent_commission_pct", { precision: 5, scale: 2, mode: 'number' }),
  concessions: text("concessions"),
  financingAccepted: jsonb("financing_accepted").$type<string[]>().notNull().default([]),
  
  // Listing content
  publicRemarks: text("public_remarks"),
  privateAgentRemarks: text("private_agent_remarks"),
  showingInstructions: text("showing_instructions"),
  
  // HOA and school info
  hoaFee: numeric("hoa_fee", { precision: 10, scale: 2, mode: 'number' }),
  hoaName: varchar("hoa_name", { length: 255 }),
  schoolDistrict: varchar("school_district", { length: 255 }),
  
  // Media
  photos: jsonb("photos").$type<string[]>().notNull().default([]), // URLs
  virtualTourUrl: varchar("virtual_tour_url", { length: 500 }),
  
  // Documents
  disclosures: jsonb("disclosures").$type<string[]>().notNull().default([]), // URLs
  listingAgreement: varchar("listing_agreement", { length: 500 }), // URL
  
  // Listing terms
  listingStart: timestamp("listing_start"),
  listingEnd: timestamp("listing_end"),
  
  // Status and workflow
  status: varchar("status", { length: 30 }).notNull().default('new'),
  // new, needs_info, approved, submitted_to_mls, live, changes_pending, canceled, withdrawn
  
  // MLS integration
  mlsNumber: varchar("mls_number", { length: 50 }),
  publicUrl: varchar("public_url", { length: 500 }),
  
  // Seller contact
  sellerName: varchar("seller_name", { length: 255 }).notNull(),
  sellerEmail: varchar("seller_email", { length: 255 }).notNull(),
  sellerPhone: varchar("seller_phone", { length: 50 }),
  
  // Attestations and compliance
  ownershipAttested: boolean("ownership_attested").notNull().default(false),
  fairHousingAttested: boolean("fair_housing_attested").notNull().default(false),
  leadPaintDisclosure: boolean("lead_paint_disclosure"), // Required for pre-1978
  
  // Showing management
  showingVendor: varchar("showing_vendor", { length: 100 }), // Selected platform
  showingContactMethod: varchar("showing_contact_method", { length: 50 }), // direct, platform
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Listing Orders table - payment and plan selection
export const listingOrdersTable = pgTable("listing_orders", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id", { length: 255 }).notNull(),
  
  // Order items (plan + add-ons)
  planId: varchar("plan_id", { length: 255 }).notNull(),
  addOnIds: jsonb("addon_ids").$type<string[]>().notNull().default([]),
  
  // Pricing breakdown
  planPrice: numeric("plan_price", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  addOnsPrice: numeric("addons_price", { precision: 10, scale: 2, mode: 'number' }).notNull().default('0'),
  subtotal: numeric("subtotal", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  tax: numeric("tax", { precision: 10, scale: 2, mode: 'number' }).notNull().default('0'),
  total: numeric("total", { precision: 10, scale: 2, mode: 'number' }).notNull(),
  
  // Payment processing
  paymentStatus: varchar("payment_status", { length: 20 }).notNull().default('unpaid'),
  paymentProvider: varchar("payment_provider", { length: 20 }).notNull().default('stripe'),
  stripePaymentRef: varchar("stripe_payment_ref", { length: 255 }),
  paidAt: timestamp("paid_at"),
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Listing Notes table - internal notes for listings
export const listingNotesTable = pgTable("listing_notes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id", { length: 255 }).notNull(),
  author: varchar("author", { length: 100 }).notNull().default('admin'),
  message: text("message").notNull(),
  isInternal: boolean("is_internal").notNull().default(true), // vs. visible to seller
  createdAt: timestamp("created_at").defaultNow(),
});

// Listing Audit Events table - comprehensive audit trail
export const listingAuditEventsTable = pgTable("listing_audit_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  listingId: varchar("listing_id", { length: 255 }).notNull(),
  actor: varchar("actor", { length: 100 }).notNull().default('admin'),
  type: varchar("type", { length: 50 }).notNull(),
  // created, approved, needs_info, submitted, live, change, canceled, withdrawn, relisted
  data: jsonb("data").$type<Record<string, any>>().notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Insert schemas and types for MLS Registry
export const insertMlsRegistrySchema = createInsertSchema(mlsRegistryTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMlsRegistry = z.infer<typeof insertMlsRegistrySchema>;
export type MlsRegistry = typeof mlsRegistryTable.$inferSelect;

// Insert schemas and types for MLS Plans
export const insertMlsPlanSchema = createInsertSchema(mlsPlansTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMlsPlan = z.infer<typeof insertMlsPlanSchema>;
export type MlsPlan = typeof mlsPlansTable.$inferSelect;

// Insert schemas and types for MLS Add-ons
export const insertMlsAddOnSchema = createInsertSchema(mlsAddOnsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMlsAddOn = z.infer<typeof insertMlsAddOnSchema>;
export type MlsAddOn = typeof mlsAddOnsTable.$inferSelect;

// Insert schemas and types for Listings
export const insertListingSchema = createInsertSchema(listingsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertListing = z.infer<typeof insertListingSchema>;
export type Listing = typeof listingsTable.$inferSelect;

// Insert schemas and types for Listing Orders
export const insertListingOrderSchema = createInsertSchema(listingOrdersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertListingOrder = z.infer<typeof insertListingOrderSchema>;
export type ListingOrder = typeof listingOrdersTable.$inferSelect;

// Insert schemas and types for Listing Notes
export const insertListingNoteSchema = createInsertSchema(listingNotesTable).omit({
  id: true,
  createdAt: true,
});
export type InsertListingNote = z.infer<typeof insertListingNoteSchema>;
export type ListingNote = typeof listingNotesTable.$inferSelect;

// Insert schemas and types for Listing Audit Events
export const insertListingAuditEventSchema = createInsertSchema(listingAuditEventsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertListingAuditEvent = z.infer<typeof insertListingAuditEventSchema>;
export type ListingAuditEvent = typeof listingAuditEventsTable.$inferSelect;

// API request schemas for MLS system

// Create listing schema (seller intake)
export const createListingSchema = z.object({
  // Required property details
  addressLine1: z.string().min(1, "Address is required"),
  addressLine2: z.string().optional(),
  city: z.string().min(1, "City is required"),
  state: z.string().min(2, "State is required").max(50),
  zip: z.string().regex(/^\d{5}(-\d{4})?$/, "Invalid ZIP code"),
  
  propertyType: z.enum(['single_family', 'condo', 'townhouse', 'multi_family', 'vacant_land', 'commercial', 'other']),
  beds: z.number().min(0).optional(),
  baths: z.number().min(0).optional(),
  squareFootage: z.number().min(1).optional(),
  lotSize: z.number().min(0).optional(),
  yearBuilt: z.number().min(1800).max(new Date().getFullYear()).optional(),
  
  // Pricing
  listPrice: z.number().min(1, "List price is required"),
  buyerAgentCommissionPct: z.number().min(0).max(10).optional(),
  concessions: z.string().optional(),
  financingAccepted: z.array(z.string()).default([]),
  
  // Content
  publicRemarks: z.string().max(2000, "Public remarks must be 2000 characters or less").optional(),
  privateAgentRemarks: z.string().max(1000, "Private remarks must be 1000 characters or less").optional(),
  showingInstructions: z.string().max(500, "Showing instructions must be 500 characters or less").optional(),
  
  // Optional details
  hoaFee: z.number().min(0).optional(),
  hoaName: z.string().max(255).optional(),
  schoolDistrict: z.string().max(255).optional(),
  virtualTourUrl: z.string().url().optional(),
  
  // Listing terms
  listingPeriodMonths: z.number().min(1).max(12).default(6),
  
  // Seller info
  sellerName: z.string().min(1, "Seller name is required"),
  sellerEmail: z.string().email("Valid email required"),
  sellerPhone: z.string().min(1, "Phone number required"),
  
  // Attestations
  ownershipAttested: z.boolean().refine(val => val === true, "Must attest to ownership"),
  fairHousingAttested: z.boolean().refine(val => val === true, "Must agree to fair housing compliance"),
  leadPaintDisclosure: z.boolean().optional(),
  
  // Showing preferences
  showingVendor: z.string().optional(),
  showingContactMethod: z.enum(['direct', 'platform']).default('direct'),
});

// Create listing order schema (plan + add-ons selection)
export const createListingOrderSchema = z.object({
  listingId: z.string().min(1, "Listing ID is required"),
  planId: z.string().min(1, "Plan selection is required"),
  addOnIds: z.array(z.string()).default([]),
});

// Listing document upload schema
export const listingDocumentUploadSchema = z.object({
  documentType: z.enum(['deed', 'hoa_docs', 'disclosures', 'photo', 'floor_plan', 'other']),
  fileName: z.string().min(1, "File name is required").max(255),
  fileSize: z.number().min(1).max(50 * 1024 * 1024), // Max 50MB
  mimeType: z.string().optional(),
  description: z.string().max(500).optional(),
});

// Admin listing update schema
export const adminListingUpdateSchema = z.object({
  status: z.enum(['new', 'needs_info', 'approved', 'submitted_to_mls', 'live', 'changes_pending', 'canceled', 'withdrawn']).optional(),
  adminNotes: z.string().max(1000).optional(),
});

// MLS packet request schema
export const mlsPacketRequestSchema = z.object({
  format: z.enum(['json', 'csv']).default('json'),
});

// Admin update listing status schema
export const updateListingStatusSchema = z.object({
  status: z.enum(['new', 'needs_info', 'approved', 'submitted_to_mls', 'live', 'changes_pending', 'canceled', 'withdrawn']),
  mlsNumber: z.string().optional(),
  publicUrl: z.string().url().optional(),
  notes: z.string().optional(),
});

// Create listing note schema
export const createListingNoteSchema = z.object({
  message: z.string().min(1).max(2000),
  isInternal: z.boolean().default(true),
});

// Admin listing filters schema
export const adminListingFiltersSchema = z.object({
  status: z.array(z.enum(['new', 'needs_info', 'approved', 'submitted_to_mls', 'live', 'changes_pending', 'canceled', 'withdrawn'])).optional(),
  mlsId: z.string().optional(),
  state: z.string().optional(),
  zip: z.string().optional(),
  propertyType: z.string().optional(),
  priceMin: z.number().min(0).optional(),
  priceMax: z.number().min(0).optional(),
  dateFrom: z.string().optional(), // ISO date string
  dateTo: z.string().optional(), // ISO date string
  q: z.string().optional(), // Search query
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(25),
  sortBy: z.enum(['createdAt', 'updatedAt', 'listPrice', 'status']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

// Change order schema (price/photo/remarks updates)
export const listingChangeOrderSchema = z.object({
  listPrice: z.number().min(1).optional(),
  publicRemarks: z.string().max(2000).optional(),
  privateAgentRemarks: z.string().max(1000).optional(),
  photos: z.array(z.string()).optional(), // New photo URLs
  showingInstructions: z.string().max(500).optional(),
  reason: z.string().min(1, "Change reason is required"),
});

// Type exports for MLS API
export type CreateListingRequest = z.infer<typeof createListingSchema>;
export type CreateListingOrderRequest = z.infer<typeof createListingOrderSchema>;
export type UpdateListingStatusRequest = z.infer<typeof updateListingStatusSchema>;
export type CreateListingNoteRequest = z.infer<typeof createListingNoteSchema>;
export type AdminListingFilters = z.infer<typeof adminListingFiltersSchema>;
export type ListingChangeOrderRequest = z.infer<typeof listingChangeOrderSchema>;

// ====================================
// NEW MLS ORDER SYSTEM TABLES (SIMPLIFIED)
// ====================================

// MLS Order table - simplified flat-fee listing orders
export const mlsOrdersTable = pgTable("mls_orders", {
  id: varchar("id").primaryKey().default(sql`lpad(nextval('mls_order_id_seq')::text, 9, '0')`),
  
  // Plan selection
  plan: varchar("plan", { length: 20 }).notNull(), // basic|premium|full_service
  priceCents: integer("price_cents").notNull(),
  
  // Customer info
  email: varchar("email", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 50 }).notNull(),
  
  // Property address
  street: varchar("street", { length: 255 }).notNull(),
  unit: varchar("unit", { length: 50 }),
  city: varchar("city", { length: 100 }).notNull(),
  state: varchar("state", { length: 2 }).notNull(),
  zip: varchar("zip", { length: 5 }).notNull(),
  
  // Additional info
  photos: jsonb("photos").$type<string[]>().notNull().default([]), // Array of photo object paths
  notes: text("notes"),
  
  // Status workflow
  status: varchar("status", { length: 30 }).notNull().default('info_saved'),
  // info_saved|payment_pending|paid|needs_info|in_review|approved|submitted_to_mls|live|canceled
  
  // Stripe payment info
  paymentLinkUrl: varchar("payment_link_url", { length: 500 }),
  paymentIntentId: varchar("payment_intent_id", { length: 255 }),
  checkoutSessionId: varchar("checkout_session_id", { length: 255 }),
  amountReceived: integer("amount_received"), // Actual amount received from Stripe in cents
  paidAt: timestamp("paid_at"), // When payment was confirmed by Stripe
  
  // Webhook processing and email tracking
  lastProcessedEventId: varchar("last_processed_event_id", { length: 255 }), // For idempotency
  emailConfirmationsSentAt: timestamp("email_confirmations_sent_at"), // Prevent duplicate emails
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// MLS Agreement table - listing service agreements
export const mlsAgreementsTable = pgTable("mls_agreements", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  orderId: varchar("order_id", { length: 255 }).notNull(),
  
  templateVersion: varchar("template_version", { length: 50 }).notNull(),
  renderedHtml: text("rendered_html"),
  pdfUrl: varchar("pdf_url", { length: 500 }),
  signedFileUrl: varchar("signed_file_url", { length: 500 }),
  
  status: varchar("status", { length: 30 }).notNull().default('draft'),
  // draft|sent|signed|uploaded_by_customer
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// MLS Audit Event table - audit trail for orders
export const mlsAuditEventsTable = pgTable("mls_audit_events", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  orderId: varchar("order_id", { length: 255 }).notNull(),
  
  actor: varchar("actor", { length: 100 }).notNull().default('system'), // system|admin|customer
  type: varchar("type", { length: 50 }).notNull(),
  // order_created|info_saved|payment_succeeded|status_change|agreement_generated|agreement_uploaded|email_sent
  data: jsonb("data").$type<Record<string, any>>().notNull().default({}),
  
  createdAt: timestamp("created_at").defaultNow(),
});

// Insert schemas and types for MLS Orders
export const insertMlsOrderSchema = createInsertSchema(mlsOrdersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMlsOrder = z.infer<typeof insertMlsOrderSchema>;
export type MlsOrder = typeof mlsOrdersTable.$inferSelect;

// Insert schemas and types for MLS Agreements
export const insertMlsAgreementSchema = createInsertSchema(mlsAgreementsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertMlsAgreement = z.infer<typeof insertMlsAgreementSchema>;
export type MlsAgreement = typeof mlsAgreementsTable.$inferSelect;

// Insert schemas and types for MLS Audit Events
export const insertMlsAuditEventSchema = createInsertSchema(mlsAuditEventsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertMlsAuditEvent = z.infer<typeof insertMlsAuditEventSchema>;
export type MlsAuditEvent = typeof mlsAuditEventsTable.$inferSelect;

// MLS Order creation schema (public API)
export const createMlsOrderSchema = z.object({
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
});

// MLS Order status update schema (admin API)
export const updateMlsOrderStatusSchema = z.object({
  status: z.enum(['info_saved', 'payment_pending', 'paid', 'needs_info', 'in_review', 'approved', 'submitted_to_mls', 'live', 'canceled']),
  notes: z.string().optional(),
});

// MLS Order filters schema (admin API)
export const mlsOrderFiltersSchema = z.object({
  status: z.array(z.enum(['info_saved', 'payment_pending', 'paid', 'needs_info', 'in_review', 'approved', 'submitted_to_mls', 'live', 'canceled'])).optional(),
  plan: z.array(z.enum(['basic', 'premium', 'full_service'])).optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zip: z.string().optional(),
  email: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  q: z.string().optional(), // Search query
  page: z.number().min(1).default(1),
  pageSize: z.number().min(1).max(100).default(25),
  sortBy: z.enum(['createdAt', 'updatedAt', 'status']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

// Type exports for new MLS Order API
export type CreateMlsOrderRequest = z.infer<typeof createMlsOrderSchema>;
export type UpdateMlsOrderStatusRequest = z.infer<typeof updateMlsOrderStatusSchema>;
export type MlsOrderFilters = z.infer<typeof mlsOrderFiltersSchema>;

// ====================================
// HOME PROFILES SYSTEM (Extended Home Data)
// ====================================

// Home Profiles table - extended home data for future services targeting
export const homeProfilesTable = pgTable("home_profiles", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  setupToken: varchar("setup_token", { length: 255 }).notNull().unique(), // Links to magnet setup
  householdId: varchar("household_id", { length: 255 }), // Links to Firebase household if exists
  
  // Basic home data (from existing setup)
  zip: varchar("zip", { length: 5 }).notNull(),
  city: varchar("city", { length: 255 }),
  state: varchar("state", { length: 2 }),
  
  // Ownership & Timeline
  ownerType: varchar("owner_type", { length: 20 }), // owner|landlord|pm|flipper
  sellWindow: varchar("sell_window", { length: 20 }), // none|lt12|12to24|gt24
  
  // Ages & Systems
  yearBuilt: integer("year_built"),
  roofMaterial: varchar("roof_material", { length: 20 }), // asphalt|metal|tile|other
  roofAgeYears: integer("roof_age_years"),
  hvacType: varchar("hvac_type", { length: 20 }), // gas|electric|heat_pump
  hvacAgeYears: integer("hvac_age_years"),
  hvacLastServiceMonth: varchar("hvac_last_service_month", { length: 7 }), // YYYY-MM format
  waterHeaterType: varchar("water_heater_type", { length: 20 }), // tank|tankless
  waterHeaterAgeYears: integer("water_heater_age_years"),
  waterHeaterCapacityGal: integer("water_heater_capacity_gal"),
  
  // Inventory & Exterior
  exteriorType: varchar("exterior_type", { length: 20 }), // siding|brick|stucco|other
  lotSqFt: integer("lot_sq_ft"),
  appliances: jsonb("appliances").$type<Array<{name: string, brand: string, year: number}>>().default([]),
  
  // Services context
  insuranceProvider: varchar("insurance_provider", { length: 255 }),
  insuranceRenewalMonth: integer("insurance_renewal_month"), // 1-12
  electricProvider: varchar("electric_provider", { length: 255 }),
  gasProvider: varchar("gas_provider", { length: 255 }),
  hasHoa: boolean("has_hoa").default(false),
  hoaName: varchar("hoa_name", { length: 255 }),
  
  // Projects & Tech
  plannedProjects: jsonb("planned_projects").$type<string[]>().default([]), // e.g., ["kitchen","solar"]
  smartHomeGear: jsonb("smart_home_gear").$type<string[]>().default([]), // e.g., ["nest","ring","other:lutron"]
  
  // Budget & Contact
  budgetBand: varchar("budget_band", { length: 20 }), // lt2k|2to10k|gt10k
  contactPrefChannel: varchar("contact_pref_channel", { length: 20 }), // email|sms
  contactPrefCadence: varchar("contact_pref_cadence", { length: 20 }), // monthly|quarterly|urgent_only
  
  // Privacy
  marketingConsent: boolean("marketing_consent").default(true),
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Insert schema for home profiles
export const insertHomeProfileSchema = createInsertSchema(homeProfilesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// Update schema for home profiles (all fields optional for PATCH)
export const updateHomeProfileSchema = createInsertSchema(homeProfilesTable).omit({
  id: true,
  setupToken: true,
  createdAt: true,
  updatedAt: true,
}).partial();

// Types
export type HomeProfile = typeof homeProfilesTable.$inferSelect;
export type InsertHomeProfile = z.infer<typeof insertHomeProfileSchema>;
export type UpdateHomeProfile = z.infer<typeof updateHomeProfileSchema>;

// API schema for saving extra home data
export const saveExtraHomeDataSchema = z.object({
  // Ownership & Timeline
  ownerType: z.enum(['owner', 'landlord', 'pm', 'flipper']).optional(),
  sellWindow: z.enum(['none', 'lt12', '12to24', 'gt24']).optional(),
  
  // Ages & Systems
  yearBuilt: z.number().min(1800).max(new Date().getFullYear()).optional(),
  roofMaterial: z.enum(['asphalt', 'metal', 'tile', 'other']).optional(),
  roofAgeYears: z.number().min(0).max(50).optional(),
  hvacType: z.enum(['gas', 'electric', 'heat_pump']).optional(),
  hvacAgeYears: z.number().min(0).max(50).optional(),
  hvacLastServiceMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(), // YYYY-MM
  waterHeaterType: z.enum(['tank', 'tankless']).optional(),
  waterHeaterAgeYears: z.number().min(0).max(50).optional(),
  waterHeaterCapacityGal: z.number().min(10).max(200).optional(),
  
  // Inventory & Exterior
  exteriorType: z.enum(['siding', 'brick', 'stucco', 'other']).optional(),
  lotSqFt: z.number().min(100).max(1000000).optional(),
  appliances: z.array(z.object({
    name: z.string().min(1).max(100),
    brand: z.string().min(1).max(100),
    year: z.number().min(1950).max(new Date().getFullYear())
  })).optional(),
  
  // Services context
  insuranceProvider: z.string().max(255).optional(),
  insuranceRenewalMonth: z.number().min(1).max(12).optional(),
  electricProvider: z.string().max(255).optional(),
  gasProvider: z.string().max(255).optional(),
  hasHoa: z.boolean().optional(),
  hoaName: z.string().max(255).optional(),
  
  // Projects & Tech
  plannedProjects: z.array(z.enum(['kitchen', 'bath', 'flooring', 'roof', 'solar', 'adu', 'landscaping'])).optional(),
  smartHomeGear: z.array(z.string().max(100)).optional(),
  
  // Budget & Contact
  budgetBand: z.enum(['lt2k', '2to10k', 'gt10k']).optional(),
  contactPrefChannel: z.enum(['email', 'sms']).optional(),
  contactPrefCadence: z.enum(['monthly', 'quarterly', 'urgent_only']).optional(),
  
  // Privacy
  marketingConsent: z.boolean().optional(),
});

export type SaveExtraHomeDataRequest = z.infer<typeof saveExtraHomeDataSchema>;
