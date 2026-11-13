import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Zap,
  AlertTriangle,
  Radio,
  CheckCircle2,
  Navigation,
  Crosshair,
  ShieldAlert,
  Bell,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { useGeolocation } from '../utils/useGeolocation';
import { RarityBadge, StatCard, formatTime, PageTransition } from '../components/ui/shared';

export function HomePage() {
  const {
    team,
    allTargets,
    activeClues,
    findNearbyTarget,
    gameStartedAt,
    gameDurationMs,
    leaderboard,
    securityScan,
    simulatedTargetId,
    setSimulatedTargetId,
    openAR,
    completeSecurityScan,
    collectionHistory,
    notifications,
    openNotificationPanel,
  } = useGame();

  const geo = useGeolocation(true);

  // Countdown timer calculation
  const [timeRemaining, setTimeRemaining] = useState<number>(() => {
    const elapsed = Date.now() - gameStartedAt;
    return Math.max(0, gameDurationMs - elapsed);
  });

  useEffect(() => {
    const interval = setInterval(() => {
      const elapsed = Date.now() - gameStartedAt;
      setTimeRemaining(Math.max(0, gameDurationMs - elapsed));
    }, 1000);
    return () => clearInterval(interval);
  }, [gameStartedAt, gameDurationMs]);

  if (!team) return null;

  // Leaderboard rank
  const myRank = leaderboard.findIndex((t) => t.teamId === team.id) + 1 || 1;

  // Rare objects count
  const rareCount = collectionHistory.filter((c) => c.rarity === 'rare').length;

  // Any uncollected object whose geofence the team is inside, clued or not
  const nearbyTarget = simulatedTargetId
    ? allTargets.find((t) => t.id === simulatedTargetId) || null
    : geo.latitude !== null && geo.longitude !== null
    ? findNearbyTarget(geo.latitude, geo.longitude)
    : null;
  const isBonusFind = !!nearbyTarget && !activeClues.some((c) => c.target.id === nearbyTarget.id);

  // Test mode cycles: off -> at a clued object -> at a bonus (unclued) object -> off
  const simulationMode: 'off' | 'clue' | 'bonus' = !simulatedTargetId
    ? 'off'
    : activeClues.some((c) => c.target.id === simulatedTargetId)
    ? 'clue'
    : 'bonus';
  const cycleSimulation = () => {
    if (simulationMode === 'off' && activeClues.length > 0) {
      setSimulatedTargetId(activeClues[activeClues.length - 1].target.id);
      return;
    }
    if (simulationMode !== 'bonus') {
      const cluedIds = new Set(activeClues.map((c) => c.target.id));
      const pool = allTargets.filter((t) => !team.collectedTargetIds.includes(t.id) && !cluedIds.has(t.id));
      if (pool.length > 0) {
        setSimulatedTargetId(pool[Math.floor(Math.random() * pool.length)].id);
        return;
      }
    }
    setSimulatedTargetId(null);
  };

  const percentTimeElapsed = Math.min(
    100,
    Math.max(0, ((gameDurationMs - timeRemaining) / gameDurationMs) * 100)
  );

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        {/* 1. Header Bar */}
        <header className="flex items-center justify-between pt-1 pb-2">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-mirage-accent/15 border border-mirage-accent/40 flex items-center justify-center font-display font-black text-xs text-mirage-accent">
              M
            </div>
            <div>
              <div className="text-base font-display font-bold tracking-wider text-gradient">
                MIRAGE
              </div>
              <div className="text-[10px] text-mirage-textMuted tracking-widest uppercase">
                THE HEIST
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2.5">
            {/* Notification Bell with indicator */}
            <button
              onClick={openNotificationPanel}
              className="relative p-2 rounded-xl bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white hover:border-mirage-accent/40 transition active:scale-95"
              title="Tactical Notifications"
            >
              <Bell className="w-4 h-4 text-mirage-text" />
              {securityScan.active && !team.securityScanCleared ? (
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500" />
                </span>
              ) : notifications.length > 0 ? (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-mirage-accent border-2 border-mirage-bg" />
              ) : null}
            </button>

            <div className="text-right">
              <div className="text-xs font-semibold text-mirage-text truncate max-w-[120px]">
                {team.name}
              </div>
              <div className="text-[10px] text-mirage-textMuted font-mono">
                PIN: {team.code}
              </div>
            </div>
            <div className="relative">
              <div className="w-9 h-9 rounded-xl bg-mirage-surfaceAlt border border-mirage-border flex items-center justify-center font-display font-bold text-sm text-mirage-accent">
                {team.name.charAt(0)}
              </div>
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-mirage-bg" />
            </div>
          </div>
        </header>

        {/* 2. Game Countdown Timer */}
        <div className="bg-mirage-surface rounded-2xl p-4 border border-mirage-border shadow-card relative overflow-hidden">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-semibold tracking-widest uppercase text-mirage-textMuted flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              GAME ACTIVE
            </span>
            <span className="text-[10px] text-mirage-textMuted">
              150 MIN HEIST
            </span>
          </div>

          <div className="text-center py-2">
            <div className="text-4xl font-black font-display tracking-wider text-mirage-text">
              {formatTime(timeRemaining)}
            </div>
            <div className="text-[10px] text-mirage-textMuted uppercase tracking-wider mt-0.5">
              REMAINING OPERATION TIME
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full h-1 bg-mirage-bgAlt rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-gradient-to-r from-mirage-accent to-cyan-400 transition-all duration-1000"
              style={{ width: `${percentTimeElapsed}%` }}
            />
          </div>
        </div>

        {/* 3. Team Statistics Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          <StatCard
            label="Total Points"
            value={team.score}
            sublabel="POINTS EARNED"
            accent
          />
          <StatCard
            label="Objects Found"
            value={team.collectedTargetIds?.length || 0}
            sublabel="49 TOTAL OBJECTS"
          />
          <StatCard
            label="Rare Collectibles"
            value={rareCount}
            sublabel="GOLD & PURPLE"
          />
          <StatCard
            label="Current Rank"
            value={`#${myRank}`}
            sublabel={`OF ${leaderboard.length} TEAMS`}
          />
        </div>

        {/* 4. Current Game Status (Power-Up & Security Scan) */}
        <div className="space-y-2.5">
          {team.activePowerUp && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-center justify-between text-xs text-amber-300">
              <div className="flex items-center space-x-2">
                <Zap className="w-4 h-4 text-amber-400 animate-bounce" />
                <div>
                  <div className="font-bold">{team.activePowerUp.name}</div>
                  <div className="text-[10px] text-amber-400/80">
                    {team.activePowerUp.description}
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/30">
                2X ACTIVE
              </span>
            </div>
          )}

          {securityScan.active && !team.securityScanCleared && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3.5 space-y-2 text-xs text-red-300">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <ShieldAlert className="w-4 h-4 text-red-400 animate-pulse" />
                  <span className="font-bold uppercase tracking-wider text-red-400">
                    SECURITY SCAN REQUIRED
                  </span>
                </div>
                <span className="text-[10px] text-red-400 font-bold px-1.5 py-0.5 rounded bg-red-500/20">
                  -100 PTS PENALTY
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Emergency check-in active. Report to <strong>{securityScan.designatedLocationName}</strong> immediately before the reporting window expires.
              </p>
              <button
                onClick={completeSecurityScan}
                className="w-full py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white font-bold text-xs uppercase tracking-wider transition"
              >
                CONFIRM SECURITY CHECK-IN
              </button>
            </div>
          )}
        </div>

        {/* 5. NEARBY OBJECT DETECTION (Prominent Animated Card) */}
        <AnimatePresence>
          {nearbyTarget && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.95 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="relative p-5 rounded-2xl glass-strong border border-mirage-accent/40 shadow-glowAccent overflow-hidden"
            >
              {/* Animated top shimmer border */}
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-mirage-accent via-cyan-400 to-purple-500 animate-shimmer" />

              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center space-x-2">
                  <span className="relative flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-cyan-500" />
                  </span>
                  <span className="text-xs font-black uppercase tracking-wider text-cyan-400">
                    {isBonusFind ? 'BONUS OBJECT DETECTED' : 'OBJECT DETECTED NEARBY'}
                  </span>
                </div>
                <RarityBadge rarity={nearbyTarget.rarity} showPoints={nearbyTarget.points} />
              </div>

              <div className="space-y-1 mb-4">
                <div className="text-sm font-bold text-mirage-text">
                  {isBonusFind
                    ? 'An object off your clue list is hiding here.'
                    : 'You are close to a hidden collectible.'}
                </div>
                <p className="text-xs text-mirage-textSecondary">
                  {isBonusFind
                    ? 'Answer its question in AR to secure it and earn a new clue. Your current clues stay active.'
                    : 'Spatial signature locked in this sector. Deploy AR optical scanner to reveal the artifact.'}
                </p>
              </div>

              <button
                onClick={() => openAR(nearbyTarget)}
                className="w-full py-3.5 px-4 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-mirage-accent hover:bg-blue-600 text-white flex items-center justify-center space-x-2 shadow-glow transition active:scale-[0.98]"
              >
                <Sparkles className="w-4 h-4 fill-white" />
                <span>FIND IN AR</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 6. GPS Status & Discreet Indoor Simulation Toggle */}
        <div className="pt-2 border-t border-mirage-border/60 flex items-center justify-between text-[10px] text-mirage-textMuted px-1">
          <div className="flex items-center space-x-1.5">
            <Navigation className="w-3 h-3 text-mirage-accent" />
            <span>
              {geo.error
                ? 'GPS Offline'
                : geo.latitude
                ? `GPS Active (±${Math.round(geo.accuracy || 10)}m)`
                : 'Acquiring GPS...'}
            </span>
          </div>

          <button
            type="button"
            onClick={cycleSimulation}
            className={`px-2 py-1 rounded text-[10px] font-semibold border transition ${
              simulationMode !== 'off'
                ? 'bg-mirage-accent/15 border-mirage-accent text-mirage-accent'
                : 'bg-mirage-surface border-mirage-border text-mirage-textMuted hover:text-mirage-text'
            }`}
          >
            {simulationMode === 'clue'
              ? 'Simulated: At Clue Object'
              : simulationMode === 'bonus'
              ? 'Simulated: At Bonus Object'
              : 'Test Mode: Nearby Geofence'}
          </button>
        </div>
      </div>
    </PageTransition>
  );
}
