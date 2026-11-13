import http from 'node:http';
import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initPostgres, checkDatabaseConnections } from './db/index.js';
import { authRouter } from './routes/auth.js';
import { teamRouter } from './routes/teams.js';
import { objectRouter } from './routes/objects.js';

dotenv.config();

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json());

// Routes
app.use('/api/auth', authRouter);
app.use('/api/teams', teamRouter);
app.use('/api/objects', objectRouter);

// Health check endpoint showing server and database status
app.get('/api/health', async (_req: Request, res: Response) => {
  const dbStatus = await checkDatabaseConnections();
  res.json({
    status: 'ok',
    message: 'MIRAGE: The Heist server is online',
    databases: dbStatus,
    timestamp: new Date().toISOString(),
  });
});

server.listen(PORT, async () => {
  console.log(`🎯 MIRAGE Server running on http://localhost:${PORT}`);
  await initPostgres();
});

export { app, server };
