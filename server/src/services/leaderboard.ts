import type { Server } from 'socket.io';
import { GAME_CONSTANTS, LeaderboardEntry, LeaderboardSnapshot } from '@mirage/shared';
import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';
import { teamService } from './teamService.js';

const { LEADERBOARD_TOP_N, LEADERBOARD_INTERVAL_MS } = GAME_CONSTANTS.LIVE;
const RANKS_KEY = `${REDIS_KEYS.LEADERBOARD_LATEST}:ranks`;

/**
 * Leaderboard broadcasting built for thousands of players:
 *  - Collections only mark the leaderboard "dirty".
 *  - Every LEADERBOARD_INTERVAL_MS one process (Redis lock) recomputes it once,
 *    sends the top N to everyone and each team its own row in its team room.
 *  - The latest snapshot is kept in Redis so (re)connecting phones get it
 *    without a database query.
 * Without Redis it falls back to an in-process flag and cache.
 */

let localDirty = true;
let localSnapshot: LeaderboardSnapshot | null = null;
let localRanks = new Map<string, LeaderboardEntry>();

// In-memory fallback for leaderboard visibility when Redis is down
let visibleFallback = false;

export async function isLeaderboardVisible(): Promise<boolean> {
  if (isRedisReady()) {
    try {
      const val = await redis.get(REDIS_KEYS.LEADERBOARD_VISIBLE);
      return val === '1';
    } catch { /* fall through */ }
  }
  return visibleFallback;
}

export async function setLeaderboardVisible(visible: boolean): Promise<void> {
  visibleFallback = visible;
  if (isRedisReady()) {
    try {
      await redis.set(REDIS_KEYS.LEADERBOARD_VISIBLE, visible ? '1' : '0');
    } catch { /* ignore */ }
  }
}

export async function markLeaderboardDirty(): Promise<void> {
  localDirty = true;
  if (!isRedisReady()) return;
  try {
    await redis.set(REDIS_KEYS.LEADERBOARD_DIRTY, '1');
  } catch {
    // local flag still set
  }
}

function toSnapshot(entries: LeaderboardEntry[]): LeaderboardSnapshot {
  return { top: entries.slice(0, LEADERBOARD_TOP_N), totalTeams: entries.length, updatedAt: Date.now() };
}

async function claimRecompute(): Promise<boolean> {
  if (!isRedisReady()) {
    const dirty = localDirty;
    localDirty = false;
    return dirty;
  }
  try {
    // One process per interval does the work
    const lock = await redis.set(REDIS_KEYS.LEADERBOARD_LOCK, String(process.pid), 'PX', LEADERBOARD_INTERVAL_MS - 250, 'NX');
    if (lock !== 'OK') return false;
    const [[, dirty]] = (await redis.multi().get(REDIS_KEYS.LEADERBOARD_DIRTY).del(REDIS_KEYS.LEADERBOARD_DIRTY).exec()) as [
      [Error | null, string | null],
      unknown
    ];
    return dirty === '1' || localSnapshot === null;
  } catch {
    return false;
  }
}

async function recomputeAndBroadcast(io: Server): Promise<void> {
  const entries = await teamService.getLeaderboard();
  const snapshot = toSnapshot(entries);
  localSnapshot = snapshot;
  localRanks = new Map(entries.map((e) => [e.teamId, e]));

  if (isRedisReady()) {
    try {
      const tx = redis.multi().set(REDIS_KEYS.LEADERBOARD_LATEST, JSON.stringify(snapshot)).del(RANKS_KEY);
      if (entries.length) tx.hset(RANKS_KEY, Object.fromEntries(entries.map((e) => [e.teamId, JSON.stringify(e)])));
      await tx.exec();
    } catch {
      // local cache still updated
    }
  }

  io.emit('leaderboard:update', snapshot);
  for (const entry of entries) {
    io.to(`team:${entry.teamId}`).emit('leaderboard:rank', entry);
  }
}

export function startLeaderboardBroadcaster(io: Server): void {
  setInterval(async () => {
    try {
      if (await claimRecompute()) await recomputeAndBroadcast(io);
    } catch (err) {
      localDirty = true; // retry next tick
      console.error('[Leaderboard] Broadcast failed:', (err as Error).message);
    }
  }, LEADERBOARD_INTERVAL_MS);
}

/** Latest snapshot and the team's own row, without hitting Postgres when possible. */
export async function getLeaderboardFor(teamId: string): Promise<{ snapshot: LeaderboardSnapshot; self: LeaderboardEntry | null }> {
  if (isRedisReady()) {
    try {
      const [snap, self] = await Promise.all([redis.get(REDIS_KEYS.LEADERBOARD_LATEST), redis.hget(RANKS_KEY, teamId)]);
      if (snap) return { snapshot: JSON.parse(snap), self: self ? JSON.parse(self) : null };
    } catch {
      // fall through
    }
  }
  if (!localSnapshot) {
    const entries = await teamService.getLeaderboard();
    localSnapshot = toSnapshot(entries);
    localRanks = new Map(entries.map((e) => [e.teamId, e]));
  }
  return { snapshot: localSnapshot, self: localRanks.get(teamId) ?? null };
}
