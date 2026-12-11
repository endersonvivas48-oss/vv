import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from './SafeHtml';
import {
  getCobblestoneRoadTexture,
  getStoneWallTexture,
  getRoofTileTexture,
  disposeCityTextures,
} from './cityTextures';
import { ProceduralDistrict } from './ProceduralDistrict';
import { DetailedNPC, DetailedPlayerAvatar } from './DetailedCharacters';
import { InstancedMedievalHouses, ResidentialHouseData, getHouseSafeExitPos } from './MedievalHouse';
import { BattleRewardModalData, CityDialogueData } from './types';
import { STORY_MODE_BY_ID } from './storyModeRegistry';
import { StoryCityModeData, StoryEncounterDefinition } from './storyModeTypes';
import { evaluateDynamicSequentialTrigger } from './storyModeProgress';
import {
  STORY_GUIDE_NPC_POSITION,
  buildStoryGuideDialogue,
  computeStoryObjectiveSnapshot,
  getStoryEncountersForStory,
} from './storyGuideSystem';
import { buildStoryConditionSeal, buildStoryEncounterChainSteps } from './storyDialogueBuilder';
import { getGladiatorPortraitUrls } from './gladiatorImageMap';
import { MAIN_CDN, MAIN_RAW } from './assetSources';
import { gameAudio } from './utils';
import {
  InstancedMedievalMarketStalls,
  MedievalCentralFountain,
  InstancedMedievalLampPosts,
  MedievalSunsetCitadelBackdrop,
} from './MedievalCityAtmosphere';
import { CityFloor3D } from './CityFloor3D';
import { MedievalChurch } from './MedievalChurch';
import { virtualInput } from './virtualInput';
import { isCityEnvironmentLoadSettled } from './cityEnvironmentPreloader';
import {
  InstancedMedievalBarrels,
  InstancedMedievalCrates,
  InstancedProvisionSacks,
  InstancedMedievalPlanters,
  InstancedMedievalOakTrees,
} from './MedievalProps';
import { InstancedGlbGroup, InstancedTransformItem } from './InstancedGlbGroup';
import { isMobileOptimizationTarget } from './glbRuntimeOptimizer';
import { usePerformanceProfile } from './performanceProfileStore';
import {
  getMeshMaterials,
  isMeshObject,
  markAsSharedAsset,
  markGeometryAsShared,
  markMaterialAsShared,
  useSceneTimer,
} from './ThreeSceneCleanup';
import {
  ALLEY_OPPONENTS_ROSTER,
  DUNGEON_LORDS_QUALIFIERS_ROSTER,
  RECRUIT_PRACTICE_ROSTER,
  SHADOW_THRONE_PURGE_ROSTER,
} from './campaignData';
import {
  CITY_PORTAL_TRIGGER_RADIUS,
  CITY_SECTIONS,
  CitySectionDef,
  CitySectionId,
  CitySectionTransitionPoint,
  SectionBounds,
  clampPositionToCitySection,
  getCitySectionAtPosition,
  getCitySectionTransitions,
  isPointInSection,
  resolveCitySectionLimitTransition,
} from './citySections';
import {
  CityEditorCategory,
  getAlleyRivalEditorKey,
  setLiveCityObjectiveTarget,
  setLiveCityPlayerPos,
  setLiveCityWalkPath,
  updateCityEntityTransform,
  useResolvedCityLayout,
} from './cityLayoutStore';
import { findCityPath, type CityPathPoint, type CityPathRect } from './cityPathfinding';
import type { CityEditorSelection } from './CityLayoutEditorOverlay';

const NPC_LOCAL_ORIGIN: [number, number, number] = [0, 0, 0];
const FRONT_FACING_MIN_DOT = 0.25;

/** Comprueba si el jugador (con su yaw actual en XZ) está orientado hacia un punto objetivo. */
function isPlayerFacingPoint(
  playerX: number,
  playerZ: number,
  playerYawRad: number,
  targetX: number,
  targetZ: number,
  minDot = FRONT_FACING_MIN_DOT
): boolean {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return true;
  const fwdX = Math.sin(playerYawRad);
  const fwdZ = Math.cos(playerYawRad);
  return (dx * fwdX + dz * fwdZ) / dist >= minDot;
}

/** Comprueba si el jugador está mirando hacia el interior de una fachada dado su vector normal exterior XZ. */
function isPlayerFacingFacade(
  playerYawRad: number,
  outwardNormalX: number,
  outwardNormalZ: number,
  minDot = FRONT_FACING_MIN_DOT
): boolean {
  const len = Math.hypot(outwardNormalX, outwardNormalZ);
  if (len < 0.0001) return true;
  const inwardX = -outwardNormalX / len;
  const inwardZ = -outwardNormalZ / len;
  const fwdX = Math.sin(playerYawRad);
  const fwdZ = Math.cos(playerYawRad);
  return fwdX * inwardX + fwdZ * inwardZ >= minDot;
}

/** Rango estable 0..1 por id: la densidad de NPCs no cambia entre re-renders. */
function hashNpcRenderRank(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 1000) / 1000;
}

const UNIFIED_CITY_BOUNDS: SectionBounds = {
  minX: -66,
  maxX: 66,
  minZ: -66,
  maxZ: 66,
};

const UNIFIED_CITY_FLOOR_BOUNDS: SectionBounds = {
  minX: -69,
  maxX: 69,
  minZ: -69,
  maxZ: 69,
};

const UNIFIED_CITY_LIT_LANTERN_INDICES = [4, 5, 6, 7, 14, 15, 16];

const TRANSITION_RING_GEO = markGeometryAsShared(
  new THREE.RingGeometry(
    CITY_PORTAL_TRIGGER_RADIUS * 0.78,
    CITY_PORTAL_TRIGGER_RADIUS * 0.96,
    32
  )
);
const TRANSITION_DISC_GEO = markGeometryAsShared(
  new THREE.CircleGeometry(CITY_PORTAL_TRIGGER_RADIUS * 0.78, 32)
);
const TRANSITION_ARROW_GEO = markGeometryAsShared(new THREE.CircleGeometry(0.36, 3));

const CityTransitionFloorMarker = React.memo(function CityTransitionFloorMarker({
  portal,
  playerPosRef,
  isModalActive,
  isEditorMode = false,
  onEditorSelect,
  onWalkToPortal,
}: {
  portal: CitySectionTransitionPoint;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  isModalActive: boolean;
  isEditorMode?: boolean;
  onEditorSelect?: (specId: string) => void;
  onWalkToPortal: (x: number, z: number) => void;
}) {
  const targetSection = CITY_SECTIONS[portal.toSection];
  const ringMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const discMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const arrowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const [isPlayerClose, setIsPlayerClose] = useState(false);
  const isCloseRef = useRef(false);

  // CircleGeometry(r, 3) tiene su vértice principal en +X; en rotación [-PI/2, 0, zRot],
  // rotar alrededor de Z alinea +X hacia (cos(zRot), 0, -sin(zRot)), es decir zRot = atan2(-dirZ, dirX).
  const arrowYawZ = useMemo(() => Math.atan2(-portal.dirZ, portal.dirX), [portal.dirX, portal.dirZ]);

  useFrame((state) => {
    const dist = Math.hypot(
      playerPosRef.current.x - portal.x,
      playerPosRef.current.z - portal.z
    );
    const nearNow = !isModalActive && dist < 4.5;
    if (nearNow !== isCloseRef.current) {
      isCloseRef.current = nearNow;
      setIsPlayerClose(nearNow);
    }

    const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 2.4);
    const proximityBoost = dist < 9 ? 1.0 - Math.min(1, dist / 9) : 0;

    if (ringMatRef.current) {
      ringMatRef.current.opacity = 0.28 + pulse * 0.1 + proximityBoost * 0.2;
      ringMatRef.current.emissiveIntensity = 0.35 + pulse * 0.2 + proximityBoost * 0.35;
    }
    if (discMatRef.current) {
      discMatRef.current.opacity = 0.08 + pulse * 0.04 + proximityBoost * 0.1;
    }
    if (arrowMatRef.current) {
      arrowMatRef.current.opacity = 0.34 + pulse * 0.12 + proximityBoost * 0.22;
    }
  });

  return (
    <group
      position={[portal.x, 0.025, portal.z]}
      onPointerDown={(e) => {
        if (isEditorMode && onEditorSelect) {
          e.stopPropagation();
          onEditorSelect(portal.specId);
          return;
        }
        if (isModalActive) return;
        e.stopPropagation();
        onWalkToPortal(portal.x, portal.z);
      }}
    >
      <mesh geometry={TRANSITION_DISC_GEO} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <meshBasicMaterial
          ref={discMatRef}
          color={targetSection.accentColor}
          transparent
          opacity={0.1}
          depthWrite={false}
        />
      </mesh>
      <mesh
        geometry={TRANSITION_RING_GEO}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.004, 0]}
        renderOrder={3}
      >
        <meshStandardMaterial
          ref={ringMatRef}
          color={targetSection.accentColor}
          emissive={targetSection.accentColor}
          emissiveIntensity={0.4}
          roughness={0.5}
          transparent
          opacity={0.32}
          depthWrite={false}
        />
      </mesh>
      <mesh
        geometry={TRANSITION_ARROW_GEO}
        rotation={[-Math.PI / 2, 0, arrowYawZ]}
        position={[portal.dirX * 0.55, 0.008, portal.dirZ * 0.55]}
        renderOrder={4}
      >
        <meshStandardMaterial
          ref={arrowMatRef}
          color="#f8fafc"
          emissive={targetSection.accentColor}
          emissiveIntensity={0.55}
          roughness={0.4}
          transparent
          opacity={0.38}
          depthWrite={false}
        />
      </mesh>
      {isPlayerClose && !isEditorMode && (
        <Html position={[0, 0.45, 0]} center distanceFactor={22}>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onWalkToPortal(portal.x, portal.z);
            }}
            className="px-2.5 py-1 rounded-full bg-slate-950/85 border text-[10px] font-serif font-bold text-white whitespace-nowrap shadow-lg cursor-pointer pointer-events-auto flex items-center gap-1"
            style={{ borderColor: `${targetSection.accentColor}99` }}
          >
            <span style={{ color: targetSection.accentColor }}>→</span>
            <span>{targetSection.name}</span>
          </button>
        </Html>
      )}
    </group>
  );
});

export interface CityNPC {
  id: string;
  editorKey: string;
  name: string;
  role: 'CHALLENGER' | 'MERCHANT' | 'BLACKSMITH' | 'CITIZEN' | 'TAVERN_KEEPER';
  title: string;
  position: [number, number, number];
  color: string;
  dialogue: string;
  icon: string;
  storyEncounter?: StoryEncounterDefinition;
  storyEval?: ReturnType<typeof evaluateDynamicSequentialTrigger>;
  storyStatus?: 'UNLOCKED' | 'LOCKED' | 'COMPLETED';
  isStoryGuideNpc?: boolean;
}

function getCityNpcPortraitUrls(npc: CityNPC): string[] {
  if (npc.role === 'CHALLENGER') {
    return getGladiatorPortraitUrls(npc.id, npc.name);
  }

  const rolePortraits: Record<string, string[]> = {
    guide_arena: [`${MAIN_CDN}/herald_valerius.webp`, `${MAIN_RAW}/herald_valerius.webp`],
    guide_shop: [`${MAIN_CDN}/custodio_eldrin.webp`, `${MAIN_RAW}/custodio_eldrin.webp`],
    guide_forge: [`${MAIN_CDN}/aprendiz_borin.webp`, `${MAIN_RAW}/aprendiz_borin.webp`],
    guide_tavern: [`${MAIN_CDN}/gladiador_brom.webp`, `${MAIN_RAW}/gladiador_brom.webp`],
    cit_blacksmith: [`${MAIN_CDN}/herrero_darren.webp`, `${MAIN_RAW}/herrero_darren.webp`],
    cit_scholar: [`${MAIN_CDN}/erudita_selene.webp`, `${MAIN_RAW}/erudita_selene.webp`],
    cit_bard: [`${MAIN_CDN}/bardo_alistair.webp`, `${MAIN_RAW}/bardo_alistair.webp`],
    cit_night_guard: [`${MAIN_CDN}/vaelor.webp`, `${MAIN_RAW}/vaelor.webp`],
    cit_guard_north_w: [`${MAIN_CDN}/aldric.webp`, `${MAIN_RAW}/aldric.webp`],
    cit_guard_north_e: [`${MAIN_CDN}/garran.webp`, `${MAIN_RAW}/garran.webp`],
    cit_guard_south_w: [`${MAIN_CDN}/marcus.webp`, `${MAIN_RAW}/marcus.webp`],
    cit_guard_south_e: [`${MAIN_CDN}/corvin.webp`, `${MAIN_RAW}/corvin.webp`],
  };

  return rolePortraits[npc.id] ?? [];
}

export interface CityBuilding {
  id: string;
  name: string;
  type: 'ARENA' | 'SHOP' | 'FORGE' | 'TAVERN';
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
  color: string;
  doorPos: [number, number, number];
  safeExitPos: [number, number, number];
  label: string;
  icon: string;
}

interface CityOverworldProps {
  playerName: string;
  activeCampaignIndex?: number;
  isForgeUnlocked?: boolean;
  isChampionOfCampaign?: boolean;
  completionsCount?: number;
  isGameMenuOpen: boolean;
  isCodexOpen: boolean;
  isTrophyOpen?: boolean;
  isSaveModalOpen?: boolean;
  isInspecting?: boolean;
  pendingRewardModal?: BattleRewardModalData | null;
  isGlobalModalOpen?: boolean;
  cameraYawOffset?: number;
  cameraZoomLevel?: number;
  pedestrianMode?: boolean;
  activeDialogue?: CityDialogueData | null;
  setActiveDialogue?: (dialogue: CityDialogueData | null) => void;
  savedPlayerPos?: [number, number, number];
  onSavePlayerPos?: (pos: [number, number, number]) => void;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  alleyCurrentFight: number;
  defeatedAlleyOpponents: string[];
  onStartAlleyFight: (oppId: string, spawnPos?: [number, number, number]) => void;
  onEnterArena: (challengerId?: string) => void;
  onEnterShop: () => void;
  onEnterWorkshop: () => void;
  onEnterTavern?: () => void;
  onOpenCodex: () => void;
  onOpenSpellbook: () => void;
  onReturnToHub: () => void;
  onEnterHouse?: (house: ResidentialHouseData) => void;
  onSceneReady?: () => void;
  onSectionChange?: (section: CitySectionDef, isTransition: boolean) => void;
  isStoryMode?: boolean;
  storyModeData?: StoryCityModeData;
  isCityLoadingActive?: boolean;
  storyConsultTrigger?: number;
  onStoryCinematicActiveChange?: (active: boolean) => void;
  isEditorMode?: boolean;
  editorSelectedEntity?: CityEditorSelection | null;
  onEditorSelectEntity?: (sel: CityEditorSelection | null) => void;
  editorMoveOnFloorClick?: boolean;
  editorSnapToGrid?: boolean;
  editorShowAllSections?: boolean;
  walkTarget?: { x: number; z: number } | null;
}

const AutonomousNPC = React.memo(function AutonomousNPC({
  npc,
  sectionBounds,
  activeRadius,
  stallObstacles,
  lanternObstacles,
  fountainPos,
  playerPosRef,
  nearestNpcIdRef,
  isCinematicBlockedRef,
  isBlockedByModal,
  isEditorMode = false,
  onInteract,
  onEditorSelect,
  onUpdatePos,
}: {
  npc: CityNPC;
  sectionBounds: SectionBounds;
  activeRadius: number;
  stallObstacles: Array<{ x: number; z: number }>;
  lanternObstacles: Array<[number, number]>;
  fountainPos: [number, number, number];
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  nearestNpcIdRef: React.MutableRefObject<string | null>;
  isCinematicBlockedRef?: React.MutableRefObject<boolean>;
  isBlockedByModal?: boolean;
  isEditorMode?: boolean;
  onInteract: (npc: CityNPC) => void;
  onEditorSelect?: (npc: CityNPC) => void;
  onUpdatePos: (id: string, x: number, z: number) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const isWalkingRef = useRef(false);
  const isNearRef = useRef(false);
  const aiAccumRef = useRef(Math.random() * 0.05);
  const timerRef = useSceneTimer();
  const isMobile = isMobileOptimizationTarget();

  const setWalkingSynchronized = (walking: boolean) => {
    isWalkingRef.current = walking;
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialNpcPos = useMemo<[number, number, number]>(() => [...npc.position], []);
  const portraitUrls = useMemo(() => getCityNpcPortraitUrls(npc), [npc]);

  const isBoulevardCitizen =
    npc.role === 'CITIZEN' &&
    Math.abs(npc.position[0]) < 9 &&
    npc.position[2] > -28 &&
    npc.position[2] < 32;
  const wanderRadius = isBoulevardCitizen ? 3.8 : npc.role === 'CHALLENGER' ? 2.0 : 1.7;
  const maxLeash = isBoulevardCitizen ? 5.0 : npc.role === 'CHALLENGER' ? 2.6 : 2.1;
  const patrolSpeed = npc.role === 'CITIZEN' ? 1.75 : npc.role === 'CHALLENGER' ? 1.55 : 1.35;
  const npcX = npc.position[0];
  const npcZ = npc.position[2];

  const stateRef = useRef({
    x: npc.position[0],
    z: npc.position[2],
    originX: npc.position[0],
    originZ: npc.position[2],
    targetX: npc.position[0],
    targetZ: npc.position[2],
    yaw: npc.position[0] < 0 ? Math.PI / 2 : -Math.PI / 2,
    baseYaw: npc.position[0] < 0 ? Math.PI / 2 : -Math.PI / 2,
    waitTime: 0.15 + Math.abs(Math.sin(npc.position[0] * 5.1 + npc.position[2] * 2.3)) * 1.15,
    isMoving: false,
  });

  useEffect(() => {
    const st = stateRef.current;
    if (
      Math.abs(st.originX - npcX) > 0.001 ||
      Math.abs(st.originZ - npcZ) > 0.001
    ) {
      st.originX = npcX;
      st.originZ = npcZ;
      st.x = npcX;
      st.z = npcZ;
      st.targetX = npcX;
      st.targetZ = npcZ;
      st.isMoving = false;
      isWalkingRef.current = false;
      onUpdatePos(npc.id, npcX, npcZ);
      if (groupRef.current) {
        groupRef.current.position.set(npcX, 0, npcZ);
      }
    }
  }, [npc.id, npcX, npcZ, onUpdatePos]);

  useFrame((state, delta) => {
    isNearRef.current =
      !isBlockedByModal &&
      !isCinematicBlockedRef?.current &&
      !isEditorMode &&
      nearestNpcIdRef.current === npc.id;
    if (isEditorMode && groupRef.current) {
      const st = stateRef.current;
      st.x = st.originX;
      st.z = st.originZ;
      st.isMoving = false;
      isWalkingRef.current = false;
      groupRef.current.position.set(st.originX, 0, st.originZ);
      return;
    }
    if (isBlockedByModal || !groupRef.current) return;

    const st = stateRef.current;
    const camDx = state.camera.position.x - st.x;
    const camDz = state.camera.position.z - st.z;
    const camDistSq = camDx * camDx + camDz * camDz;

    // Culling por radio de cámara: no actualizar IA/animación de NPCs fuera de alcance visual
    const maxActiveRadiusSq = activeRadius * activeRadius;
    if (camDistSq > maxActiveRadiusSq) {
      if (st.isMoving) {
        st.isMoving = false;
        setWalkingSynchronized(false);
        onUpdatePos(npc.id, st.x, st.z);
      }
      return;
    }

    // Limitar tasa de actualización de NPCs lejanos a 15–20 Hz (y 30 Hz cerca en Android)
    const farThrottleDistSq = isMobile ? 22 * 22 : 30 * 30;
    let effectiveDelta = delta;
    if (camDistSq > farThrottleDistSq) {
      aiAccumRef.current += delta;
      const stepInterval = isMobile ? 1 / 16 : 1 / 20;
      if (aiAccumRef.current < stepInterval) return;
      effectiveDelta = aiAccumRef.current;
      aiAccumRef.current = 0;
    } else if (isMobile) {
      aiAccumRef.current += delta;
      if (aiAccumRef.current < 1 / 30) return;
      effectiveDelta = aiAccumRef.current;
      aiAccumRef.current = 0;
    } else {
      aiAccumRef.current = 0;
    }

    const clampedDelta = Math.min(effectiveDelta, 0.1);
    const t = timerRef.current?.update(effectiveDelta) ?? 0;

    if (st.isMoving) {
      onUpdatePos(npc.id, st.x, st.z);
    }

    const dxPlayer = playerPosRef.current.x - st.x;
    const dzPlayer = playerPosRef.current.z - st.z;
    const distToPlayer = Math.hypot(dxPlayer, dzPlayer);

    if (distToPlayer < 4.8) {
      if (st.isMoving) {
        st.isMoving = false;
        setWalkingSynchronized(false);
        onUpdatePos(npc.id, st.x, st.z);
      }
      st.waitTime = Math.min(st.waitTime, 0.6);
      const lookYaw = Math.atan2(dxPlayer, dzPlayer);
      const angleDiff = lookYaw - st.yaw;
      const wrappedDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
      st.yaw += wrappedDiff * Math.min(1, 6 * clampedDelta);
      groupRef.current.position.set(st.x, 0, st.z);
      groupRef.current.rotation.y = st.yaw;
      return;
    }

    if (st.waitTime > 0) {
      st.waitTime -= clampedDelta;
      if (st.isMoving) {
        st.isMoving = false;
        setWalkingSynchronized(false);
      }
      const subtleWanderYaw = st.baseYaw + Math.sin(t * 0.8 + st.originX) * 0.4;
      const angleDiff = subtleWanderYaw - st.yaw;
      const wrappedDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
      st.yaw += wrappedDiff * Math.min(1, 4 * clampedDelta);

      if (st.waitTime <= 0) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 1.0 + Math.random() * wanderRadius;
        let candX = st.originX + Math.cos(angle) * dist;
        let candZ = st.originZ + Math.sin(angle) * dist;

        candX = THREE.MathUtils.clamp(
          candX,
          Math.max(sectionBounds.minX + 1.6, -64, st.originX - maxLeash),
          Math.min(sectionBounds.maxX - 1.6, 64, st.originX + maxLeash)
        );
        candZ = THREE.MathUtils.clamp(
          candZ,
          Math.max(sectionBounds.minZ + 1.6, -64, st.originZ - maxLeash),
          Math.min(sectionBounds.maxZ - 1.6, 64, st.originZ + maxLeash)
        );

        if (isBoulevardCitizen) {
          candX = THREE.MathUtils.clamp(candX, -7.5, 7.5);
        }

        if (Math.hypot(candX - fountainPos[0], candZ - fountainPos[2]) < 4.2) {
          const escAngle = Math.atan2(candZ - fountainPos[2], candX - fountainPos[0]);
          candX = fountainPos[0] + Math.cos(escAngle) * 4.5;
          candZ = fountainPos[2] + Math.sin(escAngle) * 4.5;
        }

        for (const stall of stallObstacles) {
          if (Math.hypot(candX - stall.x, candZ - stall.z) < 2.6) {
            candX = st.originX;
            candZ = st.originZ;
            break;
          }
        }

        for (const [lx, lz] of lanternObstacles) {
          if (Math.hypot(candX - lx, candZ - lz) < 1.5) {
            candX = st.originX;
            candZ = st.originZ;
            break;
          }
        }

        st.targetX = candX;
        st.targetZ = candZ;

        if (Math.hypot(st.targetX - st.x, st.targetZ - st.z) < 0.7) {
          st.waitTime = 0.8 + Math.random() * 1.4;
        } else {
          st.isMoving = true;
          setWalkingSynchronized(true);
        }
      }
    } else {
      const toX = st.targetX - st.x;
      const toZ = st.targetZ - st.z;
      const dist = Math.hypot(toX, toZ);

      if (dist > 0.3) {
        if (!st.isMoving) {
          st.isMoving = true;
          setWalkingSynchronized(true);
        }
        const nextNpcX = st.x + (toX / dist) * patrolSpeed * clampedDelta;
        const nextNpcZ = st.z + (toZ / dist) * patrolSpeed * clampedDelta;

        if (Math.hypot(nextNpcX - fountainPos[0], nextNpcZ - fountainPos[2]) < 3.9) {
          st.isMoving = false;
          setWalkingSynchronized(false);
          st.waitTime = 1.0;
          onUpdatePos(npc.id, st.x, st.z);
          return;
        }

        st.x = nextNpcX;
        st.z = nextNpcZ;

        const targetYaw = Math.atan2(toX, toZ);
        const angleDiff = targetYaw - st.yaw;
        const wrappedDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
        st.yaw += wrappedDiff * Math.min(1, 10 * clampedDelta);
      } else {
        st.isMoving = false;
        setWalkingSynchronized(false);
        st.waitTime = 1.2 + Math.random() * 1.8;
        onUpdatePos(npc.id, st.x, st.z);
      }
    }

    groupRef.current.position.set(st.x, 0, st.z);
    groupRef.current.rotation.y = st.yaw;
  });

  return (
    <group
      ref={groupRef}
      position={initialNpcPos}
      onPointerDown={(e) => {
        if (isBlockedByModal || isCinematicBlockedRef?.current) return;
        if (isEditorMode && onEditorSelect) {
          e.stopPropagation();
          onEditorSelect(npc);
          return;
        }
        // Solo permitir interacción cuando el jugador está justo enfrente y mirando al NPC
        if (nearestNpcIdRef.current !== npc.id) return;
        e.stopPropagation();
        onInteract(npc);
      }}
    >
      <DetailedNPC
        id={npc.id}
        name={npc.name}
        title={npc.title}
        role={npc.role}
        color={npc.color}
        position={NPC_LOCAL_ORIGIN}
        portraitUrls={portraitUrls}
        isNearRef={isNearRef}
        isWalkingRef={isWalkingRef}
        isPaused={Boolean(isBlockedByModal || isEditorMode)}
      />
    </group>
  );
});

/**
 * Subcomponente ligero aislado encargado únicamente de mostrar los botones flotantes
 * de interacción ("Entrar a casa" / "Hablar o Retar con NPC") leyendo los refs del jugador
 * sin provocar re-renders en todo CityOverworld.
 */
const CityInteractionPrompts = React.memo(function CityInteractionPrompts({
  nearestNpcIdRef,
  nearestHouseIdRef,
  nearestBuildingIdRef,
  isNearChurchRef,
  isCinematicBlockedRef,
  liveNpcPositions,
  npcs,
  houses,
  buildings,
  churchDoorPos,
  isModalActive,
  onInteractNpc,
  onEnterHouse,
  onEnterBuilding,
  onChurchBlessing,
}: {
  nearestNpcIdRef: React.MutableRefObject<string | null>;
  nearestHouseIdRef: React.MutableRefObject<string | null>;
  nearestBuildingIdRef: React.MutableRefObject<string | null>;
  isNearChurchRef: React.MutableRefObject<boolean>;
  isCinematicBlockedRef: React.MutableRefObject<boolean>;
  liveNpcPositions: React.MutableRefObject<Record<string, { x: number; z: number }>>;
  npcs: CityNPC[];
  houses: ResidentialHouseData[];
  buildings: CityBuilding[];
  churchDoorPos: [number, number, number];
  isModalActive: boolean;
  onInteractNpc: (npc: CityNPC) => void;
  onEnterHouse: (house: ResidentialHouseData) => void;
  onEnterBuilding: (building: CityBuilding) => void;
  onChurchBlessing: () => void;
}) {
  const [nearestIds, setNearestIds] = useState<{
    npcId: string | null;
    houseId: string | null;
    buildingId: string | null;
    nearChurch: boolean;
  }>({
    npcId: null,
    houseId: null,
    buildingId: null,
    nearChurch: false,
  });
  const prevNpcIdRef = useRef<string | null>(null);
  const prevHouseIdRef = useRef<string | null>(null);
  const prevBuildingIdRef = useRef<string | null>(null);
  const prevNearChurchRef = useRef<boolean>(false);
  const npcPromptGroupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const blocked = isModalActive || isCinematicBlockedRef.current;
    const nextNpcId = blocked ? null : nearestNpcIdRef.current;
    const nextHouseId = blocked ? null : nearestHouseIdRef.current;
    const nextBuildingId = blocked ? null : nearestBuildingIdRef.current;
    const nextNearChurch = blocked ? false : isNearChurchRef.current;

    if (
      nextNpcId !== prevNpcIdRef.current ||
      nextHouseId !== prevHouseIdRef.current ||
      nextBuildingId !== prevBuildingIdRef.current ||
      nextNearChurch !== prevNearChurchRef.current
    ) {
      prevNpcIdRef.current = nextNpcId;
      prevHouseIdRef.current = nextHouseId;
      prevBuildingIdRef.current = nextBuildingId;
      prevNearChurchRef.current = nextNearChurch;
      setNearestIds({
        npcId: nextNpcId,
        houseId: nextHouseId,
        buildingId: nextBuildingId,
        nearChurch: nextNearChurch,
      });
    }

    if (nextNpcId && npcPromptGroupRef.current) {
      const livePos = liveNpcPositions.current[nextNpcId];
      if (livePos) {
        npcPromptGroupRef.current.position.set(livePos.x, 0, livePos.z);
      }
    }
  });

  const activeNpc = useMemo(
    () => (nearestIds.npcId && !isModalActive ? npcs.find((n) => n.id === nearestIds.npcId) || null : null),
    [nearestIds.npcId, isModalActive, npcs]
  );

  const activeHouse = useMemo(
    () => (nearestIds.houseId && !isModalActive ? houses.find((h) => h.id === nearestIds.houseId) || null : null),
    [nearestIds.houseId, isModalActive, houses]
  );

  const activeBuilding = useMemo(
    () =>
      nearestIds.buildingId && !isModalActive
        ? buildings.find((b) => b.id === nearestIds.buildingId) || null
        : null,
    [nearestIds.buildingId, isModalActive, buildings]
  );

  const npcInitialPos: [number, number, number] = activeNpc
    ? (() => {
        const live = liveNpcPositions.current[activeNpc.id];
        return live ? [live.x, 0, live.z] : activeNpc.position;
      })()
    : [0, 0, 0];

  const localDoorZ = 4.6;

  return (
    <>
      {activeNpc && (
        <group ref={npcPromptGroupRef} position={npcInitialPos}>
          <Html position={[0, 3.5, 0]} center distanceFactor={20}>
            <div className="flex flex-col items-center gap-1 select-none pointer-events-auto">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCinematicBlockedRef.current) return;
                  onInteractNpc(activeNpc);
                }}
                className={`py-2 px-5 rounded-full font-serif font-black text-xs shadow-2xl border transition-all transform hover:scale-110 active:scale-95 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeNpc.role === 'CHALLENGER'
                    ? 'bg-gradient-to-r from-red-600 to-rose-700 text-white border-red-300 shadow-[0_0_25px_rgba(239,68,68,0.95)] ring-2 ring-red-400/80'
                    : 'bg-gradient-to-r from-amber-500 to-yellow-500 text-black border-amber-200 shadow-[0_0_25px_rgba(245,158,11,0.95)] ring-2 ring-amber-300/80'
                }`}
              >
                <span>{activeNpc.role === 'CHALLENGER' ? '⚔️' : '💬'}</span>
                <span>
                  {activeNpc.role === 'CHALLENGER'
                    ? `Retar a ${activeNpc.name} (E)`
                    : `Hablar con ${activeNpc.name} (E)`}
                </span>
              </button>
            </div>
          </Html>
        </group>
      )}

      {activeHouse && (
        <group position={activeHouse.pos} rotation={[0, activeHouse.rot, 0]}>
          <Html position={[0, 1.85, localDoorZ + 0.4]} center distanceFactor={22}>
            <div className="flex flex-col items-center gap-1 select-none pointer-events-auto">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCinematicBlockedRef.current) return;
                  onEnterHouse(activeHouse);
                }}
                className="py-1.5 px-4 rounded-full font-serif font-black text-xs sm:text-sm shadow-[0_0_20px_rgba(245,158,11,0.8)] border-2 border-amber-300 bg-gradient-to-r from-amber-500 to-yellow-400 text-black transition-all transform hover:scale-105 active:scale-95 cursor-pointer whitespace-nowrap flex items-center gap-1.5"
              >
                <span>🏠</span>
                <span>Entrar a {activeHouse.houseName} (E)</span>
              </button>
            </div>
          </Html>
        </group>
      )}

      {activeBuilding && (
        <group position={[activeBuilding.doorPos[0], 0, activeBuilding.doorPos[2]]}>
          <Html position={[0, 2.25, 0]} center distanceFactor={22}>
            <div className="flex flex-col items-center gap-1 select-none pointer-events-auto">
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCinematicBlockedRef.current) return;
                  onEnterBuilding(activeBuilding);
                }}
                className={`py-2 px-5 rounded-full font-serif font-black text-xs sm:text-sm shadow-2xl border-2 transition-all transform hover:scale-105 active:scale-95 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  activeBuilding.type === 'ARENA'
                    ? 'bg-gradient-to-r from-red-600 to-amber-500 text-white border-amber-200 shadow-[0_0_25px_rgba(239,68,68,0.9)]'
                    : 'bg-gradient-to-r from-amber-500 to-yellow-400 text-black border-amber-200 shadow-[0_0_22px_rgba(245,158,11,0.9)]'
                }`}
              >
                <span>{activeBuilding.icon}</span>
                <span>Entrar a {activeBuilding.name} (E)</span>
              </button>
            </div>
          </Html>
        </group>
      )}

      {nearestIds.nearChurch && !isModalActive && (
        <group position={churchDoorPos}>
          <Html position={[0, 2.25, 0]} center distanceFactor={22}>
            <div className="flex flex-col items-center gap-1 select-none pointer-events-auto">
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCinematicBlockedRef.current) return;
                  onChurchBlessing();
                }}
                className="py-2 px-5 rounded-full font-serif font-black text-xs sm:text-sm shadow-[0_0_24px_rgba(251,191,36,0.9)] border-2 border-amber-200 bg-gradient-to-r from-amber-500 to-yellow-400 text-black transition-all transform hover:scale-105 active:scale-95 cursor-pointer whitespace-nowrap flex items-center gap-1.5"
              >
                <span>⛪</span>
                <span>Recibir Bendición (E)</span>
              </button>
            </div>
          </Html>
        </group>
      )}
    </>
  );
});

const DynamicAtmosphereParticles = React.memo(function DynamicAtmosphereParticles({
  weatherType = 'ASTRAL_DUST',
  sectionBounds,
  isPaused = false,
  particleScale = 1,
}: {
  weatherType: 'ASTRAL_DUST' | 'GOLDEN_EMBERS' | 'RAIN';
  sectionBounds: SectionBounds;
  isPaused?: boolean;
  particleScale?: number;
}) {
  const isMobile = isMobileOptimizationTarget();

  const pointsRef = useRef<THREE.Points>(null);
  const particleAccumRef = useRef(0);
  const timerRef = useSceneTimer();

  const particleGeo = useMemo(() => {
    const baseCount = isMobile ? 28 : 68;
    const count = Math.max(6, Math.round(baseCount * particleScale));
    const spanX = Math.max(24, sectionBounds.maxX - sectionBounds.minX);
    const spanZ = Math.max(24, sectionBounds.maxZ - sectionBounds.minZ);
    const centerX = (sectionBounds.minX + sectionBounds.maxX) * 0.5;
    const centerZ = (sectionBounds.minZ + sectionBounds.maxZ) * 0.5;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = centerX + (Math.random() - 0.5) * spanX;
      pos[i * 3 + 1] = 0.5 + Math.random() * 20;
      pos[i * 3 + 2] = centerZ + (Math.random() - 0.5) * spanZ;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return geo;
  }, [isMobile, particleScale, sectionBounds.minX, sectionBounds.maxX, sectionBounds.minZ, sectionBounds.maxZ]);

  const particleMat = useMemo(() => {
    const color =
      weatherType === 'GOLDEN_EMBERS'
        ? '#f59e0b'
        : weatherType === 'RAIN'
        ? '#38bdf8'
        : '#c084fc';

    return new THREE.PointsMaterial({
      color,
      size: weatherType === 'RAIN' ? 0.35 : 0.22,
      transparent: true,
      opacity: 0.65,
    });
  }, [weatherType]);

  useEffect(() => {
    return () => {
      if (particleGeo && typeof particleGeo.dispose === 'function') {
        try {
          particleGeo.dispose();
        } catch (_) {}
      }
    };
  }, [particleGeo]);

  useEffect(() => {
    return () => {
      if (particleMat && typeof particleMat.dispose === 'function') {
        try {
          particleMat.dispose();
        } catch (_) {}
      }
    };
  }, [particleMat]);

  useFrame((_, delta) => {
    if (isPaused || !pointsRef.current) return;

    let stepDelta = Math.min(Math.max(0, delta || 0), 0.1);
    if (isMobile) {
      particleAccumRef.current += delta;
      if (particleAccumRef.current < 1 / 20) return;
      stepDelta = Math.min(particleAccumRef.current, 0.12);
      particleAccumRef.current = 0;
    }

    const posAttr = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const t = timerRef.current?.update(stepDelta) ?? 0;

    for (let i = 0; i < arr.length; i += 3) {
      if (weatherType === 'RAIN') {
        arr[i + 1] -= stepDelta * 18;
        if (arr[i + 1] < 0.2) arr[i + 1] = 22;
      } else {
        arr[i + 1] -= stepDelta * 0.45;
        arr[i] += Math.sin(t * 0.8 + i) * 0.02 * (isMobile ? 2.5 : 1);
        if (arr[i + 1] < 0.2) arr[i + 1] = 22;
      }
    }
    posAttr.needsUpdate = true;
  });

  return <points ref={pointsRef} geometry={particleGeo} material={particleMat} />;
});

const EDITOR_PICK_HITBOX_GEO = markGeometryAsShared(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12));
const EDITOR_MARKER_RING_GEO = markGeometryAsShared(new THREE.RingGeometry(1.15, 1.45, 24));
const EDITOR_SELECTED_RING_GEO = markGeometryAsShared(new THREE.RingGeometry(2.1, 2.55, 32));
const EDITOR_SELECTED_CROSS_X_GEO = markGeometryAsShared(new THREE.BoxGeometry(6.0, 0.08, 0.16));
const EDITOR_SELECTED_CROSS_Z_GEO = markGeometryAsShared(new THREE.BoxGeometry(0.16, 0.08, 6.0));
const EDITOR_PICK_HITBOX_MAT = markMaterialAsShared(
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
);

const CityEditorPickMarker = React.memo(function CityEditorPickMarker({
  category,
  id,
  position,
  isSelected,
  ringRadiusScale = 1,
  onSelect,
}: {
  category: CityEditorCategory;
  id: string;
  position: [number, number, number];
  isSelected: boolean;
  ringRadiusScale?: number;
  onSelect: (sel: CityEditorSelection) => void;
}) {
  const color =
    category === 'NPC'
      ? '#38bdf8'
      : category === 'TREE'
      ? '#4ade80'
      : category === 'HOUSE'
      ? '#fbbf24'
      : category === 'BUILDING' || category === 'LANDMARK'
      ? '#f43f5e'
      : category === 'TRANSITION'
      ? '#2dd4bf'
      : '#c084fc';

  return (
    <group
      position={[position[0], 0.06, position[2]]}
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect({ category, id });
      }}
    >
      <mesh geometry={EDITOR_PICK_HITBOX_GEO} position={[0, 1.1, 0]} scale={[ringRadiusScale, 1, ringRadiusScale]}>
        <primitive object={EDITOR_PICK_HITBOX_MAT} attach="material" />
      </mesh>
      <mesh
        geometry={isSelected ? EDITOR_SELECTED_RING_GEO : EDITOR_MARKER_RING_GEO}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[ringRadiusScale, ringRadiusScale, 1]}
        renderOrder={8}
      >
        <meshBasicMaterial
          color={isSelected ? '#fde047' : color}
          transparent
          opacity={isSelected ? 0.95 : 0.45}
          depthWrite={false}
        />
      </mesh>
      {isSelected && (
        <>
          <mesh geometry={EDITOR_SELECTED_CROSS_X_GEO} position={[0, 0.03, 0]} renderOrder={9}>
            <meshBasicMaterial color="#fb7185" transparent opacity={0.85} depthWrite={false} />
          </mesh>
          <mesh geometry={EDITOR_SELECTED_CROSS_Z_GEO} position={[0, 0.03, 0]} renderOrder={9}>
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} depthWrite={false} />
          </mesh>
        </>
      )}
    </group>
  );
});

function buildCityProvisionsInstances(): {
  barrels: InstancedTransformItem[];
  crates: InstancedTransformItem[];
  sacks: InstancedTransformItem[];
} {
  const barrels: InstancedTransformItem[] = [
    { position: [25.5, 0, 12.2], scale: 1.0 },
    { position: [26.6, 0, 12.5], scale: 0.95 },
    { position: [25.9, 0, 13.3], scale: 0.9 },
    { position: [28.2, 0, 12.4], scale: 1.05 },
    { position: [-28.0, 0, 12.0], scale: 1.0 },
    { position: [-27.3, 0, 11.2], scale: 0.88 },
  ];

  const crates: InstancedTransformItem[] = [
    { position: [27.3, 0, 13.1], rotation: [0, 0.2, 0], scale: 0.98 },
    { position: [27.1, 0.98, 13.1], rotation: [0, -0.1, 0], scale: 0.85 },
    { position: [-25.6, 0, 11.8], rotation: [0, -0.3, 0], scale: 1.0 },
    { position: [-26.7, 0, 12.4], rotation: [0, 0.25, 0], scale: 0.92 },
  ];

  const sacks: InstancedTransformItem[] = [];

  const stacks: Array<{
    position: [number, number, number];
    rotation: [number, number, number];
    scale: number;
  }> = [
    { position: [-13.8, 0, 6.4], rotation: [0, 0.4, 0], scale: 0.82 },
    { position: [-13.8, 0, -6.4], rotation: [0, -0.3, 0], scale: 0.86 },
    { position: [13.8, 0, 6.4], rotation: [0, -0.5, 0], scale: 0.82 },
    { position: [13.8, 0, -6.4], rotation: [0, 0.2, 0], scale: 0.86 },
  ];

  const parentMat = new THREE.Matrix4();
  const childMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();

  const composeChild = (
    parentM: THREE.Matrix4,
    pos: [number, number, number],
    rot: [number, number, number],
    scl: number
  ): InstancedTransformItem => {
    p.set(...pos);
    e.set(...rot, 'XYZ');
    q.setFromEuler(e);
    s.set(scl, scl, scl);
    childMat.compose(p, q, s);
    worldMat.multiplyMatrices(parentM, childMat);
    worldMat.decompose(p, q, s);
    e.setFromQuaternion(q, 'XYZ');
    return {
      position: [p.x, p.y, p.z],
      rotation: [e.x, e.y, e.z],
      scale: [s.x, s.y, s.z],
    };
  };

  for (const st of stacks) {
    p.set(...st.position);
    e.set(...st.rotation, 'XYZ');
    q.setFromEuler(e);
    s.set(st.scale, st.scale, st.scale);
    parentMat.compose(p, q, s);

    crates.push(
      composeChild(parentMat, [0, 0, 0], [0, 0.1, 0], 1.1),
      composeChild(parentMat, [1.25, 0, 0.1], [0, -0.15, 0], 1.05),
      composeChild(parentMat, [0.55, 1.15, 0.05], [0, 0.25, 0], 0.95)
    );
    barrels.push(
      composeChild(parentMat, [-1.1, 0, 0], [0, 0, 0], 1.0),
      composeChild(parentMat, [-0.8, 0, 0.9], [0, 0.3, 0], 0.9)
    );
    sacks.push(composeChild(parentMat, [0.7, 0.3, 0.7], [0.2, 0.4, 0], 1.0));
  }

  return { barrels, crates, sacks };
}

const CITY_PROVISIONS_INSTANCES = buildCityProvisionsInstances();

const CITY_PERIMETER_WALL_INSTANCES: InstancedTransformItem[] = [
  { position: [0, 4.5, 68] },
  { position: [0, 4.5, -68] },
  { position: [-68, 4.5, 0], rotation: [0, Math.PI / 2, 0] },
  { position: [68, 4.5, 0], rotation: [0, Math.PI / 2, 0] },
];

const CITY_CORNER_TOWER_INSTANCES: InstancedTransformItem[] = [
  { position: [-68, 7.2, 68] },
  { position: [-68, 7.2, -68] },
  { position: [68, 7.2, 68] },
  { position: [68, 7.2, -68] },
];

export function CityOverworld({
  playerName,
  activeCampaignIndex = 0,
  isForgeUnlocked = false,
  isChampionOfCampaign = false,
  isGameMenuOpen,
  isCodexOpen,
  isTrophyOpen = false,
  isSaveModalOpen = false,
  isInspecting = false,
  cameraYawOffset = 0,
  cameraZoomLevel = 1.0,
  pedestrianMode = false,
  activeDialogue = null,
  setActiveDialogue,
  savedPlayerPos = [0, 0, 36],
  onSavePlayerPos,
  campaignPhase,
  defeatedAlleyOpponents,
  timeOfDay = 0,
  onStartAlleyFight,
  onEnterArena,
  onEnterShop,
  onEnterWorkshop,
  onEnterTavern,
  onEnterHouse,
  onSceneReady,
  onSectionChange,
  isStoryMode = false,
  storyModeData,
  isCityLoadingActive = false,
  storyConsultTrigger = 0,
  onStoryCinematicActiveChange,
  pendingRewardModal = null,
  isGlobalModalOpen = false,
  isEditorMode = false,
  editorSelectedEntity = null,
  onEditorSelectEntity,
  editorMoveOnFloorClick = true,
  editorSnapToGrid = true,
  editorShowAllSections = true,
  walkTarget = null,
}: CityOverworldProps & { timeOfDay?: 0 | 1 | 2; cameraZoomLevel?: number }) {
  const isMobile = isMobileOptimizationTarget();
  const performanceProfile = usePerformanceProfile();
  const resolvedLayout = useResolvedCityLayout();
  const keysDown = useRef<Record<string, boolean>>({});
  const playerRef = useRef<THREE.Group>(null);
  const hasInitializedCameraRef = useRef(false);
  const hasReportedSceneReadyRef = useRef(false);
  const settledTimestampRef = useRef<number | null>(null);
  const framesSinceSettledRef = useRef(0);
  const onSceneReadyRef = useRef(onSceneReady);
  onSceneReadyRef.current = onSceneReady;
  const onSectionChangeRef = useRef(onSectionChange);
  onSectionChangeRef.current = onSectionChange;
  const playerPos = useRef(new THREE.Vector3(savedPlayerPos[0], savedPlayerPos[1], savedPlayerPos[2]));
  const [activeSectionId, setActiveSectionId] = useState<CitySectionId>(
    () => getCitySectionAtPosition(savedPlayerPos[0], savedPlayerPos[2]).id
  );
  const activeSectionIdRef = useRef<CitySectionId>(activeSectionId);
  activeSectionIdRef.current = activeSectionId;
  const activeSection = CITY_SECTIONS[activeSectionId];
  const mountPlayerAvatarPos = useMemo<[number, number, number]>(
    () => [savedPlayerPos[0], 0, savedPlayerPos[2]],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const clickTargetScratchRef = useRef(new THREE.Vector3());
  const targetClickPos = useRef<THREE.Vector3 | null>(null);
  const autoWalkPathRef = useRef<CityPathPoint[] | null>(null);
  const autoWalkPathIndexRef = useRef<number>(0);
  const pathObstaclesRef = useRef<CityPathRect[]>([]);
  const isUnifiedCityViewRef = useRef<boolean>(false);
  const playerYaw = useRef(Math.PI);
  const pedestrianLookOffset = useRef(0);
  const gl = useThree((state) => state.gl);

  const clearAutoWalkPath = useCallback(() => {
    autoWalkPathRef.current = null;
    autoWalkPathIndexRef.current = 0;
    setLiveCityWalkPath(null);
  }, []);

  const setClickWalkDestination = useCallback((x: number, z: number) => {
    clickTargetScratchRef.current.set(x, 0, z);
    targetClickPos.current = clickTargetScratchRef.current;
  }, []);

  useEffect(() => {
    if (!walkTarget) {
      clearAutoWalkPath();
      return;
    }
    const startPoint: CityPathPoint = { x: playerPos.current.x, z: playerPos.current.z };
    const goalPoint: CityPathPoint = { x: walkTarget.x, z: walkTarget.z };
    const path = isUnifiedCityViewRef.current
      ? findCityPath(startPoint, goalPoint, pathObstaclesRef.current)
      : [];
    const points = path.length > 0 ? path : [goalPoint];
    autoWalkPathRef.current = points;
    autoWalkPathIndexRef.current = 0;
    const firstPoint = points[0];
    setClickWalkDestination(firstPoint.x, firstPoint.z);
    if (path.length > 0) {
      setLiveCityWalkPath({ targetX: goalPoint.x, targetZ: goalPoint.z, points: path });
    } else {
      setLiveCityWalkPath(null);
    }
  }, [walkTarget, clearAutoWalkPath, setClickWalkDestination]);

  useEffect(() => {
    if (!pedestrianMode) return;
    const canvas = gl.domElement;
    pedestrianLookOffset.current = 0;
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    let activePointerId: number | null = null;
    let lastX = 0;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      activePointerId = event.pointerId;
      lastX = event.clientX;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // El puntero pudo terminar antes de capturarse; el arrastre sigue por eventos normales.
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (activePointerId !== event.pointerId) return;
      const deltaX = event.clientX - lastX;
      lastX = event.clientX;
      if (deltaX !== 0) {
        pedestrianLookOffset.current -= deltaX * 0.006;
      }
    };

    const handlePointerEnd = (event: PointerEvent) => {
      if (activePointerId !== event.pointerId) return;
      activePointerId = null;
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerEnd);
    canvas.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      canvas.style.touchAction = previousTouchAction;
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerEnd);
      canvas.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [pedestrianMode, gl]);

  const isPlayerWalkingRef = useRef(false);
  const nearestNpcIdRef = useRef<string | null>(null);
  const nearestNpcDistRef = useRef<number>(Infinity);
  const nearestHouseIdRef = useRef<string | null>(null);
  const nearestHouseDistRef = useRef<number>(Infinity);
  const nearestBuildingIdRef = useRef<string | null>(null);
  const nearestBuildingDistRef = useRef<number>(Infinity);
  const isNearChurchRef = useRef<boolean>(false);
  const nearestChurchDistRef = useRef<number>(Infinity);
  const lastExitTimeRef = useRef(Date.now() + 800);
  const portalCooldownUntilRef = useRef(Date.now() + 900);
  const hasTriggeredDoorRef = useRef(true);

  useEffect(() => {
    onSectionChangeRef.current?.(CITY_SECTIONS[activeSectionIdRef.current], false);
  }, []);

  useEffect(() => {
    return () => {
      clearAutoWalkPath();
    };
  }, []);

  useEffect(() => {
    const distDelta = Math.hypot(
      savedPlayerPos[0] - playerPos.current.x,
      savedPlayerPos[2] - playerPos.current.z
    );
    const targetSec = getCitySectionAtPosition(savedPlayerPos[0], savedPlayerPos[2]);
    if (distDelta < 0.25 && targetSec.id === activeSectionIdRef.current) {
      return;
    }
    lastExitTimeRef.current = Date.now() + 800;
    portalCooldownUntilRef.current = Date.now() + 900;
    hasTriggeredDoorRef.current = true;
    playerPos.current.set(savedPlayerPos[0], savedPlayerPos[1], savedPlayerPos[2]);
    setLiveCityPlayerPos(savedPlayerPos[0], 0, savedPlayerPos[2]);
    if (targetSec.id !== activeSectionIdRef.current) {
      activeSectionIdRef.current = targetSec.id;
      setActiveSectionId(targetSec.id);
      onSectionChangeRef.current?.(targetSec, false);
    }
    keysDown.current = {};
    targetClickPos.current = null;
    clearAutoWalkPath();
    isPlayerWalkingRef.current = false;
    virtualInput.reset();
    return () => {
      virtualInput.reset();
    };
  }, [savedPlayerPos]);

  const liveNpcPositions = useRef<Record<string, { x: number; z: number }>>({});
  const handleUpdateNpcPos = useCallback((id: string, x: number, z: number) => {
    const existing = liveNpcPositions.current[id];
    if (existing) {
      existing.x = x;
      existing.z = z;
    } else {
      liveNpcPositions.current[id] = { x, z };
    }
  }, []);

  const roadTex = useMemo(() => getCobblestoneRoadTexture(), []);
  const cityWallTex = useMemo(() => getStoneWallTexture(260, 12), []);
  const roofBrownTex = useMemo(() => getRoofTileTexture('#78350f'), []);

  useEffect(() => {
    return () => {
      disposeCityTextures();
    };
  }, []);

  const houseRotations: Record<string, number> = useMemo(
    () => ({
      house_1: 270,
      house_2: 270,
      house_3: 270,
      house_4: 270,
      house_9: 270,
      house_11: 270,
      house_5: 270,
      house_6: 270,
      house_7: 270,
      house_8: 270,
      house_10: 270,
      house_12: 270,
    }),
    []
  );

  const isDialogueActive = Boolean(activeDialogue);
  const isModalActive = isGameMenuOpen || isCodexOpen || Boolean(isTrophyOpen) || Boolean(isSaveModalOpen) || isInspecting || isDialogueActive || Boolean(pendingRewardModal) || Boolean(isGlobalModalOpen);
  const dialogueClosedUntilRef = useRef<number>(0);

  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const dirLightMainRef = useRef<THREE.DirectionalLight>(null);
  const ambientLightRef = useRef<THREE.AmbientLight>(null);

  const storyCinematicRef = useRef<{
    active: boolean;
    npcId: string;
    targetX: number;
    targetZ: number;
    targetYaw: number;
    openedDialogue: boolean;
    startedAt: number;
    pendingOpenAction: (() => void) | null;
  } | null>(null);
  const storyCinematicActiveRef = useRef<boolean>(false);
  const [isStoryCinematicActive, setIsStoryCinematicActive] = useState(false);
  const autoTriggeredStoryIdsRef = useRef<Set<string>>(new Set());
  const autoTriggeredGuideKeysRef = useRef<Set<string>>(new Set());
  const lastStoryConsultTriggerRef = useRef<number>(storyConsultTrigger);
  const storyDimProgressRef = useRef(0);
  const onStoryCinematicActiveChangeRef = useRef(onStoryCinematicActiveChange);
  onStoryCinematicActiveChangeRef.current = onStoryCinematicActiveChange;

  const isInteractionBlocked = isModalActive || isStoryCinematicActive;

  const activateStoryCinematic = (
    next: NonNullable<typeof storyCinematicRef.current>
  ) => {
    storyCinematicRef.current = next;
    storyCinematicActiveRef.current = true;
    nearestNpcIdRef.current = null;
    nearestNpcDistRef.current = Infinity;
    nearestHouseIdRef.current = null;
    nearestHouseDistRef.current = Infinity;
    nearestBuildingIdRef.current = null;
    nearestBuildingDistRef.current = Infinity;
    isNearChurchRef.current = false;
    nearestChurchDistRef.current = Infinity;
    setIsStoryCinematicActive(true);
    onStoryCinematicActiveChangeRef.current?.(true);
  };

  const clearStoryCinematic = () => {
    storyCinematicRef.current = null;
    storyCinematicActiveRef.current = false;
    setIsStoryCinematicActive(false);
    onStoryCinematicActiveChangeRef.current?.(false);
  };

  useEffect(() => {
    if (!isDialogueActive && storyCinematicRef.current?.openedDialogue) {
      clearStoryCinematic();
    }
  }, [isDialogueActive]);

  useEffect(() => {
    return () => {
      storyCinematicRef.current = null;
      storyCinematicActiveRef.current = false;
      onStoryCinematicActiveChangeRef.current?.(false);
    };
  }, []);

  const cityTheme = useMemo(() => {
    if (timeOfDay === 1) {
      return {
        cityName: 'Atardecer Dorado en la Ciudadela',
        skyColor: '#451a03',
        fogColor: '#78350f',
        hemiSky: '#fbbf24',
        hemiGround: '#451a03',
        dirColor: '#f97316',
        sunIntensity: 4.2,
        ambientIntensity: 1.5,
        roadColor: '#52433d',
        avenueColor: '#3b2f29',
        lanternGlow: '#fef08a',
        guardArmor: '#1c1917',
        guardCloth: '#9a3412',
        weatherType: 'GOLDEN_EMBERS' as const,
      };
    } else if (timeOfDay === 2) {
      return {
        cityName: 'Noche Astral bajo las Estrellas',
        skyColor: '#020617',
        fogColor: '#0b0f19',
        hemiSky: '#60a5fa',
        hemiGround: '#1e293b',
        dirColor: '#93c5fd',
        sunIntensity: 2.6,
        ambientIntensity: 1.5,
        roadColor: '#1e293b',
        avenueColor: '#0f172a',
        lanternGlow: '#fef08a',
        guardArmor: '#020617',
        guardCloth: '#1e293b',
        weatherType: 'ASTRAL_DUST' as const,
      };
    }

    switch (activeCampaignIndex) {
      case 1:
        return {
          cityName: 'Bastión Abisal de Kar-Draz',
          skyColor: '#09050d',
          fogColor: '#12071f',
          hemiSky: '#a855f7',
          hemiGround: '#1f132b',
          dirColor: '#c084fc',
          sunIntensity: 3.5,
          ambientIntensity: 1.3,
          roadColor: '#3b2d4a',
          avenueColor: '#261b33',
          lanternGlow: '#c084fc',
          guardArmor: '#2e1065',
          guardCloth: '#581c87',
          weatherType: 'RAIN' as const,
        };
      case 2:
        return {
          cityName: 'Ciudadela Imperial de Valdor',
          skyColor: '#0f172a',
          fogColor: '#1e293b',
          hemiSky: '#38bdf8',
          hemiGround: '#475569',
          dirColor: '#fef08a',
          sunIntensity: 3.8,
          ambientIntensity: 1.4,
          roadColor: '#475569',
          avenueColor: '#334155',
          lanternGlow: '#fef08a',
          guardArmor: '#0f172a',
          guardCloth: '#b45309',
          weatherType: 'ASTRAL_DUST' as const,
        };
      case 3:
        return {
          cityName: 'Necrópolis Astral de Nocturnia',
          skyColor: '#020617',
          fogColor: '#090d16',
          hemiSky: '#38bdf8',
          hemiGround: '#0f172a',
          dirColor: '#22d3ee',
          sunIntensity: 3.2,
          ambientIntensity: 1.1,
          roadColor: '#1e293b',
          avenueColor: '#0f172a',
          lanternGlow: '#38bdf8',
          guardArmor: '#020617',
          guardCloth: '#164e63',
          weatherType: 'RAIN' as const,
        };
      case 0:
      default:
        return {
          cityName: 'Ciudadela Medieval de la Hora Dorada',
          skyColor: '#451a03',
          fogColor: '#78350f',
          hemiSky: '#fbbf24',
          hemiGround: '#451a03',
          dirColor: '#f97316',
          sunIntensity: 4.4,
          ambientIntensity: 1.6,
          roadColor: '#5c4a3e',
          avenueColor: '#45352c',
          lanternGlow: '#fef08a',
          guardArmor: '#1c1917',
          guardCloth: '#991b1b',
          weatherType: 'GOLDEN_EMBERS' as const,
        };
    }
  }, [activeCampaignIndex, timeOfDay]);

  const wallTemplate = useMemo(() => {
    const group = new THREE.Group();
    const geo = new THREE.BoxGeometry(140, 9, 3.2);
    const mat = new THREE.MeshStandardMaterial({ map: cityWallTex, roughness: 0.9 });
    group.add(new THREE.Mesh(geo, mat));
    return markAsSharedAsset(group);
  }, [cityWallTex]);

  const towerTemplate = useMemo(() => {
    const group = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ map: cityWallTex, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({ map: roofBrownTex, roughness: 0.6 });
    const towerCyl = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 14, 16), wallMat);
    const towerCone = new THREE.Mesh(new THREE.ConeGeometry(5.8, 5.4, 16), roofMat);
    towerCone.position.set(0, 8.8, 0);
    group.add(towerCyl, towerCone);
    return markAsSharedAsset(group);
  }, [cityWallTex, roofBrownTex]);

  useEffect(() => {
    return () => {
      wallTemplate.traverse((obj: THREE.Object3D) => {
        if (!isMeshObject(obj)) return;
        if (obj.geometry) try { obj.geometry.dispose(); } catch (_) {}
        getMeshMaterials(obj.material).forEach((m) => {
          try { m.dispose(); } catch (_) {}
        });
      });
    };
  }, [wallTemplate]);

  useEffect(() => {
    return () => {
      towerTemplate.traverse((obj: THREE.Object3D) => {
        if (!isMeshObject(obj)) return;
        if (obj.geometry) try { obj.geometry.dispose(); } catch (_) {}
        getMeshMaterials(obj.material).forEach((m) => {
          try { m.dispose(); } catch (_) {}
        });
      });
    };
  }, [towerTemplate]);

  const triggerDialogue = (d: CityDialogueData | null) => {
    targetClickPos.current = null;
    clearAutoWalkPath();
    keysDown.current = {};
    if (d === null) {
      dialogueClosedUntilRef.current = Date.now() + 450;
    }
    if (setActiveDialogue) {
      setActiveDialogue(d);
    }
  };

  useEffect(() => {
    const clearHeldMovement = () => {
      keysDown.current = {};
      isPlayerWalkingRef.current = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isModalActive || isDialogueActive || storyCinematicRef.current?.active) {
        keysDown.current = {};
        return;
      }
      keysDown.current[e.key.toLowerCase()] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.current[e.key.toLowerCase()] = false;
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        clearHeldMovement();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeldMovement);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeldMovement);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isModalActive, isDialogueActive]);

  const buildings: CityBuilding[] = useMemo(
    () =>
      resolvedLayout.buildings.map((b) => {
        const isWorkshopBuilding = b.type === 'FORGE' && !isForgeUnlocked;
        return {
          id: b.id,
          name: isWorkshopBuilding ? 'Taller de Dados' : b.name,
          type: b.type,
          position: b.position,
          rotationY: b.rotationY,
          size: b.size,
          color: b.color,
          doorPos: b.doorPos,
          safeExitPos: b.safeExitPos,
          label: isWorkshopBuilding ? '🛠️ TALLER DE DADOS' : b.label,
          icon: b.icon,
        };
      }),
    [resolvedLayout.buildings, isForgeUnlocked]
  );

  const houses: ResidentialHouseData[] = resolvedLayout.houses;

  const stallColliders = useMemo(
    () =>
      resolvedLayout.stalls.map((s) => ({
        x: s.position[0],
        z: s.position[2],
        rot: s.rotationY,
      })),
    [resolvedLayout.stalls]
  );

  const lanternColliders = useMemo<[number, number][]>(
    () => resolvedLayout.lanterns.map((l) => [l.position[0], l.position[2]]),
    [resolvedLayout.lanterns]
  );

  const npcs = useMemo(() => {
    const sPos = resolvedLayout.staticNpcPositions;
    const activeStoryDef =
      isStoryMode && storyModeData ? STORY_MODE_BY_ID[storyModeData.storyId] : null;

    const baseList: CityNPC[] = [
      {
        id: 'guide_arena',
        editorKey: 'guide_arena',
        name: 'Heraldo Valerius',
        role: 'CITIZEN',
        title:
          isStoryMode && activeStoryDef
            ? `Cronista y Guía • ${activeStoryDef.linkedCampaignTitle}`
            : isChampionOfCampaign
            ? 'Heraldo del Campeón Supremo'
            : 'Heraldo de la Arena',
        position: isStoryMode
          ? STORY_GUIDE_NPC_POSITION
          : sPos.guide_arena || [4.2, 0, -36.5],
        color: isStoryMode && activeStoryDef ? activeStoryDef.accentColor : '#ef4444',
        icon: isStoryMode ? '📖' : '⚔️',
        isStoryGuideNpc: isStoryMode,
        storyStatus: isStoryMode ? 'UNLOCKED' : undefined,
        dialogue: isChampionOfCampaign
          ? `¡Abran paso al Campeón Supremo del Legado, ${playerName}! Los 12 rivales de la callejuela han vuelto a ocupar sus puestos y desean batallar de nuevo contigo.`
          : campaignPhase === 'TOURNAMENT'
          ? '¡Extraordinario! Has vencido a los 12 rivales de la callejuela. La Gran Arena está abierta: entra para inscribirte al Gran Torneo.'
          : `¡Alto ahí! La inscripción a la Gran Arena está bloqueada. Debes derrotar primero a los 12 duelistas del bulevar lineal (${defeatedAlleyOpponents.length}/12).`,
      },
      {
        id: 'guide_shop',
        editorKey: 'guide_shop',
        name: 'Custodio Eldrin',
        role: 'MERCHANT',
        title: isChampionOfCampaign ? 'Tesorero del Campeón' : 'Guía del Bazar Astral',
        position: sPos.guide_shop || [-21.5, 0, 14.5],
        color: '#a855f7',
        icon: '🛒',
        dialogue: '¡Bienvenido! Entra a la Tienda de Solomon para adquirir nuevos dados raros y orbes elementales.',
      },
      {
        id: 'guide_forge',
        editorKey: 'guide_forge',
        name: 'Aprendiz Borin',
        role: 'BLACKSMITH',
        title: isChampionOfCampaign
          ? 'Discípulo del Campeón'
          : isForgeUnlocked
          ? 'Asistente de la Forja'
          : 'Asistente del Taller',
        position: sPos.guide_forge || [21.5, 0, -14.5],
        color: '#0284c7',
        icon: '🛠️',
        dialogue: isForgeUnlocked
          ? 'En la Forja del este puedes engarzar orbes a tus dados épicos y legendarios para potenciar a tus criaturas.'
          : 'En el Taller del este puedes organizar tu mazo, fusionar dados duplicados y engarzar orbes en tus dados raros, épicos y legendarios.',
      },
      {
        id: 'guide_tavern',
        editorKey: 'guide_tavern',
        name: 'Tabernero Brom',
        role: 'TAVERN_KEEPER',
        title: isChampionOfCampaign ? 'Anfitrión del Campeón' : 'Guía de la Taberna',
        position: sPos.guide_tavern || [21.5, 0, 14.5],
        color: '#d97706',
        icon: '🍺',
        dialogue: 'En la Taberna puedes descansar, revisar el tablón de contratos de cazador y consultar tu Grimorio.',
      },
    ];

    if (timeOfDay === 0 || timeOfDay === 1 || isEditorMode) {
      baseList.push({
        id: 'cit_blacksmith',
        editorKey: 'cit_blacksmith',
        name: 'Herrero Darren',
        role: 'BLACKSMITH',
        title: timeOfDay === 1 ? 'Fundidor de Dados (Turno Vespertino)' : 'Fundidor de Dados',
        position: sPos.cit_blacksmith || [4.5, 0, 12],
        color: '#f97316',
        icon: '🔨',
        dialogue:
          timeOfDay === 1
            ? isForgeUnlocked
              ? 'El fuego de la forja brilla más con el atardecer. Recuerda que un orbe de fuego en un dado épico incrementa el calor bélico.'
              : 'El taller brilla más con el atardecer. Recuerda que un orbe de fuego en un dado épico incrementa el calor bélico.'
            : 'El secreto de un buen dado reside en el temple del núcleo. Si engarzas un Orbe de Magma en una ranura épica, el calor fundirá las defensas.',
      });
    }

    if (timeOfDay === 0 || timeOfDay === 2 || isEditorMode) {
      baseList.push({
        id: 'cit_scholar',
        editorKey: 'cit_scholar',
        name: 'Erudita Selene',
        role: 'CITIZEN',
        title: timeOfDay === 2 ? 'Astrónoma Nocturna' : 'Investigadora de Runas',
        position: sPos.cit_scholar || [4.5, 0, -11],
        color: '#38bdf8',
        icon: '📜',
        dialogue: timeOfDay === 2
          ? 'Bajo el manto de la noche, las constelaciones revelan los patrones rúnicos del tablero de combate.'
          : 'Dicen los pergaminos que las celdas hexagonales del tablero canalizan la energía geométrica del cosmos.',
      });
    }

    if (timeOfDay === 1 || timeOfDay === 2 || isEditorMode) {
      baseList.push({
        id: 'cit_bard',
        editorKey: 'cit_bard',
        name: 'Bardo Alistair',
        role: 'CITIZEN',
        title: timeOfDay === 2 ? 'Trovador Noctámbulo' : isChampionOfCampaign ? 'Cronista del Campeón' : 'Poeta del Bulevar',
        position: sPos.cit_bard || [4.5, 0, -1],
        color: '#f59e0b',
        icon: '🪕',
        dialogue: timeOfDay === 2
          ? '«Cantan las estrellas sobre el coliseo silente, duermen los guerreros y vela el combatiente...» ¡La noche inspira las mejores baladas!'
          : '«Ruedan los dados de hueso y bronce, despiertan titanes cuando el cielo se rompe...» ¡Saludos, comandante!',
      });
    }

    if (timeOfDay === 2 || isEditorMode) {
      baseList.push({
        id: 'cit_night_guard',
        editorKey: 'cit_night_guard',
        name: 'Centinela Vaelor',
        role: 'CITIZEN',
        title: 'Vigilante de la Noche',
        position: sPos.cit_night_guard || [-4.5, 0, -13],
        color: '#60a5fa',
        icon: '🌙',
        dialogue: 'Velo por la seguridad de la gran avenida mientras la ciudad duerme. Cuidado con las criaturas oscuras que merodean.',
      });
    }

    baseList.push(
      {
        id: 'cit_guard_north_w',
        editorKey: 'cit_guard_north_w',
        name: 'Centinela Aldric',
        role: 'CITIZEN',
        title: 'Guardia de la Puerta Norte',
        position: sPos.cit_guard_north_w || [-3.5, 0, -25],
        color: cityTheme.guardCloth,
        icon: '🛡️',
        dialogue: 'Vigilo el acceso norte hacia la Gran Arena. Mantén tu mazo de 24 dados preparado para cualquier desafío.',
      },
      {
        id: 'cit_guard_north_e',
        editorKey: 'cit_guard_north_e',
        name: 'Centinela Garran',
        role: 'CITIZEN',
        title: 'Guardia de la Puerta Norte',
        position: sPos.cit_guard_north_e || [3.5, 0, -25],
        color: cityTheme.guardCloth,
        icon: '🛡️',
        dialogue: 'Solo los invocadores con temple superan a los doce duelistas de la callejuela para entrar al Gran Torneo.',
      },
      {
        id: 'cit_guard_south_w',
        editorKey: 'cit_guard_south_w',
        name: 'Centinela Marcus',
        role: 'CITIZEN',
        title: 'Guardia del Bulevar Sur',
        position: sPos.cit_guard_south_w || [-3.5, 0, 29],
        color: cityTheme.guardCloth,
        icon: '🛡️',
        dialogue: isForgeUnlocked
          ? 'Bienvenido al bulevar principal de la Ciudadela. Explora el bazar, la forja y las casas de los instructores.'
          : 'Bienvenido al bulevar principal de la Ciudadela. Explora el bazar, el taller y las casas de los instructores.',
      },
      {
        id: 'cit_guard_south_e',
        editorKey: 'cit_guard_south_e',
        name: 'Centinela Corvin',
        role: 'CITIZEN',
        title: 'Guardia del Bulevar Sur',
        position: sPos.cit_guard_south_e || [3.5, 0, 29],
        color: cityTheme.guardCloth,
        icon: '🛡️',
        dialogue: 'Si necesitas hechizos o contratos diarios, visita la Taberna del Dragón Astral al este de la plaza.',
      }
    );
    const campaignRoster = activeCampaignIndex === 1
      ? DUNGEON_LORDS_QUALIFIERS_ROSTER
      : activeCampaignIndex === 2
      ? RECRUIT_PRACTICE_ROSTER
      : activeCampaignIndex === 3
      ? SHADOW_THRONE_PURGE_ROSTER
      : ALLEY_OPPONENTS_ROSTER;

    const currentRivalRoster = campaignRoster.map((r) => ({
      id: r.id,
      name: r.name,
      title: r.title,
      color: r.avatarColor || '#f43f5e',
      text: r.description || '¡Acepta el duelo!',
    }));

    const storyEncounters = activeStoryDef
      ? getStoryEncountersForStory(activeStoryDef.id)
      : [];

    if (isStoryMode && storyModeData && activeStoryDef) {
      const storyEvalInput = {
        storyId: storyModeData.storyId,
        storyProgress: storyModeData.storyProgress,
        playerDeck: storyModeData.playerDeck,
        orbBank: storyModeData.orbBank,
        masterCustomization: storyModeData.masterCustomization,
        playerGold: storyModeData.playerGold,
        playerLevel: storyModeData.playerLevel,
        maxSpellSlots: storyModeData.maxSpellSlots,
        statsWon: storyModeData.statsWon,
      };

      const bossCoords: Record<string, [number, number, number]> = {
        tourney_qf_1: [-6.8, 0, -33],
        tourney_sf_1: [6.8, 0, -33],
        tourney_fn_1: [0, 0, -37.5],
      };

      storyEncounters.forEach((enc, encIdx) => {
        const prevEnc = encIdx > 0 ? storyEncounters[encIdx - 1] : null;
        const evalRes = evaluateDynamicSequentialTrigger(enc, prevEnc, storyEvalInput);
        const storyStatus: CityNPC['storyStatus'] = evalRes.isCompleted
          ? 'COMPLETED'
          : evalRes.isUnlocked
          ? 'UNLOCKED'
          : 'LOCKED';

        if (enc.phaseType === 'TOURNAMENT') {
          baseList.push({
            id: enc.linkedOpponentId,
            editorKey: `story_${enc.id}`,
            name: enc.name,
            role: 'CHALLENGER' as const,
            title: `${enc.stageLabel} • ${enc.roleTitle}`,
            position: bossCoords[enc.linkedOpponentId] || [0, 0, -35],
            color: enc.accentColor,
            icon: '👑',
            dialogue: enc.dialogueSequence[0]?.text || '',
            storyEncounter: enc,
            storyEval: evalRes,
            storyStatus,
          });
        } else {
          const rivalIdx = currentRivalRoster.findIndex((r) => r.id === enc.linkedOpponentId);
          baseList.push({
            id: enc.linkedOpponentId,
            editorKey: getAlleyRivalEditorKey(rivalIdx >= 0 ? rivalIdx : encIdx),
            name: enc.name,
            role: 'CHALLENGER' as const,
            title: `${enc.stageLabel} • ${enc.roleTitle}`,
            position:
              (rivalIdx >= 0 ? resolvedLayout.alleyRivalCoords[rivalIdx] : undefined) || [
                0, 0, 0,
              ],
            color: enc.accentColor,
            icon: '⚔️',
            dialogue: enc.dialogueSequence[0]?.text || '',
            storyEncounter: enc,
            storyEval: evalRes,
            storyStatus,
          });
        }
      });
    } else {
      currentRivalRoster.forEach((r, idx) => {
        const isDefeated = defeatedAlleyOpponents.includes(r.id);
        const shouldShowRival =
          isEditorMode || isChampionOfCampaign || (campaignPhase === 'ALLEY' && !isDefeated);

        if (shouldShowRival) {
          const dialogueText = isChampionOfCampaign
            ? `¡Saludos, Gran Campeón ${playerName}! Un honor batallar contra ti. ¿Aceptas un duelo amistoso? (Recompensa: +100 Oro, +80 EXP y Dado u Orbe temático).`
            : r.text;

          baseList.push({
            id: r.id,
            editorKey: getAlleyRivalEditorKey(idx),
            name: r.name,
            role: 'CHALLENGER' as const,
            title: isChampionOfCampaign ? `Retador de Exhibición (${r.title})` : r.title,
            position: resolvedLayout.alleyRivalCoords[idx] || [0, 0, 0],
            color: r.color,
            icon: '⚔️',
            dialogue: dialogueText,
          });
        }
      });
    }

    return baseList;
  }, [
    resolvedLayout.staticNpcPositions,
    resolvedLayout.alleyRivalCoords,
    isChampionOfCampaign,
    campaignPhase,
    defeatedAlleyOpponents,
    playerName,
    timeOfDay,
    activeCampaignIndex,
    cityTheme.guardCloth,
    isEditorMode,
    isStoryMode,
    storyModeData,
    isForgeUnlocked,
  ]);

  useEffect(() => {
    if (!isStoryMode) {
      setLiveCityObjectiveTarget(null);
      return;
    }
    const target = npcs.find((npc) => npc.storyEncounter && npc.storyStatus === 'UNLOCKED');
    if (target) {
      setLiveCityObjectiveTarget({
        x: target.position[0],
        z: target.position[2],
        label: target.name,
      });
    } else {
      setLiveCityObjectiveTarget(null);
    }
  }, [npcs, isStoryMode]);

  const isUnifiedCityView = !isEditorMode || editorShowAllSections;

  const sectionBuildings = useMemo(
    () =>
      isUnifiedCityView
        ? buildings
        : buildings.filter((b) => isPointInSection(b.position[0], b.position[2], activeSectionId)),
    [buildings, activeSectionId, isUnifiedCityView]
  );

  const sectionHouses = useMemo(
    () =>
      isUnifiedCityView
        ? houses
        : houses.filter((h) => isPointInSection(h.pos[0], h.pos[2], activeSectionId)),
    [houses, activeSectionId, isUnifiedCityView]
  );

  const sectionNpcs = useMemo(
    () =>
      isUnifiedCityView
        ? npcs
        : npcs.filter((n) => isPointInSection(n.position[0], n.position[2], activeSectionId)),
    [npcs, activeSectionId, isUnifiedCityView]
  );

  // Solo los ciudadanos ambientales se pueden omitir: guias, comerciantes y
  // rivales son interacciones de juego y deben seguir visibles.
  const renderedNpcs = useMemo(() => {
    if (performanceProfile.npcDensity >= 1) return sectionNpcs;
    return sectionNpcs.filter((npc) => {
      if (npc.isStoryGuideNpc || npc.role !== 'CITIZEN') return true;
      if (npc.id.startsWith('guide_')) return true;
      return hashNpcRenderRank(npc.id) < performanceProfile.npcDensity;
    });
  }, [sectionNpcs, performanceProfile.npcDensity]);

  const sectionStalls = useMemo(
    () =>
      isUnifiedCityView
        ? resolvedLayout.stalls
        : resolvedLayout.stalls.filter((s) =>
            isPointInSection(s.position[0], s.position[2], activeSectionId)
          ),
    [resolvedLayout.stalls, activeSectionId, isUnifiedCityView]
  );

  const sectionStallInstances = useMemo(
    () =>
      sectionStalls.map((s) => ({
        position: s.position,
        rotation: [0, s.rotationY, 0] as [number, number, number],
      })),
    [sectionStalls]
  );

  const sectionLanternItems = useMemo(
    () =>
      isUnifiedCityView
        ? resolvedLayout.lanterns
        : resolvedLayout.lanterns.filter((l) =>
            isPointInSection(l.position[0], l.position[2], activeSectionId)
          ),
    [resolvedLayout.lanterns, activeSectionId, isUnifiedCityView]
  );

  const sectionLanterns = useMemo(
    () => sectionLanternItems.map((l) => l.position),
    [sectionLanternItems]
  );

  const sectionOakTrees = useMemo(() => {
    const filtered = isUnifiedCityView
      ? resolvedLayout.trees
      : resolvedLayout.trees.filter((item) =>
          isPointInSection(item.position[0], item.position[2], activeSectionId)
        );
    return filtered;
  }, [resolvedLayout.trees, activeSectionId, isUnifiedCityView]);

  const sectionOakTreeInstances = useMemo<InstancedTransformItem[]>(
    () =>
      sectionOakTrees.map((t) => ({
        position: t.position,
        scale: t.scale,
        tintColors: { canopy: t.canopyColor },
      })),
    [sectionOakTrees]
  );

  const sectionPlanters = useMemo(
    () =>
      isUnifiedCityView
        ? resolvedLayout.planters
        : resolvedLayout.planters.filter((item) =>
            isPointInSection(item.position[0], item.position[2], activeSectionId)
          ),
    [resolvedLayout.planters, activeSectionId, isUnifiedCityView]
  );

  const sectionPlanterInstances = useMemo<InstancedTransformItem[]>(
    () =>
      sectionPlanters.map((p) => ({
        position: p.position,
        scale: p.scale,
        tintColors: { flower: p.flowerColor },
      })),
    [sectionPlanters]
  );

  const sectionBarrels = useMemo(
    () =>
      isUnifiedCityView
        ? CITY_PROVISIONS_INSTANCES.barrels
        : CITY_PROVISIONS_INSTANCES.barrels.filter((item) =>
            isPointInSection(item.position[0], item.position[2], activeSectionId)
          ),
    [activeSectionId, isUnifiedCityView]
  );

  const sectionCrates = useMemo(
    () =>
      isUnifiedCityView
        ? CITY_PROVISIONS_INSTANCES.crates
        : CITY_PROVISIONS_INSTANCES.crates.filter((item) =>
            isPointInSection(item.position[0], item.position[2], activeSectionId)
          ),
    [activeSectionId, isUnifiedCityView]
  );

  const sectionSacks = useMemo(
    () =>
      isUnifiedCityView
        ? CITY_PROVISIONS_INSTANCES.sacks
        : CITY_PROVISIONS_INSTANCES.sacks.filter((item) =>
            isPointInSection(item.position[0], item.position[2], activeSectionId)
          ),
    [activeSectionId, isUnifiedCityView]
  );

  const sectionTransitions = useMemo(
    () =>
      isUnifiedCityView
        ? []
        : getCitySectionTransitions(activeSectionId, resolvedLayout.transitionPoints),
    [isUnifiedCityView, activeSectionId, resolvedLayout.transitionPoints]
  );

  const visibleEditorTransitions = useMemo(
    () =>
      isUnifiedCityView
        ? resolvedLayout.transitions
        : resolvedLayout.transitions.filter(
            (tr) => tr.sectionA === activeSectionId || tr.sectionB === activeSectionId
          ),
    [isUnifiedCityView, resolvedLayout.transitions, activeSectionId]
  );

  const showCenterPlazaProps =
    isUnifiedCityView ||
    activeSectionId === 'CENTER' ||
    isPointInSection(
      resolvedLayout.fountain.position[0],
      resolvedLayout.fountain.position[2],
      activeSectionId
    );
  const showSouthChurch =
    isUnifiedCityView ||
    isPointInSection(
      resolvedLayout.church.position[0],
      resolvedLayout.church.position[2],
      activeSectionId
    );
  const churchDoorPos = useMemo<[number, number, number]>(() => {
    const [cx, , cz] = resolvedLayout.church.position;
    const rot = resolvedLayout.church.rotationY;
    return [cx - Math.sin(rot) * 10.5, 0, cz - Math.cos(rot) * 10.5];
  }, [resolvedLayout.church.position, resolvedLayout.church.rotationY]);
  const showNorthBackdrop = isUnifiedCityView || activeSectionId === 'NORTH';

  const pathObstacles = useMemo<CityPathRect[]>(() => {
    const rects: CityPathRect[] = [];
    const inflate = 0.9;

    for (const b of sectionBuildings) {
      const isRotated = Math.abs(Math.sin(b.rotationY)) > 0.5;
      const actualW = isRotated ? b.size[2] : b.size[0];
      const actualD = isRotated ? b.size[0] : b.size[2];
      const halfW = actualW / 2 + inflate;
      const halfD = actualD / 2 + inflate;
      rects.push({
        minX: b.position[0] - halfW,
        maxX: b.position[0] + halfW,
        minZ: b.position[2] - halfD,
        maxZ: b.position[2] + halfD,
      });
    }

    for (const h of sectionHouses) {
      const isRotated = Math.abs(Math.sin(h.rot)) > 0.5;
      const actualW = isRotated ? h.d : h.w;
      const actualD = isRotated ? h.w : h.d;
      const halfW = actualW / 2 + inflate;
      const halfD = actualD / 2 + inflate;
      rects.push({
        minX: h.pos[0] - halfW,
        maxX: h.pos[0] + halfW,
        minZ: h.pos[2] - halfD,
        maxZ: h.pos[2] + halfD,
      });
    }

    if (showCenterPlazaProps) {
      const fountainPos = resolvedLayout.fountain.position;
      const fountainRadius = 3.6 * ((resolvedLayout.fountain.scale ?? 0.85) / 0.85) + 0.15;
      rects.push({
        minX: fountainPos[0] - fountainRadius,
        maxX: fountainPos[0] + fountainRadius,
        minZ: fountainPos[2] - fountainRadius,
        maxZ: fountainPos[2] + fountainRadius,
      });
    }

    if (showSouthChurch) {
      const churchX = resolvedLayout.church.position[0];
      const churchZ = resolvedLayout.church.position[2];
      const churchRot90 = Math.abs(Math.sin(resolvedLayout.church.rotationY)) > 0.5;
      const halfNaveX = (churchRot90 ? 9.2 : 5.4) + inflate;
      const halfNaveZ = (churchRot90 ? 5.4 : 9.2) + inflate;
      rects.push({
        minX: churchX - halfNaveX,
        maxX: churchX + halfNaveX,
        minZ: churchZ - halfNaveZ,
        maxZ: churchZ + halfNaveZ,
      });

      const halfTranseptX = (churchRot90 ? 4.5 : 11.0) + inflate;
      const halfTranseptZ = (churchRot90 ? 11.0 : 4.5) + inflate;
      rects.push({
        minX: churchX - halfTranseptX,
        maxX: churchX + halfTranseptX,
        minZ: churchZ - halfTranseptZ,
        maxZ: churchZ + halfTranseptZ,
      });
    }

    for (const s of sectionStalls) {
      const isRotated90 = Math.abs(Math.sin(s.rotationY)) > 0.5;
      const halfX = (isRotated90 ? 1.0 : 1.5) + inflate;
      const halfZ = (isRotated90 ? 1.5 : 1.0) + inflate;
      rects.push({
        minX: s.position[0] - halfX,
        maxX: s.position[0] + halfX,
        minZ: s.position[2] - halfZ,
        maxZ: s.position[2] + halfZ,
      });
    }

    for (const [lx, , lz] of sectionLanterns) {
      const halfL = 1.1;
      rects.push({
        minX: lx - halfL,
        maxX: lx + halfL,
        minZ: lz - halfL,
        maxZ: lz + halfL,
      });
    }

    return rects;
  }, [
    sectionBuildings,
    sectionHouses,
    showCenterPlazaProps,
    resolvedLayout.fountain,
    showSouthChurch,
    resolvedLayout.church,
    sectionStalls,
    sectionLanterns,
  ]);

  pathObstaclesRef.current = pathObstacles;
  isUnifiedCityViewRef.current = isUnifiedCityView;

  // Precomputa todos los AABBs sólidos del jugador una sola vez por layout/sección
  // en lugar de recalcular trigonometría y límites en cada fotograma dentro de useFrame.
  const playerSolidAabbs = useMemo<CityPathRect[]>(() => {
    const rects: CityPathRect[] = [];
    const playerRadius = 0.75;

    for (const b of sectionBuildings) {
      const isBuildingRotated = Math.abs(Math.sin(b.rotationY)) > 0.5;
      const actualW = isBuildingRotated ? b.size[2] : b.size[0];
      const actualD = isBuildingRotated ? b.size[0] : b.size[2];
      const halfW = actualW / 2 + playerRadius;
      const halfD = actualD / 2 + playerRadius;
      rects.push({
        minX: b.position[0] - halfW,
        maxX: b.position[0] + halfW,
        minZ: b.position[2] - halfD,
        maxZ: b.position[2] + halfD,
      });
    }

    for (const h of sectionHouses) {
      const isRotated = Math.abs(Math.sin(h.rot)) > 0.5;
      const actualWidth = isRotated ? h.d : h.w;
      const actualDepth = isRotated ? h.w : h.d;
      const halfHW = actualWidth / 2 + playerRadius;
      const halfHD = actualDepth / 2 + playerRadius;
      rects.push({
        minX: h.pos[0] - halfHW,
        maxX: h.pos[0] + halfHW,
        minZ: h.pos[2] - halfHD,
        maxZ: h.pos[2] + halfHD,
      });
    }

    if (showSouthChurch) {
      const churchX = resolvedLayout.church.position[0];
      const churchZ = resolvedLayout.church.position[2];
      const churchRot90 = Math.abs(Math.sin(resolvedLayout.church.rotationY)) > 0.5;
      const halfNaveX = (churchRot90 ? 9.2 : 5.4) + playerRadius;
      const halfNaveZ = (churchRot90 ? 5.4 : 9.2) + playerRadius;
      rects.push({
        minX: churchX - halfNaveX,
        maxX: churchX + halfNaveX,
        minZ: churchZ - halfNaveZ,
        maxZ: churchZ + halfNaveZ,
      });

      const halfTranseptX = (churchRot90 ? 4.5 : 11.0) + playerRadius;
      const halfTranseptZ = (churchRot90 ? 11.0 : 4.5) + playerRadius;
      rects.push({
        minX: churchX - halfTranseptX,
        maxX: churchX + halfTranseptX,
        minZ: churchZ - halfTranseptZ,
        maxZ: churchZ + halfTranseptZ,
      });
    }

    for (const s of sectionStalls) {
      const isRotated90 = Math.abs(Math.sin(s.rotationY)) > 0.5;
      const halfX = (isRotated90 ? 1.0 : 1.5) + playerRadius;
      const halfZ = (isRotated90 ? 1.5 : 1.0) + playerRadius;
      rects.push({
        minX: s.position[0] - halfX,
        maxX: s.position[0] + halfX,
        minZ: s.position[2] - halfZ,
        maxZ: s.position[2] + halfZ,
      });
    }

    return rects;
  }, [sectionBuildings, sectionHouses, showSouthChurch, resolvedLayout.church, sectionStalls]);

  // Snapshot memoizado de objetivos del Modo Historia (evita recalcular en cada frame dentro de useFrame)
  const storyObjectiveSnapshot = useMemo(() => {
    if (!isStoryMode || !storyModeData) return null;
    return computeStoryObjectiveSnapshot({
      storyId: storyModeData.storyId,
      storyProgress: storyModeData.storyProgress,
      playerDeck: storyModeData.playerDeck,
      orbBank: storyModeData.orbBank,
      masterCustomization: storyModeData.masterCustomization,
      playerGold: storyModeData.playerGold,
      playerLevel: storyModeData.playerLevel,
      maxSpellSlots: storyModeData.maxSpellSlots,
      statsWon: storyModeData.statsWon,
    });
  }, [isStoryMode, storyModeData]);
  const storyObjectiveSnapshotRef = useRef(storyObjectiveSnapshot);
  storyObjectiveSnapshotRef.current = storyObjectiveSnapshot;

  const sectionGuideNpc = useMemo(
    () => (isStoryMode ? sectionNpcs.find((n) => n.isStoryGuideNpc) ?? null : null),
    [isStoryMode, sectionNpcs]
  );

  const lastFootstepTimeRef = useRef(0);

  useFrame((state, delta) => {
    if (!hasReportedSceneReadyRef.current) {
      if (isCityEnvironmentLoadSettled()) {
        if (settledTimestampRef.current === null) {
          settledTimestampRef.current = performance.now();
          framesSinceSettledRef.current = 0;
        } else {
          framesSinceSettledRef.current += 1;
          if (
            framesSinceSettledRef.current >= 4 &&
            performance.now() - settledTimestampRef.current >= 120
          ) {
            hasReportedSceneReadyRef.current = true;
            if (onSceneReadyRef.current) {
              onSceneReadyRef.current();
            }
          }
        }
      }
    }

    if (!playerRef.current) return;

    const clampedDelta = Math.min(Math.max(0, delta || 0), 0.05);

    // Transición de iluminación ambiental temporal en escenas de Modo Historia
    const isStoryCinematicLive = Boolean(isStoryMode && storyCinematicRef.current?.active);
    const targetDim = isStoryCinematicLive ? 1 : 0;
    storyDimProgressRef.current = THREE.MathUtils.lerp(
      storyDimProgressRef.current,
      targetDim,
      1 - Math.exp(-7 * clampedDelta)
    );
    const dimFactor = 1 - storyDimProgressRef.current * 0.56;
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity =
        Math.max(0.65, cityTheme.ambientIntensity * 0.6) * dimFactor;
    }
    if (dirLightMainRef.current) {
      dirLightMainRef.current.intensity =
        Math.max(1.5, cityTheme.sunIntensity * 0.56) * dimFactor;
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity =
        Math.max(0.55, cityTheme.ambientIntensity * 0.45) * dimFactor;
    }

    // Cámara cinematográfica dedicada durante transición/diálogo de Modo Historia
    if (isStoryCinematicLive && storyCinematicRef.current) {
      const cine = storyCinematicRef.current;
      const liveNpcPos = liveNpcPositions.current[cine.npcId] || {
        x: cine.targetX,
        z: cine.targetZ,
      };
      const dramYaw = cine.targetYaw + 0.42;
      const cineCamX = liveNpcPos.x + Math.sin(dramYaw) * 5.2;
      const cineCamY = 2.75;
      const cineCamZ = liveNpcPos.z + Math.cos(dramYaw) * 5.2;
      const cineLerp = 1 - Math.exp(-6.5 * clampedDelta);
      state.camera.position.x = THREE.MathUtils.lerp(
        state.camera.position.x,
        cineCamX,
        cineLerp
      );
      state.camera.position.y = THREE.MathUtils.lerp(
        state.camera.position.y,
        cineCamY,
        cineLerp
      );
      state.camera.position.z = THREE.MathUtils.lerp(
        state.camera.position.z,
        cineCamZ,
        cineLerp
      );
      state.camera.lookAt(liveNpcPos.x, 1.55, liveNpcPos.z);

      targetClickPos.current = null;
      clearAutoWalkPath();
      isPlayerWalkingRef.current = false;

      if (!cine.openedDialogue && performance.now() - cine.startedAt >= 620) {
        cine.openedDialogue = true;
        cine.pendingOpenAction?.();
      }
      return;
    }

    if (isModalActive || isDialogueActive) {
      targetClickPos.current = null;
      clearAutoWalkPath();
      isPlayerWalkingRef.current = false;
      return;
    }

    let moveX = 0;
    let moveZ = 0;

    const keys = keysDown.current || {};
    const vInput = virtualInput.getState();
    const vUp = vInput.up;
    const vDown = vInput.down;
    const vLeft = vInput.left;
    const vRight = vInput.right;

    if (keys['w'] || keys['arrowup'] || vUp) moveZ -= 1;
    if (keys['s'] || keys['arrowdown'] || vDown) moveZ += 1;
    if (keys['a'] || keys['arrowleft'] || vLeft) moveX -= 1;
    if (keys['d'] || keys['arrowright'] || vRight) moveX += 1;

    if (moveX !== 0 || moveZ !== 0) {
      targetClickPos.current = null;
      clearAutoWalkPath();
      const controlYaw = pedestrianMode
        ? cameraYawOffset + pedestrianLookOffset.current
        : cameraYawOffset;
      if (controlYaw !== 0) {
        const cosYaw = Math.cos(controlYaw);
        const sinYaw = Math.sin(controlYaw);
        const rotatedX = moveX * cosYaw + moveZ * sinYaw;
        const rotatedZ = -moveX * sinYaw + moveZ * cosYaw;
        moveX = rotatedX;
        moveZ = rotatedZ;
      }
    } else if (targetClickPos.current) {
      const dx = targetClickPos.current.x - playerPos.current.x;
      const dz = targetClickPos.current.z - playerPos.current.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.5) {
        moveX = dx / dist;
        moveZ = dz / dist;
      } else {
        const currentPath = autoWalkPathRef.current;
        const nextIndex = autoWalkPathIndexRef.current + 1;
        if (currentPath && nextIndex < currentPath.length) {
          autoWalkPathIndexRef.current = nextIndex;
          const nextPt = currentPath[nextIndex];
          targetClickPos.current.set(nextPt.x, 0, nextPt.z);
        } else {
          targetClickPos.current = null;
          clearAutoWalkPath();
        }
      }
    }

    if (!targetClickPos.current && autoWalkPathRef.current) {
      clearAutoWalkPath();
    }

    const isMoving = Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05;

    isPlayerWalkingRef.current = isMoving;

    if (isMoving) {
      const len = Math.hypot(moveX, moveZ);
      const speed = 9.5;
      const safeLen = len > 0.0001 ? len : 1;
      const vx = (moveX / safeLen) * speed * clampedDelta;
      const vz = (moveZ / safeLen) * speed * clampedDelta;

      let nextX = THREE.MathUtils.clamp(playerPos.current.x + vx, -65.5, 65.5);
      let nextZ = THREE.MathUtils.clamp(playerPos.current.z + vz, -65.5, 65.5);

      const curZ = playerPos.current.z;
      const curX = playerPos.current.x;
      for (let i = 0; i < playerSolidAabbs.length; i++) {
        const box = playerSolidAabbs[i];
        if (nextX > box.minX && nextX < box.maxX && curZ > box.minZ && curZ < box.maxZ) {
          nextX = curX;
        }
        if (nextX > box.minX && nextX < box.maxX && nextZ > box.minZ && nextZ < box.maxZ) {
          nextZ = curZ;
        }
        if (nextX > box.minX && nextX < box.maxX && nextZ > box.minZ && nextZ < box.maxZ) {
          const dLeft = Math.abs(nextX - box.minX);
          const dRight = Math.abs(box.maxX - nextX);
          const dTop = Math.abs(nextZ - box.minZ);
          const dBottom = Math.abs(box.maxZ - nextZ);
          const minDistFace = Math.min(dLeft, dRight, dTop, dBottom);
          if (minDistFace === dLeft) nextX = box.minX - 0.05;
          else if (minDistFace === dRight) nextX = box.maxX + 0.05;
          else if (minDistFace === dTop) nextZ = box.minZ - 0.05;
          else nextZ = box.maxZ + 0.05;
        }
      }

      const fountainPos = resolvedLayout.fountain.position;
      if (showCenterPlazaProps) {
        const fountainRadius = 3.6 * ((resolvedLayout.fountain.scale ?? 0.85) / 0.85);
        const distToFountain = Math.hypot(nextX - fountainPos[0], nextZ - fountainPos[2]);
        if (distToFountain < fountainRadius) {
          const angle = Math.atan2(nextZ - fountainPos[2], nextX - fountainPos[0]);
          nextX = fountainPos[0] + Math.cos(angle) * fountainRadius;
          nextZ = fountainPos[2] + Math.sin(angle) * fountainRadius;
        }
      }

      for (const [lx, , lz] of sectionLanterns) {
        const dL = Math.hypot(nextX - lx, nextZ - lz);
        if (dL < 0.95) {
          const ang = Math.atan2(nextZ - lz, nextX - lx);
          nextX = lx + Math.cos(ang) * 0.95;
          nextZ = lz + Math.sin(ang) * 0.95;
        }
      }

      const sectionTransition =
        !isUnifiedCityView && Date.now() > portalCooldownUntilRef.current
          ? resolveCitySectionLimitTransition(
              activeSectionIdRef.current,
              nextX,
              nextZ,
              resolvedLayout.transitionPoints
            )
          : null;
      if (sectionTransition) {
        nextX = sectionTransition.entryX;
        nextZ = sectionTransition.entryZ;
        portalCooldownUntilRef.current = Date.now() + 450;
        targetClickPos.current = null;
        clearAutoWalkPath();
        activeSectionIdRef.current = sectionTransition.nextSection;
        setActiveSectionId(sectionTransition.nextSection);
        onSectionChangeRef.current?.(CITY_SECTIONS[sectionTransition.nextSection], true);
        gameAudio.playCrispClick();
        if (onSavePlayerPos) {
          onSavePlayerPos([nextX, 0, nextZ]);
        }
      } else if (isUnifiedCityView) {
        const nextSec = getCitySectionAtPosition(nextX, nextZ);
        if (nextSec.id !== activeSectionIdRef.current) {
          activeSectionIdRef.current = nextSec.id;
          setActiveSectionId(nextSec.id);
          onSectionChangeRef.current?.(nextSec, !isEditorMode);
        }
      } else {
        const clampedPos = clampPositionToCitySection(
          activeSectionIdRef.current,
          nextX,
          nextZ
        );
        nextX = clampedPos.x;
        nextZ = clampedPos.z;
      }

      const prevPlayerX = playerPos.current.x;
      const prevPlayerZ = playerPos.current.z;
      playerPos.current.x = nextX;
      playerPos.current.z = nextZ;

      const actualMovedDist = Math.hypot(nextX - prevPlayerX, nextZ - prevPlayerZ);
      if (actualMovedDist < 0.001) {
        if (targetClickPos.current) {
          targetClickPos.current = null;
          clearAutoWalkPath();
        }
        isPlayerWalkingRef.current = false;
      } else {
        const now = performance.now();
        if (now - lastFootstepTimeRef.current > 320) {
          lastFootstepTimeRef.current = now;
          gameAudio.playFootstepStone();
        }
      }

      const targetAngle = Math.atan2(moveX, moveZ);
      const angleDiff = targetAngle - playerYaw.current;
      const wrappedDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
      playerYaw.current += wrappedDiff * Math.min(1, 14 * clampedDelta);
    }

    setLiveCityPlayerPos(playerPos.current.x, 0, playerPos.current.z);
    playerRef.current.position.set(playerPos.current.x, 0, playerPos.current.z);
    playerRef.current.rotation.y = playerYaw.current;

    const zoomFactor = Math.max(0.5, cameraZoomLevel || 1.0);

    if (pedestrianMode) {
      // Vista peatonal: cámara a la altura de los ojos; el arrastre horizontal gira la mirada.
      const eyeY = 1.68;
      const lookYaw = cameraYawOffset + pedestrianLookOffset.current;
      state.camera.position.set(playerPos.current.x, eyeY, playerPos.current.z);
      state.camera.lookAt(
        playerPos.current.x - Math.sin(lookYaw) * 10,
        1.5,
        playerPos.current.z - Math.cos(lookYaw) * 10
      );
    } else {
      const camDistHoriz = 13.0 * zoomFactor;
      const camHeight = 12.2 * zoomFactor;

      const targetCamX = playerPos.current.x + Math.sin(cameraYawOffset) * camDistHoriz;
      const targetCamY = camHeight;
      const targetCamZ = playerPos.current.z + Math.cos(cameraYawOffset) * camDistHoriz;

      const lerpFactor = 1 - Math.exp(-9 * clampedDelta);
      if (!Number.isNaN(targetCamX) && !Number.isNaN(targetCamZ)) {
        if (!hasInitializedCameraRef.current) {
          hasInitializedCameraRef.current = true;
          state.camera.position.set(targetCamX, targetCamY, targetCamZ);
        } else {
          state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, targetCamX, lerpFactor);
          state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, targetCamY, lerpFactor);
          state.camera.position.z = THREE.MathUtils.lerp(state.camera.position.z, targetCamZ, lerpFactor);
        }

        state.camera.lookAt(playerPos.current.x, 1.2, playerPos.current.z);
      }
    }

    const canTriggerDoor = !isStoryMode && !isEditorMode && Date.now() > lastExitTimeRef.current;
    if (canTriggerDoor && !isDialogueActive && !isModalActive) {
      let anyDoorInRange = false;

      for (const b of sectionBuildings) {
        const distToDoor = Math.hypot(playerPos.current.x - b.doorPos[0], playerPos.current.z - b.doorPos[2]);
        const outX = b.doorPos[0] - b.position[0];
        const outZ = b.doorPos[2] - b.position[2];
        const facingBuildingFront = isPlayerFacingFacade(playerYaw.current, outX, outZ);
        if (distToDoor < 2.0) {
          anyDoorInRange = true;
          if (!hasTriggeredDoorRef.current && facingBuildingFront) {
            hasTriggeredDoorRef.current = true;
            handleBuildingEnterRef.current(b);
            return;
          }
        }
      }

      for (const h of sectionHouses) {
        const distToHouseDoor = Math.hypot(playerPos.current.x - h.doorWorldPos[0], playerPos.current.z - h.doorWorldPos[2]);
        const facingHouseFront = isPlayerFacingFacade(
          playerYaw.current,
          Math.sin(h.rot),
          Math.cos(h.rot)
        );
        if (distToHouseDoor < 2.0) {
          anyDoorInRange = true;
          if (!hasTriggeredDoorRef.current && facingHouseFront) {
            hasTriggeredDoorRef.current = true;
            handleHouseInteraction(h);
            return;
          }
        }
      }

      if (!anyDoorInRange) {
        hasTriggeredDoorRef.current = false;
      }
    }

    // Interacción con NPCs: estrictamente cerca y de frente
    let closestNpc: string | null = null;
    let minD = 3.2;

    for (const npc of sectionNpcs) {
      const livePos = liveNpcPositions.current[npc.id] || { x: npc.position[0], z: npc.position[2] };
      const dx = livePos.x - playerPos.current.x;
      const dz = livePos.z - playerPos.current.z;
      const dist = Math.hypot(dx, dz);

      if (
        dist < minD &&
        isPlayerFacingPoint(playerPos.current.x, playerPos.current.z, playerYaw.current, livePos.x, livePos.z)
      ) {
        minD = dist;
        closestNpc = npc.id;
      }
    }

    nearestNpcDistRef.current = closestNpc ? minD : Infinity;
    nearestNpcIdRef.current = closestNpc;

    // Interacción con casas: estrictamente frente a la puerta y mirando hacia ella
    let closestHouse: string | null = null;
    let minHouseD = 3.2;

    for (const h of sectionHouses) {
      const dxH = h.doorWorldPos[0] - playerPos.current.x;
      const dzH = h.doorWorldPos[2] - playerPos.current.z;
      const distH = Math.hypot(dxH, dzH);

      if (
        distH < minHouseD &&
        isPlayerFacingFacade(playerYaw.current, Math.sin(h.rot), Math.cos(h.rot))
      ) {
        minHouseD = distH;
        closestHouse = h.id;
      }
    }

    nearestHouseDistRef.current = closestHouse ? minHouseD : Infinity;
    nearestHouseIdRef.current = closestHouse;

    // Interacción con edificios principales: estrictamente frente a su puerta y mirando hacia la entrada
    let closestBuilding: string | null = null;
    let minBuildingD = 3.8;

    for (const b of sectionBuildings) {
      const distB = Math.hypot(
        b.doorPos[0] - playerPos.current.x,
        b.doorPos[2] - playerPos.current.z
      );
      const outX = b.doorPos[0] - b.position[0];
      const outZ = b.doorPos[2] - b.position[2];

      if (distB < minBuildingD && isPlayerFacingFacade(playerYaw.current, outX, outZ)) {
        minBuildingD = distB;
        closestBuilding = b.id;
      }
    }

    nearestBuildingDistRef.current = closestBuilding ? minBuildingD : Infinity;
    nearestBuildingIdRef.current = closestBuilding;

    // Interacción con la Capilla: estrictamente frente a la entrada frontal
    let nearChurchNow = false;
    let churchDist = Infinity;
    if (showSouthChurch) {
      const distC = Math.hypot(
        churchDoorPos[0] - playerPos.current.x,
        churchDoorPos[2] - playerPos.current.z
      );
      const churchRot = resolvedLayout.church.rotationY;
      if (
        distC < 3.8 &&
        isPlayerFacingFacade(playerYaw.current, -Math.sin(churchRot), -Math.cos(churchRot))
      ) {
        nearChurchNow = true;
        churchDist = distC;
      }
    }
    isNearChurchRef.current = nearChurchNow;
    nearestChurchDistRef.current = churchDist;

    // Disparador de proximidad automático exclusivo de Modo Historia
    if (
      isStoryMode &&
      storyModeData &&
      !isCityLoadingActive &&
      hasReportedSceneReadyRef.current &&
      !isEditorMode &&
      !isModalActive &&
      !isDialogueActive &&
      !storyCinematicRef.current &&
      Date.now() > dialogueClosedUntilRef.current
    ) {
      const guideNpc = sectionGuideNpc;
      const snapshot = storyObjectiveSnapshotRef.current;
      if (guideNpc && snapshot) {
        const introSeen = Boolean(
          storyModeData.storyProgress.introSeenByStory?.[storyModeData.storyId]
        );
        const lastMilestone =
          storyModeData.storyProgress.lastGuidedMilestoneByStory?.[storyModeData.storyId] || '';

        if (!introSeen) {
          const autoKey = `intro:${storyModeData.storyId}`;
          if (!autoTriggeredGuideKeysRef.current.has(autoKey)) {
            autoTriggeredGuideKeysRef.current.add(autoKey);
            openStoryGuideDialogueRef.current(guideNpc, 'INTRO', snapshot);
            return;
          }
        } else if (lastMilestone !== snapshot.milestoneKey) {
          const autoKey = `milestone:${snapshot.milestoneKey}`;
          if (!autoTriggeredGuideKeysRef.current.has(autoKey)) {
            autoTriggeredGuideKeysRef.current.add(autoKey);
            openStoryGuideDialogueRef.current(guideNpc, 'MILESTONE_UPDATE', snapshot);
            return;
          }
        }
      }

      for (const npc of sectionNpcs) {
        if (!npc.storyEncounter) continue;
        const livePos = liveNpcPositions.current[npc.id] || {
          x: npc.position[0],
          z: npc.position[2],
        };
        const dist = Math.hypot(
          livePos.x - playerPos.current.x,
          livePos.z - playerPos.current.z
        );
        if (dist > 5.0 && autoTriggeredStoryIdsRef.current.has(npc.id)) {
          autoTriggeredStoryIdsRef.current.delete(npc.id);
        }
        if (
          dist < 3.0 &&
          npc.storyStatus === 'UNLOCKED' &&
          !autoTriggeredStoryIdsRef.current.has(npc.id) &&
          isPlayerFacingPoint(
            playerPos.current.x,
            playerPos.current.z,
            playerYaw.current,
            livePos.x,
            livePos.z
          )
        ) {
          autoTriggeredStoryIdsRef.current.add(npc.id);
          handleNPCInteractionRef.current(npc);
          break;
        }
      }
    }
  });

  const handleBuildingEnter = (b: CityBuilding) => {
    if (storyCinematicRef.current?.active) return;
    targetClickPos.current = null;
    clearAutoWalkPath();
    keysDown.current = {};
    if (setActiveDialogue) {
      setActiveDialogue(null);
    }
    const spawnPos: [number, number, number] = b.safeExitPos;
    playerPos.current.set(...spawnPos);
    if (onSavePlayerPos) {
      onSavePlayerPos(spawnPos);
    }

    if (b.type === 'ARENA') {
      onEnterArena();
    } else if (b.type === 'SHOP') {
      onEnterShop();
    } else if (b.type === 'FORGE') {
      onEnterWorkshop();
    } else if (b.type === 'TAVERN') {
      if (onEnterTavern) onEnterTavern();
    }
  };

  const handleChurchBlessing = () => {
    if (storyCinematicRef.current?.active) return;
    targetClickPos.current = null;
    clearAutoWalkPath();
    keysDown.current = {};
    gameAudio.playVictoryFanfare();
    const aldousPortraits = [
      `${MAIN_CDN}/gladiador_aldous.webp`,
      `${MAIN_RAW}/gladiador_aldous.webp`,
    ];

    triggerDialogue({
      speaker: 'Hermano Aldous',
      role: 'Guardián de la Capilla',
      text: '«¡Que la luz de los Dados Celestiales bendiga tu camino, Campeón! En este sagrado templo, tu salud y espíritu se reconfortan para la batalla.»',
      actionText: 'Recibir Bendición Sagrada',
      avatarImgUrl: aldousPortraits[0],
      candidateAvatarUrls: aldousPortraits,
      action: () => triggerDialogue(null),
    });
  };

  const handleHouseInteraction = (house: ResidentialHouseData) => {
    if (storyCinematicRef.current?.active) return;
    targetClickPos.current = null;
    clearAutoWalkPath();
    keysDown.current = {};
    if (setActiveDialogue) {
      setActiveDialogue(null);
    }
    gameAudio.playConfirmSelect();

    const safeExitPos = getHouseSafeExitPos(house);
    playerPos.current.set(...safeExitPos);
    if (onSavePlayerPos) {
      onSavePlayerPos(safeExitPos);
    }

    if (onEnterHouse) {
      onEnterHouse(house);
    }
  };

  const openStoryGuideDialogue = (
    guideNpc: CityNPC,
    mode: 'INTRO' | 'MILESTONE_UPDATE' | 'CONSULT',
    prebuiltSnapshot?: ReturnType<typeof computeStoryObjectiveSnapshot>
  ) => {
    if (!storyModeData || storyCinematicRef.current?.active) return;
    const livePos = liveNpcPositions.current[guideNpc.id] || {
      x: guideNpc.position[0],
      z: guideNpc.position[2],
    };
    const portraitUrls = getCityNpcPortraitUrls(guideNpc);
    const snapshot =
      prebuiltSnapshot ||
      computeStoryObjectiveSnapshot({
        storyId: storyModeData.storyId,
        storyProgress: storyModeData.storyProgress,
        playerDeck: storyModeData.playerDeck,
        orbBank: storyModeData.orbBank,
        masterCustomization: storyModeData.masterCustomization,
        playerGold: storyModeData.playerGold,
        playerLevel: storyModeData.playerLevel,
        maxSpellSlots: storyModeData.maxSpellSlots,
        statsWon: storyModeData.statsWon,
      });
    const { steps, conditionSeal, accentColor } = buildStoryGuideDialogue({
      mode,
      snapshot,
      playerName,
    });
    const firstStep = steps[0];
    const yawToPlayer = Math.atan2(
      playerPos.current.x - livePos.x,
      playerPos.current.z - livePos.z
    );

    targetClickPos.current = null;
    clearAutoWalkPath();
    keysDown.current = {};
    virtualInput.reset();
    isPlayerWalkingRef.current = false;

    activateStoryCinematic({
      active: true,
      npcId: guideNpc.id,
      targetX: livePos.x,
      targetZ: livePos.z,
      targetYaw: Number.isFinite(yawToPlayer) ? yawToPlayer : 0,
      openedDialogue: false,
      startedAt: performance.now(),
      pendingOpenAction: () => {
        if (mode === 'INTRO' || mode === 'MILESTONE_UPDATE') {
          storyModeData.onMarkStoryGuidanceSeen?.(
            storyModeData.storyId,
            snapshot.milestoneKey,
            mode === 'INTRO'
          );
        }
        triggerDialogue({
          speaker: firstStep.speaker,
          role: firstStep.role || guideNpc.title,
          text: firstStep.text,
          variant: 'smt_story',
          color: accentColor,
          chainSteps: steps,
          conditionSeal,
          actionText: 'Entendido, continuar',
          avatarImgUrl: portraitUrls[0],
          candidateAvatarUrls: portraitUrls,
          action: () => {
            targetClickPos.current = null;
            clearStoryCinematic();
          },
          onDialogueClose: () => {
            clearStoryCinematic();
          },
        });
      },
    });
  };

  const openStoryGuideDialogueRef = useRef(openStoryGuideDialogue);
  openStoryGuideDialogueRef.current = openStoryGuideDialogue;

  useEffect(() => {
    if (storyConsultTrigger === lastStoryConsultTriggerRef.current) return;
    lastStoryConsultTriggerRef.current = storyConsultTrigger;
    if (
      !isStoryMode ||
      !storyModeData ||
      isModalActive ||
      isDialogueActive ||
      storyCinematicRef.current?.active
    ) {
      return;
    }
    const guideNpc = npcsRef.current.find((n) => n.isStoryGuideNpc);
    if (guideNpc) {
      openStoryGuideDialogueRef.current(guideNpc, 'CONSULT');
    }
  }, [storyConsultTrigger, isStoryMode, storyModeData, isModalActive, isDialogueActive]);

  const handleNPCInteraction = (npc: CityNPC) => {
    if (storyCinematicRef.current?.active) return;
    targetClickPos.current = null;
    clearAutoWalkPath();
    keysDown.current = {};

    const livePos = liveNpcPositions.current[npc.id] || { x: npc.position[0], z: npc.position[2] };
    const portraitUrls = getCityNpcPortraitUrls(npc);

    if (isStoryMode && storyModeData && npc.isStoryGuideNpc) {
      openStoryGuideDialogue(npc, 'CONSULT');
      return;
    }

    if (isStoryMode && storyModeData && npc.storyEncounter && npc.storyEval) {
      const enc = npc.storyEncounter;
      const evalRes = npc.storyEval;
      const chainSteps = buildStoryEncounterChainSteps(enc);
      const conditionSeal = buildStoryConditionSeal(enc, evalRes);
      const firstStep = chainSteps[0];
      const yawToPlayer = Math.atan2(
        playerPos.current.x - livePos.x,
        playerPos.current.z - livePos.z
      );

      virtualInput.reset();
      isPlayerWalkingRef.current = false;

      activateStoryCinematic({
        active: true,
        npcId: npc.id,
        targetX: livePos.x,
        targetZ: livePos.z,
        targetYaw: Number.isFinite(yawToPlayer) ? yawToPlayer : 0,
        openedDialogue: false,
        startedAt: performance.now(),
        pendingOpenAction: () => {
          triggerDialogue({
            speaker: firstStep.speaker,
            role: firstStep.role || enc.roleTitle,
            text: firstStep.text,
            variant: 'smt_story',
            color: enc.accentColor,
            chainSteps,
            conditionSeal,
            actionText: evalRes.isUnlocked
              ? '⚔️ Iniciar Combate de Historia'
              : '🔒 Requisitos Pendientes',
            avatarImgUrl: portraitUrls[0],
            candidateAvatarUrls: portraitUrls,
            action: () => {
              targetClickPos.current = null;
              clearStoryCinematic();
              if (evalRes.isUnlocked) {
                const spawnFacingX = livePos.x;
                const spawnFacingZ = livePos.z > 0 ? livePos.z - 2.8 : livePos.z + 2.8;
                onSavePlayerPos?.([spawnFacingX, 0, spawnFacingZ]);
                storyModeData.onStartStoryEncounter({
                  storyId: storyModeData.storyId,
                  storyTitle: STORY_MODE_BY_ID[storyModeData.storyId].title,
                  encounter: enc,
                });
              }
            },
            onDialogueClose: () => {
              clearStoryCinematic();
            },
          });
        },
      });
      return;
    }

    if (npc.role === 'CHALLENGER') {
      triggerDialogue({
        speaker: npc.name,
        role: npc.title,
        text: npc.dialogue,
        actionText: isChampionOfCampaign
          ? '⚔️ Retar a Duelo de Exhibición'
          : `⚔️ Retar a Duelo (${Math.min(12, defeatedAlleyOpponents.length + 1)}/12)`,
        avatarImgUrl: portraitUrls[0],
        candidateAvatarUrls: portraitUrls,
        action: () => {
          targetClickPos.current = null;
          const spawnFacingX = livePos.x;
          const spawnFacingZ = livePos.z > 0 ? livePos.z - 2.8 : livePos.z + 2.8;
          const spawnFacing: [number, number, number] = [spawnFacingX, 0, spawnFacingZ];
          onStartAlleyFight(npc.id, spawnFacing);
        },
      });
    } else {
      triggerDialogue({
        speaker: npc.name,
        role: npc.title,
        text: npc.dialogue,
        actionText: 'Entendido, gracias por el consejo',
        avatarImgUrl: portraitUrls[0],
        candidateAvatarUrls: portraitUrls,
        action: () => {
          targetClickPos.current = null;
          triggerDialogue(null);
        },
      });
    }
  };

  const npcsRef = useRef<CityNPC[]>([]);
  npcsRef.current = sectionNpcs;
  const housesRef = useRef<ResidentialHouseData[]>([]);
  housesRef.current = sectionHouses;
  const buildingsRef = useRef<CityBuilding[]>([]);
  buildingsRef.current = sectionBuildings;
  const handleNPCInteractionRef = useRef(handleNPCInteraction);
  handleNPCInteractionRef.current = handleNPCInteraction;
  const handleHouseInteractionRef = useRef(handleHouseInteraction);
  handleHouseInteractionRef.current = handleHouseInteraction;
  const handleBuildingEnterRef = useRef(handleBuildingEnter);
  handleBuildingEnterRef.current = handleBuildingEnter;
  const handleChurchBlessingRef = useRef(handleChurchBlessing);
  handleChurchBlessingRef.current = handleChurchBlessing;
  const onEditorSelectEntityRef = useRef(onEditorSelectEntity);
  onEditorSelectEntityRef.current = onEditorSelectEntity;

  const stableHandleNpcInteract = useCallback((npc: CityNPC) => {
    handleNPCInteractionRef.current(npc);
  }, []);
  const stableHandleHouseInteract = useCallback((house: ResidentialHouseData) => {
    handleHouseInteractionRef.current(house);
  }, []);
  const stableHandleBuildingEnter = useCallback((b: CityBuilding) => {
    handleBuildingEnterRef.current(b);
  }, []);
  const stableHandleChurchBlessing = useCallback(() => {
    handleChurchBlessingRef.current();
  }, []);
  const stableHandleEditorSelectNpc = useCallback((clickedNpc: CityNPC) => {
    onEditorSelectEntityRef.current?.({ category: 'NPC', id: clickedNpc.editorKey });
  }, []);
  const stableHandleEditorSelectTransition = useCallback((specId: string) => {
    onEditorSelectEntityRef.current?.({ category: 'TRANSITION', id: specId });
  }, []);
  const stableHandleWalkToPortal = useCallback(
    (px: number, pz: number) => {
      setClickWalkDestination(px, pz);
      clearAutoWalkPath();
    },
    [setClickWalkDestination, clearAutoWalkPath]
  );

  useEffect(() => {
    const handleInteractKey = (e: KeyboardEvent) => {
      if (
        e.repeat ||
        isGameMenuOpen ||
        isModalActive ||
        isDialogueActive ||
        storyCinematicRef.current?.active
      ) {
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        targetEl.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      const key = e.key.toLowerCase();

      if (key === 'e') {
        const candidates: Array<{ dist: number; run: () => void }> = [];

        const currentBId = nearestBuildingIdRef.current;
        if (currentBId) {
          const targetB = buildingsRef.current.find((b) => b.id === currentBId);
          if (targetB) {
            candidates.push({
              dist: nearestBuildingDistRef.current,
              run: () => handleBuildingEnterRef.current(targetB),
            });
          }
        }

        const currentHId = nearestHouseIdRef.current;
        if (currentHId) {
          const targetH = housesRef.current.find((h) => h.id === currentHId);
          if (targetH) {
            candidates.push({
              dist: nearestHouseDistRef.current,
              run: () => handleHouseInteractionRef.current(targetH),
            });
          }
        }

        const currentNpcId = nearestNpcIdRef.current;
        if (currentNpcId) {
          const targetNpc = npcsRef.current.find((n) => n.id === currentNpcId);
          if (targetNpc) {
            candidates.push({
              dist: nearestNpcDistRef.current,
              run: () => handleNPCInteractionRef.current(targetNpc),
            });
          }
        }

        if (isNearChurchRef.current) {
          candidates.push({
            dist: nearestChurchDistRef.current,
            run: () => handleChurchBlessingRef.current(),
          });
        }

        if (candidates.length > 0) {
          candidates.sort((a, b) => a.dist - b.dist);
          e.preventDefault();
          candidates[0].run();
        }
      }
    };
    window.addEventListener('keydown', handleInteractKey);
    return () => window.removeEventListener('keydown', handleInteractKey);
  }, [isGameMenuOpen, isModalActive, isDialogueActive]);

  return (
    <>
      <color attach="background" args={[cityTheme.skyColor]} />
      <fog attach="fog" args={[cityTheme.fogColor, 48, 155]} />
      <hemisphereLight
        ref={hemiLightRef}
        args={[cityTheme.hemiSky, cityTheme.hemiGround, Math.max(0.65, cityTheme.ambientIntensity * 0.6)]}
      />
      <directionalLight
        ref={dirLightMainRef}
        position={[45, 65, 40]}
        intensity={Math.max(1.5, cityTheme.sunIntensity * 0.56)}
        color={cityTheme.dirColor}
        castShadow
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[-40, 42, -35]} intensity={timeOfDay === 2 ? 0.45 : 0.55} color={cityTheme.hemiSky} />
      <ambientLight
        ref={ambientLightRef}
        intensity={Math.max(0.55, cityTheme.ambientIntensity * 0.45)}
      />

      <DynamicAtmosphereParticles
        weatherType={cityTheme.weatherType}
        sectionBounds={isUnifiedCityView ? UNIFIED_CITY_FLOOR_BOUNDS : activeSection.floorBounds}
        isPaused={isModalActive}
        particleScale={performanceProfile.particleScale}
      />
      {showNorthBackdrop && <MedievalSunsetCitadelBackdrop />}

      {/* Vista maqueta: nombres de distrito sobre el conjunto al alejar la cámara. */}
      {!isInteractionBlocked && cameraZoomLevel >= 3.4 && (
        <group>
          {Object.values(CITY_SECTIONS).map((section) => {
            const centerX = (section.bounds.minX + section.bounds.maxX) / 2;
            const centerZ = (section.bounds.minZ + section.bounds.maxZ) / 2;
            return (
              <Html
                key={`district_label_${section.id}`}
                position={[centerX, 8.5, centerZ]}
                center
                zIndex={16}
              >
                <div
                  className="px-2.5 py-1 rounded-lg bg-[#040b1a]/85 border shadow-lg select-none"
                  style={{
                    borderColor: `${section.accentColor}aa`,
                    color: section.accentColor,
                    boxShadow: `0 0 14px ${section.accentColor}33`,
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: section.accentColor }}
                    />
                    <span className="text-[10px] font-serif font-black tracking-wide whitespace-nowrap">
                      {section.id === 'EAST_NORTH' && !isForgeUnlocked
                        ? 'Distrito Noreste — Taller'
                        : section.name}
                    </span>
                  </div>
                </div>
              </Html>
            );
          })}
        </group>
      )}

      {sectionStallInstances.length > 0 && (
        <InstancedMedievalMarketStalls stalls={sectionStallInstances} />
      )}

      {(sectionOakTreeInstances.length > 0 ||
        sectionPlanterInstances.length > 0 ||
        sectionBarrels.length > 0 ||
        sectionCrates.length > 0 ||
        sectionSacks.length > 0) && (
        <group>
          {sectionOakTreeInstances.length > 0 && (
            <InstancedMedievalOakTrees instances={sectionOakTreeInstances} />
          )}
          {sectionPlanterInstances.length > 0 && (
            <InstancedMedievalPlanters instances={sectionPlanterInstances} />
          )}
          {sectionBarrels.length > 0 && (
            <InstancedMedievalBarrels instances={sectionBarrels} />
          )}
          {sectionCrates.length > 0 && (
            <InstancedMedievalCrates instances={sectionCrates} />
          )}
          {sectionSacks.length > 0 && (
            <InstancedProvisionSacks instances={sectionSacks} />
          )}
        </group>
      )}

      {showSouthChurch && (
        <MedievalChurch
          position={resolvedLayout.church.position}
          rotation={[0, resolvedLayout.church.rotationY, 0]}
          isModalActive={isInteractionBlocked || isEditorMode}
        />
      )}

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.22, 0]}
        receiveShadow={!isMobile}
      >
        <planeGeometry args={[420, 420]} />
        <meshStandardMaterial color={cityTheme.avenueColor} roughness={0.95} />
      </mesh>

      <CityFloor3D
        extent={144}
        sectionKey="city_full"
        campaignIndex={activeCampaignIndex}
        timeOfDay={timeOfDay}
        fallbackMap={roadTex}
        fallbackColor={cityTheme.roadColor}
        onPointerDown={(e) => {
          if (
            pedestrianMode ||
            isModalActive ||
            isDialogueActive ||
            storyCinematicRef.current?.active ||
            Date.now() < dialogueClosedUntilRef.current
          ) {
            return;
          }
          const rawTarget =
            e.nativeEvent?.target ?? (e as unknown as { target?: EventTarget | null }).target;
          const target = rawTarget instanceof HTMLElement ? rawTarget : null;
          if (target && (target.tagName === 'BUTTON' || target.closest('button'))) return;
          e.stopPropagation();

          if (isEditorMode && editorMoveOnFloorClick && editorSelectedEntity) {
            const snap = (v: number) =>
              editorSnapToGrid ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100;
            const nextX = THREE.MathUtils.clamp(snap(e.point.x), -65, 65);
            const nextZ = THREE.MathUtils.clamp(snap(e.point.z), -65, 65);
            gameAudio.playCrispClick();
            updateCityEntityTransform(editorSelectedEntity.category, editorSelectedEntity.id, {
              position: [nextX, 0, nextZ],
            });
            return;
          }

          setClickWalkDestination(e.point.x, e.point.z);
          clearAutoWalkPath();
        }}
      />

      {sectionTransitions.map((portal) => (
        <CityTransitionFloorMarker
          key={portal.id}
          portal={portal}
          playerPosRef={playerPos}
          isModalActive={isInteractionBlocked || isEditorMode}
          isEditorMode={isEditorMode}
          onEditorSelect={stableHandleEditorSelectTransition}
          onWalkToPortal={stableHandleWalkToPortal}
        />
      ))}

      {showCenterPlazaProps && (
        <MedievalCentralFountain
          position={resolvedLayout.fountain.position}
          rotation={[0, resolvedLayout.fountain.rotationY, 0]}
          scale={[
            resolvedLayout.fountain.scale ?? 0.85,
            resolvedLayout.fountain.scale ?? 0.85,
            resolvedLayout.fountain.scale ?? 0.85,
          ]}
        />
      )}

      {sectionBuildings.map((b) => (
        <ProceduralDistrict
          key={b.id}
          id={b.id}
          name={b.name}
          label={b.label}
          type={b.type}
          position={b.position}
          rotationY={b.rotationY}
          isModalActive={isInteractionBlocked}
          isEditorMode={isEditorMode}
          onEditorSelect={() => onEditorSelectEntity?.({ category: 'BUILDING', id: b.id })}
        />
      ))}

      {sectionHouses.length > 0 && (
        <InstancedMedievalHouses
          key={isUnifiedCityView ? 'houses_unified' : `houses_${activeSectionId}`}
          houses={sectionHouses}
          houseRotations={houseRotations}
        />
      )}

      <InstancedGlbGroup
        template={wallTemplate}
        instances={CITY_PERIMETER_WALL_INSTANCES}
      />
      <InstancedGlbGroup
        template={towerTemplate}
        instances={CITY_CORNER_TOWER_INSTANCES}
        castShadow={!isMobile}
        receiveShadow={!isMobile}
      />

      {sectionLanterns.length > 0 && (
        <InstancedMedievalLampPosts
          key={isUnifiedCityView ? 'lamps_unified' : `lamps_${activeSectionId}`}
          positions={sectionLanterns}
          litIndices={
            isUnifiedCityView
              ? UNIFIED_CITY_LIT_LANTERN_INDICES
              : sectionLanterns.slice(0, 2).map((_, idx) => idx)
          }
          lightColor={cityTheme.lanternGlow}
        />
      )}

      {renderedNpcs.map((npc) => (
        <AutonomousNPC
          key={npc.id}
          npc={npc}
          sectionBounds={isUnifiedCityView ? UNIFIED_CITY_BOUNDS : activeSection.bounds}
          activeRadius={performanceProfile.npcActiveRadius}
          stallObstacles={stallColliders}
          lanternObstacles={lanternColliders}
          fountainPos={resolvedLayout.fountain.position}
          playerPosRef={playerPos}
          nearestNpcIdRef={nearestNpcIdRef}
          isCinematicBlockedRef={storyCinematicActiveRef}
          isBlockedByModal={isModalActive}
          isEditorMode={isEditorMode}
          onInteract={stableHandleNpcInteract}
          onEditorSelect={stableHandleEditorSelectNpc}
          onUpdatePos={handleUpdateNpcPos}
        />
      ))}

      {isEditorMode && onEditorSelectEntity && (
        <group>
          {sectionBuildings.map((b) => (
            <CityEditorPickMarker
              key={`ed_b_${b.id}`}
              category="BUILDING"
              id={b.id}
              position={b.position}
              ringRadiusScale={b.type === 'ARENA' ? 5.2 : 3.4}
              isSelected={
                editorSelectedEntity?.category === 'BUILDING' && editorSelectedEntity.id === b.id
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
          {showSouthChurch && (
            <CityEditorPickMarker
              category="LANDMARK"
              id="church"
              position={resolvedLayout.church.position}
              ringRadiusScale={3.8}
              isSelected={
                editorSelectedEntity?.category === 'LANDMARK' &&
                editorSelectedEntity.id === 'church'
              }
              onSelect={onEditorSelectEntity}
            />
          )}
          {showCenterPlazaProps && (
            <CityEditorPickMarker
              category="LANDMARK"
              id="fountain"
              position={resolvedLayout.fountain.position}
              ringRadiusScale={2.1}
              isSelected={
                editorSelectedEntity?.category === 'LANDMARK' &&
                editorSelectedEntity.id === 'fountain'
              }
              onSelect={onEditorSelectEntity}
            />
          )}
          {sectionHouses.map((h) => (
            <CityEditorPickMarker
              key={`ed_h_${h.id}`}
              category="HOUSE"
              id={h.id}
              position={h.pos}
              ringRadiusScale={2.3}
              isSelected={
                editorSelectedEntity?.category === 'HOUSE' && editorSelectedEntity.id === h.id
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
          {sectionNpcs.map((npc) => (
            <CityEditorPickMarker
              key={`ed_n_${npc.editorKey}`}
              category="NPC"
              id={npc.editorKey}
              position={npc.position}
              ringRadiusScale={0.85}
              isSelected={
                editorSelectedEntity?.category === 'NPC' &&
                editorSelectedEntity.id === npc.editorKey
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
          {sectionOakTrees.map((t) => (
            <CityEditorPickMarker
              key={`ed_t_${t.id}`}
              category="TREE"
              id={t.id}
              position={t.position}
              ringRadiusScale={1.25}
              isSelected={
                editorSelectedEntity?.category === 'TREE' && editorSelectedEntity.id === t.id
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
          {sectionPlanters.map((p) => (
            <CityEditorPickMarker
              key={`ed_p_${p.id}`}
              category="PLANTER"
              id={p.id}
              position={p.position}
              ringRadiusScale={0.75}
              isSelected={
                editorSelectedEntity?.category === 'PLANTER' && editorSelectedEntity.id === p.id
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
          {sectionStalls.map((s) => (
            <CityEditorPickMarker
              key={`ed_s_${s.id}`}
              category="STALL"
              id={s.id}
              position={s.position}
              ringRadiusScale={1.15}
              isSelected={
                editorSelectedEntity?.category === 'STALL' && editorSelectedEntity.id === s.id
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
          {sectionLanternItems.map((l) => (
            <CityEditorPickMarker
              key={`ed_l_${l.id}`}
              category="LANTERN"
              id={l.id}
              position={l.position}
              ringRadiusScale={0.7}
              isSelected={
                editorSelectedEntity?.category === 'LANTERN' && editorSelectedEntity.id === l.id
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
          {visibleEditorTransitions.map((tr) => (
            <CityEditorPickMarker
              key={`ed_tr_${tr.id}`}
              category="TRANSITION"
              id={tr.id}
              position={[tr.x, 0, tr.z]}
              ringRadiusScale={1.35}
              isSelected={
                editorSelectedEntity?.category === 'TRANSITION' && editorSelectedEntity.id === tr.id
              }
              onSelect={onEditorSelectEntity}
            />
          ))}
        </group>
      )}

      <CityInteractionPrompts
        nearestNpcIdRef={nearestNpcIdRef}
        nearestHouseIdRef={nearestHouseIdRef}
        nearestBuildingIdRef={nearestBuildingIdRef}
        isNearChurchRef={isNearChurchRef}
        isCinematicBlockedRef={storyCinematicActiveRef}
        liveNpcPositions={liveNpcPositions}
        npcs={sectionNpcs}
        houses={sectionHouses}
        buildings={sectionBuildings}
        churchDoorPos={churchDoorPos}
        isModalActive={isInteractionBlocked || isEditorMode}
        onInteractNpc={stableHandleNpcInteract}
        onEnterHouse={stableHandleHouseInteract}
        onEnterBuilding={stableHandleBuildingEnter}
        onChurchBlessing={stableHandleChurchBlessing}
      />

      <group ref={playerRef} position={mountPlayerAvatarPos}>
        <group visible={!pedestrianMode}>
          <DetailedPlayerAvatar isWalkingRef={isPlayerWalkingRef} isPaused={isModalActive} />
        </group>
        {!isMobile && (
          <pointLight
            position={[0, 2.5, 0]}
            intensity={timeOfDay === 2 ? 24 : 0}
            distance={12}
            color="#38bdf8"
          />
        )}
      </group>
    </>
  );
}
