import Redis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 5) {
      console.warn('[Redis] Max reconnect attempts reached. Operating in fallback mode.');
      return null;
    }
    return Math.min(times * 200, 2000);
  },
  lazyConnect: true,
});

redis.on('connect', () => {
  console.log('[Redis] Connected successfully.');
});

redis.on('error', (err) => {
  console.warn('[Redis] Connection warning (Redis may be offline):', err.message);
});


export const REDIS_KEYS = {
  LEADERBOARD: 'mirage:leaderboard',
  POWER_UP: 'mirage:powerup:active',
  SECURITY_SCAN: 'mirage:security:scan',
  TEAM_SESSION: (teamId: string) => `mirage:team:${teamId}:session`,
};


export async function updateLeaderboardScore(teamId: string, score: number): Promise<void> {
  try {
    await redis.zadd(REDIS_KEYS.LEADERBOARD, score, teamId);
  } catch (err) {
    // Redis optional / fallback to memory/postgres
  }
}


export async function getTopLeaderboard(topN: number = 20): Promise<Array<{ teamId: string; score: number; rank: number }>> {
  try {
    const raw = await redis.zrevrange(REDIS_KEYS.LEADERBOARD, 0, topN - 1, 'WITHSCORES');
    const result: Array<{ teamId: string; score: number; rank: number }> = [];

    for (let i = 0; i < raw.length; i += 2) {
      result.push({
        teamId: raw[i],
        score: parseFloat(raw[i + 1]),
        rank: result.length + 1,
      });
    }
    return result;
  } catch {
    return [];
  }
}

