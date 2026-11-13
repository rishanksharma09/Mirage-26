import { Request, Response, NextFunction } from 'express';

/** Admin routes use a separate bearer token; player JWTs are not accepted. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const configured = process.env.ADMIN_TOKEN;
  const header = req.headers.authorization || '';
  const supplied = header.startsWith('Bearer ')
    ? header.slice(7)
    : typeof req.headers['x-admin-token'] === 'string'
    ? req.headers['x-admin-token']
    : '';

  if (!configured || !supplied || supplied !== configured) {
    res.status(401).json({ success: false, error: 'Admin authorization required.' });
    return;
  }
  next();
}
