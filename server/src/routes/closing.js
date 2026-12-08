// Day / shift closing (Z report): cash expected vs cash counted, pay-ins and pay-outs
import { Router } from 'express';
import { z } from 'zod';
import { and, gte, lte, eq, desc, inArray } from 'drizzle-orm';
import { db, schema, ah, auth, validate, startOfDay, HttpError, toId, audit } from '../lib.js';

const { orders, refunds, cashMovements, dayClosings } = schema;
const r = Router();
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

async function currentShift(now = new Date()) {
  const [last] = await db.select().from(dayClosings).orderBy(desc(dayClosings.closedAt)).limit(1);
  const start = last ? new Date(last.closedAt) : startOfDay(now);
  const openingCash = last ? last.cashLeft : 0;

  const paid = await db.select().from(orders).where(and(eq(orders.paymentStatus, 'PAID'), gte(orders.paidAt, start), lte(orders.paidAt, now)));
  const created = await db.select().from(orders).where(and(gte(orders.createdAt, start), lte(orders.createdAt, now)));
  const refundRows = await db.select().from(refunds).where(and(gte(refunds.createdAt, start), lte(refunds.createdAt, now)));
  const moves = await db.select().from(cashMovements).where(and(gte(cashMovements.createdAt, start), lte(cashMovements.createdAt, now)));
  const open = await db.select({ id: orders.id, total: orders.total }).from(orders)
    .where(and(eq(orders.paymentStatus, 'UNPAID'), inArray(orders.status, ['PENDING', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'SERVED'])));

  const byMethod = {};
  for (const o of paid) byMethod[o.paymentMethod] = (byMethod[o.paymentMethod] || 0) + o.total;
  const refundsByMethod = {};
  for (const x of refundRows) refundsByMethod[x.method] = (refundsByMethod[x.method] || 0) + x.amount;
  const payIns = sum(moves.filter((m) => m.type === 'PAY_IN'), (m) => m.amount);
  const payOuts = sum(moves.filter((m) => m.type === 'PAY_OUT'), (m) => m.amount);
  const cashSales = byMethod.CASH || 0;
  const expectedCash = openingCash + cashSales - (refundsByMethod.CASH || 0) + payIns - payOuts;
  const valid = created.filter((o) => !['CANCELLED', 'AWAITING_PAYMENT'].includes(o.status));

  return {
    openedAt: start, now, openingCash, cashSales, payIns, payOuts, expectedCash,
    collected: sum(paid, (o) => o.total), byMethod, refunds: sum(refundRows, (x) => x.amount), refundsByMethod,
    orders: valid.length, sales: sum(valid, (o) => o.total), discounts: sum(valid, (o) => o.discount + o.pointsUsed),
    cancelled: created.filter((o) => o.status === 'CANCELLED').length,
    openOrders: open.length, openOrdersValue: sum(open, (o) => o.total),
    movements: moves,
  };
}

r.get('/current', auth('ADMIN'), ah(async (_req, res) => res.json(await currentShift())));

r.post('/movements', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(z.object({
    type: z.enum(['PAY_IN', 'PAY_OUT']),
    amount: z.number().int().min(1),
    reason: z.string().trim().min(2, 'Please write a reason').max(120),
  }), req.body);
  const [row] = await db.insert(cashMovements).values({ ...data, userId: req.user.id }).returning();
  audit(req, data.type, 'cash', row.id, data);
  res.status(201).json(row);
}));

r.post('/close', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(z.object({
    countedCash: z.number().int().min(0),
    cashLeft: z.number().int().min(0).optional().default(0),
    note: z.string().max(300).optional().default(''),
  }), req.body);
  if (data.cashLeft > data.countedCash) throw new HttpError(400, 'Cash left in the drawer cannot be more than the cash counted');
  const shift = await currentShift();
  const { movements, ...summary } = shift;
  const [row] = await db.insert(dayClosings).values({
    openedAt: shift.openedAt, closedAt: shift.now, openingCash: shift.openingCash,
    expectedCash: shift.expectedCash, countedCash: data.countedCash, difference: data.countedCash - shift.expectedCash,
    cashLeft: data.cashLeft, summary: { ...summary, movements: movements.length }, note: data.note, userId: req.user.id, userName: req.user.name,
  }).returning();
  audit(req, 'DAY_CLOSE', 'closing', row.id, { expected: row.expectedCash, counted: row.countedCash, difference: row.difference });
  res.status(201).json(row);
}));

r.get('/history', auth('ADMIN'), ah(async (_req, res) => {
  res.json(await db.select().from(dayClosings).orderBy(desc(dayClosings.closedAt)).limit(60));
}));

r.get('/:id', auth('ADMIN'), ah(async (req, res) => {
  const [row] = await db.select().from(dayClosings).where(eq(dayClosings.id, toId(req.params.id)));
  if (!row) throw new HttpError(404, 'Closing not found');
  res.json(row);
}));

export default r;
