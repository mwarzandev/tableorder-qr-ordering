// Routes for guests (no login): table QR menu, online takeaway/delivery orders, tracking, edit, pay.
import { Router } from 'express';
import { z } from 'zod';
import { and, eq, asc } from 'drizzle-orm';
import { db, schema, ah, validate, realtime, getOrder, HttpError, toId, audit } from '../lib.js';
import { openState } from '../services/hours.js';
import { createOrder, editOrder, cancelOrder, getSettings, linesSchema, customerSchema } from '../services/orders.js';
import { checkPromo } from '../services/pricing.js';
import { portionsLeft } from '../services/inventory.js';
import { startPayment, getPayment, markPaid, markFailed, providerMode } from '../services/payments.js';

const { tables, categories, menuItems, orders, serviceRequests, optionGroups, options, deliveryAreas } = schema;
const r = Router();

async function findTable(token) {
  const table = token && (await db.query.tables.findFirst({ where: eq(tables.token, String(token)) }));
  if (!table) throw new HttpError(404, 'This QR code is not valid. Please ask the staff.');
  return table;
}

async function findByTrackToken(token) {
  const order = token && (await db.query.orders.findFirst({ where: eq(orders.trackToken, String(token)) }));
  if (!order) throw new HttpError(404, 'Order not found. Please check your link.');
  return order;
}

// Restaurant info + which order types / payment options are on
r.get('/config', ah(async (_req, res) => {
  const s = await getSettings();
  const areas = await db.select().from(deliveryAreas).where(eq(deliveryAreas.active, true)).orderBy(asc(deliveryAreas.name));
  res.json({
    settings: s,
    openState: openState(s),
    deliveryAreas: areas,
    payments: { JAZZCASH: providerMode('JAZZCASH'), EASYPAISA: providerMode('EASYPAISA') },
  });
}));

r.get('/table/:token', ah(async (req, res) => {
  const table = await findTable(req.params.token);
  res.json({ table: { id: table.id, number: table.number }, settings: await getSettings() });
}));

// Menu with available dishes. Dishes whose ingredients ran out are marked soldOut.
r.get('/menu', ah(async (_req, res) => {
  const list = await db.query.categories.findMany({
    orderBy: [asc(categories.sort), asc(categories.id)],
    with: { items: {
      where: eq(menuItems.available, true), orderBy: asc(menuItems.name),
      with: { optionGroups: { orderBy: asc(optionGroups.sort), with: { options: { where: eq(options.available, true), orderBy: asc(options.sort) } } } },
    } },
  });
  const left = await portionsLeft(db, list.flatMap((c) => c.items.map((i) => i.id)));
  res.json(list.filter((c) => c.items.length).map((c) => ({
    ...c,
    items: c.items.map((i) => {
      const n = left.get(i.id);
      return { ...i, left: Number.isFinite(n) ? n : null, soldOut: n === 0 };
    }),
  })));
}));

// Preview a promo code in the cart (the real discount is calculated again when the order is placed)
r.post('/promo/check', ah(async (req, res) => {
  const { code, subtotal } = validate(z.object({ code: z.string().min(1).max(40), subtotal: z.number().int().min(0) }), req.body);
  const { promo, discount } = await checkPromo(db, code, subtotal);
  res.json({ code: promo.code, discount, type: promo.type, value: promo.value });
}));

const orderSchema = z.object({
  type: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).optional().default('DINE_IN'),
  tableToken: z.string().optional(),
  note: z.string().max(300).optional().default(''),
  promoCode: z.string().max(40).optional(),
  payOnline: z.boolean().optional().default(false),
  items: linesSchema,
}).merge(customerSchema);

r.post('/orders', ah(async (req, res) => {
  const data = validate(orderSchema, req.body);
  let tableId = null;
  if (data.type === 'DINE_IN') tableId = (await findTable(data.tableToken)).id;
  const order = await createOrder({
    type: data.type, tableId, items: data.items, note: data.note, promoCode: data.promoCode, payOnline: data.payOnline,
    customer: { customerName: data.customerName, customerPhone: data.customerPhone, address: data.address, deliveryAreaId: data.deliveryAreaId },
  });
  res.status(201).json(order);
}));

// Old style lookup used by the table page (table token + order id)
r.get('/orders/:id', ah(async (req, res) => {
  const table = await findTable(req.query.token);
  const order = await getOrder(toId(req.params.id));
  if (!order || order.tableId !== table.id) throw new HttpError(404, 'Order not found');
  res.json(order);
}));

// ---- Track / edit / cancel an order with its secret link ----
r.get('/track/:trackToken', ah(async (req, res) => {
  const o = await findByTrackToken(req.params.trackToken);
  res.json({ order: await getOrder(o.id), settings: await getSettings() });
}));

r.put('/track/:trackToken', ah(async (req, res) => {
  const o = await findByTrackToken(req.params.trackToken);
  const { items } = validate(z.object({ items: linesSchema }), req.body);
  res.json(await editOrder(o.id, items, { by: 'GUEST' }));
}));

r.post('/track/:trackToken/cancel', ah(async (req, res) => {
  const o = await findByTrackToken(req.params.trackToken);
  if (!['PENDING', 'AWAITING_PAYMENT'].includes(o.status)) throw new HttpError(400, 'The kitchen has started this order, so it can no longer be cancelled here. Please contact the staff.');
  res.json(await cancelOrder(o.id));
}));

// Switch an online-pay order to cash (e.g. payment failed)
r.post('/track/:trackToken/pay-cash', ah(async (req, res) => {
  const o = await findByTrackToken(req.params.trackToken);
  if (o.status !== 'AWAITING_PAYMENT') throw new HttpError(400, 'This order is not waiting for payment');
  await db.update(orders).set({ status: 'PENDING', updatedAt: new Date() }).where(eq(orders.id, o.id));
  const order = await getOrder(o.id);
  realtime.io?.to('staff').emit('order:new', order);
  realtime.io?.to(`order:${order.id}`).emit('order:updated', order);
  res.json(order);
}));

// Rating after the meal. Happy guests are invited to review on Google, unhappy ones alert the owner.
r.post('/track/:trackToken/feedback', ah(async (req, res) => {
  const { rating, comment } = validate(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500).optional().default('') }), req.body);
  const o = await findByTrackToken(req.params.trackToken);
  if (o.status !== 'SERVED') throw new HttpError(400, 'You can rate your order after it is served');
  if (o.rating) throw new HttpError(400, 'Thank you, you already rated this order');
  await db.update(orders).set({ rating, feedback: comment, feedbackAt: new Date() }).where(eq(orders.id, o.id));
  const order = await getOrder(o.id);
  if (rating <= 3) {
    realtime.io?.to('staff').emit('feedback:low', { orderId: o.id, rating, comment, table: order.table?.number, customerName: order.customerName });
    audit(null, 'LOW_RATING', 'order', o.id, { rating, comment });
  }
  res.json(order);
}));

// The table's unpaid orders (running bill)
r.get('/bill/:token', ah(async (req, res) => {
  const table = await findTable(req.params.token);
  const list = await db.query.orders.findMany({
    where: and(eq(orders.tableId, table.id), eq(orders.paymentStatus, 'UNPAID')),
    with: { items: true },
  });
  res.json(list.filter((o) => o.status !== 'CANCELLED'));
}));

// Call waiter / ask for the bill
r.post('/requests', ah(async (req, res) => {
  const data = validate(z.object({ tableToken: z.string(), type: z.enum(['WAITER', 'BILL']) }), req.body);
  const table = await findTable(data.tableToken);
  const existing = await db.query.serviceRequests.findFirst({
    where: and(eq(serviceRequests.tableId, table.id), eq(serviceRequests.type, data.type), eq(serviceRequests.resolved, false)),
  });
  if (existing) return res.json(existing);
  const [created] = await db.insert(serviceRequests).values({ tableId: table.id, type: data.type }).returning();
  const request = { ...created, table: { number: table.number } };
  realtime.io?.to('staff').emit('request:new', request);
  res.status(201).json(request);
}));

// ---- Online payment ----
const payStartSchema = z.object({
  provider: z.enum(['JAZZCASH', 'EASYPAISA']),
  method: z.enum(['', 'WALLET', 'CARD']).optional().default(''),
  trackToken: z.string().optional(), // pay one order (takeaway / delivery / a single dine-in order)
  tableToken: z.string().optional(), // pay the whole table's running bill
});

r.post('/payments/start', ah(async (req, res) => {
  const data = validate(payStartSchema, req.body);
  let orderIds = [];
  let returnPath = '/';
  let phone = '';
  if (data.trackToken) {
    const o = await findByTrackToken(data.trackToken);
    orderIds = [o.id];
    phone = o.customerPhone;
    returnPath = `/track/${o.trackToken}`;
  } else if (data.tableToken) {
    const table = await findTable(data.tableToken);
    const list = await db.select().from(orders).where(and(eq(orders.tableId, table.id), eq(orders.paymentStatus, 'UNPAID')));
    orderIds = list.filter((o) => o.status !== 'CANCELLED').map((o) => o.id);
    returnPath = `/t/${table.token}?view=orders`;
  } else {
    throw new HttpError(400, 'Nothing to pay');
  }
  res.json(await startPayment({ orderIds, provider: data.provider, method: data.method, returnPath, phone }));
}));

r.get('/payments/:ref', ah(async (req, res) => {
  const p = await getPayment(req.params.ref);
  if (!p) throw new HttpError(404, 'Payment not found');
  res.json({ ref: p.ref, provider: p.provider, mode: p.mode, amount: p.amount, status: p.status, message: p.message, returnPath: p.returnPath, orderIds: p.orderIds });
}));

// Demo checkout only: simulate the customer paying or failing
r.post('/payments/:ref/demo', ah(async (req, res) => {
  const { success } = validate(z.object({ success: z.boolean() }), req.body);
  const p = await getPayment(req.params.ref);
  if (!p || p.mode !== 'DEMO') throw new HttpError(404, 'Payment not found');
  if (p.status !== 'PENDING') throw new HttpError(400, 'This payment is already finished');
  if (success) await markPaid(p.ref, { txnId: `DEMO-${p.ref}`, message: 'Demo payment' });
  else await markFailed(p.ref, { message: 'Payment was declined (demo)' });
  res.json(await getPayment(p.ref));
}));

// Customer backed out of the payment page
r.post('/payments/:ref/cancel', ah(async (req, res) => {
  const p = await getPayment(req.params.ref);
  if (!p) throw new HttpError(404, 'Payment not found');
  await markFailed(p.ref, { message: 'Payment cancelled by customer' });
  res.json(await getPayment(p.ref));
}));

export default r;
