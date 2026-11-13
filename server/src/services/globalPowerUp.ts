import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';

export const GLOBAL_POWER_UP_FLAGS = ['2X_SCORE'] as const;
export type GlobalPowerUpFlag = (typeof GLOBAL_POWER_UP_FLAGS)[number];

export async function activateGlobalPowerUp(flag: GlobalPowerUpFlag): Promise<void> {
  if (!isRedisReady()) throw new Error('Redis is required to activate a power-up.');
  await redis.set(
    REDIS_KEYS.GLOBAL_POWER_UP,
    JSON.stringify({ flag, activatedAt: Date.now() })
  );
}

/** Returns the score multiplier applied by the currently active global flag. */
export async function getGlobalScoreMultiplier(): Promise<number> {
  if (!isRedisReady()) return 1;
  try {
    const raw = await redis.get(REDIS_KEYS.GLOBAL_POWER_UP);
    if (!raw) return 1;
    const state = JSON.parse(raw) as { flag?: string };
    return state.flag === '2X_SCORE' ? 2 : 1;
  } catch {
    return 1;
  }
}
