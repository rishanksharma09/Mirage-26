import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/admin.js';
import { startSecurityScan, toPublicSecurityScan } from '../services/securityScan.js';
import { broadcastPowerUpActivated, broadcastSecurityScanStarted } from '../services/realtime.js';
import { activateGlobalPowerUp, GLOBAL_POWER_UP_FLAGS, GlobalPowerUpFlag } from '../services/globalPowerUp.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

/** POST /api/admin/security-scan */
adminRouter.post('/security-scan', async (req: Request, res: Response) => {
  const {
    latitude,
    longitude,
    locationName,
    radius,
    radiusMeters,
    timeLimit,
    timeLimitMinutes,
    question,
    answer,
  } = req.body || {};

  const scanRadius = radiusMeters ?? radius;
  const limitMinutes = timeLimitMinutes ?? timeLimit;
  if (
    !Number.isFinite(Number(latitude)) ||
    !Number.isFinite(Number(longitude)) ||
    !Number.isFinite(Number(scanRadius)) ||
    !Number.isFinite(Number(limitMinutes)) ||
    Number(scanRadius) <= 0 ||
    Number(limitMinutes) <= 0 ||
    typeof locationName !== 'string' ||
    !locationName.trim() ||
    typeof question !== 'string' ||
    !question.trim() ||
    typeof answer !== 'string' ||
    !answer.trim()
  ) {
    res.status(400).json({
      success: false,
      error: 'latitude, longitude, locationName, radiusMeters, timeLimitMinutes, question and answer are required.',
    });
    return;
  }

  try {
    const scan = await startSecurityScan({
      latitude: Number(latitude),
      longitude: Number(longitude),
      locationName,
      radiusMeters: Number(scanRadius),
      timeLimitMinutes: Number(limitMinutes),
      question,
      answer,
    });
    const publicScan = toPublicSecurityScan(scan);
    broadcastSecurityScanStarted(publicScan);
    res.json({ success: true, scan: publicScan });
  } catch (error) {
    console.error('[adminRouter] Security scan start error:', error);
    res.status(503).json({ success: false, error: 'Could not start security scan. Redis must be available.' });
  }
});

/** POST /api/admin/powerup { flag: "2X_SCORE", minutes: 10 } */
adminRouter.post('/powerup', async (req: Request, res: Response) => {
  const flag = req.body?.flag;
  const minutes = Number(req.body?.minutes);
  if (typeof flag !== 'string' || !GLOBAL_POWER_UP_FLAGS.includes(flag as GlobalPowerUpFlag)) {
    res.status(400).json({
      success: false,
      error: `Unsupported power-up flag. Supported flags: ${GLOBAL_POWER_UP_FLAGS.join(', ')}.`,
    });
    return;
  }
  if (!Number.isFinite(minutes) || minutes <= 0) {
    res.status(400).json({ success: false, error: 'A positive power-up duration in minutes is required.' });
    return;
  }

  try {
    const powerUp = await activateGlobalPowerUp(flag as GlobalPowerUpFlag, minutes);
    broadcastPowerUpActivated(powerUp);
    res.json({ success: true, flag, minutes, powerUp, message: `${powerUp.name} activated for ${minutes} minutes.` });
  } catch (error) {
    console.error('[adminRouter] Power-up activation error:', error);
    res.status(503).json({ success: false, error: 'Could not activate power-up. Redis must be available.' });
  }
});
