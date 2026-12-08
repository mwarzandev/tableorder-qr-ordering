// Customers & loyalty points. A customer is identified by their mobile number.
// Points are earned when an order is paid (e.g. 5 points per Rs 100) and 1 point = Rs 1 off.
// Points can only be redeemed by staff, who confirm the customer at the counter.
import { and, eq, gte, sql } from 'drizzle-orm';
import { schema, normalizePhone, HttpError } from '../lib.js';

const { customers, orders } = schema;

export async function upsertCustomer(tx, rawPhone, name = '') {
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;
  const [existing] = await tx.select().from(customers).where(eq(customers.phone, phone));
  if (existing) {
    if (name && !existing.name) await tx.update(customers).set({ name }).where(eq(customers.id, existing.id));
    return existing.id;
  }
  const [c] = await tx.insert(customers).values({ phone, name }).onConflictDoNothing().returning({ id: customers.id });
  if (c) return c.id;
  const [again] = await tx.select({ id: customers.id }).from(customers).where(eq(customers.phone, phone));
  return again?.id ?? null;
}

// Called inside the transaction that marks an order paid
export async function onOrderPaid(tx, order, settings) {
  if (!order.customerId) return;
  const earned = settings.loyaltyEnabled ? Math.floor(((order.total - order.deliveryFee) / 100) * settings.pointsPer100) : 0;
  await tx.update(customers).set({
    points: sql`${customers.points} + ${earned}`,
    totalOrders: sql`${customers.totalOrders} + 1`,
    totalSpent: sql`${customers.totalSpent} + ${order.total}`,
    lastOrderAt: new Date(),
  }).where(eq(customers.id, order.customerId));
  if (earned) await tx.update(orders).set({ pointsEarned: earned }).where(eq(orders.id, order.id));
}

// Take points from a customer (atomic: never below zero)
export async function spendPoints(tx, customerId, points) {
  if (points <= 0) return;
  const [row] = await tx.update(customers).set({ points: sql`${customers.points} - ${points}` })
    .where(and(eq(customers.id, customerId), gte(customers.points, points))).returning({ id: customers.id });
  if (!row) throw new HttpError(400, 'Customer does not have enough points');
}

export async function givePointsBack(tx, customerId, points) {
  if (!customerId || points <= 0) return;
  await tx.update(customers).set({ points: sql`${customers.points} + ${points}` }).where(eq(customers.id, customerId));
}
