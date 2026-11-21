import Redis, { RedisOptions } from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

/**
 * Redis holds fast, rebuildable data only. Postgres stays the source of truth:
 *  - each team's collected object ids (cache for nearby checks; rebuilt from Postgres on startup)
 *  - wrong-answer counters (rate limit)
 *  - the latest leaderboard snapshot + broadcast lock
 *  - Socket.IO pub/sub so several Node processes can share live updates
 *
 * Every caller must cope with Redis being down (fall back to Postgres / allow).
 */
const options: RedisOptions = {
  // Keep retrying forever (capped backoff) so a Redis restart mid-game heals itself.
  retryStrategy: (times) => Math.min(times * 200, 5000),
  // While disconnected, fail commands immediately so callers use their fallback
  // instead of hanging on a queue.
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  lazyConnect: true,
};

export const redis = new Redis(redisUrl, options);

let lastErrorLog = 0;
redis.on('ready', () => console.log('[Redis] Connected.'));
redis.on('error', (err) => {
  // Avoid flooding logs while Redis is down
  if (Date.now() - lastErrorLog > 30_000) {
    lastErrorLog = Date.now();
    console.warn('[Redis] Unavailable (using fallbacks):', err.message);
  }
});

export async function connectRedis(): Promise<boolean> {
  try {
    if (redis.status === 'wait') await redis.connect();
    return redis.status === 'ready';
  } catch {
    return false;
  }
}

export function isRedisReady(): boolean {
  return redis.status === 'ready';
}

/** A separate connection (pub/sub needs its own), e.g. for the Socket.IO adapter. */
export function createRedisConnection(): Redis {
  return new Redis(redisUrl, { ...options, enableOfflineQueue: true, lazyConnect: false });
}

export const REDIS_KEYS = {
  COLLECTED: (teamId: string) => `mirage:team:${teamId}:collected`,
  WRONG_ANSWERS: (teamId: string, targetId: string) => `mirage:guess:${teamId}:${targetId}`,
  LEADERBOARD_LATEST: 'mirage:leaderboard:latest',
  LEADERBOARD_DIRTY: 'mirage:leaderboard:dirty',
  LEADERBOARD_LOCK: 'mirage:leaderboard:lock',
  LEADERBOARD_VISIBLE: 'mirage:leaderboard:visible',
  SECURITY_SCAN_ACTIVE: 'mirage:security:scan:active',
  SECURITY_SCAN_FINALIZED: (scanId: string) => `mirage:security:scan:${scanId}:finalized`,
  GLOBAL_POWER_UP: 'mirage:powerup:global',
  HOT_ZONE_ACTIVE: 'mirage:powerup:hotzone',
};
