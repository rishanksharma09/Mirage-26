import { query } from '../db/postgres.js';
import { redis, isRedisReady, REDIS_KEYS } from '../db/redis.js';

// (Re)build the cache whenever Redis (re)connects, e.g. after a Redis restart mid-game.
redis.on('ready', () => {
  void warmCollectedCache();
});

/**
 * Redis cache of which objects each team has collected, so nearby checks
 * (hundreds per second at 2,000 players) never touch Postgres.
 *
 * Postgres is the source of truth: the cache is rebuilt from it on startup and
 * rewritten in full after every collection, so a missed write heals itself.
 * If Redis is down, reads fall back to Postgres.
 */

/** Rebuilds every team's set from Postgres. Run on server start. */
export async function warmCollectedCache(): Promise<void> {
  if (!isRedisReady()) {
    console.warn('[CollectedCache] Redis not ready; nearby checks will read Postgres until it is.');
    return;
  }
  try {
    const res = await query(
      `SELECT t.id, COALESCE(array_agg(c.target_id) FILTER (WHERE c.target_id IS NOT NULL), '{}') AS ids
       FROM teams t LEFT JOIN collections c ON c.team_id = t.id
       GROUP BY t.id`
    );
    const pipeline = redis.multi();
    for (const row of res.rows) {
      pipeline.del(REDIS_KEYS.COLLECTED(row.id));
      if (row.ids.length) pipeline.sadd(REDIS_KEYS.COLLECTED(row.id), ...row.ids);
    }
    await pipeline.exec();
    console.log(`[CollectedCache] Warmed ${res.rows.length} teams from Postgres.`);
  } catch (err) {
    console.warn('[CollectedCache] Warm-up failed (falling back to Postgres reads):', (err as Error).message);
  }
}

/** Replaces a team's cached set with the authoritative list just read from Postgres. */
export async function setCollected(teamId: string, targetIds: string[]): Promise<void> {
  if (!isRedisReady()) return;
  try {
    const tx = redis.multi().del(REDIS_KEYS.COLLECTED(teamId));
    if (targetIds.length) tx.sadd(REDIS_KEYS.COLLECTED(teamId), ...targetIds);
    await tx.exec();
  } catch {
    // Next collection or restart rewrites it; reads fall back meanwhile
  }
}

export async function getCollected(teamId: string): Promise<Set<string>> {
  if (isRedisReady()) {
    try {
      return new Set(await redis.smembers(REDIS_KEYS.COLLECTED(teamId)));
    } catch {
      // fall through to Postgres
    }
  }
  try {
    const res = await query(`SELECT target_id FROM collections WHERE team_id = $1`, [teamId]);
    return new Set(res.rows.map((r: any) => r.target_id));
  } catch {
    return new Set();
  }
}
