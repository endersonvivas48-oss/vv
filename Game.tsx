import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { getConfig } from './constants';
import { isMobileOptimizationTarget } from './glbRuntimeOptimizer';
import { UnitData, FloatingText, SpellVFX, SpecialHexRune, RolledDieResult } from './types';
import { getHexTileRunicTexture } from './battleTextures';
import { getHexFloorSpriteTexture, useFloorRenderMode } from './floorSpriteRenderer';
import { ThreeSceneCleanup } from './ThreeSceneCleanup';
import { SharedWebGLScene, useSharedWebglState } from './SharedWebGLStage';
import { calculateAttackDamagePreview } from './tacticalCombatFormulas';
import { HexCoord, HEX_GRID, HEX_MAP, getHexDistance } from './hexGrid';
import {
  actionRingGeometry,
  disposeCombatTransientResources,
} from './combatBoardAssets';
import {
  InstancedHexTilesBoard,
  ArenaEnvironment,
  WeatherBannerSprite,
  ResponsiveCameraRig,
  CombatEnvironmentIBL,
  GameLighting,
} from './CombatBoard3D';
import { UnitPawn } from './UnitPawn3D';
import {
  AttackTrajectoryArc,
  FloatingTextsRenderer,
  SpellVFXRenderer,
  RollingDice3D,
} from './CombatEffects3D';
import {
  CombatTransientFxStore,
  useCombatTransientFxSnapshot,
} from './CombatTransientFxContext';

const EMPTY_FLOATING_TEXTS: FloatingText[] = [];
const EMPTY_SPELL_VFX_LIST: SpellVFX[] = [];

const CombatTransientFxCanvasLayer = React.memo(function CombatTransientFxCanvasLayer({
  store,
  fallbackTexts = EMPTY_FLOATING_TEXTS,
  fallbackVfxList = EMPTY_SPELL_VFX_LIST,
  isPaused,
}: {
  store?: CombatTransientFxStore | null;
  fallbackTexts?: FloatingText[];
  fallbackVfxList?: SpellVFX[];
  isPaused: boolean;
}) {
  const snapshot = useCombatTransientFxSnapshot(store ?? null);
  const texts = store ? snapshot.floatingTexts : fallbackTexts;
  const vfxList = store ? snapshot.spellVFXList : fallbackVfxList;

  return (
    <>
      <SpellVFXRenderer vfxList={vfxList} isPaused={isPaused} />
      <FloatingTextsRenderer texts={texts} isPaused={isPaused} />
    </>
  );
});

export {
  isCombatEnvironmentModelReady,
  isCombatEnvironmentLoadSettled,
  preloadCombatEnvironmentModel,
  disposeCombatBoardAsset,
  disposeCombatTransientResources,
} from './combatBoardAssets';

export type { HexCoord } from './hexGrid';
export {
  HEX_RADIUS,
  HEX_WIDTH,
  HEX_HEIGHT,
  HEX_GRID,
  HEX_MAP,
  AI_MASTER_START_HEX,
  PLAYER_MASTER_START_HEX,
  getHexDistance,
} from './hexGrid';

interface GameCanvasProps {
  units: UnitData[];
  selectedUnitId: string | null;
  cellMov: number[];
  cellAtq: number[];
  cellInv: number[];
  rollingDice: boolean;
  transientFxStore?: CombatTransientFxStore | null;
  floatingTexts?: FloatingText[];
  spellVFXList?: SpellVFX[];
  specialRunes?: SpecialHexRune[];
  hoveredEnemyUnit?: UnitData | null;
  rolledDiceResults?: RolledDieResult[];
  cameraMode?: 'TACTICAL' | 'ISOMETRIC' | 'CINEMATIC';
  boardRotation?: number;
  hideHealthBars?: boolean;
  creatureMode?: boolean;
  hideCreatureBadges?: boolean;
  hideWeatherBanner?: boolean;
  currentOpponentId?: string;
  timeOfDay?: 0 | 1 | 2;
  weatherModifierName?: string;
  weatherModifierDesc?: string;
  onTileClick: (id: number) => void;
  onTileHover?: (rune: SpecialHexRune | null) => void;
  onUnitClick: (unit: UnitData) => void;
  onUnitHover?: (unit: UnitData | null) => void;
  onExitToHub?: () => void;
  isPaused: boolean;
}

const Game = React.memo(function Game({
  units,
  selectedUnitId,
  cellMov,
  cellAtq,
  cellInv,
  rollingDice,
  transientFxStore = null,
  floatingTexts = EMPTY_FLOATING_TEXTS,
  spellVFXList = EMPTY_SPELL_VFX_LIST,
  specialRunes = [],
  hoveredEnemyUnit = null,
  rolledDiceResults = [],
  cameraMode = 'TACTICAL',
  boardRotation = 0,
  hideHealthBars = false,
  creatureMode = false,
  hideCreatureBadges = false,
  hideWeatherBanner = false,
  currentOpponentId = 'default',
  timeOfDay = 0,
  weatherModifierName,
  weatherModifierDesc,
  onTileClick,
  onTileHover,
  onUnitClick,
  onUnitHover,
  onExitToHub,
  isPaused,
}: GameCanvasProps) {
  const isMobileClient = isMobileOptimizationTarget();

  const camX = getConfig('cameraX');
  const camY = getConfig('cameraY');
  const camZ = getConfig('cameraZ');
  const fov = getConfig('fov');
  const canvasCamera = useMemo(
    () => ({
      position: [camX, camY, camZ] as [number, number, number],
      lookAt: [0, -1.4, -1.2] as [number, number, number],
      fov,
      near: 0.1,
      far: 1000,
    }),
    [camX, camY, camZ, fov]
  );
  const combatDpr = useMemo<[number, number]>(
    () => (isMobileClient ? [1, 1.2] : [1, 1.5]),
    [isMobileClient]
  );

  const trajectoryData = useMemo(() => {
    if (!selectedUnitId || !hoveredEnemyUnit) return null;
    const attacker = units.find((u) => u.id === selectedUnitId);
    if (
      !attacker ||
      attacker.hpActual <= 0 ||
      hoveredEnemyUnit.hpActual <= 0 ||
      attacker.yaSeMovio ||
      attacker.isFrozen ||
      attacker.dueño === hoveredEnemyUnit.dueño
    ) {
      return null;
    }

    const attackerCoord = HEX_MAP[attacker.posicion];
    const targetCoord = HEX_MAP[hoveredEnemyUnit.posicion];
    if (!attackerCoord || !targetCoord) return null;
    if (!cellAtq.includes(hoveredEnemyUnit.posicion)) return null;

    const calc = calculateAttackDamagePreview(attacker, hoveredEnemyUnit, timeOfDay, 0, units);

    return {
      attackerCoord,
      targetCoord,
      damageAmount: calc.totalEstimatedDamage,
      targetHpBefore: hoveredEnemyUnit.hpActual,
      targetHpAfter: calc.remainingHp,
      isPhoenixWillResurrect: calc.isPhoenixWillResurrect,
      resurrectionKind: calc.resurrectionKind,
      resurrectionHp: calc.resurrectionHp,
    };
  }, [selectedUnitId, hoveredEnemyUnit, units, cellAtq, timeOfDay]);

  const floorMode = useFloorRenderMode();
  const runicTileTexture = useMemo(() => {
    const tex =
      floorMode === 'SPRITES'
        ? getHexFloorSpriteTexture(timeOfDay)
        : getHexTileRunicTexture();
    if (tex) {
      tex.userData = tex.userData || {};
      tex.userData.sharedAsset = true;
    }
    return tex;
  }, [floorMode, timeOfDay]);

  const actionRingMaterials = useMemo(
    () => ({
      selection: new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.88 }),
      attack: new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.88 }),
      invocation: new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.88 }),
      movement: new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.88 }),
      gravity: new THREE.MeshBasicMaterial({ color: '#818cf8', transparent: true, opacity: 0.72 }),
    }),
    []
  );

  const selectedUnitHex = useMemo(() => {
    if (!selectedUnitId) return -1;
    return units.find((u) => u.id === selectedUnitId)?.posicion ?? -1;
  }, [selectedUnitId, units]);

  const gravityBlockedHexes = useMemo(() => {
    const blocked = new Set<number>();
    units.forEach((u) => {
      if (u.esMaestra && u.hpActual > 0 && (u.gravityTurns || 0) > 0) {
        HEX_GRID.forEach((c) => {
          if (getHexDistance(u.posicion, c.id) === 1) {
            blocked.add(c.id);
          }
        });
      }
    });
    return blocked;
  }, [units]);

  const actionRings = useMemo(() => {
    const movSet = new Set(cellMov);
    const atkSet = new Set(cellAtq);
    const invSet = new Set(cellInv);

    return HEX_GRID.reduce<Array<{ coord: HexCoord; ringMaterial: THREE.MeshBasicMaterial }>>(
      (acc, coord) => {
        const isSel = selectedUnitHex === coord.id;
        const isAtk = atkSet.has(coord.id);
        const isInv = invSet.has(coord.id);
        const isMov = movSet.has(coord.id);
        const isGravity = gravityBlockedHexes.has(coord.id);

        if (!isSel && !isAtk && !isInv && !isMov && !isGravity) {
          return acc;
        }

        const ringMaterial = isSel
          ? actionRingMaterials.selection
          : isAtk
          ? actionRingMaterials.attack
          : isInv
          ? actionRingMaterials.invocation
          : isMov
          ? actionRingMaterials.movement
          : actionRingMaterials.gravity;

        acc.push({ coord, ringMaterial });
        return acc;
      },
      []
    );
  }, [cellMov, cellAtq, cellInv, gravityBlockedHexes, selectedUnitHex, actionRingMaterials]);

  const { isContextLost, retryWebgl } = useSharedWebglState();
  const [contextLostTimedOut, setContextLostTimedOut] = useState(false);

  useEffect(() => {
    if (!isContextLost) {
      setContextLostTimedOut(false);
      return;
    }
    const timerId = window.setTimeout(() => {
      setContextLostTimedOut(true);
    }, 3500);
    return () => {
      window.clearTimeout(timerId);
    };
  }, [isContextLost]);

  const handleRetryWebglCanvas = useCallback(() => {
    disposeCombatTransientResources({ disposeBoardGlb: isMobileClient });
    setContextLostTimedOut(false);
    retryWebgl();
  }, [isMobileClient, retryWebgl]);

  const handlePointerMissed = useCallback(() => {
    if (onUnitHover) onUnitHover(null);
  }, [onUnitHover]);

  const handlePawnHover = useCallback(
    (unit: UnitData, hovered: boolean) => {
      if (onUnitHover) {
        onUnitHover(hovered ? unit : null);
      }
    },
    [onUnitHover]
  );

  useEffect(() => {
    return () => {
      Object.values(actionRingMaterials).forEach((mat) => {
        if (mat && typeof mat.dispose === 'function') {
          try {
            mat.dispose();
          } catch (_) {}
        }
      });
    };
  }, [actionRingMaterials]);

  useEffect(() => {
    return () => {
      disposeCombatTransientResources({ disposeBoardGlb: isMobileClient });
    };
  }, [isMobileClient]);

  const combatSceneContent = useMemo(
    () => (
      <>
        <ThreeSceneCleanup isSharedCanvas />
        <CombatEnvironmentIBL timeOfDay={timeOfDay} />
        <ResponsiveCameraRig
          cameraMode={cameraMode}
          boardRotation={boardRotation}
          isPaused={isPaused}
        />
        <GameLighting timeOfDay={timeOfDay} />
        <ArenaEnvironment timeOfDay={timeOfDay} />

        {weatherModifierName && !hideWeatherBanner && !isPaused && (
          <WeatherBannerSprite
            weatherModifierName={weatherModifierName}
            weatherModifierDesc={weatherModifierDesc}
          />
        )}

        <InstancedHexTilesBoard
          runicTexture={runicTileTexture}
          specialRunes={specialRunes}
          cellMov={cellMov}
          cellAtq={cellAtq}
          cellInv={cellInv}
          selectedUnitHex={selectedUnitHex}
          creatureMode={creatureMode}
          onTileClick={onTileClick}
          onTileHover={onTileHover}
        />

        <group>
          {actionRings.map(({ coord, ringMaterial }) => (
            <mesh
              key={`action_ring_${coord.id}`}
              geometry={actionRingGeometry}
              material={ringMaterial}
              position={[coord.worldX, 0.08, coord.worldZ]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
          ))}
        </group>

        {trajectoryData && (
          <AttackTrajectoryArc
            attackerCoord={trajectoryData.attackerCoord}
            targetCoord={trajectoryData.targetCoord}
            damageAmount={trajectoryData.damageAmount}
            targetHpBefore={trajectoryData.targetHpBefore}
            targetHpAfter={trajectoryData.targetHpAfter}
            isPhoenixWillResurrect={trajectoryData.isPhoenixWillResurrect}
            resurrectionKind={trajectoryData.resurrectionKind}
            resurrectionHp={trajectoryData.resurrectionHp}
          />
        )}

        <group>
          {units.map((unit) => (
            <UnitPawn
              key={unit.id}
              unit={unit}
              isSelected={unit.id === selectedUnitId}
              hideHealthBar={hideHealthBars}
              creatureMode={creatureMode}
              hideCreatureBadge={hideCreatureBadges}
              isPaused={isPaused}
              currentOpponentId={currentOpponentId}
              onClick={onUnitClick}
              onHover={handlePawnHover}
            />
          ))}
        </group>

        <RollingDice3D
          rolling={rollingDice}
          rolledDiceResults={rolledDiceResults}
          isPaused={isPaused}
        />

        <CombatTransientFxCanvasLayer
          store={transientFxStore}
          fallbackTexts={floatingTexts}
          fallbackVfxList={spellVFXList}
          isPaused={isPaused}
        />
      </>
    ),
    [
      timeOfDay,
      cameraMode,
      boardRotation,
      isPaused,
      weatherModifierName,
      hideWeatherBanner,
      weatherModifierDesc,
      runicTileTexture,
      specialRunes,
      cellMov,
      cellAtq,
      cellInv,
      selectedUnitHex,
      creatureMode,
      onTileClick,
      onTileHover,
      actionRings,
      trajectoryData,
      units,
      selectedUnitId,
      hideHealthBars,
      hideCreatureBadges,
      currentOpponentId,
      onUnitClick,
      handlePawnHover,
      rollingDice,
      rolledDiceResults,
      transientFxStore,
      floatingTexts,
      spellVFXList,
    ]
  );

  return (
    <div className="flex-1 w-full min-h-0 relative z-10 pointer-events-none overflow-hidden">
      <SharedWebGLScene
        sceneKey="combat_arena"
        camera={canvasCamera}
        shadows={!isMobileClient}
        dpr={combatDpr}
        onPointerMissed={handlePointerMissed}
      >
        {combatSceneContent}
      </SharedWebGLScene>

      {isContextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-black/80 pointer-events-auto">
          <div className="max-w-sm w-full px-5 py-4 rounded-2xl bg-slate-900/95 border border-amber-500/70 text-center shadow-2xl flex flex-col items-center gap-3">
            <div className="text-amber-300 font-serif font-bold text-sm">
              {contextLostTimedOut
                ? 'No se restauraron los gráficos 3D automáticamente'
                : 'Restaurando gráficos 3D...'}
            </div>
            <p className="text-[11px] text-slate-300 font-sans leading-snug">
              {contextLostTimedOut
                ? 'Tu dispositivo suspendió la memoria WebGL. Puedes recargar la escena 3D o volver al Hub de campaña.'
                : 'Esperando al navegador para recuperar la escena de combate.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <button
                type="button"
                onClick={handleRetryWebglCanvas}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-serif font-black text-xs shadow-lg transition active:scale-95 cursor-pointer"
              >
                🔄 Reintentar 3D
              </button>
              {onExitToHub && contextLostTimedOut && (
                <button
                  type="button"
                  onClick={onExitToHub}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-serif font-bold text-xs shadow-lg transition active:scale-95 cursor-pointer"
                >
                  🏠 Volver al Hub
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

Game.displayName = 'Game';

export default Game;
