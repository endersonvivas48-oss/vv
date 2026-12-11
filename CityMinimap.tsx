import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getLiveCityObjectiveTarget,
  getLiveCityPlayerPos,
  getLiveCityWalkPath,
  useResolvedCityLayout,
} from './cityLayoutStore';
import type { LiveCityObjectiveTarget, LiveCityWalkPath } from './cityLayoutStore';
import {
  CITY_HALF_EXTENT,
  CITY_SECTIONS,
  getCitySectionAtPosition,
} from './citySections';
import type { CitySectionId } from './citySections';
import { STORY_GUIDE_NPC_POSITION } from './storyGuideSystem';
import type { BuildingType } from './cityLayoutData';
import {
  MINIMAP_SIZE,
  compassLabel,
  clampWorldToCity,
  headingAngle,
  minimapDistance,
  minimapToWorld,
  worldToMinimap,
} from './cityMinimapMath';
import { gameAudio, isAndroidDevice, useCompactViewport } from './utils';
import { CityFpsMeter } from './CityFpsMeter';
import { CITY_CAPTURE_PHOTO_EVENT } from './CityPhotoCaptureBridge';
import { ESCAPE_PRIORITY, useEscapeLayer } from './MenuShell';

interface PlayerSnapshot {
  x: number;
  z: number;
  heading: number;
}

interface MinimapDestination {
  x: number;
  z: number;
  label: string;
  buildingId?: string;
}

export interface CityMinimapProps {
  isStoryMode?: boolean;
  isForgeUnlocked?: boolean;
  isHidden?: boolean;
  onNavigate?: (target: { x: number; z: number }) => void;
}

const SECTION_SHORT_LABELS: Record<CitySectionId, string> = {
  SOUTH: 'SANTUARIO',
  CENTER: 'PLAZA',
  NORTH: 'ARENA',
  WEST_SOUTH: 'BAZAR',
  WEST_NORTH: 'MAESTROS',
  EAST_SOUTH: 'TABERNA',
  EAST_NORTH: 'FORJA',
};

/** Nombres completos partidos en líneas para el mapa ampliado. */
const SECTION_FULL_LABELS: Record<CitySectionId, string[]> = {
  SOUTH: ['Bulevar Sur', 'Santuario'],
  CENTER: ['Gran Plaza', 'del Mercado'],
  NORTH: ['Distrito Norte', 'Gran Arena'],
  WEST_SOUTH: ['Distrito Suroeste', 'Bazar'],
  WEST_NORTH: ['Distrito Noroeste', 'Maestros'],
  EAST_SOUTH: ['Distrito Sureste', 'Taberna'],
  EAST_NORTH: ['Distrito Noreste', 'Gran Forja'],
};

const SECTION_RECTS = Object.values(CITY_SECTIONS).map((section) => {
  const topLeft = worldToMinimap(section.bounds.minX, section.bounds.minZ);
  const bottomRight = worldToMinimap(section.bounds.maxX, section.bounds.maxZ);
  return {
    id: section.id,
    name: section.name,
    shortLabel: SECTION_SHORT_LABELS[section.id],
    accentColor: section.accentColor,
    x: topLeft.x,
    y: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
    centerX: (topLeft.x + bottomRight.x) / 2,
    centerY: (topLeft.y + bottomRight.y) / 2,
  };
});

const BUILDING_STYLE: Record<BuildingType, { color: string; legend: string }> = {
  TAVERN: { color: '#fbbf24', legend: 'taberna' },
  SHOP: { color: '#c084fc', legend: 'tienda' },
  FORGE: { color: '#fb7185', legend: 'forja' },
  ARENA: { color: '#38bdf8', legend: 'arena' },
};

const NPC_LABELS: Record<string, string> = {
  guide_arena: 'Guía de la Arena',
  guide_shop: 'Guía del Bazar',
  guide_forge: 'Guía de la Forja',
  guide_tavern: 'Guía de la Taberna',
  cit_blacksmith: 'Herrero',
  cit_scholar: 'Erudito',
  cit_bard: 'Bardo',
  cit_night_guard: 'Guardia nocturno',
  cit_guard_north_w: 'Guardia Norte-Oeste',
  cit_guard_north_e: 'Guardia Norte-Este',
  cit_guard_south_w: 'Guardia Sur-Oeste',
  cit_guard_south_e: 'Guardia Sur-Este',
};

const GUIDE_POINT = worldToMinimap(STORY_GUIDE_NPC_POSITION[0], STORY_GUIDE_NPC_POSITION[2]);

/**
 * Calzadas de la ciudad en coordenadas de mundo (x, z). Reproducen el bulevar
 * central y los senderos que unen la plaza con tienda, taberna y forja, para
 * que el minimapa se lea como un plano de piedra y no como una rejilla.
 */
const CITY_ROAD_SEGMENTS: Array<{
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
}> = [
  { x1: 0, z1: -53, x2: 0, z2: 49, width: 18 },
  { x1: 6.25, z1: 30.5, x2: 48, z2: 30.5, width: 10 },
  { x1: -27.1, z1: 31, x2: -6.25, z2: 31, width: 10 },
  { x1: -30.5, z1: 27.6, x2: -30.5, z2: 40.4, width: 10 },
  { x1: 6.25, z1: -3, x2: 50, z2: -3, width: 10 },
];

/** Recintos redondos que se dibujan encima del vial (plaza central). */
const CITY_ROAD_PLAZAS: Array<{ x: number; z: number; r: number }> = [
  { x: 0, z: 0, r: 13 },
];

/** Escala del plano dentro del medallón circular del minimapa compacto. */
const COMPACT_MAP_SCALE = 0.9;

/** Mantiene el estado minimizado del minimapa al entrar/salir de edificios, casas o diálogos. */
let persistedMinimapCollapsed = false;

export const CityMinimap: React.FC<CityMinimapProps> = ({
  isStoryMode = false,
  isForgeUnlocked = false,
  isHidden = false,
  onNavigate,
}) => {
  const layout = useResolvedCityLayout();
  const isAndroid = isAndroidDevice();
  const isCompactViewport = useCompactViewport(560, 768);
  const isCompactMinimap = isAndroid || isCompactViewport;
  const [collapsed, setCollapsedState] = useState<boolean>(() => persistedMinimapCollapsed);
  const setCollapsed: React.Dispatch<React.SetStateAction<boolean>> = (value) => {
    setCollapsedState((prev) => {
      const next = typeof value === 'function' ? value(prev) : value;
      persistedMinimapCollapsed = next;
      return next;
    });
  };
  const [isExpanded, setIsExpanded] = useState(false);
  const [captureSaved, setCaptureSaved] = useState(false);
  const [destination, setDestination] = useState<MinimapDestination | null>(null);

  const portalPoints = useMemo(
    () =>
      Array.from(
        new Map(layout.transitionPoints.map((portal) => [portal.specId, portal])).values()
      ).map((portal) => ({
        id: portal.specId,
        ...worldToMinimap(portal.x, portal.z),
      })),
    [layout.transitionPoints]
  );

  const getSectionDisplayName = (sectionId: CitySectionId, fallbackName: string) =>
    sectionId === 'EAST_NORTH' && !isForgeUnlocked ? 'Distrito Noreste — Taller' : fallbackName;

  const buildingPoints = useMemo(
    () =>
      layout.buildings.map((building) => {
        const point = worldToMinimap(building.position[0], building.position[2]);
        // El paseo debe terminar frente a la puerta, no dentro de la huella del edificio.
        const target = clampWorldToCity(building.safeExitPos[0], building.safeExitPos[2]);
        const isWorkshopOnly = building.type === 'FORGE' && !isForgeUnlocked;
        return {
          id: building.id,
          name: isWorkshopOnly ? 'Taller de Dados' : building.name,
          icon: building.icon,
          color: BUILDING_STYLE[building.type].color,
          legend: isWorkshopOnly ? 'taller' : BUILDING_STYLE[building.type].legend,
          worldX: target.x,
          worldZ: target.z,
          x: point.x,
          y: point.y,
        };
      }),
    [layout.buildings, isForgeUnlocked]
  );

  const npcPoints = useMemo(
    () =>
      Object.entries(layout.staticNpcPositions).map(([id, pos]) => {
        const point = worldToMinimap(pos[0], pos[2]);
        const isGuide = id.startsWith('guide_');
        const isGuard = id.startsWith('cit_guard') || id === 'cit_night_guard';
        return {
          id,
          label:
            id === 'guide_forge' && !isForgeUnlocked
              ? 'Guía del Taller'
              : NPC_LABELS[id] || 'Aldeano',
          color: isGuide ? '#fbbf24' : isGuard ? '#94a3b8' : '#22d3ee',
          x: point.x,
          y: point.y,
        };
      }),
    [layout.staticNpcPositions, isForgeUnlocked]
  );

  const rivalPoints = useMemo(
    () =>
      layout.alleyRivalCoords.map((pos, index) => {
        const point = worldToMinimap(pos[0], pos[2]);
        return { id: `rival_${index}`, x: point.x, y: point.y };
      }),
    [layout.alleyRivalCoords]
  );

  const resolvedDestination = useMemo(() => {
    if (!destination) return null;
    if (!destination.buildingId) return destination;
    const match = buildingPoints.find((b) => b.id === destination.buildingId);
    if (!match) return destination;
    return {
      ...destination,
      x: match.worldX,
      z: match.worldZ,
      label: match.name,
    };
  }, [destination, buildingPoints]);
  const [objective, setObjective] = useState<LiveCityObjectiveTarget | null>(() =>
    getLiveCityObjectiveTarget()
  );
  const [walkPath, setWalkPath] = useState<LiveCityWalkPath | null>(() =>
    getLiveCityWalkPath()
  );
  const [player, setPlayer] = useState<PlayerSnapshot>(() => {
    const [x, , z] = getLiveCityPlayerPos();
    return { x, z, heading: 0 };
  });
  const previousPlayerRef = useRef<{ x: number; z: number } | null>(null);
  const headingRef = useRef(0);
  const captureTimerRef = useRef<number | null>(null);

  const isPollingActive = !isHidden && (!collapsed || isExpanded);

  useEffect(() => {
    if (!isPollingActive) return;

    let frameId = 0;
    let lastSample = 0;

    const syncSnapshot = (updateHeading: boolean) => {
      const [x, , z] = getLiveCityPlayerPos();
      const previous = previousPlayerRef.current;
      if (updateHeading && previous) {
        const dx = x - previous.x;
        const dz = z - previous.z;
        if (Math.hypot(dx, dz) > 0.02) {
          headingRef.current = headingAngle(dx, dz);
        }
      }
      previousPlayerRef.current = { x, z };
      setPlayer((current) =>
        Math.abs(current.x - x) < 0.03 &&
        Math.abs(current.z - z) < 0.03 &&
        current.heading === headingRef.current
          ? current
          : { x, z, heading: headingRef.current }
      );

      const nextObjective = getLiveCityObjectiveTarget();
      setObjective((current) => (current === nextObjective ? current : nextObjective));

      const nextWalkPath = getLiveCityWalkPath();
      setWalkPath((current) => (current === nextWalkPath ? current : nextWalkPath));
    };

    // Sincronizar de inmediato al volver a mostrarse sin esperar al siguiente intervalo
    syncSnapshot(false);

    const sample = (time: number) => {
      frameId = requestAnimationFrame(sample);
      if (time - lastSample < 90) return;
      lastSample = time;
      syncSnapshot(true);
    };

    frameId = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frameId);
  }, [isPollingActive]);

  useEffect(() => {
    return () => {
      if (captureTimerRef.current !== null) {
        window.clearTimeout(captureTimerRef.current);
        captureTimerRef.current = null;
      }
    };
  }, []);

  useEscapeLayer({
    enabled: isExpanded && !isHidden,
    priority: ESCAPE_PRIORITY.HUD_OVERLAY + 2,
    onEscape: (_event, control) => {
      control.consume();
      gameAudio.playCrispClick();
      setIsExpanded(false);
    },
  });

  const playerPoint = worldToMinimap(player.x, player.z);
  const destinationPoint = resolvedDestination
    ? worldToMinimap(resolvedDestination.x, resolvedDestination.z)
    : null;
  const distance = resolvedDestination
    ? minimapDistance(player.x, player.z, resolvedDestination.x, resolvedDestination.z)
    : 0;
  const bearing = resolvedDestination
    ? compassLabel(resolvedDestination.x - player.x, resolvedDestination.z - player.z)
    : '—';
  const currentSection = getCitySectionAtPosition(player.x, player.z);
  const currentSectionId = currentSection.id;
  const canNavigate = Boolean(resolvedDestination && onNavigate);
  const objectivePoint = objective ? worldToMinimap(objective.x, objective.z) : null;
  const headingDegrees = (player.heading * 180) / Math.PI;

  const activeWalkPath =
    walkPath &&
    resolvedDestination &&
    Math.abs(walkPath.targetX - resolvedDestination.x) < 0.5 &&
    Math.abs(walkPath.targetZ - resolvedDestination.z) < 0.5
      ? walkPath
      : null;

  const routePoints = activeWalkPath
    ? [playerPoint, ...activeWalkPath.points.map((point) => worldToMinimap(point.x, point.z))]
    : destinationPoint
      ? [playerPoint, destinationPoint]
      : [];

  const routePathD =
    routePoints.length > 1
      ? routePoints
          .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
          .join(' ')
      : null;

  const handleMapClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const pointX = ((event.clientX - rect.left) / rect.width) * MINIMAP_SIZE;
    const pointY = ((event.clientY - rect.top) / rect.height) * MINIMAP_SIZE;
    const raw = minimapToWorld(pointX, pointY);
    const target = clampWorldToCity(raw.x, raw.z);
    const section = getCitySectionAtPosition(target.x, target.z);
    gameAudio.playCrispClick();
    setDestination({
      x: target.x,
      z: target.z,
      label: getSectionDisplayName(section.id, section.name),
    });
  };

  const handleCapture = () => {
    gameAudio.playCrispClick();
    window.dispatchEvent(new Event(CITY_CAPTURE_PHOTO_EVENT));
    setCaptureSaved(true);
    if (captureTimerRef.current !== null) {
      window.clearTimeout(captureTimerRef.current);
    }
    captureTimerRef.current = window.setTimeout(() => {
      captureTimerRef.current = null;
      setCaptureSaved(false);
    }, 1400);
  };

  if (!isExpanded && collapsed) {
    return (
      <div
        className={`absolute z-30 select-none pointer-events-auto transition-opacity duration-200 ${
          isCompactMinimap ? 'top-14 right-2 sm:top-2 sm:right-2' : 'top-20 right-2 sm:top-3 sm:right-3'
        } ${isHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
        aria-hidden={isHidden}
      >
        <button
          type="button"
          onClick={() => {
            gameAudio.playCrispClick();
            setCollapsed(false);
          }}
          className={`flex items-center justify-center rounded-full border border-amber-200/30 bg-[#0a0b07]/95 shadow-[0_6px_18px_rgba(0,0,0,0.6)] hover:bg-[#15160f] active:scale-95 transition-colors ${
            isCompactMinimap ? 'h-9 w-9 text-base' : 'h-11 w-11 text-lg'
          }`}
          aria-label="Expandir minimapa"
          title="Expandir minimapa"
        >
          🧭
        </button>
      </div>
    );
  }

  return (
    <div
      className={
        isExpanded
          ? `fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 ${
              isAndroid ? 'bg-slate-950/88' : 'bg-slate-950/80 backdrop-blur-sm'
            } transition-opacity duration-200 ${
              isHidden ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
            }`
          : `absolute z-30 select-none pointer-events-auto transition-opacity duration-200 ${
              isCompactMinimap ? 'top-14 right-2 sm:top-2 sm:right-2' : 'top-20 right-2 sm:top-3 sm:right-3'
            } ${isHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`
      }
      aria-hidden={isHidden}
      role={isExpanded ? 'dialog' : undefined}
      aria-modal={isExpanded ? true : undefined}
      aria-label={isExpanded ? 'Mapa ampliado de la Ciudadela' : undefined}
      onClick={
        isExpanded
          ? () => {
              gameAudio.playCrispClick();
              setIsExpanded(false);
            }
          : undefined
      }
    >
      <div
        className={
          isExpanded
            ? `w-full max-h-[calc(100dvh-16px)] flex flex-col overflow-y-auto rounded-2xl border border-cyan-400/30 bg-gradient-to-b from-slate-950/95 via-[#050d1f]/95 to-[#040b1a]/95 shadow-[0_10px_28px_rgba(0,0,0,0.6),0_0_22px_rgba(6,182,212,0.16)] ring-1 ring-white/5 ${
                isCompactMinimap
                  ? 'max-w-[min(92vw,calc(100dvh-100px),440px)]'
                  : 'max-w-[min(92vw,72vh,560px)]'
              }`
            : 'relative w-fit bg-transparent'
        }
        onClick={isExpanded ? (event) => event.stopPropagation() : undefined}
      >
        <div
          className={`${
            isExpanded ? 'flex' : 'hidden'
          } items-center gap-2 shrink-0 ${
            isCompactMinimap ? 'px-2 py-1' : 'px-2.5 py-1.5'
          } border-b border-cyan-400/15 bg-gradient-to-r from-cyan-950/50 via-slate-900/30 to-transparent`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.9)]" />
            <span className="flex flex-col min-w-0">
              <span
                className={`font-serif font-black tracking-wide text-cyan-100 truncate drop-shadow-[0_0_6px_rgba(34,211,238,0.35)] ${
                  isExpanded ? 'text-xs' : 'text-[10px]'
                }`}
              >
                Ciudadela
              </span>
              {isExpanded && (
                <span className="text-[8px] font-mono text-cyan-200/70 truncate">
                  {getSectionDisplayName(currentSection.id, currentSection.name)}
                </span>
              )}
            </span>
          </span>
          <span className="ml-auto rounded-full border border-amber-400/25 bg-amber-400/10 px-1.5 py-0.5 text-[8px] font-mono font-bold text-amber-200">
            {resolvedDestination ? `${Math.round(distance)} u · ${bearing}` : objective ? 'OBJETIVO' : 'MAPA'}
          </span>
          {isExpanded ? (
            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                setIsExpanded(false);
              }}
              className="w-5 h-5 rounded-lg flex items-center justify-center bg-white/5 hover:bg-rose-500/20 text-cyan-200 border border-white/10 hover:border-rose-400/40 text-[10px] font-bold cursor-pointer transition-colors"
              aria-label="Cerrar mapa ampliado"
            >
              ✕
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setCollapsed(false);
                  setIsExpanded(true);
                }}
                className="w-5 h-5 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/10 text-cyan-200 border border-white/10 text-[10px] font-bold cursor-pointer transition-colors"
                aria-label="Ampliar mapa"
                title="Ampliar mapa"
              >
                ⤢
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setCollapsed((value) => !value);
                }}
                className="w-5 h-5 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/10 text-cyan-200 border border-white/10 text-[10px] font-bold cursor-pointer transition-colors"
                aria-label={collapsed ? 'Expandir minimapa' : 'Contraer minimapa'}
              >
                {collapsed ? '▸' : '▾'}
              </button>
            </>
          )}
        </div>

        {(!collapsed || isExpanded) && (
          <>
            <div
              className={
                isExpanded
                  ? 'relative'
                  : isCompactMinimap
                  ? 'relative mx-auto h-24 w-24 [@media(min-height:480px)]:h-28 [@media(min-height:480px)]:w-28'
                  : 'relative mx-auto h-40 w-40 sm:h-48 sm:w-48'
              }
            >
              <div
                className={
                  isExpanded
                    ? 'contents'
                    : isCompactMinimap
                    ? 'absolute inset-[6px] overflow-hidden rounded-full border border-black/70 bg-[#0a0c07] shadow-[inset_0_2px_10px_rgba(0,0,0,0.85)]'
                    : 'absolute inset-3 overflow-hidden rounded-full border border-black/70 bg-[#0a0c07] shadow-[inset_0_2px_12px_rgba(0,0,0,0.85)]'
                }
              >
                <svg
                  viewBox={`0 0 ${MINIMAP_SIZE} ${MINIMAP_SIZE}`}
                  className={`block cursor-crosshair touch-none ${
                    isExpanded ? 'w-full h-auto' : 'h-full w-full'
                  }`}
                  style={
                    isExpanded
                      ? undefined
                      : { transform: `scale(${COMPACT_MAP_SCALE})`, transformOrigin: '50% 50%' }
                  }
                  onClick={handleMapClick}
                  role="img"
                  aria-label="Minimapa de la Ciudadela"
                >
                <defs>
                  <radialGradient id="mm-bg" cx="50%" cy="45%" r="72%">
                    <stop offset="0%" stopColor="#2c2d1d" />
                    <stop offset="55%" stopColor="#1a1c12" />
                    <stop offset="100%" stopColor="#0b0c08" />
                  </radialGradient>
                  <radialGradient id="mm-vignette" cx="50%" cy="50%" r="72%">
                    <stop offset="48%" stopColor="#000000" stopOpacity="0" />
                    <stop offset="100%" stopColor="#000000" stopOpacity="0.62" />
                  </radialGradient>
                  <linearGradient id="mm-route" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fde68a" />
                    <stop offset="100%" stopColor="#f59e0b" />
                  </linearGradient>
                  <pattern id="mm-grain" width="12" height="12" patternUnits="userSpaceOnUse">
                    <circle cx="2" cy="3" r="0.55" fill="#4f5036" fillOpacity="0.28" />
                    <circle cx="8" cy="7" r="0.45" fill="#75613f" fillOpacity="0.2" />
                    <circle cx="5" cy="10" r="0.35" fill="#2f3220" fillOpacity="0.35" />
                  </pattern>
                  <filter id="mm-glow" x="-60%" y="-60%" width="220%" height="220%">
                    <feGaussianBlur stdDeviation="2.2" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                <rect x={0} y={0} width={MINIMAP_SIZE} height={MINIMAP_SIZE} fill="url(#mm-bg)" />
                <rect x={0} y={0} width={MINIMAP_SIZE} height={MINIMAP_SIZE} fill="url(#mm-grain)" />

                {CITY_ROAD_SEGMENTS.map((road, index) => {
                  const from = worldToMinimap(road.x1, road.z1);
                  const to = worldToMinimap(road.x2, road.z2);
                  return (
                    <g key={`road_${index}`} pointerEvents="none">
                      <line
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke="#1b1a12"
                        strokeWidth={road.width + 4}
                        strokeLinecap="round"
                      />
                      <line
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke="#6f6856"
                        strokeWidth={road.width}
                        strokeLinecap="round"
                      />
                      <line
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke="#8b8470"
                        strokeWidth={Math.max(3, road.width - 5)}
                        strokeLinecap="round"
                        strokeOpacity={0.55}
                      />
                    </g>
                  );
                })}

                {CITY_ROAD_PLAZAS.map((plaza, index) => {
                  const center = worldToMinimap(plaza.x, plaza.z);
                  const radius = (plaza.r / (CITY_HALF_EXTENT * 2)) * MINIMAP_SIZE;
                  return (
                    <g key={`plaza_${index}`} pointerEvents="none">
                      <circle cx={center.x} cy={center.y} r={radius + 2.5} fill="#1b1a12" />
                      <circle cx={center.x} cy={center.y} r={radius} fill="#6f6856" />
                      <circle
                        cx={center.x}
                        cy={center.y}
                        r={Math.max(2, radius - 2.5)}
                        fill="none"
                        stroke="#9a927c"
                        strokeOpacity={0.65}
                        strokeWidth={1.6}
                      />
                    </g>
                  );
                })}

                {isExpanded &&
                  SECTION_RECTS.map((section) => {
                    const isCurrent = section.id === currentSectionId;
                    return (
                      <g key={section.id}>
                        <rect
                          x={section.x}
                          y={section.y}
                          width={section.width}
                          height={section.height}
                          fill={isCurrent ? `${section.accentColor}26` : 'rgba(214,201,168,0.035)'}
                          stroke={isCurrent ? `${section.accentColor}aa` : 'rgba(214,201,168,0.22)'}
                          strokeWidth={isCurrent ? 1.5 : 0.7}
                          strokeOpacity={isCurrent ? 0.85 : 0.55}
                        >
                        <title>{getSectionDisplayName(section.id, section.name)}</title>
                      </rect>
                      {isCurrent && (
                        <rect
                          x={section.x + 1}
                          y={section.y + 1}
                          width={Math.max(0, section.width - 2)}
                          height={Math.max(0, section.height - 2)}
                          fill="none"
                          stroke={section.accentColor}
                          strokeOpacity={0.25}
                          strokeWidth={0.6}
                          pointerEvents="none"
                        />
                      )}
                    </g>
                  );
                })}

                {SECTION_RECTS.map((section) => {
                  const fullLines =
                    section.id === 'EAST_NORTH' && !isForgeUnlocked
                      ? ['Distrito Noreste', 'Taller']
                      : SECTION_FULL_LABELS[section.id];
                  const labelOpacity = section.id === currentSectionId ? 0.95 : 0.6;
                  if (!isExpanded) {
                    // El medallón compacto se lee por las calzadas y los iconos;
                    // los nombres de distrito solo aparecen en el mapa ampliado.
                    return null;
                  }
                  return (
                    <g key={`label_${section.id}`} pointerEvents="none">
                      {fullLines.map((line, index) => (
                        <text
                          key={`${section.id}_${index}`}
                          x={section.centerX}
                          y={
                            section.centerY +
                            (fullLines.length > 1 ? -1.5 + index * 6 : 1.8)
                          }
                          textAnchor="middle"
                          fontSize={fullLines.length > 1 ? 4.6 : 5.2}
                          letterSpacing={0.35}
                          fontFamily="monospace"
                          fontWeight={700}
                          fill={section.accentColor}
                          opacity={labelOpacity}
                        >
                          {line}
                        </text>
                      ))}
                    </g>
                  );
                })}

                {npcPoints.map((npc) => (
                  <g key={npc.id} pointerEvents="none">
                    <circle
                      cx={npc.x}
                      cy={npc.y}
                      r={isExpanded ? 2.1 : 3.1}
                      fill={npc.color}
                      opacity={0.8}
                    />
                    <title>{npc.label}</title>
                  </g>
                ))}

                {isExpanded &&
                  rivalPoints.map((rival) => (
                    <g key={rival.id} pointerEvents="none">
                      <rect
                        x={rival.x - 1.8}
                        y={rival.y - 1.8}
                        width={3.6}
                        height={3.6}
                        transform={`rotate(45 ${rival.x} ${rival.y})`}
                        fill="#f43f5e"
                        opacity={0.85}
                      />
                      <title>Rival de callejuela</title>
                    </g>
                  ))}

                {buildingPoints.map((building) => (
                  <g
                    key={building.id}
                    className="cursor-pointer"
                    onClick={(event) => {
                      event.stopPropagation();
                      gameAudio.playCrispClick();
                      setDestination({
                        x: building.worldX,
                        z: building.worldZ,
                        label: building.name,
                        buildingId: building.id,
                      });
                    }}
                  >
                    <circle
                      cx={building.x}
                      cy={building.y}
                      r={isExpanded ? 6 : 7}
                      fill="#0d0f0a"
                      opacity={0.88}
                    />
                    <circle
                      cx={building.x}
                      cy={building.y}
                      r={isExpanded ? 6 : 7}
                      fill="none"
                      stroke={building.color}
                      strokeWidth={isExpanded ? 1 : 1.4}
                      opacity={0.85}
                    />
                    <text
                      x={building.x}
                      y={building.y + (isExpanded ? 2.6 : 2.9)}
                      textAnchor="middle"
                      fontSize={isExpanded ? 6.4 : 8}
                    >
                      {building.icon}
                    </text>
                    <title>{building.name}</title>
                  </g>
                ))}

                {portalPoints.map((portal) => (
                  <g key={portal.id} pointerEvents="none">
                    <circle cx={portal.x} cy={portal.y} r={4} fill="#fbbf24" opacity={0.08} />
                    <rect
                      x={portal.x - 2}
                      y={portal.y - 2}
                      width={4}
                      height={4}
                      transform={`rotate(45 ${portal.x} ${portal.y})`}
                      fill="#fcd34d"
                      opacity={0.9}
                    >
                      <title>Portal de sección</title>
                    </rect>
                  </g>
                ))}

                {isStoryMode && (
                  <g pointerEvents="none">
                    <circle cx={GUIDE_POINT.x} cy={GUIDE_POINT.y} r={6} fill="#f59e0b" opacity={0.18} />
                    <circle
                      cx={GUIDE_POINT.x}
                      cy={GUIDE_POINT.y}
                      r={4.2}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={0.9}
                      opacity={0.8}
                    />
                    <text
                      x={GUIDE_POINT.x}
                      y={GUIDE_POINT.y + 2.5}
                      textAnchor="middle"
                      fontSize={6}
                    >
                      📖
                    </text>
                    <title>Heraldo Valerius · guía de historia</title>
                  </g>
                )}

                {objectivePoint && objective && (
                  <g
                    className="cursor-pointer"
                    onClick={(event) => {
                      event.stopPropagation();
                      gameAudio.playCrispClick();
                      setDestination({ x: objective.x, z: objective.z, label: objective.label });
                    }}
                  >
                    <circle
                      cx={objectivePoint.x}
                      cy={objectivePoint.y}
                      r={7}
                      fill="#f43f5e"
                      opacity={0.18}
                    >
                      <animate
                        attributeName="r"
                        values="5;9;5"
                        dur="2.2s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.22;0.06;0.22"
                        dur="2.2s"
                        repeatCount="indefinite"
                      />
                    </circle>
                    <rect
                      x={objectivePoint.x - 4}
                      y={objectivePoint.y - 4}
                      width={8}
                      height={8}
                      transform={`rotate(45 ${objectivePoint.x} ${objectivePoint.y})`}
                      fill="#f43f5e"
                      stroke="#fecdd3"
                      strokeWidth={0.8}
                    />
                    <circle
                      cx={objectivePoint.x}
                      cy={objectivePoint.y}
                      r={1.5}
                      fill="#fff7ed"
                    />
                    <title>Objetivo: {objective.label}</title>
                  </g>
                )}

                {destinationPoint && (
                  <g pointerEvents="none">
                    <path
                      d={routePathD ?? ''}
                      fill="none"
                      stroke="url(#mm-route)"
                      strokeWidth={1.4}
                      strokeDasharray="4 3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#mm-glow)"
                      opacity={0.9}
                    >
                      <animate
                        attributeName="stroke-dashoffset"
                        from="0"
                        to="-14"
                        dur="1.1s"
                        repeatCount="indefinite"
                      />
                    </path>
                    <circle
                      cx={destinationPoint.x}
                      cy={destinationPoint.y}
                      r={6}
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth={1.3}
                    >
                      <animate
                        attributeName="r"
                        values="4;8;4"
                        dur="1.8s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.9;0.25;0.9"
                        dur="1.8s"
                        repeatCount="indefinite"
                      />
                    </circle>
                    <circle cx={destinationPoint.x} cy={destinationPoint.y} r={2.2} fill="#fde68a" />
                  </g>
                )}

                <g transform={`translate(${playerPoint.x} ${playerPoint.y})`}>
                  <circle r={7} fill="#e7dcc0" opacity={0.14}>
                    <animate attributeName="r" values="6;10;6" dur="2.4s" repeatCount="indefinite" />
                    <animate
                      attributeName="opacity"
                      values="0.18;0.04;0.18"
                      dur="2.4s"
                      repeatCount="indefinite"
                    />
                  </circle>
                  <g transform={`rotate(${headingDegrees + 90})`} filter="url(#mm-glow)">
                    <path
                      d="M 0 -8 L 5 5 L 0 2.5 L -5 5 Z"
                      fill="#f7f1df"
                      stroke="#14120c"
                      strokeWidth={1.4}
                      strokeLinejoin="round"
                    />
                  </g>
                </g>

                <rect
                  x={0}
                  y={0}
                  width={MINIMAP_SIZE}
                  height={MINIMAP_SIZE}
                  fill="url(#mm-vignette)"
                  pointerEvents="none"
                />
                {isExpanded && (
                  <rect
                    x={0.5}
                    y={0.5}
                    width={MINIMAP_SIZE - 1}
                    height={MINIMAP_SIZE - 1}
                    fill="none"
                    stroke="#c9a86a"
                    strokeOpacity={0.28}
                    strokeWidth={1}
                    pointerEvents="none"
                  />
                )}

                <g transform="translate(16 16)" pointerEvents="none">
                  <circle
                    r={10}
                    fill="#0a0b07"
                    opacity={0.78}
                    stroke="#c9a86a"
                    strokeOpacity={0.45}
                    strokeWidth={0.8}
                  />
                  <path d="M 0 -7 L 2.6 1.6 L 0 0.6 L -2.6 1.6 Z" fill="#e7dcc0" />
                  <text
                    x={0}
                    y={8}
                    textAnchor="middle"
                    fontSize={5.5}
                    fontFamily="monospace"
                    fontWeight={700}
                    fill="#c9a86a"
                  >
                    N
                  </text>
                </g>
                </svg>
              </div>

              {!isExpanded && (
                <svg
                  viewBox={`0 0 ${MINIMAP_SIZE} ${MINIMAP_SIZE}`}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="mm-rim-gradient" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#8a7448" />
                      <stop offset="32%" stopColor="#2e2719" />
                      <stop offset="64%" stopColor="#12100b" />
                      <stop offset="100%" stopColor="#5f4d33" />
                    </linearGradient>
                  </defs>
                  <circle cx="100" cy="100" r="99" fill="none" stroke="#050504" strokeWidth="2" />
                  <circle
                    cx="100"
                    cy="100"
                    r="94.5"
                    fill="none"
                    stroke="url(#mm-rim-gradient)"
                    strokeWidth="9"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r="86.5"
                    fill="none"
                    stroke="#050504"
                    strokeWidth="1.6"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r="99"
                    fill="none"
                    stroke="#e7dcc0"
                    strokeOpacity="0.1"
                    strokeWidth="1"
                  />
                  {Array.from({ length: 48 }).map((_, index) => {
                    const angle = (index / 48) * Math.PI * 2;
                    const isMajor = index % 4 === 0;
                    const innerRadius = isMajor ? 87.6 : 90.5;
                    const outerRadius = 97.5;
                    return (
                      <line
                        key={`rim_tick_${index}`}
                        x1={100 + Math.cos(angle) * innerRadius}
                        y1={100 + Math.sin(angle) * innerRadius}
                        x2={100 + Math.cos(angle) * outerRadius}
                        y2={100 + Math.sin(angle) * outerRadius}
                        stroke={isMajor ? '#e0c088' : '#9a855a'}
                        strokeOpacity={isMajor ? 0.75 : 0.3}
                        strokeWidth={isMajor ? 1.6 : 0.7}
                        strokeLinecap="round"
                      />
                    );
                  })}
                  {[0, 1, 2, 3].map((index) => {
                    const angle = (index / 4) * Math.PI * 2 - Math.PI / 2;
                    const x = 100 + Math.cos(angle) * 93;
                    const y = 100 + Math.sin(angle) * 93;
                    return (
                      <g key={`rim_stud_${index}`}>
                        <circle
                          cx={x}
                          cy={y}
                          r={2.6}
                          fill="#0b0906"
                          stroke="#c9a86a"
                          strokeWidth={0.9}
                        />
                        <circle cx={x} cy={y} r={0.9} fill="#e7dcc0" fillOpacity={0.8} />
                      </g>
                    );
                  })}
                </svg>
              )}

              <CityFpsMeter
                className={
                  isExpanded
                    ? 'absolute top-1.5 right-1.5 z-10'
                    : isCompactMinimap
                    ? 'absolute -bottom-0.5 -left-1 z-20 !px-1 !py-0 !text-[7px]'
                    : 'absolute bottom-1 left-1 z-20'
                }
              />
              <button
                type="button"
                onClick={handleCapture}
                className={
                  isExpanded
                    ? `absolute bottom-1.5 right-1.5 z-10 w-6 h-6 rounded-lg flex items-center justify-center bg-[#020617]/80 hover:bg-cyan-500/20 text-cyan-200 border border-cyan-400/25 text-[10px] cursor-pointer ${
                        isAndroid ? '' : 'backdrop-blur-sm'
                      } transition-colors`
                    : isCompactMinimap
                    ? 'absolute -bottom-0.5 -right-0.5 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-[#12130d]/95 text-[10px] text-amber-100 border border-amber-200/30 shadow-md hover:bg-[#1e1f15] active:scale-95 transition-colors'
                    : 'absolute bottom-1 right-1 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#12130d]/95 text-[11px] text-amber-100 border border-amber-200/30 shadow-lg hover:bg-[#1e1f15] active:scale-95 transition-colors'
                }
                aria-label="Capturar foto de la ciudad"
                title="Capturar foto (PNG)"
              >
                {captureSaved ? '✓' : '📷'}
              </button>

              {!isExpanded && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsExpanded(true);
                    }}
                    className={
                      isCompactMinimap
                        ? 'absolute -right-1 top-0.5 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-[#12130d]/95 text-[10px] text-amber-100 border border-amber-200/30 shadow-md hover:bg-[#1e1f15] active:scale-95 transition-colors'
                        : 'absolute -right-1.5 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#12130d]/95 text-[11px] text-amber-100 border border-amber-200/30 shadow-lg hover:bg-[#1e1f15] active:scale-95 transition-colors'
                    }
                    aria-label="Ampliar mapa"
                    title="Ampliar mapa"
                  >
                    ⤢
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setCollapsed(true);
                    }}
                    className={
                      isCompactMinimap
                        ? 'absolute -left-1 top-0.5 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-[#12130d]/95 text-[10px] text-amber-100 border border-amber-200/30 shadow-md hover:bg-[#1e1f15] active:scale-95 transition-colors'
                        : 'absolute -left-1.5 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#12130d]/95 text-[11px] text-amber-100 border border-amber-200/30 shadow-lg hover:bg-[#1e1f15] active:scale-95 transition-colors'
                    }
                    aria-label="Contraer minimapa"
                    title="Contraer minimapa"
                  >
                    ▾
                  </button>
                </>
              )}
            </div>

            {isExpanded && (
              <div
                className={`flex flex-wrap items-center shrink-0 border-t border-cyan-400/10 bg-slate-950/40 font-mono text-cyan-100/70 ${
                  isCompactMinimap ? 'gap-x-2 gap-y-0.5 px-2 py-1 text-[7.5px]' : 'gap-x-3 gap-y-1 px-3 py-1.5 text-[8px]'
                }`}
              >
                <span className="flex items-center gap-1">
                  <span className="text-cyan-300">▲</span> tú
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-amber-300">◆</span> portal
                </span>
                {buildingPoints.map((building) => (
                  <span key={building.id} className="flex items-center gap-1">
                    <span style={{ color: building.color }}>{building.icon}</span>
                    {building.legend}
                  </span>
                ))}
                <span className="flex items-center gap-1">
                  <span className="text-cyan-300">●</span> aldeano
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-rose-300">◆</span> rival
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-amber-200">⚑</span> destino
                </span>
                {objective && (
                  <span className="flex items-center gap-1">
                    <span className="text-rose-300">⚔</span> objetivo
                  </span>
                )}
                {isStoryMode && (
                  <span className="flex items-center gap-1">
                    <span className="text-amber-300">📖</span> guía
                  </span>
                )}
              </div>
            )}

            <div
              className={
                isExpanded
                  ? `flex items-center gap-1.5 shrink-0 border-t border-cyan-400/15 bg-slate-950/50 ${
                      isCompactMinimap ? 'px-2 py-1' : 'px-2.5 py-2'
                    }`
                  : isCompactMinimap
                  ? `mt-1 flex w-28 [@media(min-height:480px)]:w-32 items-center gap-1 rounded-full border border-amber-200/20 bg-[#0a0b07]/90 px-2 py-0.5 shadow-[0_4px_12px_rgba(0,0,0,0.55)] ${
                      isAndroid ? '' : 'backdrop-blur-sm'
                    }`
                  : 'mt-1.5 flex w-40 sm:w-48 items-center gap-1.5 rounded-full border border-amber-200/20 bg-[#0a0b07]/90 px-2.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)] backdrop-blur-sm'
              }
            >
              <span
                className={`font-mono truncate flex-1 ${
                  isExpanded
                    ? 'text-[10px] text-cyan-100/85'
                    : isCompactMinimap
                    ? 'text-[8px] text-stone-200/90'
                    : 'text-[9px] text-stone-200/90'
                }`}
              >
                {resolvedDestination
                  ? `⚑ Destino: ${resolvedDestination.label}`
                  : objective
                  ? `⚔️ Objetivo: ${objective.label}`
                  : `◆ Zona: ${currentSection.name.split('—')[0].trim()}`}
              </span>
              {canNavigate && resolvedDestination && (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    onNavigate?.({ x: resolvedDestination.x, z: resolvedDestination.z });
                    setIsExpanded(false);
                    setCollapsed(true);
                  }}
                  className="px-1.5 h-5 rounded-md flex items-center justify-center bg-gradient-to-r from-amber-500/30 to-yellow-500/25 hover:from-amber-400/40 hover:to-yellow-400/35 text-amber-50 border border-amber-300/50 shadow-[0_0_10px_rgba(245,158,11,0.25)] text-[9px] font-bold cursor-pointer transition-colors"
                  aria-label="Caminar al destino"
                >
                  Ir
                </button>
              )}
              {!resolvedDestination && objective && onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setDestination({ x: objective.x, z: objective.z, label: objective.label });
                    onNavigate?.({ x: objective.x, z: objective.z });
                    setIsExpanded(false);
                    setCollapsed(true);
                  }}
                  className="px-1.5 h-5 rounded-md flex items-center justify-center bg-gradient-to-r from-rose-500/30 to-amber-500/25 hover:from-rose-400/40 hover:to-amber-400/35 text-rose-50 border border-rose-300/50 shadow-[0_0_10px_rgba(244,63,94,0.25)] text-[9px] font-bold cursor-pointer transition-colors"
                  aria-label="Ir al objetivo de historia"
                >
                  Ir
                </button>
              )}
              {resolvedDestination && (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setDestination(null);
                  }}
                  className="w-5 h-5 rounded-md flex items-center justify-center bg-white/5 hover:bg-rose-500/20 text-rose-300 border border-white/10 hover:border-rose-400/40 text-[10px] font-bold cursor-pointer transition-colors"
                  aria-label="Borrar destino"
                >
                  ✕
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default CityMinimap;
