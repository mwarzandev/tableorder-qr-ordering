// Online payments. Each provider runs LIVE when its merchant keys are set in .env,
// otherwise DEMO: a built-in test checkout so the whole flow can be shown without a merchant account.
import crypto from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema, HttpError, getOrder, emitOrder, realtime } from '../lib.js';
import { jazzcashEnabled, jazzcashCheckout } from './gateways/jazzcash.js';
import { easypaisaEnabled, easypaisaCheckout } from './gateways/easypaisa.js';
import { isOrderInPendingPayment, getSettings } from './orders.js';
import { onOrderPaid } from './loyalty.js';

const { payments, orders, serviceRequests } = schema;

export const API_PUBLIC_URL = () => (process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, '');
export const WEB_PUBLIC_URL = () => (process.env.PUBLIC_WEB_URL || (process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0]).trim().replace(/\/$/, '');

export const providerMode = (provider) => {
  if (provider === 'JAZZCASH') return jazzcashEnabled() ? 'LIVE' : 'DEMO';
  if (provider === 'EASYPAISA') return easypaisaEnabled() ? 'LIVE' : 'DEMO';
  return 'DEMO';
};

const newRef = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  // 20 chars max for JazzCash pp_TxnRefNo
  return `T${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${crypto.randomInt(1000, 9999)}`;
};

/**
 * Starts a payment for some orders. Returns what the browser should do next:
 * { ref, action: 'form', url, fields }  -> POST a hidden form to the gateway
 * { ref, action: 'redirect', url }      -> go to the demo checkout
 */
export async function startPayment({ orderIds, provider, method = '', returnPath, phone = '' }) {
  if (!orderIds.length) throw new HttpError(400, 'Nothing to pay');
  const list = await db.select().from(orders).where(inArray(orders.id, orderIds));
  const payable = list.filter((o) => o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED');
  if (!payable.length) throw new HttpError(400, 'These orders are already paid');
  for (const o of payable) {
    if (await isOrderInPendingPayment(db, o.id)) throw new HttpError(409, 'A payment for this bill is already in progress. Please wait a minute and try again.');
  }
  const amount = payable.reduce((s, o) => s + o.total, 0);
  const mode = providerMode(provider);
  const ref = newRef();
  await db.insert(payments).values({ ref, provider, mode, amount, orderIds: payable.map((o) => o.id), returnPath });

  const description = `Order ${payable.map((o) => `#${o.id}`).join(', ')}`;
  if (mode === 'DEMO') return { ref, mode, action: 'redirect', url: `${WEB_PUBLIC_URL()}/pay/demo/${ref}` };
  if (provider === 'JAZZCASH') {
    return { ref, mode, action: 'form', ...jazzcashCheckout({ ref, amount, description, method, returnUrl: `${API_PUBLIC_URL()}/api/payments/jazzcash/return` }) };
  }
  return { ref, mode, action: 'form', ...easypaisaCheckout({ ref, amount, method, phone, postBackUrl: `${API_PUBLIC_URL()}/api/payments/easypaisa/postback` }) };
}

// Marks a payment and its orders paid. Safe to call twice (only the first call does anything).
export async function markPaid(ref, { amount, txnId, raw, message = 'Paid' } = {}) {
  const result = await db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.ref, ref));
    if (!payment) throw new HttpError(404, 'Payment not found');
    if (payment.status === 'PAID') return null;
    if (amount != null && Math.round(amount) !== payment.amount) {
      await tx.update(payments).set({ status: 'FAILED', message: `Amount mismatch: got ${amount}, expected ${payment.amount}`, raw }).where(eq(payments.id, payment.id));
      return null;
    }
    const now = new Date();
    const affected = await tx.select().from(orders).where(inArray(orders.id, payment.orderIds));
    const cancelled = affected.filter((o) => o.status === 'CANCELLED');
    const alreadyPaid = affected.filter((o) => o.paymentStatus === 'PAID');
    const problems = [];
    if (cancelled.length) problems.push(`order ${cancelled.map((o) => `#${o.id}`).join(', ')} was cancelled`);
    if (alreadyPaid.length) problems.push(`order ${alreadyPaid.map((o) => `#${o.id}`).join(', ')} was already paid`);
    await tx.update(payments).set({
      status: 'PAID', paidAt: now, gatewayTxnId: txnId || null, raw: raw || null,
      message: problems.length ? `Paid, but ${problems.join(' and ')}: refund needed` : message,
    }).where(eq(payments.id, payment.id));
    await settleOrders(tx, affected.filter((x) => x.paymentStatus === 'UNPAID' && x.status !== 'CANCELLED'), payment.provider, now);
    const tableIds = [...new Set(affected.map((o) => o.tableId).filter(Boolean))];
    if (tableIds.length) {
      await tx.update(serviceRequests).set({ resolved: true })
        .where(and(inArray(serviceRequests.tableId, tableIds), eq(serviceRequests.type, 'BILL'), eq(serviceRequests.resolved, false)));
    }
    return affected;
  });
  if (!result) return;
  for (const before of result) {
    const order = await getOrder(before.id);
    emitOrder(before.status === 'AWAITING_PAYMENT' && order.status === 'PENDING' ? 'order:new' : 'order:updated', order);
  }
  realtime.io?.to('staff').emit('request:refresh');
  realtime.io?.to(`payment:${ref}`).emit('payment:updated', { ref, status: 'PAID' });
}

// Marks orders paid and gives loyalty points. Used by gateways and by staff taking payment.
export async function settleOrders(tx, list, method, now = new Date()) {
  const s = await getSettings(tx);
  for (const o of list) {
    await tx.update(orders).set({
      paymentStatus: 'PAID', paymentMethod: method, paidAt: now, updatedAt: now,
      status: o.status === 'AWAITING_PAYMENT' ? 'PENDING' : o.status,
    }).where(eq(orders.id, o.id));
    await onOrderPaid(tx, o, s);
  }
}

export async function markFailed(ref, { message = 'Payment failed', raw } = {}) {
  const updated = await db.update(payments).set({ status: 'FAILED', message, raw: raw || null })
    .where(and(eq(payments.ref, ref), eq(payments.status, 'PENDING'))).returning();
  if (updated.length) realtime.io?.to(`payment:${ref}`).emit('payment:updated', { ref, status: 'FAILED' });
}

export async function setPaymentMessage(ref, message) {
  await db.update(payments).set({ message }).where(and(eq(payments.ref, ref), eq(payments.status, 'PENDING')));
}

export async function getPayment(ref) {
  const [p] = await db.select().from(payments).where(eq(payments.ref, String(ref)));
  return p;
}
