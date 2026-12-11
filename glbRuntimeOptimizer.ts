import * as THREE from 'three';
import {
  createManagedDecimationWorker,
  decimateRawArraysChunkedAsync,
  decimateRawArraysFast,
  DecimationWorkerResponse,
  ManagedDecimationWorker,
  RawGeometryArrays,
  revokeAllDecimationWorkerBlobUrls,
} from './glbDecimationWorker';
import {
  getMeshMaterials,
  isMeshObject,
  isSkinnedMeshObject,
  isTextureObject,
  MaterialWithTextures,
} from './ThreeSceneCleanup';

export type GlbOptimizationProfile = 'HERO_BUILDING' | 'HOUSE' | 'FLOOR' | 'PROP' | 'BOARD';

export interface OptimizeGlbOptions {
  preserveRig?: boolean;
  preoptimizedMobile?: boolean;
}

export function isPreoptimizedMobileGlbUrl(url: string): boolean {
  return typeof url === 'string' && /_mobile\.glb(\?|$)/i.test(url);
}

export function resolveMobileGlbUrls(urls: string[]): string[] {
  const normalized = Array.isArray(urls) ? urls.filter(Boolean) : [];
  if (!isMobileOptimizationTarget()) {
    return normalized;
  }
  const mobileVariants: string[] = [];
  for (const url of normalized) {
    if (/_mobile\.glb($|\?)/i.test(url)) {
      mobileVariants.push(url);
    } else if (/\.glb($|\?)/i.test(url)) {
      mobileVariants.push(url.replace(/\.glb($|\?)/i, '_mobile.glb$1'));
    }
  }
  return Array.from(new Set([...mobileVariants, ...normalized]));
}

interface ProfileBudget {
  maxTriangles: number;
  maxMaterials: number;
  maxTextureSize: number;
  maxSecondaryTextureSize: number;
  stripSecondaryMaps: boolean;
  preserveNormalMap: boolean;
  allowShadows: boolean;
}

export function isMobileOptimizationTarget(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  if (
    navigator.maxTouchPoints > 1 &&
    typeof window !== 'undefined' &&
    Math.min(window.screen?.width || 9999, window.screen?.height || 9999) <= 900
  ) {
    return true;
  }
  return false;
}

function getProfileBudget(profile: GlbOptimizationProfile, isMobile: boolean): ProfileBudget {
  switch (profile) {
    case 'HERO_BUILDING':
      return isMobile
        ? {
            maxTriangles: 48000,
            maxMaterials: 12,
            maxTextureSize: 512,
            maxSecondaryTextureSize: 256,
            stripSecondaryMaps: true,
            preserveNormalMap: false,
            allowShadows: false,
          }
        : {
            maxTriangles: 180000,
            maxMaterials: 24,
            maxTextureSize: 1024,
            maxSecondaryTextureSize: 512,
            stripSecondaryMaps: false,
            preserveNormalMap: true,
            allowShadows: true,
          };

    case 'BOARD':
      return isMobile
        ? {
            maxTriangles: 60000,
            maxMaterials: 16,
            maxTextureSize: 512,
            maxSecondaryTextureSize: 256,
            stripSecondaryMaps: true,
            preserveNormalMap: true,
            allowShadows: false,
          }
        : {
            maxTriangles: 180000,
            maxMaterials: 24,
            maxTextureSize: 1024,
            maxSecondaryTextureSize: 512,
            stripSecondaryMaps: false,
            preserveNormalMap: true,
            allowShadows: true,
          };

    case 'HOUSE':
      return isMobile
        ? {
            maxTriangles: 16000,
            maxMaterials: 6,
            maxTextureSize: 256,
            maxSecondaryTextureSize: 256,
            stripSecondaryMaps: true,
            preserveNormalMap: false,
            allowShadows: false,
          }
        : {
            maxTriangles: 45000,
            maxMaterials: 12,
            maxTextureSize: 512,
            maxSecondaryTextureSize: 512,
            stripSecondaryMaps: false,
            preserveNormalMap: true,
            allowShadows: true,
          };

    case 'FLOOR':
      return isMobile
        ? {
            maxTriangles: 8000,
            maxMaterials: 4,
            maxTextureSize: 512,
            maxSecondaryTextureSize: 256,
            stripSecondaryMaps: true,
            preserveNormalMap: false,
            allowShadows: false,
          }
        : {
            maxTriangles: 16000,
            maxMaterials: 6,
            maxTextureSize: 512,
            maxSecondaryTextureSize: 512,
            stripSecondaryMaps: false,
            preserveNormalMap: true,
            allowShadows: true,
          };

    case 'PROP':
    default:
      return isMobile
        ? {
            maxTriangles: 8000,
            maxMaterials: 6,
            maxTextureSize: 256,
            maxSecondaryTextureSize: 256,
            stripSecondaryMaps: true,
            preserveNormalMap: false,
            allowShadows: false,
          }
        : {
            maxTriangles: 20000,
            maxMaterials: 10,
            maxTextureSize: 512,
            maxSecondaryTextureSize: 256,
            stripSecondaryMaps: false,
            preserveNormalMap: true,
            allowShadows: true,
          };
  }
}

function getEffectiveBudget(
  profile: GlbOptimizationProfile,
  isMobile: boolean,
  options?: OptimizeGlbOptions
): ProfileBudget {
  const base = getProfileBudget(profile, isMobile);
  if (isMobile && options?.preoptimizedMobile) {
    return {
      ...base,
      maxTriangles:
        profile === 'BOARD'
          ? Math.max(base.maxTriangles, 42000)
          : Math.max(base.maxTriangles, 26000),
      maxMaterials: profile === 'BOARD' ? Math.max(base.maxMaterials, 6) : Math.max(base.maxMaterials, 4),
      maxTextureSize: Math.max(base.maxTextureSize, 512),
    };
  }
  return base;
}

interface ImageDimensionLike {
  naturalWidth?: number;
  naturalHeight?: number;
  videoWidth?: number;
  videoHeight?: number;
  width?: number;
  height?: number;
}

function getImageDimensions(image: unknown): { width: number; height: number } {
  if (!image || typeof image !== 'object') return { width: 0, height: 0 };
  const img = image as ImageDimensionLike;
  const width = Number(img.naturalWidth || img.videoWidth || img.width || 0);
  const height = Number(img.naturalHeight || img.videoHeight || img.height || 0);
  return { width, height };
}

function tryFastPathPreoptimizedMobile(
  rootScene: THREE.Group,
  budget: ProfileBudget,
  isMobile: boolean,
  options?: OptimizeGlbOptions
): THREE.Group | null {
  if (!isMobile || !options?.preoptimizedMobile) return null;

  let totalTris = 0;
  let maxTexDim = 0;
  let hasSkinnedOrMorph = false;
  const uniqueMats = new Set<THREE.Material>();
  const matSigMap = new Map<string, THREE.Material>();

  rootScene.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.geometry || !child.material) return;
    if (
      isSkinnedMeshObject(child) ||
      (Array.isArray(child.morphTargetInfluences) && child.morphTargetInfluences.length > 0)
    ) {
      hasSkinnedOrMorph = true;
      return;
    }

    totalTris += getTriangleCount(child.geometry);

    const mats = getMeshMaterials(child.material);
    for (const mat of mats) {
      uniqueMats.add(mat);
      const m = mat as MaterialWithTextures;
      for (const tex of [m.map, m.emissiveMap, m.alphaMap]) {
        if (tex && tex.image) {
          const { width, height } = getImageDimensions(tex.image);
          maxTexDim = Math.max(maxTexDim, width, height);
        }
      }
    }
  });

  if (
    hasSkinnedOrMorph ||
    totalTris > budget.maxTriangles * 1.15 ||
    uniqueMats.size > budget.maxMaterials ||
    maxTexDim > budget.maxTextureSize
  ) {
    return null;
  }

  const replacedBitmaps = new Set<ImageBitmap>();
  rootScene.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.geometry || !child.material) return;
    child.castShadow = budget.allowShadows;
    child.receiveShadow = budget.allowShadows;

    const mats = getMeshMaterials(child.material);
    const keepUv1 = mats.some((m) => materialNeedsUv1(m));
    stripUnusedAttributes(child.geometry, false, keepUv1);
    if (!child.geometry.getAttribute('normal')) {
      try {
        child.geometry.computeVertexNormals();
      } catch (_) {}
    }

    const nextMats = mats.map((mat) => {
      const sig = buildMaterialSignature(mat);
      const dedup = matSigMap.get(sig);
      if (dedup) return dedup;
      optimizeMaterialTextures(mat, budget, isMobile, replacedBitmaps);
      matSigMap.set(sig, mat);
      return mat;
    });
    child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
  });

  disposeUnusedMaterialsAndTextures(uniqueMats, rootScene, replacedBitmaps);
  return rootScene;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function downscaleTextureInPlace(
  tex: THREE.Texture | null | undefined,
  maxDim: number,
  isColorMap: boolean,
  isMobile: boolean,
  replacedBitmaps?: Set<ImageBitmap>
): void {
  if (!tex || !tex.image) return;
  const maxOptDim = (tex.userData as { __glbOptimizedMaxDim?: number } | undefined)?.__glbOptimizedMaxDim;
  if (typeof maxOptDim === 'number' && maxOptDim <= maxDim) {
    return;
  }

  const { width, height } = getImageDimensions(tex.image);
  if (width > 0 && height > 0 && Math.max(width, height) > maxDim && typeof document !== 'undefined') {
    const scale = maxDim / Math.max(width, height);
    const targetW = Math.max(4, Math.round(width * scale));
    const targetH = Math.max(4, Math.round(height * scale));

    try {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = isMobile ? 'medium' : 'high';
        const prevImage = tex.image;
        ctx.drawImage(prevImage as CanvasImageSource, 0, 0, targetW, targetH);
        if (
          replacedBitmaps &&
          typeof ImageBitmap !== 'undefined' &&
          prevImage instanceof ImageBitmap
        ) {
          replacedBitmaps.add(prevImage);
        }
        tex.image = canvas;
      }
    } catch (_) {}
  }

  tex.colorSpace = isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = isMobile ? 1 : Math.min(2, tex.anisotropy || 1);
  tex.userData = tex.userData || {};
  tex.userData.__glbOptimizedMaxDim = maxDim;
  tex.needsUpdate = true;
}

const SECONDARY_MAP_KEYS = [
  'normalMap',
  'bumpMap',
  'displacementMap',
  'aoMap',
  'roughnessMap',
  'metalnessMap',
  'specularMap',
  'lightMap',
  'envMap',
] as const;

type SecondaryMapKey = (typeof SECONDARY_MAP_KEYS)[number];

const ALL_MATERIAL_TEXTURE_KEYS = [
  'map',
  'alphaMap',
  'emissiveMap',
  'gradientMap',
  ...SECONDARY_MAP_KEYS,
] as const;

function getMaterialTexProp(mat: THREE.Material, key: string): THREE.Texture | null {
  const val = (mat as unknown as Record<string, unknown>)[key];
  return isTextureObject(val) ? val : null;
}

function setMaterialTexProp(mat: THREE.Material, key: SecondaryMapKey, val: THREE.Texture | null): void {
  (mat as unknown as Record<string, unknown>)[key] = val;
}

function collectMaterialTextures(mat: THREE.Material | null | undefined, out: Set<THREE.Texture>): void {
  if (!mat) return;
  for (const key of ALL_MATERIAL_TEXTURE_KEYS) {
    const tex = getMaterialTexProp(mat, key);
    if (tex) {
      out.add(tex);
    }
  }
  const record = mat as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const val = record[key];
    if (isTextureObject(val)) {
      out.add(val);
    }
  }
}

function disposeUnusedMaterialsAndTextures(
  seenMats: Set<THREE.Material>,
  optimizedGroup: THREE.Group,
  replacedBitmaps?: Set<ImageBitmap>
): void {
  const activeMats = new Set<THREE.Material>();
  const activeTextures = new Set<THREE.Texture>();
  const activeImages = new Set<unknown>();

  optimizedGroup.traverse((obj: THREE.Object3D) => {
    if (!isMeshObject(obj) || !obj.material) return;
    const mats = getMeshMaterials(obj.material);
    for (const mat of mats) {
      activeMats.add(mat);
      collectMaterialTextures(mat, activeTextures);
    }
  });

  activeTextures.forEach((tex) => {
    if (tex.image) {
      activeImages.add(tex.image);
    }
  });

  const disposedTextures = new Set<THREE.Texture>();
  seenMats.forEach((oldMat) => {
    if (activeMats.has(oldMat) || oldMat.userData?.sharedAsset || oldMat.userData?.isGlobalCache) {
      return;
    }

    const oldTextures = new Set<THREE.Texture>();
    collectMaterialTextures(oldMat, oldTextures);
    oldTextures.forEach((tex) => {
      if (
        disposedTextures.has(tex) ||
        activeTextures.has(tex) ||
        tex.userData?.sharedAsset ||
        tex.userData?.isGlobalCache
      ) {
        return;
      }
      disposedTextures.add(tex);
      if (
        tex.image &&
        typeof ImageBitmap !== 'undefined' &&
        tex.image instanceof ImageBitmap &&
        !activeImages.has(tex.image)
      ) {
        try {
          tex.image.close();
        } catch (_) {}
      }
      try {
        tex.dispose();
      } catch (_) {}
    });

    try {
      oldMat.dispose();
    } catch (_) {}
  });

  if (replacedBitmaps && replacedBitmaps.size > 0) {
    replacedBitmaps.forEach((img) => {
      if (
        img &&
        typeof ImageBitmap !== 'undefined' &&
        img instanceof ImageBitmap &&
        !activeImages.has(img)
      ) {
        try {
          img.close();
        } catch (_) {}
      }
    });
    replacedBitmaps.clear();
  }
}

function optimizeMaterialTextures(
  mat: THREE.Material,
  budget: ProfileBudget,
  isMobile: boolean,
  replacedBitmaps?: Set<ImageBitmap>
): void {
  const m = mat as MaterialWithTextures;
  m.depthWrite = m.transparent ? Boolean(m.depthWrite) : true;

  if (m.map) {
    downscaleTextureInPlace(m.map, budget.maxTextureSize, true, isMobile, replacedBitmaps);
  }
  if (m.emissiveMap) {
    downscaleTextureInPlace(
      m.emissiveMap,
      budget.maxSecondaryTextureSize,
      true,
      isMobile,
      replacedBitmaps
    );
  }
  if (m.alphaMap) {
    downscaleTextureInPlace(
      m.alphaMap,
      budget.maxSecondaryTextureSize,
      false,
      isMobile,
      replacedBitmaps
    );
  }

  if (budget.stripSecondaryMaps) {
    let hadRoughMetalMap = false;
    const retainedPrimaryTextures = new Set<THREE.Texture>();
    if (m.map) retainedPrimaryTextures.add(m.map);
    if (m.emissiveMap) retainedPrimaryTextures.add(m.emissiveMap);
    if (m.alphaMap) retainedPrimaryTextures.add(m.alphaMap);
    if (m.normalMap && budget.preserveNormalMap) retainedPrimaryTextures.add(m.normalMap);

    for (const key of SECONDARY_MAP_KEYS) {
      const tex = getMaterialTexProp(mat, key);
      if (!tex) continue;

      if (key === 'normalMap' && budget.preserveNormalMap) {
        downscaleTextureInPlace(tex, budget.maxSecondaryTextureSize, false, isMobile, replacedBitmaps);
        continue;
      }

      if (key === 'roughnessMap' || key === 'metalnessMap') {
        hadRoughMetalMap = true;
      }
      if (
        !retainedPrimaryTextures.has(tex) &&
        !tex.userData?.sharedAsset &&
        !tex.userData?.isGlobalCache
      ) {
        if (
          replacedBitmaps &&
          tex.image &&
          typeof ImageBitmap !== 'undefined' &&
          tex.image instanceof ImageBitmap
        ) {
          replacedBitmaps.add(tex.image);
        }
        try {
          tex.dispose();
        } catch (_) {}
      }
      setMaterialTexProp(mat, key, null);
    }

    if (hadRoughMetalMap) {
      if (typeof m.roughness === 'number') {
        m.roughness = Math.max(0.55, Math.min(0.85, m.roughness));
      }
      if (typeof m.metalness === 'number') {
        m.metalness = Math.min(0.12, m.metalness);
      }
    } else if (typeof m.metalness === 'number' && !m.envMap) {
      m.metalness = Math.min(0.22, m.metalness);
    }
  } else {
    for (const key of SECONDARY_MAP_KEYS) {
      const tex = getMaterialTexProp(mat, key);
      if (tex) {
        downscaleTextureInPlace(tex, budget.maxSecondaryTextureSize, false, isMobile, replacedBitmaps);
      }
    }
    if (typeof m.metalness === 'number' && !m.metalnessMap && !m.envMap) {
      m.metalness = Math.min(0.45, m.metalness);
    }
  }

  if (typeof m.envMapIntensity === 'number') {
    m.envMapIntensity = Math.max(0.85, m.envMapIntensity);
  }
  m.needsUpdate = true;
}

function getTriangleCount(geometry: THREE.BufferGeometry): number {
  const idx = geometry.getIndex();
  if (idx) return Math.floor(idx.count / 3);
  const pos = geometry.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

function stripUnusedAttributes(
  geometry: THREE.BufferGeometry,
  keepSkin = false,
  keepUv1 = false
): void {
  const toDelete = ['tangent', 'uv2', 'uv3', '_tangent'];
  if (!keepUv1) {
    toDelete.push('uv1');
  }
  if (!keepSkin) {
    toDelete.push('skinIndex', 'skinWeight', 'joints', 'weights');
  }
  for (const attr of toDelete) {
    if (geometry.getAttribute(attr)) {
      geometry.deleteAttribute(attr);
    }
  }
  if (geometry.morphAttributes && Object.keys(geometry.morphAttributes).length > 0) {
    geometry.morphAttributes = {};
  }
}

function reverseTriangleWinding(geometry: THREE.BufferGeometry): void {
  const idx = geometry.getIndex();
  if (idx) {
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    idx.needsUpdate = true;
    return;
  }

  const attrNames = Object.keys(geometry.attributes);
  const pos = geometry.getAttribute('position');
  if (!pos) return;
  const count = pos.count;
  for (const name of attrNames) {
    const attr = geometry.getAttribute(name);
    if (!attr || !('itemSize' in attr)) continue;
    const itemSize = attr.itemSize;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < itemSize; k++) {
        const idx1 = (i + 1) * itemSize + k;
        const idx2 = (i + 2) * itemSize + k;
        const tmp = attr.array[idx1];
        (attr.array as Float32Array)[idx1] = attr.array[idx2];
        (attr.array as Float32Array)[idx2] = tmp;
      }
    }
    attr.needsUpdate = true;
  }
}

const tempBakeVec = new THREE.Vector3();

function bakeSkinOrMorphIntoGeometry(
  child: THREE.Mesh,
  srcGeom: THREE.BufferGeometry,
  preserveRig: boolean
): THREE.BufferGeometry {
  const cloned = srcGeom.clone();

  const influences = child.morphTargetInfluences;
  const morphPositions = srcGeom.morphAttributes?.position as
    | THREE.BufferAttribute[]
    | undefined;

  if (
    !preserveRig &&
    Array.isArray(influences) &&
    influences.length > 0 &&
    Array.isArray(morphPositions) &&
    morphPositions.length > 0
  ) {
    const pos = cloned.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (pos) {
      const vCount = pos.count;
      const outPos = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let z = pos.getZ(i);
        for (let m = 0; m < morphPositions.length; m++) {
          const w = influences[m] || 0;
          if (Math.abs(w) > 1e-4 && morphPositions[m]) {
            x += morphPositions[m].getX(i) * w;
            y += morphPositions[m].getY(i) * w;
            z += morphPositions[m].getZ(i) * w;
          }
        }
        outPos[i * 3] = x;
        outPos[i * 3 + 1] = y;
        outPos[i * 3 + 2] = z;
      }
      cloned.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
    }
    cloned.morphAttributes = {};
  }

  if (!preserveRig && isSkinnedMeshObject(child)) {
    try {
      child.skeleton?.update();
      if (
        typeof child.applyBoneTransform === 'function' &&
        cloned.getAttribute('skinIndex') &&
        cloned.getAttribute('skinWeight')
      ) {
        const pos = cloned.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (pos) {
          const vCount = pos.count;
          const outPos = new Float32Array(vCount * 3);
          let allFinite = true;
          for (let i = 0; i < vCount; i++) {
            tempBakeVec.set(pos.getX(i), pos.getY(i), pos.getZ(i));
            child.applyBoneTransform(i, tempBakeVec);
            if (
              !Number.isFinite(tempBakeVec.x) ||
              !Number.isFinite(tempBakeVec.y) ||
              !Number.isFinite(tempBakeVec.z)
            ) {
              allFinite = false;
              break;
            }
            outPos[i * 3] = tempBakeVec.x;
            outPos[i * 3 + 1] = tempBakeVec.y;
            outPos[i * 3 + 2] = tempBakeVec.z;
          }
          if (allFinite) {
            cloned.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
          }
        }
      }
    } catch (_) {}
  }

  return cloned;
}

function extractGroupSubGeometry(
  sourceGeom: THREE.BufferGeometry,
  start: number,
  count: number
): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const srcIdx = sourceGeom.getIndex();
  const srcPos = sourceGeom.getAttribute('position');
  if (!srcPos) return out;

  const srcNorm = sourceGeom.getAttribute('normal');
  const srcUv = sourceGeom.getAttribute('uv');
  const srcUv1 = sourceGeom.getAttribute('uv1');
  const srcColor = sourceGeom.getAttribute('color');

  const vertexMap = new Map<number, number>();
  const end = start + count;
  const newIndices = new Uint32Array(count);
  let newIdxLen = 0;

  const estVerts = Math.min(srcPos.count, count);
  let positions = new Float32Array(estVerts * 3);
  let normals = srcNorm ? new Float32Array(estVerts * 3) : null;
  let uvs = srcUv ? new Float32Array(estVerts * 2) : null;
  let uv1s = srcUv1 ? new Float32Array(estVerts * 2) : null;
  let colors = srcColor ? new Float32Array(estVerts * 3) : null;
  let cap = estVerts;
  let vLen = 0;

  const ensureCap = () => {
    if (vLen < cap) return;
    const nextCap = cap * 2;
    const grow = (arr: Float32Array | null, stride: number) => {
      if (!arr) return null;
      const next = new Float32Array(nextCap * stride);
      next.set(arr);
      return next;
    };
    positions = grow(positions, 3)!;
    normals = grow(normals, 3);
    uvs = grow(uvs, 2);
    uv1s = grow(uv1s, 2);
    colors = grow(colors, 3);
    cap = nextCap;
  };

  for (let i = start; i < end; i++) {
    const origVertIdx = srcIdx ? srcIdx.getX(i) : i;
    if (origVertIdx >= srcPos.count) continue;
    let mapped = vertexMap.get(origVertIdx);
    if (mapped === undefined) {
      ensureCap();
      mapped = vLen++;
      vertexMap.set(origVertIdx, mapped);
      positions[mapped * 3] = srcPos.getX(origVertIdx);
      positions[mapped * 3 + 1] = srcPos.getY(origVertIdx);
      positions[mapped * 3 + 2] = srcPos.getZ(origVertIdx);
      if (normals && srcNorm) {
        normals[mapped * 3] = srcNorm.getX(origVertIdx);
        normals[mapped * 3 + 1] = srcNorm.getY(origVertIdx);
        normals[mapped * 3 + 2] = srcNorm.getZ(origVertIdx);
      }
      if (uvs && srcUv) {
        uvs[mapped * 2] = srcUv.getX(origVertIdx);
        uvs[mapped * 2 + 1] = srcUv.getY(origVertIdx);
      }
      if (uv1s && srcUv1) {
        uv1s[mapped * 2] = srcUv1.getX(origVertIdx);
        uv1s[mapped * 2 + 1] = srcUv1.getY(origVertIdx);
      }
      if (colors && srcColor) {
        colors[mapped * 3] = srcColor.getX(origVertIdx);
        colors[mapped * 3 + 1] = srcColor.getY(origVertIdx);
        colors[mapped * 3 + 2] = srcColor.getZ(origVertIdx);
      }
    }
    newIndices[newIdxLen++] = mapped;
  }

  out.setAttribute('position', new THREE.BufferAttribute(positions.slice(0, vLen * 3), 3));
  if (normals) {
    out.setAttribute('normal', new THREE.BufferAttribute(normals.slice(0, vLen * 3), 3));
  } else {
    out.computeVertexNormals();
  }
  if (uvs) {
    out.setAttribute('uv', new THREE.BufferAttribute(uvs.slice(0, vLen * 2), 2));
  }
  if (uv1s) {
    out.setAttribute('uv1', new THREE.BufferAttribute(uv1s.slice(0, vLen * 2), 2));
  }
  if (colors) {
    out.setAttribute('color', new THREE.BufferAttribute(colors.slice(0, vLen * 3), 3));
  }

  const slicedIdx = newIndices.subarray(0, newIdxLen);
  const indexArray = vLen <= 65535 ? new Uint16Array(slicedIdx) : new Uint32Array(slicedIdx);
  out.setIndex(new THREE.BufferAttribute(indexArray, 1));
  return out;
}

function isInterleavedAttr(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
): attr is THREE.InterleavedBufferAttribute {
  return 'isInterleavedBufferAttribute' in attr && attr.isInterleavedBufferAttribute === true;
}

function extractContiguousFloat32(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
  itemSize: number
): Float32Array | null {
  if (!attr) return null;
  const count = attr.count;
  if (
    !isInterleavedAttr(attr) &&
    attr.array instanceof Float32Array &&
    attr.array.length === count * itemSize
  ) {
    return new Float32Array(attr.array);
  }
  const out = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    out[i * itemSize] = attr.getX(i);
    if (itemSize >= 2) out[i * itemSize + 1] = attr.getY(i);
    if (itemSize >= 3) out[i * itemSize + 2] = attr.getZ(i);
    if (itemSize >= 4) out[i * itemSize + 3] = attr.getW(i);
  }
  return out;
}

function geometryToRawArrays(geometry: THREE.BufferGeometry): RawGeometryArrays | null {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  const pos = extractContiguousFloat32(posAttr, 3);
  if (!pos) return null;

  const norm = extractContiguousFloat32(geometry.getAttribute('normal'), 3);
  const uv = extractContiguousFloat32(geometry.getAttribute('uv'), 2);
  const uv1 = extractContiguousFloat32(geometry.getAttribute('uv1'), 2);
  const color = extractContiguousFloat32(geometry.getAttribute('color'), 3);
  const skinIndex = extractContiguousFloat32(geometry.getAttribute('skinIndex'), 4);
  const skinWeight = extractContiguousFloat32(geometry.getAttribute('skinWeight'), 4);

  const srcIdx = geometry.getIndex();
  let index: Uint16Array | Uint32Array | null = null;
  if (srcIdx) {
    if (srcIdx.array instanceof Uint16Array) {
      index = new Uint16Array(srcIdx.array);
    } else if (srcIdx.array instanceof Uint32Array) {
      index = new Uint32Array(srcIdx.array);
    } else {
      const len = srcIdx.count;
      const arr = new Uint32Array(len);
      for (let i = 0; i < len; i++) arr[i] = srcIdx.getX(i);
      index = arr;
    }
  }

  return { pos, norm, uv, uv1, color, skinIndex, skinWeight, index };
}

function rawArraysToGeometry(raw: RawGeometryArrays): THREE.BufferGeometry {
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(raw.pos, 3));
  if (raw.norm) {
    result.setAttribute('normal', new THREE.BufferAttribute(raw.norm, 3));
  } else {
    result.computeVertexNormals();
  }
  if (raw.uv) {
    result.setAttribute('uv', new THREE.BufferAttribute(raw.uv, 2));
  }
  if (raw.uv1) {
    result.setAttribute('uv1', new THREE.BufferAttribute(raw.uv1, 2));
  }
  if (raw.color) {
    result.setAttribute('color', new THREE.BufferAttribute(raw.color, 3));
  }
  if (raw.skinIndex) {
    result.setAttribute('skinIndex', new THREE.BufferAttribute(raw.skinIndex, 4));
  }
  if (raw.skinWeight) {
    result.setAttribute('skinWeight', new THREE.BufferAttribute(raw.skinWeight, 4));
  }
  if (raw.index) {
    result.setIndex(new THREE.BufferAttribute(raw.index, 1));
  }
  return result;
}

const WORKER_JOB_TIMEOUT_MS = 12000;

let sharedManagedWorker: ManagedDecimationWorker | null = null;
let workerDisabled =
  typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined';
let workerJobSeq = 1;
let workerIdleTimer: ReturnType<typeof setTimeout> | null = null;
const pendingWorkerJobs = new Map<
  number,
  {
    resolve: (res: RawGeometryArrays) => void;
    reject: (err: Error) => void;
    timerId: ReturnType<typeof setTimeout>;
  }
>();

function disposeSharedManagedWorker(): void {
  const handle = sharedManagedWorker;
  sharedManagedWorker = null;
  if (handle) {
    handle.dispose();
  }
}

function scheduleWorkerIdleCleanup(): void {
  if (workerIdleTimer) {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = null;
  }
  if (pendingWorkerJobs.size > 0) return;
  workerIdleTimer = setTimeout(() => {
    workerIdleTimer = null;
    if (pendingWorkerJobs.size === 0 && sharedManagedWorker) {
      disposeSharedManagedWorker();
    }
  }, 3500);
}

function terminateAndRejectAllWorkerJobs(errorMessage: string, disableWorker: boolean): void {
  if (disableWorker) {
    workerDisabled = true;
  }
  if (workerIdleTimer) {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = null;
  }
  disposeSharedManagedWorker();
  const err = new Error(errorMessage);
  const jobs = Array.from(pendingWorkerJobs.values());
  pendingWorkerJobs.clear();
  jobs.forEach((job) => {
    clearTimeout(job.timerId);
    job.reject(err);
  });
}

/**
 * Libera explícitamente el Worker de decimación compartido y revoca cualquier Blob URL
 * asociado al liberar recursos de escena o caché GLB.
 */
export function disposeDecimationWorker(): void {
  terminateAndRejectAllWorkerJobs('Decimation worker disposed', false);
  revokeAllDecimationWorkerBlobUrls();
}

function getDecimationWorker(): Worker | null {
  if (workerDisabled) return null;
  if (sharedManagedWorker) return sharedManagedWorker.worker;
  try {
    const managed = createManagedDecimationWorker();
    const { worker } = managed;

    worker.onmessage = (ev: MessageEvent<DecimationWorkerResponse>) => {
      const data = ev.data;
      if (!data) return;
      const job = pendingWorkerJobs.get(data.id);
      if (!job) return;
      clearTimeout(job.timerId);
      pendingWorkerJobs.delete(data.id);
      scheduleWorkerIdleCleanup();
      if (data.ok && data.out) {
        job.resolve(data.out);
      } else {
        job.reject(new Error(data.error || 'Worker decimation failed'));
      }
    };

    worker.onerror = () => {
      terminateAndRejectAllWorkerJobs('Worker execution failed', true);
    };

    worker.onmessageerror = () => {
      terminateAndRejectAllWorkerJobs('Worker message deserialization failed', true);
    };

    sharedManagedWorker = managed;
    return worker;
  } catch (_) {
    disposeSharedManagedWorker();
    workerDisabled = true;
    return null;
  }
}

async function decimateRawArraysWithWorkerOrChunkedAsync(
  raw: RawGeometryArrays,
  targetTriangles: number
): Promise<RawGeometryArrays> {
  const vCount = Math.floor(raw.pos.length / 3);
  const initialTris = raw.index ? Math.floor(raw.index.length / 3) : Math.floor(vCount / 3);
  if (initialTris <= targetTriangles * 1.15 || initialTris <= 2500) {
    return raw;
  }

  const worker = initialTris >= 18000 ? getDecimationWorker() : null;
  if (worker) {
    const backupRaw: RawGeometryArrays = {
      pos: new Float32Array(raw.pos),
      norm: raw.norm ? new Float32Array(raw.norm) : null,
      uv: raw.uv ? new Float32Array(raw.uv) : null,
      uv1: raw.uv1 ? new Float32Array(raw.uv1) : null,
      color: raw.color ? new Float32Array(raw.color) : null,
      skinIndex: raw.skinIndex ? new Float32Array(raw.skinIndex) : null,
      skinWeight: raw.skinWeight ? new Float32Array(raw.skinWeight) : null,
      index: raw.index
        ? raw.index instanceof Uint16Array
          ? new Uint16Array(raw.index)
          : new Uint32Array(raw.index)
        : null,
      triMatId: raw.triMatId ? new Uint16Array(raw.triMatId) : null,
    };

    try {
      const outRaw = await new Promise<RawGeometryArrays>((resolve, reject) => {
        if (workerIdleTimer) {
          clearTimeout(workerIdleTimer);
          workerIdleTimer = null;
        }
        const id = workerJobSeq++;
        const timerId = setTimeout(() => {
          if (!pendingWorkerJobs.has(id)) return;
          terminateAndRejectAllWorkerJobs(
            `Worker decimation timed out after ${WORKER_JOB_TIMEOUT_MS}ms`,
            true
          );
        }, WORKER_JOB_TIMEOUT_MS);

        pendingWorkerJobs.set(id, { resolve, reject, timerId });

        try {
          const transfers: Transferable[] = [raw.pos.buffer];
          if (raw.norm) transfers.push(raw.norm.buffer);
          if (raw.uv) transfers.push(raw.uv.buffer);
          if (raw.uv1) transfers.push(raw.uv1.buffer);
          if (raw.color) transfers.push(raw.color.buffer);
          if (raw.skinIndex) transfers.push(raw.skinIndex.buffer);
          if (raw.skinWeight) transfers.push(raw.skinWeight.buffer);
          if (raw.index) transfers.push(raw.index.buffer);
          if (raw.triMatId) transfers.push(raw.triMatId.buffer);
          worker.postMessage({ id, src: raw, targetTriangles }, transfers);
        } catch (postErr) {
          const job = pendingWorkerJobs.get(id);
          if (job) {
            clearTimeout(job.timerId);
            pendingWorkerJobs.delete(id);
          }
          scheduleWorkerIdleCleanup();
          reject(postErr instanceof Error ? postErr : new Error(String(postErr)));
        }
      });
      return outRaw;
    } catch (_) {
      // Evitar bloquear el hilo principal en mallas enormes si el Worker no pudo ejecutarse
      if (initialTris > 60000) {
        return backupRaw;
      }
      return await decimateRawArraysChunkedAsync(backupRaw, targetTriangles);
    }
  }

  if (initialTris > 60000) {
    return raw;
  }
  return await decimateRawArraysChunkedAsync(raw, targetTriangles);
}

async function decimateBufferGeometryAsync(
  geometry: THREE.BufferGeometry,
  targetTriangles: number
): Promise<THREE.BufferGeometry> {
  const initialTris = getTriangleCount(geometry);
  if (initialTris <= targetTriangles * 1.15 || initialTris <= 2500) {
    return geometry;
  }

  const raw = geometryToRawArrays(geometry);
  if (!raw) return geometry;
  geometry.dispose();
  const outRaw = await decimateRawArraysWithWorkerOrChunkedAsync(raw, targetTriangles);
  return rawArraysToGeometry(outRaw);
}

interface CombinedMeshDecimationInput {
  combined: RawGeometryArrays;
  flags: Array<{ hasUv: boolean; hasUv1: boolean; hasColor: boolean }>;
}

function buildCombinedRawForJointDecimation(
  items: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; tris: number }>
): CombinedMeshDecimationInput | null {
  let totalVerts = 0;
  let totalTris = 0;
  let anyUv = false;
  let anyUv1 = false;
  let anyColor = false;

  const flags = items.map((item) => {
    const g = item.geometry;
    const hasUv = Boolean(g.getAttribute('uv'));
    const hasUv1 = Boolean(g.getAttribute('uv1'));
    const hasColor = Boolean(g.getAttribute('color'));
    if (hasUv) anyUv = true;
    if (hasUv1) anyUv1 = true;
    if (hasColor) anyColor = true;
    const pos = g.getAttribute('position');
    if (pos) {
      totalVerts += pos.count;
      const idx = g.getIndex();
      totalTris += idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    }
    return { hasUv, hasUv1, hasColor };
  });

  if (totalVerts === 0 || totalTris === 0) return null;

  const outPos = new Float32Array(totalVerts * 3);
  const outNorm = new Float32Array(totalVerts * 3);
  const outUv = anyUv ? new Float32Array(totalVerts * 2) : null;
  const outUv1 = anyUv1 ? new Float32Array(totalVerts * 2) : null;
  const outColor = anyColor ? new Float32Array(totalVerts * 3) : null;
  const outIdx = new Uint32Array(totalTris * 3);
  const outTriMatId = new Uint16Array(totalTris);

  let vOffset = 0;
  let tOffset = 0;

  for (let matIdx = 0; matIdx < items.length; matIdx++) {
    const g = items[matIdx].geometry;
    const pos = g.getAttribute('position');
    if (!pos || pos.count === 0) {
      g.dispose();
      continue;
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const uv1 = g.getAttribute('uv1');
    const color = g.getAttribute('color');
    const vCount = pos.count;

    for (let v = 0; v < vCount; v++) {
      const dst3 = (vOffset + v) * 3;
      outPos[dst3] = pos.getX(v);
      outPos[dst3 + 1] = pos.getY(v);
      outPos[dst3 + 2] = pos.getZ(v);

      if (norm) {
        outNorm[dst3] = norm.getX(v);
        outNorm[dst3 + 1] = norm.getY(v);
        outNorm[dst3 + 2] = norm.getZ(v);
      } else {
        outNorm[dst3 + 1] = 1;
      }

      if (outUv && uv) {
        const dst2 = (vOffset + v) * 2;
        outUv[dst2] = uv.getX(v);
        outUv[dst2 + 1] = uv.getY(v);
      }

      if (outUv1 && uv1) {
        const dst2 = (vOffset + v) * 2;
        outUv1[dst2] = uv1.getX(v);
        outUv1[dst2 + 1] = uv1.getY(v);
      }

      if (outColor) {
        if (color) {
          outColor[dst3] = color.getX(v);
          outColor[dst3 + 1] = color.getY(v);
          outColor[dst3 + 2] = color.getZ(v);
        } else {
          outColor[dst3] = 1;
          outColor[dst3 + 1] = 1;
          outColor[dst3 + 2] = 1;
        }
      }
    }

    const idx = g.getIndex();
    const mTris = idx ? Math.floor(idx.count / 3) : Math.floor(vCount / 3);
    for (let t = 0; t < mTris; t++) {
      const t3 = t * 3;
      const dstT3 = (tOffset + t) * 3;
      outIdx[dstT3] = vOffset + (idx ? idx.getX(t3) : t3);
      outIdx[dstT3 + 1] = vOffset + (idx ? idx.getX(t3 + 1) : t3 + 1);
      outIdx[dstT3 + 2] = vOffset + (idx ? idx.getX(t3 + 2) : t3 + 2);
      outTriMatId[tOffset + t] = matIdx;
    }

    vOffset += vCount;
    tOffset += mTris;
    g.dispose();
  }

  return {
    combined: {
      pos: outPos,
      norm: outNorm,
      uv: outUv,
      uv1: outUv1,
      color: outColor,
      skinIndex: null,
      skinWeight: null,
      index: outIdx,
      triMatId: outTriMatId,
    },
    flags,
  };
}

function splitCombinedRawToGeometries(
  raw: RawGeometryArrays,
  flags: Array<{ hasUv: boolean; hasUv1: boolean; hasColor: boolean }>
): Array<THREE.BufferGeometry | null> {
  const matCount = flags.length;
  const outGeos: Array<THREE.BufferGeometry | null> = new Array(matCount).fill(null);
  const srcIndex = raw.index;
  const triMatId = raw.triMatId;
  if (!srcIndex || !triMatId) return outGeos;

  const vCount = Math.floor(raw.pos.length / 3);
  const triCount = Math.min(Math.floor(srcIndex.length / 3), triMatId.length);

  const buckets: number[][] = Array.from({ length: matCount }, () => []);
  for (let t = 0; t < triCount; t++) {
    const m = triMatId[t];
    if (m < matCount) {
      buckets[m].push(t);
    }
  }

  const globalRemap = new Int32Array(vCount).fill(-1);
  const globalStamp = new Int32Array(vCount);

  for (let m = 0; m < matCount; m++) {
    const tris = buckets[m];
    if (tris.length === 0) continue;

    const stamp = m + 1;
    const estVerts = Math.min(vCount, tris.length * 3);
    let outPos = new Float32Array(estVerts * 3);
    let outNorm = raw.norm ? new Float32Array(estVerts * 3) : null;
    let outUv = flags[m].hasUv && raw.uv ? new Float32Array(estVerts * 2) : null;
    let outUv1 = flags[m].hasUv1 && raw.uv1 ? new Float32Array(estVerts * 2) : null;
    let outColor = flags[m].hasColor && raw.color ? new Float32Array(estVerts * 3) : null;
    let cap = estVerts;
    let usedV = 0;

    const ensureCap = () => {
      if (usedV < cap) return;
      const nextCap = cap * 2;
      const grow = (arr: Float32Array | null, stride: number) => {
        if (!arr) return null;
        const b = new Float32Array(nextCap * stride);
        b.set(arr);
        return b;
      };
      outPos = grow(outPos, 3)!;
      outNorm = grow(outNorm, 3);
      outUv = grow(outUv, 2);
      outUv1 = grow(outUv1, 2);
      outColor = grow(outColor, 3);
      cap = nextCap;
    };

    const indices = new Uint32Array(tris.length * 3);
    let outI = 0;

    for (let k = 0; k < tris.length; k++) {
      const t3 = tris[k] * 3;
      for (let corner = 0; corner < 3; corner++) {
        const origV = srcIndex[t3 + corner];
        let dstV = globalStamp[origV] === stamp ? globalRemap[origV] : -1;
        if (dstV === -1) {
          ensureCap();
          dstV = usedV++;
          globalStamp[origV] = stamp;
          globalRemap[origV] = dstV;

          const s3 = origV * 3;
          const d3 = dstV * 3;
          outPos[d3] = raw.pos[s3];
          outPos[d3 + 1] = raw.pos[s3 + 1];
          outPos[d3 + 2] = raw.pos[s3 + 2];

          if (outNorm && raw.norm) {
            outNorm[d3] = raw.norm[s3];
            outNorm[d3 + 1] = raw.norm[s3 + 1];
            outNorm[d3 + 2] = raw.norm[s3 + 2];
          }
          if (outUv && raw.uv) {
            const s2 = origV * 2;
            const d2 = dstV * 2;
            outUv[d2] = raw.uv[s2];
            outUv[d2 + 1] = raw.uv[s2 + 1];
          }
          if (outUv1 && raw.uv1) {
            const s2 = origV * 2;
            const d2 = dstV * 2;
            outUv1[d2] = raw.uv1[s2];
            outUv1[d2 + 1] = raw.uv1[s2 + 1];
          }
          if (outColor && raw.color) {
            outColor[d3] = raw.color[s3];
            outColor[d3 + 1] = raw.color[s3 + 1];
            outColor[d3 + 2] = raw.color[s3 + 2];
          }
        }
        indices[outI++] = dstV;
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(outPos.slice(0, usedV * 3), 3));
    if (outNorm) {
      g.setAttribute('normal', new THREE.BufferAttribute(outNorm.slice(0, usedV * 3), 3));
    } else {
      g.computeVertexNormals();
    }
    if (outUv) {
      g.setAttribute('uv', new THREE.BufferAttribute(outUv.slice(0, usedV * 2), 2));
    }
    if (outUv1) {
      g.setAttribute('uv1', new THREE.BufferAttribute(outUv1.slice(0, usedV * 2), 2));
    }
    if (outColor) {
      g.setAttribute('color', new THREE.BufferAttribute(outColor.slice(0, usedV * 3), 3));
    }
    const finalIdx = usedV <= 65535 ? new Uint16Array(indices) : indices;
    g.setIndex(new THREE.BufferAttribute(finalIdx, 1));
    outGeos[m] = g;
  }

  return outGeos;
}

export function decimateBufferGeometrySpatial(
  geometry: THREE.BufferGeometry,
  targetTriangles: number
): THREE.BufferGeometry {
  const initialTris = getTriangleCount(geometry);
  if (initialTris <= targetTriangles * 1.15 || initialTris <= 2500) {
    return geometry;
  }
  const raw = geometryToRawArrays(geometry);
  if (!raw) return geometry;
  geometry.dispose();
  const outRaw = decimateRawArraysFast(raw, targetTriangles);
  return rawArraysToGeometry(outRaw);
}

interface MeshEntry {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

function ensureGeometryAttributesForMerge(
  entries: MeshEntry[],
  requireUv: boolean,
  requireColor: boolean,
  requireUv1: boolean
): void {
  for (const entry of entries) {
    const geom = entry.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) continue;
    const count = pos.count;

    if (!geom.getAttribute('normal')) {
      geom.computeVertexNormals();
    }
    if (requireUv && !geom.getAttribute('uv')) {
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    } else if (!requireUv && geom.getAttribute('uv')) {
      geom.deleteAttribute('uv');
    }
    if (requireUv1 && !geom.getAttribute('uv1')) {
      geom.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    } else if (!requireUv1 && geom.getAttribute('uv1')) {
      geom.deleteAttribute('uv1');
    }
    if (requireColor && !geom.getAttribute('color')) {
      const arr = new Float32Array(count * 3);
      arr.fill(1.0);
      geom.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
    } else if (!requireColor && geom.getAttribute('color')) {
      geom.deleteAttribute('color');
    }
  }
}

function mergeMeshEntries(entries: MeshEntry[]): THREE.BufferGeometry {
  if (entries.length === 1) {
    return entries[0].geometry;
  }

  const hasAnyUv = entries.some((e) => Boolean(e.geometry.getAttribute('uv')));
  const hasAnyUv1 = entries.some((e) => Boolean(e.geometry.getAttribute('uv1')));
  const hasAnyColor = entries.some((e) => Boolean(e.geometry.getAttribute('color')));
  ensureGeometryAttributesForMerge(entries, hasAnyUv, hasAnyColor, hasAnyUv1);

  let totalVerts = 0;
  let totalIndices = 0;
  for (const entry of entries) {
    const pos = entry.geometry.getAttribute('position');
    if (!pos) continue;
    totalVerts += pos.count;
    const idx = entry.geometry.getIndex();
    totalIndices += idx ? idx.count : pos.count;
  }

  const outPos = new Float32Array(totalVerts * 3);
  const outNorm = new Float32Array(totalVerts * 3);
  const outUv = hasAnyUv ? new Float32Array(totalVerts * 2) : null;
  const outUv1 = hasAnyUv1 ? new Float32Array(totalVerts * 2) : null;
  const outColor = hasAnyColor ? new Float32Array(totalVerts * 3) : null;
  const outIdx = totalVerts <= 65535 ? new Uint16Array(totalIndices) : new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const entry of entries) {
    const geom = entry.geometry;
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');
    const uv1 = geom.getAttribute('uv1');
    const color = geom.getAttribute('color');
    if (!pos) continue;

    const vCount = pos.count;
    for (let v = 0; v < vCount; v++) {
      const dst3 = (vOffset + v) * 3;
      outPos[dst3] = pos.getX(v);
      outPos[dst3 + 1] = pos.getY(v);
      outPos[dst3 + 2] = pos.getZ(v);

      if (norm) {
        outNorm[dst3] = norm.getX(v);
        outNorm[dst3 + 1] = norm.getY(v);
        outNorm[dst3 + 2] = norm.getZ(v);
      } else {
        outNorm[dst3 + 1] = 1;
      }

      if (outUv && uv) {
        const dst2 = (vOffset + v) * 2;
        outUv[dst2] = uv.getX(v);
        outUv[dst2 + 1] = uv.getY(v);
      }

      if (outUv1 && uv1) {
        const dst2 = (vOffset + v) * 2;
        outUv1[dst2] = uv1.getX(v);
        outUv1[dst2 + 1] = uv1.getY(v);
      }

      if (outColor && color) {
        outColor[dst3] = color.getX(v);
        outColor[dst3 + 1] = color.getY(v);
        outColor[dst3 + 2] = color.getZ(v);
      }
    }

    const idx = geom.getIndex();
    if (idx) {
      for (let i = 0; i < idx.count; i++) {
        outIdx[iOffset + i] = vOffset + idx.getX(i);
      }
      iOffset += idx.count;
    } else {
      for (let i = 0; i < vCount; i++) {
        outIdx[iOffset + i] = vOffset + i;
      }
      iOffset += vCount;
    }

    vOffset += vCount;
    geom.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  if (outUv) merged.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  if (outUv1) merged.setAttribute('uv1', new THREE.BufferAttribute(outUv1, 2));
  if (outColor) merged.setAttribute('color', new THREE.BufferAttribute(outColor, 3));
  merged.setIndex(new THREE.BufferAttribute(outIdx, 1));
  return merged;
}

function bakeSolidColorIntoGeometry(geom: THREE.BufferGeometry, color: THREE.Color): void {
  const pos = geom.getAttribute('position');
  if (!pos) return;
  const vCount = pos.count;
  const existing = geom.getAttribute('color');
  const out = new Float32Array(vCount * 3);

  for (let i = 0; i < vCount; i++) {
    const r = existing ? existing.getX(i) : 1;
    const g = existing ? existing.getY(i) : 1;
    const b = existing ? existing.getZ(i) : 1;
    out[i * 3] = r * color.r;
    out[i * 3 + 1] = g * color.g;
    out[i * 3 + 2] = b * color.b;
  }

  geom.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
  if (geom.getAttribute('uv')) {
    geom.deleteAttribute('uv');
  }
}

function buildMaterialSignature(mat: THREE.Material): string {
  const m = mat as MaterialWithTextures;
  const colorHex = m.color?.getHexString ? m.color.getHexString() : 'ffffff';
  const emissiveHex = m.emissive?.getHexString ? m.emissive.getHexString() : '000000';
  const r = typeof m.roughness === 'number' ? Math.round(m.roughness * 10) : 7;
  const met = typeof m.metalness === 'number' ? Math.round(m.metalness * 10) : 1;
  const op = typeof m.opacity === 'number' ? Math.round(m.opacity * 20) : 20;
  return [
    mat.type,
    m.map?.uuid || '',
    m.emissiveMap?.uuid || '',
    m.normalMap?.uuid || '',
    m.roughnessMap?.uuid || '',
    m.metalnessMap?.uuid || '',
    m.alphaMap?.uuid || '',
    colorHex,
    emissiveHex,
    r,
    met,
    Boolean(m.transparent),
    op,
    Math.round((m.alphaTest || 0) * 100),
    m.side ?? THREE.FrontSide,
  ].join('|');
}

function consolidateEntriesMaterials(
  entries: MeshEntry[],
  budget: ProfileBudget
): MeshEntry[] {
  if (entries.length === 0) return entries;

  const sigMap = new Map<string, THREE.Material>();
  for (const entry of entries) {
    const sig = buildMaterialSignature(entry.material);
    const existing = sigMap.get(sig);
    if (existing) {
      entry.material = existing;
    } else {
      sigMap.set(sig, entry.material);
    }
  }

  if (sigMap.size <= budget.maxMaterials) {
    return entries;
  }

  const untexturedOpaque: MeshEntry[] = [];
  const untexturedTransparent: MeshEntry[] = [];
  const texturedEntries: MeshEntry[] = [];

  for (const entry of entries) {
    const m = entry.material as MaterialWithTextures;
    const hasTex = Boolean(m.map || m.emissiveMap || m.alphaMap);
    if (!hasTex) {
      if (m.transparent || (m.alphaTest && m.alphaTest > 0)) {
        untexturedTransparent.push(entry);
      } else {
        untexturedOpaque.push(entry);
      }
    } else {
      texturedEntries.push(entry);
    }
  }

  const finalEntries: MeshEntry[] = [];
  const defaultWhite = new THREE.Color('#ffffff');

  if (untexturedOpaque.length > 0) {
    let rSum = 0;
    let mSum = 0;
    let anyDouble = false;
    for (const entry of untexturedOpaque) {
      const m = entry.material as MaterialWithTextures;
      const c = m.color?.isColor ? m.color : defaultWhite;
      bakeSolidColorIntoGeometry(entry.geometry, c);
      rSum += typeof m.roughness === 'number' ? m.roughness : 0.72;
      mSum += typeof m.metalness === 'number' ? Math.min(0.18, m.metalness) : 0.08;
      if (m.side === THREE.DoubleSide) anyDouble = true;
    }
    const opaqueVertexMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: Math.max(0.35, Math.min(0.92, rSum / untexturedOpaque.length)),
      metalness: Math.min(0.18, mSum / untexturedOpaque.length),
      side: anyDouble ? THREE.DoubleSide : THREE.FrontSide,
    });
    for (const entry of untexturedOpaque) {
      entry.material = opaqueVertexMat;
      finalEntries.push(entry);
    }
  }

  if (untexturedTransparent.length > 0) {
    let opSum = 0;
    for (const entry of untexturedTransparent) {
      const m = entry.material as MaterialWithTextures;
      const c = m.color?.isColor ? m.color : defaultWhite;
      bakeSolidColorIntoGeometry(entry.geometry, c);
      opSum += typeof m.opacity === 'number' ? m.opacity : 0.6;
    }
    const transpVertexMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      opacity: Math.max(0.15, Math.min(0.95, opSum / untexturedTransparent.length)),
      roughness: 0.35,
      metalness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const entry of untexturedTransparent) {
      entry.material = transpVertexMat;
      finalEntries.push(entry);
    }
  }

  if (texturedEntries.length === 0) {
    return finalEntries;
  }

  finalEntries.push(...texturedEntries);
  return finalEntries;
}

function optimizePreservingRiggedHierarchy(
  rootScene: THREE.Group,
  budget: ProfileBudget,
  isMobile: boolean
): THREE.Group {
  const seenMats = new Set<THREE.Material>();
  const replacedBitmaps = new Set<ImageBitmap>();
  const matSigMap = new Map<string, THREE.Material>();
  const riggedMeshes: Array<{ mesh: THREE.Mesh; tris: number }> = [];
  let totalTris = 0;

  rootScene.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.geometry || !child.material) return;
    child.castShadow = budget.allowShadows;
    child.receiveShadow = budget.allowShadows;

    const mats = getMeshMaterials(child.material);
    const nextMats = mats.map((m) => {
      if (!seenMats.has(m)) {
        seenMats.add(m);
        optimizeMaterialTextures(m, budget, isMobile, replacedBitmaps);
      }
      const sig = buildMaterialSignature(m);
      const dedup = matSigMap.get(sig);
      if (dedup) return dedup;
      matSigMap.set(sig, m);
      return m;
    });
    child.material = Array.isArray(child.material) ? nextMats : nextMats[0];

    const tris = getTriangleCount(child.geometry);
    riggedMeshes.push({ mesh: child, tris });
    totalTris += tris;
  });

  if (totalTris > budget.maxTriangles * 1.15) {
    for (const item of riggedMeshes) {
      const share = item.tris / Math.max(1, totalTris);
      const meshBudget = Math.max(250, Math.floor(budget.maxTriangles * share));
      const prevGeom = item.mesh.geometry;
      const decimated = decimateBufferGeometrySpatial(prevGeom, meshBudget);
      if (
        decimated !== prevGeom &&
        prevGeom &&
        !prevGeom.userData?.sharedAsset &&
        !prevGeom.userData?.isGlobalCache
      ) {
        try {
          prevGeom.dispose();
        } catch (_) {}
      }
      item.mesh.geometry = decimated;
    }
  }

  disposeUnusedMaterialsAndTextures(seenMats, rootScene, replacedBitmaps);
  return rootScene;
}

async function optimizePreservingRiggedHierarchyAsync(
  rootScene: THREE.Group,
  budget: ProfileBudget,
  isMobile: boolean
): Promise<THREE.Group> {
  const seenMats = new Set<THREE.Material>();
  const replacedBitmaps = new Set<ImageBitmap>();
  const matSigMap = new Map<string, THREE.Material>();
  const riggedMeshes: Array<{ mesh: THREE.Mesh; tris: number }> = [];
  let totalTris = 0;

  rootScene.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.geometry || !child.material) return;
    child.castShadow = budget.allowShadows;
    child.receiveShadow = budget.allowShadows;

    const mats = getMeshMaterials(child.material);
    const nextMats = mats.map((m) => {
      if (!seenMats.has(m)) {
        seenMats.add(m);
        optimizeMaterialTextures(m, budget, isMobile, replacedBitmaps);
      }
      const sig = buildMaterialSignature(m);
      const dedup = matSigMap.get(sig);
      if (dedup) return dedup;
      matSigMap.set(sig, m);
      return m;
    });
    child.material = Array.isArray(child.material) ? nextMats : nextMats[0];

    const tris = getTriangleCount(child.geometry);
    riggedMeshes.push({ mesh: child, tris });
    totalTris += tris;
  });

  if (totalTris > budget.maxTriangles * 1.15) {
    for (const item of riggedMeshes) {
      const share = item.tris / Math.max(1, totalTris);
      const meshBudget = Math.max(250, Math.floor(budget.maxTriangles * share));
      const prevGeom = item.mesh.geometry;
      const decimated = await decimateBufferGeometryAsync(prevGeom, meshBudget);
      if (
        decimated !== prevGeom &&
        prevGeom &&
        !prevGeom.userData?.sharedAsset &&
        !prevGeom.userData?.isGlobalCache
      ) {
        try {
          prevGeom.dispose();
        } catch (_) {}
      }
      item.mesh.geometry = decimated;
    }
  }

  disposeUnusedMaterialsAndTextures(seenMats, rootScene, replacedBitmaps);
  return rootScene;
}

function materialNeedsUv1(matObj: THREE.Material): boolean {
  const m = matObj as MaterialWithTextures;
  return Boolean(
    m.aoMap ||
      m.lightMap ||
      (m.map?.channel ?? 0) > 0 ||
      (m.normalMap?.channel ?? 0) > 0 ||
      (m.roughnessMap?.channel ?? 0) > 0 ||
      (m.emissiveMap?.channel ?? 0) > 0
  );
}

function prepareStaticEntriesFromScene(
  rootScene: THREE.Group,
  budget: ProfileBudget,
  isMobile: boolean,
  preserveRig: boolean,
  replacedBitmaps?: Set<ImageBitmap>
): {
  rawEntries: MeshEntry[];
  seenMats: Set<THREE.Material>;
  originalGeometries: Set<THREE.BufferGeometry>;
  hasActiveRig: boolean;
} {
  rootScene.updateMatrixWorld(true);

  if (preserveRig) {
    let hasActiveRig = false;
    rootScene.traverse((child: THREE.Object3D) => {
      if (!isMeshObject(child)) return;
      const hasRealMorph =
        Array.isArray(child.morphTargetInfluences) &&
        child.morphTargetInfluences.length > 0 &&
        child.geometry?.morphAttributes &&
        Object.keys(child.geometry.morphAttributes).length > 0;
      if (isSkinnedMeshObject(child) || hasRealMorph) {
        hasActiveRig = true;
      }
    });
    if (hasActiveRig) {
      return {
        rawEntries: [],
        seenMats: new Set<THREE.Material>(),
        originalGeometries: new Set<THREE.BufferGeometry>(),
        hasActiveRig: true,
      };
    }
  }

  const rootInverse = new THREE.Matrix4();
  if (Math.abs(rootScene.matrixWorld.determinant()) > 1e-10) {
    rootInverse.copy(rootScene.matrixWorld).invert();
  }
  const relMatrix = new THREE.Matrix4();

  const rawEntries: MeshEntry[] = [];
  const originalGeometries = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();

  rootScene.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.geometry || !child.material) return;
    const srcGeom = child.geometry;
    if (!srcGeom.getAttribute('position')) return;

    originalGeometries.add(srcGeom);
    relMatrix.multiplyMatrices(rootInverse, child.matrixWorld);
    const flipWinding = relMatrix.determinant() < 0;

    const bakedGeom =
      isSkinnedMeshObject(child) ||
      (Array.isArray(child.morphTargetInfluences) && child.morphTargetInfluences.length > 0)
        ? bakeSkinOrMorphIntoGeometry(child, srcGeom, false)
        : srcGeom;

    if (Array.isArray(child.material) && bakedGeom.groups.length > 0) {
      for (const grp of bakedGeom.groups) {
        const mat = child.material[grp.materialIndex ?? 0] || child.material[0];
        if (!mat || grp.count <= 0) continue;
        if (!seenMats.has(mat)) {
          seenMats.add(mat);
          optimizeMaterialTextures(mat, budget, isMobile, replacedBitmaps);
        }
        const subGeom = extractGroupSubGeometry(bakedGeom, grp.start, grp.count);
        subGeom.applyMatrix4(relMatrix);
        if (flipWinding) reverseTriangleWinding(subGeom);
        stripUnusedAttributes(subGeom, false, materialNeedsUv1(mat));
        rawEntries.push({ geometry: subGeom, material: mat });
      }
      if (bakedGeom !== srcGeom) bakedGeom.dispose();
    } else {
      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      if (!mat) {
        if (bakedGeom !== srcGeom) bakedGeom.dispose();
        return;
      }
      if (!seenMats.has(mat)) {
        seenMats.add(mat);
        optimizeMaterialTextures(mat, budget, isMobile, replacedBitmaps);
      }
      const clonedGeom = bakedGeom === srcGeom ? srcGeom.clone() : bakedGeom;
      clonedGeom.applyMatrix4(relMatrix);
      if (flipWinding) reverseTriangleWinding(clonedGeom);
      stripUnusedAttributes(clonedGeom, false, materialNeedsUv1(mat));
      if (!clonedGeom.getAttribute('normal')) {
        clonedGeom.computeVertexNormals();
      }
      rawEntries.push({ geometry: clonedGeom, material: mat });
    }
  });

  return { rawEntries, seenMats, originalGeometries, hasActiveRig: false };
}

/**
 * Optimiza de forma asíncrona una escena GLB recién parseada sin congelar el hilo principal.
 */
export async function optimizeGlbSceneAsync(
  rootScene: THREE.Group,
  profile: GlbOptimizationProfile,
  options?: OptimizeGlbOptions
): Promise<THREE.Group> {
  const isMobile = isMobileOptimizationTarget();
  const budget = getEffectiveBudget(profile, isMobile, options);
  const preserveRig = Boolean(options?.preserveRig);

  if (!preserveRig) {
    const fast = tryFastPathPreoptimizedMobile(rootScene, budget, isMobile, options);
    if (fast) {
      return fast;
    }
  }

  const replacedBitmaps = new Set<ImageBitmap>();
  const { rawEntries, seenMats, originalGeometries, hasActiveRig } =
    prepareStaticEntriesFromScene(rootScene, budget, isMobile, preserveRig, replacedBitmaps);

  if (hasActiveRig) {
    return await optimizePreservingRiggedHierarchyAsync(rootScene, budget, isMobile);
  }

  if (rawEntries.length === 0) {
    return rootScene;
  }

  await yieldToMainThread();

  const consolidatedEntries = consolidateEntriesMaterials(rawEntries, budget);

  await yieldToMainThread();

  const byMaterial = new Map<THREE.Material, MeshEntry[]>();
  for (const entry of consolidatedEntries) {
    const list = byMaterial.get(entry.material) || [];
    list.push(entry);
    byMaterial.set(entry.material, list);
  }

  const mergedMeshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; tris: number }> = [];
  let totalTris = 0;
  let mergeIdx = 0;

  for (const [mat, list] of byMaterial.entries()) {
    const mergedGeom = mergeMeshEntries(list);
    const tris = getTriangleCount(mergedGeom);
    if (tris > 0) {
      mergedMeshes.push({ geometry: mergedGeom, material: mat, tris });
      totalTris += tris;
    } else {
      mergedGeom.dispose();
    }
    mergeIdx += 1;
    if (mergeIdx % 4 === 0) {
      await yieldToMainThread();
    }
  }

  await yieldToMainThread();

  const optimizedGroup = new THREE.Group();
  let builtWithJointDecimation = false;
  if (totalTris > budget.maxTriangles * 1.15 && mergedMeshes.length > 1) {
    const jointInput = buildCombinedRawForJointDecimation(mergedMeshes);
    if (jointInput) {
      const decimatedRaw = await decimateRawArraysWithWorkerOrChunkedAsync(
        jointInput.combined,
        budget.maxTriangles
      );
      const splitGeos = splitCombinedRawToGeometries(decimatedRaw, jointInput.flags);
      for (let i = 0; i < mergedMeshes.length; i++) {
        try {
          mergedMeshes[i].geometry.dispose();
        } catch (_) {}
        const finalGeom = splitGeos[i];
        if (!finalGeom) continue;
        const mesh = new THREE.Mesh(finalGeom, mergedMeshes[i].material);
        mesh.castShadow = budget.allowShadows;
        mesh.receiveShadow = budget.allowShadows;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        optimizedGroup.add(mesh);
      }
      builtWithJointDecimation = true;
    }
  }

  if (!builtWithJointDecimation) {
    for (const item of mergedMeshes) {
      const posAttr = item.geometry.getAttribute('position');
      if (!posAttr || posAttr.count === 0) {
        item.geometry.dispose();
        continue;
      }
      const prevGeom = item.geometry;
      let finalGeom = prevGeom;
      if (totalTris > budget.maxTriangles * 1.15) {
        const share = item.tris / Math.max(1, totalTris);
        const meshBudget = Math.max(250, Math.floor(budget.maxTriangles * share));
        finalGeom = await decimateBufferGeometryAsync(prevGeom, meshBudget);
        if (finalGeom !== prevGeom) {
          try {
            prevGeom.dispose();
          } catch (_) {}
        }
      }

      const mesh = new THREE.Mesh(finalGeom, item.material);
      mesh.castShadow = budget.allowShadows;
      mesh.receiveShadow = budget.allowShadows;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      optimizedGroup.add(mesh);
    }
  }

  if (optimizedGroup.children.length === 0) {
    return rootScene;
  }

  originalGeometries.forEach((g) => {
    try {
      g.dispose();
    } catch (_) {}
  });
  disposeUnusedMaterialsAndTextures(seenMats, optimizedGroup, replacedBitmaps);

  return optimizedGroup;
}

/**
 * Versión síncrona de optimización GLB.
 */
export function optimizeGlbScene(
  rootScene: THREE.Group,
  profile: GlbOptimizationProfile,
  options?: OptimizeGlbOptions
): THREE.Group {
  const isMobile = isMobileOptimizationTarget();
  const budget = getEffectiveBudget(profile, isMobile, options);
  const preserveRig = Boolean(options?.preserveRig);

  if (!preserveRig) {
    const fast = tryFastPathPreoptimizedMobile(rootScene, budget, isMobile, options);
    if (fast) {
      return fast;
    }
  }

  const replacedBitmaps = new Set<ImageBitmap>();
  const { rawEntries, seenMats, originalGeometries, hasActiveRig } =
    prepareStaticEntriesFromScene(rootScene, budget, isMobile, preserveRig, replacedBitmaps);

  if (hasActiveRig) {
    return optimizePreservingRiggedHierarchy(rootScene, budget, isMobile);
  }

  if (rawEntries.length === 0) {
    return rootScene;
  }

  const consolidatedEntries = consolidateEntriesMaterials(rawEntries, budget);

  const byMaterial = new Map<THREE.Material, MeshEntry[]>();
  for (const entry of consolidatedEntries) {
    const list = byMaterial.get(entry.material) || [];
    list.push(entry);
    byMaterial.set(entry.material, list);
  }

  const mergedMeshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; tris: number }> = [];
  let totalTris = 0;

  for (const [mat, list] of byMaterial.entries()) {
    const mergedGeom = mergeMeshEntries(list);
    const tris = getTriangleCount(mergedGeom);
    if (tris > 0) {
      mergedMeshes.push({ geometry: mergedGeom, material: mat, tris });
      totalTris += tris;
    } else {
      mergedGeom.dispose();
    }
  }

  const optimizedGroup = new THREE.Group();
  let builtWithJointDecimation = false;
  if (totalTris > budget.maxTriangles * 1.15 && mergedMeshes.length > 1) {
    const jointInput = buildCombinedRawForJointDecimation(mergedMeshes);
    if (jointInput) {
      const decimatedRaw = decimateRawArraysFast(jointInput.combined, budget.maxTriangles);
      const splitGeos = splitCombinedRawToGeometries(decimatedRaw, jointInput.flags);
      for (let i = 0; i < mergedMeshes.length; i++) {
        try {
          mergedMeshes[i].geometry.dispose();
        } catch (_) {}
        const finalGeom = splitGeos[i];
        if (!finalGeom) continue;
        const mesh = new THREE.Mesh(finalGeom, mergedMeshes[i].material);
        mesh.castShadow = budget.allowShadows;
        mesh.receiveShadow = budget.allowShadows;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        optimizedGroup.add(mesh);
      }
      builtWithJointDecimation = true;
    }
  }

  if (!builtWithJointDecimation) {
    for (const item of mergedMeshes) {
      const posAttr = item.geometry.getAttribute('position');
      if (!posAttr || posAttr.count === 0) {
        item.geometry.dispose();
        continue;
      }
      const prevGeom = item.geometry;
      let finalGeom = prevGeom;
      if (totalTris > budget.maxTriangles * 1.15) {
        const share = item.tris / Math.max(1, totalTris);
        const meshBudget = Math.max(250, Math.floor(budget.maxTriangles * share));
        finalGeom = decimateBufferGeometrySpatial(prevGeom, meshBudget);
        if (finalGeom !== prevGeom) {
          try {
            prevGeom.dispose();
          } catch (_) {}
        }
      }

      const mesh = new THREE.Mesh(finalGeom, item.material);
      mesh.castShadow = budget.allowShadows;
      mesh.receiveShadow = budget.allowShadows;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      optimizedGroup.add(mesh);
    }
  }

  if (optimizedGroup.children.length === 0) {
    return rootScene;
  }

  originalGeometries.forEach((g) => {
    try {
      g.dispose();
    } catch (_) {}
  });
  disposeUnusedMaterialsAndTextures(seenMats, optimizedGroup, replacedBitmaps);

  return optimizedGroup;
}
