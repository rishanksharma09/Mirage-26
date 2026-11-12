import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

interface ModelViewer3DProps {
  modelPath: string;
  autoRotate?: boolean;
}

export function ModelViewer3D({ modelPath, autoRotate = true }: ModelViewer3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const width = container.clientWidth || 300;
    const height = container.clientHeight || 300;

    // Scene
    const scene = new THREE.Scene();

    // Camera
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 1.2);

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 2.5;
    controls.minDistance = 0.4;
    controls.target.set(0, 0.1, 0);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.8);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0x00e5ff, 2.5);
    keyLight.position.set(2, 3, 2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa855f7, 2.0);
    rimLight.position.set(-2, 1, -2);
    scene.add(rimLight);

    // Subtle Grid
    const grid = new THREE.GridHelper(1.6, 16, 0x00e5ff, 0x1e2740);
    grid.position.y = -0.01;
    scene.add(grid);

    let loadedObject: THREE.Object3D | null = null;
    const loader = new GLTFLoader();

    setLoading(true);
    loader.load(
      modelPath,
      (gltf) => {
        const model = gltf.scene;
        const bbox = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        bbox.getSize(size);
        const targetWidth = 0.45;
        const scale = targetWidth / (size.x || 1);
        model.scale.set(scale, scale, scale);

        bbox.setFromObject(model);
        model.position.y = -bbox.min.y;

        scene.add(model);
        loadedObject = model;
        setLoading(false);
      },
      undefined,
      () => {
        // Fallback wireframe cube
        const geom = new THREE.BoxGeometry(0.3, 0.3, 0.3);
        const mat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, wireframe: true });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.y = 0.15;
        scene.add(mesh);
        loadedObject = mesh;
        setLoading(false);
      }
    );

    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (loadedObject && autoRotate) {
        loadedObject.rotation.y += 0.008;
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
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [modelPath, autoRotate]);

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center text-[10px] text-mirage-textMuted uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-mirage-accent animate-ping mr-2" />
          Rendering Hologram...
        </div>
      )}
      <div ref={containerRef} className="w-full h-full min-h-[220px]" />
    </div>
  );
}

