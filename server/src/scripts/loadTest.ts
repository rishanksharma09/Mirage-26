/**
 * Load test: simulates many players against a running server.
 *
 *   npm run loadtest -- --players 2000 --duration 120
 *   npm run loadtest -- --cleanup              (removes the test teams afterwards)
 *
 * Options:
 *   --url <http://localhost:4000>  server to test (it must run with ALLOW_DEV_LOGIN=true)
 *   --players <2000>               simulated players
 *   --team-size <4>                players per team
 *   --duration <120>               seconds to run after everyone is connected
 *   --nearby-every <10>            seconds between a player's nearby checks (the app does ~10-15s)
 *   --collect-every <120>          seconds between a team's collection attempts
 *   --cleanup                      delete all load-test teams (code LT####) and exit
 *
 * Test teams are created through dev login with codes LT0001, LT0002, ...
 */
import 'dotenv/config';
import { io, Socket } from 'socket.io-client';
import type { HeistTarget } from '@mirage/shared';
import { targetService } from '../services/targetService.js';

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const URL = opt('url', 'http://localhost:4000');
const PLAYERS = Number(opt('players', '2000'));
const TEAM_SIZE = Number(opt('team-size', '4'));
const DURATION_S = Number(opt('duration', '120'));
const NEARBY_EVERY_S = Number(opt('nearby-every', '10'));
const COLLECT_EVERY_S = Number(opt('collect-every', '120'));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (ms: number) => ms * (0.5 + Math.random());

// ── Stats ──────────────────────────────────────────────────────────────
class Stat {
  samples: number[] = [];
  errors = 0;
  add(ms: number) { this.samples.push(ms); }
  summary() {
    const s = [...this.samples].sort((a, b) => a - b);
    const p = (q: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(0) : '-');
    return `n=${s.length} errors=${this.errors} p50=${p(0.5)}ms p95=${p(0.95)}ms p99=${p(0.99)}ms max=${p(1)}ms`;
  }
}
const stats = {
  login: new Stat(),
  connect: new Stat(),
  nearby: new Stat(),
  collect: new Stat(),
};
const counters = { teamState: 0, leaderboard: 0, rank: 0, disconnects: 0, nearbyHits: 0, collected: 0, rejected: 0 };

async function pool<T>(items: T[], concurrency: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (i < items.length) await fn(items[i++]);
    })
  );
}

// ── Cleanup mode ───────────────────────────────────────────────────────
async function cleanup() {
  const { pool: pg } = await import('../db/postgres.js');
  const { redis, connectRedis, REDIS_KEYS } = await import('../db/redis.js');
  const res = await pg.query(`DELETE FROM teams WHERE code ~ '^LT[0-9]{4}$' AND name LIKE 'Load Test %' RETURNING id`);
  if (await connectRedis()) {
    for (const r of res.rows) await redis.del(REDIS_KEYS.COLLECTED(r.id));
    await redis.set(REDIS_KEYS.LEADERBOARD_DIRTY, '1');
    redis.disconnect();
  }
  console.log(`Deleted ${res.rows.length} load-test teams (with their clues and collections).`);
  await pg.end();
}

// ── Simulation ─────────────────────────────────────────────────────────
interface Player {
  index: number;
  teamIndex: number;
  token: string;
  teamId: string;
  socket?: Socket;
}

async function http(path: string, init: RequestInit = {}, token?: string) {
  const res = await fetch(`${URL}/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function health() {
  try {
    return (await http('/health')).body;
  } catch {
    return null;
  }
}

async function main() {
  if (args.includes('--cleanup')) return cleanup();

  const targets: HeistTarget[] = targetService.getAllTargets();
  if (!targets.length) throw new Error('No targets loaded (run from server/ so data/targets.json is found).');
  const teams = Math.ceil(PLAYERS / TEAM_SIZE);
  console.log(`Load test: ${PLAYERS} players in ${teams} teams against ${URL} for ${DURATION_S}s`);

  const cfg = await http('/auth/config');
  if (!cfg.body.devLogin) throw new Error('Server must run with ALLOW_DEV_LOGIN=true.');
  const before = await health();
  console.log(`Server before: ${JSON.stringify(before?.process)}`);

  // 1. Sign in (first member creates the team)
  const players: Player[] = [];
  const code = (t: number) => `LT${String(t + 1).padStart(4, '0')}`;
  const login = async (index: number) => {
    const teamIndex = Math.floor(index / TEAM_SIZE);
    const t0 = performance.now();
    try {
      const { status, body } = await http('/auth/dev-login', {
        method: 'POST',
        body: JSON.stringify({ code: code(teamIndex), teamName: `Load Test ${teamIndex + 1}` }),
      });
      if (status !== 200) throw new Error(body.error || String(status));
      stats.login.add(performance.now() - t0);
      players.push({ index, teamIndex, token: body.token, teamId: body.state.team.id });
    } catch {
      stats.login.errors++;
    }
  };
  // Team creators first (sequential per team avoids racing two creators), then the rest
  const creators = Array.from({ length: teams }, (_, t) => t * TEAM_SIZE).filter((i) => i < PLAYERS);
  const others = Array.from({ length: PLAYERS }, (_, i) => i).filter((i) => i % TEAM_SIZE !== 0);
  let t = performance.now();
  await pool(creators, 25, login);
  await pool(others, 50, login);
  console.log(`Signed in ${players.length}/${PLAYERS} in ${((performance.now() - t) / 1000).toFixed(1)}s  login: ${stats.login.summary()}`);

  // Collections are only accepted while the game clock runs
  const clock = players[0] ? (await http('/game', {}, players[0].token)).body.clock : null;
  if (clock?.status !== 'running') {
    console.warn(`
!! The game clock is "${clock?.status ?? 'unknown'}": collections will be rejected. Start the game in the admin panel first.
`);
  }

  // 2. Open sockets
  t = performance.now();
  await pool(players, 100, async (p) => {
    const t0 = performance.now();
    await new Promise<void>((resolve) => {
      const socket = io(URL, { auth: { token: p.token }, transports: ['websocket'], reconnection: true });
      const timer = setTimeout(() => { stats.connect.errors++; resolve(); }, 20_000);
      socket.once('connect', () => { clearTimeout(timer); stats.connect.add(performance.now() - t0); resolve(); });
      socket.on('team:state', () => counters.teamState++);
      socket.on('leaderboard:update', () => counters.leaderboard++);
      socket.on('leaderboard:rank', () => counters.rank++);
      socket.on('disconnect', () => counters.disconnects++);
      p.socket = socket;
    });
  });
  console.log(`Connected sockets in ${((performance.now() - t) / 1000).toFixed(1)}s  connect: ${stats.connect.summary()}`);
  const connected = await health();
  console.log(`Server with all sockets: ${JSON.stringify(connected?.process)}`);

  // 3. Play
  const endAt = Date.now() + DURATION_S * 1000;
  const memSamples: number[] = [];
  const monitor = setInterval(async () => {
    const h = await health();
    if (h?.process) memSamples.push(h.process.memoryMb);
  }, 5000);

  const nearbyLoop = async (p: Player) => {
    await sleep(Math.random() * NEARBY_EVERY_S * 1000);
    while (Date.now() < endAt) {
      // 30% of checks happen standing at a real object, the rest wandering campus
      const at = targets[Math.floor(Math.random() * targets.length)];
      const onSpot = Math.random() < 0.3;
      const lat = at.latitude + (onSpot ? 0 : (Math.random() - 0.5) * 0.004);
      const lon = at.longitude + (onSpot ? 0 : (Math.random() - 0.5) * 0.004);
      const t0 = performance.now();
      try {
        const res: any = await p.socket!.timeout(10_000).emitWithAck('nearby:check', { latitude: lat, longitude: lon });
        stats.nearby.add(performance.now() - t0);
        if (res?.target) counters.nearbyHits++;
      } catch {
        stats.nearby.errors++;
      }
      await sleep(jitter(NEARBY_EVERY_S * 1000));
    }
  };

  const teamLeads = players.filter((p) => p.index % TEAM_SIZE === 0);
  const collectLoop = async (p: Player) => {
    const order = [...targets].sort(() => Math.random() - 0.5);
    let next = 0;
    await sleep(Math.random() * COLLECT_EVERY_S * 1000);
    while (Date.now() < endAt && next < order.length) {
      const target = order[next];
      const wrong = Math.random() < 0.2; // 1 in 5 attempts is a wrong answer
      const t0 = performance.now();
      try {
        const { status, body } = await http('/objects/collect', {
          method: 'POST',
          body: JSON.stringify({
            targetId: target.id,
            latitude: target.latitude,
            longitude: target.longitude,
            accuracy: 10,
            answer: wrong ? 'definitely wrong' : target.answer,
          }),
        }, p.token);
        stats.collect.add(performance.now() - t0);
        if (status === 200 && body.success) { counters.collected++; next++; }
        else if (status >= 500) stats.collect.errors++;
        else { counters.rejected++; if (!wrong) next++; }
      } catch {
        stats.collect.errors++;
      }
      await sleep(jitter(COLLECT_EVERY_S * 1000));
    }
  };

  console.log(`Playing for ${DURATION_S}s...`);
  await Promise.all([...players.map(nearbyLoop), ...teamLeads.map(collectLoop)]);
  clearInterval(monitor);

  const after = await health();
  players.forEach((p) => p.socket?.close());

  const secs = DURATION_S;
  console.log('\n──────── Results ────────');
  console.log(`login   : ${stats.login.summary()}`);
  console.log(`connect : ${stats.connect.summary()}`);
  console.log(`nearby  : ${stats.nearby.summary()}  (~${(stats.nearby.samples.length / secs).toFixed(0)}/s, ${counters.nearbyHits} found an object)`);
  console.log(`collect : ${stats.collect.summary()}  (~${(stats.collect.samples.length / secs).toFixed(1)}/s, ${counters.collected} collected, ${counters.rejected} rejected)`);
  console.log(`pushed  : team:state=${counters.teamState} leaderboard=${counters.leaderboard} rank=${counters.rank} disconnects=${counters.disconnects}`);
  console.log(`server  : memory peak=${Math.max(...memSamples, after?.process?.memoryMb ?? 0)}MB end=${after?.process?.memoryMb}MB sockets=${connected?.process?.sockets}`);
  console.log('\nRemove the test teams with: npm run loadtest -- --cleanup');
  process.exit(0);
}

main().catch((err) => {
  console.error('Load test failed:', err.message);
  process.exit(1);
});
