import { Router, Request, Response } from 'express';
import { targetService } from '../services/targetService.js';
import { teamService, toPublicTarget } from '../services/teamService.js';
import { requireAuth, getSession } from '../middleware/auth.js';
import { devToolsEnabled } from '../services/authService.js';
import { emitTeamState } from '../services/realtime.js';
import { markLeaderboardDirty } from '../services/leaderboard.js';

export const objectRouter = Router();

// Every object route acts for the signed-in team (from the session token).
objectRouter.use(requireAuth);

// GET /api/objects — DEV ONLY (ALLOW_DEV_LOGIN=true): all objects, answers stripped.
// Used by the client's test mode to simulate standing at an object. Players never
// get the full list, so object locations stay secret.
objectRouter.get('/', (_req: Request, res: Response) => {
  if (!devToolsEnabled()) {
    res.status(404).json({ success: false, message: 'Not found.' });
    return;
  }
  const targets = targetService.getAllTargets().map(toPublicTarget);
  res.json({ success: true, targets, objects: targets });
});

// POST /api/objects/collect
objectRouter.post('/collect', async (req: Request, res: Response) => {
  const { teamId } = getSession(res);
  const { targetId, objectId, latitude, longitude, answer, accuracy } = req.body;
  const id = targetId || objectId;

  if (!id || typeof latitude !== 'number' || typeof longitude !== 'number') {
    res.status(400).json({
      success: false,
      message: 'Missing required parameters: targetId, latitude, longitude.',
    });
    return;
  }

  try {
    const result = await teamService.collectTarget(
      teamId,
      id,
      latitude,
      longitude,
      answer,
      typeof accuracy === 'number' ? accuracy : undefined
    );

    if (!result.success) {
      res.status(400).json(result);
      return;
    }

    res.json(result);
    // Live-update teammates' phones and everyone's leaderboard
    if (result.state) emitTeamState(result.state);
    void markLeaderboardDirty();
  } catch (error) {
    console.error('[objectRouter] Collect error:', error);
    res.status(500).json({ success: false, message: 'Internal error processing collection.' });
  }
});
