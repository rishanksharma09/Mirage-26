import { randomUUID } from 'node:crypto';
import {
  GAME_CONSTANTS,
  SecurityAnswerResult,
  SecurityNearbyResult,
  SecurityScanEvent,
} from '@mirage/shared';
import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';
import { isWithinGeofence } from '../utils/geo.js';
import { isAnswerCorrect } from '@mirage/shared';
import { teamService } from './teamService.js';
import { markLeaderboardDirty } from './leaderboard.js';

export interface StoredSecurityScan extends SecurityScanEvent {
  answer: string;
}

export interface StartSecurityScanInput {
  latitude: number;
  longitude: number;
  locationName: string;
  radiusMeters: number;
  timeLimitMinutes: number;
  question: string;
  answer: string;
}

export function toPublicSecurityScan(scan: StoredSecurityScan): SecurityScanEvent {
  const { answer: _answer, ...publicScan } = scan;
  return publicScan;
}

async function getStoredScan(): Promise<StoredSecurityScan | null> {
  if (!isRedisReady()) return null;
  try {
    const raw = await redis.get(REDIS_KEYS.SECURITY_SCAN_ACTIVE);
    if (!raw) return null;
    const scan = JSON.parse(raw) as StoredSecurityScan;
    if (Date.now() >= scan.deadline) {
      await finalizeSecurityScan(scan);
      return null;
    }
    return scan;
  } catch {
    return null;
  }
}

export async function startSecurityScan(input: StartSecurityScanInput): Promise<StoredSecurityScan> {
  if (!isRedisReady()) throw new Error('Redis is required to start a security scan.');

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
    penaltyPoints: GAME_CONSTANTS.SECURITY_SCAN.PENALTY_POINTS,
    question: input.question.trim(),
    clearedTeamIds: [],
    answer: input.answer.trim(),
  };

  // Reset the per-scan flag before publishing the new Redis-backed event.
  await teamService.resetSecurityScanStatus();

  // The active scan is temporary and expires shortly after its deadline.
  await redis.set(
    REDIS_KEYS.SECURITY_SCAN_ACTIVE,
    JSON.stringify(scan),
    'PX',
    Math.max(1_000, input.timeLimitMinutes * 60_000 + 60_000)
  );

  // Ensure the penalty is applied even if every client stops sending GPS updates.
  setTimeout(async () => {
    const active = await getStoredScan();
    if (active?.id === scan.id) await finalizeSecurityScan(active);
  }, input.timeLimitMinutes * 60_000 + 50);

  return scan;
}

export async function getActiveSecurityScan(): Promise<StoredSecurityScan | null> {
  return getStoredScan();
}

export async function findNearbySecurityScan(
  latitude: number,
  longitude: number
): Promise<SecurityNearbyResult> {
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
  scanId: string,
  latitude: number,
  longitude: number,
  answer: string
): Promise<SecurityAnswerResult> {
  const scan = await getStoredScan();
  if (!scan || scan.id !== scanId) return { success: false, message: 'This security scan is no longer active.' };
  if (scan.clearedTeamIds.includes(teamId)) return { success: true, message: 'Your team is already cleared.' };

  const { inside, distanceMeters } = isWithinGeofence(
    latitude,
    longitude,
    scan.latitude,
    scan.longitude,
    scan.radiusMeters
  );
  if (!inside) return { success: false, message: `Out of range. You are ${distanceMeters}m from the security location.` };
  if (!isAnswerCorrect(scan.answer, answer)) return { success: false, message: 'Incorrect security answer. Try again.' };

  const updated = await teamService.clearSecurityScan(teamId);
  if (!updated) return { success: false, message: 'Team not found.' };

  scan.clearedTeamIds = [...new Set([...scan.clearedTeamIds, teamId])];
  await redis.set(
    REDIS_KEYS.SECURITY_SCAN_ACTIVE,
    JSON.stringify(scan),
    'PX',
    Math.max(1_000, scan.deadline - Date.now() + 60_000)
  );
  return { success: true, message: 'Security scan cleared. Your team is off the chopping block.', state: updated };
}

export async function finalizeSecurityScan(scan: StoredSecurityScan): Promise<void> {
  if (!isRedisReady()) return;
  const lock = await redis.set(REDIS_KEYS.SECURITY_SCAN_FINALIZED(scan.id), '1', 'EX', 86_400, 'NX');
  if (lock !== 'OK') return;

  await teamService.applySecurityScanPenalty(scan.clearedTeamIds, scan.penaltyPoints);
  await redis.del(REDIS_KEYS.SECURITY_SCAN_ACTIVE);
  await markLeaderboardDirty();
}
