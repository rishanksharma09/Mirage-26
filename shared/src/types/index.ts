/**
 * =========================================================
 * MIRAGE: THE HEIST - Domain Data Models & Type Definitions
 * =========================================================
 */

export type ObjectCategory = 'common' | 'uncommon' | 'rare';

export interface TargetModel {
  name: string;
  path: string; // e.g. "/models/common/monster_energy_drink.glb"
  scale?: number;
}

/**
 * Unified Heist Target (Location + Riddle + 3D Model in one atomic schema)
 */
export interface HeistTarget {
  id: string;
  location: string;
  question: string;
  hint: string;
  hints?: string[];
  answer: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  rarity: ObjectCategory;
  points: number;
  model: TargetModel;
}

// Backward-compatible alias
export type GameObject = HeistTarget;
export type Clue = HeistTarget;
export type Location = HeistTarget;

export interface GeofenceCheckResult {
  inside: boolean;
  distanceMeters: number;
  requiredRadiusMeters: number;
}

// --- Power-ups ---
export type PowerUpType =
  | 'DOUBLE_LOOT'     // 2x points for next 10 mins
  | 'EXTRA_HINT'      // reveals an extra hint for current clue
  | 'RARE_RADAR'      // gives clue to a rare 300-500pt object
  | 'LOCATION_REVEAL' // reveals approximate location of nearby object
  | 'SHIELD';         // protects team from security scan penalty

export interface ActivePowerUp {
  type: PowerUpType;
  name: string;
  description: string;
  activatedAt: number; // Unix timestamp (ms)
  expiresAt: number;   // Unix timestamp (ms)
}

// --- Clue Chain ---
export type ClueStatus = 'active' | 'collected';

/**
 * A lead a team holds towards one object. Every collected object (hinted or
 * found by chance) can issue a new clue; a clue flips to 'collected' when the
 * object it points to is collected.
 */
export interface TeamClue {
  targetId: string;               // object this clue points to
  sourceTargetId: string | null;  // object whose collection unlocked it (null = starting clue)
  status: ClueStatus;
  issuedAt: number;               // Unix ms
  collectedAt?: number;           // Unix ms
}

// --- Team State & Telemetry ---
export interface TeamTelemetry {
  teamId: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  timestamp: number;
}

export interface Team {
  id: string;
  name: string;
  code: string; // Team access PIN / login code
  score: number;
  collectedTargetIds: string[];
  clues: TeamClue[];
  activePowerUp: ActivePowerUp | null;
  securityScanCleared: boolean;
  hintsUsed: number;
  shieldActive: boolean;
  lastKnownLatitude?: number;
  lastKnownLongitude?: number;
  lastActiveAt: number;
}

// --- Surprise Security Scan Event ---
export interface SecurityScanEvent {
  id: string;
  active: boolean;
  designatedLocationName: string; // e.g. "COS" / "Center of Science"
  latitude: number;
  longitude: number;
  radiusMeters: number;
  startedAt: number;
  deadline: number;
  reportingWindowMinutes: number; // e.g. 5-7 minutes
  penaltyPoints: number; // 100 points
  clearedTeamIds: string[];
}

// --- Game Flow & Narrative (ORACLE) ---
export type GameStatus = 'idle' | 'briefing' | 'active' | 'ended';

export interface GameState {
  status: GameStatus;
  gameDurationMinutes: number; // 150 minutes
  startedAt: number | null;
  endsAt: number | null;
  securityScan: SecurityScanEvent | null;
  activePowerUpCycle: number;
  timeRemainingSeconds?: number;
}

export type TransmissionType = 'story' | 'alert' | 'hint' | 'powerup' | 'system';

export interface OracleTransmission {
  id: string;
  type: TransmissionType;
  title: string;
  message: string;
  timestamp: number;
  isUrgent?: boolean;
  teamId?: string; // If omitted, broadcast to all teams
}

// --- API Request & Response Contracts ---
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface TeamLoginRequest {
  code: string;
  teamName?: string;
}

export interface TeamLoginResponse {
  success: boolean;
  token?: string;
  team?: Team;
  error?: string;
}

export interface CollectionAttemptRequest {
  teamId: string;
  targetId: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

export interface CollectionResult {
  success: boolean;
  message: string;
  pointsAwarded?: number;
  collectedTarget?: HeistTarget;
  /** True when the collected object was the target of one of the team's active clues. */
  clueCompleted?: boolean;
  /** Target of the newly issued clue, if one was issued. */
  newClueTarget?: HeistTarget;
  /** True when no new clue was issued because the team already holds MAX_ACTIVE_CLUES. */
  clueSlotsFull?: boolean;
  /** The team's full clue list after this collection. */
  clues?: TeamClue[];
  newScore?: number;
  distanceMeters?: number;
  requiredRadiusMeters?: number;
}

export interface UseHintRequest {
  teamId: string;
  targetId: string;
}

export interface UseHintResponse {
  success: boolean;
  hintIndex: number;
  hint: string;
  hintsRemaining: number;
  error?: string;
}

export interface SecurityScanReportRequest {
  teamId: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

export interface SecurityScanReportResponse {
  success: boolean;
  message: string;
  penaltyAvoided: boolean;
  error?: string;
}

export interface LeaderboardEntry {
  rank: number;
  teamId: string;
  teamName: string;
  score: number;
  objectsCollectedCount: number;
  rareObjectsCount: number;
  securityScanCleared: boolean;
}

// --- Admin Controls ---
export interface AdminStartGameRequest {
  durationMinutes?: number;
}

export interface AdminTriggerScanRequest {
  durationMinutes?: number;
  locationId?: string;
}

export interface AdminTriggerPowerUpRequest {
  type?: PowerUpType;
  durationMinutes?: number;
}

// --- WebSocket Event Signatures ---
export interface ServerToClientEvents {
  'game:state': (state: GameState) => void;
  'game:started': (payload: { startedAt: number; durationMinutes: number }) => void;
  'game:ended': (payload: { finalLeaderboard: LeaderboardEntry[] }) => void;
  'leaderboard:update': (leaderboard: LeaderboardEntry[]) => void;
  'oracle:transmission': (transmission: OracleTransmission) => void;
  'powerup:spawned': (powerUp: ActivePowerUp) => void;
  'powerup:expired': (payload: { type: PowerUpType }) => void;
  'security:alert': (scanEvent: SecurityScanEvent) => void;
  'team:score_update': (payload: { teamId: string; newScore: number; pointsAdded: number; reason: string }) => void;
}

export interface ClientToServerEvents {
  'team:join': (payload: { teamId: string; code: string }) => void;
  'team:telemetry': (payload: { teamId: string; latitude: number; longitude: number; accuracy?: number }) => void;
}
