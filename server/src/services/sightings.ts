import { redis, isRedisReady } from '../db/redis.js';

/**
 * "This team's camera was just shown this object."
 *
 * The camera shows an object when a nearby check finds the player inside its radius. By the
 * time they have turned around, tapped it and typed the answer, GPS may have drifted a few
 * metres outside the radius, and the answer used to be rejected even though the object was
 * on screen. A recent sighting lets the answer through within a grace distance instead.
 *
 * Stored in Redis (shared by all server processes, auto-expires), with an in-memory fallback
 * when Redis is down.
 */

/** How long a sighting counts after the camera last showed the object. */
export const SIGHTING_TTL_SECONDS = 15 * 60;
/** Extra metres beyond the object's radius allowed when the team was just shown it. */
export const SIGHTING_GRACE_METERS = 30;

const key = (teamId: string, subjectId: string) => `mirage:seen:${teamId}:${subjectId}`;
const memory = new Map<string, number>(); // key -> expiry (ms)

/** Records (or refreshes) a sighting. Never throws. */
export async function recordSighting(teamId: string, subjectId: string): Promise<void> {
  const k = key(teamId, subjectId);
  memory.set(k, Date.now() + SIGHTING_TTL_SECONDS * 1000);
  if (memory.size > 20_000) {
    const now = Date.now();
    for (const [mk, exp] of memory) if (exp < now) memory.delete(mk);
  }
  if (!isRedisReady()) return;
  try {
    await redis.set(k, '1', 'EX', SIGHTING_TTL_SECONDS);
  } catch {
    // memory copy above still works for this process
  }
}

/** True when the team's camera was shown this object within the last SIGHTING_TTL_SECONDS. */
export async function wasRecentlySighted(teamId: string, subjectId: string): Promise<boolean> {
  const k = key(teamId, subjectId);
  const exp = memory.get(k);
  if (exp && exp > Date.now()) return true;
  if (!isRedisReady()) return false;
  try {
    return (await redis.exists(k)) === 1;
  } catch {
    return false;
  }
}

/**
 * Range check for answering: inside the radius always passes; just outside it passes when
 * the team was recently shown the object (GPS drift while answering).
 */
export async function inRangeForAnswer(
  teamId: string,
  subjectId: string,
  distanceMeters: number,
  radiusMeters: number
): Promise<{ ok: boolean; sighted: boolean }> {
  if (distanceMeters <= radiusMeters) return { ok: true, sighted: false };
  const sighted = await wasRecentlySighted(teamId, subjectId);
  return { ok: sighted && distanceMeters <= radiusMeters + SIGHTING_GRACE_METERS, sighted };
}
