import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  X,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ChevronRight,
  Camera,
  Box,
  Scan,
  LogOut,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { RarityBadge } from './ui/shared';
import { startCameraScene, requestOrientationPermission, ScanGuide } from './ar/cameraScene';

/**
 * Camera view for finding something and tapping it. Used for both:
 *   - a game object (tap → question → collect), and
 *   - the security scanner during a security scan (tap → check-in; a question only if the
 *     organisers set one).
 *
 * Steps (the same on every phone):
 *   1. intro     - player taps "Open Camera" (needed for the camera and, on iPhone, motion access)
 *   2. scanning  - it is hidden somewhere around the player; an arrow and a signal meter guide
 *                  them to it, and it materialises when they face it
 *   3. placed    - visible; tap it
 *   4. question  - question to answer, or (no question) the check-in being verified
 *   5. success   - done; the camera closes and the game continues
 *
 * Modes: 'camera' (camera feed + motion sensors) or 'viewer' (no camera: plain 3D view).
 */
type Mode = 'camera' | 'viewer';
type Phase = 'intro' | 'starting' | 'scanning' | 'placed' | 'question' | 'success';

const AUTO_CONTINUE_MS = 2500;
const GHOST_CLICK_MS = 600;
const SCANNER_MODEL = '/models/security_scanner.glb';
/** The scanner is shown bigger than regular objects (1 = normal object size, ~0.55 m). */
const SCANNER_SCALE = 2;

/** What is being found: a game object or the security scanner. */
interface Subject {
  key: string;
  kind: 'object' | 'security';
  name: string;
  modelPath?: string;
  modelScale?: number;
  /** null: tapping it is enough (no question). */
  question: string | null;
  badge: ReactNode;
  introTitle: string;
  introText: string;
}

interface SuccessInfo {
  title: string;
  subtitle: string;
  note: string;
}

export function ARDiscovery() {
  const {
    arTarget,
    closeAR,
    collectTarget,
    securityScannerOpen,
    closeSecurityScanner,
    securityScan,
    securityNearby,
    submitSecurityAnswer,
  } = useGame();

  // ── What we're showing ─────────────────────────────────────────────
  const securityQuestion = (securityNearby.scan?.question || securityScan.question || '').trim();
  const subject: Subject | null = useMemo(() => {
    if (arTarget) {
      return {
        key: `object:${arTarget.id}`,
        kind: 'object',
        name: arTarget.model?.name || 'Object',
        modelPath: arTarget.model?.path,
        modelScale: arTarget.model?.scale,
        question: arTarget.question,
        badge: <RarityBadge rarity={arTarget.rarity} showPoints={arTarget.points} />,
        introTitle: 'Object signal locked',
        introText: `Open your camera to reveal the ${arTarget.model?.name} hidden here, then tap it to crack its question.`,
      };
    }
    if (securityScannerOpen && securityScan.active) {
      return {
        key: `security:${securityScan.id}`,
        kind: 'security',
        name: 'Security Scanner',
        modelPath: SCANNER_MODEL,
        modelScale: SCANNER_SCALE,
        question: securityQuestion || null,
        badge: (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-red-500/20 border border-red-500/40 text-red-300">
            Security
          </span>
        ),
        introTitle: 'Security checkpoint',
        introText: securityQuestion
          ? 'Open your camera, find the security scanner and tap it to answer the security question.'
          : 'Open your camera, find the security scanner and tap it to check in.',
      };
    }
    return null;
  }, [arTarget, securityScannerOpen, securityScan.active, securityScan.id, securityQuestion]);

  const sceneRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [mode, setMode] = useState<Mode | null>(null);
  const [phase, setPhase] = useState<Phase>('intro');
  const [startError, setStartError] = useState<string | null>(null);
  // Search guidance (arrow + signal) while the thing is still hidden
  const [guide, setGuide] = useState<ScanGuide | null>(null);

  const [userAnswer, setUserAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessInfo | null>(null);

  const sceneCleanupRef = useRef<(() => void) | null>(null);
  const phaseRef = useRef<Phase>('intro');
  phaseRef.current = phase;
  const subjectRef = useRef(subject);
  subjectRef.current = subject;

  // Block 3D taps while the question or result is showing
  const isTapBlocked = useCallback(() => phaseRef.current === 'question' || phaseRef.current === 'success', []);

  // On-screen diagnostics: add ?arDebug=1 to the page address
  const debugEnabled = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('arDebug');
  const [debugLines, setDebugLines] = useState<string[]>([]);
  const logDebug = useCallback(
    (message: string) => {
      console.log('[AR]', message);
      if (debugEnabled) setDebugLines((lines) => [...lines.slice(-5), `${new Date().toLocaleTimeString()} ${message}`]);
    },
    [debugEnabled]
  );

  // Reset when something new is opened
  useEffect(() => {
    if (!subject) return;
    setMode(null);
    setPhase('intro');
    setStartError(null);
    setUserAnswer('');
    setAnswerError(null);
    setSuccess(null);
    setGuide(null);
  }, [subject?.key]);

  const stopEverything = useCallback(() => {
    sceneCleanupRef.current?.();
    sceneCleanupRef.current = null;
  }, []);

  // Always release the camera when this screen closes (unmount, logout, scan ended, etc.)
  useEffect(() => () => stopEverything(), [stopEverything]);
  useEffect(() => {
    if (!subject) stopEverything();
  }, [subject, stopEverything]);

  const finish = useCallback(() => {
    stopEverything();
    if (subjectRef.current?.kind === 'security' || (!subjectRef.current && securityScannerOpen)) closeSecurityScanner();
    else closeAR();
  }, [stopEverything, closeAR, closeSecurityScanner, securityScannerOpen]);

  // The scan ended (deadline / admin) while the scanner was open and not yet done: close it
  useEffect(() => {
    if (securityScannerOpen && !securityScan.active && !arTarget) {
      stopEverything();
      closeSecurityScanner();
    }
  }, [securityScannerOpen, securityScan.active, arTarget, stopEverything, closeSecurityScanner]);

  // ── Submitting (answer or check-in) ────────────────────────────────
  const submit = useCallback(
    async (answer: string) => {
      const current = subjectRef.current;
      if (!current || submitting) return;
      setSubmitting(true);
      setAnswerError(null);

      if (current.kind === 'object' && arTarget) {
        const result = await collectTarget(arTarget.id, answer);
        setSubmitting(false);
        if (!result.success) return setAnswerError(result.message);
        const solved = result.clueCompleted ? 'Clue marked as collected. ' : 'Bonus find! Your existing clues stay active. ';
        const next = result.newClue
          ? 'A new clue has been added to your field intel.'
          : result.slotsFull
          ? 'Clue slots full (3 active). Solve a clue to unlock new leads.'
          : 'No further leads available right now.';
        setSuccess({
          title: 'OBJECT COLLECTED!',
          subtitle: `+${result.points ?? arTarget.points} POINTS${result.bonus ? ` \u00b7 ${result.bonus}` : ''}`,
          note: solved + next,
        });
      } else {
        const result = await submitSecurityAnswer(answer);
        setSubmitting(false);
        if (!result.success) return setAnswerError(result.message);
        setSuccess({
          title: 'SECURITY SCAN DONE',
          subtitle: 'PENALTY AVOIDED',
          note: 'Your team is cleared. The security countdown is gone for all your teammates.',
        });
      }
      phaseRef.current = 'success';
      setPhase('success');
    },
    [arTarget, collectTarget, submitSecurityAnswer, submitting]
  );

  // When the panel opened. The same touch that opens it is followed by the browser's own
  // "click", which can land on the freshly shown panel (e.g. its close button), so ignore
  // panel clicks for a moment after opening.
  const questionOpenedAtRef = useRef(0);

  const openQuestion = useCallback(() => {
    // Update the ref immediately so 3D taps are blocked before React re-renders
    phaseRef.current = 'question';
    questionOpenedAtRef.current = performance.now();
    setAnswerError(null);
    setPhase('question');
    // Nothing to answer (security check-in without a question): check in straight away
    if (subjectRef.current?.question === null) void submit('');
  }, [submit]);

  // The camera view keeps the callback it was started with; route taps through a ref so they
  // always use the latest handler (latest scan, latest answer state).
  const openQuestionRef = useRef(openQuestion);
  openQuestionRef.current = openQuestion;

  const closeQuestion = useCallback(() => {
    if (performance.now() - questionOpenedAtRef.current < GHOST_CLICK_MS) return; // ghost click
    phaseRef.current = 'placed';
    setPhase('placed');
  }, []);

  // ── Starting the camera (or 3D viewer) ─────────────────────────────
  const startScene = async (withCamera: boolean) => {
    const current = subjectRef.current;
    if (!current) return;
    // Ask for motion sensors FIRST: iPhone only allows this prompt directly inside a tap
    const orientationAllowed = withCamera ? requestOrientationPermission() : Promise.resolve(false);
    setGuide(null);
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
        modelPath: current.modelPath,
        modelScale: current.modelScale,
        useOrientation: await orientationAllowed,
        onModelTapped: () => {
          logDebug(`${current.name} tapped`);
          openQuestionRef.current();
        },
        isTapBlocked,
        onPhase: (p) => setPhase((cur) => (cur === 'question' || cur === 'success' ? cur : p)),
        onGuide: setGuide,
        onDebug: logDebug,
      });
      // The plain 3D viewer shows it straight away; the camera view reports its own phases
      if (!withCamera) setPhase('placed');
    } catch (err) {
      console.warn('[AR] Camera start failed:', err);
      if (withCamera) {
        setStartError('Camera unavailable or permission denied. Showing the 3D view instead.');
        await startScene(false);
      } else {
        setMode(null);
        setPhase('intro');
        setStartError('Could not display the object on this device.');
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (userAnswer.trim()) void submit(userAnswer.trim());
  };

  // Switch off the camera and continue shortly after success
  useEffect(() => {
    if (phase !== 'success') return;
    const timer = setTimeout(finish, AUTO_CONTINUE_MS);
    return () => clearTimeout(timer);
  }, [phase, finish]);

  if (!subject) return null;

  const isSecurity = subject.kind === 'security';
  const debugBox = debugEnabled && debugLines.length > 0 && (
    <div className="absolute top-24 left-4 right-4 z-40 pointer-events-none p-2 rounded-lg bg-black/80 text-[10px] leading-relaxed text-lime-300 font-mono">
      <div>phase={phase} mode={mode ?? '-'} subject={subject.kind}</div>
      {debugLines.map((line, i) => (
        <div key={i}>{line}</div>
      ))}
    </div>
  );
  const showScene = mode === 'camera' || mode === 'viewer';
  const hint =
    phase === 'starting'
      ? 'Starting camera…'
      : phase === 'scanning'
      ? guide
        ? guide.signal > 0.8
          ? 'Signal locked. Hold steady…'
          : 'Look around: follow the arrow to the signal'
        : 'Scanning the area…'
      : phase === 'placed'
      ? isSecurity
        ? subject.question
          ? 'Tap the scanner to answer the security question'
          : 'Tap the scanner to check in'
        : `Tap the ${subject.name} to unlock it`
      : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col font-mono select-none overflow-hidden bg-[#06080d]">
      {debugBox}

      {/* Camera feed + 3D canvas */}
      {mode === 'camera' && <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />}
      {showScene && <div ref={sceneRef} className="absolute inset-0" />}

      {/* Top HUD */}
      <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between glass-strong p-3 rounded-2xl border border-mirage-border shadow-xl">
        <div className="flex items-center space-x-2.5 min-w-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isSecurity ? 'bg-red-400' : 'bg-emerald-400'}`} />
            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isSecurity ? 'bg-red-500' : 'bg-emerald-500'}`} />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-100">
              {isSecurity ? 'SECURITY CHECKPOINT' : 'OPTICAL SCAN'}
            </div>
            <div className="text-[10px] text-mirage-textMuted truncate">{subject.name}</div>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          {subject.badge}
          <button
            onClick={finish}
            aria-label="Close"
            className="p-1.5 rounded-xl bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 1. Intro */}
      {phase === 'intro' && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 text-center space-y-5">
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center shadow-glow border ${
              isSecurity ? 'bg-red-500/15 border-red-500/40' : 'bg-mirage-accent/15 border-mirage-accent/40'
            }`}
          >
            {isSecurity ? <ShieldCheck className="w-8 h-8 text-red-400" /> : <Scan className="w-8 h-8 text-mirage-accent" />}
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-display font-black text-slate-100">{subject.introTitle}</h2>
            <p className="text-xs text-mirage-textSecondary leading-relaxed max-w-xs">{subject.introText}</p>
          </div>

          {!window.isSecureContext && (
            <div className="w-full max-w-xs p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px]">
              The camera only works over a secure (https://) connection. You can still use the 3D view.
            </div>
          )}

          {startError && (
            <div className="w-full max-w-xs p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px]">
              {startError}
            </div>
          )}

          <div className="w-full max-w-xs space-y-2">
            <button
              onClick={() => startScene(true)}
              className={`w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider text-white flex items-center justify-center space-x-2 shadow-glow transition active:scale-[0.98] ${
                isSecurity ? 'bg-red-500 hover:bg-red-600' : 'bg-mirage-accent hover:bg-blue-600'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>Open Camera</span>
            </button>
            <button onClick={() => startScene(false)} className="w-full py-2 text-[11px] text-mirage-textMuted underline underline-offset-2">
              <Box className="w-3 h-3 inline mr-1" />
              Can't use the camera? View in 3D
            </button>
          </div>
        </div>
      )}

      {phase === 'scanning' && guide && guide.signal <= 0.8 && <SearchArrow guide={guide} />}

      {/* 2-3. Guidance, with Exit and a backup button for tapping */}
      {hint && (
        <div className="absolute bottom-6 left-4 right-4 z-20 space-y-2">
          <div
            key={hint}
            className="animate-fade-in glass-strong p-3 rounded-xl border border-mirage-border text-center text-xs text-slate-100 pointer-events-none"
          >
            {phase === 'scanning' && <Scan className="w-4 h-4 inline mr-1.5 text-mirage-accent animate-pulse" />}
            {phase === 'placed' && <Sparkles className="w-4 h-4 inline mr-1.5 text-mirage-accent" />}
            {hint}
            {phase === 'scanning' && guide && <SignalMeter guide={guide} />}
          </div>

          <div className="flex gap-2">
            <button
              onClick={finish}
              className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider bg-mirage-surface/90 border border-mirage-border text-slate-100 flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <LogOut className="w-4 h-4" />
              Exit
            </button>
            {phase === 'placed' && (
              <button
                onClick={openQuestion}
                className={`flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider text-white flex items-center justify-center gap-1.5 active:scale-[0.98] ${
                  isSecurity ? 'bg-red-500' : 'bg-mirage-accent'
                }`}
              >
                {isSecurity ? <ShieldCheck className="w-4 h-4" /> : <HelpCircle className="w-4 h-4" />}
                {isSecurity && !subject.question ? 'Check in' : 'Open question'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4-5. Question / check-in, and result */}
      {(phase === 'question' || phase === 'success') && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/60">
          <div className="animate-scale-in relative w-full max-w-sm rounded-2xl bg-mirage-surface border border-mirage-border shadow-2xl p-6 space-y-4">
            {phase === 'success' && success ? (
              <div className="text-center py-2 space-y-4">
                <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-emerald-400 shadow-glow">
                  {isSecurity ? <ShieldCheck className="w-9 h-9" /> : <CheckCircle2 className="w-9 h-9" />}
                </div>
                <div>
                  <h2 className="text-xl font-display font-black text-slate-100">{success.title}</h2>
                  <div className="text-sm font-bold text-emerald-400 mt-1">{success.subtitle}</div>
                </div>
                <p className="text-xs text-mirage-textSecondary leading-relaxed">{success.note}</p>
                <button
                  onClick={finish}
                  className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-emerald-500 hover:bg-emerald-600 text-black flex items-center justify-center space-x-1.5 transition"
                >
                  <span>Continue</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : subject.question === null ? (
              // Security check-in without a question: verifying, or an error to retry
              <div className="text-center py-2 space-y-4">
                <ShieldCheck className={`w-12 h-12 mx-auto text-red-400 ${submitting ? 'animate-pulse' : ''}`} />
                <h3 className="text-base font-display font-black text-slate-100">
                  {submitting ? 'Verifying your location…' : 'Check-in failed'}
                </h3>
                {answerError && (
                  <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-400 text-[11px] flex items-center gap-2 text-left">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{answerError}</span>
                  </div>
                )}
                {!submitting && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={closeQuestion}
                      className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider bg-mirage-surfaceAlt border border-mirage-border text-slate-200"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => void submit('')}
                      className="flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider bg-red-500 text-white"
                    >
                      Try again
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${isSecurity ? 'text-red-400' : 'text-mirage-accent'}`}>
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>{isSecurity ? 'SECURITY VERIFICATION' : 'CIPHER VERIFICATION'}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-100 mt-0.5">{subject.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={closeQuestion}
                    aria-label="Back"
                    className="p-1 rounded-lg bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-mirage-bgAlt border border-mirage-border space-y-1">
                  <span className="text-[10px] text-mirage-textMuted uppercase">Question:</span>
                  <p className="text-xs text-slate-200 font-semibold italic leading-relaxed">"{subject.question}"</p>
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
                  className={`w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider text-white shadow-glow transition active:scale-[0.98] disabled:opacity-50 ${
                    isSecurity ? 'bg-red-500 hover:bg-red-600' : 'bg-mirage-accent hover:bg-blue-600'
                  }`}
                >
                  {submitting ? 'Verifying…' : isSecurity ? 'Submit & check in' : 'Unlock & Collect'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Big arrow in the middle of the camera view pointing the way to turn. */
function SearchArrow({ guide }: { guide: ScanGuide }) {
  const horizontal = Math.abs(guide.turn) >= Math.abs(guide.tilt);
  const Icon = horizontal ? (guide.turn < 0 ? ArrowLeft : ArrowRight) : guide.tilt > 0 ? ArrowUp : ArrowDown;
  const label = horizontal
    ? `Turn ${guide.turn < 0 ? 'left' : 'right'} ${Math.round(Math.abs(guide.turn))}°`
    : `Tilt ${guide.tilt > 0 ? 'up' : 'down'}`;
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
      <div className="flex flex-col items-center gap-1 animate-pulse">
        <div className="w-16 h-16 rounded-full bg-black/40 border border-mirage-accent/60 flex items-center justify-center">
          <Icon className="w-9 h-9 text-mirage-accent" />
        </div>
        <span className="text-[11px] font-bold text-white drop-shadow">{label}</span>
      </div>
    </div>
  );
}

/** Five bars that fill up as the phone points closer to the hidden object. */
function SignalMeter({ guide }: { guide: ScanGuide }) {
  const bars = Math.round(guide.signal * 5);
  return (
    <div className="flex items-end justify-center gap-1 mt-2 h-4">
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={`w-2 rounded-sm transition-colors ${i <= bars ? 'bg-mirage-accent' : 'bg-white/20'}`}
          style={{ height: `${4 + i * 2.5}px` }}
        />
      ))}
    </div>
  );
}
