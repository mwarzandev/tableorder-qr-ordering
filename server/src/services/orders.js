// Creating, editing and cancelling orders. Used by guest routes and staff routes,
// so stock, sizes/add-ons, promo codes, points and totals always follow the same rules.
import crypto from 'node:crypto';
import { z } from 'zod';
import { and, eq, gte, inArray, lt, asc } from 'drizzle-orm';
import { db, schema, HttpError, getOrder, emitOrder } from '../lib.js';
import { checkPromo, usePromo, releasePromo, computeTotals } from './pricing.js';
import { consumeForLines, restoreForLines, applyEditDiff, notifyStockChange } from './inventory.js';
import { upsertCustomer, givePointsBack } from './loyalty.js';
import { openState } from './hours.js';

const { orders, orderItems, menuItems, settings, payments, optionGroups, options, deliveryAreas } = schema;

export const newTrackToken = () => crypto.randomBytes(12).toString('base64url');

export const lineSchema = z.object({
  menuItemId: z.number().int(),
  qty: z.number().int().min(1).max(50),
  note: z.string().max(200).optional().default(''),
  optionIds: z.array(z.number().int()).max(20).optional().default([]),
});
export const linesSchema = z.array(lineSchema).min(1, 'Cart is empty').max(60);

export const customerSchema = z.object({
  customerName: z.string().trim().max(80).optional().default(''),
  customerPhone: z.string().trim().max(20).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  deliveryAreaId: z.number().int().optional(),
});

export const getSettings = async (tx = db) => (await tx.select().from(settings).where(eq(settings.id, 1)))[0];

const sig = (menuItemId, optionIds) => `${menuItemId}:${[...optionIds].sort((a, b) => a - b).join(',')}`;

/**
 * Turns [{menuItemId, qty, note, optionIds}] into priced lines using database prices.
 * Checks sizes / add-ons: required groups need a choice, single-choice groups allow one.
 * When editing, lines identical to existing ones keep their original price.
 */
async function priceLines(tx, input, existing = []) {
  const ids = [...new Set(input.map((i) => i.menuItemId))];
  const items = await tx.select().from(menuItems).where(inArray(menuItems.id, ids));
  const itemById = new Map(items.map((m) => [m.id, m]));
  const groups = await tx.query.optionGroups.findMany({
    where: inArray(optionGroups.menuItemId, ids), with: { options: true }, orderBy: asc(optionGroups.sort),
  });
  const kept = new Map(existing.map((l) => [sig(l.menuItemId, (l.options || []).map((o) => o.id)), l]));

  const merged = new Map();
  for (const i of input) {
    const key = sig(i.menuItemId, i.optionIds);
    const old = kept.get(key);
    let line;
    if (old) {
      line = { menuItemId: old.menuItemId, name: old.name, price: old.price, options: old.options, qty: i.qty, note: i.note || '' };
    } else {
      const m = itemById.get(i.menuItemId);
      if (!m || !m.available) throw new HttpError(400, 'Some items are no longer available. Please refresh the menu.');
      const myGroups = groups.filter((g) => g.menuItemId === m.id);
      const chosen = [];
      for (const g of myGroups) {
        const picked = g.options.filter((o) => i.optionIds.includes(o.id));
        if (g.required && picked.length === 0) throw new HttpError(400, `Please choose ${g.name.toLowerCase()} for ${m.name}`);
        if (!g.multi && picked.length > 1) throw new HttpError(400, `Choose only one ${g.name.toLowerCase()} for ${m.name}`);
        if (picked.some((o) => !o.available)) throw new HttpError(400, `${picked.find((o) => !o.available).name} is not available right now`);
        chosen.push(...picked.map((o) => ({ id: o.id, group: g.name, name: o.name, nameUr: o.nameUr, priceDelta: o.priceDelta, portionPct: o.portionPct })));
      }
      if (chosen.length !== new Set(i.optionIds).size) throw new HttpError(400, `Invalid choice for ${m.name}`);
      line = { menuItemId: m.id, name: m.name, price: m.price + chosen.reduce((s, o) => s + o.priceDelta, 0), options: chosen, qty: i.qty, note: i.note || '' };
    }
    const mkey = `${key}|${line.note}`;
    if (merged.has(mkey)) merged.get(mkey).qty += line.qty;
    else merged.set(mkey, line);
  }
  return [...merged.values()];
}

async function deliveryTerms(tx, s, areaId) {
  const areas = await tx.select().from(deliveryAreas).where(eq(deliveryAreas.active, true));
  if (!areas.length) return { fee: s.deliveryFee, minOrder: s.minDeliveryOrder, area: '' };
  const area = areas.find((a) => a.id === areaId);
  if (!area) throw new HttpError(400, 'Please choose your delivery area');
  return { fee: area.fee, minOrder: area.minOrder, area: area.name };
}

/**
 * Creates an order.
 * opts: { type, tableId, customer, items, note, promoCode, payOnline, source, userId }
 * Online-paid takeaway/delivery orders wait in AWAITING_PAYMENT and only reach the kitchen once paid.
 */
export async function createOrder(opts) {
  const { type = 'DINE_IN', tableId = null, customer = {}, items, note = '', promoCode, payOnline = false, source = 'GUEST', userId } = opts;
  if (type === 'DINE_IN' && !tableId) throw new HttpError(400, 'Please choose a table');

  const orderId = await db.transaction(async (tx) => {
    const s = await getSettings(tx);
    if (source === 'GUEST' && type !== 'DINE_IN') {
      const st = openState(s);
      if (!st.open) {
        throw new HttpError(400, st.reason === 'paused'
          ? 'We are not taking online orders right now. Please try again a little later.'
          : `We are closed right now${st.opensAt ? `. We open at ${st.opensAt}` : ''}.`);
      }
    }
    const lines = await priceLines(tx, items);
    const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);

    const phoneOk = /^[0-9+\-\s]{10,15}$/.test(customer.customerPhone || '');
    let fee = 0;
    let area = '';
    if (type === 'TAKEAWAY') {
      if (!s.takeawayEnabled) throw new HttpError(400, 'Takeaway is not available right now');
      if (!customer.customerName || !phoneOk) throw new HttpError(400, 'Please enter your name and a valid phone number');
    }
    if (type === 'DELIVERY') {
      if (!s.deliveryEnabled) throw new HttpError(400, 'Delivery is not available right now');
      if (!customer.customerName || !phoneOk) throw new HttpError(400, 'Please enter your name and a valid phone number');
      if ((customer.address || '').length < 8) throw new HttpError(400, 'Please enter your full delivery address');
      const terms = await deliveryTerms(tx, s, customer.deliveryAreaId);
      if (subtotal < terms.minOrder) throw new HttpError(400, `Minimum order for delivery${terms.area ? ` to ${terms.area}` : ''} is Rs ${terms.minOrder.toLocaleString()}`);
      fee = terms.fee;
      area = terms.area;
    }

    const { promo, discount } = await checkPromo(tx, promoCode, subtotal);
    if (promo) await usePromo(tx, promo);
    const totals = computeTotals({ subtotal, discount, taxPercent: s.taxPercent, deliveryFee: fee });
    const customerId = customer.customerPhone ? await upsertCustomer(tx, customer.customerPhone, customer.customerName) : null;

    const status = payOnline && type !== 'DINE_IN' ? 'AWAITING_PAYMENT' : 'PENDING';
    const [o] = await tx.insert(orders).values({
      type, tableId: type === 'DINE_IN' ? tableId : null,
      customerName: customer.customerName || '', customerPhone: customer.customerPhone || '',
      address: type === 'DELIVERY' ? customer.address || '' : '', deliveryArea: area,
      trackToken: newTrackToken(), status, note, source, createdBy: userId || null, customerId,
      promoCode: promo?.code || null, ...totals,
    }).returning({ id: orders.id });
    await tx.insert(orderItems).values(lines.map((l) => ({ ...l, orderId: o.id })));
    await consumeForLines(tx, lines, { reason: 'ORDER', orderId: o.id, userId });
    return o.id;
  });

  const order = await getOrder(orderId);
  if (order.status !== 'AWAITING_PAYMENT') emitOrder('order:new', order);
  notifyStockChange(db).catch(() => {});
  return order;
}

// Recalculates an unpaid order's totals keeping its promo / manual discount / points
async function retotal(tx, current, subtotal) {
  const s = await getSettings(tx);
  let discount = 0;
  let promoCode = current.promoCode;
  if (promoCode === 'MANUAL') {
    discount = current.discount;
  } else if (promoCode) {
    try {
      ({ discount } = await checkPromo(tx, promoCode, subtotal, { countUsage: false }));
    } catch {
      await releasePromo(tx, promoCode);
      promoCode = null;
    }
  }
  const totals = computeTotals({ subtotal, discount, pointsUsed: current.pointsUsed, taxPercent: s.taxPercent, deliveryFee: current.deliveryFee });
  if (totals.pointsUsed < current.pointsUsed) await givePointsBack(tx, current.customerId, current.pointsUsed - totals.pointsUsed);
  return { ...totals, promoCode };
}

/**
 * Replaces the items of an order. Guests can edit until the kitchen starts cooking,
 * staff can also edit while it is being prepared. Stock and totals are recalculated.
 */
export async function editOrder(id, items, { by = 'GUEST', userId } = {}) {
  await db.transaction(async (tx) => {
    const current = await tx.query.orders.findFirst({ where: eq(orders.id, id), with: { items: true } });
    if (!current) throw new HttpError(404, 'Order not found');
    const allowed = by === 'STAFF' ? ['AWAITING_PAYMENT', 'PENDING', 'PREPARING'] : ['AWAITING_PAYMENT', 'PENDING'];
    if (!allowed.includes(current.status)) {
      throw new HttpError(400, by === 'STAFF'
        ? 'This order is already cooked. Add a new order for extra items.'
        : 'The kitchen has started this order, so it can no longer be changed. Please place a new order or call the waiter.');
    }
    if (current.paymentStatus === 'PAID') throw new HttpError(400, 'This order is already paid');
    if (await isOrderInPendingPayment(tx, id)) throw new HttpError(400, 'A payment for this order is in progress. Please finish or cancel it first.');

    const lines = await priceLines(tx, items, current.items);
    const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
    if (current.type === 'DELIVERY') {
      const s = await getSettings(tx);
      const areas = await tx.select().from(deliveryAreas).where(eq(deliveryAreas.name, current.deliveryArea));
      const min = areas[0]?.minOrder ?? s.minDeliveryOrder;
      if (subtotal < min) throw new HttpError(400, `Minimum order for delivery is Rs ${min.toLocaleString()}`);
    }
    const totals = await retotal(tx, current, subtotal);

    await applyEditDiff(tx, current.items, lines, { reason: 'EDIT', orderId: id, userId });
    await tx.delete(orderItems).where(eq(orderItems.orderId, id));
    await tx.insert(orderItems).values(lines.map((l) => ({ ...l, orderId: id })));
    await tx.update(orders).set({ ...totals, editedAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, id));
  });
  const order = await getOrder(id);
  emitOrder('order:updated', order);
  notifyStockChange(db).catch(() => {});
  return order;
}

// A payment started in the last 20 minutes and not finished yet (older ones are treated as abandoned)
export async function isOrderInPendingPayment(tx, orderId) {
  const since = new Date(Date.now() - 20 * 60 * 1000);
  const rows = await tx.select({ orderIds: payments.orderIds }).from(payments)
    .where(and(eq(payments.status, 'PENDING'), gte(payments.createdAt, since)));
  return rows.some((r) => Array.isArray(r.orderIds) && r.orderIds.includes(orderId));
}

// Cancels an order: gives stock, promo use and points back
export async function cancelOrder(id, { userId, reason = 'CANCEL' } = {}) {
  await db.transaction(async (tx) => {
    const current = await tx.query.orders.findFirst({ where: eq(orders.id, id), with: { items: true } });
    if (!current) throw new HttpError(404, 'Order not found');
    if (current.status === 'CANCELLED') return;
    if (current.paymentStatus === 'PAID') throw new HttpError(400, 'A paid order cannot be cancelled. Use a refund instead.');
    await restoreForLines(tx, current.items, { reason, orderId: id, userId });
    await releasePromo(tx, current.promoCode);
    await givePointsBack(tx, current.customerId, current.pointsUsed);
    await tx.update(orders).set({ status: 'CANCELLED', updatedAt: new Date() }).where(eq(orders.id, id));
  });
  const order = await getOrder(id);
  emitOrder('order:updated', order);
  notifyStockChange(db).catch(() => {});
  return order;
}

// Owner gives a discount by hand (amount or percent). Replaces any promo code.
export async function setManualDiscount(id, { amount, percent }) {
  await db.transaction(async (tx) => {
    const current = await tx.query.orders.findFirst({ where: eq(orders.id, id) });
    if (!current) throw new HttpError(404, 'Order not found');
    if (current.paymentStatus === 'PAID' || current.status === 'CANCELLED') throw new HttpError(400, 'Discount can only be given on an unpaid order');
    const s = await getSettings(tx);
    const discount = percent != null ? Math.round((current.subtotal * percent) / 100) : amount;
    if (current.promoCode && current.promoCode !== 'MANUAL') await releasePromo(tx, current.promoCode);
    const totals = computeTotals({ subtotal: current.subtotal, discount, pointsUsed: current.pointsUsed, taxPercent: s.taxPercent, deliveryFee: current.deliveryFee });
    if (totals.pointsUsed < current.pointsUsed) await givePointsBack(tx, current.customerId, current.pointsUsed - totals.pointsUsed);
    await tx.update(orders).set({ ...totals, promoCode: totals.discount > 0 ? 'MANUAL' : null, updatedAt: new Date() }).where(eq(orders.id, id));
  });
  const order = await getOrder(id);
  emitOrder('order:updated', order);
  return order;
}

// Online orders that were never paid: cancel after 30 minutes so their stock is freed
export async function expireUnpaidOnlineOrders() {
  const cutoff = new Date(Date.now() - 30 * 60 * 1000);
  const stale = await db.select({ id: orders.id }).from(orders)
    .where(and(eq(orders.status, 'AWAITING_PAYMENT'), lt(orders.createdAt, cutoff)));
  for (const o of stale) {
    await cancelOrder(o.id, { reason: 'CANCEL' }).catch((e) => console.error('expire order', o.id, e.message));
  }
}

export { options };
