import { useState, useEffect, FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  X,
  ShieldAlert,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Radio,
  Trash2,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { formatTime } from './ui/shared';

export function NotificationPanel() {
  const {
    isNotificationPanelOpen,
    closeNotificationPanel,
    notifications,
    dismissNotification,
    clearAllNotifications,
    securityScan,
    securityNearby,
    submitSecurityAnswer,
    team,
  } = useGame();

  // Security scan countdown
  const [scanTimeLeft, setScanTimeLeft] = useState<number>(0);
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [securitySubmitting, setSecuritySubmitting] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);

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
  const isAtSecurityLocation = !!securityNearby.scan;

  const handleSecurityAnswer = async (event: FormEvent) => {
    event.preventDefault();
    if (!securityAnswer.trim() || securitySubmitting) return;
    setSecuritySubmitting(true);
    setSecurityError(null);
    const result = await submitSecurityAnswer(securityAnswer.trim());
    setSecuritySubmitting(false);
    if (result.success) setSecurityAnswer('');
    else setSecurityError(result.message);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex justify-end bg-black/80 backdrop-blur-sm animate-fade-in font-mono select-none">
        <motion.div
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 25, stiffness: 220 }}
          className="relative w-full max-w-sm h-full bg-mirage-surface border-l border-mirage-border shadow-2xl flex flex-col justify-between overflow-hidden"
        >
          {/* Top Header */}
          <div className="p-4 border-b border-mirage-border flex items-center justify-between glass-strong">
            <div className="flex items-center space-x-2">
              <div className="p-2 rounded-xl bg-mirage-accent/15 border border-mirage-accent/30 text-mirage-accent">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-display font-black text-slate-100">
                  Tactical Wire
                </h2>
                <div className="text-[10px] text-mirage-textMuted uppercase tracking-wider">
                  {notifications.length} TRANSMISSIONS
                </div>
              </div>
            </div>

            <button
              onClick={closeNotificationPanel}
              className="p-1.5 rounded-xl bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* 1. MID-GAME SECURITY SCAN CARD (HIGH PRIORITY) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold text-mirage-textMuted uppercase tracking-wider flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                  MUSTER PROTOCOL (MID-GAME SCAN)
                </span>
                {securityScan.active && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 font-bold animate-pulse">
                    ACTIVE
                  </span>
                )}
              </div>

              {securityScan.active ? (
                <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/40 shadow-alert space-y-3 relative overflow-hidden">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-red-400 block">
                        SURPRISE SECURITY SCAN
                      </span>
                      <h3 className="text-base font-black font-display text-white mt-0.5">
                        {securityScan.designatedLocationName}
                      </h3>
                    </div>

                    <div className="text-right">
                      <div className="text-lg font-black font-display text-red-400">
                        {formatTime(scanTimeLeft)}
                      </div>
                      <span className="text-[9px] text-red-300 uppercase">DEADLINE</span>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-200 leading-relaxed font-medium bg-mirage-bg/80 p-2.5 rounded-xl border border-red-500/30">
                    📍 <strong>Directions:</strong> Proceed to the ground floor atrium at the Center of Science. Locate the security marshal checkpoint to register your presence.
                  </p>

                  {isAtSecurityLocation && !isScanCleared && (
                    <form onSubmit={handleSecurityAnswer} className="space-y-2 border-t border-red-500/30 pt-3">
                      <p className="text-xs font-bold text-white">{securityNearby.scan?.question}</p>
                      <input
                        value={securityAnswer}
                        onChange={(event) => setSecurityAnswer(event.target.value)}
                        placeholder="Enter security answer"
                        className="w-full rounded-xl bg-mirage-bg border border-red-500/30 px-3 py-2 text-xs text-white outline-none focus:border-red-400"
                        autoComplete="off"
                      />
                      <button
                        type="submit"
                        disabled={securitySubmitting}
                        className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white transition"
                      >
                        {securitySubmitting ? 'VERIFYING…' : 'SUBMIT SECURITY ANSWER'}
                      </button>
                      {securityError && <p className="text-[10px] text-red-300">{securityError}</p>}
                    </form>
                  )}

                  <div className="flex items-center justify-between text-[10px] pt-1 border-t border-red-500/30 text-red-300">
                    <span>Failure Penalty: <strong>-{securityScan.penaltyPoints} PTS</strong></span>
                    <span>Status: <strong>{isScanCleared ? 'CLEARED' : 'PENDING'}</strong></span>
                  </div>

                  {isScanCleared ? (
                    <div className="w-full py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-xs font-bold text-center flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      CHECK-IN VERIFIED • PENALTY AVERTED
                    </div>
                  ) : !isAtSecurityLocation ? (
                    <div className="text-[10px] text-red-200">Move into the security geofence to receive the question.</div>
                  ) : null}
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-mirage-surfaceAlt/60 border border-mirage-border text-center space-y-2">
                  <div className="text-xs text-mirage-textSecondary">
                    No active emergency scan currently assigned.
                  </div>
                  <p className="text-[10px] text-mirage-textMuted">
                    Game officials can initiate a surprise security scan midway through the 150-minute operation.
                  </p>
                </div>
              )}

            </div>

            {/* 2. BROADCAST LOG */}
            <div className="space-y-2 pt-2 border-t border-mirage-border/60">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold text-mirage-textMuted uppercase tracking-wider">
                  Transmission History
                </span>
                {notifications.length > 0 && (
                  <button
                    onClick={clearAllNotifications}
                    className="text-[10px] text-mirage-textMuted hover:text-red-400 flex items-center gap-1 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-mirage-textMuted">
                  Standing by for tactical campus communications.
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => {
                    const iconMap = {
                      security: <ShieldAlert className="w-4 h-4 text-red-400" />,
                      powerup: <Zap className="w-4 h-4 text-amber-400" />,
                      success: <CheckCircle2 className="w-4 h-4 text-emerald-400" />,
                      warning: <AlertTriangle className="w-4 h-4 text-amber-400" />,
                      info: <Radio className="w-4 h-4 text-mirage-accent" />,
                    };

                    const borderMap = {
                      security: 'border-red-500/40 bg-red-500/8',
                      powerup: 'border-amber-500/40 bg-amber-500/8',
                      success: 'border-emerald-500/30 bg-emerald-500/8',
                      warning: 'border-amber-500/30 bg-amber-500/8',
                      info: 'border-mirage-border bg-mirage-surfaceAlt/60',
                    };

                    return (
                      <div
                        key={n.id}
                        className={`p-3 rounded-xl border ${borderMap[n.type]} space-y-1 relative group`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-1.5">
                            {iconMap[n.type]}
                            <span className="text-xs font-bold text-slate-100">
                              {n.title}
                            </span>
                          </div>
                          <span className="text-[9px] text-mirage-textMuted">
                            {new Date(n.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {n.message}
                        </p>

                        <button
                          onClick={() => dismissNotification(n.id)}
                          className="absolute top-2 right-2 p-1 text-mirage-textMuted hover:text-white opacity-0 group-hover:opacity-100 transition"
                          title="Dismiss"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Footer Note */}
          <div className="p-3 border-t border-mirage-border text-center text-[10px] text-mirage-textMuted bg-mirage-surfaceAlt/50">
            MIRAGE HEIST SECURE COMM PROTOCOL
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

