// Reports for any date range, CSV (Excel) export, and smart insights
import { Router } from 'express';
import { and, gte, lt, eq, inArray, sql } from 'drizzle-orm';
import { db, schema, ah, auth, startOfDay, HttpError } from '../lib.js';

const { orders, refunds, menuItems, categories, users, ingredients, stockMovements, customers } = schema;
const r = Router();
const DAY = 864e5;
const counts = (o) => o.status !== 'CANCELLED' && o.status !== 'AWAITING_PAYMENT';
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

function parseRange(q) {
  const parse = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return null;
    const [y, m, d] = String(v).split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const to = parse(q.to) || startOfDay();
  const from = parse(q.from) || new Date(to.getTime() - 6 * DAY);
  if (from > to) throw new HttpError(400, 'Start date is after end date');
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1);
  if (end - from > 400 * DAY) throw new HttpError(400, 'Please choose at most about one year');
  return { from, end };
}

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const lineName = (i) => (i.options?.length ? `${i.name} (${i.options.map((o) => o.name).join(', ')})` : i.name);

async function buildReport(from, end) {
  const list = await db.query.orders.findMany({ where: and(gte(orders.createdAt, from), lt(orders.createdAt, end)), with: { items: true, table: { columns: { number: true } } } });
  const valid = list.filter(counts);
  const refundRows = await db.select().from(refunds).where(and(gte(refunds.createdAt, from), lt(refunds.createdAt, end)));
  const itemCats = new Map((await db.select({ id: menuItems.id, cat: categories.name }).from(menuItems).innerJoin(categories, eq(menuItems.categoryId, categories.id))).map((x) => [x.id, x.cat]));
  const staff = new Map((await db.select({ id: users.id, name: users.name }).from(users)).map((u) => [u.id, u.name]));
  const rated = valid.filter((o) => o.rating);

  const gross = sum(valid, (o) => o.total);
  const refunded = sum(refundRows, (x) => x.amount);
  const summary = {
    orders: valid.length,
    grossSales: gross,
    refunds: refunded,
    netSales: gross - refunded,
    collected: sum(valid.filter((o) => o.paymentStatus === 'PAID'), (o) => o.total),
    unpaid: sum(valid.filter((o) => o.paymentStatus === 'UNPAID'), (o) => o.total),
    discounts: sum(valid, (o) => o.discount),
    pointsRedeemed: sum(valid, (o) => o.pointsUsed),
    tax: sum(valid, (o) => o.tax),
    deliveryFees: sum(valid, (o) => o.deliveryFee),
    avgOrder: valid.length ? Math.round(gross / valid.length) : 0,
    cancelled: list.filter((o) => o.status === 'CANCELLED').length,
    cancelledValue: sum(list.filter((o) => o.status === 'CANCELLED'), (o) => o.total),
    avgRating: rated.length ? +(sum(rated, (o) => o.rating) / rated.length).toFixed(1) : null,
    ratings: rated.length,
  };

  const byDay = [];
  for (let d = new Date(from); d < end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) byDay.push({ date: ymd(d), orders: 0, sales: 0 });
  const dayIdx = new Map(byDay.map((d, i) => [d.date, i]));
  const items = new Map();
  const cats = new Map();
  const byType = {};
  const byMethod = {};
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0, sales: 0 }));
  const byStaff = new Map();
  for (const o of valid) {
    const dd = byDay[dayIdx.get(ymd(new Date(o.createdAt)))];
    if (dd) { dd.orders += 1; dd.sales += o.total; }
    const h = byHour[new Date(o.createdAt).getHours()];
    h.orders += 1; h.sales += o.total;
    byType[o.type] = byType[o.type] || { orders: 0, sales: 0 };
    byType[o.type].orders += 1; byType[o.type].sales += o.total;
    if (o.paymentStatus === 'PAID') byMethod[o.paymentMethod] = (byMethod[o.paymentMethod] || 0) + o.total;
    const who = o.source === 'STAFF' ? staff.get(o.createdBy) || 'Staff' : 'Self-order (QR / online)';
    const st = byStaff.get(who) || { name: who, orders: 0, sales: 0 };
    st.orders += 1; st.sales += o.total;
    byStaff.set(who, st);
    for (const i of o.items) {
      const key = lineName(i);
      const it = items.get(key) || { name: key, qty: 0, revenue: 0 };
      it.qty += i.qty; it.revenue += i.qty * i.price;
      items.set(key, it);
      const cat = itemCats.get(i.menuItemId) || 'Other';
      const c = cats.get(cat) || { name: cat, qty: 0, revenue: 0 };
      c.qty += i.qty; c.revenue += i.qty * i.price;
      cats.set(cat, c);
    }
  }
  return {
    from: ymd(from), to: ymd(new Date(end.getTime() - DAY)), summary, byDay, byHour, byType, byMethod,
    byItem: [...items.values()].sort((a, b) => b.revenue - a.revenue),
    byCategory: [...cats.values()].sort((a, b) => b.revenue - a.revenue),
    byStaff: [...byStaff.values()].sort((a, b) => b.sales - a.sales),
    orders: list,
    refundRows,
  };
}

r.get('/range', auth('ADMIN'), ah(async (req, res) => {
  const { from, end } = parseRange(req.query);
  const rep = await buildReport(from, end);
  delete rep.orders;
  res.json(rep);
}));

// CSV opens directly in Excel / Google Sheets. type=orders | items
r.get('/range.csv', auth('ADMIN'), ah(async (req, res) => {
  const { from, end } = parseRange(req.query);
  const rep = await buildReport(from, end);
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s;
  };
  let rows;
  if (req.query.type === 'items') {
    rows = [['Item', 'Quantity', 'Revenue'], ...rep.byItem.map((i) => [i.name, i.qty, i.revenue])];
  } else {
    rows = [['Order', 'Date', 'Time', 'Type', 'Table / customer', 'Phone', 'Status', 'Payment', 'Method', 'Subtotal', 'Discount', 'Points', 'Tax', 'Delivery fee', 'Total', 'Refunded', 'Rating', 'Items'],
      ...rep.orders.map((o) => {
        const d = new Date(o.createdAt);
        return [o.id, ymd(d), d.toTimeString().slice(0, 5), o.type, o.table ? `Table ${o.table.number}` : o.customerName, o.customerPhone, o.status, o.paymentStatus, o.paymentMethod || '',
          o.subtotal, o.discount, o.pointsUsed, o.tax, o.deliveryFee, o.total, o.refunded, o.rating || '', o.items.map((i) => `${i.qty}x ${lineName(i)}`).join('; ')];
      })];
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${req.query.type === 'items' ? 'items' : 'orders'}-${rep.from}-to-${rep.to}.csv"`);
  res.send(`﻿${rows.map((row) => row.map(esc).join(',')).join('\r\n')}`);
}));

// Smart insights: plain-language tips from the restaurant's own data
r.get('/insights', auth('ADMIN'), ah(async (_req, res) => {
  const today = startOfDay();
  const weekStart = new Date(today.getTime() - 6 * DAY);
  const prevStart = new Date(weekStart.getTime() - 7 * DAY);
  const tomorrow = new Date(today.getTime() + DAY);
  const list = await db.query.orders.findMany({ where: and(gte(orders.createdAt, prevStart), lt(orders.createdAt, tomorrow)), with: { items: true } });
  const valid = list.filter(counts);
  const thisWeek = valid.filter((o) => new Date(o.createdAt) >= weekStart);
  const lastWeek = valid.filter((o) => new Date(o.createdAt) < weekStart);
  const out = [];
  const money = (n) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;

  // 1. Sales trend
  const a = sum(thisWeek, (o) => o.total);
  const b = sum(lastWeek, (o) => o.total);
  if (b > 0) {
    const pct = Math.round(((a - b) / b) * 100);
    out.push({ level: pct >= 0 ? 'good' : 'warn', title: `Sales ${pct >= 0 ? 'up' : 'down'} ${Math.abs(pct)}% this week`, text: `${money(a)} in the last 7 days vs ${money(b)} the week before.` });
  }

  // 2. Rising dish
  const qty = (lst) => { const m = new Map(); for (const o of lst) for (const i of o.items) m.set(i.name, (m.get(i.name) || 0) + i.qty); return m; };
  const qa = qty(thisWeek);
  const qb = qty(lastWeek);
  const rising = [...qa].map(([name, n]) => ({ name, n, prev: qb.get(name) || 0 })).filter((x) => x.n >= 5 && x.n > x.prev).sort((x, y) => (y.n - y.prev) - (x.n - x.prev))[0];
  if (rising) out.push({ level: 'good', title: `${rising.name} is getting popular`, text: `${rising.n} sold this week vs ${rising.prev} last week. Keep enough stock and consider featuring it.` });

  // 3. Peak hour
  const hours = new Array(24).fill(0);
  for (const o of valid) hours[new Date(o.createdAt).getHours()] += 1;
  const peak = hours.indexOf(Math.max(...hours));
  if (hours[peak] > 0) {
    const f = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
    out.push({ level: 'info', title: `Rush hour: ${f(peak)} to ${f((peak + 1) % 24)}`, text: `${Math.round((hours[peak] / valid.length) * 100)}% of orders come in this hour. Plan kitchen staff and prep before it.` });
  }

  // 4. Stock forecast from the last 7 days of usage
  const usage = await db.select({ id: stockMovements.ingredientId, used: sql`-SUM(${stockMovements.change})`.mapWith(Number) })
    .from(stockMovements)
    .where(and(gte(stockMovements.createdAt, weekStart), inArray(stockMovements.reason, ['ORDER', 'EDIT', 'CANCEL'])))
    .groupBy(stockMovements.ingredientId);
  const ings = await db.select().from(ingredients);
  const forecasts = [];
  for (const u of usage) {
    const ing = ings.find((x) => x.id === u.id);
    const perDay = u.used / 7;
    if (!ing || perDay <= 0) continue;
    const days = ing.stock / perDay;
    if (days < 3) forecasts.push({ ing, days });
  }
  for (const { ing, days } of forecasts.sort((x, y) => x.days - y.days).slice(0, 3)) {
    out.push({ level: 'warn', title: days < 1 ? `${ing.name} will run out today` : `${ing.name} lasts about ${Math.floor(days)} more day${Math.floor(days) === 1 ? '' : 's'}`, text: 'Based on the last 7 days of orders. Order more before it runs out and dishes go sold out.' });
  }

  // 5. Slow dishes
  const sold = new Set([...qa.keys(), ...qb.keys()]);
  const slow = (await db.select({ name: menuItems.name }).from(menuItems).where(eq(menuItems.available, true))).filter((m) => !sold.has(m.name));
  if (slow.length) out.push({ level: 'info', title: `${slow.length} dish${slow.length > 1 ? 'es' : ''} not sold in 2 weeks`, text: `${slow.slice(0, 4).map((x) => x.name).join(', ')}${slow.length > 4 ? '…' : ''}. Consider a promo or removing them to simplify the menu.` });

  // 6. Ratings
  const rated = thisWeek.filter((o) => o.rating);
  if (rated.length) {
    const avg = sum(rated, (o) => o.rating) / rated.length;
    const low = rated.filter((o) => o.rating <= 3).length;
    out.push({ level: avg >= 4 ? 'good' : 'warn', title: `Guests rate you ${avg.toFixed(1)} / 5 this week`, text: low ? `${low} unhappy guest${low > 1 ? 's' : ''}. Check Feedback and reach out before they leave a public review.` : 'No unhappy guests this week.' });
  }

  // 7. Self-ordering & repeat customers
  if (thisWeek.length) {
    const self = thisWeek.filter((o) => o.source === 'GUEST').length;
    out.push({ level: 'info', title: `${Math.round((self / thisWeek.length) * 100)}% of orders placed by guests themselves`, text: 'Orders from the QR menu and online ordering, with no waiter time and no order-taking mistakes.' });
  }
  const [cust] = await db.select({ all: sql`COUNT(*)`.mapWith(Number), repeat: sql`COUNT(*) FILTER (WHERE ${customers.totalOrders} >= 2)`.mapWith(Number) }).from(customers);
  if (cust.all >= 5) out.push({ level: 'info', title: `${Math.round((cust.repeat / cust.all) * 100)}% of customers came back`, text: `${cust.repeat} of ${cust.all} known customers ordered more than once. Send an offer to the rest from Customers.` });

  res.json(out);
}));

export default r;
