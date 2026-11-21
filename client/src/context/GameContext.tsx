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
  GameClock,
  GameStatus,
  HotZone,
} from '@mirage/shared';
import {
  loginWithGoogle,
  devLogin,
  getSessionToken,
  setSessionToken,
  getTeamStatus,
  collectTarget as apiCollectTarget,
  fetchLeaderboard,
  fetchGameClock,
  fetchAllTargets,
  fetchAuthConfig,
  SessionExpiredError,
  LoginResult,
  Player,
} from '../services/api';
import { connectSocket, GameSocket } from '../services/socket';
import { useGeolocation, GeoPosition, calculateDistanceMeters } from '../utils/useGeolocation';
import { playNotificationSound } from '../utils/notificationSound';
import { primeOrientationPermission } from '../components/ar/cameraScene';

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

/** Result of a security scan answer, with the crew's scan progress when it succeeded. */
export interface SecurityAnswerOutcome {
  success: boolean;
  message: string;
  progress?: { scanned: number; required: number; cleared: boolean };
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
  /** Why points were multiplied, e.g. "Hot Zone x2". */
  bonus?: string;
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
  /** Official game clock from the server. */
  gameStatus: GameStatus;
  gameStartedAt: number | null;
  gameEndsAt: number | null;
  gameDurationMs: number;
  /** Add to Date.now() to get the server's time (corrects a phone clock that is off). */
  serverOffsetMs: number;
  /** Active Hot Zone (objects inside it score extra), or null. */
  hotZone: HotZone | null;
  totalTargets: number;
  /** Top of the leaderboard, plus the player's own team appended if it is outside the top. */
  leaderboard: LeaderboardEntry[];
  myRank: number | null;
  totalTeams: number;
  leaderboardVisible: boolean;
  securityScan: SecurityScanEvent;
  securityNearby: SecurityNearbyResult;
  submitSecurityAnswer: (answer: string) => Promise<SecurityAnswerOutcome>;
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
  /** Ask the server right now what's at the player's location (object + security checkpoint). */
  refreshNearby: () => void;
  /** Last nearby check sent to the server (for the camera's ?arDebug=1 readout). */
  lastNearbyCheck: { at: number; latitude: number; longitude: number; found: string | null; error: boolean } | null;

  // Notifications
  dismissNotification: (id: string) => void;
  clearAllNotifications: () => void;

  // Notification Panel
  isNotificationPanelOpen: boolean;
  openNotificationPanel: () => void;
  closeNotificationPanel: () => void;

  // Camera: objects and the security scanner can only be found with it open.
  // Nearby checks run only while it is open, and nothing is announced outside it.
  cameraOpen: boolean;
  openCamera: () => void;
  /** Practice camera (How to Play): shows a demo object, never talks to the server, works any time. */
  practiceOpen: boolean;
  openPracticeCamera: () => void;
  /** Closes the camera (game or practice). */
  closeCamera: () => void;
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
// Nearby checks while the camera is open: quicker than the old background checks,
// so an object appears soon after the player reaches it (server allows one per 2 s).
const CAMERA_CHECK_MS = 5000;
const CAMERA_CHECK_MOVE_METERS = 5;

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
  const [leaderboardVisible, setLeaderboardVisible] = useState(false);

  const team = teamState?.team ?? null;
  const teamStateRef = useRef(teamState);
  teamStateRef.current = teamState;
  const teamId = team?.id ?? null;

  // Official game clock (server-owned; pushed over the socket as game:state)
  const [gameClock, setGameClock] = useState<GameClock | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const gameStatusRef = useRef<GameStatus | null>(null);
  const [hotZone, setHotZone] = useState<HotZone | null>(null);
  const hotZoneRef = useRef(hotZone);
  hotZoneRef.current = hotZone;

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
  const [lastNearbyCheck, setLastNearbyCheck] = useState<GameContextType['lastNearbyCheck']>(null);

  // Test mode
  const [devTargets, setDevTargets] = useState<HeistTarget[]>([]);
  const [simulatedTarget, setSimulatedTarget] = useState<HeistTarget | null>(null);
  const [simulateAtSecurityScan, setSimulateAtSecurityScan] = useState(false);

  // AR & Panel states
  const [cameraOpen, setCameraOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const cameraOpenRef = useRef(false);
  cameraOpenRef.current = cameraOpen;
  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);

  // ── Notifications ──────────────────────────────────────────────────
  const addNotification = useCallback((n: Omit<GameNotification, 'id' | 'timestamp'>) => {
    const notif: GameNotification = {
      ...n,
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    };
    setNotifications((prev) => [notif, ...prev]);
    // Sound only for power-ups and security scans; everything else is silent
    if (n.type === 'powerup' || n.type === 'security') playNotificationSound();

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
  // Set just before applying the state from this phone's own security scan (no teammate alert)
  const ownScanRef = useRef(false);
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

    // A teammate was scanned at the security checkpoint (this phone's own scan is announced elsewhere)
    const before = teamStateRef.current?.team;
    const after = state.team;
    const beforeCount = before?.securityScanCheckins?.length ?? 0;
    const afterCount = after.securityScanCheckins?.length ?? 0;
    if (before && !ownScanRef.current && afterCount > beforeCount) {
      const required = after.securityScanRequired ?? 2;
      addNotification(
        after.securityScanCleared && !before.securityScanCleared
          ? { type: 'success', title: 'CREW CLEARED', message: `${Math.min(afterCount, required)}/${required} of your crew scanned. No penalty.`, duration: 6000 }
          : {
              type: 'success',
              title: 'TEAMMATE SCANNED',
              message: `Crew scanned ${Math.min(afterCount, required)}/${required}. ${required - afterCount} more needed at the checkpoint.`,
              duration: 6000,
            }
      );
    }
    ownScanRef.current = false;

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
    setCameraOpen(false);
    setPracticeOpen(false);
    setIsNotificationPanelOpen(false);
    setGameClock(null);
    setHotZone(null);
    gameStatusRef.current = null;
    prevEndsAtRef.current = null;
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

  // ── Game clock ──
  const prevEndsAtRef = useRef<number | null>(null);
  const handleGameClock = useCallback(
    (clock: GameClock) => {
      setServerOffsetMs(clock.serverTime - Date.now());
      const prev = gameStatusRef.current;
      const prevEndsAt = prevEndsAtRef.current;
      gameStatusRef.current = clock.status;
      prevEndsAtRef.current = clock.endsAt;
      setGameClock(clock);
      if (prev === null) return; // first value after loading: nothing to announce

      if (prev !== 'running' && clock.status === 'running') {
        addNotification({ type: 'info', title: 'THE HEIST HAS BEGUN', message: 'Your clues are unlocked. Good luck!', duration: 8000 });
      } else if (prev === 'running' && clock.status === 'ended') {
        addNotification({ type: 'warning', title: 'GAME OVER', message: 'Time is up. Check the leaderboard for the final standings.' });
      } else if (prev === 'running' && clock.status === 'running' && prevEndsAt && clock.endsAt && clock.endsAt !== prevEndsAt) {
        const diff = Math.round((clock.endsAt - prevEndsAt) / 60_000);
        addNotification({
          type: 'info',
          title: diff > 0 ? 'TIME EXTENDED' : 'TIME SHORTENED',
          message: `The organisers ${diff > 0 ? 'added' : 'removed'} ${Math.abs(diff)} minute${Math.abs(diff) === 1 ? '' : 's'}.`,
          duration: 6000,
        });
      }

      // Clue hints are hidden before the start: refresh the team state when that changes.
      // Spread over a few seconds so 2,000 phones don't all ask in the same instant.
      if ((prev === 'not_started') !== (clock.status === 'not_started')) {
        setTimeout(() => {
          getTeamStatus().then(applyState).catch(() => {});
        }, Math.random() * 3000);
      }
    },
    [addNotification, applyState]
  );

  // 5-minute warning, and ending locally on time even if the "ended" message is missed
  useEffect(() => {
    if (gameClock?.status !== 'running' || !gameClock.endsAt) return;
    const localEndsAt = gameClock.endsAt - serverOffsetMs;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const warnDelay = localEndsAt - 5 * 60_000 - Date.now();
    if (warnDelay > 0) {
      timers.push(
        setTimeout(
          () => addNotification({ type: 'warning', title: '5 MINUTES LEFT', message: 'The heist ends in 5 minutes. Collect what you can!' }),
          warnDelay
        )
      );
    }
    timers.push(
      setTimeout(() => {
        setGameClock((c) => (c && c.status === 'running' && c.endsAt === gameClock.endsAt ? { ...c, status: 'ended' } : c));
      }, Math.max(0, localEndsAt - Date.now()))
    );
    return () => timers.forEach(clearTimeout);
  }, [gameClock?.status, gameClock?.endsAt, serverOffsetMs, addNotification]);

  // The Hot Zone also ends locally on time, in case the "ended" message is missed
  useEffect(() => {
    if (!hotZone) return;
    const id = hotZone.id;
    const timer = setTimeout(
      () => setHotZone((current) => (current?.id === id ? null : current)),
      Math.max(0, hotZone.endsAt - serverOffsetMs - Date.now())
    );
    return () => clearTimeout(timer);
  }, [hotZone, serverOffsetMs]);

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
    socket.on('leaderboard:visibility', ({ visible }) => {
      setLeaderboardVisible(visible);
    });
    socket.on('game:state', handleGameClock);
    socket.on('hotzone:started', (zone) => {
      // Re-sent on every reconnect: only announce a zone we didn't know about
      if (hotZoneRef.current?.id !== zone.id) {
        addNotification({
            type: 'powerup',
            title: `\u{1F525} HOT ZONE: ${zone.name}`,
            message: `Objects in this area score ×${zone.multiplier} for ${Math.max(1, Math.round((zone.endsAt - zone.startedAt) / 60_000))} minutes.`,
            duration: 8000,
        });
      }
      hotZoneRef.current = zone;
      setHotZone(zone);
    });
    socket.on('hotzone:ended', ({ id }) => {
      const current = hotZoneRef.current;
      if (current?.id !== id) return;
      addNotification({ type: 'info', title: 'Hot Zone over', message: `${current.name} is back to normal points.`, duration: 5000 });
      hotZoneRef.current = null;
      setHotZone(null);
    });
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
      setTeamState((prev) =>
        prev ? { ...prev, team: { ...prev.team, securityScanCleared: false, securityScanCheckins: [] } } : prev
      );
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
        setLeaderboardVisible(l.visible);
      })
      .catch(() => {});
    fetchGameClock()
      .then((clock) => clock && handleGameClock(clock))
      .catch(() => {});

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketConnected(false);
    };
  }, [teamId, applyState, logout, handleGameClock]);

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

  // Only while the camera is open: ask when the player has moved CAMERA_CHECK_MOVE_METERS or
  // CAMERA_CHECK_MS has passed, and never while the app is in the background.
  const lastCheckRef = useRef<{ lat: number; lon: number; at: number } | null>(null);
  const checkInFlight = useRef(false);

  const checkNearby = useCallback((force = false) => {
    if (!cameraOpenRef.current) return;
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
      // 1 s margin so the periodic re-check (every CAMERA_CHECK_MS) is never skipped by timer jitter
      now - last.at < CAMERA_CHECK_MS - 1000 &&
      calculateDistanceMeters(last.lat, last.lon, latitude, longitude) < CAMERA_CHECK_MOVE_METERS
    ) {
      return;
    }

    lastCheckRef.current = { lat: latitude, lon: longitude, at: now };
    checkInFlight.current = true;
    socket
      .timeout(8000)
      .emit('nearby:check', { latitude, longitude, accuracy: geoRef.current.accuracy ?? undefined }, (err: Error | null, result) => {
        checkInFlight.current = false;
        if (!err) setServerNearby(result.target);
        setLastNearbyCheck({
          at: Date.now(),
          latitude,
          longitude,
          found: err ? null : result.target ? `${result.target.model?.name ?? result.target.id} (${result.distanceMeters} m)` : null,
          error: !!err,
        });
      });
  }, []);

  checkNearbyRef.current = checkNearby;

  // On every GPS update (the throttle above decides whether to ask)
  useEffect(() => {
    checkNearby();
  }, [geo.latitude, geo.longitude, checkNearby]);

  // Re-check immediately when the camera opens, after connecting, after a collection,
  // and when the app returns to the foreground
  useEffect(() => {
    if (socketConnected && cameraOpen) checkNearby(true);
  }, [socketConnected, cameraOpen, collectedCount, checkNearby]);

  // Camera closed: forget what was nearby, so nothing is shown or hinted outside the camera
  useEffect(() => {
    if (cameraOpen) return;
    lastCheckRef.current = null;
    setServerNearby(null);
    setSecurityNearby({ scan: null, distanceMeters: null });
  }, [cameraOpen]);

  useEffect(() => {
    if (!cameraOpen) return;
    const onVisible = () => document.visibilityState === 'visible' && checkNearby(true);
    document.addEventListener('visibilitychange', onVisible);
    // Also re-ask periodically while standing still
    const interval = setInterval(() => checkNearby(), CAMERA_CHECK_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(interval);
    };
  }, [cameraOpen, checkNearby]);

  // Never report an object the team already collected (a nearby reply sent just before the
  // collection can arrive after it)
  const nearbyTarget =
    simulatedTarget && !team?.collectedTargetIds.includes(simulatedTarget.id)
      ? simulatedTarget
      : serverNearby && !team?.collectedTargetIds.includes(serverNearby.id)
      ? serverNearby
      : null;

  // The camera is only for the running game: close it when the game isn't running
  const gameRunning = gameClock?.status === 'running';
  useEffect(() => {
    if (!gameRunning) setCameraOpen(false);
  }, [gameRunning]);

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
      // Keep it marked as ours: the request may have reached the server before the connection
      // dropped, and then the update that follows must not say "Teammate secured an object".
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
      bonus: result.bonus,
    };
  }, [team, simulatedTarget, applyState, addNotification]);

  const submitSecurityAnswer = useCallback(async (answer: string) => {
    const socket = socketRef.current;
    const scan = securityNearby.scan || (securityScan.active ? securityScan : null);
    const { latitude, longitude } = checkPositionRef.current();
    if (!socket?.connected || !scan || latitude === null || longitude === null) {
      return { success: false, message: 'Reach the active security location first.' };
    }
    return new Promise<SecurityAnswerOutcome>((resolve) => {
      socket.timeout(8000).emit(
        'security:answer',
        { scanId: scan.id, latitude, longitude, answer },
        (err, result) => {
          if (err) resolve({ success: false, message: 'Security answer timed out. Try again.' });
          else {
            let progress: SecurityAnswerOutcome['progress'];
            if (result.success) {
              // Apply the new state now, so this phone's scanner and the banners update at once
              if (result.state) {
                ownScanRef.current = true;
                applyState(result.state);
                const t = result.state.team;
                progress = {
                  scanned: Math.min(t.securityScanCheckins.length, t.securityScanRequired),
                  required: t.securityScanRequired,
                  cleared: t.securityScanCleared,
                };
              }
              setSecurityNearby({ scan: null, distanceMeters: null });
              addNotification({
                type: 'success',
                title: progress && !progress.cleared ? 'YOU ARE SCANNED' : 'CREW CLEARED',
                message: result.message,
                duration: 6000,
              });
            }
            resolve({ success: result.success, message: result.message, progress });
          }
        }
      );
    });
  }, [securityNearby.scan, securityScan, addNotification, applyState]);

  // ── Panel & AR Controls ─────────────────────────────────────────────
  const openCamera = useCallback(() => {
    if (gameStatusRef.current !== 'running') return;
    // Called from the OPEN CAMERA tap: iPhone only shows the motion-sensor prompt inside a tap
    primeOrientationPermission();
    setIsNotificationPanelOpen(false);
    setPracticeOpen(false);
    setCameraOpen(true);
  }, []);
  const openPracticeCamera = useCallback(() => {
    primeOrientationPermission();
    setIsNotificationPanelOpen(false);
    setCameraOpen(false);
    setPracticeOpen(true);
  }, []);
  const closeCamera = useCallback(() => {
    setCameraOpen(false);
    setPracticeOpen(false);
  }, []);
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
        gameStatus: gameClock?.status ?? 'not_started',
        gameStartedAt: gameClock?.startedAt ?? null,
        gameEndsAt: gameClock?.endsAt ?? null,
        gameDurationMs: (gameClock?.durationMinutes ?? GAME_CONSTANTS.TOTAL_DURATION_MINUTES) * 60_000,
        serverOffsetMs,
        hotZone,
        totalTargets: teamState?.totalTargets ?? 0,
        leaderboard:
          myEntry && !leaderboardTop.some((e) => e.teamId === myEntry.teamId)
            ? [...leaderboardTop, myEntry]
            : leaderboardTop,
        myRank: myEntry?.rank ?? null,
        totalTeams,
        leaderboardVisible,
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
        refreshNearby: () => checkNearbyRef.current(true),
        lastNearbyCheck,
        simulatedTarget,
        setSimulatedTarget,
        dismissNotification,
        clearAllNotifications,
        isNotificationPanelOpen,
        openNotificationPanel,
        closeNotificationPanel,
        cameraOpen,
        openCamera,
        practiceOpen,
        openPracticeCamera,
        closeCamera,
      }}
    >
      {children}
    </GameContext.Provider>
  );
}
