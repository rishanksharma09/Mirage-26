import { io, Socket } from 'socket.io-client';
import { ClientToServerEvents, ServerToClientEvents } from '@mirage/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Opens the live-update connection for the signed-in player. The server checks
 * the session token and joins the socket to the player's team room.
 */
export function connectSocket(token: string): GameSocket {
  return io({
    auth: { token },
    transports: ['websocket'], // no HTTP long-polling fallback: lighter on the server
    reconnection: true,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
  });
}
