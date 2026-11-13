import { Router, Request, Response } from 'express';
import {
  AuthError,
  devToolsEnabled,
  findPortalTeamByEmail,
  getGoogleClientId,
  signSession,
  verifyGoogleCredential,
} from '../services/authService.js';
import { teamService } from '../services/teamService.js';
import { markLeaderboardDirty } from '../services/leaderboard.js';

export const authRouter = Router();

const devLoginEnabled = devToolsEnabled;

// GET /api/auth/config — public settings the login screen needs
authRouter.get('/config', (_req: Request, res: Response) => {
  res.json({ success: true, googleClientId: getGoogleClientId(), devLogin: devLoginEnabled() });
});

// POST /api/auth/google { credential } — Google ID token from Google Identity Services
authRouter.post('/google', async (req: Request, res: Response) => {
  const { credential } = req.body;
  if (!credential || typeof credential !== 'string') {
    res.status(400).json({ success: false, error: 'Missing Google credential.' });
    return;
  }

  try {
    const identity = await verifyGoogleCredential(credential);
    const portalTeam = await findPortalTeamByEmail(identity.email);
    const state = await teamService.enterPortalTeam(portalTeam);

    const token = signSession({
      teamId: state.team.id,
      userId: portalTeam.userId,
      email: identity.email,
      name: identity.name,
    });

    res.json({
      success: true,
      token,
      player: { email: identity.email, name: identity.name, picture: identity.picture },
      state,
    });
    void markLeaderboardDirty(); // a team entering for the first time appears on the board
  } catch (err) {
    if (err instanceof AuthError) {
      res.status(err.status).json({ success: false, error: err.message });
      return;
    }
    console.error('[authRouter] Google login error:', err);
    res.status(500).json({ success: false, error: 'Sign-in failed. Please try again.' });
  }
});

// POST /api/auth/dev-login { code, teamName? } — local testing only (ALLOW_DEV_LOGIN=true)
authRouter.post('/dev-login', async (req: Request, res: Response) => {
  if (!devLoginEnabled()) {
    res.status(404).json({ success: false, error: 'Not found.' });
    return;
  }

  const { code, teamName } = req.body;
  if (!code || typeof code !== 'string') {
    res.status(400).json({ success: false, error: 'A team access code is required.' });
    return;
  }

  try {
    const result = await teamService.login(code, teamName);
    const token = signSession({ teamId: result.team.id, userId: 'dev', email: 'dev@localhost', name: 'Dev Player' });
    res.json({ success: true, token, player: { email: 'dev@localhost', name: 'Dev Player' }, state: result });
    void markLeaderboardDirty();
  } catch (error) {
    console.error('[authRouter] Dev login error:', error);
    res.status(500).json({ success: false, error: 'Internal server error during login.' });
  }
});
