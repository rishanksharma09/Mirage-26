import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShieldAlert, ShieldCheck, Zap, CheckCircle2, AlertTriangle, Radio, Trash2 } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { formatTime } from './ui/shared';
import { ScanProgress, getScanProgress } from './ScanProgress';

export function NotificationPanel() {
  const {
    isNotificationPanelOpen,
    closeNotificationPanel,
    notifications,
    dismissNotification,
    clearAllNotifications,
    securityScan,
    openCamera,
    team,
    player,
  } = useGame();

  // Security scan countdown
  const [scanTimeLeft, setScanTimeLeft] = useState<number>(0);

  useEffect(() => {
    if (!securityScan.active) return;

    const updateTimer = () => {
      const remaining = Math.max(0, securityScan.deadline - Date.now());
      setScanTimeLeft(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [securityScan.active, securityScan.deadline]);

  if (!isNotificationPanelOpen) return null;

  const isScanCleared = team?.securityScanCleared || false;
  const scanProgress = getScanProgress(team, player?.email);

  const iconMap = {
    security: <ShieldAlert className="w-4 h-4 text-mirage-accent" />,
    powerup: <Zap className="w-4 h-4 text-loot" />,
    success: <CheckCircle2 className="w-4 h-4 text-mirage-success" />,
    warning: <AlertTriangle className="w-4 h-4 text-hot" />,
    info: <Radio className="w-4 h-4 text-mirage-textSecondary" />,
  };
  const edgeMap = {
    security: 'border-l-alarm-bright',
    powerup: 'border-l-loot',
    success: 'border-l-mirage-success',
    warning: 'border-l-hot',
    info: 'border-l-mirage-borderLight',
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex justify-end bg-black/80 animate-fade-in select-none">
        <motion.div
          role="dialog"
          aria-label="Notifications"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 25, stiffness: 220 }}
          className="relative w-full max-w-sm h-full bg-mirage-bg border-l border-mirage-border flex flex-col justify-between overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 pt-5 pb-3 border-b border-dashed border-mirage-border flex items-end justify-between">
            <div>
              <div className="label">INTERCEPTED TRANSMISSIONS</div>
              <h2 className="font-display text-[30px] leading-tight tracking-wide">THE WIRE</h2>
              <div className="label">{notifications.length} MESSAGES</div>
            </div>
            <button
              onClick={closeNotificationPanel}
              aria-label="Close"
              className="w-11 h-11 flex items-center justify-center border border-mirage-border text-mirage-text hover:border-paper transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* 1. Security scan (high priority) */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="label flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-mirage-accent" />
                  SECURITY SWEEP
                </span>
                {securityScan.active && (
                  <span className="text-[9px] px-1.5 py-0.5 bg-alarm text-[#FFF6EC] font-bold tracking-[0.15em] animate-pulse">ACTIVE</span>
                )}
              </div>

              {securityScan.active ? (
                <div className={`overflow-hidden ${isScanCleared ? 'paper' : 'bg-alarm text-[#FFF6EC]'}`}>
                  {!isScanCleared && <div className="hazard h-2" aria-hidden="true" />}
                  <div className="p-4 space-y-3 relative">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className={`text-[10px] font-bold tracking-[0.2em] block ${isScanCleared ? 'text-ink-muted' : ''}`}>
                          CHECKPOINT
                        </span>
                        <h3 className="font-display text-2xl leading-tight uppercase">{securityScan.designatedLocationName}</h3>
                      </div>

                      {isScanCleared ? (
                        <span className="stamp !rotate-[-8deg] text-[#2F7A45] text-xl shrink-0">CLEARED</span>
                      ) : (
                        <div className="text-right shrink-0 border-2 border-[#FFF6EC] px-2 py-1 -rotate-3">
                          <div className="text-[9px] font-bold tracking-[0.2em]">TIME LEFT</div>
                          <div className="font-display text-2xl leading-none">{formatTime(scanTimeLeft)}</div>
                        </div>
                      )}
                    </div>

                    <p className={`font-type text-[13px] leading-snug ${isScanCleared ? 'text-ink-muted' : ''}`}>
                      {scanProgress.required} of your crew must each go to {securityScan.designatedLocationName}, open the camera
                      there and tap the security scanner to get scanned.
                    </p>

                    <ScanProgress
                      scanned={scanProgress.scanned}
                      required={scanProgress.required}
                      meScanned={scanProgress.meScanned}
                      tone={isScanCleared ? 'paper' : 'alarm'}
                    />

                    {!isScanCleared && !scanProgress.meScanned && (
                      <button onClick={openCamera} className="btn btn-ink w-full">
                        <ShieldCheck className="w-4 h-4" />
                        OPEN CAMERA
                      </button>
                    )}

                    <div
                      className={`flex items-center justify-between text-[10px] pt-2 border-t border-dashed ${
                        isScanCleared ? 'border-paper-line text-ink-muted' : 'border-[#FFF6EC]/50'
                      }`}
                    >
                      <span>
                        Penalty: <strong>-{securityScan.penaltyPoints} PTS</strong>
                      </span>
                      <span>
                        Status: <strong>{isScanCleared ? 'CLEARED' : 'PENDING'}</strong>
                      </span>
                    </div>

                    {isScanCleared ? (
                      <div className="text-[11px] font-bold text-[#2F7A45] flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        CHECK-IN VERIFIED · PENALTY AVOIDED
                      </div>
                    ) : (
                      <div className="text-[11px]">The scanner only appears in your camera inside the checkpoint area.</div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="border border-dashed border-mirage-borderLight p-4 text-center space-y-1">
                  <div className="text-xs text-mirage-textSecondary">No security sweep right now.</div>
                  <p className="font-type text-[12px] text-mirage-textMuted">
                    The organisers can call a surprise sweep at any point during the heist.
                  </p>
                </div>
              )}
            </section>

            {/* 2. Message log */}
            <section className="space-y-2">
              <div className="flex items-center justify-between border-b border-mirage-border pb-2">
                <span className="label !text-mirage-text">LOG</span>
                {notifications.length > 0 && (
                  <button
                    onClick={clearAllNotifications}
                    className="min-h-[32px] text-[10px] tracking-[0.15em] text-mirage-textMuted hover:text-mirage-accent flex items-center gap-1 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>CLEAR</span>
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <div className="py-8 text-center font-type text-[13px] text-mirage-textMuted">Line is quiet. Standing by.</div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => (
                    <div key={n.id} className={`relative bg-mirage-surface border-l-4 ${edgeMap[n.type]} p-3 pr-10 space-y-1`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {iconMap[n.type]}
                          <span className="text-xs font-bold uppercase truncate">{n.title}</span>
                        </div>
                        <span className="text-[9px] text-mirage-textMuted shrink-0">
                          {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-[11px] text-mirage-textSecondary leading-relaxed">{n.message}</p>

                      <button
                        onClick={() => dismissNotification(n.id)}
                        className="absolute top-1.5 right-1.5 w-8 h-8 flex items-center justify-center text-mirage-textMuted hover:text-mirage-text"
                        aria-label="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="p-3 border-t border-mirage-border text-center label">MIRAGE · SECURE LINE</div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
