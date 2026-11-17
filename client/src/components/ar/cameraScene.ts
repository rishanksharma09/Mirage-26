import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadModel, addLights, rayHitsObject } from './modelUtils';

/**
 * Camera view used to find objects on every phone (Android and iPhone alike).
 *
 *  - With the phone's motion sensors ("gyro mode"): the object is hidden somewhere AROUND
 *    the player, slightly below eye level. The player turns to search for it, guided by an
 *    arrow + signal meter; when they hold it in view it materialises and stays fixed in
 *    that direction as they turn (3 degrees of freedom: rotation is tracked, walking is not).
 *  - Without motion sensors: a short scan, then the object materialises in front.
 *  - Without a camera (video = null): plain 3D viewer, drag to spin.
 */

export type CameraPhase = 'scanning' | 'placed';

/** Search guidance while the object is hidden. */
export interface ScanGuide {
  /** Degrees to turn: negative = left, positive = right. */
  turn: number;
  /** Degrees to tilt: positive = up, negative = down. */
  tilt: number;
  /** 0..1, how closely the phone points at the object. */
  signal: number;
}

/**
 * Asks for motion-sensor access. iPhone requires this, and only from inside a tap handler,
 * so call it first thing in the button's click handler. Android needs no prompt.
 */
export async function requestOrientationPermission(): Promise<boolean> {
  const DOE = (window as any).DeviceOrientationEvent;
  if (!DOE) return false;
  if (typeof DOE.requestPermission === 'function') {
    try {
      return (await DOE.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}

// Device orientation (degrees) → camera rotation, the standard W3C conversion.
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const TO_CAMERA = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -90° about X
const euler = new THREE.Euler();
const screenTurn = new THREE.Quaternion();
function orientationToQuaternion(out: THREE.Quaternion, alpha: number, beta: number, gamma: number, screenAngle: number) {
  const d = THREE.MathUtils.degToRad;
  euler.set(d(beta), d(alpha), -d(gamma), 'YXZ');
  out.setFromEuler(euler);
  out.multiply(TO_CAMERA);
  out.multiply(screenTurn.setFromAxisAngle(Z_AXIS, -d(screenAngle)));
}

const OBJECT_DISTANCE = 2.2; // metres from the player
const OBJECT_HEIGHT = -1.0; // below eye level, as if near the ground
const REVEAL_ANGLE = 16; // degrees: how centred it must be to materialise
const REVEAL_HOLD_MS = 600;
const REVEAL_ANIM_MS = 900;
const NO_SENSOR_SCAN_MS = 1800;

const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export async function startCameraScene(opts: {
  container: HTMLElement;
  video: HTMLVideoElement | null; // null = plain 3D viewer without camera
  modelPath?: string;
  modelScale?: number;
  /** Use the motion sensors (only if permission was granted). */
  useOrientation?: boolean;
  onModelTapped: () => void;
  isTapBlocked: () => boolean;
  onPhase?: (phase: CameraPhase) => void;
  /** Search guidance while hidden; null once the object has appeared. */
  onGuide?: (guide: ScanGuide | null) => void;
  onDebug?: (message: string) => void;
}): Promise<() => void> {
  let stream: MediaStream | null = null;
  if (opts.video) {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    opts.video.srcObject = stream;
    await opts.video.play().catch(() => {});
  }

  const { container } = opts;
  const scene = new THREE.Scene();
  if (!stream) scene.background = new THREE.Color(0x121110);
  // Roughly a phone's back-camera field of view, so the object's size looks plausible
  const camera = new THREE.PerspectiveCamera(stream ? 62 : 50, container.clientWidth / container.clientHeight, 0.05, 50);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  addLights(scene);

  const model = await loadModel(opts.modelPath, stream ? 0.55 : 0.5, opts.modelScale ?? 1);
  scene.add(model);

  // Soft contact shadow + glow ring under the object
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })
  );
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.34, 0.4, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
  );
  scene.add(shadow, halo);
  // Bigger models get a proportionally bigger shadow and glow ring
  const ringScale = Math.max(1, opts.modelScale ?? 1);
  shadow.scale.setScalar(ringScale);
  halo.scale.setScalar(ringScale);

  // ── Mode setup ───────────────────────────────────────────────────────
  const viewerMode = !stream;
  const controls = viewerMode ? new OrbitControls(camera, renderer.domElement) : null;
  if (controls) {
    camera.position.set(0, 0.35, 1.3);
    controls.enableDamping = true;
    controls.target.set(0, 0.2, 0);
    controls.minDistance = 0.5;
    controls.maxDistance = 2.5;
    shadow.visible = false;
  }

  // Motion sensors
  const deviceQuat = new THREE.Quaternion();
  let haveOrientation = false;
  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const angle = (screen.orientation?.angle ?? (window as any).orientation ?? 0) as number;
    orientationToQuaternion(deviceQuat, e.alpha, e.beta, e.gamma, angle);
    haveOrientation = true;
  };
  if (stream && opts.useOrientation) window.addEventListener('deviceorientation', onOrientation);

  let gyroMode = false;
  let staticFallback = false; // sensors never answered: object fixed in front, ignore late sensor data
  let spawned = viewerMode;
  let revealed = viewerMode;
  let revealStart = 0;
  let alignedSince: number | null = null;
  const startedAt = performance.now();
  const objectPos = new THREE.Vector3();

  const placeAt = (pos: THREE.Vector3) => {
    objectPos.copy(pos);
    model.position.copy(pos);
    shadow.position.set(pos.x, pos.y + 0.005, pos.z);
    halo.position.set(pos.x, pos.y + 0.01, pos.z);
  };

  const reveal = () => {
    if (revealed) return;
    revealed = true;
    revealStart = performance.now();
    opts.onGuide?.(null);
    opts.onPhase?.('placed');
    opts.onDebug?.(gyroMode ? 'object found and revealed' : 'object revealed (no motion sensors)');
  };

  if (viewerMode) {
    placeAt(new THREE.Vector3(0, 0, 0));
  } else {
    model.scale.setScalar(0); // hidden until revealed
    opts.onPhase?.('scanning');
  }

  /** Spawn the object somewhere around the player (not straight ahead), once sensors work. */
  const spawnAround = () => {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const offsetDeg = (55 + Math.random() * 65) * (Math.random() < 0.5 ? -1 : 1); // 55°–120° left or right
    forward.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(offsetDeg));
    placeAt(forward.multiplyScalar(OBJECT_DISTANCE).setY(OBJECT_HEIGHT));
    spawned = true;
    opts.onDebug?.(`gyro mode: object hidden ${Math.round(Math.abs(offsetDeg))}° to your ${offsetDeg < 0 ? 'right' : 'left'}`);
  };

  // ── Taps (only once revealed) ────────────────────────────────────────
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt = { x: 0, y: 0 };
  const onDown = (e: PointerEvent) => (downAt = { x: e.clientX, y: e.clientY });
  const onUp = (e: PointerEvent) => {
    if (!revealed || opts.isTapBlocked()) return;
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
  const camForward = new THREE.Vector3();
  const toObject = new THREE.Vector3();
  let lastGuideAt = 0;

  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    const now = performance.now();

    if (!viewerMode) {
      if (haveOrientation && !staticFallback) {
        camera.quaternion.copy(deviceQuat);
        if (!gyroMode) gyroMode = true;
      }

      if (!spawned) {
        if (gyroMode) spawnAround();
        // No sensor data (denied / desktop): fall back to a short scan, then in front
        else if (now - startedAt > NO_SENSOR_SCAN_MS) {
          placeAt(new THREE.Vector3(0, -0.35, -1.6));
          camera.lookAt(0, -0.2, -1.6);
          staticFallback = true;
          spawned = true;
          reveal();
        }
      }

      if (spawned && gyroMode) {
        camera.getWorldDirection(camForward);
        toObject.copy(objectPos).setY(objectPos.y + 0.25).normalize();
        const angle = THREE.MathUtils.radToDeg(camForward.angleTo(toObject));

        if (!revealed) {
          // Guidance: which way to turn, and how strong the "signal" is
          if (now - lastGuideAt > 120) {
            lastGuideAt = now;
            const h1 = Math.atan2(camForward.x, -camForward.z);
            const h2 = Math.atan2(toObject.x, -toObject.z);
            let turn = THREE.MathUtils.radToDeg(h2 - h1);
            turn = ((turn + 540) % 360) - 180;
            const tilt = THREE.MathUtils.radToDeg(Math.asin(toObject.y) - Math.asin(camForward.y));
            opts.onGuide?.({ turn, tilt, signal: Math.max(0, 1 - angle / 120) });
          }
          // A faint shimmer where it hides, stronger as the phone points closer
          (halo.material as THREE.MeshBasicMaterial).opacity = angle < 45 ? (1 - angle / 45) * 0.6 * (0.6 + 0.4 * Math.sin(now / 150)) : 0;
          if (angle < REVEAL_ANGLE) {
            alignedSince ??= now;
            if (now - alignedSince > REVEAL_HOLD_MS) reveal();
          } else {
            alignedSince = null;
          }
        }
      }
    }

    if (revealed) {
      // Materialise: scale up with a slight overshoot, glow ring expands and fades
      const p = Math.min(1, (now - revealStart) / REVEAL_ANIM_MS);
      if (!viewerMode) {
        model.scale.setScalar(Math.max(0.001, easeOutBack(p)));
        const ring = halo.material as THREE.MeshBasicMaterial;
        halo.scale.setScalar(ringScale * (1 + p * 1.5));
        ring.opacity = p < 1 ? 0.8 * (1 - p) : 0.25 + 0.1 * Math.sin(now / 300);
        if (p >= 1) halo.scale.setScalar(ringScale);
      }
      model.rotation.y += dt * 0.5;
      if (!viewerMode) model.position.y = objectPos.y + 0.03 + Math.sin(now / 650) * 0.02; // gentle hover
    }

    shadow.visible = revealed && !viewerMode;
    controls?.update();
    renderer.render(scene, camera);
  });

  const onResize = () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  };
  window.addEventListener('resize', onResize);

  return () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('deviceorientation', onOrientation);
    renderer.domElement.removeEventListener('pointerdown', onDown);
    renderer.domElement.removeEventListener('pointerup', onUp);
    controls?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    stream?.getTracks().forEach((t) => t.stop());
    if (opts.video) opts.video.srcObject = null;
  };
}
