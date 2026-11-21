import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  Team,
  TeamClue,
  ClueHint,
  TeamState,
  TeamMember,
  CollectionEntry,
  HeistTarget,
  CollectionResult,
  LeaderboardEntry,
  GAME_CONSTANTS,
  ActivePowerUp,
  applyCollectionToClues,
  ensureStartingClue,
  isAnswerCorrect,
} from '@mirage/shared';
import { pool, query } from '../db/postgres.js';
import { targetService } from './targetService.js';
import { isWithinGeofence } from '../utils/geo.js';
import { inRangeForAnswer, wasRecentlySighted, SIGHTING_GRACE_METERS } from './sightings.js';
import { devToolsEnabled } from './authService.js';
import { setCollected } from './collectedCache.js';
import { secondsUntilUnlocked, recordWrongAnswer } from './answerLimiter.js';
import { getGameClock } from './gameClock.js';
import { getActiveGlobalPowerUp, getGlobalScoreMultiplier } from './globalPowerUp.js';
import { hotZoneMultiplierFor } from './hotZone.js';

/** Target without its answer: sent only once a player is at the object or has collected it. */
export function toPublicTarget(target: HeistTarget): HeistTarget {
  return { ...target, answer: '' };
}

/**
 * What a clue reveals before the object is found: the hint only. Before the game starts
 * even the hint is withheld, so teams can't head to locations early.
 */
function toClueHint(targetId: string): ClueHint | null {
  const t = targetService.getTargetById(targetId);
  if (!t) return null;
  const hidden = getGameClock().status === 'not_started';
  return { targetId: t.id, hint: hidden ? '' : t.hint || '', rarity: t.rarity, points: t.points, modelName: t.model?.name || '' };
}

type Queryable = Pick<PoolClient, 'query'>;
type CollectionRow = { targetId: string; points: number; collectedAt: number };

function buildState(team: Team, collectionRows: CollectionRow[], members: TeamMember[]): TeamState {
  const publicTarget = (id: string) => {
    const t = targetService.getTargetById(id);
    return t ? toPublicTarget(t) : null;
  };
  const clueHints = team.clues.map((c) => toClueHint(c.targetId)).filter((h): h is ClueHint => !!h);
  const collections: CollectionEntry[] = collectionRows.flatMap((c) => {
    const target = publicTarget(c.targetId);
    return target ? [{ ...c, target }] : [];
  });
  return { team, clueHints, collections, members, totalTargets: targetService.getAllTargets().length };
}

function rowToTeam(row: any, collectedIds: string[], clues: TeamClue[], activePowerUp: ActivePowerUp | null): Team {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    score: row.score,
    collectedTargetIds: collectedIds,
    clues,
    activePowerUp,
    securityScanCleared: row.security_scan_cleared,
    securityScanCheckins: [],
    securityScanRequired: GAME_CONSTANTS.SECURITY_SCAN.REQUIRED_MEMBERS,
  };
}

/** Members needed to clear a scan: 2, or fewer for a smaller team (dev teams have no members: 1). */
function requiredScanMembers(memberCount: number): number {
  return Math.max(1, Math.min(GAME_CONSTANTS.SECURITY_SCAN.REQUIRED_MEMBERS, memberCount));
}

async function loadScanCheckins(db: Queryable, teamId: string): Promise<string[]> {
  const res = await db.query(
    `SELECT email FROM security_scan_checkins WHERE team_id = $1 ORDER BY checked_in_at`,
    [teamId]
  );
  return res.rows.map((r: any) => r.email as string);
}

async function loadCollections(db: Queryable, teamId: string): Promise<CollectionRow[]> {
  const res = await db.query(
    `SELECT target_id, points_awarded, collected_at FROM collections WHERE team_id = $1 ORDER BY collected_at, id`,
    [teamId]
  );
  return res.rows.map((r: any) => ({
    targetId: r.target_id,
    points: r.points_awarded,
    collectedAt: new Date(r.collected_at).getTime(),
  }));
}

async function loadClues(db: Queryable, teamId: string): Promise<TeamClue[]> {
  const res = await db.query(
    `SELECT target_id, source_target_id, status, issued_at, collected_at
     FROM team_clues WHERE team_id = $1 ORDER BY issued_at, id`,
    [teamId]
  );
  return res.rows.map((r: any) => ({
    targetId: r.target_id,
    sourceTargetId: r.source_target_id,
    status: r.status,
    issuedAt: new Date(r.issued_at).getTime(),
    collectedAt: r.collected_at ? new Date(r.collected_at).getTime() : undefined,
  }));
}

/** Registered members from the imported portal data (empty for dev teams). */
async function loadMembers(db: Queryable, teamId: string): Promise<TeamMember[]> {
  const res = await db.query(
    `SELECT ur.email, (ur.user_id = tr.leader_user_id) AS is_leader
     FROM portal_user_registrations ur
     JOIN portal_team_registrations tr ON tr.id = ur.team_id
     WHERE ur.team_id = $1
     ORDER BY is_leader DESC, ur.email`,
    [teamId]
  );
  return res.rows.map((r: any) => ({ email: r.email, isLeader: !!r.is_leader }));
}

async function insertClue(db: Queryable, teamId: string, clue: TeamClue): Promise<void> {
  await db.query(
    `INSERT INTO team_clues (team_id, target_id, source_target_id, status, issued_at)
     VALUES ($1, $2, $3, 'active', to_timestamp($4 / 1000.0))
     ON CONFLICT (team_id, target_id) DO NOTHING`,
    [teamId, clue.targetId, clue.sourceTargetId, clue.issuedAt]
  );
}

async function loadState(db: Queryable, teamRow: any, clues?: TeamClue[]): Promise<TeamState> {
  const collections = await loadCollections(db, teamRow.id);
  const teamClues = clues ?? (await loadClues(db, teamRow.id));
  const members = await loadMembers(db, teamRow.id);
  const activePowerUp = await getActiveGlobalPowerUp();
  const team = rowToTeam(teamRow, collections.map((c) => c.targetId), teamClues, activePowerUp);
  team.securityScanCheckins = await loadScanCheckins(db, teamRow.id);
  team.securityScanRequired = requiredScanMembers(members.length);
  return buildState(team, collections, members);
}

/** Runs `fn` inside a Postgres transaction (BEGIN … COMMIT, ROLLBACK on error). */
async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Loads a team's state and issues its starting clue on first entry.
 * Caller must hold the team row lock (SELECT ... FOR UPDATE) inside a transaction,
 * so two members entering at once can't each issue a starting clue.
 */
async function loadWithStartingClue(client: PoolClient, teamRow: any): Promise<TeamState> {
  const collections = await loadCollections(client, teamRow.id);
  const existing = await loadClues(client, teamRow.id);
  const clues = ensureStartingClue(
    existing,
    targetService.getAllTargets(),
    collections.map((c) => c.targetId)
  );
  if (clues !== existing) {
    await insertClue(client, teamRow.id, clues[0]);
  }
  return loadState(client, teamRow, clues);
}

class TeamService {
  /** Resets the per-event scan flag when an admin starts a new scan. */
  /**
   * Resets every team's progress in one transaction: score 0, no collections, no clues,
   * no score adjustments, scan status cleared, then a fresh starting clue for each team.
   * Teams, members and registrations are kept. Returns the ids of the teams reset.
   */
  public async resetAllProgress(): Promise<string[]> {
    return withTransaction(async (client) => {
      // Lock all team rows so no collection can slip in half-way through the reset
      const teams = await client.query(`SELECT id FROM teams ORDER BY id FOR UPDATE`);
      await client.query(`DELETE FROM collections`);
      await client.query(`DELETE FROM team_clues`);
      await client.query(`DELETE FROM score_adjustments`);
      await client.query(`DELETE FROM security_scan_checkins`);
      await client.query(
        `UPDATE teams SET score = 0, score_reached_at = NULL, security_scan_cleared = FALSE, last_active_at = NOW()`
      );
      const allTargets = targetService.getAllTargets();
      for (const row of teams.rows) {
        const [startingClue] = ensureStartingClue([], allTargets, []);
        if (startingClue) await insertClue(client, row.id, startingClue);
      }
      return teams.rows.map((r: any) => r.id as string);
    });
  }

  /** A new scan starts: every team uncleared, nobody scanned yet. */
  public async resetSecurityScanStatus(): Promise<void> {
    await withTransaction(async (client) => {
      await client.query(`DELETE FROM security_scan_checkins`);
      await client.query(`UPDATE teams SET security_scan_cleared = FALSE`);
    });
  }

  /**
   * Records that one crew member was scanned (after the server validated location and answer).
   * The team is cleared once securityScanRequired different members have been scanned.
   * The team row is locked so two members scanning at the same moment are both counted.
   */
  public async checkInSecurityScan(
    teamId: string,
    email: string
  ): Promise<{ state: TeamState; alreadyScanned: boolean; justCleared: boolean } | null> {
    return withTransaction(async (client) => {
      const teamRes = await client.query(`SELECT * FROM teams WHERE id = $1 FOR UPDATE`, [teamId]);
      if (!teamRes.rows[0]) return null;
      const inserted = await client.query(
        `INSERT INTO security_scan_checkins (team_id, email) VALUES ($1, $2)
         ON CONFLICT (team_id, email) DO NOTHING RETURNING email`,
        [teamId, email.toLowerCase()]
      );
      const alreadyScanned = inserted.rowCount === 0;
      const scanned = (await loadScanCheckins(client, teamId)).length;
      const required = requiredScanMembers((await loadMembers(client, teamId)).length);

      let row = teamRes.rows[0];
      let justCleared = false;
      if (!row.security_scan_cleared && scanned >= required) {
        const updated = await client.query(
          `UPDATE teams SET security_scan_cleared = TRUE, last_active_at = NOW() WHERE id = $1 RETURNING *`,
          [teamId]
        );
        row = updated.rows[0];
        justCleared = true;
      }
      return { state: await loadState(client, row), alreadyScanned, justCleared };
    });
  }

  /**
   * Penalises every team that has not cleared the current scan. The per-team
   * security_scan_cleared flag is the source of truth (set atomically on a correct
   * answer), so concurrent clears can never be lost. Each penalty is written to the
   * score_adjustments audit log in the same statement. Returns the penalised team ids.
   */
  public async applySecurityScanPenalty(penaltyPoints: number, reason: string): Promise<string[]> {
    const res = await query(
      `WITH penalized AS (
         UPDATE teams
         SET score = score - $1
         WHERE security_scan_cleared = FALSE
         RETURNING id, score
       )
       INSERT INTO score_adjustments (team_id, delta, score_after, reason)
       SELECT id, -$1::int, score, $2 FROM penalized
       RETURNING team_id`,
      [penaltyPoints, reason]
    );
    return res.rows.map((r: any) => r.team_id);
  }

  /**
   * Enters the game as a team imported from the registration portal.
   * Creates the game team on its first member's login; later members join it.
   */
  public async enterPortalTeam(portal: { teamId: string; teamName: string; inviteCode: string }): Promise<TeamState> {
    return withTransaction(async (client) => {
      await client.query(
        `INSERT INTO teams (id, name, code, last_active_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, last_active_at = NOW()`,
        [portal.teamId, portal.teamName.slice(0, 128), (portal.inviteCode || portal.teamId).slice(0, 32)]
      );
      const res = await client.query(`SELECT * FROM teams WHERE id = $1 FOR UPDATE`, [portal.teamId]);
      return loadWithStartingClue(client, res.rows[0]);
    });
  }

  /**
   * DEV ONLY (ALLOW_DEV_LOGIN=true): enter a test team by code, creating it on first use
   * (named `teamName`, or the code itself). Issues the starting clue the first time.
   */
  public async login(code: string, teamName?: string): Promise<TeamState> {
    const normalizedCode = code.trim().toUpperCase().slice(0, 32);
    return withTransaction(async (client) => {
      let res = await client.query(`SELECT * FROM teams WHERE UPPER(code) = $1 FOR UPDATE`, [normalizedCode]);
      if (!res.rows[0]) {
        res = await client.query(
          `INSERT INTO teams (id, name, code, last_active_at)
           VALUES ($1, $2, $3, NOW())
           RETURNING *`,
          [`team_${randomUUID()}`, (teamName?.trim() || normalizedCode).slice(0, 128), normalizedCode]
        );
      }
      return loadWithStartingClue(client, res.rows[0]);
    });
  }

  public async getTeamState(teamId: string): Promise<TeamState | null> {
    const res = await query(`SELECT * FROM teams WHERE id = $1`, [teamId]);
    return res.rows.length > 0 ? loadState(pool, res.rows[0]) : null;
  }

  /**
   * Permanently deletes a team from the game: removes it from `teams` table
   * (cascading all collections, clues, adjustments, and checkins), and removes any
   * linked registrations in portal tables.
   */
  public async deleteTeam(teamId: string): Promise<boolean> {
    return withTransaction(async (client) => {
      const teamRes = await client.query(`SELECT id, name, code FROM teams WHERE id = $1`, [teamId]);
      const team = teamRes.rows[0];

      const delTeams = await client.query(`DELETE FROM teams WHERE id = $1`, [teamId]);

      if (team) {
        await client.query(`DELETE FROM portal_user_registrations WHERE team_id = $1`, [teamId]);
        await client.query(
          `DELETE FROM portal_team_registrations WHERE id = $1 OR LOWER(team_name) = LOWER($2) OR UPPER(invite_code) = UPPER($3)`,
          [teamId, team.name, team.code]
        );
      } else {
        await client.query(`DELETE FROM portal_user_registrations WHERE team_id = $1`, [teamId]);
        await client.query(`DELETE FROM portal_team_registrations WHERE id = $1`, [teamId]);
      }

      return (delTeams.rowCount ?? 0) > 0 || !!team;
    });
  }

  /** Compact operational view used by the admin dashboard. */
  public async getAdminTeamStatuses(): Promise<Array<Record<string, unknown>>> {
    const res = await query(
      // Separate counts per table (joining all three at once multiplies rows per team)
      `SELECT t.id, t.name, t.code, t.score, t.security_scan_cleared,
              (SELECT COUNT(*) FROM security_scan_checkins sc WHERE sc.team_id = t.id)::int AS scan_checkins,
              t.last_active_at, t.created_at,
              (SELECT COUNT(*) FROM collections c WHERE c.team_id = t.id)::int AS objects_collected,
              (SELECT COUNT(*) FROM team_clues tc WHERE tc.team_id = t.id AND tc.status = 'active')::int AS active_clues,
              (SELECT COUNT(*) FROM portal_user_registrations ur WHERE ur.team_id = t.id)::int AS registered_members
       FROM teams t
       ORDER BY t.score DESC, t.last_active_at DESC NULLS LAST, t.name ASC`
    );

    const activePowerUp = await getActiveGlobalPowerUp();
    return res.rows.map((row: any) => ({
      teamId: row.id,
      name: row.name,
      code: row.code,
      score: row.score,
      securityScanCleared: row.security_scan_cleared,
      securityScanCheckins: row.scan_checkins,
      securityScanRequired: requiredScanMembers(row.registered_members),
      lastActiveAt: row.last_active_at ? new Date(row.last_active_at).getTime() : null,
      createdAt: row.created_at ? new Date(row.created_at).getTime() : null,
      objectsCollected: row.objects_collected,
      activeClues: row.active_clues,
      registeredMembers: row.registered_members,
      activePowerUp,
    }));
  }

  /** Applies a manual score delta and records who/why it was changed by. */
  public async adjustScore(
    teamId: string,
    delta: number,
    reason: string
  ): Promise<{ state: TeamState; adjustment: Record<string, unknown> } | null> {
    return withTransaction(async (client) => {
      const updated = await client.query(
        `UPDATE teams
         SET score = score + $1, score_reached_at = NOW(), last_active_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [delta, teamId]
      );
      if (!updated.rows[0]) return null;

      const adjustment = await client.query(
        `INSERT INTO score_adjustments (team_id, delta, score_after, reason)
         VALUES ($1, $2, $3, $4)
         RETURNING id, team_id, delta, score_after, reason, adjusted_at`,
        [teamId, delta, updated.rows[0].score, reason]
      );
      return {
        state: await loadState(client, updated.rows[0]),
        adjustment: {
          id: adjustment.rows[0].id,
          teamId: adjustment.rows[0].team_id,
          delta: adjustment.rows[0].delta,
          scoreAfter: adjustment.rows[0].score_after,
          reason: adjustment.rows[0].reason,
          adjustedAt: new Date(adjustment.rows[0].adjusted_at).getTime(),
        },
      };
    });
  }

  public async getScoreAdjustments(teamId: string): Promise<Array<Record<string, unknown>>> {
    const res = await query(
      `SELECT id, team_id, delta, score_after, reason, adjusted_at
       FROM score_adjustments WHERE team_id = $1 ORDER BY adjusted_at DESC, id DESC`,
      [teamId]
    );
    return res.rows.map((row: any) => ({
      id: row.id,
      teamId: row.team_id,
      delta: row.delta,
      scoreAfter: row.score_after,
      reason: row.reason,
      adjustedAt: new Date(row.adjusted_at).getTime(),
    }));
  }

  /** Teams that have entered the game, highest score first. */
  public async getLeaderboard(): Promise<LeaderboardEntry[]> {
    const rareIds = new Set(targetService.getAllTargets().filter((t) => t.rarity === 'rare').map((t) => t.id));
    const res = await query(
      `SELECT t.id, t.name, t.score, t.score_reached_at, t.security_scan_cleared,
              COALESCE(array_agg(c.target_id) FILTER (WHERE c.target_id IS NOT NULL), '{}') AS ids
       FROM teams t
       LEFT JOIN collections c ON c.team_id = t.id
       WHERE (
         NOT EXISTS (SELECT 1 FROM portal_team_registrations)
         OR EXISTS (
           SELECT 1 FROM portal_team_registrations ptr
           WHERE ptr.id = t.id OR LOWER(ptr.team_name) = LOWER(t.name) OR UPPER(ptr.invite_code) = UPPER(t.code)
         )
       )
       GROUP BY t.id
       ORDER BY t.score DESC, t.score_reached_at ASC NULLS LAST, t.name`
    );

    return res.rows.map((r: any, i: number) => ({
      rank: i + 1,
      teamId: r.id,
      teamName: r.name,
      score: r.score,
      scoreReachedAt: r.score_reached_at ? new Date(r.score_reached_at).getTime() : null,
      objectsCollectedCount: r.ids.length,
      rareObjectsCount: (r.ids as string[]).filter((id) => rareIds.has(id)).length,
      securityScanCleared: r.security_scan_cleared,
    }));
  }

  /**
   * Validates geofence + answer for ANY uncollected object (not only clued ones),
   * awards points, completes the matching clue and issues a new clue
   * (up to MAX_ACTIVE_CLUES active).
   */
  public async collectTarget(
    teamId: string,
    targetId: string,
    userLat: number,
    userLon: number,
    userAnswer?: string,
    accuracyMeters?: number
  ): Promise<CollectionResult> {
    const target = targetService.getTargetById(targetId);
    if (!target) return { success: false, message: 'Target does not exist.' };

    // 0. Only while the game is running
    const clock = getGameClock();
    if (clock.status !== 'running') {
      return {
        success: false,
        message: clock.status === 'not_started' ? "The game hasn't started yet." : 'The game is over. No more collections.',
      };
    }

    // 1. GPS quality: a very rough fix could place the player anywhere. Skipped when the
    //    team's camera was just shown this object (it already proved they were in range).
    const sightedRecently = await wasRecentlySighted(teamId, targetId);
    // The object must have been shown in this team's camera first (local test mode excepted)
    if (!sightedRecently && !devToolsEnabled()) {
      return { success: false, message: 'Find the object with your camera first, then answer its question.' };
    }
    const maxAccuracy = GAME_CONSTANTS.GEOFENCE.MAX_ALLOWABLE_ACCURACY_METERS;
    if (!sightedRecently && typeof accuracyMeters === 'number' && accuracyMeters > maxAccuracy) {
      return {
        success: false,
        message: `GPS signal too weak (±${Math.round(accuracyMeters)}m). Move into the open and try again.`,
      };
    }

    // 2. Check Geofence: inside the radius, or a little outside it if the camera just showed
    //    the object (GPS drift while the player turned around and typed the answer)
    const { distanceMeters } = isWithinGeofence(userLat, userLon, target.latitude, target.longitude, target.radiusMeters);
    const range = await inRangeForAnswer(teamId, targetId, distanceMeters, target.radiusMeters);
    if (!range.ok) {
      return {
        success: false,
        message: range.sighted
          ? `You moved too far from the object (${distanceMeters}m). Walk back within ${
              target.radiusMeters + SIGHTING_GRACE_METERS
            }m and answer again.`
          : `Out of range. You are ${distanceMeters}m from the object (required within ${target.radiusMeters}m).`,
      };
    }

    // 3. Check Answer (with a limit on wrong guesses per object)
    const waitSeconds = await secondsUntilUnlocked(teamId, targetId);
    if (waitSeconds > 0) {
      return {
        success: false,
        message: `Too many wrong answers. Try this object again in ${waitSeconds}s.`,
      };
    }
    if (!isAnswerCorrect(target.answer, userAnswer || '')) {
      const remaining = await recordWrongAnswer(teamId, targetId);
      return {
        success: false,
        message:
          remaining === 0
            ? 'Incorrect answer. Too many attempts: this object is locked for a minute.'
            : remaining !== null && remaining <= 2
            ? `Incorrect answer. ${remaining} attempt${remaining === 1 ? '' : 's'} left before a short lockout.`
            : 'Incorrect answer. Try again!',
      };
    }

    // Bonuses don't stack: the higher of Double Loot and the Hot Zone (if the object is inside it) applies
    const [globalMultiplier, hot] = await Promise.all([getGlobalScoreMultiplier(), hotZoneMultiplierFor(target)]);
    const multiplier = Math.max(globalMultiplier, hot.multiplier);
    const bonus =
      multiplier <= 1
        ? undefined
        : hot.multiplier >= globalMultiplier && hot.zone
        ? `Hot Zone ×${hot.multiplier}`
        : `Double Loot ×${globalMultiplier}`;
    const points = Math.round(target.points * multiplier);
    const allTargets = targetService.getAllTargets();

    // 4. Persist: one transaction, team row locked so teammates' collections can't interleave
    const saved = await withTransaction(async (client) => {
      const teamRes = await client.query(`SELECT id FROM teams WHERE id = $1 FOR UPDATE`, [teamId]);
      if (teamRes.rows.length === 0) return { ok: false as const, error: 'Team not found.' };

      const collectedIds = (await loadCollections(client, teamId)).map((c) => c.targetId);
      if (collectedIds.includes(targetId)) return { ok: false as const, error: 'Your team has already collected this object.' };

      await client.query(
        `INSERT INTO collections (team_id, target_id, points_awarded, latitude, longitude, distance_meters)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [teamId, targetId, points, userLat, userLon, distanceMeters]
      );

      const outcome = applyCollectionToClues(await loadClues(client, teamId), collectedIds, targetId, allTargets);
      if (outcome.clueCompleted) {
        await client.query(
          `UPDATE team_clues SET status = 'collected', collected_at = NOW()
           WHERE team_id = $1 AND target_id = $2 AND status = 'active'`,
          [teamId, targetId]
        );
      }
      if (outcome.newClue) await insertClue(client, teamId, outcome.newClue);

      const updateRes = await client.query(
        `UPDATE teams
         SET score = score + $1, score_reached_at = NOW(), last_active_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [points, teamId]
      );
      return { ok: true as const, outcome, state: await loadState(client, updateRes.rows[0]) };
    });

    if (!saved.ok) return { success: false, message: saved.error };
    const { outcome, state } = saved;

    // Refresh the nearby-check cache from the committed truth
    await setCollected(teamId, state.team.collectedTargetIds);


    return {
      success: true,
      message: `Correct! Secured ${target.model.name}! +${points} PTS.`,
      pointsAwarded: points,
      bonus,
      collectedTarget: toPublicTarget(target),
      clueCompleted: outcome.clueCompleted,
      newClue: outcome.newClue ? toClueHint(outcome.newClue.targetId) ?? undefined : undefined,
      clueSlotsFull: outcome.slotsFull,
      state,
    };
  }
}

export const teamService = new TeamService();
