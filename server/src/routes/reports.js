// Owner dashboard numbers: today's sale, top items, hourly sales, last 7 days.
import { Router } from 'express';
import { and, gte, notInArray } from 'drizzle-orm';
import { db, schema, ah, auth, startOfDay } from '../lib.js';
import { lowStock } from '../services/inventory.js';

const { orders } = schema;
const r = Router();

// Cancelled orders and online orders that were never paid don't count as sales
const counts = (o) => o.status !== 'CANCELLED' && o.status !== 'AWAITING_PAYMENT';

function summarize(list) {
  const valid = list.filter(counts);
  const paid = valid.filter((o) => o.paymentStatus === 'PAID');
  const sum = (l) => l.reduce((s, o) => s + o.total, 0);
  return {
    orders: valid.length,
    cancelled: list.filter((o) => o.status === 'CANCELLED').length,
    discounts: valid.reduce((s, o) => s + o.discount, 0),
    deliveryFees: valid.reduce((s, o) => s + o.deliveryFee, 0),
    grossSales: sum(valid),
    collected: sum(paid),
    pending: sum(valid) - sum(paid),
    avgOrder: valid.length ? Math.round(sum(valid) / valid.length) : 0,
  };
}

r.get('/today', auth('ADMIN'), ah(async (_req, res) => {
  const today = await db.query.orders.findMany({ where: gte(orders.createdAt, startOfDay()), with: { items: true } });
  const valid = today.filter(counts);

  // Best selling items today
  const itemMap = new Map();
  for (const o of valid) for (const i of o.items) {
    const cur = itemMap.get(i.name) || { name: i.name, qty: 0, revenue: 0 };
    cur.qty += i.qty;
    cur.revenue += i.qty * i.price;
    itemMap.set(i.name, cur);
  }
  const topItems = [...itemMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);

  // Sales by hour
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, sales: 0, orders: 0 }));
  for (const o of valid) {
    const h = new Date(o.createdAt).getHours();
    hourly[h].sales += o.total;
    hourly[h].orders += 1;
  }

  // Collected by payment method
  const byMethod = { CASH: 0, CARD: 0, JAZZCASH: 0, EASYPAISA: 0 };
  for (const o of valid) if (o.paymentStatus === 'PAID' && o.paymentMethod) byMethod[o.paymentMethod] = (byMethod[o.paymentMethod] || 0) + o.total;

  // Dine-in vs takeaway vs delivery
  const byType = { DINE_IN: { orders: 0, sales: 0 }, TAKEAWAY: { orders: 0, sales: 0 }, DELIVERY: { orders: 0, sales: 0 } };
  for (const o of valid) { byType[o.type].orders += 1; byType[o.type].sales += o.total; }

  const statusCount = { AWAITING_PAYMENT: 0, PENDING: 0, PREPARING: 0, READY: 0, OUT_FOR_DELIVERY: 0, SERVED: 0, CANCELLED: 0 };
  for (const o of today) statusCount[o.status] = (statusCount[o.status] || 0) + 1;

  // Last 7 days including today
  const weekOrders = await db.select({ createdAt: orders.createdAt, total: orders.total }).from(orders)
    .where(and(gte(orders.createdAt, startOfDay(new Date(Date.now() - 6 * 864e5))), notInArray(orders.status, ['CANCELLED', 'AWAITING_PAYMENT'])));
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = startOfDay(new Date(Date.now() - i * 864e5));
    days.push({ key: d.getTime(), label: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }), sales: 0, orders: 0 });
  }
  for (const o of weekOrders) {
    const day = days.find((d) => d.key === startOfDay(o.createdAt).getTime());
    if (day) { day.sales += o.total; day.orders += 1; }
  }

  res.json({ summary: summarize(today), topItems, hourly, byMethod, byType, statusCount, last7Days: days, lowStock: await lowStock(db) });
}));

export default r;
