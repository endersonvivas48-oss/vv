import React, { useEffect, useState, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';

export interface ProtectedUserData {
  sharedAsset?: boolean;
  isGlobalCache?: boolean;
  tintSlot?: string;
  __glbOptimizedMaxDim?: number;
  floatingId?: string;
}

export type DisposableAsset =
  | THREE.BufferGeometry
  | THREE.Material
  | THREE.Texture;

export type MaterialWithTextures = THREE.Material & {
  map?: THREE.Texture | null;
  alphaMap?: THREE.Texture | null;
  aoMap?: THREE.Texture | null;
  bumpMap?: THREE.Texture | null;
  displacementMap?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
  envMap?: THREE.Texture | null;
  gradientMap?: THREE.Texture | null;
  lightMap?: THREE.Texture | null;
  metalnessMap?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  roughnessMap?: THREE.Texture | null;
  specularMap?: THREE.Texture | null;
  color?: THREE.Color;
  emissive?: THREE.Color;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  alphaTest?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  depthWrite?: boolean;
  userData: ProtectedUserData & Record<string, unknown>;
};

export interface Object3DWithResources extends THREE.Object3D {
  isMesh?: boolean;
  isInstancedMesh?: boolean;
  isSkinnedMesh?: boolean;
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
  customDepthMaterial?: THREE.Material;
  customDistanceMaterial?: THREE.Material;
  morphTargetInfluences?: number[];
  dispose?: () => void;
}

export function isMeshObject(obj: THREE.Object3D): obj is THREE.Mesh {
  return (obj as THREE.Mesh).isMesh === true;
}

export function isSkinnedMeshObject(obj: THREE.Object3D): obj is THREE.SkinnedMesh {
  return (obj as THREE.SkinnedMesh).isSkinnedMesh === true;
}

export function isTextureObject(val: unknown): val is THREE.Texture {
  return Boolean(val && typeof val === 'object' && (val as THREE.Texture).isTexture === true);
}

export function getMeshMaterials(
  material: THREE.Material | THREE.Material[] | null | undefined
): THREE.Material[] {
  if (!material) return [];
  return Array.isArray(material) ? material : [material];
}

interface ThreeTimerLike {
  update(delta?: number): void;
  getElapsed(): number;
  dispose?: () => void;
}

interface ThreeNamespaceWithTimer {
  Timer?: new () => ThreeTimerLike;
}

interface WebGLRendererInternalCleanup {
  renderLists?: { dispose?: () => void };
  info?: { reset?: () => void };
  resetState?: () => void;
}

/**
 * Construye una escena ligera de iluminación de estudio (equivalente a `RoomEnvironment`)
 * usando únicamente primitivas de `three`, compatible con Playground y `tsc --noEmit`.
 */
export function createStudioRoomEnvironment(): THREE.Scene {
  const scene = new THREE.Scene();

  const mainLight = new THREE.PointLight(0xffffff, 420, 28, 2);
  mainLight.position.set(4.184, 16.163, 4.062);
  scene.add(mainLight);

  const boxGeometry = new THREE.BoxGeometry();
  const roomMaterial = new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.85,
    side: THREE.BackSide,
  });
  const room = new THREE.Mesh(boxGeometry, roomMaterial);
  room.position.set(-0.757, 13.219, 0.717);
  room.scale.set(31.713, 28.305, 28.591);
  scene.add(room);

  const panelSpecs: Array<{
    color: [number, number, number];
    pos: [number, number, number];
    scale: [number, number, number];
  }> = [
    { color: [0.95, 0.95, 0.98], pos: [0, 12.8, 0], scale: [18, 0.2, 18] },
    { color: [1.0, 0.9, 0.78], pos: [-10.9, 5.2, 2.2], scale: [0.5, 6.2, 10.5] },
    { color: [0.76, 0.88, 1.0], pos: [11.2, 5.6, -2.0], scale: [0.5, 6.0, 10.5] },
    { color: [0.95, 0.95, 1.0], pos: [0.2, 5.4, 11.4], scale: [10.5, 5.2, 0.5] },
    { color: [0.72, 0.78, 0.92], pos: [-0.4, 4.8, -11.2], scale: [10.0, 4.6, 0.5] },
    { color: [0.48, 0.44, 0.4], pos: [0, -0.4, 0], scale: [24, 0.2, 24] },
  ];

  const panelGeo = new THREE.BoxGeometry(1, 1, 1);
  for (const spec of panelSpecs) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(spec.color[0] * 1.45, spec.color[1] * 1.45, spec.color[2] * 1.45),
    });
    const mesh = new THREE.Mesh(panelGeo, mat);
    mesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    mesh.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
    scene.add(mesh);
  }

  return scene;
}

/**
 * Crea un temporizador compatible con `THREE.Timer` (reemplazo moderno de `THREE.Clock`)
 * con respaldo seguro si el runtime no expone `THREE.Timer`.
 */
export class SceneTimer {
  private timer: ThreeTimerLike | null = null;
  private startMs = 0;
  private lastMs = 0;
  private elapsed = 0;
  private hasDeltaMode = false;

  constructor() {
    const threeNs = THREE as unknown as ThreeNamespaceWithTimer;
    if (typeof threeNs.Timer === 'function') {
      this.timer = new threeNs.Timer();
    } else {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.startMs = now;
      this.lastMs = now;
    }
  }

  update(deltaSeconds?: number): number {
    if (typeof deltaSeconds === 'number' && Number.isFinite(deltaSeconds)) {
      this.hasDeltaMode = true;
      this.elapsed += Math.min(Math.max(0, deltaSeconds), 0.1);
      return this.elapsed;
    }
    if (this.timer && typeof this.timer.update === 'function') {
      this.timer.update();
      return typeof this.timer.getElapsed === 'function' ? this.timer.getElapsed() : 0;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lastMs = now;
    return (now - this.startMs) * 0.001;
  }

  getElapsed(): number {
    if (this.hasDeltaMode) {
      return this.elapsed;
    }
    if (this.timer && typeof this.timer.getElapsed === 'function') {
      return this.timer.getElapsed();
    }
    return this.elapsed || (this.lastMs - this.startMs) * 0.001;
  }

  dispose(): void {
    if (this.timer && typeof this.timer.dispose === 'function') {
      try {
        this.timer.dispose();
      } catch (_) {}
    }
    this.timer = null;
  }
}

export function useSceneTimer(): React.MutableRefObject<SceneTimer> {
  const timerRef = useRef<SceneTimer | null>(null);
  if (!timerRef.current) {
    timerRef.current = new SceneTimer();
  }

  useEffect(() => {
    if (!timerRef.current) {
      timerRef.current = new SceneTimer();
    }
    return () => {
      if (timerRef.current) {
        timerRef.current.dispose();
        timerRef.current = null;
      }
    };
  }, []);

  return timerRef as React.MutableRefObject<SceneTimer>;
}

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'gradientMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'specularMap',
] as const;

type MaterialTextureKey = (typeof MATERIAL_TEXTURE_KEYS)[number];

function isProtectedAsset(
  asset:
    | THREE.Object3D
    | THREE.BufferGeometry
    | THREE.Material
    | THREE.Texture
    | null
    | undefined
): boolean {
  if (!asset || !asset.userData) return false;
  const data = asset.userData as ProtectedUserData;
  return Boolean(data.sharedAsset || data.isGlobalCache);
}

function getMaterialTexture(mat: THREE.Material, key: MaterialTextureKey): THREE.Texture | null {
  const val = (mat as unknown as Record<string, unknown>)[key];
  return isTextureObject(val) ? val : null;
}

function markSingleMaterialAsShared(mat: THREE.Material | null | undefined): void {
  if (!mat) return;
  mat.userData = mat.userData || {};
  mat.userData.sharedAsset = true;

  MATERIAL_TEXTURE_KEYS.forEach((key) => {
    const tex = getMaterialTexture(mat, key);
    if (tex) {
      tex.userData = tex.userData || {};
      tex.userData.sharedAsset = true;
    }
  });

  const record = mat as unknown as Record<string, unknown>;
  Object.keys(record).forEach((key) => {
    const val = record[key];
    if (isTextureObject(val)) {
      val.userData = val.userData || {};
      val.userData.sharedAsset = true;
    }
  });
}

function disposeMaterialAndTextures(
  mat: THREE.Material | null | undefined,
  disposedAssets: Set<DisposableAsset>,
  forceDispose = false
): void {
  if (!mat || (!forceDispose && isProtectedAsset(mat)) || disposedAssets.has(mat)) return;
  disposedAssets.add(mat);

  MATERIAL_TEXTURE_KEYS.forEach((key) => {
    const tex = getMaterialTexture(mat, key);
    if (
      tex &&
      (forceDispose || !isProtectedAsset(tex)) &&
      !disposedAssets.has(tex) &&
      typeof tex.dispose === 'function'
    ) {
      disposedAssets.add(tex);
      try {
        if (typeof ImageBitmap !== 'undefined' && tex.image instanceof ImageBitmap) {
          tex.image.close();
        }
      } catch (_) {}
      try {
        tex.dispose();
      } catch (_) {}
    }
  });

  if (typeof mat.dispose === 'function') {
    try {
      mat.dispose();
    } catch (_) {}
  }
}

/**
 * Libera explícitamente las geometrías, materiales, texturas e ImageBitmaps propios de una jerarquía
 * Object3D pesada (usado en móvil al salir de la Ciudad o Combate para recuperar VRAM/RAM).
 * Por defecto respeta los activos compartidos (`sharedAsset` / `isGlobalCache`); usar `forceSharedCleanup = true`
 * únicamente cuando se purga deliberadamente la caché global completa.
 */
export function disposeObject3DResources(
  root: THREE.Object3D | null | undefined,
  forceSharedCleanup = false
): void {
  if (!root || typeof root.traverse !== 'function') return;
  const disposedAssets = new Set<DisposableAsset>();

  root.traverse((obj: THREE.Object3D) => {
    const object = obj as Object3DWithResources;
    if (!forceSharedCleanup && isProtectedAsset(object)) {
      return;
    }

    if (
      object.geometry &&
      (forceSharedCleanup || !isProtectedAsset(object.geometry)) &&
      !disposedAssets.has(object.geometry) &&
      typeof object.geometry.dispose === 'function'
    ) {
      disposedAssets.add(object.geometry);
      try {
        object.geometry.dispose();
      } catch (_) {}
    }

    if (object.material) {
      const materials = getMeshMaterials(object.material);
      materials.forEach((mat) =>
        disposeMaterialAndTextures(mat, disposedAssets, forceSharedCleanup)
      );
    }

    if (object.customDepthMaterial) {
      disposeMaterialAndTextures(object.customDepthMaterial, disposedAssets, forceSharedCleanup);
    }

    if (object.customDistanceMaterial) {
      disposeMaterialAndTextures(object.customDistanceMaterial, disposedAssets, forceSharedCleanup);
    }
  });
}

/**
 * Marca un Object3D / Group y toda su descendencia (nodos, geometrías, materiales y texturas)
 * como activo compartido de caché global para que ThreeSceneCleanup NUNCA los destruya en VRAM.
 */
export function markAsSharedAsset<T extends THREE.Object3D>(root: T): T {
  if (!root) return root;
  const rootObj: THREE.Object3D = root;
  rootObj.userData = rootObj.userData || {};
  rootObj.userData.sharedAsset = true;

  if (typeof rootObj.traverse === 'function') {
    rootObj.traverse((obj: THREE.Object3D) => {
      const child = obj as Object3DWithResources;
      child.userData = child.userData || {};
      child.userData.sharedAsset = true;

      if (child.geometry) {
        child.geometry.userData = child.geometry.userData || {};
        child.geometry.userData.sharedAsset = true;
      }

      if (child.material) {
        getMeshMaterials(child.material).forEach(markSingleMaterialAsShared);
      }

      if (child.customDepthMaterial) {
        markSingleMaterialAsShared(child.customDepthMaterial);
      }

      if (child.customDistanceMaterial) {
        markSingleMaterialAsShared(child.customDistanceMaterial);
      }
    });
  }

  return root;
}

/**
 * Marca una BufferGeometry compartida de módulo como protegida frente a dispose().
 */
export function markGeometryAsShared<T extends THREE.BufferGeometry>(geo: T): T {
  if (!geo) return geo;
  geo.userData = geo.userData || {};
  geo.userData.sharedAsset = true;
  return geo;
}

/**
 * Marca un Material compartido de módulo (y sus mapas de textura) como protegido frente a dispose().
 */
export function markMaterialAsShared<T extends THREE.Material>(mat: T): T {
  if (!mat) return mat;
  markSingleMaterialAsShared(mat);
  return mat;
}

export interface ThreeSceneCleanupProps {
  /**
   * Cuando es `true` (dentro del `<Canvas>` persistente compartido), solo libera los nodos
   * desacoplados propios de la escena saliente sin tocar los nodos de la escena entrante
   * ni limpiar el background/environment que ya pertenecen a la nueva escena.
   */
  isSharedCanvas?: boolean;
}

interface SceneEventDispatcher {
  addEventListener?: (type: string, listener: (event: { child?: THREE.Object3D }) => void) => void;
  removeEventListener?: (
    type: string,
    listener: (event: { child?: THREE.Object3D }) => void
  ) => void;
}

/**
 * ThreeSceneCleanup
 * Componente de limpieza segura y estricta en useEffect para escenas 3D de Three.js / React Three Fiber.
 */
export const ThreeSceneCleanup: React.FC<ThreeSceneCleanupProps> = ({
  isSharedCanvas = false,
}) => {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    const ownedRoots = isSharedCanvas ? new Set<THREE.Object3D>(scene ? scene.children : []) : null;
    const handleChildAdded = (event: { child?: THREE.Object3D }) => {
      if (ownedRoots && event?.child) {
        ownedRoots.add(event.child);
      }
    };

    const sceneDispatcher = scene as unknown as SceneEventDispatcher | null;
    if (isSharedCanvas && sceneDispatcher?.addEventListener) {
      sceneDispatcher.addEventListener('childadded', handleChildAdded);
    }

    return () => {
      if (isSharedCanvas && sceneDispatcher?.removeEventListener) {
        sceneDispatcher.removeEventListener('childadded', handleChildAdded);
      }

      const disposedAssets = new Set<DisposableAsset>();
      const disposeSubtree = (root: THREE.Object3D) => {
        root.traverse((obj: THREE.Object3D) => {
          const object = obj as Object3DWithResources;
          if (isProtectedAsset(object)) {
            return;
          }

          if (
            object.geometry &&
            !isProtectedAsset(object.geometry) &&
            !disposedAssets.has(object.geometry) &&
            typeof object.geometry.dispose === 'function'
          ) {
            disposedAssets.add(object.geometry);
            try {
              object.geometry.dispose();
            } catch (_) {}
          }

          if (object.material) {
            const materials = getMeshMaterials(object.material);
            materials.forEach((mat) => disposeMaterialAndTextures(mat, disposedAssets));
          }

          if (object.customDepthMaterial) {
            disposeMaterialAndTextures(object.customDepthMaterial, disposedAssets);
          }

          if (object.customDistanceMaterial) {
            disposeMaterialAndTextures(object.customDistanceMaterial, disposedAssets);
          }

          if (object.isInstancedMesh && typeof object.dispose === 'function') {
            try {
              object.dispose();
            } catch (_) {}
          }
        });
      };

      if (scene) {
        if (isSharedCanvas && ownedRoots) {
          ownedRoots.forEach((root) => {
            // Saltar cualquier objeto que siga adjunto a la escena (pertenece a la escena entrante)
            if (root.parent === scene) return;
            disposeSubtree(root);
          });
        } else {
          disposeSubtree(scene);

          const bg = scene.background;
          if (isTextureObject(bg) && !isProtectedAsset(bg) && typeof bg.dispose === 'function') {
            try {
              bg.dispose();
            } catch (_) {}
          }
          scene.background = null;

          const env = scene.environment;
          if (isTextureObject(env) && !isProtectedAsset(env) && typeof env.dispose === 'function') {
            try {
              env.dispose();
            } catch (_) {}
          }
          scene.environment = null;
        }
      }

      const rendererInternal = gl as unknown as WebGLRendererInternalCleanup | null;
      if (rendererInternal?.renderLists && typeof rendererInternal.renderLists.dispose === 'function') {
        try {
          rendererInternal.renderLists.dispose();
        } catch (_) {}
      }
      if (rendererInternal?.info && typeof rendererInternal.info.reset === 'function') {
        try {
          rendererInternal.info.reset();
        } catch (_) {}
      }
    };
  }, [gl, scene, camera, isSharedCanvas]);

  return null;
};

/**
 * Hook reutilizable para registrar listeners de recuperación de contexto WebGL.
 */
export function useWebglContextRecovery() {
  const [isContextLost, setIsContextLost] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
    };
  }, []);

  const resetContextLost = useCallback(() => {
    setIsContextLost(false);
  }, []);

  const handleCanvasCreated = useCallback(({ gl }: { gl: THREE.WebGLRenderer }) => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }

    setIsContextLost(false);
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 0.84;

    const domElement = gl.domElement;
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setIsContextLost(true);
      console.warn('WebGL context lost, awaiting auto-restore...');
    };
    const handleContextRestored = () => {
      setIsContextLost(false);
      try {
        const rendererInternal = gl as unknown as WebGLRendererInternalCleanup;
        if (typeof rendererInternal.resetState === 'function') {
          rendererInternal.resetState();
        }
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 0.84;
      } catch (_) {}
      console.info('WebGL context restored.');
    };

    domElement.addEventListener('webglcontextlost', handleContextLost, false);
    domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    cleanupRef.current = () => {
      domElement.removeEventListener('webglcontextlost', handleContextLost, false);
      domElement.removeEventListener('webglcontextrestored', handleContextRestored, false);
    };
  }, []);

  return { isContextLost, handleCanvasCreated, resetContextLost };
}

export default ThreeSceneCleanup;
