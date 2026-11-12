import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Sparkles, Navigation, AlertTriangle, Eye } from 'lucide-react';
import { HeistTarget } from '@mirage/shared';

interface ARScannerProps {
  target: HeistTarget | null;
  isInGeofence: boolean;
  distanceMeters: number | null;
  onModelClick: () => void;
  onToggleSimulateInRange?: () => void;
  isSimulated?: boolean;
}

export const ARScanner: React.FC<ARScannerProps> = ({
  target,
  isInGeofence,
  distanceMeters,
  onModelClick,
  onToggleSimulateInRange,
  isSimulated = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loadingModel, setLoadingModel] = useState<boolean>(true);

  useEffect(() => {
    if (!containerRef.current || !target) return;
    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    // 1. Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d14);

    // 2. Camera
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 1.1);

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 2.5;
    controls.minDistance = 0.3;
    controls.target.set(0, 0.1, 0);

    // 5. Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0x00e5ff, 2.8);
    keyLight.position.set(2, 3, 2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xff0055, 1.8);
    rimLight.position.set(-2, 1, -2);
    scene.add(rimLight);

    // Ground Grid
    const grid = new THREE.GridHelper(1.8, 18, 0x00e5ff, 0x1f293d);
    grid.position.y = -0.01;
    scene.add(grid);

    // 6. 3D Model Loading
    let loadedObject: THREE.Object3D | null = null;
    const loader = new GLTFLoader();
    const modelUrl = target.model?.path || '/models/common/monster_energy_drink.glb';

    setLoadingModel(true);
    loader.load(
      modelUrl,
      (gltf) => {
        const model = gltf.scene;
        const bbox = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        bbox.getSize(size);
        const targetWidth = 0.42; // standard 42cm scale
        const baseScale = target.model?.scale || 1.0;
        const scale = (targetWidth / (size.x || 1)) * baseScale;
        model.scale.set(scale, scale, scale);

        // Center bottom to y = 0
        bbox.setFromObject(model);
        model.position.y = -bbox.min.y;

        scene.add(model);
        loadedObject = model;
        setLoadingModel(false);
      },
      undefined,
      (err) => {
        console.warn('Fallback: standard geometry fallback', err);
        const geom = new THREE.BoxGeometry(0.3, 0.3, 0.3);
        const mat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, wireframe: true });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.y = 0.15;
        scene.add(mesh);
        loadedObject = mesh;
        setLoadingModel(false);
      }
    );

    // 7. Raycasting for direct tap on 3D model
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handleCanvasClick = (e: MouseEvent | TouchEvent) => {
      if (!isInGeofence) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      if (loadedObject) {
        const intersects = raycaster.intersectObject(loadedObject, true);
        if (intersects.length > 0) {
          onModelClick();
        }
      }
    };

    renderer.domElement.addEventListener('click', handleCanvasClick);

    // 8. Animation Loop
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
  }, [target?.id, isInGeofence]);

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-between bg-heist-bg overflow-hidden font-mono select-none">
      {/* Top HUD Bar */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between glass-panel p-3 rounded-xl border border-heist-border shadow-lg">
        <div className="flex items-center space-x-2">
          <div className={`w-2.5 h-2.5 rounded-full ${isInGeofence ? 'bg-heist-neon animate-pulse' : 'bg-heist-danger'}`} />
          <span className="text-[11px] font-bold tracking-wider uppercase text-slate-100">
            {isInGeofence ? 'IN RANGE • AR RELIC DETECTED' : 'SCANNING • PROCEED TO SECTOR'}
          </span>
        </div>

        {distanceMeters !== null && (
          <span className={`text-xs font-bold ${isInGeofence ? 'text-heist-neon' : 'text-heist-accent'}`}>
            {distanceMeters}m
          </span>
        )}
      </div>

      {/* 3D WebGL Canvas */}
      <div ref={containerRef} className="w-full flex-1 relative min-h-[360px] cursor-pointer">
        {loadingModel && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-heist-bg/90 z-10 space-y-2">
            <Box className="w-8 h-8 text-heist-accent animate-spin" />
            <span className="text-[10px] text-heist-accent uppercase tracking-wider">
              Rendering 3D Tactical Relic...
            </span>
          </div>
        )}

        {/* Central Tap Reticle Prompt (only when in geofence) */}
        {isInGeofence && !loadingModel && (
          <div
            onClick={onModelClick}
            className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-heist-surface/90 border border-heist-neon/60 text-[10px] text-heist-neon font-bold animate-bounce shadow-neon cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>TAP OBJECT TO DECRYPT</span>
          </div>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <div className="w-full p-4 z-20 glass-panel border-t border-heist-border flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-xs text-heist-textMuted">
          <span>Relic: <strong className="text-slate-100">{target?.model?.name || 'Unknown Artifact'}</strong></span>
          <span className="text-heist-neon font-black">+{target?.points || 100} PTS</span>
        </div>

        {isInGeofence ? (
          <button
            onClick={onModelClick}
            className="w-full py-3.5 px-4 rounded-xl font-black text-xs tracking-wider uppercase bg-heist-accent hover:bg-cyan-400 text-black flex items-center justify-center space-x-2 shadow-neon transition active:scale-[0.98]"
          >
            <Sparkles className="w-4 h-4 fill-black" />
            <span>TAP OBJECT TO SOLVE & CLAIM</span>
          </button>
        ) : (
          <div className="space-y-2">
            <div className="w-full py-2.5 px-3.5 rounded-xl bg-heist-danger/10 border border-heist-danger/40 flex items-center space-x-2 text-heist-danger text-[11px]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Travel closer to {target?.location || 'target location'} to unlock the AR scanner.</span>
            </div>

            {onToggleSimulateInRange && (
              <button
                onClick={onToggleSimulateInRange}
                className="w-full py-2 px-3 rounded-lg bg-heist-surface border border-heist-border text-[10px] text-slate-300 hover:text-heist-accent flex items-center justify-center space-x-1.5 transition"
              >
                <Navigation className="w-3 h-3" />
                <span>{isSimulated ? 'Exit Dev In-Range Mode' : 'Simulate In-Range GPS (Dev Testing)'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

