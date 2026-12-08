import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { eq, asc, count } from 'drizzle-orm';
import { db, schema, ah, auth, validate, HttpError, toId } from '../lib.js';

const { tables, orders } = schema;
const r = Router();
export const newToken = () => crypto.randomBytes(9).toString('base64url');

// Tables with their open (unpaid) orders, for the floor view
r.get('/', auth(), ah(async (_req, res) => {
  const list = await db.query.tables.findMany({
    orderBy: asc(tables.number),
    with: { orders: { where: eq(orders.paymentStatus, 'UNPAID'), columns: { id: true, total: true, status: true } } },
  });
  res.json(list.map((t) => ({ ...t, orders: t.orders.filter((o) => o.status !== 'CANCELLED') })));
}));

r.post('/', auth('ADMIN'), ah(async (req, res) => {
  const { number } = validate(z.object({ number: z.number().int().min(1) }), req.body);
  const [exists] = await db.select({ id: tables.id }).from(tables).where(eq(tables.number, number));
  if (exists) throw new HttpError(400, `Table ${number} already exists`);
  const [table] = await db.insert(tables).values({ number, token: newToken() }).returning();
  res.status(201).json(table);
}));

// New QR code for a table (the old printed QR stops working)
r.post('/:id/regenerate', auth('ADMIN'), ah(async (req, res) => {
  const [table] = await db.update(tables).set({ token: newToken() }).where(eq(tables.id, toId(req.params.id))).returning();
  if (!table) throw new HttpError(404, 'Table not found');
  res.json(table);
}));

r.delete('/:id', auth('ADMIN'), ah(async (req, res) => {
  const id = toId(req.params.id);
  const [{ n }] = await db.select({ n: count() }).from(orders).where(eq(orders.tableId, id));
  if (n > 0) throw new HttpError(400, 'This table has order history, so it cannot be deleted. Regenerate its QR instead.');
  await db.delete(tables).where(eq(tables.id, id));
  res.json({ ok: true });
}));

export default r;
