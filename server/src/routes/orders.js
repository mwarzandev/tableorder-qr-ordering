// Orders for staff: kitchen screen, waiter, billing, POS (staff takes an order), edit, discounts.
import { Router } from 'express';
import { z } from 'zod';
import { and, eq, gte, inArray, or, desc, asc, sql } from 'drizzle-orm';
import { db, schema, ah, auth, validate, emitOrder, startOfDay, realtime, getOrder, orderWith, HttpError, toId, audit, normalizePhone } from '../lib.js';
import { createOrder, editOrder, cancelOrder, setManualDiscount, linesSchema, customerSchema, getSettings } from '../services/orders.js';
import { settleOrders } from '../services/payments.js';
import { upsertCustomer, spendPoints, givePointsBack } from '../services/loyalty.js';
import { computeTotals } from '../services/pricing.js';

const { orders, serviceRequests, refunds, customers } = schema;
const r = Router();

const OPEN = ['AWAITING_PAYMENT', 'PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'];
// Allowed next steps for each order type
const FLOW = {
  DINE_IN: ['PENDING', 'PREPARING', 'READY', 'SERVED'],
  TAKEAWAY: ['PENDING', 'PREPARING', 'READY', 'SERVED'],
  DELIVERY: ['PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'SERVED'],
};

// GET /api/orders?scope=active|today|all&status=READY&tableId=3&type=DELIVERY
r.get('/', auth(), ah(async (req, res) => {
  const { scope = 'today', status, tableId, type } = req.query;
  const conds = [];
  if (scope === 'active') {
    conds.push(or(inArray(orders.status, OPEN), and(eq(orders.status, 'SERVED'), eq(orders.paymentStatus, 'UNPAID'))));
  } else if (scope === 'today') {
    conds.push(gte(orders.createdAt, startOfDay()));
  }
  if (status) conds.push(eq(orders.status, String(status)));
  if (tableId) conds.push(eq(orders.tableId, toId(tableId)));
  if (type) conds.push(eq(orders.type, String(type)));
  res.json(await db.query.orders.findMany({
    where: conds.length ? and(...conds) : undefined,
    with: orderWith,
    orderBy: desc(orders.createdAt),
    limit: 300,
  }));
}));

// Staff takes an order (walk-in, phone order, guest without a phone)
const posSchema = z.object({
  type: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']),
  tableId: z.number().int().optional(),
  note: z.string().max(300).optional().default(''),
  promoCode: z.string().max(40).optional(),
  items: linesSchema,
}).merge(customerSchema);

r.post('/', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const data = validate(posSchema, req.body);
  const order = await createOrder({
    type: data.type, tableId: data.tableId, items: data.items, note: data.note, promoCode: data.promoCode,
    customer: { customerName: data.customerName, customerPhone: data.customerPhone, address: data.address, deliveryAreaId: data.deliveryAreaId },
    source: 'STAFF', userId: req.user.id,
  });
  audit(req, 'ORDER_CREATE', 'order', order.id, { type: order.type, total: order.total });
  res.status(201).json(order);
}));

r.get('/requests/open', auth(), ah(async (_req, res) => {
  res.json(await db.query.serviceRequests.findMany({
    where: eq(serviceRequests.resolved, false),
    with: { table: { columns: { number: true } } },
    orderBy: asc(serviceRequests.createdAt),
  }));
}));

r.patch('/requests/:id/resolve', auth(), ah(async (req, res) => {
  const [request] = await db.update(serviceRequests).set({ resolved: true }).where(eq(serviceRequests.id, toId(req.params.id))).returning();
  if (!request) throw new HttpError(404, 'Request not found');
  realtime.io?.to('staff').emit('request:resolved', request);
  res.json(request);
}));

r.get('/:id', auth(), ah(async (req, res) => {
  const order = await getOrder(toId(req.params.id));
  if (!order) throw new HttpError(404, 'Order not found');
  res.json(order);
}));

// Move an order through its flow (or cancel it)
r.patch('/:id/status', auth(), ah(async (req, res) => {
  const { status } = validate(z.object({ status: z.enum(['PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'SERVED', 'CANCELLED']) }), req.body);
  const id = toId(req.params.id);
  if (status === 'CANCELLED') {
    const before = await getOrder(id);
    const order = await cancelOrder(id, { userId: req.user.id });
    if (before?.status !== 'CANCELLED') audit(req, 'ORDER_CANCEL', 'order', id, { total: before?.total, status: before?.status });
    return res.json(order);
  }

  const current = await getOrder(id);
  if (!current) throw new HttpError(404, 'Order not found');
  if (current.status === 'CANCELLED') throw new HttpError(400, 'This order is cancelled');
  if (current.status === 'AWAITING_PAYMENT') throw new HttpError(400, 'This order is waiting for online payment');
  if (!FLOW[current.type].includes(status)) throw new HttpError(400, `${status} is not a step for ${current.type.toLowerCase()} orders`);
  await db.update(orders).set({ status, updatedAt: new Date() }).where(eq(orders.id, id));
  const order = await getOrder(id);
  emitOrder('order:updated', order);
  res.json(order);
}));

// Edit items (before the food is ready)
r.put('/:id/items', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const { items } = validate(z.object({ items: linesSchema }), req.body);
  const id = toId(req.params.id);
  const before = await getOrder(id);
  const order = await editOrder(id, items, { by: 'STAFF', userId: req.user.id });
  audit(req, 'ORDER_EDIT', 'order', id, { totalBefore: before?.total, totalAfter: order.total });
  res.json(order);
}));

// Owner gives a discount: { amount } in rupees or { percent }. 0 removes it.
r.patch('/:id/discount', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(z.object({
    amount: z.number().int().min(0).optional(),
    percent: z.number().min(0).max(100).optional(),
  }).refine((d) => d.amount != null || d.percent != null, 'Give an amount or a percent'), req.body);
  const order = await setManualDiscount(toId(req.params.id), data);
  audit(req, 'DISCOUNT', 'order', order.id, { ...data, discount: order.discount, total: order.total });
  res.json(order);
}));

// Mark the bill paid by hand (cash, card machine, or a wallet transfer to the restaurant's account)
r.patch('/:id/pay', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const { method } = validate(z.object({ method: z.enum(['CASH', 'CARD', 'JAZZCASH', 'EASYPAISA']) }), req.body);
  const id = toId(req.params.id);
  const current = await getOrder(id);
  if (!current) throw new HttpError(404, 'Order not found');
  if (current.status === 'CANCELLED') throw new HttpError(400, 'Order is cancelled');
  if (current.paymentStatus === 'PAID') throw new HttpError(400, 'Already paid');
  await db.transaction(async (tx) => {
    const [fresh] = await tx.select().from(orders).where(eq(orders.id, id));
    if (fresh.paymentStatus === 'PAID') throw new HttpError(400, 'Already paid');
    await settleOrders(tx, [fresh], method);
  });
  audit(req, 'PAYMENT', 'order', id, { method, amount: current.total });
  if (current.tableId) {
    await db.update(serviceRequests).set({ resolved: true })
      .where(and(eq(serviceRequests.tableId, current.tableId), eq(serviceRequests.type, 'BILL'), eq(serviceRequests.resolved, false)));
  }
  const order = await getOrder(id);
  emitOrder(current.status === 'AWAITING_PAYMENT' ? 'order:new' : 'order:updated', order);
  realtime.io?.to('staff').emit('request:refresh');
  res.json(order);
}));

// Attach a customer (phone) to an order, e.g. a dine-in guest who wants points
r.patch('/:id/customer', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const { phone, name } = validate(z.object({ phone: z.string().max(20), name: z.string().max(80).optional().default('') }), req.body);
  if (!normalizePhone(phone)) throw new HttpError(400, 'Please enter a valid mobile number (03xx xxxxxxx)');
  const id = toId(req.params.id);
  const current = await getOrder(id);
  if (!current) throw new HttpError(404, 'Order not found');
  if (current.paymentStatus === 'PAID') throw new HttpError(400, 'Add the customer before payment so they earn points');
  if (current.pointsUsed > 0) throw new HttpError(400, 'Points are already used on this order');
  const customerId = await db.transaction((tx) => upsertCustomer(tx, phone, name));
  await db.update(orders).set({ customerId, customerPhone: phone, customerName: current.customerName || name, updatedAt: new Date() }).where(eq(orders.id, id));
  const order = await getOrder(id);
  emitOrder('order:updated', order);
  res.json(order);
}));

// Use the customer's points on this order (staff confirms the customer at the counter)
r.patch('/:id/redeem', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const { points } = validate(z.object({ points: z.number().int().min(0) }), req.body);
  const id = toId(req.params.id);
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, id));
    if (!current) throw new HttpError(404, 'Order not found');
    if (!current.customerId) throw new HttpError(400, 'Add the customer phone number first');
    if (current.paymentStatus === 'PAID' || current.status === 'CANCELLED') throw new HttpError(400, 'Points can only be used on an unpaid order');
    const s = await getSettings(tx);
    if (!s.loyaltyEnabled) throw new HttpError(400, 'Loyalty points are turned off');
    if (points > 0 && points < s.minRedeem) throw new HttpError(400, `Minimum ${s.minRedeem} points can be used at a time`);
    const maxUsable = current.subtotal - current.discount;
    if (points > maxUsable) throw new HttpError(400, `At most ${maxUsable} points can be used on this order`);
    // Give back what was used before, then take the new amount
    await givePointsBack(tx, current.customerId, current.pointsUsed);
    await spendPoints(tx, current.customerId, points);
    const totals = computeTotals({ subtotal: current.subtotal, discount: current.discount, pointsUsed: points, taxPercent: s.taxPercent, deliveryFee: current.deliveryFee });
    await tx.update(orders).set({ ...totals, updatedAt: new Date() }).where(eq(orders.id, id));
  });
  const order = await getOrder(id);
  audit(req, 'POINTS_REDEEM', 'order', id, { points });
  emitOrder('order:updated', order);
  res.json(order);
}));

// Refund (owner only). Full or partial. Full refund also takes back the points earned.
r.post('/:id/refund', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(z.object({
    amount: z.number().int().min(1),
    method: z.enum(['CASH', 'CARD', 'JAZZCASH', 'EASYPAISA']),
    reason: z.string().trim().min(3, 'Please write a reason').max(200),
  }), req.body);
  const id = toId(req.params.id);
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, id));
    if (!current) throw new HttpError(404, 'Order not found');
    if (current.paymentStatus !== 'PAID') throw new HttpError(400, 'Only paid orders can be refunded');
    const left = current.total - current.refunded;
    if (data.amount > left) throw new HttpError(400, `At most Rs ${left.toLocaleString()} can be refunded`);
    await tx.insert(refunds).values({ orderId: id, amount: data.amount, method: data.method, reason: data.reason, userId: req.user.id });
    await tx.update(orders).set({ refunded: current.refunded + data.amount, updatedAt: new Date() }).where(eq(orders.id, id));
    if (current.customerId) {
      const takeBack = data.amount === left ? current.pointsEarned : 0;
      await tx.update(customers).set({
        totalSpent: sql`GREATEST(${customers.totalSpent} - ${data.amount}, 0)`,
        points: sql`GREATEST(${customers.points} - ${takeBack}, 0)`,
      }).where(eq(customers.id, current.customerId));
    }
  });
  audit(req, 'REFUND', 'order', id, data);
  const order = await getOrder(id);
  emitOrder('order:updated', order);
  res.json(order);
}));

export default r;
