export interface RawGeometryArrays {
  pos: Float32Array;
  norm: Float32Array | null;
  uv: Float32Array | null;
  uv1?: Float32Array | null;
  color: Float32Array | null;
  skinIndex: Float32Array | null;
  skinWeight: Float32Array | null;
  index: Uint16Array | Uint32Array | null;
  triMatId?: Uint16Array | null;
}

export interface ClusteringBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxDim: number;
}

export interface ClusteringResult {
  result: RawGeometryArrays;
  triCount: number;
}

export type ClusterFn = (
  src: RawGeometryArrays,
  gridDivs: number,
  bounds: ClusteringBounds
) => ClusteringResult;

export interface DecimationWorkerRequest {
  id: number;
  src: RawGeometryArrays;
  targetTriangles: number;
}

export interface DecimationWorkerResponse {
  id: number;
  ok: boolean;
  out?: RawGeometryArrays;
  error?: string;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Núcleo puro y autocontenido sobre TypedArrays para Spatial Vertex Clustering.
 * Se ejecuta tanto directamente en el hilo principal como serializado dentro del Web Worker
 * desde esta única fuente sin duplicación.
 * Nota: Evitar referencias a símbolos externos, spread (`...`) u optional chaining (`?.`)
 * para garantizar una serialización limpia en el Blob Worker tras minificación.
 */
export function runClusteringOnRawArrays(
  src: RawGeometryArrays,
  gridDivs: number,
  bounds: ClusteringBounds
): ClusteringResult {
  function nextPowerOf2(n: number): number {
    let p = 1;
    while (p < n) p <<= 1;
    return p;
  }

  const vCount = Math.floor(src.pos.length / 3);
  const srcIndex = src.index;
  const triCount = srcIndex ? Math.floor(srcIndex.length / 3) : Math.floor(vCount / 3);
  if (triCount === 0 || vCount === 0) return { result: src, triCount };

  const clampedGrid = Math.max(6, Math.min(1020, Math.floor(gridDivs)));
  const invCellSize = clampedGrid / Math.max(bounds.maxDim, 1e-5);
  const maxCoord = clampedGrid;

  // 1. Clústeres espaciales puros (posKey -> posCid): todos los vértices en la misma celda 3D
  // comparten exactamente la misma coordenada final (x, y, z), eliminando grietas en costuras UV/normales.
  let posCap = Math.max(256, Math.min(vCount, Math.min(triCount, clampedGrid * clampedGrid * 4)));
  let posHashSize = nextPowerOf2(Math.min(posCap * 2, 1 << 20));
  let posHashKeys = new Int32Array(posHashSize).fill(-1);
  let posHashVals = new Int32Array(posHashSize).fill(-1);

  let spatialSumX = new Float32Array(posCap);
  let spatialSumY = new Float32Array(posCap);
  let spatialSumZ = new Float32Array(posCap);
  let spatialCounts = new Uint32Array(posCap);
  let posClusterCount = 0;

  const growSpatialArrays = () => {
    const nextCap = posCap * 2;
    const growF32 = (a: Float32Array) => {
      const b = new Float32Array(nextCap);
      b.set(a);
      return b;
    };
    const growU32 = (a: Uint32Array) => {
      const b = new Uint32Array(nextCap);
      b.set(a);
      return b;
    };
    spatialSumX = growF32(spatialSumX);
    spatialSumY = growF32(spatialSumY);
    spatialSumZ = growF32(spatialSumZ);
    spatialCounts = growU32(spatialCounts);
    posCap = nextCap;
  };

  const rehashSpatial = () => {
    const newSize = posHashSize * 2;
    const newKeys = new Int32Array(newSize).fill(-1);
    const newVals = new Int32Array(newSize).fill(-1);
    const mask = newSize - 1;
    for (let i = 0; i < posHashSize; i++) {
      const pk = posHashKeys[i];
      if (pk !== -1) {
        let slot = (Math.imul(pk, 2654435761) >>> 0) & mask;
        while (newKeys[slot] !== -1) {
          slot = (slot + 1) & mask;
        }
        newKeys[slot] = pk;
        newVals[slot] = posHashVals[i];
      }
    }
    posHashSize = newSize;
    posHashKeys = newKeys;
    posHashVals = newVals;
  };

  // 2. Clústeres de atributos ((posCid, seamKey) -> attrCid): conservan UVs/normales/colores limpios
  // sin separar jamás las posiciones 3D del clúster espacial compartido.
  let attrCap = posCap;
  let attrHashSize = posHashSize;
  let attrHashPosCids = new Int32Array(attrHashSize).fill(-1);
  let attrHashSeamKeys = new Int32Array(attrHashSize).fill(0);
  let attrHashVals = new Int32Array(attrHashSize).fill(-1);

  let attrToPosCid = new Int32Array(attrCap);
  let attrCounts = new Uint32Array(attrCap);
  let sumNX = src.norm ? new Float32Array(attrCap) : null;
  let sumNY = src.norm ? new Float32Array(attrCap) : null;
  let sumNZ = src.norm ? new Float32Array(attrCap) : null;
  let sumU = src.uv ? new Float32Array(attrCap) : null;
  let sumV = src.uv ? new Float32Array(attrCap) : null;
  let sumU1 = src.uv1 ? new Float32Array(attrCap) : null;
  let sumV1 = src.uv1 ? new Float32Array(attrCap) : null;
  let sumR = src.color ? new Float32Array(attrCap) : null;
  let sumG = src.color ? new Float32Array(attrCap) : null;
  let sumB = src.color ? new Float32Array(attrCap) : null;
  let firstSkinIdx = src.skinIndex ? new Float32Array(attrCap * 4) : null;
  let firstSkinWt = src.skinWeight ? new Float32Array(attrCap * 4) : null;
  let attrClusterCount = 0;

  const growAttrArrays = () => {
    const nextCap = attrCap * 2;
    const growF32 = (a: Float32Array | null, stride = 1) => {
      if (!a) return null;
      const b = new Float32Array(nextCap * stride);
      b.set(a);
      return b;
    };
    const growU32 = (a: Uint32Array) => {
      const b = new Uint32Array(nextCap);
      b.set(a);
      return b;
    };
    const growI32 = (a: Int32Array) => {
      const b = new Int32Array(nextCap);
      b.set(a);
      return b;
    };

    attrToPosCid = growI32(attrToPosCid);
    attrCounts = growU32(attrCounts);
    sumNX = growF32(sumNX, 1);
    sumNY = growF32(sumNY, 1);
    sumNZ = growF32(sumNZ, 1);
    sumU = growF32(sumU, 1);
    sumV = growF32(sumV, 1);
    sumU1 = growF32(sumU1, 1);
    sumV1 = growF32(sumV1, 1);
    sumR = growF32(sumR, 1);
    sumG = growF32(sumG, 1);
    sumB = growF32(sumB, 1);
    firstSkinIdx = growF32(firstSkinIdx, 4);
    firstSkinWt = growF32(firstSkinWt, 4);
    attrCap = nextCap;
  };

  const rehashAttr = () => {
    const newSize = attrHashSize * 2;
    const newPosCids = new Int32Array(newSize).fill(-1);
    const newSeamKeys = new Int32Array(newSize).fill(0);
    const newVals = new Int32Array(newSize).fill(-1);
    const mask = newSize - 1;
    for (let i = 0; i < attrHashSize; i++) {
      const pc = attrHashPosCids[i];
      if (pc !== -1) {
        const sk = attrHashSeamKeys[i];
        let slot = ((Math.imul(pc + 1, 2654435761) ^ Math.imul(sk, 2246822519)) >>> 0) & mask;
        while (newPosCids[slot] !== -1) {
          slot = (slot + 1) & mask;
        }
        newPosCids[slot] = pc;
        newSeamKeys[slot] = sk;
        newVals[slot] = attrHashVals[i];
      }
    }
    attrHashSize = newSize;
    attrHashPosCids = newPosCids;
    attrHashSeamKeys = newSeamKeys;
    attrHashVals = newVals;
  };

  const vertexToPosCid = new Int32Array(vCount);
  const vertexToAttrCid = new Int32Array(vCount);
  const minX = bounds.minX;
  const minY = bounds.minY;
  const minZ = bounds.minZ;
  const pos = src.pos;
  const norm = src.norm;
  const uv = src.uv;
  const uv1 = src.uv1 || null;
  const color = src.color;

  for (let v = 0; v < vCount; v++) {
    const v3 = v * 3;
    const dx = pos[v3] - minX;
    const dy = pos[v3 + 1] - minY;
    const dz = pos[v3 + 2] - minZ;

    const gx = Math.min(maxCoord, Math.max(0, Math.floor(dx * invCellSize)));
    const gy = Math.min(maxCoord, Math.max(0, Math.floor(dy * invCellSize)));
    const gz = Math.min(maxCoord, Math.max(0, Math.floor(dz * invCellSize)));
    const posKey = (gx << 20) | (gy << 10) | gz;

    if (posClusterCount * 2 >= posHashSize) {
      rehashSpatial();
    }
    const posMask = posHashSize - 1;
    let posSlot = (Math.imul(posKey, 2654435761) >>> 0) & posMask;
    let posCid: number;
    while (true) {
      const existingPk = posHashKeys[posSlot];
      if (existingPk === posKey) {
        posCid = posHashVals[posSlot];
        break;
      }
      if (existingPk === -1) {
        posCid = posClusterCount++;
        if (posCid >= posCap) {
          growSpatialArrays();
        }
        posHashKeys[posSlot] = posKey;
        posHashVals[posSlot] = posCid;
        break;
      }
      posSlot = (posSlot + 1) & posMask;
    }

    vertexToPosCid[v] = posCid;
    spatialSumX[posCid] += dx;
    spatialSumY[posCid] += dy;
    spatialSumZ[posCid] += dz;
    spatialCounts[posCid] += 1;

    let seamKey = 0;
    if (norm) {
      const nqx = Math.max(0, Math.min(2, Math.round(norm[v3] * 0.9) + 1));
      const nqy = Math.max(0, Math.min(2, Math.round(norm[v3 + 1] * 0.9) + 1));
      const nqz = Math.max(0, Math.min(2, Math.round(norm[v3 + 2] * 0.9) + 1));
      seamKey |= (nqx << 12) | (nqy << 9) | (nqz << 6);
    }
    if (uv) {
      const v2 = v * 2;
      const uFrac = uv[v2] - Math.floor(uv[v2]);
      const vFrac = uv[v2 + 1] - Math.floor(uv[v2 + 1]);
      const uq = Math.max(0, Math.min(3, Math.floor(uFrac * 4)));
      const vq = Math.max(0, Math.min(3, Math.floor(vFrac * 4)));
      seamKey |= (uq << 2) | vq;
    }
    if (uv1) {
      const v2 = v * 2;
      const u1Frac = uv1[v2] - Math.floor(uv1[v2]);
      const v1Frac = uv1[v2 + 1] - Math.floor(uv1[v2 + 1]);
      const u1q = Math.max(0, Math.min(3, Math.floor(u1Frac * 4)));
      const v1q = Math.max(0, Math.min(3, Math.floor(v1Frac * 4)));
      seamKey |= (u1q << 15) | (v1q << 17);
    }

    if (attrClusterCount * 2 >= attrHashSize) {
      rehashAttr();
    }
    const attrMask = attrHashSize - 1;
    let attrSlot =
      ((Math.imul(posCid + 1, 2654435761) ^ Math.imul(seamKey, 2246822519)) >>> 0) & attrMask;
    let attrCid: number;
    while (true) {
      const existingPc = attrHashPosCids[attrSlot];
      if (existingPc === posCid && attrHashSeamKeys[attrSlot] === seamKey) {
        attrCid = attrHashVals[attrSlot];
        break;
      }
      if (existingPc === -1) {
        attrCid = attrClusterCount++;
        if (attrCid >= attrCap) {
          growAttrArrays();
        }
        attrHashPosCids[attrSlot] = posCid;
        attrHashSeamKeys[attrSlot] = seamKey;
        attrHashVals[attrSlot] = attrCid;
        attrToPosCid[attrCid] = posCid;
        if (firstSkinIdx && src.skinIndex) {
          const s4 = attrCid * 4;
          const vs4 = v * 4;
          firstSkinIdx[s4] = src.skinIndex[vs4];
          firstSkinIdx[s4 + 1] = src.skinIndex[vs4 + 1];
          firstSkinIdx[s4 + 2] = src.skinIndex[vs4 + 2];
          firstSkinIdx[s4 + 3] = src.skinIndex[vs4 + 3];
        }
        if (firstSkinWt && src.skinWeight) {
          const s4 = attrCid * 4;
          const vs4 = v * 4;
          firstSkinWt[s4] = src.skinWeight[vs4];
          firstSkinWt[s4 + 1] = src.skinWeight[vs4 + 1];
          firstSkinWt[s4 + 2] = src.skinWeight[vs4 + 2];
          firstSkinWt[s4 + 3] = src.skinWeight[vs4 + 3];
        }
        break;
      }
      attrSlot = (attrSlot + 1) & attrMask;
    }

    vertexToAttrCid[v] = attrCid;
    attrCounts[attrCid] += 1;

    if (sumNX && sumNY && sumNZ && norm) {
      sumNX[attrCid] += norm[v3];
      sumNY[attrCid] += norm[v3 + 1];
      sumNZ[attrCid] += norm[v3 + 2];
    }
    if (sumU && sumV && uv) {
      const v2 = v * 2;
      sumU[attrCid] += uv[v2];
      sumV[attrCid] += uv[v2 + 1];
    }
    if (sumU1 && sumV1 && uv1) {
      const v2 = v * 2;
      sumU1[attrCid] += uv1[v2];
      sumV1[attrCid] += uv1[v2 + 1];
    }
    if (sumR && sumG && sumB && color) {
      sumR[attrCid] += color[v3];
      sumG[attrCid] += color[v3 + 1];
      sumB[attrCid] += color[v3 + 2];
    }
  }

  const usedRemap = new Int32Array(attrClusterCount).fill(-1);
  let usedCount = 0;

  const triHashSize = nextPowerOf2(Math.max(1024, Math.min(triCount * 2, 1 << 20)));
  const triSeenA = new Int32Array(triHashSize).fill(-1);
  const triSeenB = new Int32Array(triHashSize);
  const triSeenC = new Int32Array(triHashSize);
  const triMask = triHashSize - 1;

  const srcTriMatId = src.triMatId || null;
  const outIndices = new Uint32Array(triCount * 3);
  const outTriMatIds = srcTriMatId ? new Uint16Array(triCount) : null;
  let outIdxLen = 0;
  let outTriCount = 0;

  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    const i0 = srcIndex ? srcIndex[t3] : t3;
    const i1 = srcIndex ? srcIndex[t3 + 1] : t3 + 1;
    const i2 = srcIndex ? srcIndex[t3 + 2] : t3 + 2;
    if (i0 >= vCount || i1 >= vCount || i2 >= vCount) continue;

    const p0 = vertexToPosCid[i0];
    const p1 = vertexToPosCid[i1];
    const p2 = vertexToPosCid[i2];
    if (p0 === p1 || p1 === p2 || p2 === p0) continue;

    let a = p0;
    let b = p1;
    let c = p2;
    if (p1 < p0 && p1 < p2) {
      a = p1;
      b = p2;
      c = p0;
    } else if (p2 < p0 && p2 < p1) {
      a = p2;
      b = p0;
      c = p1;
    }

    let h =
      ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0) &
      triMask;
    let isDup = false;
    let probes = 0;
    while (triSeenA[h] !== -1 && probes < 64) {
      if (triSeenA[h] === a && triSeenB[h] === b && triSeenC[h] === c) {
        isDup = true;
        break;
      }
      h = (h + 1) & triMask;
      probes++;
    }
    if (isDup) continue;
    if (triSeenA[h] === -1) {
      triSeenA[h] = a;
      triSeenB[h] = b;
      triSeenC[h] = c;
    }

    const c0 = vertexToAttrCid[i0];
    const c1 = vertexToAttrCid[i1];
    const c2 = vertexToAttrCid[i2];
    if (usedRemap[c0] === -1) usedRemap[c0] = usedCount++;
    if (usedRemap[c1] === -1) usedRemap[c1] = usedCount++;
    if (usedRemap[c2] === -1) usedRemap[c2] = usedCount++;

    outIndices[outIdxLen++] = usedRemap[c0];
    outIndices[outIdxLen++] = usedRemap[c1];
    outIndices[outIdxLen++] = usedRemap[c2];
    if (outTriMatIds && srcTriMatId) {
      outTriMatIds[outTriCount++] = srcTriMatId[t];
    } else {
      outTriCount++;
    }
  }

  if (outIdxLen < 3 || usedCount === 0) {
    return { result: src, triCount };
  }

  const outPos = new Float32Array(usedCount * 3);
  const outNorm = sumNX ? new Float32Array(usedCount * 3) : null;
  const outUv = sumU ? new Float32Array(usedCount * 2) : null;
  const outUv1 = sumU1 ? new Float32Array(usedCount * 2) : null;
  const outColor = sumR ? new Float32Array(usedCount * 3) : null;
  const outSkinIdx = firstSkinIdx ? new Float32Array(usedCount * 4) : null;
  const outSkinWt = firstSkinWt ? new Float32Array(usedCount * 4) : null;

  for (let cid = 0; cid < attrClusterCount; cid++) {
    const dst = usedRemap[cid];
    if (dst === -1) continue;
    const posCid = attrToPosCid[cid];
    const invPosN = 1 / Math.max(1, spatialCounts[posCid]);
    const invAttrN = 1 / Math.max(1, attrCounts[cid]);
    const d3 = dst * 3;
    outPos[d3] = minX + spatialSumX[posCid] * invPosN;
    outPos[d3 + 1] = minY + spatialSumY[posCid] * invPosN;
    outPos[d3 + 2] = minZ + spatialSumZ[posCid] * invPosN;

    if (outNorm && sumNX && sumNY && sumNZ) {
      const nx = sumNX[cid];
      const ny = sumNY[cid];
      const nz = sumNZ[cid];
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen > 1e-5) {
        outNorm[d3] = nx / nLen;
        outNorm[d3 + 1] = ny / nLen;
        outNorm[d3 + 2] = nz / nLen;
      } else {
        outNorm[d3 + 1] = 1;
      }
    }

    if (outUv && sumU && sumV) {
      const d2 = dst * 2;
      outUv[d2] = sumU[cid] * invAttrN;
      outUv[d2 + 1] = sumV[cid] * invAttrN;
    }

    if (outUv1 && sumU1 && sumV1) {
      const d2 = dst * 2;
      outUv1[d2] = sumU1[cid] * invAttrN;
      outUv1[d2 + 1] = sumV1[cid] * invAttrN;
    }

    if (outColor && sumR && sumG && sumB) {
      outColor[d3] = Math.min(1, sumR[cid] * invAttrN);
      outColor[d3 + 1] = Math.min(1, sumG[cid] * invAttrN);
      outColor[d3 + 2] = Math.min(1, sumB[cid] * invAttrN);
    }

    if (outSkinIdx && firstSkinIdx) {
      const d4 = dst * 4;
      const c4 = cid * 4;
      outSkinIdx[d4] = firstSkinIdx[c4];
      outSkinIdx[d4 + 1] = firstSkinIdx[c4 + 1];
      outSkinIdx[d4 + 2] = firstSkinIdx[c4 + 2];
      outSkinIdx[d4 + 3] = firstSkinIdx[c4 + 3];
    }
    if (outSkinWt && firstSkinWt) {
      const d4 = dst * 4;
      const c4 = cid * 4;
      outSkinWt[d4] = firstSkinWt[c4];
      outSkinWt[d4 + 1] = firstSkinWt[c4 + 1];
      outSkinWt[d4 + 2] = firstSkinWt[c4 + 2];
      outSkinWt[d4 + 3] = firstSkinWt[c4 + 3];
    }
  }

  const slicedIdx = outIndices.subarray(0, outIdxLen);
  const finalIndex = usedCount <= 65535 ? new Uint16Array(slicedIdx) : new Uint32Array(slicedIdx);

  const outRes: RawGeometryArrays = {
    pos: outPos,
    norm: outNorm,
    uv: outUv,
    uv1: outUv1,
    color: outColor,
    skinIndex: outSkinIdx,
    skinWeight: outSkinWt,
    index: finalIndex,
  };
  if (outTriMatIds) {
    outRes.triMatId = outTriMatIds.subarray(0, outTriCount);
  }

  return {
    result: outRes,
    triCount: outTriCount,
  };
}

/**
 * Estrategia rápida de decimación pura (serializable para Web Worker y ejecutable síncronamente):
 * Recibe `clusterFn` explícitamente para no depender de referencias externas al serializarse.
 */
export function decimateRawArraysWithCluster(
  src: RawGeometryArrays,
  targetTriangles: number,
  clusterFn: ClusterFn
): RawGeometryArrays {
  const vCount = Math.floor(src.pos.length / 3);
  const initialTris = src.index ? Math.floor(src.index.length / 3) : Math.floor(vCount / 3);
  if (initialTris <= targetTriangles * 1.15 || initialTris <= 2500) {
    return src;
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  const pos = src.pos;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const maxDim = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4);
  const bounds: ClusteringBounds = { minX, minY, minZ, maxDim };

  const firstPassTarget = Math.round(targetTriangles * 1.25);
  let gridDivs = Math.max(48, Math.min(1000, Math.round(Math.sqrt(firstPassTarget * 0.85))));

  const pass1 = clusterFn(src, gridDivs, bounds);
  let current = pass1.result;
  let curTris = pass1.triCount;

  if (curTris < targetTriangles * 0.55 && initialTris > targetTriangles * 1.6 && gridDivs < 1000) {
    const widerDivs = Math.min(
      1020,
      Math.max(
        gridDivs + 24,
        Math.round(gridDivs * Math.sqrt(firstPassTarget / Math.max(1, curTris)))
      )
    );
    const retry = clusterFn(src, widerDivs, bounds);
    if (retry.triCount > curTris) {
      current = retry.result;
      curTris = retry.triCount;
      gridDivs = widerDivs;
    }
  }

  let guard = 0;
  while (curTris > targetTriangles * 1.15 && guard < 2 && gridDivs > 8) {
    gridDivs = Math.max(
      8,
      Math.floor(gridDivs * Math.sqrt(targetTriangles / Math.max(1, curTris)) * 0.92)
    );
    const next = clusterFn(current, gridDivs, bounds);
    if (next.triCount >= curTris || next.triCount === 0) break;
    current = next.result;
    curTris = next.triCount;
    guard++;
  }

  return current;
}

export function decimateRawArraysFast(
  src: RawGeometryArrays,
  targetTriangles: number
): RawGeometryArrays {
  return decimateRawArraysWithCluster(src, targetTriangles, runClusteringOnRawArrays);
}

/**
 * Fallback asíncrono por bloques en el hilo principal (cuando Web Workers no están disponibles),
 * reutilizando la misma función `runClusteringOnRawArrays` y cediendo periódicamente a la UI.
 */
export async function decimateRawArraysChunkedAsync(
  src: RawGeometryArrays,
  targetTriangles: number
): Promise<RawGeometryArrays> {
  const vCount = Math.floor(src.pos.length / 3);
  const initialTris = src.index ? Math.floor(src.index.length / 3) : Math.floor(vCount / 3);
  if (initialTris <= targetTriangles * 1.15 || initialTris <= 2500) {
    return src;
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  const pos = src.pos;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    if ((i & 65535) === 0 && i > 0) {
      await yieldToMainThread();
    }
  }

  const maxDim = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4);
  const bounds: ClusteringBounds = { minX, minY, minZ, maxDim };

  const firstPassTarget = Math.round(targetTriangles * 1.25);
  let gridDivs = Math.max(48, Math.min(1000, Math.round(Math.sqrt(firstPassTarget * 0.85))));

  await yieldToMainThread();
  const pass1 = runClusteringOnRawArrays(src, gridDivs, bounds);
  let current = pass1.result;
  let curTris = pass1.triCount;

  if (curTris < targetTriangles * 0.55 && initialTris > targetTriangles * 1.6 && gridDivs < 1000) {
    await yieldToMainThread();
    const widerDivs = Math.min(
      1020,
      Math.max(
        gridDivs + 24,
        Math.round(gridDivs * Math.sqrt(firstPassTarget / Math.max(1, curTris)))
      )
    );
    const retry = runClusteringOnRawArrays(src, widerDivs, bounds);
    if (retry.triCount > curTris) {
      current = retry.result;
      curTris = retry.triCount;
      gridDivs = widerDivs;
    }
  }

  let guard = 0;
  while (curTris > targetTriangles * 1.15 && guard < 2 && gridDivs > 8) {
    await yieldToMainThread();
    gridDivs = Math.max(
      8,
      Math.floor(gridDivs * Math.sqrt(targetTriangles / Math.max(1, curTris)) * 0.92)
    );
    const next = runClusteringOnRawArrays(current, gridDivs, bounds);
    if (next.triCount >= curTris || next.triCount === 0) break;
    current = next.result;
    curTris = next.triCount;
    guard++;
  }

  return current;
}

const activeDecimationWorkerBlobUrls = new Set<string>();

/**
 * Revoca de forma segura un Blob URL específico creado para el Worker de decimación.
 */
export function revokeDecimationWorkerBlobUrl(blobUrl: string | null | undefined): void {
  if (!blobUrl) return;
  activeDecimationWorkerBlobUrls.delete(blobUrl);
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch (_) {}
  }
}

/**
 * Revoca todos los Blob URLs activos registrados por el Worker de decimación.
 */
export function revokeAllDecimationWorkerBlobUrls(): void {
  if (activeDecimationWorkerBlobUrls.size === 0) return;
  const urls = Array.from(activeDecimationWorkerBlobUrls);
  activeDecimationWorkerBlobUrls.clear();
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const url of urls) {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
    }
  }
}

/**
 * Construye el Blob URL del Web Worker serializando directamente las funciones fuente
 * `runClusteringOnRawArrays` y `decimateRawArraysWithCluster` (sin código duplicado).
 * El URL queda registrado para liberarse con `revokeDecimationWorkerBlobUrl` o
 * `revokeAllDecimationWorkerBlobUrls`.
 */
export function buildDecimationWorkerBlobUrl(): string {
  const clusterSrc = runClusteringOnRawArrays.toString();
  const decimateSrc = decimateRawArraysWithCluster.toString();
  const workerScriptBody = [
    "'use strict';",
    `var __clusterFn = (${clusterSrc});`,
    `var __decimateFn = (${decimateSrc});`,
    'self.onmessage = function(ev) {',
    '  var msg = ev.data;',
    '  try {',
    '    var out = __decimateFn(msg.src, msg.targetTriangles, __clusterFn);',
    '    var transfers = [out.pos.buffer];',
    '    if (out.norm) transfers.push(out.norm.buffer);',
    '    if (out.uv) transfers.push(out.uv.buffer);',
    '    if (out.uv1) transfers.push(out.uv1.buffer);',
    '    if (out.color) transfers.push(out.color.buffer);',
    '    if (out.skinIndex) transfers.push(out.skinIndex.buffer);',
    '    if (out.skinWeight) transfers.push(out.skinWeight.buffer);',
    '    if (out.index) transfers.push(out.index.buffer);',
    '    if (out.triMatId) transfers.push(out.triMatId.buffer);',
    '    self.postMessage({ id: msg.id, ok: true, out: out }, transfers);',
    '  } catch (err) {',
    '    self.postMessage({ id: msg.id, ok: false, error: String(err) });',
    '  }',
    '};',
  ].join('\n');

  const blob = new Blob([workerScriptBody], { type: 'application/javascript' });
  const blobUrl = URL.createObjectURL(blob);
  activeDecimationWorkerBlobUrls.add(blobUrl);
  return blobUrl;
}

export interface ManagedDecimationWorker {
  worker: Worker;
  blobUrl: string;
  dispose: () => void;
}

/**
 * Crea un Web Worker de decimación junto con su función `dispose()` para terminar el
 * worker y revocar explícitamente su Blob URL asociado (incluso si la creación falla).
 */
export function createManagedDecimationWorker(): ManagedDecimationWorker {
  const blobUrl = buildDecimationWorkerBlobUrl();
  try {
    const worker = new Worker(blobUrl);
    let disposed = false;
    return {
      worker,
      blobUrl,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        try {
          worker.terminate();
        } catch (_) {}
        revokeDecimationWorkerBlobUrl(blobUrl);
      },
    };
  } catch (err) {
    revokeDecimationWorkerBlobUrl(blobUrl);
    throw err;
  }
}
