import { Router, Request, Response } from 'express';
import { requireAuth, getSession } from '../middleware/auth.js';
import { getLeaderboardFor } from '../services/leaderboard.js';

export const leaderboardRouter = Router();

// GET /api/leaderboard — top of the table plus the caller's own row (cached; no DB query when Redis is up)
leaderboardRouter.get('/', requireAuth, async (_req: Request, res: Response) => {
  try {
    const { snapshot, self } = await getLeaderboardFor(getSession(res).teamId);
    res.json({ success: true, standings: snapshot.top, totalTeams: snapshot.totalTeams, self });
  } catch (error) {
    console.error('[leaderboardRouter] Error:', error);
    res.status(500).json({ success: false, error: 'Could not load leaderboard.' });
  }
});
