import 'dotenv/config';
process.env.TZ = process.env.APP_TZ || 'Asia/Karachi';

import http from 'node:http';
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { eq } from 'drizzle-orm';
import { db, schema, realtime, JWT_SECRET } from './lib.js';
import { migrate, isRealPostgres, closeDb } from './db/index.js';
import publicRoutes from './routes/public.js';
import authRoutes from './routes/auth.js';
import menuRoutes from './routes/menu.js';
import tableRoutes from './routes/tables.js';
import orderRoutes from './routes/orders.js';
import reportRoutes from './routes/reports.js';
import promoRoutes from './routes/promos.js';
import inventoryRoutes from './routes/inventory.js';
import paymentRoutes from './routes/payments.js';
import { expireUnpaidOnlineOrders } from './services/orders.js';
import analyticsRoutes from './routes/analytics.js';
import closingRoutes from './routes/closing.js';
import customerRoutes from './routes/customers.js';
import { rateLimit } from './ratelimit.js';

if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('change-this'))) {
  console.error('Set a strong JWT_SECRET environment variable before running in production.');
  process.exit(1);
}

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000').split(',').map((s) => s.trim());
const corsOptions = { origin: allowedOrigins, credentials: true };

const app = express();
app.set('trust proxy', 1); // correct client IP behind Render / Vercel proxies
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' })); // payment gateways post forms

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/public', rateLimit({ name: 'public', max: 40 }), publicRoutes);
app.use('/api/auth/login', rateLimit({ name: 'login', max: 10 }));
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/promos', promoRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/closing', closingRoutes);
app.use('/api/admin', customerRoutes);

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong' });
});

const server = http.createServer(app);
const io = new Server(server, { cors: corsOptions });
realtime.io = io;

io.on('connection', (socket) => {
  // Staff screens (kitchen, dashboard) connect with their login token
  const token = socket.handshake.auth?.token;
  if (token) {
    try {
      socket.data.user = jwt.verify(token, JWT_SECRET);
      socket.join('staff');
    } catch {
      socket.emit('auth:error', 'Session expired');
    }
  }

  // Guests follow the live status of their own order
  // Either { trackToken } (secret order link) or { orderId, tableToken } (table QR page)
  socket.on('order:track', async ({ orderId, tableToken, trackToken } = {}) => {
    try {
      if (trackToken) {
        const order = await db.query.orders.findFirst({ where: eq(schema.orders.trackToken, String(trackToken)) });
        if (order) socket.join(`order:${order.id}`);
        return;
      }
      if (!tableToken || !Number.isInteger(Number(orderId))) return;
      const table = await db.query.tables.findFirst({ where: eq(schema.tables.token, String(tableToken)) });
      if (!table) return;
      const order = await db.query.orders.findFirst({ where: eq(schema.orders.id, Number(orderId)) });
      if (order && order.tableId === table.id) socket.join(`order:${order.id}`);
    } catch (e) {
      console.error('order:track failed', e.message);
    }
  });

  // Payment result page listens for its payment
  socket.on('payment:track', ({ ref } = {}) => {
    if (typeof ref === 'string' && ref.length <= 40) socket.join(`payment:${ref}`);
  });
});

const PORT = Number(process.env.PORT) || 4000;
await migrate();
// Free the stock of online orders nobody paid for
setInterval(() => expireUnpaidOnlineOrders().catch((e) => console.error(e)), 5 * 60 * 1000).unref();
server.listen(PORT, () => console.log(`API + realtime on http://localhost:${PORT} (db: ${isRealPostgres ? 'Postgres' : 'PGlite local'})`));

// Close the database cleanly on shutdown (Ctrl+C or the host stopping the app)
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    io.close();
    server.close();
    closeDb().finally(() => process.exit(0));
  });
}
