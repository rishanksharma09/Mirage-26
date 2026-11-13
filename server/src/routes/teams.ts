import { Router, Request, Response } from 'express';
import { teamService } from '../services/teamService.js';
import { requireAuth, getSession } from '../middleware/auth.js';

export const teamRouter = Router();

// Login lives in routes/auth.ts (Google sign-in, plus dev-only PIN login).

// GET /api/teams/me — the signed-in player's team
teamRouter.get('/me', requireAuth, async (_req: Request, res: Response) => {
  const { teamId } = getSession(res);

  try {
    const result = await teamService.getTeamById(teamId);

    if (!result) {
      res.status(404).json({ success: false, error: 'Team not found.' });
      return;
    }

    res.json({
      success: true,
      team: result.team,
      clueTargets: result.clueTargets,
    });
  } catch (error) {
    console.error('[teamRouter] Get team error:', error);
    res.status(500).json({ success: false, error: 'Internal server error.' });
  }
});
