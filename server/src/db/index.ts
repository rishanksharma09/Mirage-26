export * from './postgres.js';
export * from './redis.js';

import { pool } from './postgres.js';
import { redis } from './redis.js';

export async function checkDatabaseConnections(): Promise<{ postgres: boolean; redis: boolean }> {
  let postgresOk = false;
  let redisOk = false;

  try {
    const res = await pool.query('SELECT 1 AS connected');
    postgresOk = res.rows[0]?.connected === 1;
  } catch (err) {
    postgresOk = false;
  }

  try {
    const pong = await redis.ping();
    redisOk = pong === 'PONG';
  } catch (err) {
    redisOk = false;
  }

  return { postgres: postgresOk, redis: redisOk };
}

