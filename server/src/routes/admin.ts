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
import { markLeaderboardDirty } from '../services/leaderboard.js';
import { checkDatabaseConnections } from '../db/index.js';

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
    const [activeScan, activePowerUp, databases] = await Promise.all([
      getActiveSecurityScan(),
      getActiveGlobalPowerUp(),
      checkDatabaseConnections(),
    ]);
    res.json({
      success: true,
      activeScan,
      activePowerUp,
      connectedSockets: connectionCount(),
      databases,
      powerUpFlags: GLOBAL_POWER_UP_FLAGS,
      serverTime: Date.now(),
    });
  } catch (error) {
    console.error('[adminRouter] Status error:', error);
    res.status(500).json({ success: false, error: 'Could not load status.' });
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
    question,
    answer,
  } = req.body || {};

  const scanRadius = radiusMeters ?? radius;
  const limitMinutes = timeLimitMinutes ?? timeLimit;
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

  try {
    const scan = await startSecurityScan({
      latitude: Number(latitude),
      longitude: Number(longitude),
      locationName,
      radiusMeters: Number(scanRadius),
      timeLimitMinutes: Number(limitMinutes),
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
