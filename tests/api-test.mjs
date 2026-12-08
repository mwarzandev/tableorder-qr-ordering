// End-to-end API checks for v2 features. Run against a freshly seeded server.
import crypto from 'node:crypto';

const B = 'http://localhost:4000/api';
const SALT = process.env.JAZZCASH_INTEGRITY_SALT;
let failures = 0;
const ok = (cond, msg, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}${!cond && extra ? `  -> ${extra}` : ''}`); if (!cond) failures++; };

async function call(path, { method = 'GET', body, token, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form).toString(); }
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(B + path, { method, headers, body: payload, redirect: 'manual' });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, location: res.headers.get('location') };
}
const login = async (email) => (await call('/auth/login', { method: 'POST', body: { email, password: 'demo1234' } })).data.token;

const owner = await login('owner@demo.com');
const kitchen = await login('kitchen@demo.com');
const waiter = await login('waiter@demo.com');

const menu = (await call('/public/menu')).data;
const dish = (name) => menu.flatMap((c) => c.items).find((i) => i.name === name);
const ing = async (name) => (await call('/inventory/ingredients', { token: owner })).data.find((i) => i.name === name);
const T = 'demo-table-1';

// ---------- Inventory ----------
const gj = dish('Gulab Jamun (2 pcs)');
ok(gj.left === 3 && !gj.soldOut, 'menu shows 3 portions of gulab jamun left', JSON.stringify(gj));
let r = await call('/public/orders', { method: 'POST', body: { tableToken: T, items: [{ menuItemId: gj.id, qty: 4 }] } });
ok(r.status === 409, 'ordering more than stock is refused', JSON.stringify(r.data));
ok((await ing('Gulab jamun')).stock === 6, 'refused order did not change stock');

// Two guests race for the last 2 portions -> exactly one wins
await call(`/inventory/ingredients/${(await ing('Gulab jamun')).id}/stock`, { method: 'POST', token: owner, body: { reason: 'ADJUST', qty: 4 } });
const race = await Promise.all([1, 2].map(() => call('/public/orders', { method: 'POST', body: { tableToken: T, items: [{ menuItemId: gj.id, qty: 2 }] } })));
ok(race.filter((x) => x.status === 201).length === 1 && race.filter((x) => x.status === 409).length === 1, 'race for the last stock: one succeeds, one refused', race.map((x) => x.status).join(','));
ok((await ing('Gulab jamun')).stock === 0, 'stock is exactly 0 after the race');
ok(dish && (await call('/public/menu')).data.flatMap((c) => c.items).find((i) => i.id === gj.id).soldOut === true, 'dish shows sold out on the guest menu');
const winner = race.find((x) => x.status === 201).data;
await call(`/orders/${winner.id}/status`, { method: 'PATCH', token: kitchen, body: { status: 'CANCELLED' } });
ok((await ing('Gulab jamun')).stock === 4, 'cancelling gives the stock back');

// Kitchen permissions on stock
const mint = await ing('Mint');
r = await call(`/inventory/ingredients/${mint.id}/stock`, { method: 'POST', token: kitchen, body: { reason: 'PURCHASE', qty: 100 } });
ok(r.status === 403, 'kitchen cannot record purchases');
r = await call(`/inventory/ingredients/${mint.id}/stock`, { method: 'POST', token: kitchen, body: { reason: 'WASTE', qty: 50, note: 'wilted' } });
ok(r.status === 200 && r.data.stock === mint.stock - 50, 'kitchen can record waste');
r = await call(`/inventory/ingredients/${mint.id}/stock`, { method: 'POST', token: owner, body: { reason: 'WASTE', qty: 999999 } });
ok(r.status === 400, 'cannot waste more than in stock');
const movs = (await call(`/inventory/movements?ingredientId=${mint.id}`, { token: owner })).data;
ok(movs[0].reason === 'WASTE' && movs[0].change === -50, 'stock movement history recorded');

// Karahi uses 500g chicken; stock deducted
const chickenBefore = (await ing('Chicken')).stock;
const karahi = dish('Chicken Karahi');
const HALF = karahi.optionGroups[0].options[0].id;
const AREA = (await call('/public/config')).data.deliveryAreas.find((a) => a.name === 'Gulshan-e-Iqbal').id;
const naan = dish('Garlic Naan');

// ---------- Promo codes ----------
r = await call('/public/promo/check', { method: 'POST', body: { code: 'welcome10', subtotal: 900 } });
ok(r.status === 400 && /minimum/.test(r.data.error), 'promo below minimum order refused', JSON.stringify(r.data));
r = await call('/public/promo/check', { method: 'POST', body: { code: 'WELCOME10', subtotal: 2000 } });
ok(r.data.discount === 200, 'WELCOME10 gives 10% (200 on 2000)', JSON.stringify(r.data));
r = await call('/public/promo/check', { method: 'POST', body: { code: 'WELCOME10', subtotal: 9000 } });
ok(r.data.discount === 500, 'WELCOME10 is capped at Rs 500');
r = await call('/public/promo/check', { method: 'POST', body: { code: 'FRIDAY25', subtotal: 5000 } });
ok(r.status === 400, 'inactive promo refused');
r = await call('/public/promo/check', { method: 'POST', body: { code: 'NOPE', subtotal: 5000 } });
ok(r.status === 400, 'unknown promo refused');

// Dine-in order with promo: 1 karahi (1650) + 2 naan (300) = 1950, WELCOME10 = 195 off, tax 5% of 1755 = 88
r = await call('/public/orders', { method: 'POST', body: { tableToken: T, promoCode: 'welcome10', items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }, { menuItemId: naan.id, qty: 2 }] } });
const o1 = r.data;
ok(r.status === 201 && o1.subtotal === 1950 && o1.discount === 195 && o1.tax === 88 && o1.total === 1843 && o1.promoCode === 'WELCOME10', 'order totals with promo + tax are correct', JSON.stringify({ s: o1.subtotal, d: o1.discount, t: o1.tax, tot: o1.total }));
ok((await ing('Chicken')).stock === chickenBefore - 500, 'order deducted 500g chicken');
ok(typeof o1.trackToken === 'string' && o1.trackToken.length > 10, 'order has a secret tracking link');

// ---------- Guest edit ----------
// Remove naan -> subtotal 1650, still above 1000 min -> promo stays
r = await call(`/public/track/${o1.trackToken}`, { method: 'PUT', body: { items: [{ menuItemId: karahi.id, qty: 2, optionIds: [HALF] }] } });
ok(r.status === 200 && r.data.subtotal === 3300 && r.data.discount === 330 && r.data.editedAt, 'guest edit recalculates totals and keeps promo', JSON.stringify(r.data.error || { s: r.data.subtotal, d: r.data.discount }));
ok((await ing('Chicken')).stock === chickenBefore - 1000, 'edit took 500g more chicken (difference only)');
// Edit to below promo minimum -> promo dropped
r = await call(`/public/track/${o1.trackToken}`, { method: 'PUT', body: { items: [{ menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 200 && r.data.discount === 0 && r.data.promoCode === null, 'promo removed when order goes below its minimum');
ok((await ing('Chicken')).stock === chickenBefore, 'removing karahi gave the chicken back');
r = await call(`/public/track/${o1.trackToken}`, { method: 'PUT', body: { items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }] } });
await call(`/orders/${o1.id}/status`, { method: 'PATCH', token: kitchen, body: { status: 'PREPARING' } });
r = await call(`/public/track/${o1.trackToken}`, { method: 'PUT', body: { items: [{ menuItemId: karahi.id, qty: 3, optionIds: [HALF] }] } });
ok(r.status === 400, 'guest cannot edit once the kitchen started');
r = await call(`/orders/${o1.id}/items`, { method: 'PUT', token: waiter, body: { items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }, { menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 200 && r.data.subtotal === 1800, 'waiter can still edit while preparing', JSON.stringify(r.data));
r = await call(`/orders/${o1.id}/items`, { method: 'PUT', token: kitchen, body: { items: [{ menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 403, 'kitchen cannot edit order items');
await call(`/orders/${o1.id}/status`, { method: 'PATCH', token: kitchen, body: { status: 'READY' } });
r = await call(`/orders/${o1.id}/items`, { method: 'PUT', token: waiter, body: { items: [{ menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 400, 'nobody can edit a ready order');
r = await call(`/orders/${o1.id}/status`, { method: 'PATCH', token: kitchen, body: { status: 'OUT_FOR_DELIVERY' } });
ok(r.status === 400, 'dine-in order cannot go out for delivery');

// Manual discount
r = await call(`/orders/${o1.id}/discount`, { method: 'PATCH', token: owner, body: { percent: 10 } });
ok(r.status === 200 && r.data.discount === 180 && r.data.promoCode === 'MANUAL' && r.data.total === 1800 - 180 + 81, 'owner 10% manual discount', JSON.stringify({ d: r.data.discount, t: r.data.total }));
r = await call(`/orders/${o1.id}/discount`, { method: 'PATCH', token: waiter, body: { percent: 50 } });
ok(r.status === 403, 'waiter cannot give discounts');

// Promo usage limit: FLAT200 used then cancelled releases the use
const promosBefore = (await call('/promos', { token: owner })).data.find((p) => p.code === 'FLAT200').usedCount;
r = await call('/public/orders', { method: 'POST', body: { tableToken: T, promoCode: 'FLAT200', items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }] } });
ok(r.status === 201 && r.data.discount === 200, 'FLAT200 applied');
let promos = (await call('/promos', { token: owner })).data;
ok(promos.find((p) => p.code === 'FLAT200').usedCount === promosBefore + 1, 'promo usage counted');
await call(`/public/track/${r.data.trackToken}/cancel`, { method: 'POST' });
promos = (await call('/promos', { token: owner })).data;
ok(promos.find((p) => p.code === 'FLAT200').usedCount === promosBefore, 'guest cancel released the promo use');
r = await call('/promos', { method: 'POST', token: owner, body: { code: 'ONCE', type: 'FIXED', value: 100, usageLimit: 1 } });
ok(r.status === 201, 'owner creates a promo');
await call('/public/orders', { method: 'POST', body: { tableToken: T, promoCode: 'ONCE', items: [{ menuItemId: naan.id, qty: 1 }] } });
r = await call('/public/orders', { method: 'POST', body: { tableToken: T, promoCode: 'ONCE', items: [{ menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 400 && /fully used/.test(r.data.error), 'single-use promo refused the second time', JSON.stringify(r.data));
r = await call('/promos', { method: 'POST', token: owner, body: { code: 'BAD', type: 'PERCENT', value: 150 } });
ok(r.status === 400, 'percent over 100 refused');

// ---------- Takeaway / delivery ----------
r = await call('/public/orders', { method: 'POST', body: { type: 'TAKEAWAY', items: [{ menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 400, 'takeaway without name/phone refused');
r = await call('/public/orders', { method: 'POST', body: { type: 'DELIVERY', deliveryAreaId: AREA, customerName: 'Ali', customerPhone: '03001234567', address: 'House 5, Block 2, PECHS', items: [{ menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 400 && /Minimum/.test(r.data.error), 'delivery below minimum refused');
r = await call('/public/orders', { method: 'POST', body: { type: 'DELIVERY', deliveryAreaId: AREA, customerName: 'Ali', customerPhone: '03001234567', address: 'House 5, Block 2, PECHS', items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }] } });
const del = r.data;
ok(r.status === 201 && del.type === 'DELIVERY' && del.deliveryFee === 150 && del.total === 1650 + 83 + 150 && del.tableId === null, 'delivery order with fee', JSON.stringify(r.data.error || { fee: del.deliveryFee, total: del.total }));
for (const s of ['PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'SERVED']) r = await call(`/orders/${del.id}/status`, { method: 'PATCH', token: waiter, body: { status: s } });
ok(r.data.status === 'SERVED', 'delivery goes through out-for-delivery to delivered');
r = await call(`/orders`, { method: 'POST', token: waiter, body: { type: 'TAKEAWAY', customerName: 'Walk-in', customerPhone: '03211234567', items: [{ menuItemId: naan.id, qty: 3 }] } });
ok(r.status === 201 && r.data.source === 'STAFF', 'waiter can take a takeaway order (POS)');
r = await call(`/orders`, { method: 'POST', token: kitchen, body: { type: 'TAKEAWAY', customerName: 'X', customerPhone: '03211234567', items: [{ menuItemId: naan.id, qty: 1 }] } });
ok(r.status === 403, 'kitchen cannot take orders');

// ---------- Online payment: Easypaisa (DEMO mode) ----------
const cfg = (await call('/public/config')).data;
ok(cfg.payments.JAZZCASH === 'LIVE' && cfg.payments.EASYPAISA === 'DEMO', 'config reports JazzCash live (test keys) and Easypaisa demo', JSON.stringify(cfg.payments));
r = await call('/public/orders', { method: 'POST', body: { type: 'TAKEAWAY', payOnline: true, customerName: 'Sara', customerPhone: '03331234567', items: [{ menuItemId: karahi.id, qty: 1, optionIds: [HALF] }] } });
const online = r.data;
ok(online.status === 'AWAITING_PAYMENT', 'online-pay takeaway waits for payment (not sent to kitchen)');
r = await call(`/orders/${online.id}/status`, { method: 'PATCH', token: kitchen, body: { status: 'PREPARING' } });
ok(r.status === 400, 'kitchen cannot start an unpaid online order');
r = await call('/public/payments/start', { method: 'POST', body: { provider: 'EASYPAISA', trackToken: online.trackToken } });
ok(r.data.action === 'redirect' && /\/pay\/demo\//.test(r.data.url), 'demo payment starts', JSON.stringify(r.data));
const ref1 = r.data.ref;
r = await call('/public/payments/start', { method: 'POST', body: { provider: 'EASYPAISA', trackToken: online.trackToken } });
ok(r.status === 409, 'second payment for same order blocked while first is pending');
r = await call(`/public/track/${online.trackToken}`, { method: 'PUT', body: { items: [{ menuItemId: karahi.id, qty: 2, optionIds: [HALF] }] } });
ok(r.status === 400, 'cannot edit an order while its payment is in progress');
r = await call(`/public/payments/${ref1}/demo`, { method: 'POST', body: { success: false } });
ok(r.data.status === 'FAILED', 'declined demo payment marked failed');
r = await call(`/public/track/${online.trackToken}`);
ok(r.data.order.status === 'AWAITING_PAYMENT' && r.data.order.paymentStatus === 'UNPAID', 'order still unpaid after failed payment');
r = await call('/public/payments/start', { method: 'POST', body: { provider: 'EASYPAISA', trackToken: online.trackToken } });
const ref2 = r.data.ref;
r = await call(`/public/payments/${ref2}/demo`, { method: 'POST', body: { success: true } });
ok(r.data.status === 'PAID', 'retry succeeds');
r = await call(`/public/track/${online.trackToken}`);
ok(r.data.order.status === 'PENDING' && r.data.order.paymentStatus === 'PAID' && r.data.order.paymentMethod === 'EASYPAISA', 'paid order goes to the kitchen', JSON.stringify(r.data.order.status));
r = await call(`/public/payments/${ref2}/demo`, { method: 'POST', body: { success: true } });
ok(r.status === 400, 'a payment cannot be completed twice');

// Pay-cash fallback
r = await call('/public/orders', { method: 'POST', body: { type: 'TAKEAWAY', payOnline: true, customerName: 'Hamza', customerPhone: '03451234567', items: [{ menuItemId: naan.id, qty: 1 }] } });
r = await call(`/public/track/${r.data.trackToken}/pay-cash`, { method: 'POST' });
ok(r.data.status === 'PENDING' && r.data.paymentStatus === 'UNPAID', 'guest can switch to cash on pickup');

// Table running bill paid together
const t1 = await call('/public/orders', { method: 'POST', body: { tableToken: 'demo-table-1', items: [{ menuItemId: naan.id, qty: 1 }] } });
const bill = (await call('/public/bill/demo-table-1')).data;
const billTotal = bill.reduce((s, o) => s + o.total, 0);
r = await call('/public/payments/start', { method: 'POST', body: { provider: 'EASYPAISA', tableToken: 'demo-table-1' } });
ok(r.data.ref && bill.length >= 2, `table bill payment started for ${bill.length} orders`);
const p3 = (await call(`/public/payments/${r.data.ref}`)).data;
ok(p3.amount === billTotal && p3.orderIds.length === bill.length, 'payment amount = whole table bill', `${p3.amount} vs ${billTotal}`);
await call(`/public/payments/${r.data.ref}/demo`, { method: 'POST', body: { success: true } });
ok((await call('/public/bill/demo-table-1')).data.length === 0, 'all table orders paid');
ok((await call(`/orders/${t1.data.id}`, { token: owner })).data.paymentMethod === 'EASYPAISA', 'orders show Easypaisa as payment method');

// ---------- Online payment: JazzCash (LIVE mode with test keys) ----------
r = await call('/public/orders', { method: 'POST', body: { type: 'TAKEAWAY', payOnline: true, customerName: 'Ayesha', customerPhone: '03121234567', items: [{ menuItemId: naan.id, qty: 2 }] } });
const jzOrder = r.data;
r = await call('/public/payments/start', { method: 'POST', body: { provider: 'JAZZCASH', method: 'CARD', trackToken: jzOrder.trackToken } });
const f = r.data.fields;
ok(r.data.action === 'form' && /sandbox\.jazzcash\.com\.pk/.test(r.data.url) && f.pp_TxnType === 'MPAY' && f.pp_Amount === String(jzOrder.total * 100) && f.pp_TxnRefNo.length <= 20, 'JazzCash form built (card, amount in paisa)', JSON.stringify({ url: r.data.url, t: f?.pp_TxnType, a: f?.pp_Amount }));
// Recompute JazzCash hash independently
const sign = (fields) => {
  const vals = Object.keys(fields).filter((k) => (k.startsWith('pp_') || k.startsWith('ppmpf_')) && k !== 'pp_SecureHash' && fields[k] !== '').sort().map((k) => fields[k]);
  return crypto.createHmac('sha256', SALT).update([SALT, ...vals].join('&')).digest('hex').toUpperCase();
};
ok(f.pp_SecureHash === sign(f), 'request pp_SecureHash is correct');
const response = { pp_Amount: f.pp_Amount, pp_BillReference: f.pp_TxnRefNo, pp_Language: 'EN', pp_MerchantID: f.pp_MerchantID, pp_ResponseCode: '000', pp_ResponseMessage: 'Thank you for Using JazzCash, your transaction was successful.', pp_RetreivalReferenceNo: '220518123456', pp_TxnCurrency: 'PKR', pp_TxnDateTime: f.pp_TxnDateTime, pp_TxnRefNo: f.pp_TxnRefNo, pp_TxnType: 'MPAY', pp_Version: '1.1' };
// Forged success (wrong hash) must not mark paid
r = await call('/payments/jazzcash/return', { method: 'POST', form: { ...response, pp_SecureHash: 'ABC123' } });
ok(r.status === 303 && /\/pay\/result\?ref=/.test(r.location), 'return redirects to result page');
ok((await call(`/public/payments/${f.pp_TxnRefNo}`)).data.status === 'PENDING', 'forged JazzCash response ignored');
// Tampered amount with a valid hash must not mark paid
const cheap = { ...response, pp_Amount: '100' };
await call('/payments/jazzcash/return', { method: 'POST', form: { ...cheap, pp_SecureHash: sign(cheap) } });
ok((await call(`/public/payments/${f.pp_TxnRefNo}`)).data.status === 'FAILED', 'amount mismatch rejected');
// Fresh payment, genuine success
r = await call('/public/payments/start', { method: 'POST', body: { provider: 'JAZZCASH', trackToken: jzOrder.trackToken } });
const g = r.data.fields;
const good = { ...response, pp_Amount: g.pp_Amount, pp_TxnRefNo: g.pp_TxnRefNo, pp_BillReference: g.pp_TxnRefNo, pp_TxnType: 'MWALLET' };
await call('/payments/jazzcash/return', { method: 'POST', form: { ...good, pp_SecureHash: sign(good) } });
const pj = (await call(`/public/payments/${g.pp_TxnRefNo}`)).data;
ok(pj.status === 'PAID', 'genuine signed JazzCash response marks payment paid', JSON.stringify(pj));
r = await call(`/public/track/${jzOrder.trackToken}`);
ok(r.data.order.paymentStatus === 'PAID' && r.data.order.paymentMethod === 'JAZZCASH' && r.data.order.status === 'PENDING', 'JazzCash order paid and sent to kitchen');
// Failed JazzCash response
r = await call('/public/orders', { method: 'POST', body: { type: 'TAKEAWAY', payOnline: true, customerName: 'Bilal', customerPhone: '03121234568', items: [{ menuItemId: naan.id, qty: 1 }] } });
const jf = (await call('/public/payments/start', { method: 'POST', body: { provider: 'JAZZCASH', trackToken: r.data.trackToken } })).data.fields;
const bad = { ...response, pp_Amount: jf.pp_Amount, pp_TxnRefNo: jf.pp_TxnRefNo, pp_BillReference: jf.pp_TxnRefNo, pp_ResponseCode: '157', pp_ResponseMessage: 'Transaction is pending or not completed' };
await call('/payments/jazzcash/return', { method: 'POST', form: { ...bad, pp_SecureHash: sign(bad) } });
ok((await call(`/public/payments/${jf.pp_TxnRefNo}`)).data.status === 'FAILED', 'JazzCash failure code marks payment failed');

// Easypaisa IPN from a non-Easypaisa host is rejected (no SSRF / fake confirms)
r = await call('/payments/easypaisa/ipn?url=https://evil.example.com/x');
ok(r.status === 500 || r.status === 400, 'Easypaisa IPN only trusts easypaisa.com.pk', String(r.status));

// ---------- Recipes & reports ----------
const roghni = dish('Roghni Naan');
const flour = await ing('Flour');
r = await call(`/inventory/recipes/${roghni.id}`, { method: 'PUT', token: owner, body: { items: [{ ingredientId: flour.id, qty: 100 }] } });
ok(r.status === 200 && r.data[0].qty === 100, 'owner edits a recipe');
r = await call(`/inventory/recipes/${roghni.id}`, { method: 'PUT', token: owner, body: { items: [{ ingredientId: 99999, qty: 1 }] } });
ok(r.status === 400, 'recipe with unknown ingredient refused');
const rep = (await call('/reports/today', { token: owner })).data;
ok(rep.lowStock.some((i) => i.name === 'Gulab jamun'), 'dashboard report lists low stock');
ok(rep.byType.DELIVERY.orders >= 1 && rep.byType.TAKEAWAY.orders >= 1, 'report splits dine-in / takeaway / delivery');
ok(rep.byMethod.JAZZCASH > 0 && rep.byMethod.EASYPAISA > 0, 'report shows JazzCash and Easypaisa collections');
ok(rep.summary.discounts > 0, 'report shows total discounts');

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
