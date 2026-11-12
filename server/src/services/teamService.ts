import { Team, HeistTarget, CollectionResult } from '@mirage/shared';
import { query } from '../db/postgres.js';
import { targetService } from './targetService.js';
import { isWithinGeofence } from '../utils/geo.js';

// In-memory fallback if PostgreSQL is not currently running
const memoryTeams: Map<string, Team> = new Map([
  [
    'team_alpha',
    {
      id: 'team_alpha',
      name: 'Ghost Operatives',
      code: 'ALPHA1',
      score: 0,
      collectedTargetIds: [],
      currentTargetId: null,
      activePowerUp: null,
      securityScanCleared: false,
      hintsUsed: 0,
      shieldActive: false,
      lastActiveAt: Date.now(),
    },
  ],
  [
    'team_bravo',
    {
      id: 'team_bravo',
      name: 'Cyber Syndicate',
      code: 'BRAVO2',
      score: 0,
      collectedTargetIds: [],
      currentTargetId: null,
      activePowerUp: null,
      securityScanCleared: false,
      hintsUsed: 0,
      shieldActive: false,
      lastActiveAt: Date.now(),
    },
  ],
  [
    'team_charlie',
    {
      id: 'team_charlie',
      name: 'Nightshade Unit',
      code: 'CHARLIE3',
      score: 0,
      collectedTargetIds: [],
      currentTargetId: null,
      activePowerUp: null,
      securityScanCleared: false,
      hintsUsed: 0,
      shieldActive: false,
      lastActiveAt: Date.now(),
    },
  ],
  [
    'team_delta',
    {
      id: 'team_delta',
      name: 'Quantum Rogues',
      code: 'DELTA4',
      score: 0,
      collectedTargetIds: [],
      currentTargetId: null,
      activePowerUp: null,
      securityScanCleared: false,
      hintsUsed: 0,
      shieldActive: false,
      lastActiveAt: Date.now(),
    },
  ],
]);

class TeamService {
  /**
   * Authenticate team by code or register custom team
   */
  public async login(code: string, teamName?: string): Promise<{ team: Team; currentTarget: HeistTarget | null } | null> {
    const normalizedCode = code.trim().toUpperCase();

    // 1. Try PostgreSQL
    try {
      const res = await query(
        `SELECT * FROM teams WHERE UPPER(code) = $1`,
        [normalizedCode]
      );

      let teamRow = res.rows[0];

      if (!teamRow && teamName) {
        const newId = `team_${Date.now()}`;
        const initialTarget = targetService.getRandomTarget();
        const insertRes = await query(
          `INSERT INTO teams (id, name, code, score, hints_used, security_scan_cleared, current_target_id, last_active_at)
           VALUES ($1, $2, $3, 0, 0, false, $4, NOW())
           RETURNING *`,
          [newId, teamName, normalizedCode, initialTarget?.id || null]
        );
        teamRow = insertRes.rows[0];
      }

      if (teamRow) {
        if (!teamRow.current_target_id) {
          const nextTarget = targetService.getRandomTarget();
          if (nextTarget) {
            await query(`UPDATE teams SET current_target_id = $1 WHERE id = $2`, [nextTarget.id, teamRow.id]);
            teamRow.current_target_id = nextTarget.id;
          }
        }

        const collectionsRes = await query(
          `SELECT target_id FROM collections WHERE team_id = $1`,
          [teamRow.id]
        );
        const collectedIds = collectionsRes.rows.map((r: any) => r.target_id);

        const team: Team = {
          id: teamRow.id,
          name: teamRow.name,
          code: teamRow.code,
          score: teamRow.score,
          collectedTargetIds: collectedIds,
          currentTargetId: teamRow.current_target_id,
          activePowerUp: null,
          securityScanCleared: teamRow.security_scan_cleared,
          hintsUsed: teamRow.hints_used,
          shieldActive: false,
          lastKnownLatitude: teamRow.last_known_lat,
          lastKnownLongitude: teamRow.last_known_lon,
          lastActiveAt: new Date(teamRow.last_active_at).getTime(),
        };

        const target = team.currentTargetId ? targetService.getTargetById(team.currentTargetId) || null : null;
        return { team, currentTarget: target };
      }
    } catch (dbErr) {
      console.warn('[TeamService] Database notice (falling back to memory):', (dbErr as Error).message);
    }

    // 2. In-Memory Fallback
    let memTeam = Array.from(memoryTeams.values()).find(
      (t) => t.code.toUpperCase() === normalizedCode
    );

    if (!memTeam && teamName) {
      const newId = `team_${Date.now()}`;
      memTeam = {
        id: newId,
        name: teamName,
        code: normalizedCode,
        score: 0,
        collectedTargetIds: [],
        currentTargetId: null,
        activePowerUp: null,
        securityScanCleared: false,
        hintsUsed: 0,
        shieldActive: false,
        lastActiveAt: Date.now(),
      };
      memoryTeams.set(newId, memTeam);
    }

    if (!memTeam) return null;

    if (!memTeam.currentTargetId) {
      const nextTarget = targetService.getRandomTarget(memTeam.collectedTargetIds);
      memTeam.currentTargetId = nextTarget?.id || null;
    }

    memTeam.lastActiveAt = Date.now();
    const target = memTeam.currentTargetId ? targetService.getTargetById(memTeam.currentTargetId) || null : null;
    return { team: memTeam, currentTarget: target };
  }

  public async getTeamById(teamId: string): Promise<{ team: Team; currentTarget: HeistTarget | null } | null> {
    try {
      const res = await query(`SELECT * FROM teams WHERE id = $1`, [teamId]);
      if (res.rows.length > 0) {
        const row = res.rows[0];
        const collectionsRes = await query(`SELECT target_id FROM collections WHERE team_id = $1`, [teamId]);
        const collectedIds = collectionsRes.rows.map((r: any) => r.target_id);

        const team: Team = {
          id: row.id,
          name: row.name,
          code: row.code,
          score: row.score,
          collectedTargetIds: collectedIds,
          currentTargetId: row.current_target_id,
          activePowerUp: null,
          securityScanCleared: row.security_scan_cleared,
          hintsUsed: row.hints_used,
          shieldActive: false,
          lastKnownLatitude: row.last_known_lat,
          lastKnownLongitude: row.last_known_lon,
          lastActiveAt: new Date(row.last_active_at).getTime(),
        };

        const target = team.currentTargetId ? targetService.getTargetById(team.currentTargetId) || null : null;
        return { team, currentTarget: target };
      }
    } catch {
      // Fallback
    }

    const memTeam = memoryTeams.get(teamId);
    if (!memTeam) return null;
    const target = memTeam.currentTargetId ? targetService.getTargetById(memTeam.currentTargetId) || null : null;
    return { team: memTeam, currentTarget: target };
  }

  /**
   * Validates Geofence + Answer and awards loot & next hint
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

    // 3. Update DB / In-memory
    let nextTarget: HeistTarget | null = null;
    let newScore = 0;

    try {
      await query(
        `INSERT INTO collections (team_id, target_id, points_awarded, latitude, longitude, distance_meters)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [teamId, targetId, points, userLat, userLon, distanceMeters]
      );

      // Fetch all collected IDs to pick next uncollected
      const colRes = await query(`SELECT target_id FROM collections WHERE team_id = $1`, [teamId]);
      const collectedIds = colRes.rows.map((r: any) => r.target_id);

      nextTarget = targetService.getRandomTarget(collectedIds);

      const updateRes = await query(
        `UPDATE teams
         SET score = score + $1, current_target_id = $2, last_active_at = NOW()
         WHERE id = $3
         RETURNING score`,
        [points, nextTarget?.id || null, teamId]
      );
      newScore = updateRes.rows[0]?.score || points;
    } catch (err) {
      // Memory fallback
      const mem = memoryTeams.get(teamId);
      if (mem) {
        if (!mem.collectedTargetIds.includes(targetId)) {
          mem.collectedTargetIds.push(targetId);
        }
        mem.score += points;
        nextTarget = targetService.getRandomTarget(mem.collectedTargetIds);
        mem.currentTargetId = nextTarget?.id || null;
        newScore = mem.score;
      }
    }

    return {
      success: true,
      message: `Correct! Secured ${target.model.name}! +${points} PTS.`,
      pointsAwarded: points,
      collectedTarget: target,
      nextTarget: nextTarget || undefined,
      newScore,
      distanceMeters,
      requiredRadiusMeters: target.radiusMeters,
    };
  }
}

export const teamService = new TeamService();

