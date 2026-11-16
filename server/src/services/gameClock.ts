import { GAME_CONSTANTS, GameClock, GameStatus } from '@mirage/shared';
import { query } from '../db/postgres.js';

/**
 * The official game clock.
 *
 *   not_started ──start──► running ──(endsAt passes | end now)──► ended
 *        ▲                                                        │
 *        └──────────────────────────── reset ─────────────────────┘
 *
 * Postgres (game_clock table, one row) is the source of truth, so a server restart keeps
 * the clock. It is cached in memory for the hot path (every collection checks it) and
 * re-read every few seconds so several server processes would stay in sync.
 */

interface ClockRow {
  status: GameStatus;
  startedAt: number | null;
  endsAt: number | null;
  durationMinutes: number;
}

let cache: ClockRow = {
  status: 'not_started',
  startedAt: null,
  endsAt: null,
  durationMinutes: GAME_CONSTANTS.TOTAL_DURATION_MINUTES,
};

type Listener = (clock: GameClock) => void;
const listeners: Listener[] = [];

/** Called whenever the clock changes (realtime layer broadcasts it). */
export function onGameClockChanged(listener: Listener): void {
  listeners.push(listener);
}

function notify(): void {
  const clock = getGameClock();
  for (const l of listeners) {
    try {
      l(clock);
    } catch (err) {
      console.error('[GameClock] Listener failed:', (err as Error).message);
    }
  }
}

function rowToClock(r: any): ClockRow {
  return {
    status: r.status,
    startedAt: r.started_at ? new Date(r.started_at).getTime() : null,
    endsAt: r.ends_at ? new Date(r.ends_at).getTime() : null,
    durationMinutes: r.duration_minutes,
  };
}

/** Current clock. A running game whose end time has passed counts as ended. */
export function getGameClock(): GameClock {
  const now = Date.now();
  const status: GameStatus = cache.status === 'running' && cache.endsAt !== null && now >= cache.endsAt ? 'ended' : cache.status;
  return { ...cache, status, serverTime: now };
}

export function isGameRunning(): boolean {
  return getGameClock().status === 'running';
}

// One timer fires exactly when the game ends: persist "ended" and announce it.
let endTimer: NodeJS.Timeout | null = null;
function scheduleEnd(): void {
  if (endTimer) clearTimeout(endTimer);
  endTimer = null;
  if (cache.status !== 'running' || cache.endsAt === null) return;
  // setTimeout can't wait more than ~24.8 days; re-arm if needed
  const delay = Math.min(cache.endsAt - Date.now(), 2 ** 31 - 1);
  endTimer = setTimeout(async () => {
    endTimer = null;
    if (cache.status === 'running' && cache.endsAt !== null && Date.now() >= cache.endsAt) {
      await save({ ...cache, status: 'ended' }).catch((err) => console.error('[GameClock] Auto-end failed:', err));
      console.log('[GameClock] Game ended (time up).');
      notify();
    } else {
      scheduleEnd();
    }
  }, Math.max(0, delay) + 50);
}

async function save(next: ClockRow): Promise<void> {
  await query(
    `UPDATE game_clock
     SET status = $1, started_at = to_timestamp($2 / 1000.0), ends_at = to_timestamp($3 / 1000.0),
         duration_minutes = $4, updated_at = NOW()
     WHERE id = 1`,
    [next.status, next.startedAt, next.endsAt, next.durationMinutes]
  );
  cache = next;
  scheduleEnd();
}

/** Loads the clock from Postgres (on startup, then every few seconds). */
export async function loadGameClock(): Promise<void> {
  try {
    const res = await query(`SELECT * FROM game_clock WHERE id = 1`);
    if (!res.rows[0]) return;
    const loaded = rowToClock(res.rows[0]);
    const changed =
      loaded.status !== cache.status || loaded.endsAt !== cache.endsAt || loaded.startedAt !== cache.startedAt;
    cache = loaded;
    if (changed) {
      scheduleEnd();
      notify();
    }
  } catch (err) {
    console.warn('[GameClock] Could not load clock:', (err as Error).message);
  }
}

let refreshTimer: NodeJS.Timeout | null = null;
export async function initGameClock(): Promise<void> {
  await loadGameClock();
  const c = getGameClock();
  console.log(`[GameClock] ${c.status}${c.endsAt ? `, ends ${new Date(c.endsAt).toISOString()}` : ''}`);
  if (!refreshTimer) refreshTimer = setInterval(loadGameClock, 5000);
}

export class GameClockError extends Error {}

/** Starts the game now for `durationMinutes`. */
export async function startGame(durationMinutes: number): Promise<GameClock> {
  if (getGameClock().status === 'running') throw new GameClockError('The game is already running.');
  const now = Date.now();
  await save({ status: 'running', startedAt: now, endsAt: now + durationMinutes * 60_000, durationMinutes });
  notify();
  return getGameClock();
}

/** Adds (or with a negative value, removes) minutes from a running game. */
export async function extendGame(minutes: number): Promise<GameClock> {
  const clock = getGameClock();
  if (clock.status !== 'running' || clock.endsAt === null || clock.startedAt === null) {
    throw new GameClockError('The game is not running.');
  }
  const endsAt = Math.max(Date.now() + 60_000, clock.endsAt + minutes * 60_000); // never less than 1 min left
  await save({
    status: 'running',
    startedAt: clock.startedAt,
    endsAt,
    durationMinutes: Math.round((endsAt - clock.startedAt) / 60_000),
  });
  notify();
  return getGameClock();
}

/** Ends the game immediately. */
export async function endGame(): Promise<GameClock> {
  const clock = getGameClock();
  if (clock.status !== 'running') throw new GameClockError('The game is not running.');
  await save({ ...cache, status: 'ended', endsAt: Date.now() });
  notify();
  return getGameClock();
}

/** Back to "not started" (for testing / rehearsals). Scores and collections are NOT touched. */
export async function resetGame(): Promise<GameClock> {
  await save({ status: 'not_started', startedAt: null, endsAt: null, durationMinutes: cache.durationMinutes });
  notify();
  return getGameClock();
}
