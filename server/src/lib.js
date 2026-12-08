import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db, schema } from './db/index.js';

export { db, schema };

export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

export function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
}

// Express middleware: requires a logged-in staff user, optionally with one of the given roles
export function auth(...roles) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Login required' });
    try {
      req.user = jwt.verify(token, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'Session expired, please login again' });
    }
    if (roles.length && !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission for this' });
    }
    next();
  };
}

// Wraps async route handlers so thrown errors reach the error middleware
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Validates data against a zod schema, throws a 400 with a readable message
export function validate(zodSchema, data) {
  const result = zodSchema.safeParse(data);
  if (!result.success) {
    throw new HttpError(400, result.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join(', '));
  }
  return result.data;
}

export const toId = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'Invalid id');
  return n;
};

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

// How an order is returned everywhere: with its items, table number and customer
export const orderWith = {
  items: true,
  table: { columns: { id: true, number: true } },
  customer: { columns: { id: true, name: true, phone: true, points: true, totalOrders: true } },
};

// 0300-1234567 / +92 300 1234567 / 923001234567 -> 03001234567 (null if not a PK mobile)
export function normalizePhone(raw) {
  let d = String(raw || '').replace(/[^0-9]/g, '');
  if (d.startsWith('0092')) d = d.slice(2);
  if (d.startsWith('92') && d.length === 12) d = `0${d.slice(2)}`;
  if (d.length === 10 && d.startsWith('3')) d = `0${d}`;
  return /^03[0-9]{9}$/.test(d) ? d : null;
}

// Audit trail: who did what. Never blocks the main action if logging fails.
export async function audit(req, action, entity = '', entityId = null, details = null) {
  try {
    await db.insert(schema.auditLogs).values({
      userId: req?.user?.id ?? null, userName: req?.user?.name || (req?.user ? '' : 'Guest'),
      action, entity, entityId, details,
    });
  } catch (e) {
    console.error('audit failed', e.message);
  }
}

export async function getOrder(id) {
  return db.query.orders.findFirst({ where: eq(schema.orders.id, id), with: orderWith });
}

// Socket.io instance is attached here by index.js so routes can emit events
export const realtime = { io: null };

export function emitOrder(event, order) {
  if (!realtime.io) return;
  realtime.io.to('staff').emit(event, order);
  realtime.io.to(`order:${order.id}`).emit('order:updated', order);
}
