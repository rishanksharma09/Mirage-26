import * as THREE from 'three';
import { loadModel, addLights, rayHitsObject } from './modelUtils';

/**
 * Live camera view with a 3D layer on top. It opens empty (the player is searching);
 * when they are in range of something, `show()` materialises its model in front of them.
 * No arrows or hints: until something is in range, it is just the camera feed.
 */

export interface CameraScene {
  /** Load a model and materialise it in front of the camera (replaces any shown model). */
  show: (modelPath: string | undefined, modelScale?: number) => Promise<void>;
  /** Remove the shown model (back to searching). */
  clear: () => void;
  /** Stop the camera and release everything. */
  dispose: () => void;
}

const OBJECT_POS = new THREE.Vector3(0, -0.35, -1.6);
const REVEAL_ANIM_MS = 900;

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export async function startCameraScene(opts: {
  container: HTMLElement;
  video: HTMLVideoElement;
  onModelTapped: () => void;
  isTapBlocked: () => boolean;
  onDebug?: (message: string) => void;
}): Promise<CameraScene> {
  // Throws NotAllowedError / SecurityError when the camera is blocked
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
  opts.video.srcObject = stream;
  await opts.video.play().catch(() => {});

  const { container } = opts;
  const scene = new THREE.Scene();
  // Roughly a phone's back-camera field of view, so the object's size looks plausible
  const camera = new THREE.PerspectiveCamera(62, container.clientWidth / container.clientHeight, 0.05, 50);
  camera.lookAt(0, -0.2, -1.6);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  addLights(scene);

  // Soft contact shadow + glow ring under the object
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })
  );
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.34, 0.4, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  shadow.position.set(OBJECT_POS.x, OBJECT_POS.y + 0.005, OBJECT_POS.z);
  halo.position.set(OBJECT_POS.x, OBJECT_POS.y + 0.01, OBJECT_POS.z);
  shadow.visible = halo.visible = false;
  scene.add(shadow, halo);

  let model: THREE.Object3D | null = null;
  let ringScale = 1;
  let revealStart = 0;
  let showToken = 0; // ignores a model that finishes loading after it was cleared/replaced

  const clear = () => {
    showToken++;
    if (model) scene.remove(model);
    model = null;
    shadow.visible = halo.visible = false;
  };

  const show = async (modelPath: string | undefined, modelScale = 1) => {
    clear();
    const token = showToken;
    const loaded = await loadModel(modelPath, 0.55, modelScale);
    if (token !== showToken) return;
    model = loaded;
    model.position.copy(OBJECT_POS);
    model.scale.setScalar(0.001);
    scene.add(model);
    // Bigger models get a proportionally bigger shadow and glow ring
    ringScale = Math.max(1, modelScale);
    shadow.scale.setScalar(ringScale);
    shadow.visible = halo.visible = true;
    revealStart = performance.now();
    opts.onDebug?.('object revealed');
  };

  // ── Taps on the object ───────────────────────────────────────────────
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt = { x: 0, y: 0 };
  const onDown = (e: PointerEvent) => (downAt = { x: e.clientX, y: e.clientY });
  const onUp = (e: PointerEvent) => {
    if (!model || opts.isTapBlocked()) return;
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 10) return; // a drag, not a tap
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    if (rayHitsObject(raycaster.ray, model, 1.6, 0.25)) opts.onModelTapped();
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  // ── Frame loop ───────────────────────────────────────────────────────
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    const now = performance.now();
    if (model) {
      // Materialise: scale up with a slight overshoot, glow ring expands and fades
      const p = Math.min(1, (now - revealStart) / REVEAL_ANIM_MS);
      model.scale.setScalar(Math.max(0.001, easeOutBack(p)));
      const ring = halo.material as THREE.MeshBasicMaterial;
      halo.scale.setScalar(ringScale * (p < 1 ? 1 + p * 1.5 : 1));
      ring.opacity = p < 1 ? 0.8 * (1 - p) : 0.25 + 0.1 * Math.sin(now / 300);
      model.rotation.y += dt * 0.5;
      model.position.y = OBJECT_POS.y + 0.03 + Math.sin(now / 650) * 0.02; // gentle hover
    }
    renderer.render(scene, camera);
  });

  const onResize = () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener('resize', onResize);

  return {
    show,
    clear,
    dispose: () => {
      showToken++;
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.dispose();
      renderer.domElement.remove();
      stream.getTracks().forEach((t) => t.stop());
      opts.video.srcObject = null;
    },
  };
}
