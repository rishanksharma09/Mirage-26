import type http from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import {
  GAME_CONSTANTS,
  type ClientToServerEvents,
  type NearbyResult,
  type SecurityNearbyResult,
  type ServerToClientEvents,
  type TeamState,
  type ActivePowerUp,
} from '@mirage/shared';
import { verifySession, SessionClaims, devToolsEnabled } from './authService.js';
import { checkMovement } from './movement.js';
import { teamService } from './teamService.js';
import { findNearby } from './nearby.js';
import { recordSighting } from './sightings.js';
import { startLeaderboardBroadcaster, getLeaderboardFor } from './leaderboard.js';
import { createRedisConnection } from '../db/redis.js';
import { getGameClock, onGameClockChanged } from './gameClock.js';
import { getActiveHotZone, onHotZoneChanged } from './hotZone.js';
import {
  answerSecurityScan,
  findNearbySecurityScan,
  getActiveSecurityScan,
  toPublicSecurityScan,
  onSecurityScanFinalized,
} from './securityScan.js';

interface SocketData {
  session: SessionClaims;
  lastNearbyAt: number;
  lastNearby: NearbyResult | null;
  lastSecurityScanId: string | null;
}

type GameServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

let io: GameServer | null = null;

const teamRoom = (teamId: string) => `team:${teamId}`;
const EMPTY_NEARBY: NearbyResult = { target: null, distanceMeters: null };

/**
 * Socket.IO for live updates and nearby checks.
 *  - Clients connect with `auth: { token }` and join their team's room.
 *  - `nearby:check` answers which object the player stands at (Redis + math, no Postgres).
 *  - Set SOCKET_REDIS_ADAPTER=true when running several Node processes (e.g. PM2 cluster)
 *    so rooms and broadcasts span all of them.
 */
export function initRealtime(server: http.Server, clientOrigin: string | string[]): void {
  io = new Server(server, {
    cors: { origin: clientOrigin, credentials: true },
    transports: ['websocket'], // skip HTTP long-polling: fewer requests per player
    pingInterval: 25_000,
    pingTimeout: 20_000,
    maxHttpBufferSize: 10_000, // clients only send tiny payloads
  });

  if (process.env.SOCKET_REDIS_ADAPTER === 'true') {
    io.adapter(createAdapter(createRedisConnection(), createRedisConnection()));
    console.log('[Realtime] Using Redis adapter (multi-process mode).');
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const session = typeof token === 'string' ? verifySession(token) : null;
    if (!session) return next(new Error('unauthorized'));
    socket.data.session = session;
    socket.data.lastNearbyAt = 0;
    socket.data.lastNearby = null;
    socket.data.lastSecurityScanId = null;
    next();
  });

  io.on('connection', async (socket) => {
    const { teamId } = socket.data.session;
    socket.join(teamRoom(teamId));

    socket.on('nearby:check', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const lat = Number(payload?.latitude);
      const lon = Number(payload?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return ack(EMPTY_NEARBY);

      // Per-connection throttle: a misbehaving client can't flood the server
      const now = Date.now();
      if (now - socket.data.lastNearbyAt < GAME_CONSTANTS.LIVE.NEARBY_MIN_INTERVAL_MS) {
        return ack(socket.data.lastNearby ?? EMPTY_NEARBY);
      }
      socket.data.lastNearbyAt = now;

      try {
        // Anti-teleport: a position the player could not have reached this fast finds nothing.
        // (Off in local test mode, which simulates jumping between objects.)
        if (!devToolsEnabled()) {
          const accuracy = Number(payload?.accuracy);
          const verdict = await checkMovement(
            `${teamId}:${socket.data.session.email}`,
            lat,
            lon,
            Number.isFinite(accuracy) ? accuracy : undefined
          );
          if (verdict === 'rough_fix') {
            // Too imprecise to place the player: nothing found, and the track is left alone
            socket.data.lastNearby = EMPTY_NEARBY;
            return ack(EMPTY_NEARBY);
          }
          if (verdict === 'too_soon') return ack(socket.data.lastNearby ?? EMPTY_NEARBY);
          if (verdict === 'implausible') {
            socket.data.lastNearby = EMPTY_NEARBY;
            ack(EMPTY_NEARBY);
            socket.emit('security:nearby', { scan: null, distanceMeters: null });
            return;
          }
        }

        const result = await findNearby(teamId, lat, lon);
        socket.data.lastNearby = result;
        ack(result);
        // The camera will show this object: remember it so a small GPS drift while answering is forgiven
        if (result.target) void recordSighting(teamId, result.target.id);

        const securityResult: SecurityNearbyResult = await findNearbySecurityScan(lat, lon);
        socket.emit('security:nearby', securityResult);
        if (securityResult.scan) void recordSighting(teamId, `security:${securityResult.scan.id}`);
      } catch {
        ack(socket.data.lastNearby ?? EMPTY_NEARBY);
      }
    });

    socket.on('security:answer', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const result = await answerSecurityScan(
        teamId,
        socket.data.session.email,
        String(payload?.scanId || ''),
        Number(payload?.latitude),
        Number(payload?.longitude),
        String(payload?.answer || '')
      );
      ack(result);
      if (result.state) emitTeamState(result.state);
    });

    // Send fresh state on (re)connect so a phone that slept catches up.
    socket.emit('game:state', getGameClock());
    try {
      const state = await teamService.getTeamState(teamId);
      if (state) socket.emit('team:state', state);
      const { snapshot, self } = await getLeaderboardFor(teamId);
      socket.emit('leaderboard:update', snapshot);
      socket.emit('leaderboard:rank', self);
      const hotZone = await getActiveHotZone();
      if (hotZone) socket.emit('hotzone:started', hotZone);
      const activeScan = await getActiveSecurityScan();
      if (activeScan) socket.emit('security:started', toPublicSecurityScan(activeScan));
    } catch (err) {
      console.error('[Realtime] Initial sync failed:', (err as Error).message);
    }
  });

  // When a scan ends: tell everyone it's over, then push new scores to penalised teams.
  // Hot Zone start / end goes to every phone
  onHotZoneChanged((event) => {
    if (event.type === 'started') io?.emit('hotzone:started', event.zone);
    else io?.emit('hotzone:ended', { id: event.id });
  });

  // Every phone learns about start / extend / end / reset at once
  onGameClockChanged((clock) => {
    io?.emit('game:state', clock);
  });

  onSecurityScanFinalized(async (scan, penalizedTeamIds) => {
    io?.emit('security:ended', { scanId: scan.id, penaltyPoints: scan.penaltyPoints });
    for (let i = 0; i < penalizedTeamIds.length; i += 10) {
      const batch = penalizedTeamIds.slice(i, i + 10);
      const states = await Promise.all(batch.map((id) => teamService.getTeamState(id).catch(() => null)));
      states.forEach((state) => state && emitTeamState(state));
    }
  });

  startLeaderboardBroadcaster(io as unknown as Server);
  console.log('[Realtime] Socket.IO ready.');
}

/** Pushes a team's new state to all its connected members. */
export function emitTeamState(state: TeamState): void {
  io?.to(teamRoom(state.team.id)).emit('team:state', state);
}

/** Broadcasts the public scan payload; the answer remains Redis-only. */
export function broadcastSecurityScanStarted(scan: Parameters<ServerToClientEvents['security:started']>[0]): void {
  io?.emit('security:started', scan);
}

/** Broadcasts a timed global power-up so every connected team updates immediately. */
export function broadcastPowerUpActivated(powerUp: ActivePowerUp): void {
  io?.emit('powerup:activated', powerUp);
}

/** Broadcasts leaderboard visibility toggle to all connected clients. */
export function broadcastLeaderboardVisibility(visible: boolean): void {
  io?.emit('leaderboard:visibility', { visible });
}

/** Connected sockets on this process (for health/load monitoring). */
export function connectionCount(): number {
  return io?.engine.clientsCount ?? 0;
}
