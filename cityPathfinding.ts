export interface CityPathPoint {
  x: number;
  z: number;
}

export interface CityPathRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CityPathOptions {
  minX?: number;
  maxX?: number;
  minZ?: number;
  maxZ?: number;
  cellSize?: number;
}

const DEFAULT_BOUND = 65.5;
const DEFAULT_CELL_SIZE = 1;
const SQRT2 = Math.SQRT2;
const OCTILE_DIAG_DELTA = SQRT2 - 2;
const EPSILON = 1e-4;

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

class BinaryMinHeap {
  private readonly indices: number[] = [];
  private readonly priorities: number[] = [];

  get size(): number {
    return this.indices.length;
  }

  push(index: number, priority: number): void {
    this.indices.push(index);
    this.priorities.push(priority);
    this.siftUp(this.indices.length - 1);
  }

  pop(): number {
    const top = this.indices[0];
    const lastIdx = this.indices.pop()!;
    const lastPri = this.priorities.pop()!;
    if (this.indices.length > 0) {
      this.indices[0] = lastIdx;
      this.priorities[0] = lastPri;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(pos: number): void {
    const idx = this.indices[pos];
    const pri = this.priorities[pos];
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      if (this.priorities[parent] <= pri) break;
      this.indices[pos] = this.indices[parent];
      this.priorities[pos] = this.priorities[parent];
      pos = parent;
    }
    this.indices[pos] = idx;
    this.priorities[pos] = pri;
  }

  private siftDown(pos: number): void {
    const len = this.indices.length;
    const idx = this.indices[pos];
    const pri = this.priorities[pos];
    const half = len >> 1;
    while (pos < half) {
      let child = (pos << 1) + 1;
      const right = child + 1;
      if (right < len && this.priorities[right] < this.priorities[child]) {
        child = right;
      }
      if (pri <= this.priorities[child]) break;
      this.indices[pos] = this.indices[child];
      this.priorities[pos] = this.priorities[child];
      pos = child;
    }
    this.indices[pos] = idx;
    this.priorities[pos] = pri;
  }
}

function isPointInsideRect(point: CityPathPoint, rect: CityPathRect): boolean {
  const minX = rect.minX <= rect.maxX ? rect.minX : rect.maxX;
  const maxX = rect.minX <= rect.maxX ? rect.maxX : rect.minX;
  const minZ = rect.minZ <= rect.maxZ ? rect.minZ : rect.maxZ;
  const maxZ = rect.minZ <= rect.maxZ ? rect.maxZ : rect.minZ;
  return point.x >= minX && point.x <= maxX && point.z >= minZ && point.z <= maxZ;
}

function isPointInsideAnyObstacle(point: CityPathPoint, obstacles: ReadonlyArray<CityPathRect>): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    if (isPointInsideRect(point, obstacles[i])) return true;
  }
  return false;
}

/**
 * Comprueba intersección entre segmento AB y un rectángulo axis-aligned mediante Liang-Barsky.
 */
function segmentIntersectsRect(a: CityPathPoint, b: CityPathPoint, rect: CityPathRect): boolean {
  const minX = rect.minX <= rect.maxX ? rect.minX : rect.maxX;
  const maxX = rect.minX <= rect.maxX ? rect.maxX : rect.minX;
  const minZ = rect.minZ <= rect.maxZ ? rect.minZ : rect.maxZ;
  const maxZ = rect.minZ <= rect.maxZ ? rect.maxZ : rect.minZ;

  const dx = b.x - a.x;
  const dz = b.z - a.z;

  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (p === 0) {
      return q >= 0;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (!clip(-dx, a.x - minX)) return false;
  if (!clip(dx, maxX - a.x)) return false;
  if (!clip(-dz, a.z - minZ)) return false;
  if (!clip(dz, maxZ - a.z)) return false;

  return t0 <= t1;
}

function hasLineOfSight(
  a: CityPathPoint,
  b: CityPathPoint,
  obstacles: ReadonlyArray<CityPathRect>
): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    if (segmentIntersectsRect(a, b, obstacles[i])) return false;
  }
  return true;
}

function findNearestFreeCell(
  originGx: number,
  originGz: number,
  targetX: number,
  targetZ: number,
  cols: number,
  rows: number,
  minX: number,
  minZ: number,
  cellSize: number,
  blocked: Uint8Array
): { gx: number; gz: number } | null {
  if (!blocked[originGz * cols + originGx]) {
    return { gx: originGx, gz: originGz };
  }

  const maxRadius = Math.max(originGx, cols - 1 - originGx, originGz, rows - 1 - originGz);
  let bestGx = -1;
  let bestGz = -1;
  let bestDistSq = Infinity;

  const tryCell = (gx: number, gz: number) => {
    if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) return;
    if (blocked[gz * cols + gx]) return;
    const cx = minX + (gx + 0.5) * cellSize;
    const cz = minZ + (gz + 0.5) * cellSize;
    const dx = cx - targetX;
    const dz = cz - targetZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestGx = gx;
      bestGz = gz;
    }
  };

  for (let r = 1; r <= maxRadius; r++) {
    // Si la distancia mínima posible de este anillo ya supera la mejor celda libre encontrada, terminar
    const minRingDist = Math.max(0, (r - 1) * cellSize);
    if (bestGx !== -1 && minRingDist * minRingDist > bestDistSq) {
      break;
    }

    const topGz = originGz - r;
    const bottomGz = originGz + r;
    for (let dx = -r; dx <= r; dx++) {
      tryCell(originGx + dx, topGz);
      tryCell(originGx + dx, bottomGz);
    }

    const leftGx = originGx - r;
    const rightGx = originGx + r;
    for (let dz = -r + 1; dz <= r - 1; dz++) {
      tryCell(leftGx, originGz + dz);
      tryCell(rightGx, originGz + dz);
    }
  }

  if (bestGx === -1) return null;
  return { gx: bestGx, gz: bestGz };
}

function octileHeuristic(gx: number, gz: number, goalGx: number, goalGz: number): number {
  const dx = Math.abs(gx - goalGx);
  const dz = Math.abs(gz - goalGz);
  return dx + dz + OCTILE_DIAG_DELTA * (dx < dz ? dx : dz);
}

export function findCityPath(
  start: CityPathPoint,
  goal: CityPathPoint,
  obstacles: CityPathRect[],
  options?: CityPathOptions
): CityPathPoint[] {
  if (Math.hypot(goal.x - start.x, goal.z - start.z) <= EPSILON) {
    return [];
  }

  const minX = options?.minX ?? -DEFAULT_BOUND;
  const maxX = options?.maxX ?? DEFAULT_BOUND;
  const minZ = options?.minZ ?? -DEFAULT_BOUND;
  const maxZ = options?.maxZ ?? DEFAULT_BOUND;
  const cellSize = options?.cellSize && options.cellSize > 0 ? options.cellSize : DEFAULT_CELL_SIZE;

  // Recortar extremos a los limites caminables: el destino exacto que se anade
  // al final de la ruta no puede quedar fuera de la ciudad.
  const clampedStart: CityPathPoint = {
    x: Math.max(minX, Math.min(maxX, start.x)),
    z: Math.max(minZ, Math.min(maxZ, start.z)),
  };
  const clampedGoal: CityPathPoint = {
    x: Math.max(minX, Math.min(maxX, goal.x)),
    z: Math.max(minZ, Math.min(maxZ, goal.z)),
  };

  const cols = Math.max(1, Math.ceil((maxX - minX) / cellSize));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
  const totalCells = cols * rows;

  const blocked = new Uint8Array(totalCells);

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const rMinX = obs.minX <= obs.maxX ? obs.minX : obs.maxX;
    const rMaxX = obs.minX <= obs.maxX ? obs.maxX : obs.minX;
    const rMinZ = obs.minZ <= obs.maxZ ? obs.minZ : obs.maxZ;
    const rMaxZ = obs.minZ <= obs.maxZ ? obs.maxZ : obs.minZ;

    if (rMaxX < minX || rMinX > maxX || rMaxZ < minZ || rMinZ > maxZ) continue;

    const rawGxStart = Math.floor((rMinX - minX) / cellSize);
    const rawGxEnd = rMaxX > rMinX ? Math.ceil((rMaxX - minX) / cellSize) - 1 : rawGxStart;
    const rawGzStart = Math.floor((rMinZ - minZ) / cellSize);
    const rawGzEnd = rMaxZ > rMinZ ? Math.ceil((rMaxZ - minZ) / cellSize) - 1 : rawGzStart;

    const gxStart = Math.max(0, rawGxStart);
    const gxEnd = Math.min(cols - 1, rawGxEnd);
    const gzStart = Math.max(0, rawGzStart);
    const gzEnd = Math.min(rows - 1, rawGzEnd);

    for (let gz = gzStart; gz <= gzEnd; gz++) {
      const rowOffset = gz * cols;
      for (let gx = gxStart; gx <= gxEnd; gx++) {
        blocked[rowOffset + gx] = 1;
      }
    }
  }

  const worldToCell = (x: number, z: number): { gx: number; gz: number } => ({
    gx: Math.max(0, Math.min(cols - 1, Math.floor((x - minX) / cellSize))),
    gz: Math.max(0, Math.min(rows - 1, Math.floor((z - minZ) / cellSize))),
  });

  const cellToWorld = (gx: number, gz: number): CityPathPoint => ({
    x: minX + (gx + 0.5) * cellSize,
    z: minZ + (gz + 0.5) * cellSize,
  });

  const initialStartCell = worldToCell(clampedStart.x, clampedStart.z);
  const initialGoalCell = worldToCell(clampedGoal.x, clampedGoal.z);

  const startCell = findNearestFreeCell(
    initialStartCell.gx,
    initialStartCell.gz,
    clampedStart.x,
    clampedStart.z,
    cols,
    rows,
    minX,
    minZ,
    cellSize,
    blocked
  );
  if (!startCell) return [];

  const goalCell = findNearestFreeCell(
    initialGoalCell.gx,
    initialGoalCell.gz,
    clampedGoal.x,
    clampedGoal.z,
    cols,
    rows,
    minX,
    minZ,
    cellSize,
    blocked
  );
  if (!goalCell) return [];

  const startIdx = startCell.gz * cols + startCell.gx;
  const goalIdx = goalCell.gz * cols + goalCell.gx;

  const gScore = new Float64Array(totalCells);
  gScore.fill(Infinity);
  const parent = new Int32Array(totalCells);
  parent.fill(-1);
  const closed = new Uint8Array(totalCells);

  const openHeap = new BinaryMinHeap();
  gScore[startIdx] = 0;
  openHeap.push(startIdx, octileHeuristic(startCell.gx, startCell.gz, goalCell.gx, goalCell.gz));

  let found = false;

  while (openHeap.size > 0) {
    const currentIdx = openHeap.pop();
    if (closed[currentIdx]) continue;
    if (currentIdx === goalIdx) {
      found = true;
      break;
    }
    closed[currentIdx] = 1;

    const cx = currentIdx % cols;
    const cz = (currentIdx - cx) / cols;
    const currentG = gScore[currentIdx];

    for (let d = 0; d < DIRS.length; d++) {
      const dx = DIRS[d][0];
      const dz = DIRS[d][1];
      const nx = cx + dx;
      const nz = cz + dz;

      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;

      const nextIdx = nz * cols + nx;
      if (closed[nextIdx] || blocked[nextIdx]) continue;

      // Prohibir cortar esquinas en movimientos diagonales
      if (dx !== 0 && dz !== 0) {
        if (blocked[cz * cols + nx] || blocked[nz * cols + cx]) continue;
      }

      const tentativeG = currentG + DIRS[d][2];
      if (tentativeG < gScore[nextIdx]) {
        gScore[nextIdx] = tentativeG;
        parent[nextIdx] = currentIdx;
        const f = tentativeG + octileHeuristic(nx, nz, goalCell.gx, goalCell.gz);
        openHeap.push(nextIdx, f);
      }
    }
  }

  if (!found) {
    return [];
  }

  // Reconstrucción de la ruta en coordenadas de mundo
  const rawPath: CityPathPoint[] = [];
  let traceIdx = goalIdx;
  while (traceIdx !== -1) {
    const gx = traceIdx % cols;
    const gz = (traceIdx - gx) / cols;
    rawPath.push(cellToWorld(gx, gz));
    if (traceIdx === startIdx) break;
    traceIdx = parent[traceIdx];
  }
  rawPath.reverse();

  // Añadir destino exacto si está libre y es visible desde el último punto
  const lastRaw = rawPath[rawPath.length - 1];
  if (
    !isPointInsideAnyObstacle(clampedGoal, obstacles) &&
    hasLineOfSight(lastRaw, clampedGoal, obstacles) &&
    (Math.abs(lastRaw.x - clampedGoal.x) > EPSILON ||
      Math.abs(lastRaw.z - clampedGoal.z) > EPSILON)
  ) {
    rawPath.push({ x: clampedGoal.x, z: clampedGoal.z });
  }

  // Suavizado por línea de visión desde el punto de salida (sin incluir el punto de salida)
  const candidates: CityPathPoint[] = [{ x: clampedStart.x, z: clampedStart.z }, ...rawPath];
  const smoothed: CityPathPoint[] = [];
  let currentIdx = 0;

  while (currentIdx < candidates.length - 1) {
    let furthestVisible = -1;
    for (let i = candidates.length - 1; i > currentIdx; i--) {
      if (hasLineOfSight(candidates[currentIdx], candidates[i], obstacles)) {
        furthestVisible = i;
        break;
      }
    }

    const nextIdx = furthestVisible !== -1 ? furthestVisible : currentIdx + 1;
    const pt = candidates[nextIdx];
    const prev = smoothed.length > 0 ? smoothed[smoothed.length - 1] : candidates[0];
    if (Math.abs(pt.x - prev.x) > EPSILON || Math.abs(pt.z - prev.z) > EPSILON) {
      smoothed.push(pt);
    }
    currentIdx = nextIdx;
  }

  return smoothed;
}
