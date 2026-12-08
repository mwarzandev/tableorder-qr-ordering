// Simple in-memory rate limiter (per IP). Stops order spam and password guessing.
// For several server instances use a shared store (e.g. Redis) instead.
const buckets = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
}, 60000).unref();

export function rateLimit({ windowMs = 60000, max = 30, name = 'default', methods = ['POST', 'PUT', 'PATCH', 'DELETE'] } = {}) {
  return (req, res, next) => {
    if (process.env.DISABLE_RATE_LIMIT === '1' || !methods.includes(req.method)) return next();
    const key = `${name}:${req.ip}`;
    const now = Date.now();
    const b = buckets.get(key) || { count: 0, reset: now + windowMs };
    if (b.reset < now) { b.count = 0; b.reset = now + windowMs; }
    b.count += 1;
    buckets.set(key, b);
    if (b.count > max) {
      res.setHeader('Retry-After', Math.ceil((b.reset - now) / 1000));
      return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
    }
    next();
  };
}
