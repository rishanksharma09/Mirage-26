import { Request, Response, NextFunction } from 'express';
import { verifySession, SessionClaims } from '../services/authService.js';

export function getSession(res: Response): SessionClaims {
  return res.locals.session as SessionClaims;
}


export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = token ? verifySession(token) : null;

  if (!session) {
    res.status(401).json({ success: false, error: 'Not signed in or session expired.' });
    return;
  }
  res.locals.session = session;
  next();
}
