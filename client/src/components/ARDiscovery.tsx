import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  X,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ChevronRight,
  Crosshair,
  Lock,
  Eye,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { RarityBadge } from './ui/shared';

export function ARDiscovery() {
  const { arTarget: currentTarget, arOpen, closeAR, collectTarget } = useGame();

  const containerRef = useRef<HTMLDivElement>(null);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [isQuestionOpen, setIsQuestionOpen] = useState(false);
  const [userAnswer, setUserAnswer] = useState('');
  const [loadingAnswer, setLoadingAnswer] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [collectionSuccess, setCollectionSuccess] = useState<{
    points: number;
    message: string;
    clueNote: string;
  } | null>(null);

  useEffect(() => {
    if (!arOpen || !containerRef.current || !currentTarget) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    // 1. Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06080d);

    // 2. Camera
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100);
    camera.position.set(0, 0.4, 1.3);

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. Orbit Controls (touch rotate & pinch)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 2.5;
    controls.minDistance = 0.4;
    controls.target.set(0, 0.15, 0);

    // 5. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.8);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0x00e5ff, 3.2);
    keyLight.position.set(2, 4, 2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa855f7, 2.2);
    rimLight.position.set(-2, 1, -2);
    scene.add(rimLight);

    // Laser Ground Grid
    const grid = new THREE.GridHelper(2.0, 20, 0x00e5ff, 0x1e2740);
    grid.position.y = -0.01;
    scene.add(grid);

    // 6. 3D Model Loading
    let loadedObject: THREE.Object3D | null = null;
    const loader = new GLTFLoader();
    const modelUrl = currentTarget.model?.path || '/models/common/monster_energy_drink.glb';

    setModelLoaded(false);
    loader.load(
      modelUrl,
      (gltf) => {
        const model = gltf.scene;
        const bbox = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        bbox.getSize(size);
        const targetWidth = 0.5;
        const baseScale = currentTarget.model?.scale || 1.0;
        const scale = (targetWidth / (size.x || 1)) * baseScale;
        model.scale.set(scale, scale, scale);

        bbox.setFromObject(model);
        model.position.y = -bbox.min.y;

        scene.add(model);
        loadedObject = model;
        setModelLoaded(true);
      },
      undefined,
      () => {
        // Fallback wireframe hologram cube
        const geom = new THREE.BoxGeometry(0.35, 0.35, 0.35);
        const mat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, wireframe: true });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.y = 0.18;
        scene.add(mesh);
        loadedObject = mesh;
        setModelLoaded(true);
      }
    );

    // 7. Raycasting: Tap 3D Model to open question
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handleCanvasClick = (e: MouseEvent | TouchEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      if (loadedObject) {
        const intersects = raycaster.intersectObject(loadedObject, true);
        if (intersects.length > 0) {
          setIsQuestionOpen(true);
        }
      }
    };

    renderer.domElement.addEventListener('click', handleCanvasClick);

    // 8. Animation loop
    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (loadedObject) {
        loadedObject.rotation.y += 0.007; // gentle continuous rotation
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [arOpen, currentTarget]);

  if (!arOpen || !currentTarget) return null;

  const handleSubmitAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userAnswer.trim() || loadingAnswer) return;

    setLoadingAnswer(true);
    setAnswerError(null);

    const result = collectTarget(currentTarget.id, userAnswer.trim());
    setLoadingAnswer(false);

    if (result.success) {
      const solved = result.clueCompleted ? 'Clue marked as collected. ' : 'Bonus find! Your existing clues stay active. ';
      const next = result.newClueTarget
        ? 'A new clue has been added to your field intel.'
        : result.slotsFull
        ? 'Clue slots full (3 active). Solve a clue to unlock new leads.'
        : 'No further leads available right now.';
      setCollectionSuccess({
        points: result.points || currentTarget.points,
        message: result.message,
        clueNote: solved + next,
      });
    } else {
      setAnswerError(result.message);
    }
  };

  const handleFinishCollection = () => {
    setCollectionSuccess(null);
    setIsQuestionOpen(false);
    setUserAnswer('');
    closeAR();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#06080d] flex flex-col font-mono select-none overflow-hidden">
      {/* 1. TOP AR HUD */}
      <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between glass-strong p-3.5 rounded-2xl border border-mirage-border shadow-xl">
        <div className="flex items-center space-x-2.5">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>
          <div>
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-100 flex items-center gap-1.5">
              <span>OPTICAL AR LOCK</span>
            </div>
            <div className="text-[9px] text-mirage-textMuted truncate max-w-[160px]">
              {currentTarget.location}
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <RarityBadge rarity={currentTarget.rarity} showPoints={currentTarget.points} />
          <button
            onClick={closeAR}
            className="p-1.5 rounded-xl bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. WebGL 3D Viewport */}
      <div ref={containerRef} className="w-full h-full relative cursor-grab active:cursor-grabbing" />

      {/* Crosshair Overlay */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        <div className="relative w-48 h-48 border border-mirage-accent/30 rounded-full flex items-center justify-center animate-pulse-slow">
          <Crosshair className="w-8 h-8 text-mirage-accent/50" />
          <div className="absolute top-0 w-2 h-2 border-t-2 border-l-2 border-mirage-accent" />
          <div className="absolute bottom-0 right-0 w-2 h-2 border-b-2 border-r-2 border-mirage-accent" />
        </div>
      </div>

      {/* 3. BOTTOM ACTION BAR */}
      <div className="absolute bottom-6 left-4 right-4 z-20 space-y-2">
        <div className="glass-strong p-3 rounded-xl border border-mirage-border text-center text-xs text-mirage-textSecondary">
          <span className="text-mirage-accent font-bold">IN RANGE: </span>
          Tap the 3D {currentTarget.model?.name} to unlock the decryption cipher
        </div>

        <button
          onClick={() => setIsQuestionOpen(true)}
          className="w-full py-4 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-mirage-accent hover:bg-blue-600 text-white flex items-center justify-center space-x-2 shadow-glow transition active:scale-[0.98]"
        >
          <Sparkles className="w-4 h-4 fill-white" />
          <span>DECRYPT & COLLECT RELIC</span>
        </button>
      </div>

      {/* 4. DECRYPTION RIDDLE POPUP MODAL */}
      <AnimatePresence>
        {isQuestionOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-sm rounded-2xl glass-strong bg-mirage-surface border border-mirage-border shadow-2xl p-6 overflow-hidden space-y-4"
            >
              {/* SUCCESS STATE */}
              {collectionSuccess ? (
                <div className="text-center py-4 space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-emerald-400 shadow-glow">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>

                  <div>
                    <h2 className="text-xl font-display font-black text-slate-100">
                      OBJECT SECURED!
                    </h2>
                    <div className="text-sm font-bold text-emerald-400 mt-1">
                      +{collectionSuccess.points} POINTS CREDITED
                    </div>
                  </div>

                  <p className="text-xs text-mirage-textSecondary leading-relaxed">
                    {collectionSuccess.message} {collectionSuccess.clueNote}
                  </p>

                  <button
                    onClick={handleFinishCollection}
                    className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-emerald-500 hover:bg-emerald-600 text-black flex items-center justify-center space-x-1.5 shadow-glow transition"
                  >
                    <span>RETURN TO HEADQUARTERS</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                /* QUESTION CHALLENGE STATE */
                <form onSubmit={handleSubmitAnswer} className="space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[10px] text-mirage-accent font-bold uppercase tracking-wider flex items-center gap-1">
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>CIPHER VERIFICATION</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-100 mt-0.5">
                        {currentTarget.model?.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsQuestionOpen(false)}
                      className="p-1 rounded-lg bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Riddle Card */}
                  <div className="p-3.5 rounded-xl bg-mirage-bgAlt border border-mirage-border space-y-1">
                    <span className="text-[10px] text-mirage-textMuted uppercase">
                      Decryption Question:
                    </span>
                    <p className="text-xs text-slate-200 font-semibold italic leading-relaxed">
                      "{currentTarget.question}"
                    </p>
                  </div>

                  {/* Input Field */}
                  <div>
                    <label className="block text-[10px] font-semibold text-mirage-textMuted uppercase mb-1">
                      Enter Decryption Passcode / Answer:
                    </label>
                    <input
                      type="text"
                      value={userAnswer}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      placeholder="Type your answer..."
                      required
                      autoFocus
                      className="w-full px-3.5 py-3 rounded-xl bg-mirage-bg border border-mirage-border text-xs text-slate-100 font-bold focus:outline-none focus:border-mirage-accent"
                    />
                  </div>

                  {answerError && (
                    <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-400 text-[11px] flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{answerError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loadingAnswer}
                    className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-mirage-accent hover:bg-blue-600 text-white shadow-glow transition active:scale-[0.98] disabled:opacity-50"
                  >
                    {loadingAnswer ? 'VERIFYING CIPHER...' : 'CONFIRM ANSWER'}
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

