import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Shared three.js helpers for the object views (camera view and 3D viewer, see cameraScene.ts):
 * model loading, lighting and a forgiving tap test.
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
    group.userData.isFallback = true;
    return group;
  }
}

export function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(1, 3, 2);
  scene.add(key);
}

/**
 * True if the ray passes through the object's enlarged bounding sphere: forgiving taps.
 * `minRadius` keeps small objects easy to hit on a phone screen.
 */
export function rayHitsObject(ray: THREE.Ray, object: THREE.Object3D, scale = 1.4, minRadius = 0): boolean {
  object.updateMatrixWorld(true);
  const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
  sphere.radius = Math.max(sphere.radius * scale, minRadius);
  return ray.intersectsSphere(sphere);
}
