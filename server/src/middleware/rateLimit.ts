import { Request, Response, NextFunction } from 'express';
import { redis, isRedisReady } from '../db/redis.js';
import { verifySession } from '../services/authService.js';

/**
 * Small fixed-window rate limiter.
 *
 * Counters live in Redis so every server process shares them, with an in-memory fallback
 * when Redis is down. Players on campus Wi-Fi can share one public IP, so only sign-in and
 * admin are limited by IP (with campus-sized numbers); game requests are limited per player.
 */

const memory = new Map<string, { count: number; resetAt: number }>();

/** Adds one hit to `key` and returns the count in the current window and ms until it resets. */
export async function hit(key: string, windowMs: number): Promise<{ count: number; resetInMs: number }> {
  const fullKey = `mirage:rl:${key}`;
  if (isRedisReady()) {
    try {
      const results = await redis.multi().incr(fullKey).pttl(fullKey).exec();
      const count = Number(results?.[0]?.[1] ?? 0);
      let ttl = Number(results?.[1]?.[1] ?? -1);
      if (ttl < 0) {
        await redis.pexpire(fullKey, windowMs);
        ttl = windowMs;
      }
      return { count, resetInMs: ttl };
    } catch {
      // fall through to the in-memory counter
    }
  }
  const now = Date.now();
  let entry = memory.get(fullKey);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    memory.set(fullKey, entry);
    if (memory.size > 50_000) {
      for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
    }
  }
  entry.count++;
  return { count: entry.count, resetInMs: entry.resetAt - now };
}

/** Current count for `key` without adding a hit (0 if none). */
export async function peek(key: string): Promise<{ count: number; resetInMs: number }> {
  const fullKey = `mirage:rl:${key}`;
  if (isRedisReady()) {
    try {
      const results = await redis.multi().get(fullKey).pttl(fullKey).exec();
      return { count: Number(results?.[0]?.[1] ?? 0), resetInMs: Math.max(0, Number(results?.[1]?.[1] ?? 0)) };
    } catch {
      // fall through
    }
  }
  const entry = memory.get(fullKey);
  if (!entry || entry.resetAt <= Date.now()) return { count: 0, resetInMs: 0 };
  return { count: entry.count, resetInMs: entry.resetAt - Date.now() };
}

export function sendTooMany(res: Response, resetInMs: number, message: string): void {
  const seconds = Math.max(1, Math.ceil(resetInMs / 1000));
  res.setHeader('Retry-After', String(seconds));
  // Both fields: some clients read `error`, the collect flow reads `message`
  res.status(429).json({ success: false, error: message, message });
}

interface LimitOptions {
  /** Short name, part of the counter key. */
  name: string;
  windowMs: number;
  max: number;
  /** Who is counted; return null to skip limiting this request. */
  key: (req: Request, res: Response) => string | null;
  message: string;
}

export function rateLimit({ name, windowMs, max, key, message }: LimitOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const who = key(req, res);
    if (!who) return next();
    const { count, resetInMs } = await hit(`${name}:${who}`, windowMs);
    if (count > max) return sendTooMany(res, resetInMs, message);
    next();
  };
}

export const byIp = (req: Request) => req.ip || req.socket.remoteAddress || 'unknown';
/** Signed-in player from the session token; null (not limited here) when there is none, as
 *  the route's own requireAuth rejects those anyway. */
export const byPlayer = (req: Request) => {
  const header = req.headers.authorization || '';
  const session = header.startsWith('Bearer ') ? verifySession(header.slice(7)) : null;
  return session ? `${session.teamId}:${session.email}` : null;
};
