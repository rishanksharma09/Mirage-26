import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Three.js scenes for finding an object:
 *  - startWebXR:  real AR (Android Chrome / ARCore). Hit-test finds a surface, the
 *                 object is placed on it, tapping it calls onModelTapped.
 *  - startCameraScene: fallback for browsers without WebXR AR (iPhone Safari):
 *                 live camera feed with the object floating in front. Also used
 *                 without a camera as a plain 3D viewer.
 */

const FALLBACK_MODEL = '/models/common/monster_energy_drink.glb';

/** Loads the GLB, scaled so its largest side is `size` metres and resting on y=0. */
export async function loadModel(path: string | undefined, size: number, extraScale = 1): Promise<THREE.Object3D> {
  try {
    const gltf = await new GLTFLoader().loadAsync(path || FALLBACK_MODEL);
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const dims = box.getSize(new THREE.Vector3());
    const scale = (size / (Math.max(dims.x, dims.y, dims.z) || 1)) * extraScale;
    model.scale.setScalar(scale);
    box.setFromObject(model);
    model.position.y -= box.min.y;
    const group = new THREE.Group();
    group.add(model);
    return group;
  } catch {
    // Wireframe hologram cube if the model can't load
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size * 0.7, size * 0.7, size * 0.7),
      new THREE.MeshStandardMaterial({ color: 0x00e5ff, wireframe: true })
    );
    mesh.position.y = size * 0.35;
    const group = new THREE.Group();
    group.add(mesh);
    return group;
  }
}

function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(1, 3, 2);
  scene.add(key);
}

/** True if the ray passes through the object's (slightly enlarged) bounding sphere: forgiving taps. */
function rayHitsObject(ray: THREE.Ray, object: THREE.Object3D): boolean {
  const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
  sphere.radius *= 1.4;
  return ray.intersectsSphere(sphere);
}

// ── WebXR AR ───────────────────────────────────────────────────────────

export type XRPhase = 'scanning' | 'placed';

export interface XRHandle {
  end: () => void;
  /** Whether the HTML overlay (question panel) is visible inside AR. */
  hasDomOverlay: boolean;
}

export async function isWebXRARSupported(): Promise<boolean> {
  try {
    return !!(await navigator.xr?.isSessionSupported('immersive-ar'));
  } catch {
    return false;
  }
}

/**
 * Must be called directly from a tap handler (browsers require a user gesture).
 */
export async function startWebXR(opts: {
  overlayRoot: HTMLElement;
  modelPath?: string;
  modelScale?: number;
  onPhase: (phase: XRPhase) => void;
  onModelTapped: () => void;
  isTapBlocked: () => boolean;
  onEnd: () => void;
}): Promise<XRHandle> {
  // Start loading the model in parallel; requestSession must be called before any await.
  const modelPromise = loadModel(opts.modelPath, 0.35, opts.modelScale ?? 1);
  const session = await navigator.xr!.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test'],
    optionalFeatures: ['dom-overlay'],
    domOverlay: { root: opts.overlayRoot },
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 40);
  addLights(scene);

  // Reticle: ring that follows detected surfaces
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.1, 0.13, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.9 })
  );
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  // Glow ring under the placed object
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.2, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
  );
  halo.visible = false;
  scene.add(halo);

  let model: THREE.Object3D | null = null;
  let placed = false;
  let stableFrames = 0;
  let hitTestSource: XRHitTestSource | undefined;

  const place = () => {
    if (!model || !reticle.visible) return;
    model.position.setFromMatrixPosition(reticle.matrix);
    halo.position.copy(model.position);
    model.visible = true;
    halo.visible = true;
    if (!placed) {
      placed = true;
      opts.onPhase('placed');
    }
  };

  // Taps on the HTML overlay (buttons, inputs) must not count as taps in the 3D scene
  const onBeforeSelect = (e: Event) => {
    if ((e.target as Element | null)?.closest?.('[data-xr-ui]')) e.preventDefault();
  };
  opts.overlayRoot.addEventListener('beforexrselect', onBeforeSelect);

  // Screen tap in AR arrives as a "select" on controller 0
  const controller = renderer.xr.getController(0);
  const raycaster = new THREE.Raycaster();
  const rot = new THREE.Matrix4();
  controller.addEventListener('select', () => {
    if (opts.isTapBlocked() || !model) return;
    rot.identity().extractRotation(controller.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(rot);
    if (placed && rayHitsObject(raycaster.ray, model)) opts.onModelTapped();
    else place(); // tapping elsewhere moves the object to the ring
  });
  scene.add(controller);

  try {
    await renderer.xr.setSession(session);
    const viewerSpace = await session.requestReferenceSpace('viewer');
    hitTestSource = await session.requestHitTestSource?.({ space: viewerSpace });
    model = await modelPromise;
    model.visible = false;
    scene.add(model);
  } catch (err) {
    await session.end().catch(() => {});
    throw err;
  }
  opts.onPhase('scanning');

  const clock = new THREE.Clock();
  renderer.setAnimationLoop((_time, frame) => {
    const dt = clock.getDelta();
    if (frame && hitTestSource) {
      const refSpace = renderer.xr.getReferenceSpace();
      const hits = frame.getHitTestResults(hitTestSource);
      const pose = hits.length && refSpace ? hits[0].getPose(refSpace) : undefined;
      if (pose) {
        reticle.visible = !placed;
        reticle.matrix.fromArray(pose.transform.matrix);
        // Auto-place once the surface has been stable for a moment
        if (!placed && ++stableFrames > 20) place();
      } else {
        reticle.visible = false;
        stableFrames = 0;
      }
    }
    if (model && placed) {
      model.rotation.y += dt * 0.6;
      const pulse = 1 + Math.sin(clock.elapsedTime * 3) * 0.08;
      halo.scale.set(pulse, 1, pulse);
    }
    renderer.render(scene, camera);
  });

  session.addEventListener('end', () => {
    renderer.setAnimationLoop(null);
    hitTestSource?.cancel();
    opts.overlayRoot.removeEventListener('beforexrselect', onBeforeSelect);
    renderer.dispose();
    opts.onEnd();
  });

  return {
    end: () => {
      session.end().catch(() => {});
    },
    hasDomOverlay: !!session.domOverlayState,
  };
}

// ── Camera-feed fallback / plain 3D viewer ─────────────────────────────

export async function startCameraScene(opts: {
  container: HTMLElement;
  video: HTMLVideoElement | null; // null = plain 3D viewer without camera
  modelPath?: string;
  modelScale?: number;
  onModelTapped: () => void;
  isTapBlocked: () => boolean;
}): Promise<() => void> {
  let stream: MediaStream | null = null;
  if (opts.video) {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    opts.video.srcObject = stream;
    await opts.video.play().catch(() => {});
  }

  const { container } = opts;
  const width = container.clientWidth;
  const height = container.clientHeight;

  const scene = new THREE.Scene();
  if (!stream) scene.background = new THREE.Color(0x06080d);
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.05, 50);
  camera.position.set(0, 0.35, 1.3);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  container.innerHTML = '';
  container.appendChild(renderer.domElement);
  addLights(scene);

  // Without a camera feed, let the player spin the object with a finger
  const controls = stream ? null : new OrbitControls(camera, renderer.domElement);
  if (controls) {
    controls.enableDamping = true;
    controls.target.set(0, 0.2, 0);
    controls.minDistance = 0.5;
    controls.maxDistance = 2.5;
  } else {
    camera.lookAt(0, 0.2, 0);
  }

  const model = await loadModel(opts.modelPath, 0.5, opts.modelScale ?? 1);
  scene.add(model);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt = { x: 0, y: 0 };
  const onDown = (e: PointerEvent) => (downAt = { x: e.clientX, y: e.clientY });
  const onUp = (e: PointerEvent) => {
    // Ignore drags (rotating the model), only count taps
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 10 || opts.isTapBlocked()) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    if (rayHitsObject(raycaster.ray, model)) opts.onModelTapped();
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    model.rotation.y += dt * 0.5;
    model.position.y = Math.sin(clock.elapsedTime * 1.5) * 0.03; // gentle hover
    controls?.update();
    renderer.render(scene, camera);
  });

  const onResize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  return () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', onResize);
    renderer.domElement.removeEventListener('pointerdown', onDown);
    renderer.domElement.removeEventListener('pointerup', onUp);
    controls?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    stream?.getTracks().forEach((t) => t.stop());
    if (opts.video) opts.video.srcObject = null;
  };
}
