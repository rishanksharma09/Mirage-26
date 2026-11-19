import http from 'node:http';
import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initPostgres, checkDatabaseConnections, connectRedis } from './db/index.js';
import { authRouter } from './routes/auth.js';
import { teamRouter } from './routes/teams.js';
import { objectRouter } from './routes/objects.js';
import { leaderboardRouter } from './routes/leaderboard.js';
import { adminRouter } from './routes/admin.js';
import { initRealtime, connectionCount } from './services/realtime.js';
import './services/collectedCache.js'; // warms the Redis cache whenever Redis connects
import { initGameClock, getGameClock } from './services/gameClock.js';
import { requireAuth } from './middleware/auth.js';
import { rateLimit, byIp, byPlayer } from './middleware/rateLimit.js';

dotenv.config();

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 4000;
// Comma-separated list, e.g. "https://mirage.vercel.app,http://localhost:5173"
const CLIENT_ORIGIN = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// Behind Nginx / Docker the TCP peer is the proxy; read the player's IP from X-Forwarded-For,
// but only when the request comes from a local or private-network proxy (never from the internet).
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, uniquelocal');

app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json());

// ── Rate limits ─────────────────────────────────────────────────────────
// Sign-in by IP: many players share one campus IP, so the limit is high and only stops floods.
const signInLimit = rateLimit({
  name: 'signin',
  windowMs: 60_000,
  max: Number(process.env.SIGNIN_LIMIT_PER_MINUTE) || 300,
  key: byIp,
  message: 'Too many sign-in attempts from this network. Wait a minute and try again.',
});
app.use('/api/auth/google', signInLimit);
app.use('/api/auth/dev-login', signInLimit);
// Game requests per player (not per IP): far above normal play, stops a phone stuck in a loop.
const playerLimit = rateLimit({
  name: 'player',
  windowMs: 60_000,
  max: Number(process.env.PLAYER_LIMIT_PER_MINUTE) || 60,
  key: byPlayer,
  message: 'Too many requests. Slow down and try again in a few seconds.',
});
app.use(['/api/teams', '/api/objects', '/api/leaderboard', '/api/game'], playerLimit);

// Routes
app.use('/api/auth', authRouter);
app.use('/api/teams', teamRouter);
app.use('/api/objects', objectRouter);
app.use('/api/leaderboard', leaderboardRouter);

// GET /api/game — the official game clock (phones also get it live over the socket)
app.get('/api/game', requireAuth, (_req: Request, res: Response) => {
  res.json({ success: true, clock: getGameClock() });
});
app.use('/api/admin', adminRouter);

// Health check endpoint showing server and database status
app.get('/api/health', async (_req: Request, res: Response) => {
  const dbStatus = await checkDatabaseConnections();
  res.json({
    status: 'ok',
    message: 'MIRAGE: The Heist server is online',
    databases: dbStatus,
    process: {
      pid: process.pid,
      sockets: connectionCount(),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      uptimeSeconds: Math.round(process.uptime()),
    },
    timestamp: new Date().toISOString(),
  });
});

initRealtime(server, CLIENT_ORIGIN);

server.listen(PORT, async () => {
  console.log(`🎯 MIRAGE Server running on http://localhost:${PORT}`);
  await initPostgres();
  await initGameClock();
  await connectRedis(); // on 'ready' the collected-object cache is rebuilt from Postgres
});

export { app, server };
