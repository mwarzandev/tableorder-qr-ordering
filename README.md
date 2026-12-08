# TableOrder — Restaurant Management System

Guests order from a table QR code or online (takeaway / delivery) in English or Urdu, and pay with **JazzCash, Easypaisa or card**.
- **Kitchen:** the order appears **instantly** on the kitchen screen or prints a ticket.
- **Stock:** every order deducts ingredients from inventory.
- **Customers:** they earn points and are invited back on WhatsApp.
- **Owner:** sees today's sale, cash, stock and who did what, live from anywhere.

**Stack:** Next.js 16 (React 19, Tailwind CSS 4) · Node.js + Express 5 · Socket.io (real-time) · PostgreSQL + Drizzle ORM · JWT auth · zod validation · Docker

| Urdu QR menu | Sizes & add-ons | Delivery checkout |
|---|---|---|
| ![Urdu menu](docs/02-guest-urdu.png) | ![Options](docs/03-option-sheet.png) | ![Checkout](docs/10-delivery-checkout.png) |

![Owner dashboard with smart insights](docs/01-dashboard.png)
![Kitchen screen](docs/05-kitchen.png)

| Day closing | Audit log | Customers |
|---|---|---|
| ![Closing](docs/13-closing.png) | ![Audit](docs/17-audit.png) | ![Customers](docs/15-customers.png) |

## Features

Every feature solves a real problem a restaurant owner has. See `docs/DEMO-SCRIPT.md` for a 10-minute sales demo (Roman Urdu).

**Ordering (no mistakes, no waiting)**
- **Table QR menu** in **English or Urdu**, with search, photos and "Only 3 left" / "Sold out".
- **Sizes and add-ons**: Half/Full, spice level, extra cheese, make-it-a-meal. Prices and recipes adjust automatically.
- **Online takeaway / delivery** (`/order`):
  - delivery areas, each with its own fee and minimum order
  - opening hours, and a "pause online orders" switch for busy nights
- **Payments**: JazzCash, Easypaisa or card, plus cash. An online-paid order reaches the kitchen only after the gateway confirms it.
- **Live tracking, edit or cancel** until cooking starts. Promo codes, call waiter, ask for the bill.
- **Staff POS** for walk-in and phone orders. A returning customer is recognised by phone number.

**Kitchen**
- Live kitchen screen with a sound for each new order. Each card shows sizes, add-ons, notes, an EDITED badge and a late timer.
- **Kitchen ticket (KOT) printing** on 80 mm thermal printers, per order or auto-print for every new one.
- Low-stock warning, and dishes can be switched off.

**Control (stops leakage)**
- **Audit log** records who did what: discounts, cancellations, refunds, price changes, cash pay-outs, failed logins.
- **Day closing**: expected vs counted cash, pay-ins/pay-outs, cash float for the next shift, and a printable **Z report**.
- **Refunds**, full or partial (owner only), reflected in reports and the closing.
- **Reports** for any date range: by day, item, category, order type, payment method and staff, with **Excel (CSV) export**.
- **Inventory with recipes**: stock is deducted per order (sizes scale the recipe, add-ons use extra ingredients). Includes waste and stock counts with full history.
- **Smart insights**, for example "Chicken lasts about 1 more day", "Sales up 14% this week", "Rush hour 8–9 pm", slow dishes, unhappy guests, repeat customers.
- Roles: owner, kitchen and waiter, each with only the permissions they need. Rate limiting on public endpoints and login.

**Growth (brings customers back)**
- **Customer profiles** by phone number: order history, favourite dishes, total spent.
- **Loyalty points**: earned on payment, used by staff at the counter, given back if the order is cancelled.
- **Segments**: regulars, big spenders, new, not seen in 30 days. **WhatsApp offers and bills** in one tap.
- **Feedback**: guests rate after the meal. 1–3 stars alert the owner instantly; 4–5 stars get a "Review us on Google" button.

**Tax-ready**
- Bills show NTN / STRN, the tax authority (FBR / SRB / PRA / KPRA / BRA), invoice numbers and a footer.
- The data model has a field for the FBR invoice number and prints its QR on the bill.
- Real-time FBR/PRA/SRB reporting needs the restaurant's own registration and integration credentials; it is not connected yet.

**Correctness and security**
- **The server is the source of truth for money.** Prices, totals, discounts, points and tax are all calculated server-side.
- **Atomic updates for limited things:** stock, promo usage and points never go below zero, even when two guests order at the same moment.
- **Gateway responses are verified.** JazzCash responses are signature-checked, amounts are matched, and Easypaisa is confirmed through a server-to-server IPN.
- **Spreadsheet exports are safe to open:** CSV exports neutralise formulas (no spreadsheet injection).
- **Accounts are protected:** bcrypt passwords, JWT sessions, zod validation on every input.

## Project structure

```
server/                    Node.js API + Socket.io
  src/index.js             Express app, realtime server
  src/db/                  Tables (Drizzle) + auto migrations
  src/services/
    orders.js              Create / edit / cancel orders (shared by guest and staff)
    pricing.js             Totals, promo codes
    inventory.js           Recipes, atomic stock deduction, low stock
    payments.js            Payment records, demo / live mode
    loyalty.js             Customers and points
    hours.js               Opening hours
    gateways/jazzcash.js   JazzCash hosted checkout + signature
    gateways/easypaisa.js  Easypaisa hosted checkout + IPN
  src/routes/              public (guest), auth, menu, tables, orders, promos, inventory, payments,
                           reports, analytics (range/CSV/insights), closing, customers (CRM, audit, feedback)
  src/scripts/seed.js      Demo data
web/                       Next.js frontend
  app/t/[token]/           Table QR menu
  app/order/               Online takeaway / delivery ordering
  app/track/[token]/       Order tracking, edit, cancel, pay
  app/pay/                 Demo checkout + payment result
  app/kitchen/             Kitchen display
  app/kitchen/ticket/[id]/ Printable kitchen ticket (KOT)
  app/admin/               Dashboard, orders, POS, customers, feedback, promos, reports, day closing,
                           inventory, audit log, menu & recipes, tables, staff, settings
tests/
  api-test.mjs             74 API checks (stock race, promos, edits, payments, signatures)
  api-test-v3.mjs          59 API checks (sizes/add-ons, hours, areas, loyalty, refunds, closing, audit, feedback, CSV)
  browser-test.py          19 end-to-end browser checks across guest, kitchen and owner (Playwright)
docs/DEMO-SCRIPT.md        How to demo the system to a restaurant owner
docker-compose.yml         Postgres + API + web in one command (see “Run with Docker”)
```

## Run with Docker (recommended)

One command starts everything: **PostgreSQL**, the **API** and the **web app**. You need Docker Desktop (Windows / Mac) or Docker Engine (Linux).

```bash
cp .env.example .env          # Windows: copy .env.example .env
# open .env and set POSTGRES_PASSWORD and JWT_SECRET to long random values
docker compose up -d --build
docker compose exec server node src/scripts/seed.js   # demo data (only once: it wipes the database)
```

Open http://localhost:3000. Logins are the same as below.

| Command | What it does |
|---|---|
| `docker compose ps` | See whether the three containers are running (and healthy) |
| `docker compose logs -f server` | Follow the API logs |
| `docker compose down` | Stop everything (data is kept in the `pgdata` volume) |
| `docker compose down -v` | Stop and **delete the database** |
| `docker compose up -d --build` | Rebuild after code changes |

Notes:
- The web image bakes in `PUBLIC_API_URL` when it is built. If you change it in `.env`, rebuild with `docker compose up -d --build web`.
- On a real server, set `PUBLIC_WEB_URL` and `PUBLIC_API_URL` to your domains and put HTTPS in front, for example with Caddy or Nginx. Payment gateways need HTTPS.
- The API refuses to start in production without a proper `JWT_SECRET`. `docker compose` also stops with a clear message if `.env` is missing values.
- Both images run as a non-root user and have health checks. The web image is a small standalone Next.js server.

## Run locally (without Docker)

Needs Node.js 20.9 or newer. No database install is needed: locally the API uses **PGlite**, a real Postgres that runs inside Node and saves to `server/data/`.

```bash
# 1. API
cd server
npm install
cp .env.example .env
npm run seed        # demo menu, recipes, stock, promo codes, 8 tables, staff, 6 days of sales
npm run dev         # http://localhost:4000

# 2. Frontend (new terminal)
cd web
npm install
cp .env.example .env.local
npm run dev         # http://localhost:3000
```

Open:
- http://localhost:3000 — landing page with demo links
- http://localhost:3000/t/demo-table-1 — table 1 QR menu
- http://localhost:3000/order — online takeaway / delivery
- http://localhost:3000/kitchen — kitchen screen
- http://localhost:3000/admin — owner dashboard

Demo logins (password `demo1234`): `owner@demo.com`, `kitchen@demo.com`, `waiter@demo.com`
Promo codes: `WELCOME10` (10% on Rs 1000+, max Rs 500), `FLAT200` (Rs 200 off on Rs 1500+)

## Online payments

Each provider runs in one of two modes:

| Mode | When | What happens |
|---|---|---|
| **Demo** | Merchant keys are empty (default) | A built-in, clearly labelled test checkout. The guest can approve or fail the payment, so the whole flow can be shown to recruiters or clients with no merchant account. |
| **Live** | Merchant keys are set in `server/.env` | The guest goes to the real JazzCash / Easypaisa hosted page. Card details never touch this server. |

**JazzCash** (wallet + cards). Get a Merchant ID, Password and Integrity Salt from the JazzCash sandbox / merchant portal:
```
JAZZCASH_MERCHANT_ID=...
JAZZCASH_PASSWORD=...
JAZZCASH_INTEGRITY_SALT=...
JAZZCASH_ENV=sandbox        # live when approved
```
Return URL used: `<PUBLIC_API_URL>/api/payments/jazzcash/return`

**Easypaisa (Easypay).** Get a Store ID and Hash Key from the Easypay merchant portal, and set the portal's IPN URL to `<PUBLIC_API_URL>/api/payments/easypaisa/ipn`:
```
EASYPAISA_STORE_ID=...
EASYPAISA_HASH_KEY=...
EASYPAISA_ENV=sandbox
```

Also set `PUBLIC_API_URL` and `PUBLIC_WEB_URL` to your live addresses so the gateways send customers back to the right place.

> The JazzCash request and response signing is covered by automated tests. The Easypaisa integration follows Easypay's hosted-checkout flow, but merchant setups differ, so run a few sandbox payments with your own store before going live. Neither gateway has been tried against the real sandbox from this codebase yet.

## Tests

Each suite expects a freshly seeded API. `DISABLE_RATE_LIMIT=1` lets the tests send many requests quickly.
```bash
cd server && rm -rf data && npm run seed
DISABLE_RATE_LIMIT=1 JAZZCASH_MERCHANT_ID=MC12345 JAZZCASH_PASSWORD=testpass JAZZCASH_INTEGRITY_SALT=3vv9wu3a18 npm start
JAZZCASH_INTEGRITY_SALT=3vv9wu3a18 node ../tests/api-test.mjs

# reseed, then:
DISABLE_RATE_LIMIT=1 npm start
node ../tests/api-test-v3.mjs

# reseed, start the API (no payment keys) and the web app, then:
pip install playwright && playwright install chromium
python3 ../tests/browser-test.py
```

## Deploy (live demo)

Three parts: the database, the API and the frontend. All three hosts below have free plans; check their current limits when you sign up.

**1. Database — Neon (or Supabase).** Create a project and copy the `postgresql://...` connection string.

**2. API — Render.** Create a new Web Service from this repo.
- Root directory: `server` · Build command: `npm install` · Start command: `npm start`
- Environment variables:
  - `DATABASE_URL`: the Neon connection string
  - `JWT_SECRET`: a long random string
  - `NODE_ENV=production`, `APP_TZ=Asia/Karachi`
  - `CLIENT_URL` and `PUBLIC_WEB_URL`: your Vercel URL
  - `PUBLIC_API_URL`: your Render URL
  - Payment keys (optional; without them the demo mode is used)
- Tables are created automatically on first start. To load demo data once, run from your laptop inside `server/`: `DATABASE_URL="postgresql://..." npm run seed`
  ⚠️ The seed script **deletes all existing data**, so use it only for the demo.
- Render's free plan sleeps after inactivity, so open the API URL a minute before a demo. Always set `DATABASE_URL` in production: without it the local PGlite folder is used, and it is wiped on every redeploy.

**3. Frontend — Vercel.** Create a new project from this repo.
- Root directory: `web`
- Environment variable: `NEXT_PUBLIC_API_URL` = your Render URL
- After the first deploy, print the QR codes from **Tables & QR**. They point to your live URL.

## API overview

| Method | Path | Who |
|---|---|---|
| GET | `/api/public/config`, `/api/public/menu` | Guest |
| POST | `/api/public/orders` (dine-in / takeaway / delivery) | Guest |
| POST | `/api/public/promo/check` | Guest |
| GET / PUT | `/api/public/track/:trackToken` (status / edit) | Guest |
| POST | `/api/public/track/:trackToken/cancel` · `/pay-cash` | Guest |
| POST | `/api/public/payments/start` · GET `/api/public/payments/:ref` | Guest |
| POST | `/api/payments/jazzcash/return` · `/api/payments/easypaisa/postback` · `/ipn` | Gateways |
| POST | `/api/auth/login` | Staff |
| GET / POST | `/api/orders` (list / POS order) | Staff |
| PATCH | `/api/orders/:id/status` · `/pay` · `/discount` · PUT `/items` | Staff (roles vary) |
| GET | `/api/reports/today` | Owner |
| CRUD | `/api/menu/*`, `/api/tables`, `/api/promos`, `/api/inventory/*`, `/api/auth/users` | Owner |

**Socket.io events:** `order:new`, `order:updated`, `request:new`, `request:resolved`, `inventory:low`, `feedback:low` (staff); `order:updated` (a guest's own order), `payment:updated` (payment result page), `menu:changed` (sold-out refresh).
