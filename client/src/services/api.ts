import {
  HeistTarget,
  CollectionResult,
  LeaderboardEntry,
  Team,
} from '@mirage/shared';

const API_BASE = '/api';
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

export interface TeamStatus {
  team: Team;
  /** Targets referenced by team.clues (answers stripped by the server). */
  clueTargets: HeistTarget[];
}

export interface LoginResult extends TeamStatus {
  player: Player;
}

async function completeLogin(res: Response): Promise<LoginResult> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Sign-in failed. Please try again.');
  }
  setSessionToken(data.token);
  return { team: data.team, clueTargets: data.clueTargets || [], player: data.player };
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
export async function getTeamStatus(): Promise<TeamStatus> {
  const res = await authFetch('/teams/me');
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to fetch team data');
  }
  return { team: data.team, clueTargets: data.clueTargets || [] };
}

export async function collectTarget(
  targetId: string,
  latitude: number,
  longitude: number,
  answer: string
): Promise<CollectionResult> {
  const res = await authFetch('/objects/collect', {
    method: 'POST',
    body: JSON.stringify({ targetId, latitude, longitude, answer }),
  });
  const data: CollectionResult = await res.json();
  return data;
}

/** Closest uncollected object whose geofence contains the player, clued or not. */
export async function fetchNearbyTarget(
  latitude: number,
  longitude: number
): Promise<{ target: HeistTarget | null; distanceMeters: number | null; hasClue: boolean }> {
  const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude) });
  const res = await authFetch(`/objects/nearby?${params}`);
  const data = await res.json();
  if (!res.ok || !data.success) return { target: null, distanceMeters: null, hasClue: false };
  return { target: data.target, distanceMeters: data.distanceMeters, hasClue: data.hasClue };
}

export async function fetchAllTargets(): Promise<HeistTarget[]> {
  const res = await authFetch('/objects');
  const data = await res.json();
  if (!res.ok || !data.success) return [];
  return data.targets || data.objects || [];
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const res = await authFetch('/leaderboard');
  const data = await res.json().catch(() => ({}));
  return data.standings || [];
}

export async function reportSecurityScan(
  latitude: number,
  longitude: number
): Promise<{ success: boolean; message: string }> {
  const res = await authFetch('/security/report', {
    method: 'POST',
    body: JSON.stringify({ latitude, longitude }),
  });
  const data = await res.json();
  return data;
}
