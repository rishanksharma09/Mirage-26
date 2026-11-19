import { randomUUID } from 'node:crypto';
import {
  SecurityAnswerResult,
  SecurityNearbyResult,
  SecurityScanEvent,
  isAnswerCorrect,
} from '@mirage/shared';
import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';
import { isWithinGeofence } from '../utils/geo.js';
import { inRangeForAnswer, wasRecentlySighted } from './sightings.js';
import { devToolsEnabled } from './authService.js';
import { teamService } from './teamService.js';
import { markLeaderboardDirty } from './leaderboard.js';
import { secondsUntilUnlocked, recordWrongAnswer } from './answerLimiter.js';

/**
 * Security scan lifecycle
 *
 *   start (admin) ──► active in Redis ──► deadline ──► finalize: penalty + "security:ended"
 *
 * Source of truth for "who cleared it" is Postgres (teams.security_scan_cleared),
 * set atomically per team when its answer is accepted. Redis only holds the scan
 * itself (location, deadline, question, answer).
 */

export interface StoredSecurityScan extends SecurityScanEvent {
  answer: string;
}

export interface StartSecurityScanInput {
  latitude: number;
  longitude: number;
  locationName: string;
  radiusMeters: number;
  timeLimitMinutes: number;
  /** Points taken from every team that hasn't cleared the scan by the deadline. */
  penaltyPoints: number;
  question: string;
  answer: string;
}

export class SecurityScanConflictError extends Error {}

/** Keep the scan record well past its deadline so a restarted server can still finalize it. */
const RETENTION_AFTER_DEADLINE_MS = 6 * 60 * 60 * 1000;

type FinalizedListener = (scan: SecurityScanEvent, penalizedTeamIds: string[]) => void | Promise<void>;
const finalizedListeners: FinalizedListener[] = [];

/** Lets the realtime layer announce the end of a scan without a circular import. */
export function onSecurityScanFinalized(listener: FinalizedListener): void {
  finalizedListeners.push(listener);
}

export function toPublicSecurityScan(scan: StoredSecurityScan): SecurityScanEvent {
  const { answer: _answer, ...publicScan } = scan;
  return publicScan;
}

async function readStoredScan(): Promise<StoredSecurityScan | null> {
  if (!isRedisReady()) return null;
  try {
    const raw = await redis.get(REDIS_KEYS.SECURITY_SCAN_ACTIVE);
    return raw ? (JSON.parse(raw) as StoredSecurityScan) : null;
  } catch {
    return null;
  }
}

/** The running scan, or null. A scan found past its deadline is finalized on the spot. */
async function getStoredScan(): Promise<StoredSecurityScan | null> {
  const scan = await readStoredScan();
  if (!scan) return null;
  if (Date.now() >= scan.deadline) {
    await finalizeSecurityScan(scan);
    return null;
  }
  return scan;
}

// One deadline timer per process; finalize itself is guarded by a Redis lock.
let deadlineTimer: NodeJS.Timeout | null = null;

function scheduleFinalize(scan: StoredSecurityScan): void {
  if (deadlineTimer) clearTimeout(deadlineTimer);
  deadlineTimer = setTimeout(async () => {
    deadlineTimer = null;
    const current = await readStoredScan();
    if (current?.id === scan.id) await finalizeSecurityScan(current);
  }, Math.max(0, scan.deadline - Date.now()) + 50);
}

/**
 * After a server restart (or Redis reconnect), pick up a scan that is still in Redis:
 * finalize it if its deadline passed while we were down, otherwise re-arm the timer.
 */
async function resumeSecurityScan(): Promise<void> {
  const scan = await readStoredScan();
  if (!scan) return;
  if (Date.now() >= scan.deadline) await finalizeSecurityScan(scan);
  else scheduleFinalize(scan);
}
redis.on('ready', () => {
  void resumeSecurityScan();
});

export async function startSecurityScan(input: StartSecurityScanInput): Promise<StoredSecurityScan> {
  if (!isRedisReady()) throw new Error('Redis is required to start a security scan.');

  // Only one scan at a time: starting another would silently skip the first one's penalty.
  const running = await getStoredScan();
  if (running) {
    throw new SecurityScanConflictError(
      `A security scan at ${running.designatedLocationName} is still running until ${new Date(running.deadline).toISOString()}.`
    );
  }

  const now = Date.now();
  const scan: StoredSecurityScan = {
    id: `security_${randomUUID()}`,
    active: true,
    designatedLocationName: input.locationName.trim(),
    latitude: input.latitude,
    longitude: input.longitude,
    radiusMeters: input.radiusMeters,
    startedAt: now,
    deadline: now + input.timeLimitMinutes * 60_000,
    reportingWindowMinutes: input.timeLimitMinutes,
    penaltyPoints: input.penaltyPoints,
    question: input.question.trim(),
    answer: input.answer.trim(),
  };

  // Every team starts the new scan uncleared (Postgres is the record of who clears it).
  await teamService.resetSecurityScanStatus();
  await redis.set(
    REDIS_KEYS.SECURITY_SCAN_ACTIVE,
    JSON.stringify(scan),
    'PX',
    input.timeLimitMinutes * 60_000 + RETENTION_AFTER_DEADLINE_MS
  );
  scheduleFinalize(scan);
  return scan;
}

export async function getActiveSecurityScan(): Promise<StoredSecurityScan | null> {
  return getStoredScan();
}

export async function findNearbySecurityScan(latitude: number, longitude: number): Promise<SecurityNearbyResult> {
  const scan = await getStoredScan();
  if (!scan) return { scan: null, distanceMeters: null };
  const distance = isWithinGeofence(latitude, longitude, scan.latitude, scan.longitude, scan.radiusMeters);
  return {
    scan: distance.inside ? toPublicSecurityScan(scan) : null,
    distanceMeters: distance.inside ? distance.distanceMeters : null,
  };
}

export async function answerSecurityScan(
  teamId: string,
  email: string,
  scanId: string,
  latitude: number,
  longitude: number,
  answer: string
): Promise<SecurityAnswerResult> {
  const scan = await getStoredScan();
  if (!scan || scan.id !== scanId) return { success: false, message: 'This security scan is no longer active.' };

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { success: false, message: 'Waiting for GPS. Make sure location access is allowed.' };
  }
  // The scanner must have been shown in this team's camera first (local test mode excepted)
  if (!devToolsEnabled() && !(await wasRecentlySighted(teamId, `security:${scan.id}`))) {
    return { success: false, message: 'Find the security scanner with your camera first.' };
  }
  const { distanceMeters } = isWithinGeofence(latitude, longitude, scan.latitude, scan.longitude, scan.radiusMeters);
  // A little outside the area is fine if the camera just showed this team the scanner (GPS drift)
  const range = await inRangeForAnswer(teamId, `security:${scan.id}`, distanceMeters, scan.radiusMeters);
  if (!range.ok) return { success: false, message: `Out of range. You are ${distanceMeters}m from the security location.` };

  // Scans without a question are a presence check: being inside the area (verified above)
  // and tapping the scanner is enough. Scans with a question also need the right answer.
  const needsAnswer = !!scan.answer;
  const limiterKey = `security:${scan.id}`;
  const waitSeconds = needsAnswer ? await secondsUntilUnlocked(teamId, limiterKey) : 0;
  if (waitSeconds > 0) return { success: false, message: `Too many wrong answers. Try again in ${waitSeconds}s.` };

  if (needsAnswer && !isAnswerCorrect(scan.answer, answer)) {
    const remaining = await recordWrongAnswer(teamId, limiterKey);
    return {
      success: false,
      message:
        remaining === 0
          ? 'Incorrect security answer. Too many attempts: locked for a minute.'
          : 'Incorrect security answer. Try again.',
    };
  }

  // Record this member; the team is cleared (the flag the penalty reads) once enough members are in.
  const result = await teamService.checkInSecurityScan(teamId, email);
  if (!result) return { success: false, message: 'Team not found.' };
  const { securityScanCheckins, securityScanRequired, securityScanCleared } = result.state.team;
  const progress = `${Math.min(securityScanCheckins.length, securityScanRequired)}/${securityScanRequired}`;
  const left = securityScanRequired - securityScanCheckins.length;
  const message = securityScanCleared
    ? `Crew scanned ${progress}. Your team is cleared.`
    : `${result.alreadyScanned ? 'You were already scanned' : 'You are scanned'} (${progress}). ${left} more crew member${
        left === 1 ? '' : 's'
      } must scan before the deadline.`;
  return { success: true, message, state: result.state };
}

/**
 * Applies the penalty to every team whose Postgres flag is still uncleared, once per scan
 * (Redis lock), then notifies listeners. If the penalty fails, the lock is released so
 * the next attempt (timer, restart or read) retries it.
 */
export async function finalizeSecurityScan(scan: StoredSecurityScan): Promise<void> {
  if (!isRedisReady()) return;
  const lockKey = REDIS_KEYS.SECURITY_SCAN_FINALIZED(scan.id);
  const lock = await redis.set(lockKey, '1', 'EX', 86_400, 'NX');
  if (lock !== 'OK') return;

  let penalizedTeamIds: string[];
  try {
    penalizedTeamIds = await teamService.applySecurityScanPenalty(
      scan.penaltyPoints,
      `Security scan penalty: did not clear the check at ${scan.designatedLocationName}`
    );
  } catch (err) {
    await redis.del(lockKey).catch(() => {});
    console.error('[SecurityScan] Penalty failed, will retry:', (err as Error).message);
    return;
  }

  await redis.del(REDIS_KEYS.SECURITY_SCAN_ACTIVE).catch(() => {});
  await markLeaderboardDirty();
  console.log(`[SecurityScan] ${scan.id} finalized: ${penalizedTeamIds.length} team(s) penalized ${scan.penaltyPoints}.`);

  const publicScan = { ...toPublicSecurityScan(scan), active: false };
  for (const listener of finalizedListeners) {
    try {
      await listener(publicScan, penalizedTeamIds);
    } catch (err) {
      console.error('[SecurityScan] Finalized listener failed:', (err as Error).message);
    }
  }
}
