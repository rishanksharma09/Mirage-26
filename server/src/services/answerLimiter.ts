import { GAME_CONSTANTS } from '@mirage/shared';
import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';

const { WRONG_ANSWERS_PER_WINDOW, WRONG_ANSWER_WINDOW_SECONDS } = GAME_CONSTANTS.LIVE;

/**
 * Limits brute-forcing answers: after N wrong answers for one object, the team
 * must wait until the window expires. Counters live in Redis (shared by all
 * server processes, auto-expire). If Redis is down, guesses are allowed.
 */

/** Seconds the team must still wait before answering this object again, or 0. */
export async function secondsUntilUnlocked(teamId: string, targetId: string): Promise<number> {
  if (!isRedisReady()) return 0;
  try {
    const key = REDIS_KEYS.WRONG_ANSWERS(teamId, targetId);
    const [count, ttl] = await Promise.all([redis.get(key), redis.ttl(key)]);
    return Number(count) >= WRONG_ANSWERS_PER_WINDOW && ttl > 0 ? ttl : 0;
  } catch {
    return 0;
  }
}

/** Records a wrong answer; returns how many attempts remain in this window. */
export async function recordWrongAnswer(teamId: string, targetId: string): Promise<number | null> {
  if (!isRedisReady()) return null;
  try {
    const key = REDIS_KEYS.WRONG_ANSWERS(teamId, targetId);
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, WRONG_ANSWER_WINDOW_SECONDS);
    return Math.max(0, WRONG_ANSWERS_PER_WINDOW - count);
  } catch {
    return null;
  }
}

/** Removes every wrong-answer counter (used when all progress is reset). */
export async function clearAllWrongAnswers(): Promise<number> {
  if (!isRedisReady()) return 0;
  let cursor = '0';
  let removed = 0;
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', REDIS_KEYS.WRONG_ANSWERS('*', '*'), 'COUNT', 500);
    cursor = next;
    if (keys.length) removed += await redis.del(...keys);
  } while (cursor !== '0');
  return removed;
}
