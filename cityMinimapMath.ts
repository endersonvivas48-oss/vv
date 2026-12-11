import { CITY_HALF_EXTENT, CITY_PLAYER_LIMIT } from './citySections';

/** Lado del viewBox del minimapa. El componente lo escala por CSS. */
export const MINIMAP_SIZE = 200;

export interface MinimapPoint {
  x: number;
  y: number;
}

export interface MinimapWorldPoint {
  x: number;
  z: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Convierte coordenadas del mundo (x, z) a coordenadas SVG del minimapa.
 * El norte de la ciudad es -z, por eso z negativo cae arriba.
 */
export function worldToMinimap(x: number, z: number, size: number = MINIMAP_SIZE): MinimapPoint {
  const half = CITY_HALF_EXTENT;
  const clampedX = clamp(x, -half, half);
  const clampedZ = clamp(z, -half, half);
  return {
    x: ((clampedX + half) / (half * 2)) * size,
    y: ((clampedZ + half) / (half * 2)) * size,
  };
}

/** Inverso de worldToMinimap: coordenadas SVG del minimapa a coordenadas del mundo. */
export function minimapToWorld(
  px: number,
  py: number,
  size: number = MINIMAP_SIZE
): MinimapWorldPoint {
  const half = CITY_HALF_EXTENT;
  const clampedPx = clamp(px, 0, size);
  const clampedPy = clamp(py, 0, size);
  return {
    x: (clampedPx / size) * (half * 2) - half,
    z: (clampedPy / size) * (half * 2) - half,
  };
}

/** Limita un destino a la zona caminable de la ciudad. */
export function clampWorldToCity(x: number, z: number): MinimapWorldPoint {
  return {
    x: clamp(x, -CITY_PLAYER_LIMIT, CITY_PLAYER_LIMIT),
    z: clamp(z, -CITY_PLAYER_LIMIT, CITY_PLAYER_LIMIT),
  };
}

/** Distancia en unidades del mundo entre dos puntos del plano. */
export function minimapDistance(
  x1: number,
  z1: number,
  x2: number,
  z2: number
): number {
  return Math.hypot(x2 - x1, z2 - z1);
}

/**
 * Rumbo cardinal desde el jugador hasta el destino.
 * El norte es -z; el este es +x.
 */
export function compassLabel(dx: number, dz: number): string {
  if (Math.hypot(dx, dz) < 0.001) return '—';
  const angle = Math.atan2(dx, -dz);
  const octant = Math.round(angle / (Math.PI / 4));
  const labels = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return labels[((octant % 8) + 8) % 8];
}

/**
 * Ángulo (radianes, espacio SVG con y hacia abajo) del vector de movimiento.
 * Se usa para orientar la flecha del jugador.
 */
export function headingAngle(dx: number, dz: number): number {
  return Math.atan2(dz, dx);
}
