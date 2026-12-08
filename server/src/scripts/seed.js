// Demo data: staff logins, tables, a Pakistani restaurant menu with sizes / add-ons and Urdu names,
// recipes + stock, promo codes, delivery areas, customers, and 2 weeks of past orders
// (with stock usage, ratings and day closings) so every screen has something to show.
import 'dotenv/config';
process.env.TZ = process.env.APP_TZ || 'Asia/Karachi';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { sql, eq } from 'drizzle-orm';
import { db, schema, migrate, closeDb } from '../db/index.js';

const {
  users, settings, tables, categories, menuItems, orders, orderItems, ingredients, recipeItems, stockMovements,
  promoCodes, optionGroups, options, optionRecipeItems, customers, deliveryAreas, dayClosings, auditLogs,
} = schema;
const token = () => crypto.randomBytes(9).toString('base64url');
const img = (id) => `https://images.unsplash.com/${id}?w=600&q=70&auto=format&fit=crop`;

// [name, unit, stock, lowLevel]
const INGREDIENTS = [
  ['Chicken', 'g', 30000, 4000], ['Mutton', 'g', 9000, 2000], ['Beef mince', 'g', 7000, 1500],
  ['Prawns', 'g', 3500, 800], ['Basmati rice', 'g', 20000, 3000], ['Flour', 'g', 15000, 3000],
  ['Tomatoes', 'g', 12000, 2000], ['Potatoes', 'g', 12000, 2000], ['Cooking oil', 'ml', 15000, 3000],
  ['Burger buns', 'pcs', 40, 10], ['Cheese slices', 'pcs', 60, 15], ['Mint', 'g', 800, 150],
  ['Milk', 'ml', 8000, 2000], ['Tea leaves', 'g', 1500, 300], ['Soft drink cans', 'pcs', 48, 12],
  ['Gulab jamun', 'pcs', 6, 10], // already low, so alerts show
];

// [name, nameUr, description, price, photo, recipe [[ingredient, qty]], optionGroups]
const MENU = [
  { name: 'Starters', nameUr: 'اسٹارٹرز', items: [
    ['Chicken Corn Soup', 'چکن کارن سوپ', 'Classic thick soup with shredded chicken', 450, 'photo-1547592166-23ac45744acd', [['Chicken', 60]]],
    ['Dynamite Prawns', 'ڈائنامائٹ پرانز', 'Crispy prawns in spicy creamy sauce', 1450, 'photo-1565557623262-b51c2513a641', [['Prawns', 180], ['Cooking oil', 60]]],
    ['Loaded Fries', 'لوڈڈ فرائز', 'Fries with cheese sauce, jalapenos and chicken', 750, 'photo-1573080496219-bb080dd4f877', [['Potatoes', 300], ['Cheese slices', 2], ['Chicken', 60], ['Cooking oil', 80]]],
  ]},
  { name: 'BBQ & Karahi', nameUr: 'باربی کیو اور کڑاہی', items: [
    ['Chicken Karahi', 'چکن کڑاہی', 'Tomato, green chilli and ginger, cooked in a wok', 1650, 'photo-1603894584373-5ac82b2ae398', [['Chicken', 500], ['Tomatoes', 300], ['Cooking oil', 80]],
      [{ name: 'Size', nameUr: 'سائز', required: true, multi: false, options: [['Half', 'ہاف', 0, 100], ['Full', 'فل', 1500, 200]] },
       { name: 'Spice level', nameUr: 'مرچ', required: false, multi: false, options: [['Mild', 'کم', 0, 100], ['Spicy', 'تیز', 0, 100]] }]],
    ['Mutton Karahi', 'مٹن کڑاہی', 'Slow cooked mutton in desi ghee', 2950, 'photo-1545247181-516773cae754', [['Mutton', 500], ['Tomatoes', 300], ['Cooking oil', 80]],
      [{ name: 'Size', nameUr: 'سائز', required: true, multi: false, options: [['Half', 'ہاف', 0, 100], ['Full', 'فل', 2800, 200]] }]],
    ['Seekh Kabab (4 pcs)', 'سیخ کباب', 'Charcoal grilled beef seekh kababs', 1100, 'photo-1599487488170-d11ec9c172f0', [['Beef mince', 300]]],
    ['Chicken Tikka', 'چکن تکہ', 'Leg quarter marinated overnight, char grilled', 750, 'photo-1599487488170-d11ec9c172f0', [['Chicken', 350]]],
  ]},
  { name: 'Rice & Bread', nameUr: 'چاول اور روٹی', items: [
    ['Chicken Biryani', 'چکن بریانی', 'Sindhi style with aloo and raita', 650, 'photo-1563379091339-03b21ab4a4f8', [['Basmati rice', 200], ['Chicken', 150], ['Potatoes', 50], ['Cooking oil', 30]],
      [{ name: 'Size', nameUr: 'سائز', required: true, multi: false, options: [['Single', 'سنگل', 0, 100], ['Double', 'ڈبل', 550, 200]] }]],
    ['Garlic Naan', 'گارلک نان', 'Tandoori naan with butter and garlic', 150, 'photo-1601050690597-df0568f70950', [['Flour', 120]]],
    ['Roghni Naan', 'روغنی نان', 'Soft naan with sesame seeds', 120, 'photo-1601050690597-df0568f70950', [['Flour', 120]]],
  ]},
  { name: 'Burgers', nameUr: 'برگر', items: [
    ['Zinger Burger', 'زنگر برگر', 'Crispy fillet, lettuce and mayo', 750, 'photo-1568901346375-23c9450c58cd', [['Burger buns', 1], ['Chicken', 150], ['Cooking oil', 50]],
      [{ name: 'Add-ons', nameUr: 'اضافی', required: false, multi: true, options: [['Extra cheese', 'اضافی چیز', 100, 100, [['Cheese slices', 1]]], ['Make it a meal (fries + drink)', 'میل بنائیں', 350, 100, [['Potatoes', 200], ['Soft drink cans', 1]]]] }]],
    ['Beef Smash Burger', 'بیف اسمیش برگر', 'Double smashed patty with cheese', 1150, 'photo-1550547660-d9450f859349', [['Burger buns', 1], ['Beef mince', 200], ['Cheese slices', 2]],
      [{ name: 'Add-ons', nameUr: 'اضافی', required: false, multi: true, options: [['Extra cheese', 'اضافی چیز', 100, 100, [['Cheese slices', 1]]], ['Extra patty', 'اضافی پیٹی', 400, 100, [['Beef mince', 100]]]] }]],
  ]},
  { name: 'Drinks & Dessert', nameUr: 'مشروبات اور میٹھا', items: [
    ['Mint Margarita', 'منٹ مارگریٹا', 'Fresh mint, lemon and soda', 450, 'photo-1513558161293-cdaf765ed2fd', [['Mint', 15]]],
    ['Doodh Patti Chai', 'دودھ پتی چائے', 'Strong karak chai', 200, 'photo-1571934811356-5cc061b6821f', [['Milk', 200], ['Tea leaves', 8]],
      [{ name: 'Sugar', nameUr: 'چینی', required: false, multi: false, options: [['No sugar', 'بغیر چینی', 0, 100], ['Less sugar', 'کم چینی', 0, 100]] }]],
    ['Soft Drink', 'سافٹ ڈرنک', '345ml can', 180, 'photo-1581636625402-29b2a704ef13', [['Soft drink cans', 1]],
      [{ name: 'Flavour', nameUr: 'فلیور', required: true, multi: false, options: [['Coke', 'کوک', 0, 100], ['Sprite', 'اسپرائٹ', 0, 100], ['Fanta', 'فانٹا', 0, 100]] }]],
    ['Gulab Jamun (2 pcs)', 'گلاب جامن', 'Served warm', 300, 'photo-1601303516534-bf0d5ccd8a3f', [['Gulab jamun', 2]]],
  ]},
];

const UR_DESC = {"Chicken Karahi": "ٹماٹر، ہری مرچ اور ادرک کے ساتھ کڑاہی میں پکی", "Mutton Karahi": "دیسی گھی میں آہستہ پکا مٹن", "Chicken Biryani": "سندھی بریانی آلو اور رائتے کے ساتھ", "Zinger Burger": "کرسپی فلے، سلاد اور مایو", "Chicken Tikka": "رات بھر مسالے میں رکھا، کوئلوں پر گرل", "Doodh Patti Chai": "کڑک دودھ پتی"};
const NAMES = ['Ali Raza', 'Sara Khan', 'Hamza Sheikh', 'Ayesha Malik', 'Bilal Ahmed', 'Fatima Noor', 'Usman Tariq', 'Zainab Ali', 'Omer Farooq', 'Hina Javed', 'Saad Qureshi', 'Mariam Iqbal'];
const COMMENTS = { 5: ['Best karahi in town!', 'Fast service, loved it', ''], 4: ['Good food, slightly late', ''], 3: ['Naan was cold'], 2: ['Order took 40 minutes'] };

async function main() {
  await migrate();
  await db.execute(sql`TRUNCATE audit_logs, day_closings, cash_movements, refunds, payments, stock_movements, option_recipe_items, options, option_groups, recipe_items, ingredients, promo_codes, delivery_areas, order_items, orders, customers, service_requests, menu_items, categories, tables, users RESTART IDENTITY CASCADE`);
  const hours = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '09:00', close: '03:00', closed: false }]));
  await db.update(settings).set({
    name: 'Karachi Grill House', nameUr: 'کراچی گرل ہاؤس', currency: 'Rs', taxPercent: 5,
    takeawayEnabled: true, deliveryEnabled: true, deliveryFee: 150, minDeliveryOrder: 800,
    openingHours: hours, onlinePaused: false, loyaltyEnabled: true, pointsPer100: 5, minRedeem: 100,
    googleReviewUrl: 'https://www.google.com/maps', taxAuthority: 'SRB', ntn: '', strn: '', posId: '',
    phone: '021-111-000-000', address: 'Shahrah-e-Faisal, Karachi', receiptFooter: 'Thank you! Please visit again.',
  }).where(eq(settings.id, 1));

  const password = await bcrypt.hash('demo1234', 10);
  const staff = await db.insert(users).values([
    { name: 'Owner', email: 'owner@demo.com', password, role: 'ADMIN' },
    { name: 'Kitchen', email: 'kitchen@demo.com', password, role: 'KITCHEN' },
    { name: 'Waiter Imran', email: 'waiter@demo.com', password, role: 'WAITER' },
  ]).returning();
  const waiter = staff[2];

  const tableRows = await db.insert(tables)
    .values(Array.from({ length: 8 }, (_, i) => ({ number: i + 1, token: i === 0 ? 'demo-table-1' : token() }))).returning();

  await db.insert(deliveryAreas).values([
    { name: 'DHA', fee: 200, minOrder: 1000 }, { name: 'Clifton', fee: 200, minOrder: 1000 },
    { name: 'Gulshan-e-Iqbal', fee: 150, minOrder: 800 }, { name: 'PECHS', fee: 150, minOrder: 800 },
    { name: 'North Nazimabad', fee: 250, minOrder: 1200 },
  ]);

  const ingRows = await db.insert(ingredients).values(INGREDIENTS.map(([name, unit, stock, lowLevel]) => ({ name, unit, stock, lowLevel }))).returning();
  const ing = new Map(ingRows.map((i) => [i.name, i]));

  const dishes = [];
  for (const [ci, cat] of MENU.entries()) {
    const [c] = await db.insert(categories).values({ name: cat.name, nameUr: cat.nameUr, sort: ci }).returning();
    for (const [name, nameUr, description, price, photo, recipe, groups = []] of cat.items) {
      const [m] = await db.insert(menuItems).values({ name, nameUr, description, descriptionUr: UR_DESC[name] || '', price, imageUrl: img(photo), categoryId: c.id }).returning();
      await db.insert(recipeItems).values(recipe.map(([n, qty]) => ({ menuItemId: m.id, ingredientId: ing.get(n).id, qty })));
      const dish = { ...m, recipe, groups: [] };
      for (const [gi, g] of groups.entries()) {
        const [grp] = await db.insert(optionGroups).values({ menuItemId: m.id, name: g.name, nameUr: g.nameUr, required: g.required, multi: g.multi, sort: gi }).returning();
        const opts = [];
        for (const [oi, [oname, onameUr, delta, pct, extra = []]] of g.options.entries()) {
          const [o] = await db.insert(options).values({ groupId: grp.id, name: oname, nameUr: onameUr, priceDelta: delta, portionPct: pct, sort: oi }).returning();
          if (extra.length) await db.insert(optionRecipeItems).values(extra.map(([n, qty]) => ({ optionId: o.id, ingredientId: ing.get(n).id, qty })));
          opts.push({ ...o, extra });
        }
        dish.groups.push({ ...grp, options: opts });
      }
      dishes.push(dish);
    }
  }

  await db.insert(promoCodes).values([
    { code: 'WELCOME10', type: 'PERCENT', value: 10, minOrder: 1000, maxDiscount: 500 },
    { code: 'FLAT200', type: 'FIXED', value: 200, minOrder: 1500, usageLimit: 50 },
    { code: 'FRIDAY25', type: 'PERCENT', value: 25, minOrder: 2000, maxDiscount: 1000, active: false },
  ]);

  const custRows = await db.insert(customers).values(NAMES.map((name, i) => ({ name, phone: `03${String(12345670 + i * 7919).padStart(9, '0')}` }))).returning();
  // People who ordered only once (so "came back" numbers look real)
  const oneTimers = await db.insert(customers).values(Array.from({ length: 14 }, (_, i) => ({ name: `Guest ${i + 1}`, phone: `03${String(45678900 + i * 3301).padStart(9, '0')}` }))).returning();

  // ---- 14 days of past orders ----
  const rand = (n) => Math.floor(Math.random() * n);
  const pick = (a) => a[rand(a.length)];
  const methods = ['CASH', 'CASH', 'CASH', 'CARD', 'JAZZCASH', 'EASYPAISA'];
  const types = ['DINE_IN', 'DINE_IN', 'DINE_IN', 'TAKEAWAY', 'DELIVERY'];
  const used = new Map(); // ingredient -> total used, so opening stock = current + used
  const custStats = new Map();
  const popular = ['Chicken Karahi', 'Chicken Biryani', 'Garlic Naan', 'Zinger Burger', 'Soft Drink', 'Chicken Tikka', 'Doodh Patti Chai'];
  const sellable = dishes.filter((d) => !['Loaded Fries', 'Dynamite Prawns'].includes(d.name)); // these will look "slow"
  for (let day = 14; day >= 0; day--) {
    const count = day === 0 ? 6 + rand(4) : (day <= 7 ? 12 : 9) + rand(8); // this week busier than last week
    for (let k = 0; k < count; k++) {
      const date = new Date();
      date.setDate(date.getDate() - day);
      const hour = Math.random() < 0.35 ? 20 : 12 + rand(11);
      date.setHours(hour, rand(60), 0, 0);
      // Today: only earlier hours (spread from 9 am until an hour ago)
      if (day === 0) {
        const now = new Date();
        const span = Math.max(1, (now - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9)) / 60000 - 60);
        date.setTime(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9).getTime() + rand(span) * 60000);
        if (date > now) continue;
      }
      const lines = Array.from({ length: 1 + rand(4) }, () => {
        const wanted = pick(popular);
        const d = Math.random() < 0.6 ? dishes.find((x) => x.name === wanted) : pick(sellable);
        const chosen = d.groups.flatMap((g) => (g.required || Math.random() < 0.3 ? [pick(g.options)] : []));
        const opts = chosen.map((o) => ({ id: o.id, group: d.groups.find((g) => g.id === o.groupId).name, name: o.name, nameUr: o.nameUr, priceDelta: o.priceDelta, portionPct: o.portionPct }));
        const qty = 1 + rand(2);
        const pct = chosen.reduce((p, o) => (p * o.portionPct) / 100, 100);
        for (const [n, q] of d.recipe) used.set(n, (used.get(n) || 0) + Math.ceil((q * pct) / 100) * qty);
        for (const o of chosen) for (const [n, q] of o.extra || []) used.set(n, (used.get(n) || 0) + q * qty);
        return { menuItemId: d.id, name: d.name, price: d.price + chosen.reduce((s, o) => s + o.priceDelta, 0), qty, options: opts };
      });
      const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const type = pick(types);
      const fee = type === 'DELIVERY' ? 200 : 0;
      const tax = Math.round(subtotal * 0.05);
      let cust = type !== 'DINE_IN' || Math.random() < 0.3 ? pick(custRows) : null;
      if (cust && oneTimers.length && Math.random() < 0.2) cust = oneTimers.pop();
      const rating = Math.random() < 0.4 ? pick([5, 5, 5, 4, 4, 4, 3, 2]) : null;
      const total = subtotal + tax + fee;
      const [o] = await db.insert(orders).values({
        type, tableId: type === 'DINE_IN' ? pick(tableRows).id : null,
        customerName: cust?.name || '', customerPhone: cust?.phone || '', customerId: cust?.id || null,
        address: type === 'DELIVERY' ? 'House 12, Street 4, Block 7' : '', deliveryArea: type === 'DELIVERY' ? 'Gulshan-e-Iqbal' : '',
        trackToken: token() + token(), status: 'SERVED', paymentStatus: 'PAID', paymentMethod: pick(methods),
        source: Math.random() < 0.65 ? 'GUEST' : 'STAFF', createdBy: waiter.id,
        subtotal, tax, deliveryFee: fee, total, pointsEarned: cust ? Math.floor(((total - fee) / 100) * 5) : 0,
        rating, feedback: rating ? pick(COMMENTS[rating] || ['']) : '', feedbackAt: rating ? date : null,
        createdAt: date, updatedAt: date, paidAt: date,
      }).returning({ id: orders.id });
      await db.insert(orderItems).values(lines.map((l) => ({ ...l, orderId: o.id })));
      if (cust) {
        const st = custStats.get(cust.id) || { orders: 0, spent: 0, points: 0, last: date };
        st.orders += 1; st.spent += total; st.points += Math.floor(((total - fee) / 100) * 5); st.last = date;
        custStats.set(cust.id, st);
      }
    }
    // Day closing for that day
    const closeAt = new Date(); closeAt.setDate(closeAt.getDate() - day); closeAt.setHours(23, 59, 0, 0);
    const openAt = new Date(closeAt); openAt.setHours(0, 0, 0, 0);
    if (day >= 1 && day <= 3) {
      const expected = 20000 + rand(30000);
      const diff = pick([0, 0, 0, -500, 200]);
      await db.insert(dayClosings).values({ openedAt: openAt, closedAt: closeAt, openingCash: 5000, expectedCash: expected, countedCash: expected + diff, difference: diff, cashLeft: 5000, summary: { orders: count }, userId: staff[0].id, userName: 'Owner' });
    }
  }
  for (const [id, st] of custStats) {
    await db.update(customers).set({ totalOrders: st.orders, totalSpent: st.spent, points: st.points, lastOrderAt: st.last }).where(eq(customers.id, id));
  }

  // Stock history: opening purchase 15 days ago, then daily usage, ending at today's stock
  const start = new Date(); start.setDate(start.getDate() - 15);
  const moves = [];
  for (const i of ingRows) {
    const total = used.get(i.name) || 0;
    moves.push({ ingredientId: i.id, change: i.stock + total, reason: 'PURCHASE', note: 'Opening stock', createdAt: start });
    if (total) {
      for (let day = 14; day >= 1; day--) {
        const d = new Date(); d.setDate(d.getDate() - day); d.setHours(23, 0, 0, 0);
        // (today's usage is part of the last chunk so the stock still adds up)
        moves.push({ ingredientId: i.id, change: -Math.round(total / 14), reason: 'ORDER', note: 'Daily orders (demo history)', createdAt: d });
      }
    }
  }
  await db.insert(stockMovements).values(moves);
  // Chicken is running out faster than people think: shows the forecast warning
  await db.update(ingredients).set({ stock: Math.round((used.get('Chicken') || 20000) / 14 * 1.6) }).where(eq(ingredients.name, 'Chicken'));

  await db.insert(auditLogs).values([
    { userId: staff[0].id, userName: 'Owner', action: 'PRICE_CHANGE', entity: 'menu_item', entityId: dishes[3].id, details: { name: 'Chicken Karahi', from: 1550, to: 1650 }, createdAt: new Date(Date.now() - 3 * 864e5) },
    { userId: waiter.id, userName: 'Waiter Imran', action: 'ORDER_CANCEL', entity: 'order', entityId: 12, details: { total: 2350, status: 'PENDING' }, createdAt: new Date(Date.now() - 2 * 864e5) },
    { userId: staff[0].id, userName: 'Owner', action: 'DISCOUNT', entity: 'order', entityId: 31, details: { percent: 10, discount: 245 }, createdAt: new Date(Date.now() - 864e5) },
  ]);

  console.log('Seed done. Logins (password demo1234): owner@demo.com, kitchen@demo.com, waiter@demo.com');
  console.log('Table menu: /t/demo-table-1  ·  Online order: /order  ·  Promo codes: WELCOME10, FLAT200');
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => closeDb());
