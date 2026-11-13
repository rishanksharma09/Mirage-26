import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import {
  HeistTarget,
  Team,
  TeamClue,
  LeaderboardEntry,
  SecurityScanEvent,
  ActivePowerUp,
  applyCollectionToClues,
  ensureStartingClue,
} from '@mirage/shared';
import { calculateDistanceMeters } from '../utils/useGeolocation';
import {
  loginWithGoogle,
  devLogin,
  setSessionToken,
  LoginResult,
  Player,
} from '../services/api';
import {
  MOCK_TARGETS,
  MOCK_SECURITY_SCAN,
  getTargetById,
  verifyAnswer,
  generateLeaderboard,
  getMockTeamByPin,
  MOCK_TEAMS,
} from '../mockData';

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
  target: HeistTarget;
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
  /** Target of the clue issued by this collection, if any. */
  newClueTarget?: HeistTarget | null;
  /** No new clue was issued because the team already holds the maximum. */
  slotsFull?: boolean;
}

// ── Game Context type ────────────────────────────────────────────────
interface GameContextType {
  // Auth
  team: Team | null;
  player: Player | null;
  /** Google sign-in: resolves to null on success, or a player-facing error message. */
  signInWithGoogle: (credential: string) => Promise<string | null>;
  /** Server PIN login for local testing (server needs ALLOW_DEV_LOGIN=true). */
  signInDev: (pin: string, customName?: string) => Promise<string | null>;
  /** Offline demo login against mock teams (no server). */
  login: (pin: string, customName?: string) => boolean;
  logout: () => void;

  // Game state
  gameStartedAt: number;
  gameDurationMs: number;
  allTargets: HeistTarget[];
  leaderboard: LeaderboardEntry[];
  securityScan: SecurityScanEvent;
  notifications: GameNotification[];

  // Clue state
  clues: ClueView[];        // every clue, in the order received
  activeClues: ClueView[];  // clues whose object is not collected yet
  revealedHintIds: string[];
  revealHint: (targetId: string) => void;

  // Collection (any uncollected object can be collected, clued or not)
  collectionHistory: CollectionRecord[];
  findNearbyTarget: (latitude: number, longitude: number) => HeistTarget | null;
  collectTarget: (targetId: string, answer: string) => CollectAttemptResult;

  // Security scan
  completeSecurityScan: () => void;
  toggleSecurityScanDemo: () => void;
  triggerSecurityScanAlert: (locationName?: string, windowMinutes?: number) => void;

  // Geofence simulation: id of the object to pretend the team is standing at
  simulatedTargetId: string | null;
  setSimulatedTargetId: (id: string | null) => void;

  // Notifications
  addNotification: (n: Omit<GameNotification, 'id' | 'timestamp'>) => void;
  dismissNotification: (id: string) => void;
  clearAllNotifications: () => void;

  // Notification Panel
  isNotificationPanelOpen: boolean;
  openNotificationPanel: () => void;
  closeNotificationPanel: () => void;

  // AR
  arOpen: boolean;
  arTarget: HeistTarget | null;
  openAR: (target: HeistTarget) => void;
  closeAR: () => void;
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

// ── Provider ─────────────────────────────────────────────────────────
export function GameProvider({ children }: { children: ReactNode }) {
  // All teams for leaderboard
  const [allTeamsList, setAllTeamsList] = useState<Team[]>(() => {
    const saved = localStorage.getItem('mirage_teams_v3');
    return saved ? JSON.parse(saved) : Object.values(MOCK_TEAMS);
  });

  // Active team
  const [team, setTeam] = useState<Team | null>(() => {
    const saved = localStorage.getItem('mirage_active_team_v3');
    return saved ? JSON.parse(saved) : null;
  });

  // Signed-in player (Google identity)
  const [player, setPlayer] = useState<Player | null>(() => {
    try {
      const saved = localStorage.getItem('mirage_player_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Game timing: 150 minutes from "now" for demo
  const [gameStartedAt] = useState(() => Date.now() - 25 * 60 * 1000); // 25 min in
  const gameDurationMs = 150 * 60 * 1000;

  // Hints revealed per clue (by target id)
  const [revealedHintIds, setRevealedHintIds] = useState<string[]>([]);

  // Collection history
  const [collectionHistory, setCollectionHistory] = useState<CollectionRecord[]>(() => {
    const saved = localStorage.getItem('mirage_collections_v3');
    return saved ? JSON.parse(saved) : [];
  });

  // Security scan
  const [securityScan, setSecurityScan] = useState<SecurityScanEvent>(MOCK_SECURITY_SCAN);

  // Notifications
  const [notifications, setNotifications] = useState<GameNotification[]>([
    {
      id: 'notif_welcome',
      type: 'info',
      title: 'ORACLE LINK ESTABLISHED',
      message: 'All 49 campus objectives are live. Follow clues and scan artifacts in AR.',
      timestamp: Date.now() - 600000,
    },
    {
      id: 'notif_powerup_info',
      type: 'powerup',
      title: 'POWER-UP PROTOCOL READY',
      message: 'Periodic 2X Double Loot cycles will broadcast across campus channels.',
      timestamp: Date.now() - 300000,
    },
  ]);

  // Geofence sim
  const [simulatedTargetId, setSimulatedTargetId] = useState<string | null>(null);

  // AR & Panel states
  const [arTarget, setArTarget] = useState<HeistTarget | null>(null);
  const arOpen = arTarget !== null;
  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);

  // Derived
  const leaderboard = generateLeaderboard(allTeamsList);
  const allTargets = MOCK_TARGETS;

  // Clues resolved to their targets
  const clues: ClueView[] = (team?.clues || []).flatMap((clue, idx) => {
    const target = getTargetById(clue.targetId);
    if (!target) return [];
    return [{
      clue,
      target,
      number: idx + 1,
      source: clue.sourceTargetId ? getTargetById(clue.sourceTargetId) : null,
    }];
  });
  const activeClues = clues.filter((c) => c.clue.status === 'active');

  // Persist
  useEffect(() => {
    localStorage.setItem('mirage_teams_v3', JSON.stringify(allTeamsList));
  }, [allTeamsList]);

  useEffect(() => {
    if (team) {
      localStorage.setItem('mirage_active_team_v3', JSON.stringify(team));
    } else {
      localStorage.removeItem('mirage_active_team_v3');
    }
  }, [team]);

  useEffect(() => {
    localStorage.setItem('mirage_collections_v3', JSON.stringify(collectionHistory));
  }, [collectionHistory]);

  // ── Enter the game as a team ───────────────────────────────────────
  const enterTeam = useCallback((entered: Team) => {
    let chosenTeam = entered;

    // First entry: hand out the starting clue (the server already does this for real logins)
    const startingClues = ensureStartingClue(
      chosenTeam.clues || [],
      MOCK_TARGETS,
      chosenTeam.collectedTargetIds || []
    );
    if (startingClues !== chosenTeam.clues) {
      chosenTeam = { ...chosenTeam, clues: startingClues };
    }

    const finalTeam = chosenTeam;
    setAllTeamsList((prev) =>
      prev.some((t) => t.id === finalTeam.id)
        ? prev.map((t) => (t.id === finalTeam.id ? finalTeam : t))
        : [...prev, finalTeam]
    );
    setTeam(finalTeam);
    setRevealedHintIds([]);

    // Rebuild collection history from existing collected IDs
    const existingCollections: CollectionRecord[] = (finalTeam.collectedTargetIds || []).map((id) => {
      const t = getTargetById(id);
      return {
        targetId: id,
        targetName: t?.location || '',
        modelName: t?.model?.name || '',
        modelPath: t?.model?.path || '',
        rarity: (t?.rarity || 'common') as 'common' | 'uncommon' | 'rare',
        points: t?.points || 0,
        collectedAt: Date.now() - Math.random() * 3600000,
        clueText: t?.question || '',
      };
    });
    setCollectionHistory(existingCollections);
  }, []);

  const enterFromServer = useCallback((result: LoginResult) => {
    setPlayer(result.player);
    try {
      localStorage.setItem('mirage_player_v1', JSON.stringify(result.player));
    } catch {
      // storage unavailable
    }
    enterTeam({
      ...result.team,
      clues: result.team.clues || [],
      collectedTargetIds: result.team.collectedTargetIds || [],
    });
  }, [enterTeam]);

  // ── Google sign-in ─────────────────────────────────────────────────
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

  // ── Offline demo login (mock teams, no server) ─────────────────────
  const login = useCallback((pin: string, customName?: string): boolean => {
    const norm = pin.trim().toUpperCase();
    if (!norm) return false;

    const existing = allTeamsList.find((t) => t.code.toUpperCase() === norm);
    const chosenTeam: Team | null = existing ? { ...existing } : getMockTeamByPin(norm);
    if (!chosenTeam) return false;
    if (customName?.trim()) chosenTeam.name = customName.trim();

    enterTeam(chosenTeam);
    return true;
  }, [allTeamsList, enterTeam]);

  // ── Logout ─────────────────────────────────────────────────────────
  const logout = useCallback(() => {
    setSessionToken(null);
    setPlayer(null);
    try {
      localStorage.removeItem('mirage_player_v1');
    } catch {
      // storage unavailable
    }
    setTeam(null);
    setRevealedHintIds([]);
    setSimulatedTargetId(null);
    setArTarget(null);
    setIsNotificationPanelOpen(false);
    setCollectionHistory([]);
  }, []);

  // ── Reveal hint ────────────────────────────────────────────────────
  const revealHint = useCallback((targetId: string) => {
    setRevealedHintIds((prev) => (prev.includes(targetId) ? prev : [...prev, targetId]));
  }, []);

  // ── Nearby detection ───────────────────────────────────────────────
  // Closest object the team has not collected whose geofence contains the
  // player, clued or not, so objects found on the way can be collected too.
  const findNearbyTarget = useCallback((latitude: number, longitude: number): HeistTarget | null => {
    if (!team) return null;
    let nearest: HeistTarget | null = null;
    let nearestDistance = Infinity;
    for (const t of MOCK_TARGETS) {
      if (team.collectedTargetIds.includes(t.id)) continue;
      const d = calculateDistanceMeters(latitude, longitude, t.latitude, t.longitude);
      if (d <= t.radiusMeters && d < nearestDistance) {
        nearest = t;
        nearestDistance = d;
      }
    }
    return nearest;
  }, [team]);

  // ── Collect ────────────────────────────────────────────────────────
  const collectTarget = useCallback((targetId: string, answer: string): CollectAttemptResult => {
    const target = getTargetById(targetId);
    if (!team || !target) {
      return { success: false, message: 'No object detected.' };
    }
    if (team.collectedTargetIds.includes(target.id)) {
      return { success: false, message: 'Your team has already secured this object.' };
    }

    const isCorrect = verifyAnswer(target, answer);
    if (!isCorrect) {
      return { success: false, message: 'Incorrect answer. Inspect the question and try again.' };
    }

    const multiplier = team.activePowerUp?.type === 'DOUBLE_LOOT' ? 2 : 1;
    const pointsEarned = target.points * multiplier;
    const outcome = applyCollectionToClues(team.clues || [], team.collectedTargetIds, target.id, MOCK_TARGETS);
    const newClueTarget = outcome.newClue ? getTargetById(outcome.newClue.targetId) : null;

    const updatedTeam: Team = {
      ...team,
      score: team.score + pointsEarned,
      collectedTargetIds: [...team.collectedTargetIds, target.id],
      clues: outcome.clues,
    };

    setCollectionHistory((prev) => [
      ...prev,
      {
        targetId: target.id,
        targetName: target.location,
        modelName: target.model?.name || '',
        modelPath: target.model?.path || '',
        rarity: target.rarity,
        points: pointsEarned,
        collectedAt: Date.now(),
        clueText: target.question,
      },
    ]);

    setTeam(updatedTeam);
    setAllTeamsList((prev) => prev.map((t) => (t.id === updatedTeam.id ? updatedTeam : t)));
    setSimulatedTargetId(null);

    const now = Date.now();
    const newNotifs: GameNotification[] = [];
    if (newClueTarget) {
      newNotifs.push({
        id: `notif_${now}_clue`,
        type: 'info',
        title: 'New Clue Unlocked',
        message: `${target.model?.name} revealed a lead to another object. Check your Clues.`,
        timestamp: now,
      });
    } else if (outcome.slotsFull) {
      newNotifs.push({
        id: `notif_${now}_full`,
        type: 'warning',
        title: 'Clue Slots Full',
        message: 'You already hold 3 active clues. Solve one to unlock new leads.',
        timestamp: now,
      });
    }
    newNotifs.push({
      id: `notif_${now}`,
      type: 'success',
      title: outcome.clueCompleted ? 'Clue Solved!' : 'Bonus Find!',
      message: `${target.model?.name} collected. +${pointsEarned} points!`,
      timestamp: now,
      duration: 5000,
    });
    setNotifications((prev) => [...newNotifs, ...prev]);

    return {
      success: true,
      message: `Correct! ${target.model?.name} secured.`,
      points: pointsEarned,
      clueCompleted: outcome.clueCompleted,
      newClueTarget,
      slotsFull: outcome.slotsFull,
    };
  }, [team]);

  // ── Security scan ──────────────────────────────────────────────────
  const completeSecurityScan = useCallback(() => {
    if (!team) return;
    const updatedTeam = { ...team, securityScanCleared: true };
    setTeam(updatedTeam);
    setAllTeamsList((prev) => prev.map((t) => (t.id === updatedTeam.id ? updatedTeam : t)));
    setSecurityScan((prev) => ({
      ...prev,
      clearedTeamIds: [...prev.clearedTeamIds, team.id],
    }));

    const notif: GameNotification = {
      id: `notif_${Date.now()}`,
      type: 'success',
      title: 'Scan Cleared',
      message: 'Security checkpoint verified successfully. Penalty averted.',
      timestamp: Date.now(),
      duration: 5000,
    };
    setNotifications((prev) => [notif, ...prev]);
  }, [team]);

  const toggleSecurityScanDemo = useCallback(() => {
    setSecurityScan((prev) => ({ ...prev, active: !prev.active }));
  }, []);

  const triggerSecurityScanAlert = useCallback((locationName?: string, windowMinutes: number = 5) => {
    const loc = locationName || 'Center of Science (COS)';
    const deadline = Date.now() + windowMinutes * 60 * 1000;

    setSecurityScan({
      id: `scan_${Date.now()}`,
      active: true,
      designatedLocationName: loc,
      latitude: 30.3544,
      longitude: 76.3680,
      radiusMeters: 30,
      startedAt: Date.now(),
      deadline: deadline,
      reportingWindowMinutes: windowMinutes,
      penaltyPoints: 100,
      clearedTeamIds: [],
    });

    if (team) {
      const updatedTeam = { ...team, securityScanCleared: false };
      setTeam(updatedTeam);
      setAllTeamsList((prev) => prev.map((t) => (t.id === updatedTeam.id ? updatedTeam : t)));
    }

    const notif: GameNotification = {
      id: `notif_security_${Date.now()}`,
      type: 'security',
      title: '🚨 SECURITY SCAN REQUIRED',
      message: `Mid-game muster initiated! Report to ${loc} within ${windowMinutes} minutes or face -100 PTS.`,
      timestamp: Date.now(),
    };
    setNotifications((prev) => [notif, ...prev]);
  }, [team]);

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

  // ── Panel & AR Controls ─────────────────────────────────────────────
  const openAR = useCallback((target: HeistTarget) => setArTarget(target), []);
  const closeAR = useCallback(() => setArTarget(null), []);
  const openNotificationPanel = useCallback(() => setIsNotificationPanelOpen(true), []);
  const closeNotificationPanel = useCallback(() => setIsNotificationPanelOpen(false), []);

  return (
    <GameContext.Provider
      value={{
        team,
        player,
        signInWithGoogle,
        signInDev,
        login,
        logout,
        gameStartedAt,
        gameDurationMs,
        allTargets,
        leaderboard,
        securityScan,
        notifications,
        clues,
        activeClues,
        revealedHintIds,
        revealHint,
        collectionHistory,
        findNearbyTarget,
        collectTarget,
        completeSecurityScan,
        toggleSecurityScanDemo,
        triggerSecurityScanAlert,
        simulatedTargetId,
        setSimulatedTargetId,
        addNotification,
        dismissNotification,
        clearAllNotifications,
        isNotificationPanelOpen,
        openNotificationPanel,
        closeNotificationPanel,
        arOpen,
        arTarget,
        openAR,
        closeAR,
      }}
    >
      {children}
    </GameContext.Provider>
  );
}
