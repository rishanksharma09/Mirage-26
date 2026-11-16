import * as THREE from 'three';
import { GLTFLoader, GLTFLoaderPlugin, GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Shared three.js helpers for the object views (camera view, 3D viewer, inventory):
 * model loading, lighting and a forgiving tap test.
 */

const FALLBACK_MODEL = '/models/common/monster_energy_drink.glb';

const SPEC_GLOSS = 'KHR_materials_pbrSpecularGlossiness';

/**
 * Support for the old "specular-glossiness" material format, which three.js no longer reads.
 * Some models (e.g. older Sketchfab exports such as the Happy Meal, Hello Kitty card and
 * money) store their colour and texture only in that format, so without this they render
 * as bare grey shapes. This maps them onto a standard material: diffuse texture → colour
 * texture, diffuse colour → colour, glossiness → (1 - roughness), non-metallic.
 */
class SpecularGlossinessPlugin implements GLTFLoaderPlugin {
  readonly name = SPEC_GLOSS;

  constructor(private parser: GLTFParser) {}

  extendMaterialParams(materialIndex: number, materialParams: { [key: string]: any }): Promise<any> {
    const ext = this.parser.json.materials?.[materialIndex]?.extensions?.[SPEC_GLOSS];
    if (!ext) return Promise.resolve();

    const pending: Promise<unknown>[] = [];
    const diffuse: number[] | undefined = ext.diffuseFactor;
    if (Array.isArray(diffuse)) {
      materialParams.color = new THREE.Color().setRGB(diffuse[0], diffuse[1], diffuse[2], THREE.LinearSRGBColorSpace);
      materialParams.opacity = diffuse[3] ?? 1;
    }
    if (ext.diffuseTexture) {
      pending.push(this.parser.assignTexture(materialParams, 'map', ext.diffuseTexture, THREE.SRGBColorSpace));
    }
    // Spec-gloss surfaces are non-metallic; without an environment map a metallic default would look black.
    materialParams.metalness = 0;
    materialParams.roughness = 1 - (typeof ext.glossinessFactor === 'number' ? ext.glossinessFactor : 1) * 0.6;
    return Promise.all(pending);
  }
}

/** A GLTFLoader that also understands the old specular-glossiness materials. */
export function createGLTFLoader(): GLTFLoader {
  return new GLTFLoader().register((parser) => new SpecularGlossinessPlugin(parser));
}

/** Loads the GLB, scaled so its largest side is `size` metres and resting on y=0. */
export async function loadModel(path: string | undefined, size: number, extraScale = 1): Promise<THREE.Object3D> {
  try {
    const gltf = await createGLTFLoader().loadAsync(path || FALLBACK_MODEL);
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
