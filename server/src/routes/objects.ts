import { Router, Request, Response } from 'express';
import { targetService } from '../services/targetService.js';
import { teamService } from '../services/teamService.js';

export const objectRouter = Router();


objectRouter.get('/', (_req: Request, res: Response) => {
  const targets = targetService.getAllTargets();
  res.json({ success: true, targets, objects: targets });
});

// POST /api/objects/collect
objectRouter.post('/collect', async (req: Request, res: Response) => {
  const { teamId, targetId, objectId, latitude, longitude, answer } = req.body;
  const id = targetId || objectId;

  if (!teamId || !id || typeof latitude !== 'number' || typeof longitude !== 'number') {
    res.status(400).json({
      success: false,
      message: 'Missing required parameters: teamId, targetId, latitude, longitude.',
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
