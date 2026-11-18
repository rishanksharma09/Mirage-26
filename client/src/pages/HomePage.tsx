import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Zap, Navigation, ShieldAlert, ShieldCheck, Bell, Flame, Camera } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { calculateDistanceMeters } from '../utils/useGeolocation';
import { RarityBadge, formatTime, PageTransition } from '../components/ui/shared';
import { Directives } from '../components/Directives';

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
    refreshNearby,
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
    totalTargets,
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

  // Distance from the player to the security checkpoint (real GPS)
  const scanDistance =
    securityScan.active && geo.latitude !== null && geo.longitude !== null
      ? Math.round(calculateDistanceMeters(geo.latitude, geo.longitude, securityScan.latitude, securityScan.longitude))
      : null;
  const formatDistance = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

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

  const scanPending = securityScan.active && !team.securityScanCleared;

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        {/* 1. Header */}
        <header className="flex items-end justify-between gap-3 pt-2 pb-3 border-b border-dashed border-mirage-border">
          <div className="min-w-0">
            <div className="font-display text-[30px] leading-none tracking-[0.08em]">MIRAGE</div>
            <div className="label mt-1 truncate">THE HEIST</div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!socketConnected && (
              <div className="flex items-center gap-1.5 text-[10px] tracking-[0.2em] text-mirage-textMuted">
                <span className="w-2 h-2 bg-mirage-accent animate-pulse" />
                LINE DOWN
              </div>
            )}
            {/* Notifications */}
            <button
              onClick={openNotificationPanel}
              aria-label="Notifications"
              className="relative w-11 h-11 flex items-center justify-center border border-mirage-border text-mirage-text hover:border-paper transition"
            >
              <Bell className="w-4 h-4" />
              {scanPending ? (
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-alarm-bright opacity-75" />
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-alarm" />
                </span>
              ) : notifications.length > 0 ? (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-alarm border-2 border-mirage-bg" />
              ) : null}
            </button>
          </div>
        </header>

        {/* 2. Game clock */}
        <section>
          <div className="flex items-center justify-between">
            <span className="label flex items-center gap-1.5">
              <span
                className={`w-2 h-2 ${
                  gameStatus === 'running'
                    ? (lastMinutes ? 'bg-alarm-bright' : 'bg-mirage-success') + ' animate-pulse'
                    : gameStatus === 'ended'
                    ? 'bg-alarm-bright'
                    : 'bg-hot animate-pulse'
                }`}
              />
              {gameStatus === 'running'
                ? lastMinutes
                  ? 'FINAL MINUTES'
                  : 'VAULT CLOSES IN'
                : gameStatus === 'ended'
                ? 'VAULT SEALED'
                : 'AWAITING GO SIGNAL'}
            </span>
            <span className="label">{Math.round(totalMs / 60_000)} MIN HEIST</span>
          </div>

          <div
            className={`font-display leading-[0.95] tracking-wide mt-1 ${gameStatus === 'running' ? 'text-[80px]' : 'text-[64px]'} ${
              gameStatus === 'ended' ? 'text-mirage-accent' : lastMinutes ? 'text-mirage-accent animate-pulse' : 'text-mirage-text'
            }`}
          >
            {gameStatus === 'running' ? formatTime(timeRemaining) : gameStatus === 'ended' ? 'GAME OVER' : '--:--:--'}
          </div>
          <div className="font-type text-[13px] text-mirage-textMuted mt-1">
            {gameStatus === 'running'
              ? lastMinutes
                ? 'Get out with what you have.'
                : 'Remaining operation time.'
              : gameStatus === 'ended'
              ? 'Final standings are on the Wanted board.'
              : 'The organisers will start the heist soon.'}
          </div>

          {/* Progress */}
          <div className="w-full h-1 bg-mirage-surfaceAlt mt-3">
            <div className="h-full bg-alarm transition-all duration-1000" style={{ width: `${percentTimeElapsed}%` }} />
          </div>

          {/* Stats strip */}
          <div className="grid grid-cols-4 border border-mirage-border mt-3">
            <div className="p-2 border-r border-mirage-border">
              <div className="label !tracking-[0.2em]">LOOT</div>
              <div className="font-display text-[24px] leading-tight text-mirage-text">{team.score}</div>
            </div>
            <div className="p-2 border-r border-mirage-border">
              <div className="label !tracking-[0.2em]">RANK</div>
              <div className="font-display text-[24px] leading-tight">{myRank ? `#${myRank}` : '—'}</div>
              <div className="text-[9px] text-mirage-textMuted">OF {totalTeams || '—'}</div>
            </div>
            <div className="p-2 border-r border-mirage-border">
              <div className="label !tracking-[0.2em]">SECURED</div>
              <div className="font-display text-[24px] leading-tight">
                {team.collectedTargetIds?.length || 0}
                <span className="text-[14px] text-mirage-textMuted">/{totalTargets || 49}</span>
              </div>
            </div>
            <div className="p-2">
              <div className="label !tracking-[0.2em] !text-loot">RARE</div>
              <div className="font-display text-[24px] leading-tight text-loot">{rareCount}</div>
            </div>
          </div>
        </section>

        {/* Briefing shown while waiting for the start signal */}
        {gameStatus === 'not_started' && (
          <Directives />
        )}

        {/* 3. Power-up, Hot Zone, security scan */}
        <div className="space-y-3">
          {team.activePowerUp && (
            <div className="bg-loot text-ink px-3 py-2.5 flex items-center justify-between gap-3 rotate-[0.8deg] -mx-1">
              <div className="flex items-center gap-2 min-w-0">
                <Zap className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <div className="font-display text-lg leading-tight uppercase tracking-wide">{team.activePowerUp.name}</div>
                  <div className="text-[10px] font-bold">{team.activePowerUp.description}</div>
                </div>
              </div>
              <span className="text-[10px] font-bold tracking-[0.15em] px-2 py-1 bg-ink text-loot shrink-0">2X ACTIVE</span>
            </div>
          )}

          {hotZone && hotZoneLeft > 0 && (
            <div className="bg-hot text-ink px-3 py-2.5 flex items-center justify-between gap-3 -rotate-[1.2deg] -mx-1">
              <div className="min-w-0">
                <div className="font-display text-lg leading-tight uppercase tracking-wide flex items-center gap-1.5">
                  <Flame className="w-4 h-4 shrink-0" />
                  <span className="truncate">HOT ZONE · {hotZone.name}</span>
                </div>
                <div className="text-[10px] font-bold">
                  ×{hotZone.multiplier} LOOT ·{' '}
                  {hotZoneDistance === null
                    ? 'WAITING FOR GPS'
                    : hotZoneDistance <= hotZone.radiusMeters
                    ? "YOU'RE INSIDE IT"
                    : `${hotZoneDistance >= 1000 ? (hotZoneDistance / 1000).toFixed(1) + ' KM' : hotZoneDistance + ' M'} AWAY`}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-display text-xl leading-none">{formatTime(hotZoneLeft)}</div>
                <div className="text-[9px] font-bold tracking-[0.15em]">LEFT</div>
              </div>
            </div>
          )}

          {scanPending && (
            <div className="bg-alarm text-[#FFF6EC] overflow-hidden">
              <div className="hazard h-2" aria-hidden="true" />
              <div className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-5 h-5 animate-pulse" />
                    <span className="font-display text-xl tracking-wide leading-none">SECURITY SWEEP</span>
                  </div>
                  <span className="text-[10px] font-bold tracking-[0.1em] px-1.5 py-0.5 border border-[#FFF6EC]">
                    -{securityScan.penaltyPoints} PTS
                  </span>
                </div>
                <p className="font-type text-[13px] leading-snug">
                  {securityNearby.scan ? (
                    <>You're at the checkpoint. Open the scanner and tap it to check in.</>
                  ) : (
                    <>
                      Guards are checking IDs. Go to <strong className="font-bold">{securityScan.designatedLocationName}</strong> and
                      scan the security scanner there before the deadline.
                    </>
                  )}
                </p>
                {/* Distance to the checkpoint (what decides whether the scanner can be opened) */}
                {!securityNearby.scan && (
                  <div className="flex items-center justify-between gap-2 text-[11px] bg-black/25 px-2.5 py-2">
                    <span>
                      {scanDistance === null ? (
                        'Waiting for GPS…'
                      ) : scanDistance <= securityScan.radiusMeters ? (
                        <>You look close enough ({formatDistance(scanDistance)}). Confirming…</>
                      ) : (
                        <>
                          <strong className="font-bold">{formatDistance(scanDistance)}</strong> from the checkpoint · get within{' '}
                          {securityScan.radiusMeters} m
                        </>
                      )}
                    </span>
                    <button
                      onClick={refreshNearby}
                      className="shrink-0 min-h-[32px] text-[10px] font-bold uppercase tracking-[0.1em] underline underline-offset-2"
                    >
                      Check again
                    </button>
                  </div>
                )}
                <button onClick={securityNearby.scan ? openSecurityScanner : openNotificationPanel} className="btn btn-ink w-full">
                  {securityNearby.scan ? 'OPEN SCANNER' : 'SECURITY DETAILS'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* SECURITY CHECKPOINT: inside the active scan's area and not yet cleared */}
        {scanPending && securityNearby.scan && (
          <div className="paper relative p-4 animate-fade-in border-t-[6px] border-alarm">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-alarm-bright opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-alarm" />
              </span>
              <span className="label !text-alarm !tracking-[0.2em] font-bold">CHECKPOINT DETECTED</span>
            </div>
            <div className="font-display text-2xl uppercase leading-tight">Scanner in range</div>
            <p className="font-type text-[13px] text-ink-muted mt-1 mb-3">
              The security scanner is here. Find it with your camera and tap it to check in.
            </p>
            <button onClick={openSecurityScanner} className="btn btn-alarm w-full">
              <ShieldCheck className="w-4 h-4" />
              <span>OPEN SCANNER</span>
            </button>
          </div>
        )}

        {/* 4. Nearby object */}
        <AnimatePresence>
          {nearbyTarget && gameStatus === 'running' && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.95 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className={`paper relative p-4 ${nearbyTarget.rarity === 'rare' ? 'border-t-[6px] border-loot' : ''}`}
            >
              <div className="flex items-start justify-between gap-2 mb-3">
                <span className="label !tracking-[0.2em] font-bold">{isBonusFind ? 'BONUS SIGNAL' : 'SIGNAL'}</span>
                <div className="flex items-center gap-1.5">
                  {nearbyInHotZone && hotZone && (
                    <span className="text-[9px] font-bold tracking-[0.15em] px-1.5 py-0.5 bg-hot text-ink flex items-center gap-0.5">
                      <Flame className="w-3 h-3" />×{hotZone.multiplier}
                    </span>
                  )}
                  <RarityBadge rarity={nearbyTarget.rarity} showPoints={nearbyTarget.points} />
                </div>
              </div>

              <div className="flex gap-4 items-center">
                <Radar />
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[26px] leading-none uppercase">Target in range</div>
                  <p className="font-type text-[13px] leading-snug text-ink-muted mt-1.5">
                    {isBonusFind
                      ? 'An object off your clue list is hiding here. Secure it to draw a new lead; your clues stay active.'
                      : 'You are close to a hidden collectible. Open the camera to reveal it.'}
                  </p>
                </div>
              </div>

              <button onClick={() => openAR(nearbyTarget)} className="btn btn-ink w-full mt-4">
                <Camera className="w-4 h-4" />
                <span>FIND IN AR</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Placeholder while no object is in range */}
        {!nearbyTarget && gameStatus === 'running' && (
          <div className="border border-dashed border-mirage-borderLight px-4 py-6 flex flex-col items-center text-center gap-2">
            <Navigation className="w-5 h-5 text-mirage-textMuted animate-pulse" />
            <div className="text-[10px] font-bold tracking-[0.2em] text-mirage-textMuted">NO SIGNAL YET</div>
            <p className="font-type text-[13px] leading-snug text-mirage-textMuted">
              When you get close to an object, it will show up here. Follow your clues to find one.
            </p>
          </div>
        )}

        {/* 5. GPS status & test-mode toggle */}
        <div className="pt-3 border-t border-dashed border-mirage-border flex items-center justify-between gap-2 text-[10px] text-mirage-textMuted">
          <div className="flex items-center gap-1.5">
            <Navigation className="w-3 h-3" />
            <span>{geo.error ? 'GPS OFFLINE' : geo.latitude ? `GPS ±${Math.round(geo.accuracy || 10)} M` : 'ACQUIRING GPS…'}</span>
            <span className={socketConnected ? 'text-mirage-success' : 'text-mirage-accent'}>· {socketConnected ? 'LIVE' : 'OFFLINE'}</span>
          </div>

          {testModeAvailable && (
            <button
              type="button"
              onClick={cycleSimulation}
              className={`px-2 py-1.5 text-[10px] font-bold border transition ${
                simulationMode !== 'off' ? 'bg-paper text-ink border-paper' : 'border-mirage-border text-mirage-textMuted hover:text-mirage-text'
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

/** Paper radar with a sweep and a blip: decoration for the "target in range" card. */
function Radar() {
  return (
    <svg aria-hidden="true" width="88" height="88" viewBox="0 0 92 92" className="shrink-0">
      <circle cx="46" cy="46" r="44" fill="none" stroke="#1B1A17" strokeWidth="1.5" />
      <circle cx="46" cy="46" r="30" fill="none" stroke="#1B1A17" strokeWidth="1" strokeDasharray="3 3" />
      <circle cx="46" cy="46" r="15" fill="none" stroke="#1B1A17" strokeWidth="1" strokeDasharray="3 3" />
      <line x1="2" y1="46" x2="90" y2="46" stroke="#1B1A17" strokeWidth="0.6" />
      <line x1="46" y1="2" x2="46" y2="90" stroke="#1B1A17" strokeWidth="0.6" />
      <g className="animate-spin" style={{ transformOrigin: '46px 46px', animationDuration: '3s' }}>
        <path d="M46 46 L46 2 A44 44 0 0 1 84 24 Z" fill="#B3261E" opacity="0.25" />
      </g>
      <circle cx="58" cy="34" r="5" fill="#B3261E" className="animate-pulse" />
    </svg>
  );
}
