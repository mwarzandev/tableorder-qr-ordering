// Database tables (Drizzle ORM, PostgreSQL)
import { pgTable, serial, integer, text, boolean, real, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  password: text('password').notNull(),
  role: text('role').notNull().default('KITCHEN'), // ADMIN | KITCHEN | WAITER
  createdAt: createdAt(),
});

export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  name: text('name').notNull().default('My Restaurant'),
  currency: text('currency').notNull().default('Rs'),
  taxPercent: real('tax_percent').notNull().default(0),
  takeawayEnabled: boolean('takeaway_enabled').notNull().default(true),
  deliveryEnabled: boolean('delivery_enabled').notNull().default(true),
  deliveryFee: integer('delivery_fee').notNull().default(0),
  minDeliveryOrder: integer('min_delivery_order').notNull().default(0),
  nameUr: text('name_ur').notNull().default(''),
  openingHours: jsonb('opening_hours'), // { mon: { open: '12:00', close: '23:30', closed: false }, ... }
  onlinePaused: boolean('online_paused').notNull().default(false),
  loyaltyEnabled: boolean('loyalty_enabled').notNull().default(true),
  pointsPer100: integer('points_per_100').notNull().default(5), // points earned per Rs 100 spent
  minRedeem: integer('min_redeem').notNull().default(100), // 1 point = Rs 1
  googleReviewUrl: text('google_review_url').notNull().default(''),
  taxAuthority: text('tax_authority').notNull().default(''), // FBR | SRB | PRA | KPRA | BRA
  ntn: text('ntn').notNull().default(''),
  strn: text('strn').notNull().default(''),
  posId: text('pos_id').notNull().default(''),
  receiptFooter: text('receipt_footer').notNull().default('Thank you! Please visit again.'),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  nameUr: text('name_ur').notNull().default(''),
  sort: integer('sort').notNull().default(0),
});

export const menuItems = pgTable('menu_items', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  nameUr: text('name_ur').notNull().default(''),
  description: text('description').notNull().default(''),
  descriptionUr: text('description_ur').notNull().default(''),
  price: integer('price').notNull(),
  imageUrl: text('image_url').notNull().default(''),
  available: boolean('available').notNull().default(true),
  categoryId: integer('category_id').notNull().references(() => categories.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
});

export const tables = pgTable('tables', {
  id: serial('id').primaryKey(),
  number: integer('number').notNull().unique(),
  token: text('token').notNull().unique(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  type: text('type').notNull().default('DINE_IN'), // DINE_IN | TAKEAWAY | DELIVERY
  tableId: integer('table_id').references(() => tables.id), // only for DINE_IN
  customerName: text('customer_name').notNull().default(''),
  customerPhone: text('customer_phone').notNull().default(''),
  address: text('address').notNull().default(''),
  trackToken: text('track_token'), // secret link for the guest to follow / edit / pay this order
  // AWAITING_PAYMENT | PENDING | PREPARING | READY | OUT_FOR_DELIVERY | SERVED | CANCELLED
  status: text('status').notNull().default('PENDING'),
  paymentStatus: text('payment_status').notNull().default('UNPAID'), // UNPAID | PAID
  paymentMethod: text('payment_method'), // CASH | CARD | JAZZCASH | EASYPAISA
  note: text('note').notNull().default(''),
  subtotal: integer('subtotal').notNull(),
  discount: integer('discount').notNull().default(0),
  promoCode: text('promo_code'), // a promo code, or MANUAL for a discount given by the owner
  tax: integer('tax').notNull().default(0),
  deliveryFee: integer('delivery_fee').notNull().default(0),
  total: integer('total').notNull(),
  source: text('source').notNull().default('GUEST'), // GUEST | STAFF
  createdBy: integer('created_by'), // staff user who took the order
  customerId: integer('customer_id'),
  deliveryArea: text('delivery_area').notNull().default(''),
  pointsUsed: integer('points_used').notNull().default(0),
  pointsEarned: integer('points_earned').notNull().default(0),
  refunded: integer('refunded').notNull().default(0),
  rating: integer('rating'),
  feedback: text('feedback').notNull().default(''),
  feedbackAt: timestamp('feedback_at', { withTimezone: true }),
  fbrInvoiceNo: text('fbr_invoice_no'),
  editedAt: timestamp('edited_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  menuItemId: integer('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  price: integer('price').notNull(),
  qty: integer('qty').notNull(),
  note: text('note').notNull().default(''),
  options: jsonb('options').notNull().default([]), // [{ id, group, name, priceDelta, portionPct }]
});

export const serviceRequests = pgTable('service_requests', {
  id: serial('id').primaryKey(),
  tableId: integer('table_id').notNull().references(() => tables.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // WAITER | BILL
  resolved: boolean('resolved').notNull().default(false),
  createdAt: createdAt(),
});

export const promoCodes = pgTable('promo_codes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  type: text('type').notNull(), // PERCENT | FIXED
  value: integer('value').notNull(),
  minOrder: integer('min_order').notNull().default(0),
  maxDiscount: integer('max_discount'), // cap for percent codes
  usageLimit: integer('usage_limit'), // null = unlimited
  usedCount: integer('used_count').notNull().default(0),
  active: boolean('active').notNull().default(true),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: createdAt(),
});

// Inventory: stock is kept in whole base units (g, ml or pcs) so there are no rounding errors
export const ingredients = pgTable('ingredients', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  unit: text('unit').notNull().default('g'), // g | ml | pcs
  stock: integer('stock').notNull().default(0),
  lowLevel: integer('low_level').notNull().default(0),
  createdAt: createdAt(),
});

// How much of each ingredient one portion of a dish uses
export const recipeItems = pgTable('recipe_items', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id').notNull().references(() => menuItems.id, { onDelete: 'cascade' }),
  ingredientId: integer('ingredient_id').notNull().references(() => ingredients.id, { onDelete: 'cascade' }),
  qty: integer('qty').notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  ingredientId: integer('ingredient_id').notNull().references(() => ingredients.id, { onDelete: 'cascade' }),
  change: integer('change').notNull(), // + added, - used
  reason: text('reason').notNull(), // PURCHASE | ADJUST | WASTE | ORDER | CANCEL | EDIT
  orderId: integer('order_id'),
  note: text('note').notNull().default(''),
  userId: integer('user_id'),
  createdAt: createdAt(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  ref: text('ref').notNull().unique(), // our transaction reference sent to the gateway
  provider: text('provider').notNull(), // JAZZCASH | EASYPAISA
  mode: text('mode').notNull(), // LIVE | DEMO
  amount: integer('amount').notNull(),
  orderIds: jsonb('order_ids').notNull(), // one payment can settle several orders (a table's running bill)
  status: text('status').notNull().default('PENDING'), // PENDING | PAID | FAILED
  returnPath: text('return_path').notNull().default('/'),
  gatewayTxnId: text('gateway_txn_id'),
  message: text('message').notNull().default(''),
  raw: jsonb('raw'),
  createdAt: createdAt(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
});

// Sizes and add-ons, e.g. "Size: Half / Full", "Extras: Cheese +100"
export const optionGroups = pgTable('option_groups', {
  id: serial('id').primaryKey(),
  menuItemId: integer('menu_item_id').notNull().references(() => menuItems.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  nameUr: text('name_ur').notNull().default(''),
  required: boolean('required').notNull().default(false),
  multi: boolean('multi').notNull().default(false),
  sort: integer('sort').notNull().default(0),
});

export const options = pgTable('options', {
  id: serial('id').primaryKey(),
  groupId: integer('group_id').notNull().references(() => optionGroups.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  nameUr: text('name_ur').notNull().default(''),
  priceDelta: integer('price_delta').notNull().default(0),
  portionPct: integer('portion_pct').notNull().default(100), // Full = 200: base recipe x2
  available: boolean('available').notNull().default(true),
  sort: integer('sort').notNull().default(0),
});

// Extra ingredients an add-on uses (e.g. Extra cheese -> 1 cheese slice)
export const optionRecipeItems = pgTable('option_recipe_items', {
  id: serial('id').primaryKey(),
  optionId: integer('option_id').notNull().references(() => options.id, { onDelete: 'cascade' }),
  ingredientId: integer('ingredient_id').notNull().references(() => ingredients.id, { onDelete: 'cascade' }),
  qty: integer('qty').notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  phone: text('phone').notNull().unique(), // normalised 03xxxxxxxxx
  name: text('name').notNull().default(''),
  points: integer('points').notNull().default(0),
  totalOrders: integer('total_orders').notNull().default(0),
  totalSpent: integer('total_spent').notNull().default(0),
  lastOrderAt: timestamp('last_order_at', { withTimezone: true }),
  notes: text('notes').notNull().default(''),
  createdAt: createdAt(),
});

export const deliveryAreas = pgTable('delivery_areas', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  fee: integer('fee').notNull().default(0),
  minOrder: integer('min_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id'),
  userName: text('user_name').notNull().default(''),
  action: text('action').notNull(),
  entity: text('entity').notNull().default(''),
  entityId: integer('entity_id'),
  details: jsonb('details'),
  createdAt: createdAt(),
});

export const cashMovements = pgTable('cash_movements', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(), // PAY_IN | PAY_OUT
  amount: integer('amount').notNull(),
  reason: text('reason').notNull().default(''),
  userId: integer('user_id'),
  createdAt: createdAt(),
});

export const dayClosings = pgTable('day_closings', {
  id: serial('id').primaryKey(),
  openedAt: timestamp('opened_at', { withTimezone: true }).notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }).notNull().defaultNow(),
  openingCash: integer('opening_cash').notNull().default(0),
  expectedCash: integer('expected_cash').notNull(),
  countedCash: integer('counted_cash').notNull(),
  difference: integer('difference').notNull(),
  cashLeft: integer('cash_left').notNull().default(0), // float kept in the drawer for the next shift
  summary: jsonb('summary').notNull(),
  note: text('note').notNull().default(''),
  userId: integer('user_id'),
  userName: text('user_name').notNull().default(''),
});

export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull().references(() => orders.id),
  amount: integer('amount').notNull(),
  method: text('method').notNull(),
  reason: text('reason').notNull().default(''),
  userId: integer('user_id'),
  createdAt: createdAt(),
});

// Relations let us load an order with its items and table in one query
export const categoriesRelations = relations(categories, ({ many }) => ({ items: many(menuItems) }));
export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  category: one(categories, { fields: [menuItems.categoryId], references: [categories.id] }),
  recipe: many(recipeItems),
  optionGroups: many(optionGroups),
}));
export const optionGroupsRelations = relations(optionGroups, ({ one, many }) => ({
  menuItem: one(menuItems, { fields: [optionGroups.menuItemId], references: [menuItems.id] }),
  options: many(options),
}));
export const optionsRelations = relations(options, ({ one, many }) => ({
  group: one(optionGroups, { fields: [options.groupId], references: [optionGroups.id] }),
  recipe: many(optionRecipeItems),
}));
export const optionRecipeItemsRelations = relations(optionRecipeItems, ({ one }) => ({
  option: one(options, { fields: [optionRecipeItems.optionId], references: [options.id] }),
  ingredient: one(ingredients, { fields: [optionRecipeItems.ingredientId], references: [ingredients.id] }),
}));
export const customersRelations = relations(customers, ({ many }) => ({ orders: many(orders) }));
export const ingredientsRelations = relations(ingredients, ({ many }) => ({ recipeItems: many(recipeItems) }));
export const recipeItemsRelations = relations(recipeItems, ({ one }) => ({
  menuItem: one(menuItems, { fields: [recipeItems.menuItemId], references: [menuItems.id] }),
  ingredient: one(ingredients, { fields: [recipeItems.ingredientId], references: [ingredients.id] }),
}));
export const stockMovementsRelations = relations(stockMovements, ({ one }) => ({
  ingredient: one(ingredients, { fields: [stockMovements.ingredientId], references: [ingredients.id] }),
}));
export const tablesRelations = relations(tables, ({ many }) => ({ orders: many(orders), requests: many(serviceRequests) }));
export const ordersRelations = relations(orders, ({ one, many }) => ({
  table: one(tables, { fields: [orders.tableId], references: [tables.id] }),
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  refunds: many(refunds),
  items: many(orderItems),
}));
export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
}));
export const refundsRelations = relations(refunds, ({ one }) => ({
  order: one(orders, { fields: [refunds.orderId], references: [orders.id] }),
}));
export const serviceRequestsRelations = relations(serviceRequests, ({ one }) => ({
  table: one(tables, { fields: [serviceRequests.tableId], references: [tables.id] }),
}));
