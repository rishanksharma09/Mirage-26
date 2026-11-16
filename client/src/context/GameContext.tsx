import { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import {
  GAME_CONSTANTS,
  HeistTarget,
  Team,
  TeamClue,
  ClueHint,
  TeamState,
  TeamMember,
  LeaderboardEntry,
  SecurityScanEvent,
  SecurityNearbyResult,
  ActivePowerUp,
} from '@mirage/shared';
import {
  loginWithGoogle,
  devLogin,
  getSessionToken,
  setSessionToken,
  getTeamStatus,
  collectTarget as apiCollectTarget,
  fetchLeaderboard,
  fetchAllTargets,
  fetchAuthConfig,
  SessionExpiredError,
  LoginResult,
  Player,
} from '../services/api';
import { connectSocket, GameSocket } from '../services/socket';
import { useGeolocation, GeoPosition, calculateDistanceMeters } from '../utils/useGeolocation';

// ── Collection history item ──────────────────────────────────────────
export interface CollectionRecord {
  targetId: string;
  targetName: string;
  modelName: string;
  modelPath: string;
  rarity: 'common' | 'uncommon' | 'rare';
  points: number;
  collectedAt: number;
  clueText: string;
}

// ── Clue with its resolved target ────────────────────────────────────
export interface ClueView {
  clue: TeamClue;
  /** The only thing revealed before the object is found: its hint (plus rarity/points/name). */
  hint: ClueHint;
  /** The object itself, known only once the team has collected it. */
  found: HeistTarget | null;
  /** 1-based order in which the team received this clue. */
  number: number;
  /** Object whose collection unlocked this clue (null for the starting clue). */
  source: HeistTarget | null;
}

export interface CollectAttemptResult {
  success: boolean;
  message: string;
  points?: number;
  /** The object was the target of one of the team's active clues. */
  clueCompleted?: boolean;
  /** Hint of the clue issued by this collection, if any. */
  newClue?: ClueHint | null;
  /** No new clue was issued because the team already holds the maximum. */
  slotsFull?: boolean;
}

// ── Game Context type ────────────────────────────────────────────────
interface GameContextType {
  // Auth
  team: Team | null;
  player: Player | null;
  members: TeamMember[];
  /** True while restoring a saved session on page load. */
  restoringSession: boolean;
  /** Google sign-in: resolves to null on success, or a player-facing error message. */
  signInWithGoogle: (credential: string) => Promise<string | null>;
  /** Server PIN login for local testing (server needs ALLOW_DEV_LOGIN=true). */
  signInDev: (pin: string, customName?: string) => Promise<string | null>;
  logout: () => void;

  // Game state
  gameStartedAt: number;
  gameDurationMs: number;
  totalTargets: number;
  /** Top of the leaderboard, plus the player's own team appended if it is outside the top. */
  leaderboard: LeaderboardEntry[];
  myRank: number | null;
  totalTeams: number;
  securityScan: SecurityScanEvent;
  securityNearby: SecurityNearbyResult;
  submitSecurityAnswer: (answer: string) => Promise<{ success: boolean; message: string }>;
  notifications: GameNotification[];

  // Clue state
  clues: ClueView[];        // every clue, in the order received
  activeClues: ClueView[];  // clues whose object is not collected yet

  // Location & collection (any uncollected object can be collected, clued or not)
  geo: GeoPosition;
  /** Uncollected object whose geofence the player is inside (from the server), or the simulated one. */
  nearbyTarget: HeistTarget | null;
  collectionHistory: CollectionRecord[];
  collectTarget: (targetId: string, answer: string) => Promise<CollectAttemptResult>;

  // Security scan (still local demo; server version comes with timed events)

  // Test mode (server ALLOW_DEV_LOGIN=true only): pretend to stand at an object
  devTargets: HeistTarget[];
  simulatedTarget: HeistTarget | null;
  setSimulatedTarget: (target: HeistTarget | null) => void;
  /** Test mode: pretend to stand at the running security scan's location. */
  simulateAtSecurityScan: boolean;
  setSimulateAtSecurityScan: (on: boolean) => void;
  /** Live connection to the server (needed for nearby and security checks). */
  socketConnected: boolean;

  // Notifications
  dismissNotification: (id: string) => void;
  clearAllNotifications: () => void;

  // Notification Panel
  isNotificationPanelOpen: boolean;
  openNotificationPanel: () => void;
  closeNotificationPanel: () => void;

  // AR
  arTarget: HeistTarget | null;
  openAR: (target: HeistTarget) => void;
  closeAR: () => void;
  /** Camera view showing the security scanner (player is inside the scan area). */
  securityScannerOpen: boolean;
  openSecurityScanner: () => void;
  closeSecurityScanner: () => void;
}

export interface GameNotification {
  id: string;
  type: 'success' | 'warning' | 'info' | 'powerup' | 'security';
  title: string;
  message: string;
  timestamp: number;
  duration?: number; // ms, auto-dismiss
}

const GameContext = createContext<GameContextType | null>(null);

export function useGame(): GameContextType {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used within GameProvider');
  return ctx;
}

const STATE_KEY = 'mirage_team_state_v4';

const NO_SCAN: SecurityScanEvent = {
  id: '',
  active: false,
  designatedLocationName: '',
  latitude: 0,
  longitude: 0,
  radiusMeters: 0,
  startedAt: 0,
  deadline: 0,
  reportingWindowMinutes: 0,
  penaltyPoints: 0,
  question: '',
};
const PLAYER_KEY = 'mirage_player_v1';
const { NEARBY_MOVE_METERS, NEARBY_MAX_AGE_MS } = GAME_CONSTANTS.LIVE;

function readJson<T>(key: string): T | null {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable (private mode)
  }
}

// ── Provider ─────────────────────────────────────────────────────────
export function GameProvider({ children }: { children: ReactNode }) {
  // Server-owned team state. Cached locally only so the app paints instantly on reload;
  // it is refreshed from the server straight away and kept live over the socket.
  const [teamState, setTeamState] = useState<TeamState | null>(() =>
    getSessionToken() ? readJson<TeamState>(STATE_KEY) : null
  );
  const [player, setPlayer] = useState<Player | null>(() => readJson<Player>(PLAYER_KEY));
  const [restoringSession, setRestoringSession] = useState(() => !!getSessionToken());
  const [leaderboardTop, setLeaderboardTop] = useState<LeaderboardEntry[]>([]);
  const [totalTeams, setTotalTeams] = useState(0);
  const [myEntry, setMyEntry] = useState<LeaderboardEntry | null>(null);

  const team = teamState?.team ?? null;
  const teamStateRef = useRef(teamState);
  teamStateRef.current = teamState;
  const teamId = team?.id ?? null;

  // Game timing (demo until the server game clock exists)
  const [gameStartedAt] = useState(() => Date.now() - 25 * 60 * 1000);
  const gameDurationMs = 150 * 60 * 1000;

  // Security scan: started/ended by the server; "active" until security:ended or the deadline
  const [securityScan, setSecurityScan] = useState<SecurityScanEvent>(NO_SCAN);
  const securityScanRef = useRef(securityScan);
  securityScanRef.current = securityScan;
  // Set below; lets socket handlers trigger a nearby check without depending on its definition order
  const checkNearbyRef = useRef<(force?: boolean) => void>(() => {});
  const [securityNearby, setSecurityNearby] = useState<SecurityNearbyResult>({ scan: null, distanceMeters: null });

  // Notifications
  const [notifications, setNotifications] = useState<GameNotification[]>([
    {
      id: 'notif_welcome',
      type: 'info',
      title: 'ORACLE LINK ESTABLISHED',
      message: 'Campus objectives are live. Follow clues and scan artifacts in AR.',
      timestamp: Date.now(),
    },
  ]);

  // Location & nearby detection
  const geo = useGeolocation(!!teamId);
  const [serverNearby, setServerNearby] = useState<HeistTarget | null>(null);

  // Test mode
  const [devTargets, setDevTargets] = useState<HeistTarget[]>([]);
  const [simulatedTarget, setSimulatedTarget] = useState<HeistTarget | null>(null);
  const [simulateAtSecurityScan, setSimulateAtSecurityScan] = useState(false);

  // AR & Panel states
  const [arTarget, setArTarget] = useState<HeistTarget | null>(null);
  const [securityScannerOpen, setSecurityScannerOpen] = useState(false);
  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);

  // ── Notifications ──────────────────────────────────────────────────
  const addNotification = useCallback((n: Omit<GameNotification, 'id' | 'timestamp'>) => {
    const notif: GameNotification = {
      ...n,
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    };
    setNotifications((prev) => [notif, ...prev]);

    if (n.duration) {
      setTimeout(() => {
        setNotifications((prev) => prev.filter((x) => x.id !== notif.id));
      }, n.duration);
    }
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  // ── Applying server state ──────────────────────────────────────────
  // Collections this phone made itself, so a teammate notification isn't shown for them.
  const ownCollectionsRef = useRef<Set<string>>(new Set());
  const knownCollectionsRef = useRef<Set<string> | null>(null);

  const applyState = useCallback((state: TeamState) => {
    // Announce objects a teammate collected since the last update
    const known = knownCollectionsRef.current;
    if (known) {
      for (const c of state.collections) {
        if (!known.has(c.targetId) && !ownCollectionsRef.current.has(c.targetId)) {
          addNotification({
            type: 'success',
            title: 'Teammate Secured an Object',
            message: `${c.target.model?.name} collected. +${c.points} points for the team!`,
            duration: 6000,
          });
        }
      }
    }
    knownCollectionsRef.current = new Set(state.collections.map((c) => c.targetId));

    setTeamState(state);
    writeJson(STATE_KEY, state);
  }, [addNotification]);

  // ── Session lifecycle ──────────────────────────────────────────────
  const logout = useCallback(() => {
    setSessionToken(null);
    writeJson(STATE_KEY, null);
    writeJson(PLAYER_KEY, null);
    setTeamState(null);
    setPlayer(null);
    setLeaderboardTop([]);
    setTotalTeams(0);
    setMyEntry(null);
    setSimulatedTarget(null);
    setServerNearby(null);
    setArTarget(null);
    setSecurityScannerOpen(false);
    setIsNotificationPanelOpen(false);
    knownCollectionsRef.current = null;
    ownCollectionsRef.current = new Set();
  }, []);

  const enterFromServer = useCallback((result: LoginResult) => {
    setPlayer(result.player);
    writeJson(PLAYER_KEY, result.player);
    knownCollectionsRef.current = null; // don't announce existing collections as new
    applyState(result.state);
  }, [applyState]);

  // Restore a saved session on load
  useEffect(() => {
    if (!getSessionToken()) {
      writeJson(STATE_KEY, null);
      return;
    }
    getTeamStatus()
      .then((state) => {
        knownCollectionsRef.current = null;
        applyState(state);
      })
      .catch((err) => {
        if (err instanceof SessionExpiredError) logout();
        // Network errors: keep the cached state; the socket will resync when back online.
      })
      .finally(() => setRestoringSession(false));
  }, [applyState, logout]);

  // If the end event was missed (phone offline), the scan still ends locally at its deadline
  useEffect(() => {
    if (!securityScan.active) return;
    const timer = setTimeout(() => {
      setSecurityScan((previous) => (previous.id === securityScan.id ? { ...previous, active: false } : previous));
      setSecurityNearby({ scan: null, distanceMeters: null });
    }, Math.max(0, securityScan.deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [securityScan.active, securityScan.id, securityScan.deadline]);

  // ── Live updates (Socket.IO) ───────────────────────────────────────
  const socketRef = useRef<GameSocket | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  useEffect(() => {
    const token = getSessionToken();
    if (!teamId || !token) return;

    const socket = connectSocket(token);
    socketRef.current = socket;
    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('team:state', (state) => {
      if (state.team.id === teamId) applyState(state);
    });
    socket.on('leaderboard:update', (snapshot) => {
      setLeaderboardTop(snapshot.top);
      setTotalTeams(snapshot.totalTeams);
    });
    socket.on('leaderboard:rank', setMyEntry);
    socket.on('powerup:activated', (powerUp: ActivePowerUp) => {
      setTeamState((previous) => {
        if (!previous) return previous;
        const next = { ...previous, team: { ...previous.team, activePowerUp: powerUp } };
        writeJson(STATE_KEY, next);
        return next;
      });
      addNotification({
        type: 'powerup',
        title: `${powerUp.name} Activated`,
        message: `${powerUp.description} Active for ${Math.ceil((powerUp.expiresAt - Date.now()) / 60_000)} minutes.`,
        duration: 7000,
      });
    });
    socket.on('security:started', (scan) => {
      setSecurityScan(scan);
      setSecurityNearby({ scan: null, distanceMeters: null });
      // The server resets every team to "not cleared" when a new scan starts
      setTeamState((prev) => (prev ? { ...prev, team: { ...prev.team, securityScanCleared: false } } : prev));
      // Ask right away whether we're already inside the scan area
      securityScanRef.current = scan;
      setTimeout(() => checkNearbyRef.current(true), 0);
      addNotification({
        type: 'security',
        title: 'SECURITY SCAN INITIATED',
        message: `Report to ${scan.designatedLocationName} within ${scan.reportingWindowMinutes} minutes and answer the security question.`,
      });
    });
    // Only says whether this phone is inside the scan area. Being outside it does NOT end the
    // scan: that only happens on security:ended or when the deadline passes.
    socket.on('security:nearby', (result) => {
      setSecurityNearby(result);
      if (result.scan) setSecurityScan(result.scan);
    });
    socket.on('security:ended', ({ scanId, penaltyPoints }) => {
      setSecurityScan((previous) => (previous.id === scanId ? { ...previous, active: false } : previous));
      setSecurityNearby({ scan: null, distanceMeters: null });
      const cleared = teamStateRef.current?.team.securityScanCleared;
      addNotification(
        cleared
          ? { type: 'success', title: 'SECURITY SCAN OVER', message: 'Your team cleared the check. No penalty.', duration: 6000 }
          : { type: 'security', title: 'SECURITY SCAN OVER', message: `Your team missed the check: -${penaltyPoints} points.` }
      );
    });
    socket.on('connect_error', (err) => {
      if (err.message === 'unauthorized') logout();
    });

    fetchLeaderboard()
      .then((l) => {
        if (l.top.length) setLeaderboardTop(l.top);
        if (l.totalTeams) setTotalTeams(l.totalTeams);
        if (l.self) setMyEntry(l.self);
      })
      .catch(() => {});

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketConnected(false);
    };
  }, [teamId, applyState, logout]);

  // Clear the displayed power-up when its server-issued expiry time is reached.
  useEffect(() => {
    const expiresAt = team?.activePowerUp?.expiresAt;
    if (!expiresAt) return;
    const delay = Math.max(0, expiresAt - Date.now());
    const timer = window.setTimeout(() => {
      setTeamState((previous) => {
        if (!previous?.team.activePowerUp || previous.team.activePowerUp.expiresAt > Date.now()) return previous;
        const next = { ...previous, team: { ...previous.team, activePowerUp: null } };
        writeJson(STATE_KEY, next);
        return next;
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [team?.activePowerUp?.expiresAt]);

  // Test mode is available only when the server enables dev tools
  useEffect(() => {
    if (!teamId) return;
    fetchAuthConfig()
      .then((cfg) => (cfg.devLogin ? fetchAllTargets() : []))
      .then(setDevTargets)
      .catch(() => setDevTargets([]));
  }, [teamId]);

  // ── Nearby detection (server decides; object locations stay secret) ──
  const geoRef = useRef(geo);
  geoRef.current = geo;

  // Position sent for server checks: real GPS, or (test mode) the running scan's own location
  const simulateSecurityRef = useRef(simulateAtSecurityScan);
  simulateSecurityRef.current = simulateAtSecurityScan;
  const checkPositionRef = useRef(() => ({ latitude: null as number | null, longitude: null as number | null }));
  checkPositionRef.current = () => {
    const scan = securityScanRef.current;
    if (simulateSecurityRef.current && scan.active) return { latitude: scan.latitude, longitude: scan.longitude };
    return { latitude: geoRef.current.latitude, longitude: geoRef.current.longitude };
  };

  // Test-mode checkpoint simulation: check immediately when switched on; turn off when the scan ends
  useEffect(() => {
    if (simulateAtSecurityScan) checkNearbyRef.current(true);
  }, [simulateAtSecurityScan]);
  useEffect(() => {
    if (!securityScan.active) setSimulateAtSecurityScan(false);
  }, [securityScan.active]);

  const collectedCount = team?.collectedTargetIds.length ?? 0;

  // Ask only when the player has moved NEARBY_MOVE_METERS or NEARBY_MAX_AGE_MS has passed,
  // and never while the app is in the background. Keeps 2,000 players to a light load.
  const lastCheckRef = useRef<{ lat: number; lon: number; at: number } | null>(null);
  const checkInFlight = useRef(false);

  const checkNearby = useCallback((force = false) => {
    const socket = socketRef.current;
    const { latitude, longitude } = checkPositionRef.current();
    if (!socket?.connected || latitude === null || longitude === null) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (checkInFlight.current) return;

    const last = lastCheckRef.current;
    const now = Date.now();
    if (
      !force &&
      last &&
      // 1 s margin so the periodic re-check (every NEARBY_MAX_AGE_MS) is never skipped by timer jitter
      now - last.at < NEARBY_MAX_AGE_MS - 1000 &&
      calculateDistanceMeters(last.lat, last.lon, latitude, longitude) < NEARBY_MOVE_METERS
    ) {
      return;
    }

    lastCheckRef.current = { lat: latitude, lon: longitude, at: now };
    checkInFlight.current = true;
    socket
      .timeout(8000)
      .emit('nearby:check', { latitude, longitude }, (err: Error | null, result) => {
        checkInFlight.current = false;
        if (!err) setServerNearby(result.target);
      });
  }, []);

  checkNearbyRef.current = checkNearby;

  // On every GPS update (the throttle above decides whether to ask)
  useEffect(() => {
    checkNearby();
  }, [geo.latitude, geo.longitude, checkNearby]);

  // Re-check immediately after connecting, after a collection, and when the app returns to the foreground
  useEffect(() => {
    if (socketConnected) checkNearby(true);
  }, [socketConnected, collectedCount, checkNearby]);

  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && checkNearby(true);
    document.addEventListener('visibilitychange', onVisible);
    // Also re-ask periodically while standing still
    const interval = setInterval(() => checkNearby(), NEARBY_MAX_AGE_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(interval);
    };
  }, [checkNearby]);

  const nearbyTarget =
    simulatedTarget && !team?.collectedTargetIds.includes(simulatedTarget.id) ? simulatedTarget : serverNearby;

  // ── Derived views ──────────────────────────────────────────────────
  const collectedById = new Map<string, HeistTarget>();
  teamState?.collections.forEach((c) => collectedById.set(c.targetId, c.target));
  const hintById = new Map<string, ClueHint>();
  teamState?.clueHints.forEach((h) => hintById.set(h.targetId, h));

  const clues: ClueView[] = (team?.clues || []).flatMap((clue, idx) => {
    const hint = hintById.get(clue.targetId);
    if (!hint) return [];
    return [{
      clue,
      hint,
      found: collectedById.get(clue.targetId) ?? null,
      number: idx + 1,
      source: clue.sourceTargetId ? collectedById.get(clue.sourceTargetId) ?? null : null,
    }];
  });
  const activeClues = clues.filter((c) => c.clue.status === 'active');

  const collectionHistory: CollectionRecord[] = (teamState?.collections || []).map((c) => ({
    targetId: c.targetId,
    targetName: c.target.location,
    modelName: c.target.model?.name || '',
    modelPath: c.target.model?.path || '',
    rarity: c.target.rarity,
    points: c.points,
    collectedAt: c.collectedAt,
    clueText: c.target.question,
  }));

  // ── Google / dev sign-in ───────────────────────────────────────────
  const signInWithGoogle = useCallback(async (credential: string): Promise<string | null> => {
    try {
      enterFromServer(await loginWithGoogle(credential));
      return null;
    } catch (err) {
      return (err as Error).message || 'Sign-in failed. Please try again.';
    }
  }, [enterFromServer]);

  const signInDev = useCallback(async (pin: string, customName?: string): Promise<string | null> => {
    try {
      enterFromServer(await devLogin(pin.trim(), customName?.trim() || undefined));
      return null;
    } catch (err) {
      return (err as Error).message || 'Login failed.';
    }
  }, [enterFromServer]);

  // ── Collect (server validates location + answer) ───────────────────
  const collectTarget = useCallback(async (targetId: string, answer: string): Promise<CollectAttemptResult> => {
    if (!team) return { success: false, message: 'Not signed in.' };

    // Real GPS position, or the simulated object's own coordinates in test mode
    const simulated = simulatedTarget?.id === targetId ? simulatedTarget : null;
    const { latitude, longitude, accuracy } = geoRef.current;
    const position = simulated
      ? { latitude: simulated.latitude, longitude: simulated.longitude, accuracy: undefined }
      : latitude !== null && longitude !== null
      ? { latitude, longitude, accuracy: accuracy ?? undefined }
      : null;

    if (!position) {
      return { success: false, message: 'Waiting for GPS. Make sure location access is allowed.' };
    }

    let result;
    try {
      ownCollectionsRef.current.add(targetId);
      result = await apiCollectTarget(targetId, position.latitude, position.longitude, answer, position.accuracy);
    } catch {
      ownCollectionsRef.current.delete(targetId);
      return { success: false, message: 'Network error. Check your connection and try again.' };
    }

    if (!result.success) {
      ownCollectionsRef.current.delete(targetId);
      return { success: false, message: result.message };
    }

    if (result.state) applyState(result.state);
    setSimulatedTarget(null);
    setServerNearby(null);

    const name = result.collectedTarget?.model?.name || 'Object';
    const points = result.pointsAwarded ?? 0;
    if (result.newClue) {
      addNotification({
        type: 'info',
        title: 'New Clue Unlocked',
        message: `${name} revealed a lead to another object. Check your Clues.`,
      });
    } else if (result.clueSlotsFull) {
      addNotification({
        type: 'warning',
        title: 'Clue Slots Full',
        message: 'You already hold 3 active clues. Solve one to unlock new leads.',
      });
    }
    addNotification({
      type: 'success',
      title: result.clueCompleted ? 'Clue Solved!' : 'Bonus Find!',
      message: `${name} collected. +${points} points!`,
      duration: 5000,
    });

    return {
      success: true,
      message: `Correct! ${name} secured.`,
      points,
      clueCompleted: result.clueCompleted,
      newClue: result.newClue ?? null,
      slotsFull: result.clueSlotsFull,
    };
  }, [team, simulatedTarget, applyState, addNotification]);

  const submitSecurityAnswer = useCallback(async (answer: string) => {
    const socket = socketRef.current;
    const scan = securityNearby.scan || (securityScan.active ? securityScan : null);
    const { latitude, longitude } = checkPositionRef.current();
    if (!socket?.connected || !scan || latitude === null || longitude === null) {
      return { success: false, message: 'Reach the active security location first.' };
    }
    return new Promise<{ success: boolean; message: string }>((resolve) => {
      socket.timeout(8000).emit(
        'security:answer',
        { scanId: scan.id, latitude, longitude, answer },
        (err, result) => {
          if (err) resolve({ success: false, message: 'Security answer timed out. Try again.' });
          else {
            if (result.success) {
              // Apply the cleared state now, so the pending banner and timer go away at once
              if (result.state) applyState(result.state);
              setSecurityNearby({ scan: null, distanceMeters: null });
              addNotification({ type: 'success', title: 'SECURITY SCAN DONE', message: result.message, duration: 5000 });
            }
            resolve(result);
          }
        }
      );
    });
  }, [securityNearby.scan, securityScan, addNotification, applyState]);

  // ── Panel & AR Controls ─────────────────────────────────────────────
  const openAR = useCallback((target: HeistTarget) => setArTarget(target), []);
  const closeAR = useCallback(() => setArTarget(null), []);
  const openSecurityScanner = useCallback(() => {
    setArTarget(null);
    setIsNotificationPanelOpen(false);
    setSecurityScannerOpen(true);
  }, []);
  const closeSecurityScanner = useCallback(() => setSecurityScannerOpen(false), []);
  const openNotificationPanel = useCallback(() => setIsNotificationPanelOpen(true), []);
  const closeNotificationPanel = useCallback(() => setIsNotificationPanelOpen(false), []);

  return (
    <GameContext.Provider
      value={{
        team,
        player,
        members: teamState?.members || [],
        restoringSession,
        signInWithGoogle,
        signInDev,
        logout,
        gameStartedAt,
        gameDurationMs,
        totalTargets: teamState?.totalTargets ?? 0,
        leaderboard:
          myEntry && !leaderboardTop.some((e) => e.teamId === myEntry.teamId)
            ? [...leaderboardTop, myEntry]
            : leaderboardTop,
        myRank: myEntry?.rank ?? null,
        totalTeams,
        securityScan,
        securityNearby,
        submitSecurityAnswer,
        notifications,
        clues,
        activeClues,
        geo,
        nearbyTarget,
        collectionHistory,
        collectTarget,
        devTargets,
        simulateAtSecurityScan,
        setSimulateAtSecurityScan,
        socketConnected,
        simulatedTarget,
        setSimulatedTarget,
        dismissNotification,
        clearAllNotifications,
        isNotificationPanelOpen,
        openNotificationPanel,
        closeNotificationPanel,
        arTarget,
        openAR,
        closeAR,
        securityScannerOpen,
        openSecurityScanner,
        closeSecurityScanner,
      }}
    >
      {children}
    </GameContext.Provider>
  );
}
