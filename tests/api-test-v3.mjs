// Checks for sizes/add-ons, opening hours, delivery areas, loyalty, refunds, day closing, audit, feedback.
// Run against a freshly seeded API started with DISABLE_RATE_LIMIT=1.
const B = 'http://localhost:4000/api';
let failures = 0;
const ok = (cond, msg, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}${!cond && extra ? `  -> ${extra}` : ''}`); if (!cond) failures++; };
async function call(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(B + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const login = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'demo1234' } })).data.token;
const owner = await login('owner@demo.com');
const waiter = await login('waiter@demo.com');
const kitchen = await login('kitchen@demo.com');

let menu = (await call('/public/menu')).data;
const dish = (name) => menu.flatMap((c) => c.items).find((i) => i.name === name);
const opt = (d, group, name) => d.optionGroups.find((g) => g.name === group).options.find((o) => o.name === name).id;
const ing = async (name) => (await call('/inventory/ingredients', { token: owner })).data.find((i) => i.name === name);
const T = 'demo-table-1';
const karahi = dish('Chicken Karahi');
const HALF = opt(karahi, 'Size', 'Half');
const FULL = opt(karahi, 'Size', 'Full');
const SPICY = opt(karahi, 'Spice level', 'Spicy');
const zinger = dish('Zinger Burger');
const CHEESE = opt(zinger, 'Add-ons', 'Extra cheese');
const naan = dish('Garlic Naan');
const order = (items, extra = {}) => call('/public/orders', { method: 'POST', body: { tableToken: T, items, ...extra } });

// ---------- Sizes & add-ons ----------
ok(karahi.optionGroups.length === 2 && karahi.nameUr === 'چکن کڑاہی', 'menu returns size/spice groups and Urdu name');
let r = await order([{ menuItemId: karahi.id, qty: 1 }]);
ok(r.status === 400 && /choose size/i.test(r.data.error), 'required size enforced', JSON.stringify(r.data));
r = await order([{ menuItemId: karahi.id, qty: 1, optionIds: [HALF, FULL] }]);
ok(r.status === 400 && /only one/i.test(r.data.error), 'only one size allowed');
r = await order([{ menuItemId: karahi.id, qty: 1, optionIds: [HALF, CHEESE] }]);
ok(r.status === 400, 'option from another dish refused');
const chicken0 = (await ing('Chicken')).stock;
r = await order([{ menuItemId: karahi.id, qty: 1, optionIds: [FULL, SPICY] }]);
const full = r.data;
ok(r.status === 201 && full.items[0].price === 3150 && full.items[0].options.map((o) => o.name).join(',') === 'Full,Spicy', 'Full karahi priced 1650 + 1500', JSON.stringify(r.data.error || full.items));
ok((await ing('Chicken')).stock === chicken0 - 1000, 'Full size uses double recipe (1000 g chicken)');
const cheese0 = (await ing('Cheese slices')).stock;
r = await order([{ menuItemId: zinger.id, qty: 2, optionIds: [CHEESE] }, { menuItemId: zinger.id, qty: 1 }, { menuItemId: zinger.id, qty: 1, optionIds: [CHEESE] }]);
ok(r.status === 201 && r.data.items.length === 2 && r.data.items.find((i) => i.options.length).qty === 3 && r.data.items.find((i) => i.options.length).price === 850, 'same choices merge, different choices stay separate', JSON.stringify(r.data.items?.map((i) => [i.qty, i.price])));
ok((await ing('Cheese slices')).stock === cheese0 - 3, 'extra cheese add-on deducts cheese slices');
// Price changes after ordering: an edit keeps the old price for the same line
const chickenBeforeEdit = (await ing('Chicken')).stock;
await call(`/menu/items/${karahi.id}`, { method: 'PUT', token: owner, body: { price: 1800 } });
r = await call(`/public/track/${full.trackToken}`, { method: 'PUT', body: { items: [{ menuItemId: karahi.id, qty: 2, optionIds: [FULL, SPICY] }, { menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 200 && r.data.items.find((i) => i.menuItemId === karahi.id).price === 3150, 'edit keeps original price of existing line', JSON.stringify(r.data.error || r.data.items));
ok((await ing('Chicken')).stock === chickenBeforeEdit - 1000, 'edit took one more Full portion of chicken (difference only)');
await call(`/menu/items/${karahi.id}`, { method: 'PUT', token: owner, body: { price: 1650 } });
r = await call(`/menu/items/${naan.id}/options`, { method: 'PUT', token: owner, body: { groups: [{ name: 'Butter', required: false, multi: false, options: [] }] } });
ok(r.status === 400, 'option group without choices refused');

// ---------- Opening hours / pause ----------
const takeaway = { type: 'TAKEAWAY', customerName: 'Ali', customerPhone: '03001112233', items: [{ menuItemId: naan.id, qty: 1 }] };
await call('/menu/settings', { method: 'PUT', token: owner, body: { onlinePaused: true } });
r = await call('/public/orders', { method: 'POST', body: takeaway });
ok(r.status === 400 && /not taking online orders/.test(r.data.error), 'paused: online order refused');
r = await order([{ menuItemId: naan.id, qty: 1 }]);
ok(r.status === 201, 'paused: dine-in QR still works');
ok((await call('/public/config')).data.openState.reason === 'paused', 'config reports paused');
const allClosed = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '09:00', close: '10:00', closed: true }]));
await call('/menu/settings', { method: 'PUT', token: owner, body: { onlinePaused: false, openingHours: allClosed } });
r = await call('/public/orders', { method: 'POST', body: takeaway });
ok(r.status === 400 && /closed/.test(r.data.error), 'closed hours: online order refused');
r = await call('/orders', { method: 'POST', token: waiter, body: { ...takeaway } });
ok(r.status === 201, 'closed hours: staff can still take a phone order');
await call('/menu/settings', { method: 'PUT', token: owner, body: { openingHours: null } });

// ---------- Delivery areas ----------
const areas = (await call('/public/config')).data.deliveryAreas;
const dha = areas.find((a) => a.name === 'DHA');
const del = { type: 'DELIVERY', customerName: 'Sara', customerPhone: '03214445566', address: 'House 1, Street 2, Phase 5', items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }] };
r = await call('/public/orders', { method: 'POST', body: del });
ok(r.status === 400 && /area/.test(r.data.error), 'delivery needs an area');
r = await call('/public/orders', { method: 'POST', body: { ...del, deliveryAreaId: dha.id, items: [{ menuItemId: naan.id, qty: 2 }] } });
ok(r.status === 400 && /DHA/.test(r.data.error), 'area minimum order enforced');
r = await call('/public/orders', { method: 'POST', body: { ...del, deliveryAreaId: dha.id } });
ok(r.status === 201 && r.data.deliveryFee === 200 && r.data.deliveryArea === 'DHA', 'area delivery fee applied');
const delOrder = r.data;

// ---------- Customers & loyalty ----------
ok(delOrder.customer && delOrder.customer.phone === '03214445566', 'customer profile created from phone');
r = await call(`/orders/${delOrder.id}/pay`, { method: 'PATCH', token: waiter, body: { method: 'CASH' } });
const expectedPts = Math.floor(((delOrder.total - 200) / 100) * 5);
r = await call(`/orders/${delOrder.id}`, { token: owner });
ok(r.data.pointsEarned === expectedPts && r.data.customer.points === expectedPts && r.data.customer.totalOrders === 1, `points earned on payment (${expectedPts})`, JSON.stringify({ e: r.data.pointsEarned, c: r.data.customer }));
// give the customer more points to redeem
await call(`/admin/customers/${delOrder.customer.id}/points`, { method: 'POST', token: owner, body: { change: 300, reason: 'Welcome gift' } });
r = await call('/public/orders', { method: 'POST', body: { ...del, type: 'TAKEAWAY', items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }] } });
const o2 = r.data;
r = await call(`/orders/${o2.id}/redeem`, { method: 'PATCH', token: waiter, body: { points: 50 } });
ok(r.status === 400 && /Minimum/.test(r.data.error), 'below minimum redeem refused');
r = await call(`/orders/${o2.id}/redeem`, { method: 'PATCH', token: waiter, body: { points: 99999 } });
ok(r.status === 400, 'cannot redeem more than order value / balance');
const ptsBefore = (await call(`/admin/customers/${delOrder.customer.id}`, { token: owner })).data.points;
r = await call(`/orders/${o2.id}/redeem`, { method: 'PATCH', token: waiter, body: { points: 200 } });
ok(r.status === 200 && r.data.pointsUsed === 200 && r.data.total === 1650 - 200 + Math.round(1450 * 0.05), 'redeem 200 points: total reduced, tax on reduced amount', JSON.stringify({ t: r.data.total, e: r.data.error }));
ok((await call(`/admin/customers/${delOrder.customer.id}`, { token: owner })).data.points === ptsBefore - 200, 'points taken from customer');
await call(`/orders/${o2.id}/status`, { method: 'PATCH', token: waiter, body: { status: 'CANCELLED' } });
ok((await call(`/admin/customers/${delOrder.customer.id}`, { token: owner })).data.points === ptsBefore, 'cancel gives the points back');
r = await order([{ menuItemId: naan.id, qty: 2 }]);
r = await call(`/orders/${r.data.id}/customer`, { method: 'PATCH', token: waiter, body: { phone: '+92 333 7778899', name: 'Walk-in Hira' } });
ok(r.status === 200 && r.data.customer.phone === '03337778899', 'waiter attaches a phone to a dine-in order (normalised)');
r = await call('/admin/customers/by-phone/03337778899', { token: waiter });
ok(r.status === 200 && r.data.name === 'Walk-in Hira', 'lookup customer by phone');
r = await call('/admin/customers?segment=regular', { token: owner });
ok(r.data.customers.every((c) => c.totalOrders >= 3), 'regular segment filter');

// ---------- Refunds ----------
r = await call(`/orders/${o2.id}/refund`, { method: 'POST', token: owner, body: { amount: 100, method: 'CASH', reason: 'test' } });
ok(r.status === 400, 'cannot refund an unpaid order');
r = await call(`/orders/${delOrder.id}/refund`, { method: 'POST', token: waiter, body: { amount: 100, method: 'CASH', reason: 'cold food' } });
ok(r.status === 403, 'waiter cannot refund');
r = await call(`/orders/${delOrder.id}/refund`, { method: 'POST', token: owner, body: { amount: 300, method: 'CASH', reason: 'Naan was cold' } });
ok(r.status === 200 && r.data.refunded === 300, 'partial refund recorded');
r = await call(`/orders/${delOrder.id}/refund`, { method: 'POST', token: owner, body: { amount: delOrder.total, method: 'CASH', reason: 'too much' } });
ok(r.status === 400 && /At most/.test(r.data.error), 'cannot refund more than paid');

// ---------- Day closing ----------
let cur = (await call('/closing/current', { token: owner })).data;
ok(cur.cashSales >= delOrder.total && cur.refundsByMethod.CASH === 300, 'shift shows cash sales and cash refunds', JSON.stringify({ c: cur.cashSales, r: cur.refundsByMethod }));
await call('/closing/movements', { method: 'POST', token: owner, body: { type: 'PAY_OUT', amount: 500, reason: 'Ice for drinks' } });
cur = (await call('/closing/current', { token: owner })).data;
ok(cur.payOuts === 500 && cur.expectedCash === cur.openingCash + cur.cashSales - 300 - 500, 'expected cash = opening + cash sales - refunds - pay-outs');
r = await call('/closing/close', { method: 'POST', token: owner, body: { countedCash: cur.expectedCash - 200, cashLeft: 3000, note: 'short 200' } });
ok(r.status === 201 && r.data.difference === -200, 'closing records the cash difference');
cur = (await call('/closing/current', { token: owner })).data;
ok(cur.openingCash === 3000 && cur.cashSales === 0, 'new shift starts with the cash left in the drawer');
r = await call('/closing/close', { method: 'POST', token: waiter, body: { countedCash: 0 } });
ok(r.status === 403, 'waiter cannot close the day');

// ---------- Feedback ----------
r = await order([{ menuItemId: naan.id, qty: 1 }]);
const fb = r.data;
r = await call(`/public/track/${fb.trackToken}/feedback`, { method: 'POST', body: { rating: 2, comment: 'cold' } });
ok(r.status === 400, 'cannot rate before the order is served');
for (const s of ['PREPARING', 'READY', 'SERVED']) await call(`/orders/${fb.id}/status`, { method: 'PATCH', token: kitchen, body: { status: s } });
r = await call(`/public/track/${fb.trackToken}/feedback`, { method: 'POST', body: { rating: 2, comment: 'Naan was cold' } });
ok(r.status === 200 && r.data.rating === 2, 'guest rates the order');
r = await call(`/public/track/${fb.trackToken}/feedback`, { method: 'POST', body: { rating: 5 } });
ok(r.status === 400, 'cannot rate twice');
r = await call('/admin/feedback', { token: owner });
ok(r.data.list[0].id === fb.id && r.data.avg > 0, 'owner sees feedback list and average');

// ---------- Audit log ----------
const logs = (await call('/admin/audit', { token: owner })).data.map((l) => l.action);
for (const a of ['LOGIN', 'PRICE_CHANGE', 'ORDER_CANCEL', 'POINTS_REDEEM', 'POINTS_ADJUST', 'REFUND', 'PAY_OUT', 'DAY_CLOSE', 'LOW_RATING', 'PAYMENT', 'SETTINGS_CHANGE']) ok(logs.includes(a), `audit log has ${a}`);
r = await call('/admin/audit', { token: waiter });
ok(r.status === 403, 'waiter cannot read the audit log');

// ---------- Reports & CSV ----------
r = await call('/analytics/range', { token: owner });
ok(r.data.summary.refunds >= 300 && r.data.summary.pointsRedeemed >= 0 && r.data.byDay.length === 7, 'range report with refunds and 7 days', JSON.stringify(r.data.summary));
await call('/public/orders', { method: 'POST', body: { type: 'TAKEAWAY', customerName: '=HYPERLINK("http://x")', customerPhone: '03001234567', items: [{ menuItemId: naan.id, qty: 1 }] } });
const today = new Date().toLocaleDateString('en-CA');
r = await call(`/analytics/range.csv?from=${today}&to=${today}`, { token: owner });
ok(typeof r.data === 'string' && r.data.includes(`"'=HYPERLINK`), 'CSV neutralises spreadsheet formulas');
r = await call('/analytics/range?from=2026-12-10&to=2026-12-01', { token: owner });
ok(r.status === 400, 'invalid date range refused');
r = await call('/analytics/insights', { token: owner });
ok(Array.isArray(r.data) && r.data.some((i) => /Rush hour/.test(i.title)), 'insights returned');

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
