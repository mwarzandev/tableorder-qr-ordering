// Customers (CRM), audit log and guest feedback for the owner
import { Router } from 'express';
import { z } from 'zod';
import { and, eq, desc, ilike, or, gte, lt, isNotNull, sql } from 'drizzle-orm';
import { db, schema, ah, auth, validate, HttpError, toId, audit, orderWith } from '../lib.js';

const { customers, orders, auditLogs } = schema;
const r = Router();

const SEGMENTS = {
  new: () => sql`${customers.totalOrders} <= 1`,
  regular: () => sql`${customers.totalOrders} >= 3`,
  vip: () => sql`${customers.totalSpent} >= 15000`,
  inactive: () => lt(customers.lastOrderAt, new Date(Date.now() - 30 * 864e5)),
};

function where(q) {
  const conds = [];
  if (q.search) conds.push(or(ilike(customers.name, `%${q.search}%`), ilike(customers.phone, `%${String(q.search).replace(/[^0-9]/g, '') || q.search}%`)));
  if (SEGMENTS[q.segment]) conds.push(SEGMENTS[q.segment]());
  return conds.length ? and(...conds) : undefined;
}

r.get('/customers', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const list = await db.select().from(customers).where(where(req.query)).orderBy(desc(customers.lastOrderAt)).limit(300);
  const [stats] = await db.select({
    total: sql`COUNT(*)`.mapWith(Number),
    repeat: sql`COUNT(*) FILTER (WHERE ${customers.totalOrders} >= 2)`.mapWith(Number),
    points: sql`COALESCE(SUM(${customers.points}), 0)`.mapWith(Number),
  }).from(customers);
  res.json({ customers: list, stats });
}));

// Look up by phone (waiter at the counter)
r.get('/customers/by-phone/:phone', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const digits = String(req.params.phone).replace(/[^0-9]/g, '');
  const phone = digits.startsWith('92') ? `0${digits.slice(2)}` : digits.startsWith('3') ? `0${digits}` : digits;
  const [c] = await db.select().from(customers).where(eq(customers.phone, phone));
  if (!c) throw new HttpError(404, 'No customer with this number yet');
  res.json(c);
}));

r.get('/customers.csv', auth('ADMIN'), ah(async (req, res) => {
  const list = await db.select().from(customers).where(where(req.query)).orderBy(desc(customers.totalSpent));
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s; };
  const rows = [['Name', 'Phone', 'Orders', 'Total spent', 'Points', 'Last order', 'Customer since'],
    ...list.map((c) => [c.name, c.phone, c.totalOrders, c.totalSpent, c.points, c.lastOrderAt ? new Date(c.lastOrderAt).toISOString().slice(0, 10) : '', new Date(c.createdAt).toISOString().slice(0, 10)])];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="customers.csv"');
  res.send(`﻿${rows.map((row) => row.map(esc).join(',')).join('\r\n')}`);
}));

r.get('/customers/:id', auth('ADMIN', 'WAITER'), ah(async (req, res) => {
  const id = toId(req.params.id);
  const [c] = await db.select().from(customers).where(eq(customers.id, id));
  if (!c) throw new HttpError(404, 'Customer not found');
  const history = await db.query.orders.findMany({ where: eq(orders.customerId, id), with: orderWith, orderBy: desc(orders.createdAt), limit: 50 });
  const favourites = new Map();
  for (const o of history.filter((x) => x.status !== 'CANCELLED')) for (const i of o.items) favourites.set(i.name, (favourites.get(i.name) || 0) + i.qty);
  res.json({ ...c, orders: history, favourites: [...favourites].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, qty]) => ({ name, qty })) });
}));

r.put('/customers/:id', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(z.object({ name: z.string().trim().max(80), notes: z.string().max(500) }), req.body);
  const [c] = await db.update(customers).set(data).where(eq(customers.id, toId(req.params.id))).returning();
  if (!c) throw new HttpError(404, 'Customer not found');
  res.json(c);
}));

// Owner adds / removes points by hand (e.g. goodwill after a complaint). Logged.
r.post('/customers/:id/points', auth('ADMIN'), ah(async (req, res) => {
  const { change, reason } = validate(z.object({ change: z.number().int().min(-100000).max(100000), reason: z.string().trim().min(3).max(120) }), req.body);
  const id = toId(req.params.id);
  const [c] = await db.update(customers).set({ points: sql`GREATEST(${customers.points} + ${change}, 0)` }).where(eq(customers.id, id)).returning();
  if (!c) throw new HttpError(404, 'Customer not found');
  audit(req, 'POINTS_ADJUST', 'customer', id, { change, reason });
  res.json(c);
}));

// ---- Audit log ----
r.get('/audit', auth('ADMIN'), ah(async (req, res) => {
  const conds = [];
  if (req.query.action) conds.push(eq(auditLogs.action, String(req.query.action)));
  if (req.query.userId) conds.push(eq(auditLogs.userId, toId(req.query.userId)));
  if (req.query.days) conds.push(gte(auditLogs.createdAt, new Date(Date.now() - Number(req.query.days) * 864e5)));
  res.json(await db.select().from(auditLogs).where(conds.length ? and(...conds) : undefined).orderBy(desc(auditLogs.createdAt)).limit(300));
}));

// ---- Guest feedback ----
r.get('/feedback', auth('ADMIN'), ah(async (_req, res) => {
  const list = await db.query.orders.findMany({ where: isNotNull(orders.rating), with: orderWith, orderBy: desc(orders.feedbackAt), limit: 200 });
  const avg = list.length ? +(list.reduce((s, o) => s + o.rating, 0) / list.length).toFixed(1) : null;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: list.filter((o) => o.rating === n).length }));
  res.json({ avg, count: list.length, dist, list });
}));

export default r;
