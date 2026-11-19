import { redis, isRedisReady } from '../db/redis.js';
import { calculateDistanceMeters } from '../utils/geo.js';

/**
 * Anti-teleport check for the positions phones report.
 *
 * Phones send their own GPS, so a script could send fake positions all over campus and map
 * every object from one room. Here each player has a distance budget: it refills at running
 * speed and every reported move spends it. A real player (walking, running, normal GPS
 * jitter) never runs out; a fake jump across campus does, and then the player's position on
 * the server is only moved towards the claimed spot at running speed. Faking a sweep of the
 * campus therefore takes as long as actually running it.
 */

/** Fastest believable movement (m/s): a fast run. */
const MAX_SPEED_MPS = 5;
/** Budget cap (m): covers GPS settling and occasional jumps of a real fix. */
const MAX_BUDGET_METERS = 200;
/** After this long without a report the track starts fresh (e.g. phone was off). */
const RESET_AFTER_MS = 20 * 60_000;
/** Fixes less precise than this (m) are ignored: phones often start with a rough position
 *  hundreds of metres off, which would otherwise make the real position look like a jump. */
const MAX_ACCURACY_METERS = 60;
/** One evaluated report per player per this interval, however many connections they open. */
const MIN_INTERVAL_MS = 1500;

interface Track {
  lat: number;
  lon: number;
  at: number;
  budget: number;
}

const memory = new Map<string, Track>();
const memoryLastCheck = new Map<string, number>();
const trackKey = (player: string) => `mirage:track:${player}`;
const gateKey = (player: string) => `mirage:trackgate:${player}`;

async function load(player: string): Promise<Track | null> {
  if (isRedisReady()) {
    try {
      const raw = await redis.get(trackKey(player));
      if (raw) return JSON.parse(raw) as Track;
      return memory.get(player) ?? null;
    } catch {
      // fall back to memory
    }
  }
  return memory.get(player) ?? null;
}

async function save(player: string, track: Track): Promise<void> {
  memory.set(player, track);
  if (memory.size > 20_000) {
    const cutoff = Date.now() - RESET_AFTER_MS;
    for (const [k, t] of memory) if (t.at < cutoff) memory.delete(k);
  }
  if (!isRedisReady()) return;
  try {
    await redis.set(trackKey(player), JSON.stringify(track), 'PX', RESET_AFTER_MS);
  } catch {
    // memory copy is enough for this process
  }
}

/** True if this player already had a report evaluated in the last MIN_INTERVAL_MS. */
async function tooSoon(player: string): Promise<boolean> {
  const now = Date.now();
  if (isRedisReady()) {
    try {
      const ok = await redis.set(gateKey(player), '1', 'PX', MIN_INTERVAL_MS, 'NX');
      return ok !== 'OK';
    } catch {
      // fall back to memory
    }
  }
  const last = memoryLastCheck.get(player) ?? 0;
  if (now - last < MIN_INTERVAL_MS) return true;
  memoryLastCheck.set(player, now);
  return false;
}

export type MovementVerdict = 'ok' | 'too_soon' | 'implausible' | 'rough_fix';

/**
 * Judges a reported position for `player` (team + email). 'ok' means it can be used;
 * 'implausible' means the player could not have got there that fast; 'too_soon' means
 * another report from this player was just evaluated; 'rough_fix' means the phone's own
 * accuracy is too poor to use (the track is not changed).
 */
export async function checkMovement(
  player: string,
  lat: number,
  lon: number,
  accuracyMeters?: number
): Promise<MovementVerdict> {
  if (accuracyMeters !== undefined && accuracyMeters > MAX_ACCURACY_METERS) return 'rough_fix';
  if (await tooSoon(player)) return 'too_soon';

  const now = Date.now();
  const last = await load(player);
  if (!last || now - last.at > RESET_AFTER_MS) {
    await save(player, { lat, lon, at: now, budget: MAX_BUDGET_METERS });
    return 'ok';
  }

  const budget = Math.min(MAX_BUDGET_METERS, last.budget + (MAX_SPEED_MPS * (now - last.at)) / 1000);
  const distance = calculateDistanceMeters(last.lat, last.lon, lat, lon);
  if (distance <= budget) {
    await save(player, { lat, lon, at: now, budget: budget - distance });
    return 'ok';
  }

  // Too far, too fast: move the server's idea of the player towards the claimed spot only as
  // far as the budget allows. A real phone whose first fix was off catches up within a minute
  // or two; a fake jump gains nothing.
  const f = budget / distance;
  await save(player, { lat: last.lat + (lat - last.lat) * f, lon: last.lon + (lon - last.lon) * f, at: now, budget: 0 });
  return 'implausible';
}
