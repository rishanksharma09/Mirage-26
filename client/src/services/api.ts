import {
  HeistTarget,
  CollectionResult,
  LeaderboardEntry,
  SecurityScanEvent,
  Team,
} from '@mirage/shared';

const API_BASE = '/api';

export async function loginTeam(code: string, teamName?: string): Promise<{ team: Team; currentTarget: HeistTarget | null }> {
  const res = await fetch(`${API_BASE}/teams/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, teamName }),
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to authenticate team');
  }
  return {
    team: data.team,
    currentTarget: data.currentTarget || data.currentClue || null,
  };
}

export async function getTeamStatus(teamId: string): Promise<{ team: Team; currentTarget: HeistTarget | null }> {
  const res = await fetch(`${API_BASE}/teams/me?teamId=${encodeURIComponent(teamId)}`);
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || 'Failed to fetch team data');
  }
  return {
    team: data.team,
    currentTarget: data.currentTarget || data.currentClue || null,
  };
}

export async function sendTelemetry(teamId: string, latitude: number, longitude: number): Promise<void> {
  await fetch(`${API_BASE}/teams/telemetry`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamId, latitude, longitude }),
  }).catch(() => {});
}

export async function collectTarget(
  teamId: string,
  targetId: string,
  latitude: number,
  longitude: number,
  answer: string
): Promise<CollectionResult> {
  const res = await fetch(`${API_BASE}/objects/collect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamId, targetId, objectId: targetId, latitude, longitude, answer }),
  });
  const data: CollectionResult = await res.json();
  return data;
}

export async function fetchAllTargets(): Promise<HeistTarget[]> {
  const res = await fetch(`${API_BASE}/objects`);
  const data = await res.json();
  if (!res.ok || !data.success) return [];
  return data.targets || data.objects || [];
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const res = await fetch(`${API_BASE}/leaderboard`);
  const data = await res.json().catch(() => ({}));
  return data.standings || [];
}

export async function reportSecurityScan(
  teamId: string,
  latitude: number,
  longitude: number
): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/security/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamId, latitude, longitude }),
  });
  const data = await res.json();
  return data;
}

