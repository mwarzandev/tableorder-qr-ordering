# TableOrder — Restaurant Management System

A full-stack restaurant ordering and management system. Guests scan a QR code on their table, order from their phone and pay online. The order appears on the kitchen screen instantly, stock is deducted automatically, and the owner sees sales, cash and staff activity live.

**Tech stack:** Next.js 16 (React 19, Tailwind CSS 4) · Node.js + Express 5 · Socket.io · PostgreSQL + Drizzle ORM · JWT auth · Zod · Docker

## Live demo

**https://tableorder-qr-ordering.vercel.app**

| Try | Link |
|---|---|
| Table QR menu (guest) | [/t/demo-table-1](https://tableorder-qr-ordering.vercel.app/t/demo-table-1) |
| Online takeaway / delivery | [/order](https://tableorder-qr-ordering.vercel.app/order) |
| Kitchen screen | [/kitchen](https://tableorder-qr-ordering.vercel.app/kitchen) |
| Owner dashboard | [/admin](https://tableorder-qr-ordering.vercel.app/admin) |

**Logins** (password `demo1234`): `owner@demo.com` · `kitchen@demo.com` · `waiter@demo.com`

Open the kitchen screen on one device and place an order from the table menu on another: the order appears instantly. Online payments run in demo mode, so no real money is charged.

> Hosted on free plans (web on Vercel, API on Render with Docker, database on Neon). The API sleeps when idle, so the first request can take up to a minute.

![Owner dashboard](docs/01-dashboard.png)

| Guest menu (Urdu) | Sizes & add-ons | Delivery checkout |
|---|---|---|
| ![Guest menu](docs/02-guest-urdu.png) | ![Options](docs/03-option-sheet.png) | ![Checkout](docs/10-delivery-checkout.png) |

| Kitchen screen | Kitchen ticket | Bill |
|---|---|---|
| ![Kitchen](docs/05-kitchen.png) | ![KOT](docs/06-kot.png) | ![Bill](docs/19-bill.png) |

| Reports | Day closing | Customers |
|---|---|---|
| ![Reports](docs/12-reports.png) | ![Closing](docs/13-closing.png) | ![Customers](docs/15-customers.png) |

## Features

### Guest ordering
- **Table QR menu:** each table has its own QR code. Guests open the menu on their phone with no app or login, in **English or Urdu**, with search, photos and live "Only 3 left" / "Sold out" labels.
- **Sizes and add-ons:** dishes can have options such as Half/Full, spice level or extra cheese. Required choices are enforced and the price updates automatically.
- **Takeaway and delivery:** an online ordering page with delivery areas (each with its own fee and minimum order), opening hours and a switch to pause online orders on busy nights.
- **Order tracking:** guests follow their order live, and can edit or cancel it until the kitchen starts cooking.
- **Promo codes, call waiter and ask for the bill** from the phone.

### Payments
- **JazzCash, Easypaisa, card or cash.** An order paid online reaches the kitchen only after the payment gateway confirms it.
- **Demo mode:** without merchant keys, a clearly labelled test checkout is used, so the full payment flow can be tried with no real money.
- **Pay the whole table** at once: all unpaid orders on a table can be paid in one payment.

### Kitchen
- **Live kitchen screen** (Socket.io): new orders appear instantly with a sound. Each card shows sizes, add-ons, notes, an "EDITED" badge and a late timer.
- **Kitchen ticket (KOT) printing** for 80 mm thermal printers, per order or automatically for every new order.

### Staff POS
- Staff take walk-in and phone orders from a counter screen. A returning customer is recognised by phone number.

### Owner dashboard
- **Live overview** of today's sales, orders and cash.
- **Smart insights** from real data, for example: "Sales up 14% this week", "Rush hour: 8 pm to 9 pm", "Chicken lasts about 1 more day", dishes not sold in 2 weeks, guest rating this week and repeat-customer rate.
- **Reports** for any date range: by day, dish, category, order type, payment method and staff, with CSV export.
- **Day closing:** expected vs counted cash, cash in/out during the day, float for the next shift and a printable Z report.
- **Refunds**, full or partial (owner only), reflected in reports and the day closing.
- **Audit log:** records who did what, including discounts, cancellations, refunds, price changes, cash payouts and failed logins.
- **Bills** with tax details (NTN, STRN, tax authority) and a custom footer.

### Inventory
- **Recipes:** each dish is linked to its ingredients. Every order deducts stock automatically; sizes scale the recipe and add-ons use their own ingredients.
- **Low-stock alerts**, waste entries and stock counts with full history.

### Customers and loyalty
- **Customer profiles** by phone number: order history, favourite dishes and total spent.
- **Loyalty points** earned on payment and redeemed at the counter. Points are returned if an order is cancelled.
- **Segments:** new, regular, VIP and inactive (not seen in 30 days), with one-tap WhatsApp offers and bills.
- **Feedback:** guests rate their meal. A 1–3 star rating alerts the owner instantly; a 4–5 star rating shows a "Review us on Google" button.

### Staff roles
- **Owner, kitchen and waiter** accounts, each with only the permissions it needs.

## Security and correctness
- All prices, discounts, points and taxes are calculated on the **server**, never trusted from the browser.
- Stock, promo usage and points are updated **atomically**, so they never go below zero even when two guests order at the same moment.
- Payment gateway responses are **verified** (JazzCash signature check, amount match, Easypaisa server-to-server IPN).
- Passwords hashed with bcrypt, JWT sessions, Zod validation on every input, rate limiting on login and public endpoints, and CSV exports protected against spreadsheet formula injection.

## Run locally

Needs **Node.js 20.9+**. No database install is needed: locally the API uses **PGlite**, an embedded Postgres that saves to `server/data/`.

```bash
# 1. API
cd server
npm install
cp .env.example .env
npm run seed        # demo menu, tables, staff and sample sales
npm run dev         # http://localhost:4000

# 2. Web app (new terminal)
cd web
npm install
cp .env.example .env.local
npm run dev         # http://localhost:3000
```

## Run with Docker

Starts **PostgreSQL**, the **API** and the **web app** together.

```bash
cp .env.example .env          # then set POSTGRES_PASSWORD and JWT_SECRET
docker compose up -d --build
docker compose exec server node src/scripts/seed.js   # demo data (run once, it wipes the database)
```

## Try it

| Page | URL |
|---|---|
| Home | http://localhost:3000 |
| Table 1 QR menu | http://localhost:3000/t/demo-table-1 |
| Online takeaway / delivery | http://localhost:3000/order |
| Kitchen screen | http://localhost:3000/kitchen |
| Owner dashboard | http://localhost:3000/admin |

**Demo logins** (password `demo1234`): `owner@demo.com`, `kitchen@demo.com`, `waiter@demo.com`
**Promo codes:** `WELCOME10` (10% off on Rs 1000+), `FLAT200` (Rs 200 off on Rs 1500+)

## Tests

- `tests/api-test.mjs`: 74 API checks (stock race conditions, promos, order edits, payments, signatures)
- `tests/api-test-v3.mjs`: 59 API checks (sizes/add-ons, opening hours, delivery areas, loyalty, refunds, day closing, audit, feedback, CSV)
- `tests/browser-test.py`: 19 end-to-end browser checks across guest, kitchen and owner (Playwright)

Each suite runs against a freshly seeded API started with `DISABLE_RATE_LIMIT=1`.

## Project structure

```
server/              Node.js API (Express + Socket.io)
  src/db/            Database schema (Drizzle) and automatic migrations
  src/routes/        API endpoints
  src/services/      Orders, pricing, inventory, payments, loyalty, opening hours
  src/scripts/       Demo data seed
web/                 Next.js frontend
  app/t/[token]/     Table QR menu
  app/order/         Online takeaway / delivery
  app/track/         Order tracking
  app/kitchen/       Kitchen screen and tickets
  app/admin/         Owner dashboard, POS, reports, inventory, customers, settings
tests/               API and browser tests
docker-compose.yml   Postgres + API + web
```
