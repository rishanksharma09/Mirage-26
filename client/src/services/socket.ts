import { io, Socket } from 'socket.io-client';
import { ClientToServerEvents, ServerToClientEvents } from '@mirage/shared';
import { SERVER_URL } from '../config';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Opens the live-update connection for the signed-in player. The server checks
 * the session token and joins the socket to the player's team room.
 */
export function connectSocket(token: string): GameSocket {
  // Empty SERVER_URL = same origin (dev proxy); otherwise the backend directly
  return io(SERVER_URL || undefined, {
    auth: { token },
    transports: ['websocket'], // no HTTP long-polling fallback: lighter on the server
    reconnection: true,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
  });
}
