// Totals and promo codes. Every amount is calculated on the server.
import { eq, sql, and, or, isNull, lt } from 'drizzle-orm';
import { schema, HttpError } from '../lib.js';

const { promoCodes } = schema;

export function promoDiscount(promo, subtotal) {
  let d = promo.type === 'PERCENT' ? Math.round((subtotal * promo.value) / 100) : promo.value;
  if (promo.type === 'PERCENT' && promo.maxDiscount) d = Math.min(d, promo.maxDiscount);
  return Math.max(0, Math.min(d, subtotal));
}

// Checks a code and returns { promo, discount } or throws a friendly error.
// countUsage=false is used when re-checking a code already applied to an order (edit).
export async function checkPromo(tx, rawCode, subtotal, { countUsage = true } = {}) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { promo: null, discount: 0 };
  const [promo] = await tx.select().from(promoCodes).where(eq(promoCodes.code, code));
  if (!promo || !promo.active) throw new HttpError(400, 'This promo code is not valid');
  if (promo.expiresAt && new Date(promo.expiresAt) < new Date()) throw new HttpError(400, 'This promo code has expired');
  if (countUsage && promo.usageLimit != null && promo.usedCount >= promo.usageLimit) throw new HttpError(400, 'This promo code has been fully used');
  if (subtotal < promo.minOrder) throw new HttpError(400, `This code needs a minimum order of Rs ${promo.minOrder.toLocaleString()}`);
  return { promo, discount: promoDiscount(promo, subtotal) };
}

// Counts one use. The WHERE makes it safe if two people use the last one at the same time.
export async function usePromo(tx, promo) {
  const updated = await tx.update(promoCodes).set({ usedCount: sql`${promoCodes.usedCount} + 1` })
    .where(and(eq(promoCodes.id, promo.id), or(isNull(promoCodes.usageLimit), lt(promoCodes.usedCount, promoCodes.usageLimit))))
    .returning({ id: promoCodes.id });
  if (!updated.length) throw new HttpError(400, 'This promo code has been fully used');
}

export async function releasePromo(tx, code) {
  if (!code || code === 'MANUAL') return;
  await tx.update(promoCodes).set({ usedCount: sql`GREATEST(${promoCodes.usedCount} - 1, 0)` }).where(eq(promoCodes.code, code));
}

// Points are a discount too (1 point = Rs 1). Tax is charged on the amount after discounts.
export function computeTotals({ subtotal, discount = 0, pointsUsed = 0, taxPercent = 0, deliveryFee = 0 }) {
  const d = Math.max(0, Math.min(discount, subtotal));
  const p = Math.max(0, Math.min(pointsUsed, subtotal - d));
  const tax = Math.round(((subtotal - d - p) * (taxPercent || 0)) / 100);
  return { subtotal, discount: d, pointsUsed: p, tax, deliveryFee, total: subtotal - d - p + tax + deliveryFee };
}
