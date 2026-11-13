/**
 * MIRAGE: THE HEIST - Clue chain rules
 *
 * Pure functions shared by the server and the client so both apply the same
 * rules:
 *  - Any uncollected object can be collected, not only clued ones.
 *  - Collecting an object marks the clue pointing at it (if any) as collected.
 *  - Every collection issues one new clue, unless the team already holds
 *    MAX_ACTIVE active clues.
 *  - New clues never point at a collected object, at an object the team already
 *    has a clue for, or at a rare object (rare objects are reached through
 *    cryptic clues / Rare Radar, not random issue).
 */
import type { HeistTarget, TeamClue } from './types/index.js';
import { GAME_CONSTANTS } from './constants/index.js';

export const MAX_ACTIVE_CLUES = GAME_CONSTANTS.CLUES.MAX_ACTIVE;

export function activeClues(clues: TeamClue[]): TeamClue[] {
  return clues.filter((c) => c.status === 'active');
}

/**
 * Picks a random object eligible for a new clue, or null when none remain.
 */
export function pickNewClueTarget(
  targets: HeistTarget[],
  collectedIds: string[],
  clues: TeamClue[],
  random: () => number = Math.random
): HeistTarget | null {
  const excluded = new Set<string>([...collectedIds, ...clues.map((c) => c.targetId)]);
  const pool = targets.filter((t) => !excluded.has(t.id) && t.rarity !== 'rare');
  if (pool.length === 0) return null;
  return pool[Math.floor(random() * pool.length)];
}

/**
 * Gives a team its first clue if it has never received one.
 * Returns the same array when nothing changes.
 */
export function ensureStartingClue(
  clues: TeamClue[],
  targets: HeistTarget[],
  collectedIds: string[],
  now: number = Date.now(),
  random: () => number = Math.random
): TeamClue[] {
  if (clues.length > 0) return clues;
  const target = pickNewClueTarget(targets, collectedIds, clues, random);
  if (!target) return clues;
  return [{ targetId: target.id, sourceTargetId: null, status: 'active', issuedAt: now }];
}

export interface CollectionClueOutcome {
  clues: TeamClue[];
  /** The collected object was the target of one of the team's active clues. */
  clueCompleted: boolean;
  /** Newly issued clue, or null if none was issued. */
  newClue: TeamClue | null;
  /** No clue was issued because the team is at MAX_ACTIVE_CLUES. */
  slotsFull: boolean;
}

/**
 * Applies the clue rules for a team collecting `targetId`.
 * `collectedIds` may or may not already include `targetId`.
 */
export function applyCollectionToClues(
  clues: TeamClue[],
  collectedIds: string[],
  targetId: string,
  targets: HeistTarget[],
  now: number = Date.now(),
  random: () => number = Math.random
): CollectionClueOutcome {
  let clueCompleted = false;
  const updated = clues.map((c) => {
    if (c.targetId === targetId && c.status === 'active') {
      clueCompleted = true;
      return { ...c, status: 'collected' as const, collectedAt: now };
    }
    return c;
  });

  if (activeClues(updated).length >= MAX_ACTIVE_CLUES) {
    return { clues: updated, clueCompleted, newClue: null, slotsFull: true };
  }

  const allCollected = collectedIds.includes(targetId) ? collectedIds : [...collectedIds, targetId];
  const target = pickNewClueTarget(targets, allCollected, updated, random);
  if (!target) {
    return { clues: updated, clueCompleted, newClue: null, slotsFull: false };
  }

  const newClue: TeamClue = {
    targetId: target.id,
    sourceTargetId: targetId,
    status: 'active',
    issuedAt: now,
  };
  return { clues: [...updated, newClue], clueCompleted, newClue, slotsFull: false };
}
