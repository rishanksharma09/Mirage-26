import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Zap,
  Navigation,
  ShieldAlert,
  ShieldCheck,
  Bell,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { calculateDistanceMeters } from '../utils/useGeolocation';
import { RarityBadge, StatCard, formatTime, PageTransition } from '../components/ui/shared';

export function HomePage() {
  const {
    team,
    activeClues,
    geo,
    nearbyTarget,
    devTargets,
    simulatedTarget,
    setSimulatedTarget,
    simulateAtSecurityScan,
    setSimulateAtSecurityScan,
    socketConnected,
    gameStatus,
    gameStartedAt,
    gameEndsAt,
    gameDurationMs,
    serverOffsetMs,
    hotZone,
    myRank,
    totalTeams,
    securityScan,
    securityNearby,
    openSecurityScanner,
    openAR,
    collectionHistory,
    notifications,
    openNotificationPanel,
  } = useGame();

  // Countdown from the official clock, using server time (corrects a phone clock that is off)
  const [now, setNow] = useState(() => Date.now() + serverOffsetMs);
  useEffect(() => {
    const tick = () => setNow(Date.now() + serverOffsetMs);
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [serverOffsetMs]);
  const timeRemaining = gameStatus === 'running' && gameEndsAt ? Math.max(0, gameEndsAt - now) : 0;
  const lastMinutes = gameStatus === 'running' && timeRemaining <= 5 * 60_000;

  // Hot Zone: time left, how far the player is, and whether the nearby object is inside it
  const hotZoneLeft = hotZone ? Math.max(0, hotZone.endsAt - now) : 0;
  const hotZoneDistance =
    hotZone && geo.latitude !== null && geo.longitude !== null
      ? Math.round(calculateDistanceMeters(geo.latitude, geo.longitude, hotZone.latitude, hotZone.longitude))
      : null;
  const nearbyInHotZone =
    !!hotZone &&
    !!nearbyTarget &&
    calculateDistanceMeters(hotZone.latitude, hotZone.longitude, nearbyTarget.latitude, nearbyTarget.longitude) <= hotZone.radiusMeters;

  if (!team) return null;

  // Leaderboard rank

  // Rare objects count
  const rareCount = collectionHistory.filter((c) => c.rarity === 'rare').length;

  // nearbyTarget: any uncollected object whose geofence the team is inside (server-checked), clued or not
  const isBonusFind = !!nearbyTarget && !activeClues.some((c) => c.clue.targetId === nearbyTarget.id);

  // Test mode (server ALLOW_DEV_LOGIN=true only) cycles:
  // off -> at a clued object -> at a bonus (unclued) object -> at the security checkpoint (if a scan runs) -> off
  const testModeAvailable = devTargets.length > 0;
  const simulationMode: 'off' | 'clue' | 'bonus' | 'security' = simulateAtSecurityScan
    ? 'security'
    : !simulatedTarget
    ? 'off'
    : activeClues.some((c) => c.clue.targetId === simulatedTarget.id)
    ? 'clue'
    : 'bonus';
  const cycleSimulation = () => {
    if (simulationMode === 'security') {
      setSimulateAtSecurityScan(false);
      return;
    }
    // After the object modes, offer the security checkpoint while a scan is running
    const offerSecurity = securityScan.active && !team.securityScanCleared;
    if (simulationMode === 'bonus' && offerSecurity) {
      setSimulatedTarget(null);
      setSimulateAtSecurityScan(true);
      return;
    }
    // Test mode only: the full object (with coordinates) comes from the dev-only object list
    const cluedTarget = activeClues.length
      ? devTargets.find((t) => t.id === activeClues[activeClues.length - 1].clue.targetId)
      : undefined;
    if (simulationMode === 'off' && cluedTarget) {
      setSimulatedTarget(cluedTarget);
      return;
    }
    if (simulationMode !== 'bonus') {
      const cluedIds = new Set(activeClues.map((c) => c.clue.targetId));
      const pool = devTargets.filter((t) => !team.collectedTargetIds.includes(t.id) && !cluedIds.has(t.id));
      if (pool.length > 0) {
        setSimulatedTarget(pool[Math.floor(Math.random() * pool.length)]);
        return;
      }
    }
    setSimulatedTarget(null);
    if (offerSecurity) setSimulateAtSecurityScan(true);
  };

  const totalMs = gameStartedAt && gameEndsAt ? gameEndsAt - gameStartedAt : gameDurationMs;
  const percentTimeElapsed =
    gameStatus === 'ended' ? 100 : gameStatus === 'running' ? Math.min(100, Math.max(0, ((totalMs - timeRemaining) / totalMs) * 100)) : 0;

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
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  gameStatus === 'running' ? (lastMinutes ? 'bg-red-400' : 'bg-emerald-400') + ' animate-pulse' : gameStatus === 'ended' ? 'bg-red-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {gameStatus === 'running' ? 'GAME ACTIVE' : gameStatus === 'ended' ? 'GAME OVER' : 'WAITING FOR START'}
            </span>
            <span className="text-[10px] text-mirage-textMuted">{Math.round(totalMs / 60_000)} MIN HEIST</span>
          </div>

          <div className="text-center py-2">
            <div
              className={`text-4xl font-black font-display tracking-wider ${
                gameStatus === 'ended' ? 'text-red-400' : lastMinutes ? 'text-red-400 animate-pulse' : 'text-mirage-text'
              }`}
            >
              {gameStatus === 'running' ? formatTime(timeRemaining) : gameStatus === 'ended' ? 'GAME OVER' : '--:--'}
            </div>
            <div className="text-[10px] text-mirage-textMuted uppercase tracking-wider mt-0.5">
              {gameStatus === 'running'
                ? lastMinutes
                  ? 'FINAL MINUTES'
                  : 'REMAINING OPERATION TIME'
                : gameStatus === 'ended'
                ? 'Final standings are on the leaderboard'
                : 'The organisers will start the heist soon'}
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
            value={myRank ? `#${myRank}` : '—'}
            sublabel={`OF ${totalTeams || '—'} TEAMS`}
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

          {hotZone && hotZoneLeft > 0 && (
            <div className="bg-orange-500/10 border border-orange-500/40 rounded-xl p-3 text-xs text-orange-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-bold text-orange-300">
                  {'\u{1F525}'} HOT ZONE: {hotZone.name}
                </div>
                <div className="text-[10px] text-orange-200/80">
                  Objects here score {'\u00d7'}{hotZone.multiplier} {'\u00b7'}{' '}
                  {hotZoneDistance === null
                    ? 'waiting for GPS'
                    : hotZoneDistance <= hotZone.radiusMeters
                    ? "you're inside it!"
                    : `${hotZoneDistance >= 1000 ? (hotZoneDistance / 1000).toFixed(1) + ' km' : hotZoneDistance + ' m'} away`}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-black font-display text-orange-300">{formatTime(hotZoneLeft)}</div>
                <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-orange-400/20 border border-orange-400/30">
                  {'\u00d7'}{hotZone.multiplier} ACTIVE
                </span>
              </div>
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
                  -{securityScan.penaltyPoints} PTS PENALTY
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {securityNearby.scan ? (
                  <>You're at the checkpoint. Open the scanner and tap it to check in.</>
                ) : (
                  <>
                    Emergency check-in active. Go to <strong>{securityScan.designatedLocationName}</strong> and scan the security
                    scanner there before the deadline.
                  </>
                )}
              </p>
              <button
                onClick={securityNearby.scan ? openSecurityScanner : openNotificationPanel}
                className="w-full py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white font-bold text-xs uppercase tracking-wider transition"
              >
                {securityNearby.scan ? 'OPEN SCANNER' : 'SECURITY DETAILS'}
              </button>
            </div>
          )}
        </div>

        {/* SECURITY CHECKPOINT: inside the active scan's area and not yet cleared */}
        {securityScan.active && securityNearby.scan && !team.securityScanCleared && (
          <div className="relative p-5 rounded-2xl glass-strong border border-red-500/50 overflow-hidden animate-fade-in">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-red-500 via-amber-400 to-red-500" />
            <div className="flex items-center space-x-2 mb-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500" />
              </span>
              <span className="text-xs font-black uppercase tracking-wider text-red-400">SECURITY CHECKPOINT DETECTED</span>
            </div>
            <p className="text-xs text-mirage-textSecondary mb-4">
              The security scanner is here. Find it with your camera and tap it to check in.
            </p>
            <button
              onClick={openSecurityScanner}
              className="w-full py-3.5 px-4 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-red-500 hover:bg-red-600 text-white flex items-center justify-center space-x-2 transition active:scale-[0.98]"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>OPEN SCANNER</span>
            </button>
          </div>
        )}

        {/* 5. NEARBY OBJECT DETECTION (Prominent Animated Card) */}
        <AnimatePresence>
          {nearbyTarget && gameStatus === 'running' && (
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
                <div className="flex items-center gap-1.5">
                  {nearbyInHotZone && hotZone && (
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-500/40 text-orange-300">
                      {'\u{1F525}'} {'\u00d7'}{hotZone.multiplier}
                    </span>
                  )}
                  <RarityBadge rarity={nearbyTarget.rarity} showPoints={nearbyTarget.points} />
                </div>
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
            <span className={socketConnected ? 'text-emerald-400' : 'text-red-400'}>
              · {socketConnected ? 'Live' : 'Offline'}
            </span>
          </div>

          {testModeAvailable && (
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
              : simulationMode === 'security'
              ? 'Simulated: At Security Checkpoint'
              : 'Test Mode: Nearby Geofence'}
          </button>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
