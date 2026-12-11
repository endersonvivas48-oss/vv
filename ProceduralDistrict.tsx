import React, { useMemo, useState, useEffect } from 'react';
import * as THREE from 'three';
import { Html } from './SafeHtml';
import {
  isMeshObject,
  markAsSharedAsset,
  markGeometryAsShared,
  markMaterialAsShared,
  disposeObject3DResources,
} from './ThreeSceneCleanup';
import { MAIN_CDN, MAIN_RAW } from './assetSources';
import {
  loadGltfFromUrl,
  getOrderedGlbUrlsForKey,
  markGlbUrlResult,
  isGlbLoadAbortError,
  getRepoGlbFilesAsync,
} from './gltfLoaderSingleton';
import {
  optimizeGlbSceneAsync,
  isMobileOptimizationTarget,
  isPreoptimizedMobileGlbUrl,
} from './glbRuntimeOptimizer';
import { mergeStaticGeometries } from './InstancedGlbGroup';

interface ProceduralDistrictProps {
  id: string;
  name: string;
  label: string;
  type: 'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN';
  position: [number, number, number];
  rotationY?: number;
  isModalActive?: boolean;
  isEditorMode?: boolean;
  onEditorSelect?: () => void;
  onEnterBuilding?: () => void;
}

// URLs de modelos 3D GLB oficiales
const DISTRICT_GLB_URLS: Record<string, string[]> = {
  TAVERN: [
    `${MAIN_CDN}/taverna.glb`,
    `${MAIN_RAW}/taverna.glb`,
  ],
  FORGE: [
    `${MAIN_CDN}/forja.glb`,
    `${MAIN_RAW}/forja.glb`,
  ],
  // temd.glb pesa 20.66 MB: jsDelivr rechaza archivos > 20 MB con 403,
  // por eso el espejo raw se intenta primero.
  SHOP: [
    `${MAIN_RAW}/temd.glb`,
    `${MAIN_CDN}/temd.glb`,
  ],
  ARENA: [
    `${MAIN_CDN}/coli.glb`,
    `${MAIN_RAW}/coli.glb`,
  ],
};

const DISTRICT_DISCOVERY_TOKENS: Record<'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN', string[]> = {
  TAVERN: ['tavern', 'tabern', 'posada', 'meson'],
  FORGE: ['forja', 'forge', 'taller', 'herrer'],
  SHOP: ['temd', 'tienda', 'shop', 'bazar'],
  ARENA: ['coli', 'arena', 'coliseo'],
};

const DISTRICT_TARGET_SIZES: Record<string, number> = {
  TAVERN: 20.0,
  FORGE: 19.0,
  SHOP: 22.0,
  ARENA: 32.0,
};

const cachedGlbScenes: Record<string, THREE.Group | null> = {};
const glbLoadPromises: Record<string, Promise<THREE.Group | null> | null> = {};
const districtSettledMap: Record<string, boolean> = {};
const districtAttemptedMap: Record<string, boolean> = {};
const districtEpochs: Record<string, number> = {};
const districtAbortControllers: Record<string, AbortController | null> = {};

export function isDistrictGlbSettled(type: 'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN'): boolean {
  return Boolean((districtSettledMap[type] && cachedGlbScenes[type]) || districtAttemptedMap[type]);
}

function getMeshTriangleCount(geom: THREE.BufferGeometry): number {
  const idx = geom.getIndex();
  if (idx) return Math.floor(idx.count / 3);
  const pos = geom.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

function isNonMeshRenderable(obj: THREE.Object3D): boolean {
  const rec = obj as THREE.Object3D & {
    isLine?: boolean;
    isLineSegments?: boolean;
    isLineLoop?: boolean;
    isPoints?: boolean;
    isSprite?: boolean;
  };
  return Boolean(
    rec.isLine || rec.isLineSegments || rec.isLineLoop || rec.isPoints || rec.isSprite
  );
}

function hasOnlyInvisibleMaterials(mesh: THREE.Mesh): boolean {
  const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
  if (mats.length === 0) return false;
  return mats.every((mat) => {
    const m = mat as THREE.Material & { transparent?: boolean; opacity?: number };
    return m.visible === false || (Boolean(m.transparent) && typeof m.opacity === 'number' && m.opacity <= 0.02);
  });
}

interface RobustVertexBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  p02X: number;
  p98X: number;
  p10X: number;
  p90X: number;
  p02Y: number;
  p98Y: number;
  p10Y: number;
  p90Y: number;
  p02Z: number;
  p98Z: number;
  p10Z: number;
  p90Z: number;
  sampleCount: number;
}

function computeRobustWorldVertexBounds(meshes: THREE.Mesh[]): RobustVertexBounds | null {
  let totalVerts = 0;
  for (const m of meshes) {
    const pos = m.geometry?.getAttribute?.('position');
    if (pos && pos.count >= 3) {
      totalVerts += pos.count;
    }
  }
  if (totalVerts < 3) return null;

  const sampleStride = Math.max(1, Math.floor(totalVerts / 24000));
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const tmpV = new THREE.Vector3();

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let globalIdx = 0;

  for (const m of meshes) {
    const pos = m.geometry?.getAttribute?.('position');
    if (!pos || pos.count < 3) continue;
    m.updateMatrixWorld(true);
    for (let i = 0; i < pos.count; i++) {
      tmpV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld);
      if (Number.isFinite(tmpV.x) && Number.isFinite(tmpV.y) && Number.isFinite(tmpV.z)) {
        if (tmpV.x < minX) minX = tmpV.x;
        if (tmpV.x > maxX) maxX = tmpV.x;
        if (tmpV.y < minY) minY = tmpV.y;
        if (tmpV.y > maxY) maxY = tmpV.y;
        if (tmpV.z < minZ) minZ = tmpV.z;
        if (tmpV.z > maxZ) maxZ = tmpV.z;
        if (globalIdx % sampleStride === 0) {
          xs.push(tmpV.x);
          ys.push(tmpV.y);
          zs.push(tmpV.z);
        }
        globalIdx += 1;
      }
    }
  }

  if (xs.length < 3 || !Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(minZ)) {
    return null;
  }

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  zs.sort((a, b) => a - b);

  const q = (arr: number[], p: number) =>
    arr[Math.min(arr.length - 1, Math.max(0, Math.floor((arr.length - 1) * p)))];

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    p02X: q(xs, 0.02),
    p98X: q(xs, 0.98),
    p10X: q(xs, 0.1),
    p90X: q(xs, 0.9),
    p02Y: q(ys, 0.02),
    p98Y: q(ys, 0.98),
    p10Y: q(ys, 0.1),
    p90Y: q(ys, 0.9),
    p02Z: q(zs, 0.02),
    p98Z: q(zs, 0.98),
    p10Z: q(zs, 0.1),
    p90Z: q(zs, 0.9),
    sampleCount: xs.length,
  };
}

function pruneOutlierMeshesAndVertices(rootScene: THREE.Group): void {
  rootScene.updateMatrixWorld(true);

  const nonMeshJunk: THREE.Object3D[] = [];
  const meshEntries: Array<{
    mesh: THREE.Mesh;
    box: THREE.Box3;
    center: THREE.Vector3;
    size: THREE.Vector3;
    diag: number;
    tris: number;
  }> = [];

  const invalidMeshes: THREE.Mesh[] = [];
  rootScene.traverse((child: THREE.Object3D) => {
    if (isNonMeshRenderable(child)) {
      nonMeshJunk.push(child);
      return;
    }
    if (!isMeshObject(child)) return;
    if (!child.visible || !child.geometry || hasOnlyInvisibleMaterials(child)) {
      invalidMeshes.push(child);
      return;
    }
    const pos = child.geometry.getAttribute?.('position');
    if (!pos || pos.count < 3) {
      invalidMeshes.push(child);
      return;
    }
    // Recalcular boundingBox desde los vértices reales (evita min/max obsoletos de GLB/Meshopt)
    try {
      child.geometry.computeBoundingBox();
    } catch (_) {}
    const box = new THREE.Box3().setFromObject(child);
    if (box.isEmpty()) {
      invalidMeshes.push(child);
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    const diag = size.length();
    if (!Number.isFinite(diag) || diag <= 1e-5) {
      invalidMeshes.push(child);
      return;
    }
    meshEntries.push({
      mesh: child,
      box,
      center: box.getCenter(new THREE.Vector3()),
      size,
      diag,
      tris: Math.max(1, getMeshTriangleCount(child.geometry)),
    });
  });

  if (nonMeshJunk.length > 0) {
    for (const junk of nonMeshJunk) {
      junk.visible = false;
      junk.removeFromParent();
    }
  }

  if (meshEntries.length > 0 && invalidMeshes.length > 0) {
    for (const bad of invalidMeshes) {
      bad.visible = false;
      bad.removeFromParent();
    }
  }

  if (meshEntries.length === 0) return;

  // 1. Poda de sub-mallas atípicas desconectadas (marcadores, planos de sombra o fragmentos flotantes)
  if (meshEntries.length > 1) {
    const totalTris = meshEntries.reduce((acc, m) => acc + m.tris, 0);
    // Elegir la malla principal por cantidad de triángulos (evita que un plano gigante de 2 tris sea ancla)
    const anchor = [...meshEntries].sort((a, b) => b.tris - a.tris || b.diag - a.diag)[0];

    const coreBox = anchor.box.clone();
    const expandedCore = anchor.box
      .clone()
      .expandByScalar(Math.max(anchor.diag * 0.55, 1e-3));

    const kept = new Set<THREE.Mesh>([anchor.mesh]);
    let changed = true;
    while (changed) {
      changed = false;
      const coreCenter = coreBox.getCenter(new THREE.Vector3());
      for (const entry of meshEntries) {
        if (kept.has(entry.mesh)) continue;
        const isSignificant = entry.tris >= totalTris * 0.12;
        if (
          expandedCore.intersectsBox(entry.box) ||
          (isSignificant && entry.center.distanceTo(coreCenter) <= anchor.diag * 1.45)
        ) {
          kept.add(entry.mesh);
          coreBox.union(entry.box);
          expandedCore
            .copy(coreBox)
            .expandByScalar(Math.max(coreBox.getSize(new THREE.Vector3()).length() * 0.45, 1e-3));
          changed = true;
        }
      }
    }

    for (const entry of meshEntries) {
      if (kept.has(entry.mesh)) continue;
      if (entry.tris < totalTris * 0.15 && !expandedCore.intersectsBox(entry.box)) {
        entry.mesh.visible = false;
        entry.mesh.removeFromParent();
      }
    }
  }

  // 2. Poda de triángulos/vértices atípicos (escaneo exacto 100% de min/max + cuantiles p02/p10/p90/p98)
  rootScene.updateMatrixWorld(true);
  const remainingMeshes: THREE.Mesh[] = [];
  rootScene.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.visible || !child.geometry) return;
    const pos = child.geometry.getAttribute?.('position');
    if (pos && pos.count >= 3) {
      remainingMeshes.push(child);
    }
  });
  if (remainingMeshes.length === 0) return;

  const stats = computeRobustWorldVertexBounds(remainingMeshes);
  if (!stats || stats.sampleCount < 24) return;

  const span96X = Math.max(1e-4, stats.p98X - stats.p02X);
  const span80X = Math.max(1e-4, stats.p90X - stats.p10X);
  const span96Y = Math.max(1e-4, stats.p98Y - stats.p02Y);
  const span80Y = Math.max(1e-4, stats.p90Y - stats.p10Y);
  const span96Z = Math.max(1e-4, stats.p98Z - stats.p02Z);
  const span80Z = Math.max(1e-4, stats.p90Z - stats.p10Z);

  const trimLowX10 = stats.p10X - stats.minX > span80X * 0.85;
  const trimLowX02 = stats.p02X - stats.minX > span96X * 0.45;
  const trimHighX90 = stats.maxX - stats.p90X > span80X * 0.85;
  const trimHighX98 = stats.maxX - stats.p98X > span96X * 0.45;

  const trimLowY10 = stats.p10Y - stats.minY > span80Y * 0.65;
  const trimLowY02 = stats.p02Y - stats.minY > span96Y * 0.18;
  const trimHighY90 = stats.maxY - stats.p90Y > span80Y * 0.85;
  const trimHighY98 = stats.maxY - stats.p98Y > span96Y * 0.45;

  const trimLowZ10 = stats.p10Z - stats.minZ > span80Z * 0.85;
  const trimLowZ02 = stats.p02Z - stats.minZ > span96Z * 0.45;
  const trimHighZ90 = stats.maxZ - stats.p90Z > span80Z * 0.85;
  const trimHighZ98 = stats.maxZ - stats.p98Z > span96Z * 0.45;

  if (
    !trimLowX10 &&
    !trimLowX02 &&
    !trimHighX90 &&
    !trimHighX98 &&
    !trimLowY10 &&
    !trimLowY02 &&
    !trimHighY90 &&
    !trimHighY98 &&
    !trimLowZ10 &&
    !trimLowZ02 &&
    !trimHighZ90 &&
    !trimHighZ98
  ) {
    return;
  }

  const safeMinX = Math.max(
    trimLowX10 ? stats.p10X - span80X * 0.35 : -Infinity,
    trimLowX02 ? stats.p02X - span96X * 0.2 : -Infinity
  );
  const safeMaxX = Math.min(
    trimHighX90 ? stats.p90X + span80X * 0.35 : Infinity,
    trimHighX98 ? stats.p98X + span96X * 0.2 : Infinity
  );
  const safeMinY = Math.max(
    trimLowY10 ? stats.p10Y - span80Y * 0.28 : -Infinity,
    trimLowY02 ? stats.p02Y - span96Y * 0.06 : -Infinity
  );
  const safeMaxY = Math.min(
    trimHighY90 ? stats.p90Y + span80Y * 0.35 : Infinity,
    trimHighY98 ? stats.p98Y + span96Y * 0.2 : Infinity
  );
  const safeMinZ = Math.max(
    trimLowZ10 ? stats.p10Z - span80Z * 0.35 : -Infinity,
    trimLowZ02 ? stats.p02Z - span96Z * 0.2 : -Infinity
  );
  const safeMaxZ = Math.min(
    trimHighZ90 ? stats.p90Z + span80Z * 0.35 : Infinity,
    trimHighZ98 ? stats.p98Z + span96Z * 0.2 : Infinity
  );

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  const perMeshResults = remainingMeshes.map((m) => {
    const geom = m.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) return { mesh: m, triCount: 0, dropped: 0, keptIndices: [] as number[], keptGroupIds: [] as number[] };
    const idx = geom.getIndex();
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    if (triCount === 0) {
      return { mesh: m, triCount: 0, dropped: 0, keptIndices: [] as number[], keptGroupIds: [] as number[] };
    }

    const hasGroups = Array.isArray(geom.groups) && geom.groups.length > 0;
    const findGroupMatIdx = (indexPos: number): number => {
      if (!hasGroups) return 0;
      for (let g = 0; g < geom.groups.length; g++) {
        const grp = geom.groups[g];
        if (indexPos >= grp.start && indexPos < grp.start + grp.count) {
          return grp.materialIndex ?? 0;
        }
      }
      return 0;
    };

    const keptIndices: number[] = [];
    const keptGroupIds: number[] = [];
    let dropped = 0;

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      vA.set(pos.getX(i0), pos.getY(i0), pos.getZ(i0)).applyMatrix4(m.matrixWorld);
      vB.set(pos.getX(i1), pos.getY(i1), pos.getZ(i1)).applyMatrix4(m.matrixWorld);
      vC.set(pos.getX(i2), pos.getY(i2), pos.getZ(i2)).applyMatrix4(m.matrixWorld);

      const cx = (vA.x + vB.x + vC.x) / 3;
      const cy = (vA.y + vB.y + vC.y) / 3;
      const cz = (vA.z + vB.z + vC.z) / 3;

      const inside =
        Number.isFinite(cx) &&
        Number.isFinite(cy) &&
        Number.isFinite(cz) &&
        cx >= safeMinX &&
        cx <= safeMaxX &&
        cy >= safeMinY &&
        cy <= safeMaxY &&
        cz >= safeMinZ &&
        cz <= safeMaxZ;

      if (inside) {
        keptIndices.push(i0, i1, i2);
        if (hasGroups) {
          keptGroupIds.push(findGroupMatIdx(t * 3));
        }
      } else {
        dropped++;
      }
    }

    return { mesh: m, triCount, dropped, keptIndices, keptGroupIds };
  });

  const meshesWithKeptGeometry = perMeshResults.filter((r) => r.keptIndices.length >= 3).length;

  for (const res of perMeshResults) {
    const { mesh: m, triCount, dropped, keptIndices, keptGroupIds } = res;
    if (dropped === 0 || triCount === 0) continue;

    // Si una sub-malla entera quedó fuera del núcleo y existen otras mallas válidas, eliminarla por completo
    if (keptIndices.length < 3 && meshesWithKeptGeometry > 0) {
      m.visible = false;
      m.removeFromParent();
      continue;
    }

    if (keptIndices.length >= 3 && dropped < triCount * 0.65) {
      const geom = m.geometry;
      const pos = geom.getAttribute('position');
      const norm = geom.getAttribute('normal');
      const uv = geom.getAttribute('uv');
      const uv1 = geom.getAttribute('uv1');
      const col = geom.getAttribute('color');
      const remap = new Map<number, number>();
      const outPos: number[] = [];
      const outNorm: number[] = [];
      const outUv: number[] = [];
      const outUv1: number[] = [];
      const outCol: number[] = [];
      const outIdx: number[] = [];

      const mapVert = (origIdx: number): number => {
        let mapped = remap.get(origIdx);
        if (mapped === undefined) {
          mapped = remap.size;
          remap.set(origIdx, mapped);
          outPos.push(pos.getX(origIdx), pos.getY(origIdx), pos.getZ(origIdx));
          if (norm) outNorm.push(norm.getX(origIdx), norm.getY(origIdx), norm.getZ(origIdx));
          if (uv) outUv.push(uv.getX(origIdx), uv.getY(origIdx));
          if (uv1) outUv1.push(uv1.getX(origIdx), uv1.getY(origIdx));
          if (col) outCol.push(col.getX(origIdx), col.getY(origIdx), col.getZ(origIdx));
        }
        return mapped;
      };

      const nextGeom = new THREE.BufferGeometry();
      if (keptGroupIds.length > 0 && Array.isArray(geom.groups) && geom.groups.length > 0) {
        const byMat = new Map<number, number[]>();
        for (let t = 0; t < keptGroupIds.length; t++) {
          const matId = keptGroupIds[t];
          let bucket = byMat.get(matId);
          if (!bucket) {
            bucket = [];
            byMat.set(matId, bucket);
          }
          bucket.push(keptIndices[t * 3], keptIndices[t * 3 + 1], keptIndices[t * 3 + 2]);
        }
        for (const [matId, indices] of byMat.entries()) {
          const start = outIdx.length;
          for (const origIdx of indices) {
            outIdx.push(mapVert(origIdx));
          }
          nextGeom.addGroup(start, indices.length, matId);
        }
      } else {
        for (const origIdx of keptIndices) {
          outIdx.push(mapVert(origIdx));
        }
      }

      nextGeom.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
      if (norm) nextGeom.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
      else nextGeom.computeVertexNormals();
      if (uv) nextGeom.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
      if (uv1) nextGeom.setAttribute('uv1', new THREE.Float32BufferAttribute(outUv1, 2));
      if (col) nextGeom.setAttribute('color', new THREE.Float32BufferAttribute(outCol, 3));
      nextGeom.setIndex(outIdx);
      nextGeom.computeBoundingBox();
      nextGeom.computeBoundingSphere();
      m.geometry = nextGeom;
      if (!geom.userData?.sharedAsset && !geom.userData?.isGlobalCache) {
        try {
          geom.dispose();
        } catch (_) {}
      }
    }
  }
}

function hasRenderableGeometry(group: THREE.Object3D): boolean {
  let validMeshes = 0;
  group.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.visible || !child.geometry) return;
    const pos = child.geometry.getAttribute?.('position');
    if (pos && pos.count >= 3) {
      validMeshes += 1;
    }
  });
  return validMeshes > 0;
}

function buildSafeNormalizedDistrictWrapper(
  rawScene: THREE.Group,
  targetSize: number,
  type?: 'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN',
  skipPrune = false
): THREE.Group | null {
  const innerGroup = new THREE.Group();
  innerGroup.add(rawScene);
  if (!skipPrune) {
    pruneOutlierMeshesAndVertices(innerGroup);
  }
  if (!hasRenderableGeometry(innerGroup)) {
    innerGroup.remove(rawScene);
    return null;
  }

  innerGroup.position.set(0, 0, 0);
  innerGroup.rotation.set(0, 0, 0);
  innerGroup.scale.set(1, 1, 1);
  innerGroup.updateMatrixWorld(true);

  const visibleMeshes: THREE.Mesh[] = [];
  innerGroup.traverse((child: THREE.Object3D) => {
    if (!isMeshObject(child) || !child.visible || !child.geometry || hasOnlyInvisibleMaterials(child)) return;
    const pos = child.geometry.getAttribute?.('position');
    if (pos && pos.count >= 3) {
      try {
        child.geometry.computeBoundingBox();
      } catch (_) {}
      visibleMeshes.push(child);
    }
  });

  const stats = computeRobustWorldVertexBounds(visibleMeshes);
  if (!stats) {
    innerGroup.remove(rawScene);
    return null;
  }

  // Usar límites robustos ante cualquier vértice atípico residual para que nunca
  // encoja ni haga flotar el edificio sobre el suelo (especialmente en GLBs móviles)
  const coreSpanX = Math.max(1e-4, stats.p98X - stats.p02X);
  const coreSpanY = Math.max(1e-4, stats.p98Y - stats.p02Y);
  const coreSpanZ = Math.max(1e-4, stats.p98Z - stats.p02Z);

  const effMinX = stats.p02X - stats.minX > coreSpanX * 0.25 ? stats.p02X : stats.minX;
  const effMaxX = stats.maxX - stats.p98X > coreSpanX * 0.25 ? stats.p98X : stats.maxX;
  const effMinY = stats.p02Y - stats.minY > coreSpanY * 0.06 ? stats.p02Y : stats.minY;
  const effMaxY = stats.maxY - stats.p98Y > coreSpanY * 0.25 ? stats.p98Y : stats.maxY;
  const effMinZ = stats.p02Z - stats.minZ > coreSpanZ * 0.25 ? stats.p02Z : stats.minZ;
  const effMaxZ = stats.maxZ - stats.p98Z > coreSpanZ * 0.25 ? stats.p98Z : stats.maxZ;

  const sizeX = Math.max(0, effMaxX - effMinX);
  const sizeY = Math.max(0, effMaxY - effMinY);
  const sizeZ = Math.max(0, effMaxZ - effMinZ);
  const centerX = (effMinX + effMaxX) * 0.5;
  const centerZ = (effMinZ + effMaxZ) * 0.5;

  const footprintMax = Math.max(sizeX, sizeZ);
  const maxDim = Math.max(sizeX, sizeY, sizeZ);
  const normDim =
    type === 'TAVERN' && footprintMax > 0.01
      ? Math.max(footprintMax, sizeY * 0.72)
      : maxDim;

  if (
    !Number.isFinite(normDim) ||
    normDim <= 0.001 ||
    !Number.isFinite(centerX) ||
    !Number.isFinite(effMinY) ||
    !Number.isFinite(centerZ)
  ) {
    innerGroup.remove(rawScene);
    return null;
  }

  const scale = targetSize / normDim;
  // Asentar la base ligeramente a -0.02 para evitar cualquier rendija visual sobre el empedrado
  innerGroup.position.set(-centerX * scale, -effMinY * scale - 0.02, -centerZ * scale);
  innerGroup.scale.set(scale, scale, scale);
  const wrapper = new THREE.Group();
  wrapper.add(innerGroup);
  markAsSharedAsset(wrapper);
  return wrapper;
}

// Carga bajo demanda perezosa unificada (sin descargar modelos al importar el archivo)
export function loadDistrictGlbModel(type: 'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN'): Promise<THREE.Group | null> {
  if (cachedGlbScenes[type]) {
    districtSettledMap[type] = true;
    districtAttemptedMap[type] = true;
    return Promise.resolve(cachedGlbScenes[type]);
  }
  if (glbLoadPromises[type]) {
    return glbLoadPromises[type]!;
  }

  const loadEpoch = districtEpochs[type] || 0;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  districtAbortControllers[type] = controller;

  const glbCacheKey = `glb_district_v3_${type}_${isMobileOptimizationTarget() ? 'm' : 'd'}`;
  const rawCandidateUrls = DISTRICT_GLB_URLS[type] || [];
  const urls = getOrderedGlbUrlsForKey(rawCandidateUrls, glbCacheKey);
  const targetSize = DISTRICT_TARGET_SIZES[type] || 32.0;

  const tryLoadFromUrlList = async (candidateUrls: string[]): Promise<THREE.Group | null> => {
    for (const url of candidateUrls) {
      if (loadEpoch !== (districtEpochs[type] || 0) || controller?.signal.aborted) {
        return null;
      }
      try {
        const gltf = await loadGltfFromUrl(url, controller?.signal);

        if (loadEpoch !== (districtEpochs[type] || 0) || controller?.signal.aborted) {
          if (gltf?.scene) disposeObject3DResources(gltf.scene, true);
          return null;
        }

        if (gltf && gltf.scene) {
          const rawScene = gltf.scene as THREE.Group;
          pruneOutlierMeshesAndVertices(rawScene);
          let root: THREE.Group = rawScene;
          try {
            const optimized = await optimizeGlbSceneAsync(rawScene, 'HERO_BUILDING', {
              preoptimizedMobile: isPreoptimizedMobileGlbUrl(url),
            });
            if (optimized && optimized.children.length > 0 && hasRenderableGeometry(optimized)) {
              root = optimized;
            }
          } catch (_) {
            root = rawScene;
          }

          if (loadEpoch !== (districtEpochs[type] || 0) || controller?.signal.aborted) {
            disposeObject3DResources(root, true);
            if (root !== rawScene) disposeObject3DResources(rawScene, true);
            return null;
          }

          let wrapper = buildSafeNormalizedDistrictWrapper(
            root,
            targetSize,
            type,
            root === rawScene
          );
          if (!wrapper && root !== rawScene) {
            disposeObject3DResources(root, true);
            wrapper = buildSafeNormalizedDistrictWrapper(rawScene, targetSize, type, true);
          }

          if (!wrapper) {
            console.warn(`[ProceduralDistrict:${type}] Geometría inválida al normalizar ${url}`);
            disposeObject3DResources(rawScene, true);
            markGlbUrlResult(glbCacheKey, url, false);
            continue;
          }

          markGlbUrlResult(glbCacheKey, url, true);
          cachedGlbScenes[type] = wrapper;
          districtSettledMap[type] = true;
          districtAttemptedMap[type] = true;
          return wrapper;
        }
      } catch (err) {
        if (
          loadEpoch !== (districtEpochs[type] || 0) ||
          isGlbLoadAbortError(err) ||
          controller?.signal.aborted
        ) {
          return null;
        }
        console.warn(`[ProceduralDistrict:${type}] Error cargando ${url}:`, err);
        markGlbUrlResult(glbCacheKey, url, false);
      }
    }
    return null;
  };

  let promise: Promise<THREE.Group | null> | null = null;
  promise = (async (): Promise<THREE.Group | null> => {
    const loadedPrimary = await tryLoadFromUrlList(urls);
    if (loadedPrimary) return loadedPrimary;
    if (loadEpoch !== (districtEpochs[type] || 0) || controller?.signal.aborted) {
      return null;
    }

    // Descubrimiento en vivo en el repositorio si las rutas canónicas fallaron (ej. cambio de nombre o subcarpeta)
    const repoGlbs = await getRepoGlbFilesAsync().catch(() => [] as string[]);
    if (loadEpoch !== (districtEpochs[type] || 0) || controller?.signal.aborted) {
      return null;
    }
    if (repoGlbs.length > 0) {
      const tokens = DISTRICT_DISCOVERY_TOKENS[type] || [];
      const seen = new Set(urls);
      const discoveredUrls: string[] = [];
      for (const relPath of repoGlbs) {
        const lower = relPath.toLowerCase();
        if (tokens.some((tok) => lower.includes(tok))) {
          const clean = relPath.replace(/^\/+/, '');
          for (const candidate of [`${MAIN_CDN}/${clean}`, `${MAIN_RAW}/${clean}`]) {
            if (!seen.has(candidate)) {
              seen.add(candidate);
              discoveredUrls.push(candidate);
            }
          }
        }
      }
      if (discoveredUrls.length > 0) {
        const loadedDiscovered = await tryLoadFromUrlList(
          getOrderedGlbUrlsForKey(discoveredUrls, glbCacheKey)
        );
        if (loadedDiscovered) return loadedDiscovered;
      }
    }

    if (loadEpoch === (districtEpochs[type] || 0)) {
      districtSettledMap[type] = false;
      districtAttemptedMap[type] = true;
    }
    return null;
  })().finally(() => {
    if (glbLoadPromises[type] === promise) {
      glbLoadPromises[type] = null;
    }
    if (districtAbortControllers[type] === controller) {
      districtAbortControllers[type] = null;
    }
  });

  glbLoadPromises[type] = promise;
  return promise;
}

export function disposeDistrictGlbAssets(): void {
  (['ARENA', 'SHOP', 'FORGE', 'TAVERN'] as const).forEach((type) => {
    districtEpochs[type] = (districtEpochs[type] || 0) + 1;
    const controller = districtAbortControllers[type];
    if (controller) {
      try {
        controller.abort();
      } catch (_) {}
      districtAbortControllers[type] = null;
    }
    const cached = cachedGlbScenes[type];
    if (cached) {
      disposeObject3DResources(cached, true);
    }
    cachedGlbScenes[type] = null;
    glbLoadPromises[type] = null;
    districtSettledMap[type] = false;
    districtAttemptedMap[type] = false;
  });
}

function useDistrictModel(type: 'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN'): THREE.Group | null {
  const [model, setModel] = useState<THREE.Group | null>(() => cachedGlbScenes[type] || null);

  useEffect(() => {
    let isMounted = true;
    if (cachedGlbScenes[type]) {
      setModel(cachedGlbScenes[type]);
      return;
    }

    loadDistrictGlbModel(type).then((scene) => {
      if (isMounted && scene) {
        setModel(scene);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [type]);

  return model;
}

// Caché perezosa por tipo de distrito: se construye solo si un edificio necesita fallback mientras carga o tras fallo de CDN
const districtFallbackCache: Partial<Record<'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN', THREE.Group>> = {};

function getDistrictFallbackTemplate(type: 'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN'): THREE.Group {
  const cached = districtFallbackCache[type];
  if (cached) return cached;

  const isMobile = isMobileOptimizationTarget();
  const group = new THREE.Group();

  const stoneMat = markMaterialAsShared(
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85 })
  );
  const goldMat = markMaterialAsShared(
    new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.85, roughness: 0.25 })
  );

  if (type === 'ARENA') {
    const wallGeo = mergeStaticGeometries([
      { geometry: new THREE.CylinderGeometry(23.5, 25.0, 1.2, 16), position: [0, 0.6, 0] },
      { geometry: new THREE.CylinderGeometry(21.0, 22.0, 10.5, 16), position: [0, 6.45, 0] },
      { geometry: new THREE.TorusGeometry(21.4, 0.8, 6, 16), position: [0, 11.9, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: new THREE.BoxGeometry(9.0, 9.5, 4.5), position: [0, 4.75, 20.5] },
    ]);
    const roofGeo = mergeStaticGeometries([
      { geometry: new THREE.CylinderGeometry(22.2, 22.5, 1.4, 16), position: [0, 12.7, 0] },
      { geometry: new THREE.ConeGeometry(4.5, 4.0, 8), position: [-9.0, 13.5, 18.0] },
      { geometry: new THREE.ConeGeometry(4.5, 4.0, 8), position: [9.0, 13.5, 18.0] },
    ]);
    const portalGeo = markGeometryAsShared(new THREE.BoxGeometry(4.6, 6.2, 1.2));
    portalGeo.translate(0, 3.1, 22.6);

    const roofMat = markMaterialAsShared(new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.6 }));
    const portalMat = markMaterialAsShared(
      new THREE.MeshStandardMaterial({ color: '#451a03', emissive: '#ef4444', emissiveIntensity: 0.35 })
    );

    [
      new THREE.Mesh(wallGeo, stoneMat),
      new THREE.Mesh(roofGeo, roofMat),
      new THREE.Mesh(portalGeo, portalMat),
    ].forEach((m) => {
      m.castShadow = !isMobile;
      m.receiveShadow = !isMobile;
      group.add(m);
    });
  } else {
    const isTavern = type === 'TAVERN';
    const isForge = type === 'FORGE';
    const w = type === 'SHOP' ? 24 : 21;
    const d = type === 'SHOP' ? 22 : 19;
    const h = type === 'SHOP' ? 10 : 8.5;
    const doorZ = isTavern ? -d / 2 - 0.3 : d / 2 + 0.3;

    const wallColor = isTavern ? '#78350f' : isForge ? '#334155' : '#3b2d54';
    const roofColor = isTavern ? '#92400e' : isForge ? '#0369a1' : '#581c87';

    const bodyGeo = mergeStaticGeometries([
      { geometry: new THREE.BoxGeometry(w + 2.2, 0.9, d + 2.2), position: [0, 0.45, 0] },
      { geometry: new THREE.BoxGeometry(w, h, d), position: [0, h / 2 + 0.9, 0] },
      { geometry: new THREE.CylinderGeometry(2.8, 3.0, h + 3.2, 10), position: [-w / 2 + 1.4, (h + 3.2) / 2, d / 2 - 1.4] },
      { geometry: new THREE.CylinderGeometry(2.8, 3.0, h + 3.2, 10), position: [w / 2 - 1.4, (h + 3.2) / 2, d / 2 - 1.4] },
    ]);
    const roofGeo = mergeStaticGeometries([
      {
        geometry: new THREE.ConeGeometry(Math.max(w, d) * 0.78, 6.8, 4),
        position: [0, h + 4.3, 0],
        rotation: [0, Math.PI / 4, 0],
      },
      { geometry: new THREE.ConeGeometry(3.3, 3.6, 10), position: [-w / 2 + 1.4, h + 5.0, d / 2 - 1.4] },
      { geometry: new THREE.ConeGeometry(3.3, 3.6, 10), position: [w / 2 - 1.4, h + 5.0, d / 2 - 1.4] },
    ]);
    const trimGeo = mergeStaticGeometries([
      { geometry: new THREE.BoxGeometry(3.8, 5.2, 0.8), position: [0, 3.0, doorZ] },
      { geometry: new THREE.SphereGeometry(0.65, 8, 8), position: [0, h + 7.9, 0] },
    ]);

    const bodyMat = markMaterialAsShared(new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.82 }));
    const roofMat = markMaterialAsShared(new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.6 }));

    [
      new THREE.Mesh(bodyGeo, bodyMat),
      new THREE.Mesh(roofGeo, roofMat),
      new THREE.Mesh(trimGeo, goldMat),
    ].forEach((m) => {
      m.castShadow = !isMobile;
      m.receiveShadow = !isMobile;
      group.add(m);
    });
  }

  districtFallbackCache[type] = markAsSharedAsset(group);
  return districtFallbackCache[type]!;
}

const DISTRICT_DISPLAY_CONFIG: Record<
  'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN',
  {
    rotationY: number;
    labelPos: [number, number, number];
    isArena?: boolean;
  }
> = {
  TAVERN: { rotationY: Math.PI, labelPos: [0, 5.6, -7.5] },
  FORGE: { rotationY: -Math.PI / 2, labelPos: [0, 5.6, 7.5] },
  SHOP: { rotationY: Math.PI / 2, labelPos: [0, 6.2, 8.0] },
  ARENA: { rotationY: 0, labelPos: [0, 3.2, 13.5], isArena: true },
};

export function ProceduralDistrict({
  label,
  type,
  position,
  rotationY,
  isModalActive = false,
  isEditorMode = false,
  onEditorSelect,
  onEnterBuilding,
}: ProceduralDistrictProps) {
  const districtModel = useDistrictModel(type);
  const displayMesh = useMemo(() => {
    const src = districtModel || getDistrictFallbackTemplate(type);
    return src.clone(true);
  }, [districtModel, type]);

  const cfg = DISTRICT_DISPLAY_CONFIG[type];
  const effectiveRotY = typeof rotationY === 'number' ? rotationY : cfg.rotationY;

  return (
    <group
      position={position}
      rotation={[0, effectiveRotY, 0]}
      onPointerDown={(e) => {
        if (!isEditorMode || isModalActive || !onEditorSelect) return;
        e.stopPropagation();
        onEditorSelect();
      }}
    >
      <primitive object={displayMesh} />
      {!isModalActive && (
        <Html position={cfg.labelPos} center distanceFactor={22}>
          {isEditorMode && onEditorSelect ? (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onEditorSelect();
              }}
              className={
                cfg.isArena
                  ? 'px-4 py-2 rounded-full bg-black/95 border-2 border-red-500 text-amber-300 font-serif font-black text-xs sm:text-sm whitespace-nowrap shadow-[0_0_25px_rgba(239,68,68,0.95)] hover:scale-105 active:scale-95 transition transform cursor-pointer pointer-events-auto flex items-center gap-1.5'
                  : 'px-3.5 py-1.5 rounded-full bg-black/95 border-2 border-amber-400 text-amber-300 font-serif font-black text-xs sm:text-sm whitespace-nowrap shadow-[0_0_20px_rgba(245,158,11,0.9)] hover:scale-105 active:scale-95 transition transform cursor-pointer pointer-events-auto'
              }
            >
              {cfg.isArena && <span>⚔️</span>}
              <span>{label}</span>
            </button>
          ) : (
            <div
              className={
                cfg.isArena
                  ? 'px-4 py-2 rounded-full bg-black/90 border-2 border-red-500/85 text-amber-300 font-serif font-black text-xs sm:text-sm whitespace-nowrap shadow-[0_0_20px_rgba(239,68,68,0.75)] select-none pointer-events-none flex items-center gap-1.5'
                  : 'px-3.5 py-1.5 rounded-full bg-black/90 border-2 border-amber-400/85 text-amber-300 font-serif font-black text-xs sm:text-sm whitespace-nowrap shadow-[0_0_16px_rgba(245,158,11,0.7)] select-none pointer-events-none'
              }
            >
              {cfg.isArena && <span>⚔️</span>}
              <span>{label}</span>
            </div>
          )}
        </Html>
      )}
    </group>
  );
}
