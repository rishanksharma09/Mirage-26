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
  answer: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  rarity: ObjectCategory;
  points: number;
  model: TargetModel;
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

// --- Team State ---
export interface Team {
  id: string;
  name: string;
  code: string; // Team access PIN / login code
  score: number;
  collectedTargetIds: string[];
  clues: TeamClue[];
  activePowerUp: ActivePowerUp | null;
  securityScanCleared: boolean;
}

/**
 * What a team is told about a clue's object: only the hint text, never its location,
 * coordinates or question. The question is revealed when the player stands at the
 * object (nearby check) and opens it in AR.
 */
export interface ClueHint {
  targetId: string;
  hint: string;
  rarity: ObjectCategory;
  points: number;
  modelName: string;
}

/** One object a team has collected. */
export interface CollectionEntry {
  targetId: string;
  points: number;
  collectedAt: number; // Unix ms
  target: HeistTarget; // answer stripped
}

export interface TeamMember {
  email: string;
  isLeader: boolean;
}

/** Everything a signed-in player's app needs about their team. Sent by the server. */
export interface TeamState {
  team: Team;
  /** Hint for each of the team's clues (no location, coordinates or question). */
  clueHints: ClueHint[];
  collections: CollectionEntry[];
  members: TeamMember[];
  /** Total number of objects in the game. */
  totalTargets: number;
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
  penaltyPoints: number;
  question: string;
}

/** The security scan result returned when a team is inside its geofence. */
export interface SecurityNearbyResult {
  scan: SecurityScanEvent | null;
  distanceMeters: number | null;
}

export interface SecurityAnswerResult {
  success: boolean;
  message: string;
  state?: TeamState;
}

export interface CollectionResult {
  success: boolean;
  message: string;
  pointsAwarded?: number;
  collectedTarget?: HeistTarget;
  /** True when the collected object was the target of one of the team's active clues. */
  clueCompleted?: boolean;
  /** Hint of the newly issued clue, if one was issued. */
  newClue?: ClueHint;
  /** True when no new clue was issued because the team already holds MAX_ACTIVE_CLUES. */
  clueSlotsFull?: boolean;
  /** The team's full state after this collection. */
  state?: TeamState;
}

export interface LeaderboardEntry {
  rank: number;
  teamId: string;
  teamName: string;
  score: number;
  /** Unix timestamp when the team's current score was reached. */
  scoreReachedAt: number | null;
  objectsCollectedCount: number;
  rareObjectsCount: number;
  securityScanCleared: boolean;
}

/** Leaderboard broadcast to every player: the top of the table only, to keep messages small. */
export interface LeaderboardSnapshot {
  top: LeaderboardEntry[];
  totalTeams: number;
  updatedAt: number;
}

/** Result of a nearby check: the closest uncollected object whose geofence contains the player. */
export interface NearbyResult {
  target: HeistTarget | null; // answer stripped
  distanceMeters: number | null;
}

// --- WebSocket Event Signatures ---
export interface ServerToClientEvents {
  /** Top of the leaderboard, sent to everyone at most every few seconds. */
  'leaderboard:update': (snapshot: LeaderboardSnapshot) => void;
  /** The receiving team's own row (rank, score), sent to that team's room. */
  'leaderboard:rank': (entry: LeaderboardEntry | null) => void;
  /** Sent to every connected member of a team when its state changes (e.g. a teammate collected an object). */
  'team:state': (state: TeamState) => void;
  /** Broadcast when an admin starts a security scan. The answer is never included. */
  'security:started': (scan: SecurityScanEvent) => void;
  /** Sent to a team when its GPS position is inside the active security geofence. */
  'security:nearby': (result: SecurityNearbyResult) => void;
  /** Broadcast when a scan's deadline passes and penalties have been applied. */
  'security:ended': (payload: { scanId: string; penaltyPoints: number }) => void;
  /** Broadcast when an admin activates a timed global power-up. */
  'powerup:activated': (powerUp: ActivePowerUp) => void;
}

export interface ClientToServerEvents {
  /** Ask which uncollected object (if any) the player is standing at. Answered via the ack callback. */
  'nearby:check': (payload: { latitude: number; longitude: number }, ack: (result: NearbyResult) => void) => void;
  /** Submit the active security scan answer after the team reaches the scan location. */
  'security:answer': (
    payload: { scanId: string; latitude: number; longitude: number; answer: string },
    ack: (result: SecurityAnswerResult) => void
  ) => void;
}
