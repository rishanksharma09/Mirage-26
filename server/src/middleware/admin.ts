import { Request, Response, NextFunction } from 'express';
import { byIp, hit, peek, sendTooMany } from './rateLimit.js';

/** Wrong admin tokens allowed per IP before it is locked out for the rest of the window. */
const MAX_FAILED_ATTEMPTS = 10;
const FAILED_WINDOW_MS = 15 * 60_000;

/**
 * Admin routes use a separate bearer token; player JWTs are not accepted.
 * Wrong tokens are counted per IP: after MAX_FAILED_ATTEMPTS in 15 minutes that IP gets
 * 429 until the window ends, so the token can't be guessed. Correct requests are not limited.
 */
export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const failKey = `admin-fail:${byIp(req)}`;
  const failed = await peek(failKey);
  if (failed.count >= MAX_FAILED_ATTEMPTS) {
    return sendTooMany(res, failed.resetInMs, 'Too many wrong admin tokens. Try again later.');
  }

  const configured = process.env.ADMIN_TOKEN;
  const header = req.headers.authorization || '';
  const supplied = header.startsWith('Bearer ')
    ? header.slice(7)
    : typeof req.headers['x-admin-token'] === 'string'
    ? req.headers['x-admin-token']
    : '';

  if (!configured || !supplied || supplied !== configured) {
    if (supplied) await hit(failKey, FAILED_WINDOW_MS); // only real guesses count, not empty requests
    res.status(401).json({ success: false, error: 'Admin authorization required.' });
    return;
  }
  next();
}
