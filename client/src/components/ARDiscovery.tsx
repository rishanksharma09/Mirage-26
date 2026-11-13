import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X, CheckCircle2, AlertCircle, HelpCircle, ChevronRight, Camera, Box, Scan } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { RarityBadge } from './ui/shared';
import { isWebXRARSupported, startWebXR, startCameraScene, XRHandle } from './ar/arScenes';

/**
 * Finding an object:
 *   1. intro     – player taps to open the camera (browsers need a tap to start AR)
 *   2. scanning  – WebXR: point at the ground until a surface is found
 *   3. placed    – object is visible; tap it
 *   4. question  – overlay with the question (inside AR when supported)
 *   5. success   – "Object secured", AR closes, back to the game
 *
 * Modes: 'webxr' (Android Chrome, real AR with hit-test), 'camera' (camera feed +
 * floating object, e.g. iPhone), 'viewer' (no camera: plain 3D view).
 */
type Mode = 'webxr' | 'camera' | 'viewer';
type Phase = 'intro' | 'starting' | 'scanning' | 'placed' | 'question' | 'success';

const AUTO_CONTINUE_MS = 2500;

export function ARDiscovery() {
  const { arTarget: target, closeAR, collectTarget } = useGame();

  const overlayRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [xrSupported, setXrSupported] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  // True while a WebXR session is running (the overlay must then be see-through)
  const [xrActive, setXrActive] = useState(false);
  const [phase, setPhase] = useState<Phase>('intro');
  const [startError, setStartError] = useState<string | null>(null);

  const [userAnswer, setUserAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ points: number; message: string; clueNote: string } | null>(null);

  const xrRef = useRef<XRHandle | null>(null);
  const sceneCleanupRef = useRef<(() => void) | null>(null);
  const phaseRef = useRef<Phase>('intro');
  phaseRef.current = phase;

  // Block 3D taps while the question or result is showing
  const isTapBlocked = useCallback(() => phaseRef.current === 'question' || phaseRef.current === 'success', []);

  const openQuestion = useCallback(() => {
    setAnswerError(null);
    setPhase('question');
  }, []);

  // Reset when a new object is opened
  useEffect(() => {
    if (!target) return;
    setMode(null);
    setPhase('intro');
    setStartError(null);
    setUserAnswer('');
    setAnswerError(null);
    setSuccess(null);
    isWebXRARSupported().then(setXrSupported);
  }, [target?.id]);

  const stopEverything = useCallback(() => {
    xrRef.current?.end();
    xrRef.current = null;
    sceneCleanupRef.current?.();
    sceneCleanupRef.current = null;
  }, []);

  // Always release the camera/AR session when this screen closes (unmount, logout, etc.)
  useEffect(() => () => stopEverything(), [stopEverything]);
  useEffect(() => {
    if (!target) stopEverything();
  }, [target, stopEverything]);

  const finish = useCallback(() => {
    stopEverything();
    closeAR();
  }, [stopEverything, closeAR]);

  // ── Starting the different modes ───────────────────────────────────
  // Called directly from the tap handler: WebXR requires a user gesture.
  const startAR = async () => {
    if (!target || !overlayRef.current) return;
    setStartError(null);
    setPhase('starting');
    setMode('webxr');
    try {
      const handle = await startWebXR({
        overlayRoot: overlayRef.current,
        modelPath: target.model?.path,
        modelScale: target.model?.scale,
        onPhase: (p) => {
          setXrActive(true);
          setPhase((cur) => (cur === 'question' || cur === 'success' ? cur : p));
        },
        onModelTapped: () => {
          if (xrRef.current && !xrRef.current.hasDomOverlay) {
            // This browser can't show HTML inside AR: leave AR and ask on the normal screen
            xrRef.current.end();
          }
          openQuestion();
        },
        isTapBlocked,
        onEnd: () => {
          xrRef.current = null;
          setXrActive(false);
          // Session ended by the system/back button while still looking for the object
          if (phaseRef.current === 'scanning' || phaseRef.current === 'placed' || phaseRef.current === 'starting') {
            setMode(null);
            setPhase('intro');
          }
        },
      });
      xrRef.current = handle;
    } catch (err) {
      setMode(null);
      setPhase('intro');
      setStartError('Could not start AR on this device. Try the camera view instead.');
      console.warn('[AR] WebXR start failed:', err);
    }
  };

  const startFallback = async (withCamera: boolean) => {
    if (!target) return;
    setStartError(null);
    setPhase('starting');
    setMode(withCamera ? 'camera' : 'viewer');
    // Wait until React has rendered the scene container (and video element)
    for (let i = 0; i < 10 && (!sceneRef.current || (withCamera && !videoRef.current)); i++) {
      await new Promise((r) => requestAnimationFrame(r));
    }
    if (!sceneRef.current) {
      setMode(null);
      setPhase('intro');
      setStartError('Could not display the object on this device.');
      return;
    }
    try {
      sceneCleanupRef.current = await startCameraScene({
        container: sceneRef.current,
        video: withCamera ? videoRef.current : null,
        modelPath: target.model?.path,
        modelScale: target.model?.scale,
        onModelTapped: openQuestion,
        isTapBlocked,
      });
      setPhase('placed');
    } catch (err) {
      console.warn('[AR] Camera start failed:', err);
      if (withCamera) {
        setStartError('Camera unavailable or permission denied. Showing the 3D view instead.');
        await startFallback(false);
      } else {
        setMode(null);
        setPhase('intro');
        setStartError('Could not display the object on this device.');
      }
    }
  };

  // ── Answering ──────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !userAnswer.trim() || submitting) return;
    setSubmitting(true);
    setAnswerError(null);
    const result = await collectTarget(target.id, userAnswer.trim());
    setSubmitting(false);

    if (!result.success) {
      setAnswerError(result.message);
      return;
    }
    const solved = result.clueCompleted ? 'Clue marked as collected. ' : 'Bonus find! Your existing clues stay active. ';
    const next = result.newClue
      ? 'A new clue has been added to your field intel.'
      : result.slotsFull
      ? 'Clue slots full (3 active). Solve a clue to unlock new leads.'
      : 'No further leads available right now.';
    setSuccess({ points: result.points ?? target.points, message: result.message, clueNote: solved + next });
    setPhase('success');
  };

  // Switch off AR and continue shortly after a successful collection
  useEffect(() => {
    if (phase !== 'success') return;
    const timer = setTimeout(finish, AUTO_CONTINUE_MS);
    return () => clearTimeout(timer);
  }, [phase, finish]);

  if (!target) return null;

  const inAR = mode === 'webxr' && xrActive;
  const showScene = mode === 'camera' || mode === 'viewer';
  const hint =
    phase === 'starting'
      ? 'Starting camera…'
      : phase === 'scanning'
      ? 'Move your phone slowly and point it at the ground'
      : phase === 'placed'
      ? mode === 'webxr'
        ? `Tap the ${target.model?.name} to unlock it (tap elsewhere to move it)`
        : `Tap the ${target.model?.name} to unlock it`
      : null;

  return (
    // In WebXR this element is the "DOM overlay": it is drawn on top of the camera view,
    // so its background must be transparent while AR is running.
    <div
      ref={overlayRef}
      className={`fixed inset-0 z-50 flex flex-col font-mono select-none overflow-hidden ${
        inAR ? 'bg-transparent' : 'bg-[#06080d]'
      }`}
    >
      {/* Camera feed + 3D canvas for the fallback modes */}
      {mode === 'camera' && (
        <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
      )}
      {showScene && <div ref={sceneRef} className="absolute inset-0" />}

      {/* Top HUD */}
      <div
        data-xr-ui
        className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between glass-strong p-3 rounded-2xl border border-mirage-border shadow-xl"
      >
        <div className="flex items-center space-x-2.5 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-100">
              {mode === 'webxr' ? 'AR LOCK' : 'OPTICAL SCAN'}
            </div>
            <div className="text-[10px] text-mirage-textMuted truncate">{target.model?.name}</div>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          <RarityBadge rarity={target.rarity} showPoints={target.points} />
          <button
            onClick={finish}
            aria-label="Close"
            className="p-1.5 rounded-xl bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 1. Intro: choose how to look for the object */}
      {phase === 'intro' && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-mirage-accent/15 border border-mirage-accent/40 flex items-center justify-center shadow-glow">
            <Scan className="w-8 h-8 text-mirage-accent" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-display font-black text-slate-100">Object signal locked</h2>
            <p className="text-xs text-mirage-textSecondary leading-relaxed max-w-xs">
              Open your camera to reveal the {target.model?.name} hidden here, then tap it to crack its question.
            </p>
          </div>

          {!window.isSecureContext && (
            <div className="w-full max-w-xs p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px]">
              The camera only works over a secure (https://) connection. You can still view the object in 3D.
            </div>
          )}

          {startError && (
            <div className="w-full max-w-xs p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px]">
              {startError}
            </div>
          )}

          <div className="w-full max-w-xs space-y-2">
            {xrSupported ? (
              <button
                onClick={startAR}
                className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-mirage-accent hover:bg-blue-600 text-white flex items-center justify-center space-x-2 shadow-glow transition active:scale-[0.98]"
              >
                <Sparkles className="w-4 h-4 fill-white" />
                <span>Open AR Camera</span>
              </button>
            ) : (
              <button
                onClick={() => startFallback(true)}
                disabled={xrSupported === null}
                className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-mirage-accent hover:bg-blue-600 text-white flex items-center justify-center space-x-2 shadow-glow transition active:scale-[0.98] disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                <span>{xrSupported === null ? 'Checking device…' : 'Open Camera'}</span>
              </button>
            )}
            {xrSupported && (
              <button
                onClick={() => startFallback(true)}
                className="w-full py-2.5 rounded-xl font-semibold text-[11px] uppercase tracking-wider bg-mirage-surfaceAlt border border-mirage-border text-mirage-textSecondary flex items-center justify-center space-x-2"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Use simple camera view</span>
              </button>
            )}
            <button
              onClick={() => startFallback(false)}
              className="w-full py-2 text-[11px] text-mirage-textMuted underline underline-offset-2"
            >
              <Box className="w-3 h-3 inline mr-1" />
              Can't use the camera? View in 3D
            </button>
          </div>
        </div>
      )}

      {/* 2-3. Guidance while scanning / once placed */}
      {hint && (
        <div className="absolute bottom-8 left-4 right-4 z-20 pointer-events-none">
          <motion.div
            key={hint}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-strong p-3 rounded-xl border border-mirage-border text-center text-xs text-slate-100"
          >
            {phase === 'scanning' && <Scan className="w-4 h-4 inline mr-1.5 text-mirage-accent animate-pulse" />}
            {phase === 'placed' && <Sparkles className="w-4 h-4 inline mr-1.5 text-mirage-accent" />}
            {hint}
          </motion.div>
        </div>
      )}

      {/* 4-5. Question and result */}
      <AnimatePresence>
        {(phase === 'question' || phase === 'success') && (
          <div data-xr-ui className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-sm rounded-2xl bg-mirage-surface border border-mirage-border shadow-2xl p-6 space-y-4"
            >
              {phase === 'success' && success ? (
                <div className="text-center py-2 space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-emerald-400 shadow-glow">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div>
                    <h2 className="text-xl font-display font-black text-slate-100">OBJECT COLLECTED!</h2>
                    <div className="text-sm font-bold text-emerald-400 mt-1">+{success.points} POINTS</div>
                  </div>
                  <p className="text-xs text-mirage-textSecondary leading-relaxed">{success.clueNote}</p>
                  <button
                    onClick={finish}
                    className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-emerald-500 hover:bg-emerald-600 text-black flex items-center justify-center space-x-1.5 transition"
                  >
                    <span>Continue</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[10px] text-mirage-accent font-bold uppercase tracking-wider flex items-center gap-1">
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>CIPHER VERIFICATION</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-100 mt-0.5">{target.model?.name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPhase('placed')}
                      aria-label="Back to object"
                      className="p-1 rounded-lg bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-mirage-bgAlt border border-mirage-border space-y-1">
                    <span className="text-[10px] text-mirage-textMuted uppercase">Question:</span>
                    <p className="text-xs text-slate-200 font-semibold italic leading-relaxed">"{target.question}"</p>
                  </div>

                  <input
                    type="text"
                    value={userAnswer}
                    onChange={(e) => setUserAnswer(e.target.value)}
                    placeholder="Type your answer..."
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="off"
                    className="w-full px-3.5 py-3 rounded-xl bg-mirage-bg border border-mirage-border text-sm text-slate-100 font-bold focus:outline-none focus:border-mirage-accent"
                  />

                  {answerError && (
                    <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-400 text-[11px] flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{answerError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !userAnswer.trim()}
                    className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-mirage-accent hover:bg-blue-600 text-white shadow-glow transition active:scale-[0.98] disabled:opacity-50"
                  >
                    {submitting ? 'Verifying…' : 'Unlock & Collect'}
                  </button>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
