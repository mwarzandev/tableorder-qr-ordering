import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { eq, asc } from 'drizzle-orm';
import { db, schema, ah, auth, validate, signToken, HttpError, toId, audit } from '../lib.js';

const { users } = schema;
const r = Router();
const publicCols = { id: users.id, name: users.name, email: users.email, role: users.role, createdAt: users.createdAt };

r.post('/login', ah(async (req, res) => {
  const { email, password } = validate(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
  const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
  if (!user || !(await bcrypt.compare(password, user.password))) {
    audit(null, 'LOGIN_FAILED', 'user', user?.id ?? null, { email: email.toLowerCase() });
    throw new HttpError(401, 'Wrong email or password');
  }
  audit({ user }, 'LOGIN', 'user', user.id);
  res.json({ token: signToken(user), user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

r.get('/me', auth(), ah(async (req, res) => {
  const [user] = await db.select(publicCols).from(users).where(eq(users.id, req.user.id));
  if (!user) throw new HttpError(401, 'User no longer exists');
  res.json(user);
}));

// ---- Staff management (owner only) ----
r.get('/users', auth('ADMIN'), ah(async (_req, res) => {
  res.json(await db.select(publicCols).from(users).orderBy(asc(users.id)));
}));

const userSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['ADMIN', 'KITCHEN', 'WAITER']),
});

r.post('/users', auth('ADMIN'), ah(async (req, res) => {
  const data = validate(userSchema, req.body);
  const email = data.email.toLowerCase();
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (exists) throw new HttpError(400, 'This email is already used');
  const [user] = await db.insert(users)
    .values({ ...data, email, password: await bcrypt.hash(data.password, 10) })
    .returning(publicCols);
  audit(req, 'STAFF_ADD', 'user', user.id, { email, role: data.role });
  res.status(201).json(user);
}));

r.delete('/users/:id', auth('ADMIN'), ah(async (req, res) => {
  const id = toId(req.params.id);
  if (id === req.user.id) throw new HttpError(400, "You can't delete yourself");
  await db.delete(users).where(eq(users.id, id));
  audit(req, 'STAFF_REMOVE', 'user', id);
  res.json({ ok: true });
}));

export default r;
