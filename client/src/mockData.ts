import { HeistTarget, Team, TeamClue, LeaderboardEntry, SecurityScanEvent, ActivePowerUp } from '@mirage/shared';
import rawTargets from './data/targets.json';

// ── All 49 campus targets ────────────────────────────────────────────
export const MOCK_TARGETS: HeistTarget[] = rawTargets as HeistTarget[];

// Builds a mock clue list: one collected clue per collected target, plus active clues.
function mockClues(collected: string[], active: string[]): TeamClue[] {
  const now = Date.now();
  const done: TeamClue[] = collected.map((id, i) => ({
    targetId: id,
    sourceTargetId: i === 0 ? null : collected[i - 1],
    status: 'collected',
    issuedAt: now - (collected.length - i + 1) * 600_000,
    collectedAt: now - (collected.length - i) * 600_000,
  }));
  const open: TeamClue[] = active.map((id) => ({
    targetId: id,
    sourceTargetId: collected[collected.length - 1] ?? null,
    status: 'active',
    issuedAt: now - 300_000,
  }));
  return [...done, ...open];
}

// ── Team definitions ─────────────────────────────────────────────────
export const MOCK_TEAMS: Record<string, Team> = {
  ALPHA1: {
    id: 'team_alpha',
    name: 'Ghost Syndicate',
    code: 'ALPHA1',
    score: 0,
    collectedTargetIds: [],
    clues: mockClues([], ['target_01']),
    activePowerUp: null,
    securityScanCleared: false,
    hintsUsed: 0,
    shieldActive: false,
    lastActiveAt: Date.now(),
  },
  BRAVO2: {
    id: 'team_bravo',
    name: 'Cyber Phantoms',
    code: 'BRAVO2',
    score: 350,
    collectedTargetIds: ['target_01', 'target_02'],
    clues: mockClues(['target_01', 'target_02'], ['target_03']),
    activePowerUp: {
      type: 'DOUBLE_LOOT',
      name: 'Double Loot',
      description: '2x points on next capture',
      activatedAt: Date.now() - 60_000,
      expiresAt: Date.now() + 540_000,
    },
    securityScanCleared: true,
    hintsUsed: 1,
    shieldActive: false,
    lastActiveAt: Date.now(),
  },
  CHARLIE3: {
    id: 'team_charlie',
    name: 'Shadow Cartel',
    code: 'CHARLIE3',
    score: 275,
    collectedTargetIds: ['target_04'],
    clues: mockClues(['target_04'], ['target_05']),
    activePowerUp: null,
    securityScanCleared: false,
    hintsUsed: 0,
    shieldActive: false,
    lastActiveAt: Date.now(),
  },
  DELTA4: {
    id: 'team_delta',
    name: 'Neon Vipers',
    code: 'DELTA4',
    score: 175,
    collectedTargetIds: ['target_06'],
    clues: mockClues(['target_06'], ['target_07']),
    activePowerUp: null,
    securityScanCleared: false,
    hintsUsed: 0,
    shieldActive: false,
    lastActiveAt: Date.now(),
  },
};

// Team members (mock data for Team page)
export const MOCK_TEAM_MEMBERS: Record<string, { name: string; role: string }[]> = {
  team_alpha: [
    { name: 'Arjun Mehta', role: 'Leader' },
    { name: 'Priya Sharma', role: 'Navigator' },
    { name: 'Ravi Kumar', role: 'Decoder' },
  ],
  team_bravo: [
    { name: 'Sneha Patel', role: 'Leader' },
    { name: 'Vikram Singh', role: 'Scout' },
    { name: 'Ananya Reddy', role: 'Decoder' },
  ],
  team_charlie: [
    { name: 'Rohan Gupta', role: 'Leader' },
    { name: 'Divya Nair', role: 'Navigator' },
    { name: 'Karan Joshi', role: 'Scout' },
  ],
  team_delta: [
    { name: 'Neha Verma', role: 'Leader' },
    { name: 'Aditya Rao', role: 'Decoder' },
    { name: 'Ishita Das', role: 'Navigator' },
  ],
};

// ── Security scan ────────────────────────────────────────────────────
export const MOCK_SECURITY_SCAN: SecurityScanEvent = {
  id: 'scan_cos_01',
  active: false,
  designatedLocationName: 'Center of Science (COS)',
  latitude: 30.3544,
  longitude: 76.3680,
  radiusMeters: 30,
  startedAt: Date.now(),
  deadline: Date.now() + 5 * 60 * 1000,
  reportingWindowMinutes: 5,
  penaltyPoints: 100,
  clearedTeamIds: ['team_bravo'],
};

// ── Helper functions ─────────────────────────────────────────────────
export function getTargetById(id: string): HeistTarget | null {
  return MOCK_TARGETS.find((t) => t.id === id) || null;
}

export function verifyAnswer(target: HeistTarget, userAnswer: string): boolean {
  const clean = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanUser = clean(userAnswer);
  const cleanTarget = clean(target.answer);

  if (!cleanUser || !cleanTarget) return false;
  if (cleanUser === cleanTarget) return true;

  // Handle answers with arrow like "LOOT → TOOL"
  if (target.answer.includes('→')) {
    const parts = target.answer.split('→').map((p) => clean(p));
    if (parts.some((p) => p && cleanUser === p)) return true;
  }

  // Substring matching for partial answers
  if (cleanTarget.length >= 3 && (cleanUser.includes(cleanTarget) || cleanTarget.includes(cleanUser))) {
    return true;
  }

  return false;
}

export function generateLeaderboard(allTeams: Team[]): LeaderboardEntry[] {
  const sorted = [...allTeams].sort((a, b) => b.score - a.score);
  return sorted.map((t, idx) => ({
    rank: idx + 1,
    teamId: t.id,
    teamName: t.name,
    score: t.score,
    objectsCollectedCount: t.collectedTargetIds.length,
    rareObjectsCount: t.collectedTargetIds.filter((id) => {
      const tgt = getTargetById(id);
      return tgt?.rarity === 'rare';
    }).length,
    securityScanCleared: t.securityScanCleared,
  }));
}

export function getMockTeamByPin(pin: string): Team | null {
  const norm = pin.trim().toUpperCase();
  const found = MOCK_TEAMS[norm];
  if (found) return JSON.parse(JSON.stringify(found));
  return {
    id: `team_${norm.toLowerCase()}`,
    name: `Cell ${norm}`,
    code: norm,
    score: 0,
    collectedTargetIds: [],
    clues: [], // starting clue is issued at login
    activePowerUp: null,
    securityScanCleared: false,
    hintsUsed: 0,
    shieldActive: false,
    lastActiveAt: Date.now(),
  };
}
