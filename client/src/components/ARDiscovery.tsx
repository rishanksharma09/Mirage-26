import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  X,
  AlertCircle,
  HelpCircle,
  ChevronRight,
  Camera,
  Scan,
  LogOut,
  ShieldCheck,
  Radar,
  ScrollText,
  Zap,
  Siren,
} from 'lucide-react';
import { useGame, GameNotification } from '../context/GameContext';
import type { HeistTarget } from '@mirage/shared';
import { RarityBadge } from './ui/shared';
import { getScanProgress } from './ScanProgress';
import { PermissionHowTo } from './PermissionGate';
import { startCameraScene, primeOrientationPermission, CameraScene, ScanGuide } from './ar/cameraScene';
import { calculateDistanceMeters } from '../utils/useGeolocation';

/**
 * The camera: the only way to find objects and the security scanner.
 *
 *   1. searching - camera feed only. Nothing is hinted: if nothing is in range, nothing shows.
 *   2. locating  - something is in range: "Something is nearby", hidden around the player
 *   3. placed    - it materialised when they faced it. Tap it.
 *   4. question  - question to answer, or (scanner without a question) the check-in being verified
 *   5. success   - done; the camera goes back to searching
 *
 * The scanner takes priority over an object when both are in range (missing it costs points).
 * Practice mode (How to Play): a demo object is "in range" at once; nothing goes to the server.
 */
type Phase = 'starting' | 'blocked' | 'error' | 'searching' | 'locating' | 'placed' | 'question' | 'success';

const AUTO_CONTINUE_MS = 2500;
const EMPTY_IDS: string[] = [];
/** How long a power-up / security alert stays on the camera screen. */
const CAMERA_ALERT_MS = 10_000;
const GHOST_CLICK_MS = 600;
const SCANNER_MODEL = '/models/security_scanner.glb';
/** The scanner is shown bigger than regular objects (1 = normal object size, ~0.55 m). */
const SCANNER_SCALE = 2;

/** Practice answers accepted (lower-case, spaces removed). */
const PRACTICE_ANSWERS = ['gta', 'gta6', 'gtavi'];

/** What was found: a game object, the security scanner, or the practice GTA VI disc. */
interface Subject {
  key: string;
  kind: 'object' | 'security' | 'practice';
  target: HeistTarget | null;
  name: string;
  modelPath?: string;
  modelScale?: number;
  /** null: tapping it is enough (no question). */
  question: string | null;
  badge: ReactNode;
}

interface SuccessInfo {
  title: string;
  subtitle: string;
  note: string;
  /** Hint of the clue this collection unlocked, shown so the team knows where to go next. */
  newClueHint?: string;
}

const PRACTICE_SUBJECT: Subject = {
  key: 'practice',
  kind: 'practice',
  target: null,
  name: 'GTA VI Master Disc',
  modelPath: '/models/rare/gta6_cd.glb',
  modelScale: 1.1,
  question: 'Practice question: which game is this disc from? (Hint: type GTA)',
  badge: (
    <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] bg-paper text-ink">Practice</span>
  ),
};

export function ARDiscovery() {
  const {
    team,
    cameraOpen: gameCameraOpen,
    practiceOpen: practice,
    closeCamera,
    nearbyTarget,
    collectTarget,
    securityScan,
    securityNearby,
    submitSecurityAnswer,
    geo,
    socketConnected,
    lastNearbyCheck,
    devTargets,
    notifications,
    player,
  } = useGame();

  // ── What is in range right now ─────────────────────────────────────
  const securityQuestion = (securityNearby.scan?.question || securityScan.question || '').trim();
  // Each crew member is scanned once; the team is cleared when enough members are scanned
  const myScan = getScanProgress(team, player?.email);
  const scannerInRange = securityScan.active && !myScan.cleared && !myScan.meScanned && !!securityNearby.scan;
  const collectedIds = team?.collectedTargetIds ?? EMPTY_IDS;
  const candidate: Subject | null = useMemo(() => {
    if (practice) return PRACTICE_SUBJECT;
    if (scannerInRange) {
      return {
        key: `security:${securityScan.id}`,
        kind: 'security',
        target: null,
        name: 'Security Scanner',
        modelPath: SCANNER_MODEL,
        modelScale: SCANNER_SCALE,
        question: securityQuestion || null,
        badge: (
          <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] bg-alarm text-[#FFF6EC]">
            Security
          </span>
        ),
      };
    }
    // Never an object the team already has (a late server reply can still name it)
    if (nearbyTarget && !collectedIds.includes(nearbyTarget.id)) {
      return {
        key: `object:${nearbyTarget.id}`,
        kind: 'object',
        target: nearbyTarget,
        name: nearbyTarget.model?.name || 'Object',
        modelPath: nearbyTarget.model?.path,
        modelScale: nearbyTarget.model?.scale,
        question: nearbyTarget.question,
        badge: <RarityBadge rarity={nearbyTarget.rarity} showPoints={nearbyTarget.points} />,
      };
    }
    return null;
  }, [practice, scannerInRange, securityScan.id, securityQuestion, nearbyTarget, collectedIds]);
  const cameraOpen = gameCameraOpen || practice;

  const sceneRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraRef = useRef<CameraScene | null>(null);

  const [phase, setPhase] = useState<Phase>('starting');
  // Once something appears it stays locked in until it is done, closed or no longer valid,
  // so a GPS wobble doesn't snatch it away mid-question.
  const [subject, setSubject] = useState<Subject | null>(null);
  const [userAnswer, setUserAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Set synchronously, so a double tap can't send the same answer twice before React re-renders
  const submittingRef = useRef(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [success, setSuccess] = useState<SuccessInfo | null>(null);
  // Signal guidance while the object is hidden around the player
  const [guide, setGuide] = useState<ScanGuide | null>(null);

  const phaseRef = useRef<Phase>(phase);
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

  const stopCamera = useCallback(() => {
    cameraRef.current?.dispose();
    cameraRef.current = null;
  }, []);

  /** Drop whatever is shown and keep searching. */
  const backToSearching = useCallback(() => {
    cameraRef.current?.clear();
    submittingRef.current = false;
    setSubmitting(false);
    setSubject(null);
    setUserAnswer('');
    setAnswerError(null);
    setSuccess(null);
    phaseRef.current = 'searching';
    setPhase('searching');
  }, []);

  const exit = useCallback(() => {
    stopCamera();
    closeCamera();
  }, [stopCamera, closeCamera]);

  // ── Starting the camera ────────────────────────────────────────────
  const openQuestionRef = useRef<() => void>(() => {});
  const start = useCallback(async () => {
    stopCamera();
    submittingRef.current = false;
    setSubmitting(false);
    setSubject(null);
    setSuccess(null);
    setPhase('starting');
    // Wait until React has rendered the video element and scene container
    for (let i = 0; i < 10 && (!sceneRef.current || !videoRef.current); i++) {
      await new Promise((r) => requestAnimationFrame(r));
    }
    if (!sceneRef.current || !videoRef.current || !navigator.mediaDevices?.getUserMedia) {
      setPhase('error');
      return;
    }
    try {
      cameraRef.current = await startCameraScene({
        container: sceneRef.current,
        video: videoRef.current,
        onModelTapped: () => openQuestionRef.current(),
        isTapBlocked,
        // The scene reports when the hidden object materialises
        onPhase: (p) => {
          if (p === 'placed') setPhase((cur) => (cur === 'locating' ? 'placed' : cur));
        },
        onGuide: setGuide,
        onDebug: logDebug,
      });
      setPhase('searching');
    } catch (err) {
      console.warn('[AR] Camera start failed:', err);
      const name = (err as { name?: string } | null)?.name;
      setPhase(name === 'NotAllowedError' || name === 'SecurityError' ? 'blocked' : 'error');
    }
  }, [stopCamera, isTapBlocked, logDebug]);

  useEffect(() => {
    if (cameraOpen) void start();
    else {
      stopCamera();
      setSubject(null);
    }
  }, [cameraOpen, practice]); // eslint-disable-line react-hooks/exhaustive-deps

  // Always release the camera when this unmounts (logout etc.)
  useEffect(() => () => stopCamera(), [stopCamera]);

  // ── Something came into range while searching: hide it around the player ───────
  useEffect(() => {
    if (phase !== 'searching' || subject || !candidate || !cameraRef.current) return;
    setSubject(candidate);
    setPhase('locating');
    logDebug(`${candidate.name} in range, loading ${candidate.modelPath ?? '(fallback model)'}`);
    cameraRef.current.show(candidate.modelPath, candidate.modelScale).catch((err) => logDebug(`show failed: ${err}`));
  }, [phase, subject, candidate, logDebug]);

  // ── What was shown is no longer valid (teammate collected it, scan ended / cleared) ──
  // Not while this phone's own answer is being submitted: the server pushes the team's new
  // state (object collected / crew cleared) and that push can arrive before the answer's own
  // reply. Dropping the object then would hide the success card and leave the camera stuck.
  // If the answer fails (e.g. a teammate really did collect it first) this re-runs afterwards.
  useEffect(() => {
    if (!subject || submitting || phase === 'success' || subject.kind === 'practice') return;
    const gone =
      subject.kind === 'object'
        ? !!subject.target && !!team?.collectedTargetIds.includes(subject.target.id)
        : !securityScan.active || myScan.cleared || myScan.meScanned;
    if (gone) backToSearching();
  }, [subject, submitting, phase, team?.collectedTargetIds, myScan.cleared, myScan.meScanned, securityScan.active, backToSearching]);

  // ── Submitting (answer or check-in) ────────────────────────────────
  const submit = useCallback(
    async (answer: string) => {
      const current = subjectRef.current;
      // A second tap while the first answer is on its way is ignored
      if (!current || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setAnswerError(null);

      if (current.kind === 'practice') {
        setSubmitting(false);
        submittingRef.current = false;
        if (!PRACTICE_ANSWERS.includes(answer.toLowerCase().replace(/\s+/g, ''))) {
          return setAnswerError('Not quite. Type "GTA" to finish the practice.');
        }
        setSuccess({
          title: 'PRACTICE COMPLETE',
          subtitle: 'NO POINTS · THIS WAS ONLY A TEST',
          note:
            'In the heist it works the same way: keep the camera open as you walk around campus, look around when it says "Something is nearby", tap the object and answer its question.',
        });
      } else if (current.kind === 'object' && current.target) {
        const result = await collectTarget(current.target.id, answer);
        setSubmitting(false);
        submittingRef.current = false;
        if (!result.success) return setAnswerError(result.message);
        const solved = result.clueCompleted ? 'That clue is solved. ' : 'Bonus find! Your other clues stay active. ';
        const next = result.newClue
          ? ''
          : result.slotsFull
          ? 'You already hold 3 clues, so no new clue this time. Solve one of them to unlock more.'
          : 'No new clue right now.';
        setSuccess({
          title: 'OBJECT COLLECTED!',
          subtitle: `+${result.points ?? current.target.points} POINTS${result.bonus ? ` · ${result.bonus}` : ''}`,
          note: (solved + next).trim(),
          newClueHint: result.newClue?.hint,
        });
      } else {
        const result = await submitSecurityAnswer(answer);
        setSubmitting(false);
        submittingRef.current = false;
        if (!result.success) return setAnswerError(result.message);
        const p = result.progress;
        setSuccess(
          !p || p.cleared
            ? {
                title: 'CREW CLEARED',
                subtitle: p ? `${p.scanned}/${p.required} SCANNED · PENALTY AVOIDED` : 'PENALTY AVOIDED',
                note: 'Enough of your crew has been scanned. The security countdown is gone for all your teammates.',
              }
            : {
                title: 'YOU ARE SCANNED',
                subtitle: `CREW SCANNED ${p.scanned}/${p.required}`,
                note: `${p.required - p.scanned} more crew member${
                  p.required - p.scanned === 1 ? '' : 's'
                } must come here and scan before the deadline, or the whole crew loses points. Tell your team!`,
              }
        );
      }
      phaseRef.current = 'success';
      setPhase('success');
    },
    [collectTarget, submitSecurityAnswer]
  );

  // When the panel opened. The same touch that opens it is followed by the browser's own
  // "click", which can land on the freshly shown panel (e.g. its close button), so ignore
  // panel clicks for a moment after opening.
  const questionOpenedAtRef = useRef(0);

  const openQuestion = useCallback(() => {
    if (!subjectRef.current) return;
    // Update the ref immediately so 3D taps are blocked before React re-renders
    phaseRef.current = 'question';
    questionOpenedAtRef.current = performance.now();
    setAnswerError(null);
    setPhase('question');
    // Nothing to answer (security check-in without a question): check in straight away
    if (subjectRef.current.question === null) void submit('');
  }, [submit]);
  openQuestionRef.current = openQuestion;

  const closeQuestion = useCallback(() => {
    if (performance.now() - questionOpenedAtRef.current < GHOST_CLICK_MS) return; // ghost click
    phaseRef.current = 'placed';
    setPhase('placed');
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (userAnswer.trim()) void submit(userAnswer.trim());
  };

  // After success, go back to searching shortly (the camera stays open). Not when a new clue
  // is shown (the team needs time to read it) or after practice (the player closes it).
  const autoContinue = phase === 'success' && !!success && !success.newClueHint && subject?.kind !== 'practice';
  useEffect(() => {
    if (!autoContinue) return;
    const timer = setTimeout(backToSearching, AUTO_CONTINUE_MS);
    return () => clearTimeout(timer);
  }, [autoContinue, backToSearching]);

  // Debug + test mode only (the object list is only sent when dev tools are on): closest object
  const nearestDev =
    debugEnabled && devTargets.length && geo.latitude !== null && geo.longitude !== null
      ? devTargets
          .filter((t) => !team?.collectedTargetIds.includes(t.id))
          .map((t) => ({
            name: t.model?.name ?? t.id,
            radius: t.radiusMeters,
            distance: Math.round(calculateDistanceMeters(geo.latitude!, geo.longitude!, t.latitude, t.longitude)),
          }))
          .sort((a, b) => a.distance - b.distance)[0] ?? null
      : null;

  // Keep the screen awake while the camera is open: players walk around with it, and an
  // auto-lock would stop the camera. Re-acquired when the page becomes visible again.
  useEffect(() => {
    if (!cameraOpen) return;
    const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } })
      .wakeLock;
    if (!wakeLock) return;
    let sentinel: { release(): Promise<void> } | null = null;
    let cancelled = false;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      wakeLock
        .request('screen')
        .then((s) => {
          if (cancelled) void s.release().catch(() => {});
          else sentinel = s;
        })
        .catch(() => {}); // unsupported or refused: the phone's normal auto-lock applies
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      void sentinel?.release().catch(() => {});
    };
  }, [cameraOpen]);

  // ── Power-up / security alerts while the camera is open ─────────────
  // The notification list lives behind the camera, so new power-up and security alerts are
  // repeated here for 10 s (the sound is played when the notification is added).
  const [cameraAlert, setCameraAlert] = useState<GameNotification | null>(null);
  const seenAlertIdsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!cameraOpen) {
      seenAlertIdsRef.current = null;
      setCameraAlert(null);
      return;
    }
    // Opening the camera: anything already in the list is old news
    if (!seenAlertIdsRef.current) {
      seenAlertIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }
    const seen = seenAlertIdsRef.current;
    const fresh = notifications.find((n) => !seen.has(n.id) && (n.type === 'powerup' || n.type === 'security'));
    notifications.forEach((n) => seen.add(n.id));
    if (fresh) setCameraAlert(fresh);
  }, [cameraOpen, notifications]);
  useEffect(() => {
    if (!cameraAlert) return;
    const timer = setTimeout(() => setCameraAlert(null), CAMERA_ALERT_MS);
    return () => clearTimeout(timer);
  }, [cameraAlert]);

  if (!cameraOpen) return null;

  const isSecurity = subject?.kind === 'security';
  const cameraRunning = phase !== 'starting' && phase !== 'blocked' && phase !== 'error';
  // Searching status: only problems that stop the search are named (never whether something is near)
  const searchStatus = practice
    ? 'Starting practice…'
    : geo.error
    ? 'Location is off · turn it on to search'
    : geo.latitude === null
    ? 'Waiting for GPS…'
    : !socketConnected
    ? 'Offline · reconnecting…'
    : (geo.accuracy ?? 0) > 40
    ? 'Weak GPS · move into the open'
    : 'Scanning · keep the camera open as you walk';
  const hint =
    phase === 'starting'
      ? 'Starting camera…'
      : phase === 'searching'
      ? searchStatus
      : phase === 'locating'
      ? guide && guide.signal > 0.8
        ? 'Signal locked. Hold steady…'
        : 'Look around slowly · the signal gets stronger as you face it'
      : phase === 'placed' && subject
      ? isSecurity
        ? subject.question
          ? 'Tap the scanner to answer the security question'
          : 'Tap the scanner to check in'
        : `Tap the ${subject.name} to unlock it`
      : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col select-none overflow-hidden bg-mirage-bg">
      {debugEnabled && (
        <div className="absolute top-24 left-4 right-4 z-40 pointer-events-none p-2 rounded-lg bg-black/80 text-[10px] leading-relaxed text-lime-300 font-mono break-all">
          <div>phase={phase} subject={subject?.name ?? '-'} candidate={candidate?.name ?? '-'}</div>
          <div>
            gps={geo.latitude?.toFixed(6) ?? '-'},{geo.longitude?.toFixed(6) ?? '-'} ±{Math.round(geo.accuracy ?? 0)}m age=
            {geo.timestamp ? Math.round((Date.now() - geo.timestamp) / 1000) + 's' : '-'} {geo.error ? `err=${geo.error}` : ''}
          </div>
          <div>socket={socketConnected ? 'up' : 'DOWN'}</div>
          <div>
            last check:{' '}
            {lastNearbyCheck
              ? `${Math.round((Date.now() - lastNearbyCheck.at) / 1000)}s ago → ${
                  lastNearbyCheck.error ? 'ERROR/timeout' : lastNearbyCheck.found ?? 'nothing in range'
                }`
              : 'none yet'}
          </div>
          {nearestDev && (
            <div>
              nearest (test mode): {nearestDev.name} {nearestDev.distance} m (radius {nearestDev.radius} m)
            </div>
          )}
          {debugLines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}

      {/* Camera feed + 3D layer */}
      <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
      <div ref={sceneRef} className="absolute inset-0" />

      {/* Viewfinder corners */}
      {cameraRunning && phase !== 'success' && <Viewfinder locked={phase === 'placed' || phase === 'question'} />}

      {/* Something is in range but hidden around the player: no direction given, just the alert */}
      {phase === 'locating' && <NearbyAlert lowered={!!cameraAlert} />}

      {/* Top HUD */}
      <div className="absolute top-0 left-0 right-0 z-20 bg-ink-deep/90 border-b border-mirage-border">
        {isSecurity && <div className="hazard h-1.5" aria-hidden="true" />}
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  isSecurity ? 'bg-alarm-bright' : 'bg-mirage-success'
                }`}
              />
              <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${isSecurity ? 'bg-alarm' : 'bg-mirage-success'}`} />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-[0.25em] text-mirage-text">
                {isSecurity ? 'SECURITY CHECKPOINT' : practice ? 'PRACTICE RUN · NO POINTS' : 'OPTICAL SCAN'}
              </div>
              <div className="font-display text-lg leading-tight uppercase truncate">{subject ? subject.name : 'Camera'}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {subject?.badge}
            <button
              onClick={exit}
              aria-label="Close camera"
              className="w-11 h-11 flex items-center justify-center border border-mirage-border text-mirage-text hover:border-paper"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* New power-up / security scan: shown over the camera for 10 s, tap to dismiss */}
      {cameraAlert && <CameraAlert alert={cameraAlert} onDismiss={() => setCameraAlert(null)} />}

      {/* Camera blocked or unavailable */}
      {(phase === 'blocked' || phase === 'error') && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 pt-20 pb-6">
          <div className="paper relative w-full max-w-xs p-5 pt-6 space-y-4 -rotate-1">
            <span className="tape" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-alarm" />
              <span className="label !tracking-[0.2em] font-bold">CAMERA OFFLINE</span>
            </div>
            {phase === 'blocked' ? (
              <div className="space-y-2" role="alert">
                <div className="p-2.5 bg-alarm text-[#FFF6EC] text-[12px] font-bold leading-snug">
                  Camera access is blocked. Objects can only be found with the camera, so please allow it.
                </div>
                <PermissionHowTo tone="paper" />
              </div>
            ) : (
              <p className="font-type text-[14px] leading-snug text-ink-muted">
                {window.isSecureContext
                  ? 'The camera could not start on this device. Close other apps using the camera and try again.'
                  : 'The camera only works over a secure (https://) connection.'}
              </p>
            )}
            <div className="flex gap-2 pt-1">
              <button onClick={exit} className="btn flex-1 border border-ink text-ink">
                Close
              </button>
              <button
                onClick={() => {
                  primeOrientationPermission(); // iPhone: motion prompt only works inside a tap
                  void start();
                }}
                className="btn btn-ink flex-1"
              >
                <Camera className="w-4 h-4" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status, with Exit and a backup button for tapping */}
      {hint && (
        <div className="absolute bottom-0 left-0 right-0 z-20 p-4 pb-6 space-y-2 bg-gradient-to-t from-black/80 to-transparent">
          <div
            key={hint}
            className="animate-fade-in bg-ink-deep/90 border border-mirage-border px-3 py-3 text-center text-[11px] font-bold tracking-[0.15em] uppercase text-mirage-text pointer-events-none"
          >
            {phase !== 'placed' && <Scan className="w-4 h-4 inline mr-1.5 text-mirage-accent animate-pulse" />}
            {phase === 'placed' && <Crosshair className="w-4 h-4 inline mr-1.5 text-mirage-accent" />}
            {hint}
            {phase === 'locating' && guide && <SignalMeter guide={guide} />}
          </div>

          <div className="flex gap-2">
            <button onClick={exit} className="btn btn-ghost flex-1 bg-ink-deep/80">
              <LogOut className="w-4 h-4" />
              Exit
            </button>
            {phase === 'placed' && subject && (
              <button onClick={openQuestion} className={`btn flex-1 ${isSecurity ? 'btn-alarm' : 'btn-paper'}`}>
                {isSecurity ? <ShieldCheck className="w-4 h-4" /> : <HelpCircle className="w-4 h-4" />}
                {isSecurity && !subject.question ? 'Check in' : 'Question'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Question / check-in, and result */}
      {(phase === 'question' || phase === 'success') && subject && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
          <div
            className={`animate-scale-in paper relative w-full max-w-sm p-5 space-y-4 border-t-[6px] ${
              isSecurity ? 'border-alarm' : subject.target?.rarity === 'rare' ? 'border-loot' : 'border-ink'
            }`}
          >
            {phase === 'success' && success ? (
              <div className="text-center py-2 space-y-4">
                <div className={`${success.newClueHint ? 'h-16' : 'h-24'} flex items-center justify-center`}>
                  <span className="stamp animate-stamp text-[40px] text-alarm">
                    {isSecurity ? 'CLEARED' : subject.kind === 'practice' ? 'NICE' : 'SECURED'}
                  </span>
                </div>
                <div>
                  <h2 className="font-display text-[28px] leading-none uppercase">{success.title}</h2>
                  <div className="text-sm font-bold tracking-[0.1em] text-alarm-dark mt-2">{success.subtitle}</div>
                </div>
                {success.note && <p className="font-type text-[14px] leading-snug text-ink-muted">{success.note}</p>}

                {/* The clue this find unlocked: where to go next */}
                {success.newClueHint && (
                  <div className="text-left border-2 border-ink bg-white/50 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.2em] text-alarm-dark">
                      <ScrollText className="w-3.5 h-3.5" />
                      YOUR NEXT CLUE
                    </div>
                    <p className="font-type text-[15px] leading-snug text-ink">“{success.newClueHint}”</p>
                    <p className="text-[11px] text-ink-muted">Saved to the Clues tab, so you can read it again any time.</p>
                  </div>
                )}

                {subject.kind === 'practice' ? (
                  <button onClick={exit} className="btn btn-ink w-full">
                    <span>Done</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button onClick={backToSearching} className="btn btn-ink w-full">
                    <span>{success.newClueHint ? 'Got it · keep searching' : 'Keep searching'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : subject.question === null ? (
              // Security check-in without a question: verifying, or an error to retry
              <div className="text-center py-2 space-y-4">
                <ShieldCheck className={`w-12 h-12 mx-auto text-alarm ${submitting ? 'animate-pulse' : ''}`} />
                <h3 className="font-display text-2xl uppercase leading-tight">
                  {submitting ? 'Verifying your location…' : 'Check-in failed'}
                </h3>
                {answerError && (
                  <div className="p-2.5 border-2 border-alarm text-alarm-dark text-[11px] font-bold flex items-center gap-2 text-left">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{answerError}</span>
                  </div>
                )}
                {!submitting && (
                  <div className="flex gap-2">
                    <button type="button" onClick={closeQuestion} className="btn flex-1 border border-ink text-ink">
                      Back
                    </button>
                    <button type="button" onClick={() => void submit('')} className="btn btn-alarm flex-1">
                      Try again
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`label !tracking-[0.2em] font-bold ${isSecurity ? '!text-alarm' : ''}`}>
                      {isSecurity ? 'SECURITY VERIFICATION' : 'CIPHER'}
                    </div>
                    <h3 className="font-display text-2xl uppercase leading-tight">{subject.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={closeQuestion}
                    aria-label="Back"
                    className="w-11 h-11 shrink-0 flex items-center justify-center bg-ink text-paper"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="font-type text-[17px] leading-[1.35] text-ink border-y border-dashed border-paper-line py-3">
                  {subject.question}
                </p>

                <input
                  type="text"
                  value={userAnswer}
                  onChange={(e) => setUserAnswer(e.target.value)}
                  placeholder="Type your answer..."
                  aria-label="Your answer"
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="off"
                  className="w-full px-3.5 py-3 bg-white/60 border-2 border-ink text-[15px] text-ink font-bold placeholder:text-ink-muted placeholder:font-normal focus:outline-none focus:bg-white"
                />

                {answerError && (
                  <div className="p-2.5 border-2 border-alarm text-alarm-dark text-[11px] font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{answerError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !userAnswer.trim()}
                  className={`btn w-full ${isSecurity ? 'btn-alarm' : 'btn-ink'}`}
                >
                  {submitting ? 'Verifying…' : isSecurity ? 'Submit & check in' : 'Unlock & collect'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Pulsing "something is nearby" alert in the middle of the camera view (no direction). */
function NearbyAlert({ lowered }: { lowered: boolean }) {
  return (
    // Upper part of the screen, so the centre stays clear for the glow and the object itself.
    // Moves down while a power-up / security alert sits under the top bar.
    <div className={`absolute ${lowered ? 'top-56' : 'top-28'} left-0 right-0 z-10 flex justify-center pointer-events-none`}>
      <div className="flex flex-col items-center gap-2 animate-pulse">
        <div className="w-16 h-16 bg-ink-deep/70 border-2 border-alarm-bright flex items-center justify-center">
          <Radar className="w-9 h-9 text-mirage-accent" />
        </div>
        <span className="text-[12px] font-bold tracking-[0.2em] uppercase text-white bg-ink-deep/70 px-2.5 py-1">
          Something is nearby
        </span>
      </div>
    </div>
  );
}

/** Power-up or security scan announcement over the camera view. */
function CameraAlert({ alert, onDismiss }: { alert: GameNotification; onDismiss: () => void }) {
  const security = alert.type === 'security';
  const Icon = security ? Siren : Zap;
  return (
    <button
      type="button"
      onClick={onDismiss}
      role="alert"
      className={`absolute top-[76px] left-3 right-3 z-30 text-left flex items-start gap-3 p-3 border-2 shadow-lg animate-scale-in ${
        security ? 'bg-alarm border-alarm-bright text-[#FFF6EC]' : 'bg-ink-deep/95 border-hot text-mirage-text'
      }`}
    >
      <Icon className={`w-6 h-6 shrink-0 mt-0.5 ${security ? 'text-[#FFF6EC] animate-pulse' : 'text-hot'}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-bold tracking-[0.15em] uppercase">{alert.title}</span>
        <span className="block text-[11px] leading-snug mt-0.5 opacity-90">{alert.message}</span>
      </span>
      <X className="w-4 h-4 shrink-0 opacity-70" />
    </button>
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
          className={`w-2 transition-colors ${i <= bars ? 'bg-alarm-bright' : 'bg-white/20'}`}
          style={{ height: `${4 + i * 2.5}px` }}
        />
      ))}
    </div>
  );
}

/** Four corner brackets in the middle of the camera view; they tighten and turn red on lock. */
function Viewfinder({ locked }: { locked: boolean }) {
  const color = locked ? 'border-alarm-bright' : 'border-white/70';
  const size = locked ? 'w-56 h-56' : 'w-64 h-64';
  const corner = `absolute w-8 h-8 ${color}`;
  return (
    <div className="absolute inset-0 z-[5] flex items-center justify-center pointer-events-none">
      <div className={`relative transition-all duration-300 ${size}`}>
        <span className={`${corner} top-0 left-0 border-t-[3px] border-l-[3px]`} />
        <span className={`${corner} top-0 right-0 border-t-[3px] border-r-[3px]`} />
        <span className={`${corner} bottom-0 left-0 border-b-[3px] border-l-[3px]`} />
        <span className={`${corner} bottom-0 right-0 border-b-[3px] border-r-[3px]`} />
        {locked && (
          <span className="absolute -top-7 left-0 bg-alarm text-[#FFF6EC] text-[10px] font-bold tracking-[0.2em] px-2 py-0.5">
            TARGET ACQUIRED
          </span>
        )}
      </div>
    </div>
  );
}
