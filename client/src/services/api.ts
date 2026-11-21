import {
  HeistTarget,
  CollectionResult,
  LeaderboardEntry,
  TeamState,
  GameClock,
} from '@mirage/shared';

import { API_BASE } from '../config';

const TOKEN_KEY = 'mirage_session_token';

// ── Session token ────────────────────────────────────────────────────
export function getSessionToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage unavailable (private mode) – session lasts for this page only
  }
}

/** fetch with the session token attached. The server derives the team from it. */
function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getSessionToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  return fetch(`${API_BASE}${path}`, { ...init, headers });
}

// ── Auth ─────────────────────────────────────────────────────────────
export interface AuthConfig {
  googleClientId: string | null;
  devLogin: boolean;
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const res = await fetch(`${API_BASE}/auth/config`);
  const data = await res.json();
  return { googleClientId: data.googleClientId ?? null, devLogin: !!data.devLogin };
}

export interface Player {
  email: string;
  name: string;
  picture?: string;
}

export interface LoginResult {
  player: Player;
  state: TeamState;
}

/** Thrown when the session token is missing, invalid or expired. */
export class SessionExpiredError extends Error {}

async function completeLogin(res: Response): Promise<LoginResult> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Sign-in failed. Please try again.');
  }
  setSessionToken(data.token);
  return { player: data.player, state: data.state };
}

/** Exchanges a Google ID token for a game session. Throws with a player-facing reason on failure. */
export async function loginWithGoogle(credential: string): Promise<LoginResult> {
  const res = await fetch(`${API_BASE}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  return completeLogin(res);
}

/** Local testing only; the server enables it with ALLOW_DEV_LOGIN=true. */
export async function devLogin(code: string, teamName?: string): Promise<LoginResult> {
  const res = await fetch(`${API_BASE}/auth/dev-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, teamName }),
  });
  return completeLogin(res);
}

// ── Team & objects (all act for the signed-in team) ──────────────────
export async function getTeamStatus(): Promise<TeamState> {
  const res = await authFetch('/teams/me');
  if (res.status === 401) throw new SessionExpiredError('Session expired. Please sign in again.');
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to fetch team data');
  }
  return data.state;
}

export async function collectTarget(
  targetId: string,
  latitude: number,
  longitude: number,
  answer: string,
  accuracy?: number
): Promise<CollectionResult> {
  // Give up after 15 s on a bad connection instead of leaving the player on "Submitting…"
  // forever (the caller reports a network error; a teammate-style update follows if it did land)
  const res = await authFetch('/objects/collect', {
    method: 'POST',
    body: JSON.stringify({ targetId, latitude, longitude, answer, accuracy }),
    signal: AbortSignal.timeout ? AbortSignal.timeout(15_000) : undefined,
  });
  if (res.status === 401) return { success: false, message: 'Session expired. Please sign in again.' };
  const data: CollectionResult = await res.json().catch(() => ({
    success: false,
    message: 'Server error. Please try again.',
  }));
  return data;
}

/** DEV ONLY: every object (server must have ALLOW_DEV_LOGIN=true). Used by test mode. */
export async function fetchAllTargets(): Promise<HeistTarget[]> {
  const res = await authFetch('/objects');
  const data = await res.json();
  if (!res.ok || !data.success) return [];
  return data.targets || data.objects || [];
}

/** The official game clock (also pushed live over the socket as `game:state`). */
export async function fetchGameClock(): Promise<GameClock | null> {
  const res = await authFetch('/game');
  const data = await res.json().catch(() => ({}));
  return res.ok && data.success ? data.clock : null;
}

export async function fetchLeaderboard(): Promise<{
  top: LeaderboardEntry[];
  totalTeams: number;
  self: LeaderboardEntry | null;
  visible: boolean;
}> {
  const res = await authFetch('/leaderboard');
  const data = await res.json().catch(() => ({}));
  return { top: data.standings || [], totalTeams: data.totalTeams || 0, self: data.self || null, visible: data.visible ?? false };
}
