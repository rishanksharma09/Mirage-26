import { Router, Request, Response } from 'express';
import type { HeistTarget } from '@mirage/shared';
import { targetService } from '../services/targetService.js';
import { teamService, toPublicTarget } from '../services/teamService.js';
import { calculateDistanceMeters } from '../utils/geo.js';
import { requireAuth, getSession } from '../middleware/auth.js';

export const objectRouter = Router();

// Every object route acts for the signed-in team (from the session token).
objectRouter.use(requireAuth);

// GET /api/objects — all objects, answers stripped
objectRouter.get('/', (_req: Request, res: Response) => {
  const targets = targetService.getAllTargets().map(toPublicTarget);
  res.json({ success: true, targets, objects: targets });
});

// GET /api/objects/nearby?lat=&lon=
// Returns the closest object this team has NOT collected whose geofence contains
// the player, whether or not the team holds a clue for it. Answer is stripped.
objectRouter.get('/nearby', async (req: Request, res: Response) => {
  const { teamId } = getSession(res);
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    res.status(400).json({ success: false, message: 'lat and lon query parameters required.' });
    return;
  }

  const result = await teamService.getTeamById(teamId);
  if (!result) {
    res.status(404).json({ success: false, message: 'Team not found.' });
    return;
  }

  const collected = new Set(result.team.collectedTargetIds);
  let nearest: { target: HeistTarget; distance: number } | null = null;
  for (const target of targetService.getAllTargets()) {
    if (collected.has(target.id)) continue;
    const distance = calculateDistanceMeters(lat, lon, target.latitude, target.longitude);
    if (distance <= target.radiusMeters && (!nearest || distance < nearest.distance)) {
      nearest = { target, distance };
    }
  }

  const hasClue = !!nearest && result.team.clues.some((c) => c.targetId === nearest!.target.id);
  res.json({
    success: true,
    target: nearest ? toPublicTarget(nearest.target) : null,
    distanceMeters: nearest ? Math.round(nearest.distance) : null,
    hasClue,
  });
});

// POST /api/objects/collect
objectRouter.post('/collect', async (req: Request, res: Response) => {
  const { teamId } = getSession(res);
  const { targetId, objectId, latitude, longitude, answer } = req.body;
  const id = targetId || objectId;

  if (!id || typeof latitude !== 'number' || typeof longitude !== 'number') {
    res.status(400).json({
      success: false,
      message: 'Missing required parameters: targetId, latitude, longitude.',
    });
    return;
  }

  try {
    const result = await teamService.collectTarget(teamId, id, latitude, longitude, answer);

    if (!result.success) {
      res.status(400).json(result);
      return;
    }

    res.json(result);
  } catch (error) {
    console.error('[objectRouter] Collect error:', error);
    res.status(500).json({ success: false, message: 'Internal error processing collection.' });
  }
});
