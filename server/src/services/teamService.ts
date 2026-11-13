import type { PoolClient } from 'pg';
import {
  Team,
  TeamClue,
  HeistTarget,
  CollectionResult,
  applyCollectionToClues,
  ensureStartingClue,
} from '@mirage/shared';
import { pool, query } from '../db/postgres.js';
import { targetService } from './targetService.js';
import { isWithinGeofence } from '../utils/geo.js';

function makeMemoryTeam(id: string, name: string, code: string): Team {
  return {
    id,
    name,
    code,
    score: 0,
    collectedTargetIds: [],
    clues: [],
    activePowerUp: null,
    securityScanCleared: false,
    hintsUsed: 0,
    shieldActive: false,
    lastActiveAt: Date.now(),
  };
}

// In-memory fallback if PostgreSQL is not currently running
const memoryTeams: Map<string, Team> = new Map(
  [
    makeMemoryTeam('team_alpha', 'Ghost Operatives', 'ALPHA1'),
    makeMemoryTeam('team_bravo', 'Cyber Syndicate', 'BRAVO2'),
    makeMemoryTeam('team_charlie', 'Nightshade Unit', 'CHARLIE3'),
    makeMemoryTeam('team_delta', 'Quantum Rogues', 'DELTA4'),
  ].map((t) => [t.id, t])
);

/** Target without its answer, safe to send to clients for clues they haven't solved. */
export function toPublicTarget(target: HeistTarget): HeistTarget {
  return { ...target, answer: '' };
}

export interface TeamWithClues {
  team: Team;
  /** Targets referenced by the team's clues (answers stripped). */
  clueTargets: HeistTarget[];
}

function withClueTargets(team: Team): TeamWithClues {
  const clueTargets = team.clues
    .map((c) => targetService.getTargetById(c.targetId))
    .filter((t): t is HeistTarget => !!t)
    .map(toPublicTarget);
  return { team, clueTargets };
}

type Queryable = Pick<PoolClient, 'query'>;

function rowToTeam(row: any, collectedIds: string[], clues: TeamClue[]): Team {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    score: row.score,
    collectedTargetIds: collectedIds,
    clues,
    activePowerUp: null,
    securityScanCleared: row.security_scan_cleared,
    hintsUsed: row.hints_used,
    shieldActive: false,
    lastKnownLatitude: row.last_known_lat,
    lastKnownLongitude: row.last_known_lon,
    lastActiveAt: new Date(row.last_active_at).getTime(),
  };
}

async function loadCollectedIds(db: Queryable, teamId: string): Promise<string[]> {
  const res = await db.query(`SELECT target_id FROM collections WHERE team_id = $1`, [teamId]);
  return res.rows.map((r: any) => r.target_id);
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

async function insertClue(db: Queryable, teamId: string, clue: TeamClue): Promise<void> {
  await db.query(
    `INSERT INTO team_clues (team_id, target_id, source_target_id, status, issued_at)
     VALUES ($1, $2, $3, 'active', to_timestamp($4 / 1000.0))
     ON CONFLICT (team_id, target_id) DO NOTHING`,
    [teamId, clue.targetId, clue.sourceTargetId, clue.issuedAt]
  );
}

/** Connects to Postgres, or returns null when the database is unreachable. */
async function tryConnect(): Promise<PoolClient | null> {
  try {
    return await pool.connect();
  } catch (err) {
    console.warn('[TeamService] Database unavailable (falling back to memory):', (err as Error).message);
    return null;
  }
}

/**
 * Loads a team's state and issues its starting clue on first entry.
 * Caller must hold the team row lock (SELECT ... FOR UPDATE) inside a transaction,
 * so two members entering at once can't each issue a starting clue.
 */
async function loadWithStartingClue(client: PoolClient, teamRow: any): Promise<TeamWithClues> {
  const collectedIds = await loadCollectedIds(client, teamRow.id);
  const existing = await loadClues(client, teamRow.id);
  const clues = ensureStartingClue(existing, targetService.getAllTargets(), collectedIds);
  if (clues !== existing) {
    await insertClue(client, teamRow.id, clues[0]);
  }
  return withClueTargets(rowToTeam(teamRow, collectedIds, clues));
}

class TeamService {
  /**
   * Enters the game as a team imported from the registration portal.
   * Creates the game team on its first member's login; later members join it.
   */
  public async enterPortalTeam(portal: { teamId: string; teamName: string; inviteCode: string }): Promise<TeamWithClues> {
    const client = await tryConnect();
    if (!client) throw new Error('Database unavailable.');
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO teams (id, name, code, score, hints_used, security_scan_cleared, last_active_at)
         VALUES ($1, $2, $3, 0, 0, false, NOW())
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, last_active_at = NOW()`,
        [portal.teamId, portal.teamName.slice(0, 128), (portal.inviteCode || portal.teamId).slice(0, 32)]
      );
      const res = await client.query(`SELECT * FROM teams WHERE id = $1 FOR UPDATE`, [portal.teamId]);
      const result = await loadWithStartingClue(client, res.rows[0]);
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
   * DEV ONLY (ALLOW_DEV_LOGIN=true): authenticate team by code or register custom team.
   * Issues the team's starting clue the first time it logs in.
   */
  public async login(code: string, teamName?: string): Promise<TeamWithClues | null> {
    const normalizedCode = code.trim().toUpperCase();

    // 1. Try PostgreSQL
    const client = await tryConnect();
    if (client) {
      try {
        await client.query('BEGIN');
        let res = await client.query(`SELECT * FROM teams WHERE UPPER(code) = $1 FOR UPDATE`, [normalizedCode]);
        let teamRow = res.rows[0];

        if (!teamRow && teamName) {
          res = await client.query(
            `INSERT INTO teams (id, name, code, score, hints_used, security_scan_cleared, last_active_at)
             VALUES ($1, $2, $3, 0, 0, false, NOW())
             RETURNING *`,
            [`team_${Date.now()}`, teamName, normalizedCode]
          );
          teamRow = res.rows[0];
        }

        if (!teamRow) {
          await client.query('ROLLBACK');
          return null;
        }

        const result = await loadWithStartingClue(client, teamRow);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    // 2. In-Memory Fallback
    let memTeam = Array.from(memoryTeams.values()).find((t) => t.code.toUpperCase() === normalizedCode);

    if (!memTeam && teamName) {
      memTeam = makeMemoryTeam(`team_${Date.now()}`, teamName, normalizedCode);
      memoryTeams.set(memTeam.id, memTeam);
    }

    if (!memTeam) return null;

    memTeam.clues = ensureStartingClue(memTeam.clues, targetService.getAllTargets(), memTeam.collectedTargetIds);
    memTeam.lastActiveAt = Date.now();
    return withClueTargets(memTeam);
  }

  public async getTeamById(teamId: string): Promise<TeamWithClues | null> {
    try {
      const res = await query(`SELECT * FROM teams WHERE id = $1`, [teamId]);
      if (res.rows.length > 0) {
        const collectedIds = await loadCollectedIds(pool, teamId);
        const clues = await loadClues(pool, teamId);
        return withClueTargets(rowToTeam(res.rows[0], collectedIds, clues));
      }
    } catch {
      // Fallback
    }

    const memTeam = memoryTeams.get(teamId);
    return memTeam ? withClueTargets(memTeam) : null;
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
    userAnswer?: string
  ): Promise<CollectionResult> {
    const target = targetService.getTargetById(targetId);
    if (!target) return { success: false, message: 'Target does not exist.' };

    // 1. Check Geofence
    const { inside, distanceMeters } = isWithinGeofence(
      userLat,
      userLon,
      target.latitude,
      target.longitude,
      target.radiusMeters
    );

    if (!inside) {
      return {
        success: false,
        message: `Out of range. You are ${distanceMeters}m from ${target.location} (required within ${target.radiusMeters}m).`,
        distanceMeters,
        requiredRadiusMeters: target.radiusMeters,
      };
    }

    // 2. Check Answer if required
    if (target.answer && target.answer.trim()) {
      const cleanExpected = target.answer.trim().toLowerCase();
      const cleanUser = (userAnswer || '').trim().toLowerCase();
      if (cleanExpected !== cleanUser) {
        return {
          success: false,
          message: 'Incorrect answer. Try again!',
          distanceMeters,
          requiredRadiusMeters: target.radiusMeters,
        };
      }
    }

    const points = target.points;
    const allTargets = targetService.getAllTargets();

    // 3. Persist (Postgres, or memory if the DB is unreachable)
    const client = await tryConnect();
    let newScore: number;
    let outcome: ReturnType<typeof applyCollectionToClues>;

    if (client) {
      try {
        await client.query('BEGIN');
        // Lock the team row so simultaneous collections by teammates are serialised.
        const teamRes = await client.query(`SELECT id FROM teams WHERE id = $1 FOR UPDATE`, [teamId]);
        if (teamRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return { success: false, message: 'Team not found.' };
        }

        const collectedIds = await loadCollectedIds(client, teamId);
        if (collectedIds.includes(targetId)) {
          await client.query('ROLLBACK');
          return { success: false, message: 'Your team has already collected this object.' };
        }

        await client.query(
          `INSERT INTO collections (team_id, target_id, points_awarded, latitude, longitude, distance_meters)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [teamId, targetId, points, userLat, userLon, distanceMeters]
        );

        const clues = await loadClues(client, teamId);
        outcome = applyCollectionToClues(clues, collectedIds, targetId, allTargets);

        if (outcome.clueCompleted) {
          await client.query(
            `UPDATE team_clues SET status = 'collected', collected_at = NOW()
             WHERE team_id = $1 AND target_id = $2 AND status = 'active'`,
            [teamId, targetId]
          );
        }
        if (outcome.newClue) {
          await insertClue(client, teamId, outcome.newClue);
        }

        const updateRes = await client.query(
          `UPDATE teams SET score = score + $1, last_active_at = NOW() WHERE id = $2 RETURNING score`,
          [points, teamId]
        );
        newScore = updateRes.rows[0].score;
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    } else {
      const mem = memoryTeams.get(teamId);
      if (!mem) return { success: false, message: 'Team not found.' };
      if (mem.collectedTargetIds.includes(targetId)) {
        return { success: false, message: 'Your team has already collected this object.' };
      }

      outcome = applyCollectionToClues(mem.clues, mem.collectedTargetIds, targetId, allTargets);
      mem.collectedTargetIds.push(targetId);
      mem.clues = outcome.clues;
      mem.score += points;
      mem.lastActiveAt = Date.now();
      newScore = mem.score;
    }

    const newClueTarget = outcome.newClue ? targetService.getTargetById(outcome.newClue.targetId) : undefined;

    return {
      success: true,
      message: `Correct! Secured ${target.model.name}! +${points} PTS.`,
      pointsAwarded: points,
      collectedTarget: target,
      clueCompleted: outcome.clueCompleted,
      newClueTarget: newClueTarget ? toPublicTarget(newClueTarget) : undefined,
      clueSlotsFull: outcome.slotsFull,
      clues: outcome.clues,
      newScore,
      distanceMeters,
      requiredRadiusMeters: target.radiusMeters,
    };
  }
}

export const teamService = new TeamService();
