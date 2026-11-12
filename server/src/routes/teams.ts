import { Router, Request, Response } from 'express';
import { teamService } from '../services/teamService.js';

export const teamRouter = Router();

// POST /api/teams/login
teamRouter.post('/login', async (req: Request, res: Response) => {
  const { code, teamName } = req.body;

  if (!code || typeof code !== 'string') {
    res.status(400).json({ success: false, error: 'A team access code is required.' });
    return;
  }

  try {
    const result = await teamService.login(code, teamName);

    if (!result) {
      res.status(401).json({
        success: false,
        error: 'Invalid team code. Please check your credentials (e.g. ALPHA1, BRAVO2).',
      });
      return;
    }

    res.json({
      success: true,
      team: result.team,
      currentTarget: result.currentTarget,
      currentClue: result.currentTarget,
    });
  } catch (error) {
    console.error('[teamRouter] Login error:', error);
    res.status(500).json({ success: false, error: 'Internal server error during login.' });
  }
});

// GET /api/teams/me
teamRouter.get('/me', async (req: Request, res: Response) => {
  const teamId = req.query.teamId as string;

  if (!teamId) {
    res.status(400).json({ success: false, error: 'teamId query parameter required.' });
    return;
  }

  try {
    const result = await teamService.getTeamById(teamId);

    if (!result) {
      res.status(404).json({ success: false, error: 'Team not found.' });
      return;
    }

    res.json({
      success: true,
      team: result.team,
      currentTarget: result.currentTarget,
      currentClue: result.currentTarget,
    });
  } catch (error) {
    console.error('[teamRouter] Get team error:', error);
    res.status(500).json({ success: false, error: 'Internal server error.' });
  }
});

