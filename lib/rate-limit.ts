import { createHash, randomBytes } from "node:crypto";

export type Verdict = { ok: true } | { ok: false; retryAfterSeconds: number };

interface Options {
  /** How much one address may ask for in a window. */
  limit: number;
  windowMs: number;
  maxKeys?: number;
}

/**
 * A fixed window for each IP address, in the memory of this server instance alone. Vercel
 * runs several, so it stops a burst from one address and not a spread-out attack. An address
 * is hashed with a salt that lives as long as the instance, so not even memory holds it in
 * the clear. It is the limiter of quantforge.rs, `lib/newsletter/rate-limit.ts` of
 * quantforge-rs/website as of its commit 473be994f4e11953fae2aa6936a8fa2aabf0b4d7, with a
 * weight for a request that asks for several things at once.
 */
export function createRateLimiter({ limit, windowMs, maxKeys = 10_000 }: Options) {
  const salt = randomBytes(16);
  const windows = new Map<string, { count: number; resetAt: number }>();

  /** Keeps the map bounded: drops the windows that have ended, then the oldest ones. */
  function prune(now: number) {
    for (const [key, window] of windows) {
      if (window.resetAt <= now) windows.delete(key);
    }
    for (const key of windows.keys()) {
      if (windows.size < maxKeys) break;
      windows.delete(key);
    }
  }

  return function check(ip: string, weight = 1, now = Date.now()): Verdict {
    const key = createHash("sha256").update(salt).update(ip).digest("base64url");
    let window = windows.get(key);
    if (!window || window.resetAt <= now) {
      if (windows.size >= maxKeys) prune(now);
      window = { count: 0, resetAt: now + windowMs };
      windows.set(key, window);
    }
    if (window.count + weight > limit) {
      return { ok: false, retryAfterSeconds: Math.ceil((window.resetAt - now) / 1000) };
    }
    window.count += weight;
    return { ok: true };
  };
}
