// Small in-memory rate limiter (per server process; counts reset on restart)
module.exports = function createLimiter({ max, windowMs, message }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    hits.forEach((entry, key) => entry.resetAt <= now && hits.delete(key));
  }, windowMs).unref();

  return {
    // Counts an attempt. Returns false, after answering 429, once the key is over the limit.
    allow(key, res) {
      const now = Date.now();
      let entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      if (entry.count <= max) return true;
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      res.status(429).json({ error: message, msg: message });
      return false;
    },
    // A correct password clears the count, so only wrong guesses add up
    reset(key) {
      hits.delete(key);
    },
  };
};
