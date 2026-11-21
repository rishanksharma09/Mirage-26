import type { ActivePowerUp, GameClock, HotZone, SecurityScanEvent, TeamState, LeaderboardEntry } from '@mirage/shared';
import { API_BASE } from '../config';

/**
 * Admin API client. The admin token (server ADMIN_TOKEN) is kept in sessionStorage
 * only, so it is forgotten when the browser tab closes.
 */
const TOKEN_KEY = 'mirage_admin_token';

export function getAdminToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage unavailable: token lives only in memory for this page
  }
}

export class AdminAuthError extends Error {}

async function adminFetch<T>(path: string, init: RequestInit = {}, token = getAdminToken()): Promise<T> {
  const res = await fetch(`${API_BASE}/admin${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new AdminAuthError(data.error || 'Admin token rejected.');
  if (!res.ok || !data.success) throw new Error(data.error || `Request failed (${res.status}).`);
  return data as T;
}

// ── Types (match server/src/routes/admin.ts) ───────────────────────────
export interface AdminScan extends SecurityScanEvent {
  answer: string; // visible to organisers only
}

export interface AdminStatus {
  activeScan: AdminScan | null;
  activePowerUp: ActivePowerUp | null;
  activeHotZone: HotZone | null;
  connectedSockets: number;
  databases: { postgres: boolean; redis: boolean };
  gameClock: GameClock;
  powerUpFlags: string[];
  serverTime: number;
}

export interface AdminTeamRow {
  teamId: string;
  name: string;
  code: string;
  score: number;
  securityScanCleared: boolean;
  /** Members scanned at the running security scan, and how many are needed. */
  securityScanCheckins: number;
  securityScanRequired: number;
  lastActiveAt: number | null;
  createdAt: number | null;
  objectsCollected: number;
  activeClues: number;
  registeredMembers: number;
}

export interface ScoreAdjustment {
  id: number;
  teamId: string;
  delta: number;
  scoreAfter: number;
  reason: string;
  adjustedAt: number;
}

export interface StartScanInput {
  latitude: number;
  longitude: number;
  locationName: string;
  radiusMeters: number;
  timeLimitMinutes: number;
  penaltyPoints: number;
  question: string;
  answer: string;
}

// ── Calls ──────────────────────────────────────────────────────────────
/** Used by the login screen to check a token before saving it. */
export async function verifyAdminToken(token: string): Promise<void> {
  await adminFetch('/status', {}, token);
}

export async function fetchStatus(): Promise<AdminStatus> {
  return adminFetch<AdminStatus & { success: true }>('/status');
}

export async function fetchTeams(): Promise<AdminTeamRow[]> {
  return (await adminFetch<{ teams: AdminTeamRow[] }>('/teams')).teams;
}

export async function fetchTeamDetail(teamId: string): Promise<{ state: TeamState; scoreAdjustments: ScoreAdjustment[] }> {
  return adminFetch(`/teams/${encodeURIComponent(teamId)}`);
}

export async function adjustScore(teamId: string, delta: number, reason: string): Promise<void> {
  await adminFetch(`/teams/${encodeURIComponent(teamId)}/score`, {
    method: 'POST',
    body: JSON.stringify({ delta, reason }),
  });
}

export async function deleteGameTeam(teamId: string): Promise<void> {
  await adminFetch(`/teams/${encodeURIComponent(teamId)}`, { method: 'DELETE' });
}

export async function startScan(input: StartScanInput): Promise<void> {
  await adminFetch('/security-scan', { method: 'POST', body: JSON.stringify(input) });
}

export async function activatePowerUp(flag: string, minutes: number): Promise<void> {
  await adminFetch('/powerup', { method: 'POST', body: JSON.stringify({ flag, minutes }) });
}

// ── Game clock ─────────────────────────────────────────────────────────
export async function startGame(durationMinutes: number): Promise<GameClock> {
  return (await adminFetch<{ clock: GameClock }>('/game/start', { method: 'POST', body: JSON.stringify({ durationMinutes }) })).clock;
}

export async function extendGame(minutes: number): Promise<GameClock> {
  return (await adminFetch<{ clock: GameClock }>('/game/extend', { method: 'POST', body: JSON.stringify({ minutes }) })).clock;
}

export async function endGame(): Promise<GameClock> {
  return (await adminFetch<{ clock: GameClock }>('/game/end', { method: 'POST' })).clock;
}

export async function resetGame(): Promise<GameClock> {
  return (await adminFetch<{ clock: GameClock }>('/game/reset', { method: 'POST' })).clock;
}

// ── Hot Zone ───────────────────────────────────────────────────────────
export interface HotZonePreview {
  count: number;
  objects: { id: string; location: string; rarity: string; points: number }[];
}

export async function previewHotZone(lat: number, lon: number, radius: number): Promise<HotZonePreview> {
  const q = new URLSearchParams({ lat: String(lat), lon: String(lon), radius: String(radius) });
  return adminFetch<HotZonePreview>(`/hotzone/preview?${q}`);
}

export interface StartHotZoneInput {
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  minutes: number;
  multiplier: number;
}

export async function startHotZone(input: StartHotZoneInput): Promise<HotZone> {
  return (await adminFetch<{ zone: HotZone }>('/hotzone', { method: 'POST', body: JSON.stringify(input) })).zone;
}

export async function endHotZone(): Promise<void> {
  await adminFetch('/hotzone/end', { method: 'POST' });
}

// ── Reset all progress ─────────────────────────────────────────────────
/** Every team back to 0 points, no objects, a fresh starting clue. Teams and players are kept. */
export async function resetAllProgress(): Promise<{ teamsReset: number }> {
  return adminFetch('/reset-progress', { method: 'POST', body: JSON.stringify({ confirm: 'RESET' }) });
}

// ── Leaderboard visibility ──────────────────────────────────────────────
export async function fetchLeaderboardVisibility(): Promise<boolean> {
  return (await adminFetch<{ visible: boolean }>('/leaderboard-visibility')).visible;
}

export async function updateLeaderboardVisibility(visible: boolean): Promise<void> {
  await adminFetch('/leaderboard-visibility', { method: 'POST', body: JSON.stringify({ visible }) });
}

export async function fetchAdminLeaderboard(): Promise<{ standings: LeaderboardEntry[]; totalTeams: number }> {
  return adminFetch<{ standings: LeaderboardEntry[]; totalTeams: number }>('/leaderboard');
}

// ── Registered teams (who may sign in) ─────────────────────────────────
export interface RegisteredTeam {
  teamId: string;
  name: string;
  code: string;
  members: { email: string; isLeader: boolean }[];
  inGame: boolean;
  score: number | null;
}

export interface SaveTeamInput {
  name: string;
  code?: string;
  /** First email is the team leader. */
  emails: string[];
}

export async function fetchRegisteredTeams(): Promise<RegisteredTeam[]> {
  return (await adminFetch<{ teams: RegisteredTeam[] }>('/registrations')).teams;
}

export async function addRegisteredTeam(input: SaveTeamInput): Promise<RegisteredTeam> {
  return (await adminFetch<{ team: RegisteredTeam }>('/registrations', { method: 'POST', body: JSON.stringify(input) })).team;
}

export async function updateRegisteredTeam(teamId: string, input: SaveTeamInput): Promise<RegisteredTeam> {
  return (
    await adminFetch<{ team: RegisteredTeam }>(`/registrations/${encodeURIComponent(teamId)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    })
  ).team;
}

export async function removeRegisteredTeam(teamId: string): Promise<void> {
  await adminFetch(`/registrations/${encodeURIComponent(teamId)}`, { method: 'DELETE' });
}

export interface CsvImportDetail {
  teamName: string;
  action: 'created' | 'updated' | 'unchanged';
  addedMembers: string[];
  totalMembers: number;
}

export interface CsvImportResult {
  teamsCreated: number;
  teamsUpdated: number;
  membersAdded: number;
  teamsUnchanged: number;
  details: CsvImportDetail[];
  errors: string[];
}

export async function importTeamsCsv(csvText: string): Promise<CsvImportResult> {
  return adminFetch<CsvImportResult>('/registrations/import-csv', {
    method: 'POST',
    body: JSON.stringify({ csvText }),
  });
}
