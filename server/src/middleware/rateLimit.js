/** Tiny in-memory fixed-window limiter (swap for Redis-backed limiter when running multiple replicas). */
export function rateLimit({ windowMs = 60000, max = 20 } = {}) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    const rec = hits.get(key) && hits.get(key).reset > now ? hits.get(key) : { count: 0, reset: now + windowMs };
    rec.count += 1;
    hits.set(key, rec);
    if (rec.count > max) {
      res.set('Retry-After', String(Math.ceil((rec.reset - now) / 1000)));
      return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down.' } });
    }
    next();
  };
}
