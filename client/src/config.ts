/**
 * Where the game server lives.
 *
 * Local dev: leave VITE_API_URL unset. Requests go to this site's /api and /socket.io,
 * which the Vite dev server forwards to localhost:4000.
 * Production (e.g. Vercel): set VITE_API_URL to the backend's https address, e.g.
 * https://api.example.com. Vercel can't forward WebSockets, so the client talks to it directly.
 */
export const SERVER_URL = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

export const API_BASE = `${SERVER_URL}/api`;

/** Registration page on the marketing portal, linked from the landing screen (VITE_REGISTER_URL). */
export const REGISTER_URL = (import.meta.env.VITE_REGISTER_URL ?? '').trim() || 'https://www.saturnalia.in/events/technical';
