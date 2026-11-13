import { ActivePowerUp, GAME_CONSTANTS } from '@mirage/shared';
import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';

export const GLOBAL_POWER_UP_FLAGS = ['2X_SCORE'] as const;
export type GlobalPowerUpFlag = (typeof GLOBAL_POWER_UP_FLAGS)[number];

const POWER_UP_DETAILS: Record<GlobalPowerUpFlag, Pick<ActivePowerUp, 'name' | 'description'>> = {
  '2X_SCORE': {
    name: 'Double Loot',
    description: 'Objects collected during this window earn 2× points.',
  },
};

export async function activateGlobalPowerUp(flag: GlobalPowerUpFlag, durationMinutes: number): Promise<ActivePowerUp> {
  if (!isRedisReady()) throw new Error('Redis is required to activate a power-up.');
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    throw new Error('Power-up duration must be greater than zero minutes.');
  }

  const activatedAt = Date.now();
  const activePowerUp: ActivePowerUp = {
    type: 'DOUBLE_LOOT',
    ...POWER_UP_DETAILS[flag],
    activatedAt,
    expiresAt: activatedAt + durationMinutes * 60_000,
  };

  await redis.set(
    REDIS_KEYS.GLOBAL_POWER_UP,
    JSON.stringify(activePowerUp),
    'PX',
    Math.max(1_000, durationMinutes * 60_000)
  );
  return activePowerUp;
}

export async function getActiveGlobalPowerUp(): Promise<ActivePowerUp | null> {
  if (!isRedisReady()) return null;
  try {
    const raw = await redis.get(REDIS_KEYS.GLOBAL_POWER_UP);
    if (!raw) return null;
    const powerUp = JSON.parse(raw) as ActivePowerUp;
    if (!powerUp.expiresAt || powerUp.expiresAt <= Date.now()) return null;
    return powerUp;
  } catch {
    return null;
  }
}

/** Returns the score multiplier applied by the currently active global flag. */
export async function getGlobalScoreMultiplier(): Promise<number> {
  const powerUp = await getActiveGlobalPowerUp();
  return powerUp?.type === 'DOUBLE_LOOT' ? GAME_CONSTANTS.POWER_UPS.DOUBLE_LOOT_MULTIPLIER : 1;
}
