import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/admin.js';
import {
  startSecurityScan,
  toPublicSecurityScan,
  getActiveSecurityScan,
  SecurityScanConflictError,
} from '../services/securityScan.js';
import {
  broadcastPowerUpActivated,
  broadcastSecurityScanStarted,
  broadcastLeaderboardVisibility,
  emitTeamState,
  connectionCount,
} from '../services/realtime.js';
import {
  activateGlobalPowerUp,
  getActiveGlobalPowerUp,
  GLOBAL_POWER_UP_FLAGS,
  GlobalPowerUpFlag,
} from '../services/globalPowerUp.js';
import { teamService } from '../services/teamService.js';
import { markLeaderboardDirty, isLeaderboardVisible, setLeaderboardVisible, getLeaderboardFor } from '../services/leaderboard.js';
import { checkDatabaseConnections } from '../db/index.js';
import { getGameClock, startGame, extendGame, endGame, resetGame, GameClockError } from '../services/gameClock.js';
import { startHotZone, endHotZone, getActiveHotZone, objectsInside } from '../services/hotZone.js';
import { warmCollectedCache } from '../services/collectedCache.js';
import { clearAllWrongAnswers } from '../services/answerLimiter.js';
import { GameClock, GAME_CONSTANTS } from '@mirage/shared';
import {
  listRegisteredTeams,
  saveRegisteredTeam,
  removeRegisteredTeam,
  importTeamsFromCsv,
  RegistrationError,
} from '../services/registrationService.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

function teamIdFromRequest(req: Request): string {
  const value = req.params.teamId;
  return Array.isArray(value) ? value[0] : value;
}

/**
 * GET /api/admin/status — what the admin panel shows at the top: running scan (including
 * its answer, for organisers only), active power-up, connected players, database health.
 */
adminRouter.get('/status', async (_req: Request, res: Response) => {
  try {
    const [activeScan, activePowerUp, activeHotZone, databases] = await Promise.all([
      getActiveSecurityScan(),
      getActiveGlobalPowerUp(),
      getActiveHotZone(),
      checkDatabaseConnections(),
    ]);
    res.json({
      success: true,
      activeScan,
      activePowerUp,
      activeHotZone,
      connectedSockets: connectionCount(),
      databases,
      gameClock: getGameClock(),
      powerUpFlags: GLOBAL_POWER_UP_FLAGS,
      serverTime: Date.now(),
    });
  } catch (error) {
    console.error('[adminRouter] Status error:', error);
    res.status(500).json({ success: false, error: 'Could not load status.' });
  }
});

// ── Leaderboard visibility ─────────────────────────────────────────────────

/** GET /api/admin/leaderboard-visibility — returns current visibility state. */
adminRouter.get('/leaderboard-visibility', async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, visible: await isLeaderboardVisible() });
  } catch (error) {
    console.error('[adminRouter] Leaderboard visibility get error:', error);
    res.status(500).json({ success: false, error: 'Could not get leaderboard visibility.' });
  }
});

/** POST /api/admin/leaderboard-visibility { visible: boolean } — toggle player-facing leaderboard. */
adminRouter.post('/leaderboard-visibility', async (req: Request, res: Response) => {
  const { visible } = req.body;
  if (typeof visible !== 'boolean') {
    res.status(400).json({ success: false, error: 'visible must be a boolean.' });
    return;
  }
  try {
    await setLeaderboardVisible(visible);
    broadcastLeaderboardVisibility(visible);
    console.log(`[adminRouter] Leaderboard visibility set to ${visible}`);
    res.json({ success: true, visible });
  } catch (error) {
    console.error('[adminRouter] Leaderboard visibility set error:', error);
    res.status(500).json({ success: false, error: 'Could not set leaderboard visibility.' });
  }
});

/** GET /api/admin/leaderboard — full live standings for the projector screen (requires ADMIN_TOKEN). */
adminRouter.get('/leaderboard', async (_req: Request, res: Response) => {
  try {
    const { snapshot } = await getLeaderboardFor('__projector__');
    res.json({ success: true, standings: snapshot.top, totalTeams: snapshot.totalTeams });
  } catch (error) {
    console.error('[adminRouter] Leaderboard error:', error);
    res.status(500).json({ success: false, error: 'Could not load leaderboard.' });
  }
});

/** GET /api/admin/teams — operational status for every team. */
adminRouter.get('/teams', async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, teams: await teamService.getAdminTeamStatuses() });
  } catch (error) {
    console.error('[adminRouter] Team status error:', error);
    res.status(500).json({ success: false, error: 'Could not load team statuses.' });
  }
});

/** GET /api/admin/teams/:teamId — full state for one team. */
adminRouter.get('/teams/:teamId', async (req: Request, res: Response) => {
  const teamId = teamIdFromRequest(req);
  try {
    const state = await teamService.getTeamState(teamId);
    if (!state) {
      res.status(404).json({ success: false, error: 'Team not found.' });
      return;
    }
    res.json({ success: true, state, scoreAdjustments: await teamService.getScoreAdjustments(teamId) });
  } catch (error) {
    console.error('[adminRouter] Team detail error:', error);
    res.status(500).json({ success: false, error: 'Could not load team details.' });
  }
});

// ── Registered teams (who may sign in) ───────────────────────────────────

function registrationFailure(res: Response, error: unknown, fallback: string): void {
  if (error instanceof RegistrationError) {
    res.status(error.status).json({ success: false, error: error.message });
    return;
  }
  console.error(`[adminRouter] ${fallback}`, error);
  res.status(500).json({ success: false, error: fallback });
}

/** GET /api/admin/registrations — every team allowed to play, with member emails. */
adminRouter.get('/registrations', async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, teams: await listRegisteredTeams() });
  } catch (error) {
    registrationFailure(res, error, 'Could not load registered teams.');
  }
});

/** POST /api/admin/registrations { name, code?, emails: [...] } — add a team. First email = leader. */
adminRouter.post('/registrations', async (req: Request, res: Response) => {
  try {
    const team = await saveRegisteredTeam({ name: req.body?.name, code: req.body?.code, emails: req.body?.emails });
    res.json({ success: true, team });
  } catch (error) {
    registrationFailure(res, error, 'Could not add the team.');
  }
});

/** POST /api/admin/registrations/import-csv { csvText: string } — batch import/update teams from CSV. */
adminRouter.post('/registrations/import-csv', async (req: Request, res: Response) => {
  const csvText = req.body?.csvText;
  if (typeof csvText !== 'string' || !csvText.trim()) {
    res.status(400).json({ success: false, error: 'CSV content is required.' });
    return;
  }
  try {
    const result = await importTeamsFromCsv(csvText);
    await markLeaderboardDirty();
    res.json({ success: true, ...result });
  } catch (error) {
    registrationFailure(res, error, 'Failed to import CSV registrations.');
  }
});

/** PUT /api/admin/registrations/:teamId { name, code?, emails } — replace a team's details. */
adminRouter.put('/registrations/:teamId', async (req: Request, res: Response) => {
  try {
    const team = await saveRegisteredTeam({
      teamId: teamIdFromRequest(req),
      name: req.body?.name,
      code: req.body?.code,
      emails: req.body?.emails,
    });
    await markLeaderboardDirty();
    res.json({ success: true, team });
  } catch (error) {
    registrationFailure(res, error, 'Could not update the team.');
  }
});

/** DELETE /api/admin/registrations/:teamId — members can no longer sign in and team removed from leaderboard. */
adminRouter.delete('/registrations/:teamId', async (req: Request, res: Response) => {
  try {
    if (!(await removeRegisteredTeam(teamIdFromRequest(req)))) {
      res.status(404).json({ success: false, error: 'Team not found.' });
      return;
    }
    await markLeaderboardDirty();
    res.json({ success: true });
  } catch (error) {
    registrationFailure(res, error, 'Could not remove the team.');
  }
});

/** DELETE /api/admin/teams/:teamId — permanently delete a game team and update leaderboard. */
adminRouter.delete('/teams/:teamId', async (req: Request, res: Response) => {
  const teamId = teamIdFromRequest(req);
  try {
    const deleted = await teamService.deleteTeam(teamId);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Team not found.' });
      return;
    }
    await markLeaderboardDirty();
    res.json({ success: true });
  } catch (error) {
    console.error('[adminRouter] Delete team error:', error);
    res.status(500).json({ success: false, error: 'Could not delete the team.' });
  }
});

/** POST /api/admin/teams/:teamId/score — { delta: 100, reason: "Manual bonus" }. */
adminRouter.post('/teams/:teamId/score', async (req: Request, res: Response) => {
  const teamId = teamIdFromRequest(req);
  const rawDelta = req.body?.delta;
  const delta = Number(rawDelta);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (!Number.isInteger(delta) || delta === 0 || !reason || reason.length > 500) {
    res.status(400).json({ success: false, error: 'delta must be a non-zero integer and reason is required (max 500 characters).' });
    return;
  }

  try {
    const result = await teamService.adjustScore(teamId, delta, reason);
    if (!result) {
      res.status(404).json({ success: false, error: 'Team not found.' });
      return;
    }
    emitTeamState(result.state);
    await markLeaderboardDirty();
    res.json({ success: true, ...result });
  } catch (error) {
    console.error('[adminRouter] Score adjustment error:', error);
    res.status(500).json({ success: false, error: 'Could not adjust team score.' });
  }
});

/** GET /api/admin/teams/:teamId/score-adjustments — audit history. */
adminRouter.get('/teams/:teamId/score-adjustments', async (req: Request, res: Response) => {
  const teamId = teamIdFromRequest(req);
  try {
    const state = await teamService.getTeamState(teamId);
    if (!state) {
      res.status(404).json({ success: false, error: 'Team not found.' });
      return;
    }
    res.json({ success: true, adjustments: await teamService.getScoreAdjustments(teamId) });
  } catch (error) {
    console.error('[adminRouter] Score history error:', error);
    res.status(500).json({ success: false, error: 'Could not load score history.' });
  }
});

/** POST /api/admin/security-scan */
adminRouter.post('/security-scan', async (req: Request, res: Response) => {
  const {
    latitude,
    longitude,
    locationName,
    radius,
    radiusMeters,
    timeLimit,
    timeLimitMinutes,
    penaltyPoints,
    question,
    answer,
  } = req.body || {};

  const scanRadius = radiusMeters ?? radius;
  const limitMinutes = timeLimitMinutes ?? timeLimit;
  // Optional: falls back to the default penalty when not given
  const penalty =
    penaltyPoints === undefined || penaltyPoints === null || penaltyPoints === ''
      ? GAME_CONSTANTS.SECURITY_SCAN.PENALTY_POINTS
      : Number(penaltyPoints);
  // Question and answer are optional: leave both empty for a tap-the-scanner check-in.
  const questionText = typeof question === 'string' ? question.trim() : '';
  const answerText = typeof answer === 'string' ? answer.trim() : '';
  if (
    !Number.isFinite(Number(latitude)) ||
    !Number.isFinite(Number(longitude)) ||
    !Number.isFinite(Number(scanRadius)) ||
    !Number.isFinite(Number(limitMinutes)) ||
    Number(scanRadius) <= 0 ||
    Number(limitMinutes) <= 0 ||
    typeof locationName !== 'string' ||
    !locationName.trim()
  ) {
    res.status(400).json({
      success: false,
      error: 'latitude, longitude, locationName, radiusMeters and timeLimitMinutes are required.',
    });
    return;
  }
  if (!!questionText !== !!answerText) {
    res.status(400).json({ success: false, error: 'Give both a question and an answer, or leave both empty.' });
    return;
  }
  if (!Number.isInteger(penalty) || penalty < 0 || penalty > 100000) {
    res.status(400).json({ success: false, error: 'penaltyPoints must be a whole number of 0 or more.' });
    return;
  }

  try {
    const scan = await startSecurityScan({
      latitude: Number(latitude),
      longitude: Number(longitude),
      locationName,
      radiusMeters: Number(scanRadius),
      timeLimitMinutes: Number(limitMinutes),
      penaltyPoints: penalty,
      question: questionText,
      answer: answerText,
    });
    const publicScan = toPublicSecurityScan(scan);
    broadcastSecurityScanStarted(publicScan);
    res.json({ success: true, scan: publicScan });
  } catch (error) {
    if (error instanceof SecurityScanConflictError) {
      res.status(409).json({ success: false, error: error.message });
      return;
    }
    console.error('[adminRouter] Security scan start error:', error);
    res.status(503).json({ success: false, error: 'Could not start security scan. Redis must be available.' });
  }
});

/** POST /api/admin/powerup { flag: "2X_SCORE", minutes: 10 } */
adminRouter.post('/powerup', async (req: Request, res: Response) => {
  const flag = req.body?.flag;
  const minutes = Number(req.body?.minutes);
  if (typeof flag !== 'string' || !GLOBAL_POWER_UP_FLAGS.includes(flag as GlobalPowerUpFlag)) {
    res.status(400).json({
      success: false,
      error: `Unsupported power-up flag. Supported flags: ${GLOBAL_POWER_UP_FLAGS.join(', ')}.`,
    });
    return;
  }
  if (!Number.isFinite(minutes) || minutes <= 0) {
    res.status(400).json({ success: false, error: 'A positive power-up duration in minutes is required.' });
    return;
  }

  try {
    const powerUp = await activateGlobalPowerUp(flag as GlobalPowerUpFlag, minutes);
    broadcastPowerUpActivated(powerUp);
    res.json({ success: true, flag, minutes, powerUp, message: `${powerUp.name} activated for ${minutes} minutes.` });
  } catch (error) {
    console.error('[adminRouter] Power-up activation error:', error);
    res.status(503).json({ success: false, error: 'Could not activate power-up. Redis must be available.' });
  }
});

// ── Game clock ───────────────────────────────────────────────────────────
async function clockAction(res: Response, action: () => Promise<GameClock>): Promise<void> {
  try {
    res.json({ success: true, clock: await action() });
  } catch (error) {
    if (error instanceof GameClockError) {
      res.status(409).json({ success: false, error: error.message });
      return;
    }
    console.error('[adminRouter] Game clock error:', error);
    res.status(500).json({ success: false, error: 'Could not update the game clock.' });
  }
}

/** POST /api/admin/game/start { durationMinutes: 150 } */
adminRouter.post('/game/start', async (req: Request, res: Response) => {
  const minutes = Number(req.body?.durationMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 24 * 60) {
    res.status(400).json({ success: false, error: 'durationMinutes must be between 1 and 1440.' });
    return;
  }
  await clockAction(res, () => startGame(minutes));
});

/** POST /api/admin/game/extend { minutes: 10 } (negative to shorten) */
adminRouter.post('/game/extend', async (req: Request, res: Response) => {
  const minutes = Number(req.body?.minutes);
  if (!Number.isFinite(minutes) || minutes === 0 || Math.abs(minutes) > 600) {
    res.status(400).json({ success: false, error: 'minutes must be a non-zero number (max ±600).' });
    return;
  }
  await clockAction(res, () => extendGame(minutes));
});

/** POST /api/admin/game/end — end the game now */
adminRouter.post('/game/end', async (_req: Request, res: Response) => {
  await clockAction(res, endGame);
});

/** POST /api/admin/game/reset — back to "not started" (scores are not touched) */
adminRouter.post('/game/reset', async (_req: Request, res: Response) => {
  await clockAction(res, resetGame);
});

// ── Hot Zone ─────────────────────────────────────────────────────────────

/** GET /api/admin/hotzone/preview?lat=&lon=&radius= — objects that would be inside the zone */
adminRouter.get('/hotzone/preview', (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const radius = Number(req.query.radius);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !(radius > 0)) {
    res.status(400).json({ success: false, error: 'lat, lon and a positive radius are required.' });
    return;
  }
  const inside = objectsInside(lat, lon, radius);
  res.json({
    success: true,
    count: inside.length,
    objects: inside.map((t) => ({ id: t.id, location: t.location, rarity: t.rarity, points: t.points })),
  });
});

/** POST /api/admin/hotzone { name, latitude, longitude, radiusMeters, minutes, multiplier? } */
adminRouter.post('/hotzone', async (req: Request, res: Response) => {
  const { name, latitude, longitude, radiusMeters, minutes, multiplier } = req.body || {};
  const mult = multiplier === undefined ? 2 : Number(multiplier);
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    !Number.isFinite(Number(latitude)) ||
    !Number.isFinite(Number(longitude)) ||
    !(Number(radiusMeters) > 0) ||
    !(Number(minutes) > 0) ||
    Number(minutes) > 180 ||
    !(mult > 1) ||
    mult > 5
  ) {
    res.status(400).json({
      success: false,
      error: 'name, latitude, longitude, radiusMeters, minutes (1-180) are required; multiplier must be above 1 and at most 5.',
    });
    return;
  }
  try {
    const zone = await startHotZone({
      name,
      latitude: Number(latitude),
      longitude: Number(longitude),
      radiusMeters: Number(radiusMeters),
      minutes: Number(minutes),
      multiplier: mult,
    });
    res.json({ success: true, zone });
  } catch (error) {
    console.error('[adminRouter] Hot Zone start error:', error);
    res.status(503).json({ success: false, error: 'Could not start the Hot Zone. Redis must be available.' });
  }
});

/** POST /api/admin/hotzone/end — end the active Hot Zone now */
adminRouter.post('/hotzone/end', async (_req: Request, res: Response) => {
  try {
    const ended = await endHotZone();
    if (!ended) {
      res.status(404).json({ success: false, error: 'No Hot Zone is running.' });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    console.error('[adminRouter] Hot Zone end error:', error);
    res.status(500).json({ success: false, error: 'Could not end the Hot Zone.' });
  }
});

// ── Reset all progress ───────────────────────────────────────────────────

/**
 * POST /api/admin/reset-progress { confirm: "RESET" }
 * Every team back to 0 points, no objects, a fresh starting clue. Teams and players are kept.
 */
adminRouter.post('/reset-progress', async (req: Request, res: Response) => {
  if (req.body?.confirm !== 'RESET') {
    res.status(400).json({ success: false, error: 'Send { "confirm": "RESET" } to reset all progress.' });
    return;
  }
  try {
    const teamIds = await teamService.resetAllProgress();

    // Redis copies follow Postgres: collected-object cache, wrong-answer lockouts, leaderboard
    await warmCollectedCache();
    const lockoutsCleared = await clearAllWrongAnswers().catch(() => 0);
    await markLeaderboardDirty();

    // Push the fresh state to every connected phone (in small batches)
    for (let i = 0; i < teamIds.length; i += 10) {
      const states = await Promise.all(teamIds.slice(i, i + 10).map((id) => teamService.getTeamState(id).catch(() => null)));
      states.forEach((state) => state && emitTeamState(state));
    }

    console.log(`[admin] All progress reset for ${teamIds.length} team(s).`);
    res.json({ success: true, teamsReset: teamIds.length, lockoutsCleared });
  } catch (error) {
    console.error('[adminRouter] Reset progress error:', error);
    res.status(500).json({ success: false, error: 'Could not reset progress. Nothing was changed.' });
  }
});
