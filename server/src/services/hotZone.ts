import { randomUUID } from 'node:crypto';
import type { HeistTarget, HotZone } from '@mirage/shared';
import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';
import { calculateDistanceMeters } from '../utils/geo.js';
import { targetService } from './targetService.js';

/**
 * Hot Zone: an organiser marks an area; for a limited time, objects whose location is inside
 * it score extra (×2 by default). Judged by the OBJECT's position, not the player's, so there
 * are no arguments at the edge.
 *
 * One zone at a time; starting a new one replaces the current one. Stored in Redis with an
 * expiry (like the security scan); a timer announces the end, and is re-armed after a restart.
 */

export interface StartHotZoneInput {
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  minutes: number;
  multiplier: number;
}

type Listener = (event: { type: 'started'; zone: HotZone } | { type: 'ended'; id: string }) => void;
const listeners: Listener[] = [];

/** Lets the realtime layer broadcast start/end without a circular import. */
export function onHotZoneChanged(listener: Listener): void {
  listeners.push(listener);
}
function notify(event: Parameters<Listener>[0]): void {
  for (const l of listeners) {
    try {
      l(event);
    } catch (err) {
      console.error('[HotZone] Listener failed:', (err as Error).message);
    }
  }
}

/** Objects whose location lies inside the circle. */
export function objectsInside(latitude: number, longitude: number, radiusMeters: number): HeistTarget[] {
  return targetService
    .getAllTargets()
    .filter((t) => calculateDistanceMeters(latitude, longitude, t.latitude, t.longitude) <= radiusMeters);
}

export function isInsideZone(target: HeistTarget, zone: HotZone): boolean {
  return calculateDistanceMeters(zone.latitude, zone.longitude, target.latitude, target.longitude) <= zone.radiusMeters;
}

export async function getActiveHotZone(): Promise<HotZone | null> {
  if (!isRedisReady()) return null;
  try {
    const raw = await redis.get(REDIS_KEYS.HOT_ZONE_ACTIVE);
    if (!raw) return null;
    const zone = JSON.parse(raw) as HotZone;
    return zone.endsAt > Date.now() ? zone : null;
  } catch {
    return null;
  }
}

// One end timer per process
let endTimer: NodeJS.Timeout | null = null;
function scheduleEnd(zone: HotZone): void {
  if (endTimer) clearTimeout(endTimer);
  endTimer = setTimeout(async () => {
    endTimer = null;
    // Only announce if this zone is still the current one (not replaced or ended early)
    const raw = isRedisReady() ? await redis.get(REDIS_KEYS.HOT_ZONE_ACTIVE).catch(() => null) : null;
    const current = raw ? (JSON.parse(raw) as HotZone) : null;
    if (!current || current.id === zone.id) {
      if (current) await redis.del(REDIS_KEYS.HOT_ZONE_ACTIVE).catch(() => {});
      console.log(`[HotZone] "${zone.name}" ended (time up).`);
      notify({ type: 'ended', id: zone.id });
    }
  }, Math.max(0, zone.endsAt - Date.now()) + 50);
}

// After a restart / Redis reconnect, re-arm the end timer for a zone that is still running
redis.on('ready', async () => {
  const zone = await getActiveHotZone();
  if (zone) scheduleEnd(zone);
});

export async function startHotZone(input: StartHotZoneInput): Promise<HotZone> {
  if (!isRedisReady()) throw new Error('Redis is required to start a Hot Zone.');

  const previous = await getActiveHotZone();
  const now = Date.now();
  const zone: HotZone = {
    id: `hotzone_${randomUUID()}`,
    name: input.name.trim(),
    latitude: input.latitude,
    longitude: input.longitude,
    radiusMeters: input.radiusMeters,
    multiplier: input.multiplier,
    startedAt: now,
    endsAt: now + input.minutes * 60_000,
    objectsInside: objectsInside(input.latitude, input.longitude, input.radiusMeters).length,
  };

  await redis.set(REDIS_KEYS.HOT_ZONE_ACTIVE, JSON.stringify(zone), 'PX', input.minutes * 60_000 + 60_000);
  if (previous) notify({ type: 'ended', id: previous.id });
  notify({ type: 'started', zone });
  scheduleEnd(zone);
  console.log(`[HotZone] "${zone.name}" started: ×${zone.multiplier}, ${zone.objectsInside} objects, ${input.minutes} min.`);
  return zone;
}

/** Ends the active zone now. Returns false if none was running. */
export async function endHotZone(): Promise<boolean> {
  const zone = await getActiveHotZone();
  if (!zone) return false;
  await redis.del(REDIS_KEYS.HOT_ZONE_ACTIVE);
  if (endTimer) clearTimeout(endTimer);
  endTimer = null;
  notify({ type: 'ended', id: zone.id });
  return true;
}

/** Multiplier this object earns from the active Hot Zone (1 if none or outside). */
export async function hotZoneMultiplierFor(target: HeistTarget): Promise<{ multiplier: number; zone: HotZone | null }> {
  const zone = await getActiveHotZone();
  if (!zone || !isInsideZone(target, zone)) return { multiplier: 1, zone: null };
  return { multiplier: zone.multiplier, zone };
}
