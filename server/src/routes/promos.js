// Promo codes (owner)
import { Router } from 'express';
import { z } from 'zod';
import { eq, desc } from 'drizzle-orm';
import { db, schema, ah, auth, validate, HttpError, toId, audit } from '../lib.js';

const { promoCodes } = schema;
const r = Router();

const promoSchema = z.object({
  code: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, - or _ only'),
  type: z.enum(['PERCENT', 'FIXED']),
  value: z.number().int().min(1),
  minOrder: z.number().int().min(0).optional().default(0),
  maxDiscount: z.number().int().min(1).nullable().optional(),
  usageLimit: z.number().int().min(1).nullable().optional(),
  active: z.boolean().optional().default(true),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
}).refine((p) => p.type !== 'PERCENT' || p.value <= 100, { message: 'Percent must be 100 or less', path: ['value'] });

const toRow = (d) => ({ ...d, code: d.code?.toUpperCase(), expiresAt: d.expiresAt ? new Date(d.expiresAt) : d.expiresAt === null ? null : undefined });

r.get('/', auth('ADMIN'), ah(async (_req, res) => {
  res.json(await db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt)));
}));

r.post('/', auth('ADMIN'), ah(async (req, res) => {
  const data = toRow(validate(promoSchema, req.body));
  const [exists] = await db.select({ id: promoCodes.id }).from(promoCodes).where(eq(promoCodes.code, data.code));
  if (exists) throw new HttpError(400, 'This code already exists');
  const [row] = await db.insert(promoCodes).values(data).returning();
  audit(req, 'PROMO_CREATE', 'promo', row.id, { code: row.code, type: row.type, value: row.value });
  res.status(201).json(row);
}));

r.put('/:id', auth('ADMIN'), ah(async (req, res) => {
  const data = toRow(validate(promoSchema, req.body));
  const [row] = await db.update(promoCodes).set(data).where(eq(promoCodes.id, toId(req.params.id))).returning();
  if (!row) throw new HttpError(404, 'Promo code not found');
  res.json(row);
}));

r.patch('/:id/active', auth('ADMIN'), ah(async (req, res) => {
  const { active } = validate(z.object({ active: z.boolean() }), req.body);
  const [row] = await db.update(promoCodes).set({ active }).where(eq(promoCodes.id, toId(req.params.id))).returning();
  if (!row) throw new HttpError(404, 'Promo code not found');
  res.json(row);
}));

r.delete('/:id', auth('ADMIN'), ah(async (req, res) => {
  await db.delete(promoCodes).where(eq(promoCodes.id, toId(req.params.id)));
  audit(req, 'PROMO_DELETE', 'promo', toId(req.params.id));
  res.json({ ok: true });
}));

export default r;
