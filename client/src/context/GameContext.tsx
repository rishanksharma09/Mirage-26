import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import {
  HeistTarget,
  Team,
  LeaderboardEntry,
  SecurityScanEvent,
  ActivePowerUp,
} from '@mirage/shared';
import {
  MOCK_TARGETS,
  MOCK_SECURITY_SCAN,
  getTargetById,
  getNextUncollectedTarget,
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

// ── Clue history item ────────────────────────────────────────────────
export interface ClueRecord {
  clueNumber: number;
  targetId: string;
  text: string;
  location: string;
  completed: boolean;
  points: number;
  modelName: string;
  rarity: 'common' | 'uncommon' | 'rare';
}

// ── Game Context type ────────────────────────────────────────────────
interface GameContextType {
  // Auth
  team: Team | null;
  login: (pin: string, customName?: string) => boolean;
  logout: () => void;

  // Game state
  gameStartedAt: number;
  gameDurationMs: number;
  currentTarget: HeistTarget | null;
  allTargets: HeistTarget[];
  leaderboard: LeaderboardEntry[];
  securityScan: SecurityScanEvent;
  notifications: GameNotification[];

  // Clue state
  currentClueNumber: number;
  hintRevealed: boolean;
  revealHint: () => void;
  clueHistory: ClueRecord[];

  // Collection
  collectionHistory: CollectionRecord[];
  collectCurrentTarget: (answer: string) => { success: boolean; message: string; points?: number };

  // Security scan
  completeSecurityScan: () => void;
  toggleSecurityScanDemo: () => void;
  triggerSecurityScanAlert: (locationName?: string, windowMinutes?: number) => void;

  // Geofence simulation
  simulateNearby: boolean;
  setSimulateNearby: (v: boolean) => void;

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
  openAR: () => void;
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
    const saved = localStorage.getItem('mirage_teams_v2');
    return saved ? JSON.parse(saved) : Object.values(MOCK_TEAMS);
  });

  // Active team
  const [team, setTeam] = useState<Team | null>(() => {
    const saved = localStorage.getItem('mirage_active_team_v2');
    return saved ? JSON.parse(saved) : null;
  });

  // Game timing: 150 minutes from "now" for demo
  const [gameStartedAt] = useState(() => Date.now() - 25 * 60 * 1000); // 25 min in
  const gameDurationMs = 150 * 60 * 1000;

  // Current target
  const [currentTarget, setCurrentTarget] = useState<HeistTarget | null>(() => {
    if (!team) return null;
    return (
      getTargetById(team.currentTargetId || '') ||
      getNextUncollectedTarget(team.collectedTargetIds || [])
    );
  });

  // Clue state
  const [hintRevealed, setHintRevealed] = useState(false);

  // Collection history
  const [collectionHistory, setCollectionHistory] = useState<CollectionRecord[]>(() => {
    const saved = localStorage.getItem('mirage_collections_v2');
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
  const [simulateNearby, setSimulateNearby] = useState(false);

  // AR & Panel states
  const [arOpen, setArOpen] = useState(false);
  const [isNotificationPanelOpen, setIsNotificationPanelOpen] = useState(false);

  // Derived
  const leaderboard = generateLeaderboard(allTeamsList);
  const allTargets = MOCK_TARGETS;

  // Current clue number
  const currentClueNumber = team ? (team.collectedTargetIds?.length || 0) + 1 : 1;

  // Clue history
  const clueHistory: ClueRecord[] = (team?.collectedTargetIds || []).map((id, idx) => {
    const t = getTargetById(id);
    return {
      clueNumber: idx + 1,
      targetId: id,
      text: t?.question || '',
      location: t?.location || '',
      completed: true,
      points: t?.points || 0,
      modelName: t?.model?.name || '',
      rarity: (t?.rarity || 'common') as 'common' | 'uncommon' | 'rare',
    };
  });

  // Persist
  useEffect(() => {
    localStorage.setItem('mirage_teams_v2', JSON.stringify(allTeamsList));
  }, [allTeamsList]);

  useEffect(() => {
    if (team) {
      localStorage.setItem('mirage_active_team_v2', JSON.stringify(team));
    } else {
      localStorage.removeItem('mirage_active_team_v2');
    }
  }, [team]);

  useEffect(() => {
    localStorage.setItem('mirage_collections_v2', JSON.stringify(collectionHistory));
  }, [collectionHistory]);

  // ── Login ──────────────────────────────────────────────────────────
  const login = useCallback((pin: string, customName?: string): boolean => {
    const norm = pin.trim().toUpperCase();
    if (!norm) return false;

    const existing = allTeamsList.find((t) => t.code.toUpperCase() === norm);
    let chosenTeam: Team;

    if (existing) {
      chosenTeam = { ...existing };
      if (customName?.trim()) chosenTeam.name = customName.trim();
    } else {
      const gen = getMockTeamByPin(norm);
      if (!gen) return false;
      chosenTeam = gen;
      if (customName?.trim()) chosenTeam.name = customName.trim();
      setAllTeamsList((prev) => [...prev, chosenTeam]);
    }

    const nextTgt =
      getTargetById(chosenTeam.currentTargetId || '') ||
      getNextUncollectedTarget(chosenTeam.collectedTargetIds || []);

    setTeam(chosenTeam);
    setCurrentTarget(nextTgt);
    setHintRevealed(false);

    // Rebuild collection history from existing collected IDs
    const existingCollections: CollectionRecord[] = (chosenTeam.collectedTargetIds || []).map((id) => {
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

    return true;
  }, [allTeamsList]);

  // ── Logout ─────────────────────────────────────────────────────────
  const logout = useCallback(() => {
    setTeam(null);
    setCurrentTarget(null);
    setHintRevealed(false);
    setSimulateNearby(false);
    setArOpen(false);
    setIsNotificationPanelOpen(false);
    setCollectionHistory([]);
  }, []);

  // ── Reveal hint ────────────────────────────────────────────────────
  const revealHint = useCallback(() => {
    setHintRevealed(true);
  }, []);

  // ── Collect ────────────────────────────────────────────────────────
  const collectCurrentTarget = useCallback((answer: string) => {
    if (!team || !currentTarget) {
      return { success: false, message: 'No active target.' };
    }

    const isCorrect = verifyAnswer(currentTarget, answer);
    if (!isCorrect) {
      return { success: false, message: 'Incorrect answer. Inspect the clue and try again.' };
    }

    const multiplier = team.activePowerUp?.type === 'DOUBLE_LOOT' ? 2 : 1;
    const pointsEarned = currentTarget.points * multiplier;
    const newScore = team.score + pointsEarned;
    const newCollected = [...(team.collectedTargetIds || []), currentTarget.id];
    const nextTgt = getNextUncollectedTarget(newCollected);

    const updatedTeam: Team = {
      ...team,
      score: newScore,
      collectedTargetIds: newCollected,
      currentTargetId: nextTgt?.id || null,
    };

    // Add to collection history
    setCollectionHistory((prev) => [
      ...prev,
      {
        targetId: currentTarget.id,
        targetName: currentTarget.location,
        modelName: currentTarget.model?.name || '',
        modelPath: currentTarget.model?.path || '',
        rarity: currentTarget.rarity,
        points: pointsEarned,
        collectedAt: Date.now(),
        clueText: currentTarget.question,
      },
    ]);

    setTeam(updatedTeam);
    setAllTeamsList((prev) => prev.map((t) => (t.id === updatedTeam.id ? updatedTeam : t)));
    setCurrentTarget(nextTgt);
    setHintRevealed(false);
    setSimulateNearby(false);

    const notif: GameNotification = {
      id: `notif_${Date.now()}`,
      type: 'success',
      title: 'Object Secured!',
      message: `${currentTarget.model?.name} collected. +${pointsEarned} points!`,
      timestamp: Date.now(),
      duration: 5000,
    };
    setNotifications((prev) => [notif, ...prev]);

    return {
      success: true,
      message: `Correct! ${currentTarget.model?.name} secured.`,
      points: pointsEarned,
    };
  }, [team, currentTarget]);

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
  const openAR = useCallback(() => setArOpen(true), []);
  const closeAR = useCallback(() => setArOpen(false), []);
  const openNotificationPanel = useCallback(() => setIsNotificationPanelOpen(true), []);
  const closeNotificationPanel = useCallback(() => setIsNotificationPanelOpen(false), []);

  return (
    <GameContext.Provider
      value={{
        team,
        login,
        logout,
        gameStartedAt,
        gameDurationMs,
        currentTarget,
        allTargets,
        leaderboard,
        securityScan,
        notifications,
        currentClueNumber,
        hintRevealed,
        revealHint,
        clueHistory,
        collectionHistory,
        collectCurrentTarget,
        completeSecurityScan,
        toggleSecurityScanDemo,
        triggerSecurityScanAlert,
        simulateNearby,
        setSimulateNearby,
        addNotification,
        dismissNotification,
        clearAllNotifications,
        isNotificationPanelOpen,
        openNotificationPanel,
        closeNotificationPanel,
        arOpen,
        openAR,
        closeAR,
      }}
    >
      {children}
    </GameContext.Provider>
  );
}
