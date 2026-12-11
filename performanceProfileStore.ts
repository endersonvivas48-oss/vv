import { useEffect, useState } from 'react';
import { isMobileOptimizationTarget } from './glbRuntimeOptimizer';

/**
 * Perfiles de rendimiento de la ciudad.
 * Agrupan los ajustes que mas pesan en movil: resolucion del canvas,
 * antialiasing, radio de IA de los NPCs, densidad de ciudadanos y particulas.
 */
export type PerformanceProfileId = 'QUALITY' | 'BALANCED' | 'PERFORMANCE' | 'BATTERY';

export interface PerformanceProfile {
  id: PerformanceProfileId;
  label: string;
  summary: string;
  /** Tope del device pixel ratio del canvas de la ciudad. */
  dprMax: number;
  /** Antialiasing del contexto WebGL. */
  antialias: boolean;
  /** Radio en metros en el que los NPCs mantienen IA y animacion. */
  npcActiveRadius: number;
  /** Fraccion de ciudadanos ambientales que se dibujan (0-1). */
  npcDensity: number;
  /** Multiplicador de particulas de clima (polvo, brasas, lluvia). */
  particleScale: number;
}

export const PERFORMANCE_PROFILE_IDS: readonly PerformanceProfileId[] = [
  'QUALITY',
  'BALANCED',
  'PERFORMANCE',
  'BATTERY',
] as const;

export const PERFORMANCE_PROFILES: Record<PerformanceProfileId, PerformanceProfile> = {
  QUALITY: {
    id: 'QUALITY',
    label: 'Calidad',
    summary: 'Maximo detalle: resolucion alta, antialiasing y todos los NPCs activos.',
    dprMax: 1.75,
    antialias: true,
    npcActiveRadius: 95,
    npcDensity: 1,
    particleScale: 1,
  },
  BALANCED: {
    id: 'BALANCED',
    label: 'Equilibrado',
    summary: 'El aspecto actual del juego, con algo menos de particulas.',
    dprMax: 1.25,
    antialias: false,
    npcActiveRadius: 80,
    npcDensity: 0.9,
    particleScale: 0.75,
  },
  PERFORMANCE: {
    id: 'PERFORMANCE',
    label: 'Rendimiento',
    summary: 'Pensado para moviles: menos resolucion y ciudadanos solo cercanos.',
    dprMax: 1,
    antialias: false,
    npcActiveRadius: 58,
    npcDensity: 0.7,
    particleScale: 0.45,
  },
  BATTERY: {
    id: 'BATTERY',
    label: 'Bateria',
    summary: 'Minimo consumo: resolucion reducida y ambiente casi quieto.',
    dprMax: 0.85,
    antialias: false,
    npcActiveRadius: 42,
    npcDensity: 0.5,
    particleScale: 0.25,
  },
};

const PERFORMANCE_PROFILE_STORAGE_KEY = 'dungeon_dice_performance_profile_v1';

export function resolveDefaultPerformanceProfileId(): PerformanceProfileId {
  return isMobileOptimizationTarget() ? 'PERFORMANCE' : 'BALANCED';
}

function isPerformanceProfileId(value: unknown): value is PerformanceProfileId {
  return (
    value === 'QUALITY' ||
    value === 'BALANCED' ||
    value === 'PERFORMANCE' ||
    value === 'BATTERY'
  );
}

function readInitialProfileId(): PerformanceProfileId {
  if (typeof window === 'undefined') return resolveDefaultPerformanceProfileId();
  try {
    const stored = window.localStorage.getItem(PERFORMANCE_PROFILE_STORAGE_KEY);
    if (isPerformanceProfileId(stored)) return stored;
  } catch (_) {}
  return resolveDefaultPerformanceProfileId();
}

let currentProfileId: PerformanceProfileId = readInitialProfileId();
const profileListeners = new Set<(id: PerformanceProfileId) => void>();

export function getPerformanceProfileId(): PerformanceProfileId {
  return currentProfileId;
}

export function getPerformanceProfile(): PerformanceProfile {
  return PERFORMANCE_PROFILES[currentProfileId];
}

export function setPerformanceProfileId(id: PerformanceProfileId): void {
  if (!isPerformanceProfileId(id) || id === currentProfileId) return;
  currentProfileId = id;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PERFORMANCE_PROFILE_STORAGE_KEY, id);
    }
  } catch (_) {}
  profileListeners.forEach((cb) => {
    try {
      cb(id);
    } catch (_) {}
  });
}

export function usePerformanceProfile(): PerformanceProfile {
  const [id, setId] = useState<PerformanceProfileId>(() => currentProfileId);
  useEffect(() => {
    setId(currentProfileId);
    const listener = (next: PerformanceProfileId) => setId(next);
    profileListeners.add(listener);
    return () => {
      profileListeners.delete(listener);
    };
  }, []);
  return PERFORMANCE_PROFILES[id];
}
