import * as THREE from 'three';
import { loadModel, addLights, rayHitsObject } from './modelUtils';

/**
 * Live camera view with a 3D layer on top. It opens empty (the player is searching).
 * When they are in range of something, `show()` hides its model somewhere AROUND them:
 *
 *  - With the phone's motion sensors ("gyro mode"): the object sits slightly below eye level
 *    55–120° to one side. A "Something is nearby" alert + signal meter guide the player to turn to it; when they
 *    hold it in view it materialises and stays fixed in that direction as they turn
 *    (3 degrees of freedom: rotation is tracked, walking is not).
 *  - Without motion sensors: a short scan, then the object materialises in front.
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

export interface CameraScene {
  /** Load a model and hide it around the player (replaces any shown model). */
  show: (modelPath: string | undefined, modelScale?: number) => Promise<void>;
  /** Remove the model (back to searching). */
  clear: () => void;
  /** Stop the camera and release everything. */
  dispose: () => void;
}

/**
 * Asks for motion-sensor access. iPhone requires this, and only from inside a tap handler.
 * Android needs no prompt.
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

let orientationPermission: Promise<boolean> | null = null;
/**
 * Call synchronously inside the tap that opens the camera (iPhone only shows the motion
 * prompt from a tap). The camera picks up the answer when it starts.
 */
export function primeOrientationPermission() {
  orientationPermission = requestOrientationPermission();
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
const STATIC_POS = new THREE.Vector3(0, -0.35, -1.6); // no sensors: straight ahead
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
  video: HTMLVideoElement;
  onModelTapped: () => void;
  isTapBlocked: () => boolean;
  /** 'scanning' while the shown object is still hidden, 'placed' once it materialises. */
  onPhase?: (phase: CameraPhase) => void;
  /** Search guidance while hidden; null once it has appeared or been cleared. */
  onGuide?: (guide: ScanGuide | null) => void;
  onDebug?: (message: string) => void;
}): Promise<CameraScene> {
  const sensorsAllowed = orientationPermission ?? requestOrientationPermission();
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
  shadow.visible = halo.visible = false;
  scene.add(shadow, halo);

  // ── Motion sensors ───────────────────────────────────────────────────
  const deviceQuat = new THREE.Quaternion();
  let haveOrientation = false;
  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const angle = (screen.orientation?.angle ?? (window as any).orientation ?? 0) as number;
    orientationToQuaternion(deviceQuat, e.alpha, e.beta, e.gamma, angle);
    haveOrientation = true;
  };
  const useOrientation = await sensorsAllowed;
  if (useOrientation) window.addEventListener('deviceorientation', onOrientation);
  opts.onDebug?.(useOrientation ? 'motion sensors allowed' : 'no motion sensors: object will appear in front');

  // ── The shown object ─────────────────────────────────────────────────
  let model: THREE.Object3D | null = null;
  let ringScale = 1;
  let shownAt = 0;
  let spawned = false;
  let revealed = false;
  let staticPlacement = false; // no sensors: object fixed straight ahead
  let revealStart = 0;
  let alignedSince: number | null = null;
  let showToken = 0; // ignores a model that finishes loading after it was cleared/replaced
  const objectPos = new THREE.Vector3();

  const placeAt = (pos: THREE.Vector3) => {
    objectPos.copy(pos);
    if (model) model.position.copy(pos);
    shadow.position.set(pos.x, pos.y + 0.005, pos.z);
    halo.position.set(pos.x, pos.y + 0.01, pos.z);
  };

  const reveal = () => {
    if (revealed) return;
    revealed = true;
    revealStart = performance.now();
    opts.onGuide?.(null);
    opts.onPhase?.('placed');
    opts.onDebug?.(staticPlacement ? 'object revealed (no motion sensors)' : 'object found and revealed');
  };

  const clear = () => {
    showToken++;
    if (model) scene.remove(model);
    model = null;
    spawned = revealed = staticPlacement = false;
    alignedSince = null;
    shadow.visible = halo.visible = false;
    (halo.material as THREE.MeshBasicMaterial).opacity = 0;
    opts.onGuide?.(null);
  };

  const show = async (modelPath: string | undefined, modelScale = 1) => {
    clear();
    const token = showToken;
    const loaded = await loadModel(modelPath, 0.55, modelScale);
    if (token !== showToken) return;
    model = loaded;
    model.scale.setScalar(0); // hidden until revealed
    scene.add(model);
    // Bigger models get a proportionally bigger shadow and glow ring
    ringScale = Math.max(1, modelScale);
    shadow.scale.setScalar(ringScale);
    halo.scale.setScalar(ringScale);
    halo.visible = true;
    shownAt = performance.now();
    opts.onPhase?.('scanning');
  };

  /** Hide the object somewhere around the player (not straight ahead). */
  const spawnAround = () => {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const offsetDeg = (55 + Math.random() * 65) * (Math.random() < 0.5 ? -1 : 1); // 55°–120° left or right
    forward.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(offsetDeg));
    placeAt(forward.multiplyScalar(OBJECT_DISTANCE).setY(OBJECT_HEIGHT));
    spawned = true;
    opts.onDebug?.(`object hidden ${Math.round(Math.abs(offsetDeg))}° to your ${offsetDeg < 0 ? 'right' : 'left'}`);
  };

  // ── Taps (only once revealed) ────────────────────────────────────────
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt = { x: 0, y: 0 };
  const onDown = (e: PointerEvent) => (downAt = { x: e.clientX, y: e.clientY });
  const onUp = (e: PointerEvent) => {
    if (!model || !revealed || opts.isTapBlocked()) return;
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

    // The camera follows the phone's rotation (unless the object was placed without sensors)
    const gyroMode = haveOrientation && !staticPlacement;
    if (gyroMode) camera.quaternion.copy(deviceQuat);

    if (model && !spawned) {
      if (gyroMode) spawnAround();
      // No sensor data (denied / desktop): a short scan, then straight ahead
      else if (now - shownAt > NO_SENSOR_SCAN_MS) {
        staticPlacement = true;
        camera.quaternion.identity();
        camera.lookAt(0, -0.2, -1.6);
        placeAt(STATIC_POS);
        spawned = true;
        reveal();
      }
    }

    if (model && spawned && gyroMode && !revealed) {
      camera.getWorldDirection(camForward);
      toObject.copy(objectPos).setY(objectPos.y + 0.25).normalize();
      const angle = THREE.MathUtils.radToDeg(camForward.angleTo(toObject));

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
      (halo.material as THREE.MeshBasicMaterial).opacity =
        angle < 45 ? (1 - angle / 45) * 0.6 * (0.6 + 0.4 * Math.sin(now / 150)) : 0;
      if (angle < REVEAL_ANGLE) {
        alignedSince ??= now;
        if (now - alignedSince > REVEAL_HOLD_MS) reveal();
      } else {
        alignedSince = null;
      }
    }

    if (model && revealed) {
      // Materialise: scale up with a slight overshoot, glow ring expands and fades
      const p = Math.min(1, (now - revealStart) / REVEAL_ANIM_MS);
      model.scale.setScalar(Math.max(0.001, easeOutBack(p)));
      const ring = halo.material as THREE.MeshBasicMaterial;
      halo.scale.setScalar(ringScale * (p < 1 ? 1 + p * 1.5 : 1));
      ring.opacity = p < 1 ? 0.8 * (1 - p) : 0.25 + 0.1 * Math.sin(now / 300);
      model.rotation.y += dt * 0.5;
      model.position.y = objectPos.y + 0.03 + Math.sin(now / 650) * 0.02; // gentle hover
    }

    shadow.visible = !!model && revealed;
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
      window.removeEventListener('deviceorientation', onOrientation);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.dispose();
      renderer.domElement.remove();
      stream.getTracks().forEach((t) => t.stop());
      opts.video.srcObject = null;
    },
  };
}
