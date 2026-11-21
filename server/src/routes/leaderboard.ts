import { Router, Request, Response } from 'express';
import { requireAuth, getSession } from '../middleware/auth.js';
import { getLeaderboardFor, isLeaderboardVisible } from '../services/leaderboard.js';

export const leaderboardRouter = Router();

// GET /api/leaderboard — top of the table plus the caller's own row (cached; no DB query when Redis is up)
// Also returns `visible` so the client can gate the leaderboard tab.
leaderboardRouter.get('/', requireAuth, async (_req: Request, res: Response) => {
  try {
    const [{ snapshot, self }, visible] = await Promise.all([
      getLeaderboardFor(getSession(res).teamId),
      isLeaderboardVisible(),
    ]);
    res.json({ success: true, standings: snapshot.top, totalTeams: snapshot.totalTeams, self, visible });
  } catch (error) {
    console.error('[leaderboardRouter] Error:', error);
    res.status(500).json({ success: false, error: 'Could not load leaderboard.' });
  }
});
