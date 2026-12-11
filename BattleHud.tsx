import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { gameAudio, isAndroidDevice } from './utils';
import { ESCAPE_PRIORITY, hasActiveEscapeLayerAtLeast, useEscapeLayer } from './MenuShell';
import { UnitData } from './types';
import { CombatLogEntry } from './useTacticalBattleState';
import { useBattleFeedbackActions, useBattleLog } from './BattleFeedbackContext';
import {
  ActiveCombatHudDrawer,
  useCombatCameraActions,
  useCombatCameraState,
  useCombatHoverActions,
  useCombatHoverState,
  useCombatHudDrawer,
  useCombatHudEditor,
  useCombatHudLayout,
} from './CombatUiContext';
import {
  updateCombatHudPrefs,
  useCombatHudPrefs,
} from './combatHudPrefsStore';
import {
  CombatHudLayoutEditor,
  HudEditorTarget,
} from './CombatHudLayoutEditor';
import { SpellItem } from './GrimoireView';
import { CachedImage } from './CachedImage';
import { getGladiatorPortraitUrls } from './gladiatorImageMap';
import { getHexDistance } from './hexGrid';
import { calculateAttackDamagePreview, getUnitShieldCharges } from './tacticalCombatFormulas';
import { TimeOfDayEffectsPopover, getTimeOfDayVariant } from './TimeOfDayEffectsPopover';

import { MAIN_CDN as MAIN_CDN_BASE, MAIN_RAW as MAIN_RAW_BASE } from './assetSources';

export const PLAYER_MASTER_PORTRAIT_URLS = [
  `${MAIN_CDN_BASE}/master_avatar.webp`,
  `${MAIN_RAW_BASE}/master_avatar.webp`,
];

export function getCombatUnitPortraitUrls(unit: UnitData, currentOpponentId: string): string[] {
  if (unit.esAscendido) {
    const titanIndex = unit.ascendidoTipo || 1;
    return [
      `${MAIN_CDN_BASE}/asc${titanIndex}.webp`,
      `${MAIN_RAW_BASE}/asc${titanIndex}.webp`,
    ];
  }
  if (unit.esMaestra) {
    if (unit.dueño === 1) {
      return PLAYER_MASTER_PORTRAIT_URLS;
    }
    return getGladiatorPortraitUrls(currentOpponentId, unit.nombre);
  }
  const lvl = unit.nivel || 1;
  return [
    `${MAIN_CDN_BASE}/l${lvl}.webp`,
    `${MAIN_RAW_BASE}/l${lvl}.webp`,
  ];
}

export function getCombatUnitPortraitCacheKey(unit: UnitData, currentOpponentId: string): string {
  if (unit.esAscendido) {
    return `unit_inspect_titan_${unit.ascendidoTipo || 1}`;
  }
  if (unit.esMaestra) {
    if (unit.dueño === 1) {
      return 'unit_inspect_master_j1';
    }
    const normName = (unit.nombre || 'rival')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    return `unit_inspect_master_j2_${currentOpponentId}_${normName}`;
  }
  return `unit_inspect_minion_lvl_${unit.nivel || 1}`;
}

export interface BattleHudProps {
  units: UnitData[];
  selectedUnitId?: string | null;
  selectedUnit?: UnitData | null;
  cellAtq?: number[];
  onSelectUnit?: (unit: UnitData) => void;
  currentOpponentId?: string;
  jugadorActivo: 1 | 2;
  mana: { J1: number; J2: number };
  playerName: string;
  dadosLanzados: boolean;
  rollingDiceAnimation: boolean;
  isActionLocked?: boolean;
  onRollDice: () => void;
  invocacionPendiente: boolean;
  nivelPendiente?: number;
  esTransmutacionDirecta: boolean;
  isBankedSummonPending?: boolean;
  onBankCrest: () => void;
  onCancelInvocation: () => void;
  onSummonWithMana: () => void;
  equippedSpells: string[];
  hechizoEnEspera: string | null;
  onSelectSpell: (spellId: string) => void;
  onCancelSpell: () => void;
  lastPlayerMoveAction: { unitId: string; fromHex: number; toHex: number } | null;
  onUndoMove: () => void;
  onPassTurn: () => void;
  onRetire: () => void;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  isTutorialBattle?: boolean;
  isAlleyBattle?: boolean;
  isSurvivalMode: boolean;
  isGladiatorDuelMode: boolean;
  cityTimeOfDay: 0 | 1 | 2;
  battleCameraMode?: 'TACTICAL' | 'ISOMETRIC' | 'CINEMATIC';
  setBattleCameraMode?: React.Dispatch<React.SetStateAction<'TACTICAL' | 'ISOMETRIC' | 'CINEMATIC'>>;
  boardRotation?: number;
  setBoardRotation?: React.Dispatch<React.SetStateAction<number>>;
  manualHideHealthBars?: boolean;
  setManualHideHealthBars?: React.Dispatch<React.SetStateAction<boolean>>;
  creatureMode?: boolean;
  setCreatureMode?: React.Dispatch<React.SetStateAction<boolean>>;
  fichas: { J1: Record<number, number>; J2: Record<number, number> };
  onSummonBankedCrest: (lvl: number) => void;
  isLogOpen?: boolean;
  setIsLogOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  combatLog?: CombatLogEntry[];
  GRIMOIRE_SPELLS_DATA: Record<string, SpellItem>;
  onOpenGameMenu?: () => void;
  isKeyboardActive?: boolean;
}

const CREST_LEVELS = [1, 2, 3, 4, 5, 6] as const;

const BattleCameraControls = React.memo(function BattleCameraControls({
  hudPanelBlur,
  isAndroid,
  propCameraMode,
  propSetCameraMode,
  propBoardRotation,
  propSetBoardRotation,
  propManualHideHealthBars,
  propSetManualHideHealthBars,
  propCreatureMode,
  propSetCreatureMode,
}: {
  hudPanelBlur: string;
  isAndroid: boolean;
  propCameraMode?: 'TACTICAL' | 'ISOMETRIC' | 'CINEMATIC';
  propSetCameraMode?: React.Dispatch<React.SetStateAction<'TACTICAL' | 'ISOMETRIC' | 'CINEMATIC'>>;
  propBoardRotation?: number;
  propSetBoardRotation?: React.Dispatch<React.SetStateAction<number>>;
  propManualHideHealthBars?: boolean;
  propSetManualHideHealthBars?: React.Dispatch<React.SetStateAction<boolean>>;
  propCreatureMode?: boolean;
  propSetCreatureMode?: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const ctxState = useCombatCameraState();
  const ctxActions = useCombatCameraActions();

  const battleCameraMode = propCameraMode ?? ctxState.battleCameraMode;
  const boardRotation = propBoardRotation ?? ctxState.boardRotation;
  const manualHideHealthBars = propManualHideHealthBars ?? ctxState.manualHideHealthBars;
  const creatureMode = propCreatureMode ?? ctxState.creatureMode;

  const handleRotateLeft = useCallback(() => {
    gameAudio.playCrispClick();
    if (propSetBoardRotation) propSetBoardRotation((prev) => prev - Math.PI / 3);
    else ctxActions?.rotateLeft();
  }, [propSetBoardRotation, ctxActions]);

  const handleRotateRight = useCallback(() => {
    gameAudio.playCrispClick();
    if (propSetBoardRotation) propSetBoardRotation((prev) => prev + Math.PI / 3);
    else ctxActions?.rotateRight();
  }, [propSetBoardRotation, ctxActions]);

  const handleResetRotation = useCallback(() => {
    gameAudio.playCrispClick();
    if (propSetBoardRotation) propSetBoardRotation(0);
    else ctxActions?.resetRotation();
  }, [propSetBoardRotation, ctxActions]);

  const handleCycleCamera = useCallback(() => {
    gameAudio.playCrispClick();
    if (propSetCameraMode) {
      propSetCameraMode((prev) =>
        prev === 'TACTICAL' ? 'ISOMETRIC' : prev === 'ISOMETRIC' ? 'CINEMATIC' : 'TACTICAL'
      );
    } else {
      ctxActions?.cycleCameraMode();
    }
  }, [propSetCameraMode, ctxActions]);

  const handleToggleHealthBars = useCallback(() => {
    gameAudio.playCrispClick();
    if (propSetManualHideHealthBars) propSetManualHideHealthBars((prev) => !prev);
    else ctxActions?.toggleHealthBars();
  }, [propSetManualHideHealthBars, ctxActions]);

  const handleToggleCreatureMode = useCallback(() => {
    gameAudio.playCrispClick();
    if (propSetCreatureMode) propSetCreatureMode((prev) => !prev);
    else ctxActions?.toggleCreatureMode();
  }, [propSetCreatureMode, ctxActions]);

  return (
    <div className="pointer-events-auto flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={handleRotateLeft}
        className={`w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center bg-[#040b1a]/90 hover:bg-blue-950/90 text-cyan-300 border border-cyan-400/45 hover:border-cyan-300 font-bold transition transform active:scale-90 cursor-pointer shadow-lg ${hudPanelBlur}`}
        aria-label="Girar campo a la izquierda"
      >
        <span className="text-[11px] sm:text-xs md:text-sm leading-none select-none">↺</span>
      </button>

      <button
        type="button"
        onClick={handleCycleCamera}
        className={`h-6 sm:h-7 md:h-8 px-1.5 sm:px-2 md:px-2.5 rounded-lg bg-[#040b1a]/90 hover:bg-blue-950/90 text-cyan-200 border border-cyan-400/45 hover:border-cyan-300 font-serif font-black text-[9px] sm:text-[10px] shadow-[0_0_16px_rgba(6,182,212,0.22)] ${hudPanelBlur} flex items-center gap-1 transition transform active:scale-95 cursor-pointer`}
      >
        <span className="text-[11px] sm:text-xs">🎥</span>
        <span className="hidden md:inline">
          {battleCameraMode === 'TACTICAL'
            ? 'TÁCTICA'
            : battleCameraMode === 'ISOMETRIC'
            ? 'ISOMÉTRICA'
            : 'CINEMÁTICA'}
        </span>
        <span className="text-[8px] px-1 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-mono border border-cyan-400/40">
          {battleCameraMode === 'TACTICAL' ? '1x' : battleCameraMode === 'ISOMETRIC' ? '1.5x' : '2x'}
        </span>
      </button>

      <button
        type="button"
        onClick={handleRotateRight}
        className={`w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center bg-[#040b1a]/90 hover:bg-blue-950/90 text-cyan-300 border border-cyan-400/45 hover:border-cyan-300 font-bold transition transform active:scale-90 cursor-pointer shadow-lg ${hudPanelBlur}`}
        aria-label="Girar campo a la derecha"
      >
        <span className="text-[11px] sm:text-xs md:text-sm leading-none select-none">↻</span>
      </button>

      {Math.abs(boardRotation % (Math.PI * 2)) > 0.05 && (
        <button
          type="button"
          onClick={handleResetRotation}
          className={`w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center ${
            isAndroid ? 'bg-[#040b1a]/90' : 'bg-cyan-500/20 backdrop-blur-md'
          } hover:bg-cyan-500/40 text-cyan-200 border border-cyan-400 font-mono text-[8px] sm:text-[8.5px] font-black transition transform active:scale-90 cursor-pointer shadow`}
          aria-label="Restablecer rotación"
        >
          0°
        </button>
      )}

      <button
        type="button"
        onClick={handleToggleCreatureMode}
        className={`h-6 sm:h-7 md:h-8 px-1.5 sm:px-2 rounded-lg flex items-center justify-center gap-1 border font-serif font-black text-[9px] sm:text-[10px] transition transform active:scale-90 cursor-pointer shadow-lg ${hudPanelBlur} ${
          creatureMode
            ? 'bg-cyan-500/25 text-cyan-100 border-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.45)]'
            : 'bg-[#040b1a]/90 hover:bg-blue-950/90 text-cyan-300 border-cyan-400/45 hover:border-cyan-300'
        }`}
        aria-label={creatureMode ? 'Desactivar Modo Criatura (M)' : 'Activar Modo Criatura (M)'}
        aria-pressed={creatureMode}
        title="Modo Criatura (M): vista compacta de fichas para ver mejor el tablero"
      >
        <svg
          viewBox="0 0 24 24"
          className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 8L5.5 4.5L9.5 6.5" />
          <path d="M17 8L18.5 4.5L14.5 6.5" />
          <circle cx="12" cy="12" r="6" />
          <circle cx="10" cy="12" r="1" fill="currentColor" stroke="none" />
          <circle cx="14" cy="12" r="1" fill="currentColor" stroke="none" />
          <path d="M8.5 19H15.5" />
        </svg>
        <span className="hidden xl:inline tracking-wide">CRIATURA</span>
      </button>

      <button
        type="button"
        onClick={handleToggleHealthBars}
        className={`w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center border transition transform active:scale-90 cursor-pointer shadow-lg ${hudPanelBlur} ${
          manualHideHealthBars
            ? 'bg-[#040b1a]/90 text-slate-500 border-slate-700/80 hover:border-slate-500'
            : 'bg-[#040b1a]/90 text-emerald-400 border-emerald-400/60 hover:border-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
        }`}
        aria-label="Alternar visibilidad de barras de vida"
      >
        <span className="text-[11px] sm:text-xs md:text-sm leading-none select-none">
          {manualHideHealthBars ? '🩶' : '❤️'}
        </span>
      </button>
    </div>
  );
});

/**
 * Subcomponente aislado del banner superior izquierdo (objetivo/Soberano rival,
 * estadísticas inclinadas, miniaturas de fichas invocadas y previsualización de ataque).
 * Suscribe a `useCombatHoverState()` aquí para que pasar el cursor sobre el tablero
 * NO re-renderice la rueda de comandos, la lista aliada, los cajones ni los atajos de teclado.
 */
const EnemyTargetBannerAndThumbnails = React.memo(function EnemyTargetBannerAndThumbnails({
  units,
  selectedUnit,
  cellAtq,
  onSelectUnit,
  currentOpponentId,
  jugadorActivo,
  manaJ2,
  isActionLocked,
  invocacionPendiente,
  hechizoEnEspera,
  cityTimeOfDay,
  isCompactHud,
  GRIMOIRE_SPELLS_DATA,
}: {
  units: UnitData[];
  selectedUnit: UnitData | null;
  cellAtq: number[];
  onSelectUnit?: (unit: UnitData) => void;
  currentOpponentId: string;
  jugadorActivo: 1 | 2;
  manaJ2: number;
  isActionLocked: boolean;
  invocacionPendiente: boolean;
  hechizoEnEspera: string | null;
  cityTimeOfDay: 0 | 1 | 2;
  isCompactHud: boolean;
  GRIMOIRE_SPELLS_DATA: Record<string, SpellItem>;
}) {
  const { hoveredUnit } = useCombatHoverState();
  const hoverActions = useCombatHoverActions();
  const activeTurn = jugadorActivo === 1;

  const j1Master = useMemo(
    () => units.find((u) => u.dueño === 1 && u.esMaestra && u.hpActual > 0) ?? null,
    [units]
  );

  const j2Master = useMemo(
    () => units.find((u) => u.dueño === 2 && u.esMaestra) ?? null,
    [units]
  );

  const bannerTarget = useMemo(() => {
    if (hoveredUnit && hoveredUnit.dueño !== 1) return hoveredUnit;
    return j2Master;
  }, [hoveredUnit, j2Master]);

  const bannerAttackPreview = useMemo(() => {
    if (
      !bannerTarget ||
      !selectedUnit ||
      jugadorActivo !== 1 ||
      selectedUnit.yaSeMovio ||
      selectedUnit.isFrozen ||
      !(cellAtq || []).includes(bannerTarget.posicion)
    ) {
      return null;
    }
    return calculateAttackDamagePreview(selectedUnit, bannerTarget, cityTimeOfDay, 0, units);
  }, [bannerTarget, selectedUnit, jugadorActivo, cellAtq, cityTimeOfDay, units]);

  const targetAffinities = useMemo(() => {
    if (!bannerTarget) return [];
    const shields = getUnitShieldCharges(bannerTarget);
    const isTargetMaster = bannerTarget.esMaestra;
    const isFrozen = Boolean(bannerTarget.isFrozen || (bannerTarget.frozenTurns || 0) > 0);
    return [
      {
        label: 'HP',
        value: `${bannerTarget.hpActual}/${bannerTarget.hpMax}`,
        status:
          bannerTarget.hpActual <= Math.ceil(bannerTarget.hpMax * 0.35)
            ? ('down' as const)
            : ('up' as const),
      },
      {
        label: 'ATK',
        value: `${bannerTarget.daño}`,
        status: bannerTarget.daño >= 7 ? ('up' as const) : ('neutral' as const),
      },
      {
        label: 'NV',
        value: isTargetMaster ? `R${bannerTarget.nivel}` : `${bannerTarget.nivel}`,
        status: 'neutral' as const,
      },
      isTargetMaster && bannerTarget.id === j2Master?.id
        ? {
            label: 'MN',
            value: `${manaJ2}M`,
            status: manaJ2 >= 4 ? ('up' as const) : ('neutral' as const),
          }
        : {
            label: isFrozen ? 'HEL' : 'EST',
            value: isFrozen ? 'CONG' : bannerTarget.yaSeMovio ? 'DESC' : 'LISTO',
            status: isFrozen ? ('up' as const) : ('neutral' as const),
          },
      {
        label: 'ESC',
        value: shields > 0 ? `${shields}` : '0',
        status: shields > 0 ? ('up' as const) : ('down' as const),
      },
    ];
  }, [bannerTarget, j2Master, manaJ2]);

  const enemySummonedUnits = useMemo(() => {
    const summoned = units.filter((u) => u.dueño === 2 && !u.esMaestra && u.hpActual > 0);
    summoned.sort((a, b) => {
      if (Boolean(a.esAscendido) !== Boolean(b.esAscendido)) return a.esAscendido ? -1 : 1;
      return b.nivel - a.nivel || a.id.localeCompare(b.id);
    });
    return summoned;
  }, [units]);

  const canMeleeAttackEnemy = useCallback(
    (enemy: UnitData | null | undefined): boolean => {
      if (
        !enemy ||
        enemy.hpActual <= 0 ||
        enemy.dueño !== 2 ||
        jugadorActivo !== 1 ||
        isActionLocked ||
        invocacionPendiente ||
        Boolean(hechizoEnEspera) ||
        !selectedUnit ||
        selectedUnit.yaSeMovio ||
        selectedUnit.isFrozen
      ) {
        return false;
      }
      return (cellAtq || []).includes(enemy.posicion);
    },
    [jugadorActivo, isActionLocked, invocacionPendiente, hechizoEnEspera, selectedUnit, cellAtq]
  );

  const isEnemyValidSpellTarget = useCallback(
    (enemy: UnitData | null | undefined): boolean => {
      if (
        !enemy ||
        enemy.hpActual <= 0 ||
        enemy.dueño !== 2 ||
        jugadorActivo !== 1 ||
        isActionLocked ||
        invocacionPendiente ||
        !hechizoEnEspera
      ) {
        return false;
      }
      if (hechizoEnEspera === 'rayo') {
        return !j1Master || getHexDistance(j1Master.posicion, enemy.posicion) <= 3;
      }
      if (hechizoEnEspera === 'juicio') {
        if (enemy.esMaestra) return false;
        return units.some(
          (u) => u.dueño === 1 && u.hpActual > 0 && getHexDistance(u.posicion, enemy.posicion) === 1
        );
      }
      if (hechizoEnEspera === 'prision') {
        return !enemy.esMaestra;
      }
      if (hechizoEnEspera === 'transposicion' || hechizoEnEspera === 'ira_ra') {
        return true;
      }
      return false;
    },
    [jugadorActivo, isActionLocked, invocacionPendiente, hechizoEnEspera, j1Master, units]
  );

  const isJ2MasterAttackable = useMemo(
    () => canMeleeAttackEnemy(j2Master),
    [canMeleeAttackEnemy, j2Master]
  );

  const isJ2MasterSpellTarget = useMemo(
    () => isEnemyValidSpellTarget(j2Master),
    [isEnemyValidSpellTarget, j2Master]
  );

  const j2MasterAttackPreview = useMemo(() => {
    if (!isJ2MasterAttackable || !j2Master || !selectedUnit) return null;
    return calculateAttackDamagePreview(selectedUnit, j2Master, cityTimeOfDay, 0, units);
  }, [isJ2MasterAttackable, j2Master, selectedUnit, cityTimeOfDay, units]);

  const enemySummonPreviews = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateAttackDamagePreview>>();
    if (!selectedUnit || jugadorActivo !== 1 || isActionLocked || invocacionPendiente || hechizoEnEspera) {
      return map;
    }
    if (selectedUnit.yaSeMovio || selectedUnit.isFrozen) return map;
    const atkSet = new Set(cellAtq || []);
    enemySummonedUnits.forEach((enemy) => {
      if (atkSet.has(enemy.posicion)) {
        map.set(
          enemy.id,
          calculateAttackDamagePreview(selectedUnit, enemy, cityTimeOfDay, 0, units)
        );
      }
    });
    return map;
  }, [
    enemySummonedUnits,
    selectedUnit,
    jugadorActivo,
    isActionLocked,
    invocacionPendiente,
    hechizoEnEspera,
    cellAtq,
    cityTimeOfDay,
    units,
  ]);

  return (
    <div
      className="absolute top-2 left-2 sm:top-3 sm:left-4 z-20 flex flex-col items-start"
      style={{ maxWidth: 'min(420px, 50vw)' }}
    >
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse' && j2Master && !hoveredUnit) {
            hoverActions?.setHoveredUnit(j2Master);
          }
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse' && j2Master) {
            hoverActions?.setHoveredUnit((prev) => (prev?.id === j2Master.id ? null : prev));
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!j2Master || j2Master.hpActual <= 0) return;
          if (hechizoEnEspera && activeTurn && !isActionLocked && !invocacionPendiente) {
            hoverActions?.setHoveredUnit(null);
            onSelectUnit?.(j2Master);
            return;
          }
          if (isJ2MasterAttackable) {
            hoverActions?.setHoveredUnit(null);
            onSelectUnit?.(j2Master);
            return;
          }
          gameAudio.playCrispClick();
          hoverActions?.setHoveredUnit((prev) => (prev?.id === j2Master.id ? null : j2Master));
        }}
        className={`pointer-events-auto cursor-pointer bg-gradient-to-r from-[#990000] via-[#DC2626] to-[#7F1D1D] text-white px-3.5 sm:px-6 md:px-7 py-0.5 sm:py-1 shadow-[0_4px_22px_rgba(220,38,38,0.55)] border-t-2 flex items-center justify-center gap-1.5 min-w-[140px] sm:min-w-[210px] md:min-w-[270px] max-w-full transition-all active:scale-[0.98] ${
          isJ2MasterAttackable
            ? 'border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.65)]'
            : isJ2MasterSpellTarget
            ? 'border-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.6)]'
            : 'border-red-400 hover:brightness-110'
        }`}
        style={{ clipPath: 'polygon(4% 0, 96% 0, 100% 100%, 0% 100%)' }}
        aria-label={
          isJ2MasterAttackable
            ? `Atacar a ${j2Master?.nombre || 'Soberano Rival'}`
            : `Ver estadísticas de ${bannerTarget?.nombre || 'Soberano Rival'}`
        }
      >
        <h2 className="text-[11px] sm:text-sm md:text-lg font-black font-serif tracking-wide text-center drop-shadow uppercase truncate">
          {bannerTarget?.nombre || 'SOBERANO RIVAL'}
        </h2>
        {isJ2MasterAttackable && j2MasterAttackPreview && (
          <span className="text-[8.5px] sm:text-[10px] px-1.5 py-0.2 rounded bg-amber-400 text-slate-950 font-mono font-black shrink-0 animate-pulse shadow">
            {j2MasterAttackPreview.willFall
              ? '💀'
              : `⚔️-${j2MasterAttackPreview.totalEstimatedDamage}`}
          </span>
        )}
        {isJ2MasterSpellTarget && hechizoEnEspera && (
          <span className="text-[9px] sm:text-[10px] px-1.5 py-0.2 rounded bg-cyan-300 text-slate-950 font-mono font-black shrink-0 animate-pulse shadow">
            {GRIMOIRE_SPELLS_DATA[hechizoEnEspera]?.icon || '✨'}
          </span>
        )}
        {jugadorActivo === 2 && (
          <span className="text-[8px] sm:text-[9.5px] px-1.5 py-0.2 rounded bg-black/50 text-amber-200 font-mono font-bold border border-red-300/60 shrink-0 animate-pulse">
            TURNO RIVAL
          </span>
        )}
      </button>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3.5 mt-1 pl-2 sm:pl-3.5 bg-[#020617]/70 pr-2.5 py-0.5 rounded-r-lg border-l-2 border-red-400/80">
        {targetAffinities.map((stat) => (
          <div key={stat.label} className="flex items-center gap-0.5 sm:gap-1 -skew-x-12">
            <span
              className={`text-[10px] sm:text-xs md:text-sm font-black ${
                stat.status === 'up'
                  ? 'text-cyan-400 drop-shadow-[0_0_6px_rgba(34,211,238,0.8)]'
                  : stat.status === 'down'
                  ? 'text-rose-300'
                  : 'text-slate-400'
              }`}
            >
              {stat.label}
            </span>
            <span className="text-[9px] sm:text-[11px] font-extrabold text-white tracking-tighter">
              {stat.value}
            </span>
          </div>
        ))}
      </div>

      {enemySummonedUnits.length > 0 && (
        <div
          className="pointer-events-auto mt-1.5 pl-1 flex items-center gap-1 sm:gap-1.5 max-w-full overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {enemySummonedUnits.map((enemy) => {
            const hpPct = Math.max(
              0,
              Math.min(100, (enemy.hpActual / Math.max(1, enemy.hpMax)) * 100)
            );
            const portraitUrls = getCombatUnitPortraitUrls(enemy, currentOpponentId);
            const cacheKey = getCombatUnitPortraitCacheKey(enemy, currentOpponentId);
            const isInspected = hoveredUnit?.id === enemy.id;
            const attackPreview = enemySummonPreviews.get(enemy.id) ?? null;
            const isAttackable = Boolean(attackPreview);
            const isSpellTarget = isEnemyValidSpellTarget(enemy);
            const shields = getUnitShieldCharges(enemy);
            const hasOrbs = (enemy.equippedOrbs || enemy.orbs || []).length > 0;
            const isFrozen = Boolean(enemy.isFrozen || (enemy.frozenTurns || 0) > 0);
            const thumbW = isCompactHud ? 46 : 56;
            const thumbH = isCompactHud ? 52 : 62;

            return (
              <button
                key={enemy.id}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') {
                    hoverActions?.setHoveredUnit(enemy);
                  }
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'mouse') {
                    hoverActions?.setHoveredUnit((prev) =>
                      prev?.id === enemy.id ? null : prev
                    );
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (hechizoEnEspera && activeTurn && !isActionLocked && !invocacionPendiente) {
                    hoverActions?.setHoveredUnit(null);
                    onSelectUnit?.(enemy);
                    return;
                  }
                  if (isAttackable) {
                    hoverActions?.setHoveredUnit(null);
                    onSelectUnit?.(enemy);
                    return;
                  }
                  gameAudio.playCrispClick();
                  hoverActions?.setHoveredUnit((prev) =>
                    prev?.id === enemy.id ? null : enemy
                  );
                }}
                className={`relative shrink-0 rounded-lg overflow-hidden border-2 transition-all duration-150 cursor-pointer active:scale-95 bg-[#12060c]/95 shadow-lg ${
                  isAttackable
                    ? 'border-amber-300 ring-2 ring-rose-500/90 shadow-[0_0_16px_rgba(244,63,94,0.85)] hover:scale-105'
                    : isSpellTarget
                    ? 'border-cyan-300 ring-2 ring-cyan-400/80 shadow-[0_0_14px_rgba(34,211,238,0.75)] hover:scale-105'
                    : isInspected
                    ? 'border-white ring-2 ring-rose-400/90 scale-105 shadow-[0_0_14px_rgba(244,63,94,0.7)]'
                    : enemy.esAscendido
                    ? 'border-purple-400/85 hover:border-purple-200 hover:scale-105'
                    : 'border-rose-500/70 hover:border-rose-300 hover:scale-105'
                }`}
                style={{ width: thumbW, height: thumbH }}
                aria-label={
                  isAttackable
                    ? `Atacar a ${enemy.nombre} (${enemy.hpActual}/${enemy.hpMax} HP, ${enemy.daño} ATK)`
                    : isSpellTarget
                    ? `Lanzar hechizo sobre ${enemy.nombre}`
                    : `Ver estadísticas de ${enemy.nombre} (${enemy.hpActual}/${enemy.hpMax} HP, ${enemy.daño} ATK)`
                }
                title={`${enemy.nombre} • HP ${enemy.hpActual}/${enemy.hpMax} • ATK ${enemy.daño}${
                  isAttackable ? ' • Clic para atacar' : ' • Clic para ver estadísticas'
                }`}
              >
                <CachedImage
                  cacheKey={cacheKey}
                  candidateUrls={portraitUrls}
                  alt={enemy.nombre}
                  className="w-full h-full object-cover object-top scale-105"
                  fallbackPlaceholder={
                    <span className="text-sm flex items-center justify-center h-full text-rose-200">
                      {enemy.esAscendido ? '⚡' : '🛡️'}
                    </span>
                  }
                />

                <div className="absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-black/95 via-black/75 to-transparent pointer-events-none" />

                {isAttackable && attackPreview ? (
                  <span className="absolute top-0.5 left-0.5 z-10 px-1 py-0.2 rounded bg-gradient-to-r from-rose-600 to-amber-500 text-white font-mono font-black text-[8px] sm:text-[8.5px] leading-none shadow-[0_0_8px_rgba(244,63,94,0.9)] animate-pulse pointer-events-none">
                    {attackPreview.willFall ? '💀' : `⚔️-${attackPreview.totalEstimatedDamage}`}
                  </span>
                ) : isSpellTarget && hechizoEnEspera ? (
                  <span className="absolute top-0.5 left-0.5 z-10 px-1 py-0.2 rounded bg-cyan-400 text-slate-950 font-mono font-black text-[8.5px] leading-none shadow animate-pulse pointer-events-none">
                    {GRIMOIRE_SPELLS_DATA[hechizoEnEspera]?.icon || '✨'}
                  </span>
                ) : isFrozen ? (
                  <span className="absolute top-0.5 left-0.5 z-10 px-0.5 rounded bg-sky-950/90 border border-sky-400/70 text-[8px] leading-none pointer-events-none">
                    ❄️
                  </span>
                ) : shields > 0 ? (
                  <span className="absolute top-0.5 left-0.5 z-10 px-0.5 rounded bg-emerald-950/90 border border-emerald-400/70 text-[8px] text-emerald-200 font-mono font-bold leading-none pointer-events-none">
                    🛡️{shields > 1 ? shields : ''}
                  </span>
                ) : (enemy.bonusDamageNextTurn || 0) > 0 ? (
                  <span className="absolute top-0.5 left-0.5 z-10 px-0.5 rounded bg-orange-950/90 border border-orange-400/70 text-[8px] leading-none pointer-events-none">
                    🔥
                  </span>
                ) : null}

                <span
                  className={`absolute top-0.5 right-0.5 z-10 px-1 py-0.2 rounded font-mono font-black text-[7.5px] sm:text-[8px] leading-none border pointer-events-none ${
                    enemy.esAscendido
                      ? 'bg-purple-950/90 text-purple-200 border-purple-400/70'
                      : 'bg-black/80 text-rose-200 border-rose-500/45'
                  }`}
                >
                  {enemy.esAscendido ? 'T' : `L${enemy.nivel}`}
                  {hasOrbs ? '•' : ''}
                </span>

                <div className="absolute inset-x-0.5 bottom-0.5 z-10 flex flex-col gap-0.5 pointer-events-none">
                  <div className="flex items-center justify-between px-0.5 leading-none font-mono font-black drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                    <span
                      className={`text-[8.5px] sm:text-[9.5px] tracking-tighter ${
                        enemy.hpActual <= Math.ceil(enemy.hpMax * 0.35)
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {enemy.hpActual}
                    </span>
                    <span className="text-[8px] sm:text-[9px] text-rose-300 tracking-tighter">
                      A{enemy.daño}
                    </span>
                  </div>
                  <div className="w-full h-[3px] rounded-full bg-slate-950/95 border border-rose-950/80 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-rose-600 to-red-400 transition-all duration-300"
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {bannerAttackPreview && bannerTarget && (
        <div className="mt-1 ml-1.5 sm:ml-3 px-2.5 py-0.5 bg-rose-950/90 border border-rose-400/85 text-white shadow-[0_0_18px_rgba(244,63,94,0.45)] -skew-x-12 animate-pulse">
          <div className="skew-x-12 flex items-center gap-1.5 text-[9.5px] sm:text-xs font-bold">
            <span className="text-rose-300 font-serif font-black">⚔️ ATAQUE:</span>
            <span className="text-amber-300 font-mono">
              -{bannerAttackPreview.totalEstimatedDamage} HP
            </span>
            <span className="text-slate-300">→</span>
            <span
              className={
                bannerAttackPreview.willFall
                  ? 'text-red-400 font-black'
                  : bannerAttackPreview.resurrectionKind
                  ? 'text-orange-300 font-black'
                  : 'text-emerald-300 font-black'
              }
            >
              {bannerAttackPreview.resurrectionKind === 'PHOENIX'
                ? '10 HP (RENACE 🔥)'
                : bannerAttackPreview.resurrectionKind === 'SHADOW_ORB'
                ? '1 HP (RENACE 🌑)'
                : `${bannerAttackPreview.remainingHp} HP${
                    bannerAttackPreview.willFall ? ' (CAERÁ)' : ''
                  }`}
            </span>
          </div>
        </div>
      )}
    </div>
  );
});

const BattleHudInner = ({
  units,
  selectedUnitId = null,
  selectedUnit = null,
  cellAtq = [],
  onSelectUnit,
  currentOpponentId = 'default',
  jugadorActivo,
  mana,
  playerName,
  dadosLanzados,
  rollingDiceAnimation,
  isActionLocked = false,
  onRollDice,
  invocacionPendiente,
  nivelPendiente = 0,
  esTransmutacionDirecta,
  isBankedSummonPending = false,
  onBankCrest,
  onCancelInvocation,
  onSummonWithMana,
  equippedSpells,
  hechizoEnEspera,
  onSelectSpell,
  onCancelSpell,
  lastPlayerMoveAction,
  onUndoMove,
  onPassTurn,
  onRetire,
  campaignPhase,
  isTutorialBattle = false,
  isAlleyBattle = false,
  isSurvivalMode,
  isGladiatorDuelMode,
  cityTimeOfDay,
  battleCameraMode,
  setBattleCameraMode,
  boardRotation,
  setBoardRotation,
  manualHideHealthBars,
  setManualHideHealthBars,
  creatureMode: propCreatureMode,
  setCreatureMode: propSetCreatureMode,
  fichas,
  onSummonBankedCrest,
  isLogOpen: propIsLogOpen,
  setIsLogOpen: propSetIsLogOpen,
  combatLog: propCombatLog,
  GRIMOIRE_SPELLS_DATA,
  onOpenGameMenu,
  isKeyboardActive = true,
}: BattleHudProps) => {
    const isRetireLocked =
      !isTutorialBattle &&
      !isAlleyBattle &&
      campaignPhase === 'TOURNAMENT' &&
      !isSurvivalMode &&
      !isGladiatorDuelMode;
    const isAndroid = isAndroidDevice();
    const hudPanelBlur = isAndroid ? '' : 'backdrop-blur-md';

    const ctxLog = useBattleLog();
    const { setIsLogOpen: ctxSetIsLogOpen } = useBattleFeedbackActions();
    const ctxCameraState = useCombatCameraState();
    const ctxCameraActions = useCombatCameraActions();
    const isCreatureModeActive = propCreatureMode ?? ctxCameraState.creatureMode;
    const hoverActions = useCombatHoverActions();
    const hudPrefs = useCombatHudPrefs();
    const { isHudLayoutEditorOpen, setIsHudLayoutEditorOpen } = useCombatHudEditor();
    const { setActiveHudDrawer } = useCombatHudDrawer();

    const isLogOpen = propIsLogOpen ?? ctxLog.isLogOpen;
    const combatLog = propCombatLog ?? ctxLog.combatLog;
    const setIsLogOpen = propSetIsLogOpen ?? ctxSetIsLogOpen;

    const [activeRadialDrawer, setActiveRadialDrawer] = useState<'none' | 'grimoire' | 'crests'>(
      'none'
    );
    const [inspectedSpellId, setInspectedSpellId] = useState<string | null>(null);
    const [isWeatherInfoOpen, setIsWeatherInfoOpen] = useState(false);
    const weatherInfoContainerRef = useRef<HTMLDivElement>(null);
    const [hudEditorTarget, setHudEditorTarget] = useState<HudEditorTarget>('wheel');
    const dragStateRef = useRef<{
      target: HudEditorTarget;
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startLeftPx: number;
      startBottomPx: number;
    } | null>(null);

    useEffect(() => {
      if (hechizoEnEspera) {
        setInspectedSpellId(null);
        setActiveRadialDrawer('none');
      }
    }, [hechizoEnEspera]);

    useEffect(() => {
      if (jugadorActivo !== 1 || invocacionPendiente) {
        setActiveRadialDrawer('none');
      }
    }, [jugadorActivo, invocacionPendiente]);

    useEffect(() => {
      if (isHudLayoutEditorOpen) {
        setActiveRadialDrawer('none');
        setIsLogOpen(false);
        setIsWeatherInfoOpen(false);
        setHudEditorTarget('wheel');
      }
    }, [isHudLayoutEditorOpen, setIsLogOpen]);

    useEffect(() => {
      if (!isWeatherInfoOpen) return;
      const handleOutsidePointerDown = (e: PointerEvent) => {
        const container = weatherInfoContainerRef.current;
        if (container && e.target instanceof Node && container.contains(e.target)) {
          return;
        }
        setIsWeatherInfoOpen(false);
      };
      window.addEventListener('pointerdown', handleOutsidePointerDown, true);
      return () => window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    }, [isWeatherInfoOpen]);

    const currentHudDrawer: ActiveCombatHudDrawer = hechizoEnEspera
      ? 'spell_aim'
      : jugadorActivo === 1 && activeRadialDrawer !== 'none'
      ? activeRadialDrawer
      : isLogOpen
      ? 'log'
      : 'none';

    useEffect(() => {
      setActiveHudDrawer(currentHudDrawer);
    }, [currentHudDrawer, setActiveHudDrawer]);

    useEffect(() => {
      return () => {
        setActiveHudDrawer('none');
      };
    }, [setActiveHudDrawer]);

    const isOutnumbered = useMemo(() => {
      let playerUnitsCount = 0;
      let enemyUnitsCount = 0;
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (u.esMaestra || u.hpActual <= 0) continue;
        if (u.dueño === 1) playerUnitsCount++;
        else if (u.dueño === 2) enemyUnitsCount++;
      }
      return enemyUnitsCount > playerUnitsCount;
    }, [units]);

    const totalBankedCount = useMemo(
      () => CREST_LEVELS.reduce((acc, lvl) => acc + (fichas.J1[lvl] || 0), 0),
      [fichas.J1]
    );

    const inspectedSpell = useMemo(
      () => (inspectedSpellId ? GRIMOIRE_SPELLS_DATA[inspectedSpellId] ?? null : null),
      [inspectedSpellId, GRIMOIRE_SPELLS_DATA]
    );

    // Lista derecha de unidades del jugador (Soberano primero + criaturas desplegadas)
    const playerPartyMembers = useMemo(() => {
      const myUnits = units.filter((u) => u.dueño === 1);
      myUnits.sort((a, b) => {
        if (a.esMaestra !== b.esMaestra) return a.esMaestra ? -1 : 1;
        return b.nivel - a.nivel || b.hpActual - a.hpActual;
      });
      return myUnits;
    }, [units]);

    const hudLayout = useCombatHudLayout(playerPartyMembers.length);

    const spaceRightOfWheel =
      hudLayout.vw -
      (hudLayout.wheelLeftPx + hudLayout.wheelVisualWidth + hudLayout.rightRailWidth + 24);
    const spaceLeftOfWheel = hudLayout.wheelLeftPx - 20;
    const drawerFitsRight = spaceRightOfWheel >= 208;
    const drawerFitsLeft = !drawerFitsRight && spaceLeftOfWheel >= 208;
    const drawerWidthPx = drawerFitsRight
      ? Math.min(256, Math.max(204, spaceRightOfWheel - 8))
      : drawerFitsLeft
      ? Math.min(256, Math.max(204, spaceLeftOfWheel - 8))
      : Math.min(264, Math.max(200, hudLayout.vw - 28));
    const drawerStackLeftPx = Math.max(
      12,
      Math.min(hudLayout.wheelLeftPx, hudLayout.vw - drawerWidthPx - 12)
    );
    const shortcutsEstWidth = hudLayout.vw < 640 ? 235 : 300;
    const spaceRightOfShortcuts =
      hudLayout.vw - (hudLayout.shortcutsLeftPx + shortcutsEstWidth) - 20;
    const spaceLeftOfShortcuts = hudLayout.shortcutsLeftPx - 20;
    const spellAimPosStyle: React.CSSProperties =
      hudLayout.shortcutsLeftPx < hudLayout.vw * 0.45 && spaceRightOfShortcuts >= 215
        ? {
            right: 10,
            bottom: 4,
            maxWidth: Math.min(390, spaceRightOfShortcuts),
          }
        : hudLayout.shortcutsLeftPx >= hudLayout.vw * 0.45 && spaceLeftOfShortcuts >= 215
        ? {
            left: 10,
            bottom: 4,
            maxWidth: Math.min(390, spaceLeftOfShortcuts),
          }
        : {
            left: '50%',
            transform: 'translateX(-50%)',
            bottom: hudLayout.bottomBarHeight + 6,
            maxWidth: Math.max(220, hudLayout.vw - 16),
          };

    const spaceAboveWheel =
      hudLayout.vh - hudLayout.topSafePx - (hudLayout.wheelBottomPx + hudLayout.wheelVisualHeight) - 14;
    const drawerPosStyle: React.CSSProperties = drawerFitsRight
      ? {
          left: hudLayout.wheelLeftPx + hudLayout.wheelVisualWidth + 12,
          bottom: Math.min(hudLayout.wheelBottomPx, Math.max(hudLayout.bottomBarHeight + 10, 14)),
          width: drawerWidthPx,
          maxHeight: Math.max(150, hudLayout.vh - hudLayout.topSafePx - hudLayout.bottomBarHeight - 18),
        }
      : drawerFitsLeft
      ? {
          left: Math.max(12, hudLayout.wheelLeftPx - drawerWidthPx - 12),
          bottom: Math.min(hudLayout.wheelBottomPx, Math.max(hudLayout.bottomBarHeight + 10, 14)),
          width: drawerWidthPx,
          maxHeight: Math.max(150, hudLayout.vh - hudLayout.topSafePx - hudLayout.bottomBarHeight - 18),
        }
      : spaceAboveWheel >= 135
      ? {
          left: drawerStackLeftPx,
          bottom: hudLayout.wheelBottomPx + hudLayout.wheelVisualHeight + 8,
          width: drawerWidthPx,
          maxHeight: Math.max(135, spaceAboveWheel),
        }
      : {
          left: drawerStackLeftPx,
          top: hudLayout.topSafePx + 6,
          width: drawerWidthPx,
          maxHeight: Math.max(135, hudLayout.vh - hudLayout.topSafePx - hudLayout.bottomBarHeight - 16),
        };

    const handleBankCrestClick = useCallback(() => {
      if (isActionLocked) return;
      onBankCrest();
    }, [isActionLocked, onBankCrest]);

    const handleCancelInvocationClick = useCallback(() => {
      if (isActionLocked) return;
      onCancelInvocation();
    }, [isActionLocked, onCancelInvocation]);

    const handleSummonWithManaClick = useCallback(() => {
      if (isActionLocked) return;
      onSummonWithMana();
    }, [isActionLocked, onSummonWithMana]);

    const handleUndoMoveClick = useCallback(() => {
      if (isActionLocked) return;
      onUndoMove();
    }, [isActionLocked, onUndoMove]);

    const handleCloseInspectedSpell = useCallback(() => {
      setInspectedSpellId(null);
    }, []);

    const handleToggleGrimoireDrawer = useCallback(() => {
      gameAudio.playCrispClick();
      if (hechizoEnEspera) {
        onCancelSpell();
        return;
      }
      setIsLogOpen(false);
      setActiveRadialDrawer((prev) => (prev === 'grimoire' ? 'none' : 'grimoire'));
    }, [hechizoEnEspera, onCancelSpell, setIsLogOpen]);

    const handleToggleCrestsDrawer = useCallback(() => {
      if (hechizoEnEspera) {
        gameAudio.playErrorBuzz();
        return;
      }
      gameAudio.playCrispClick();
      setIsLogOpen(false);
      setActiveRadialDrawer((prev) => (prev === 'crests' ? 'none' : 'crests'));
    }, [hechizoEnEspera, setIsLogOpen]);

    const handleToggleLog = useCallback(() => {
      gameAudio.playCrispClick();
      setActiveRadialDrawer('none');
      setIsLogOpen((prev) => !prev);
    }, [setIsLogOpen]);

    const handleQuickCameraCycle = useCallback(() => {
      gameAudio.playCrispClick();
      if (setBattleCameraMode) {
        setBattleCameraMode((prev) =>
          prev === 'TACTICAL' ? 'ISOMETRIC' : prev === 'ISOMETRIC' ? 'CINEMATIC' : 'TACTICAL'
        );
      } else {
        ctxCameraActions?.cycleCameraMode();
      }
    }, [setBattleCameraMode, ctxCameraActions]);

    const handleRotateBoardLeft = useCallback(() => {
      gameAudio.playCrispClick();
      if (setBoardRotation) setBoardRotation((prev) => prev - Math.PI / 3);
      else ctxCameraActions?.rotateLeft();
    }, [setBoardRotation, ctxCameraActions]);

    const handleRotateBoardRight = useCallback(() => {
      gameAudio.playCrispClick();
      if (setBoardRotation) setBoardRotation((prev) => prev + Math.PI / 3);
      else ctxCameraActions?.rotateRight();
    }, [setBoardRotation, ctxCameraActions]);

    const handleToggleHealthBarsShortcut = useCallback(() => {
      gameAudio.playCrispClick();
      if (setManualHideHealthBars) setManualHideHealthBars((prev) => !prev);
      else ctxCameraActions?.toggleHealthBars();
    }, [setManualHideHealthBars, ctxCameraActions]);

    const handleToggleCreatureModeShortcut = useCallback(() => {
      gameAudio.playCrispClick();
      if (propSetCreatureMode) propSetCreatureMode((prev) => !prev);
      else ctxCameraActions?.toggleCreatureMode();
    }, [propSetCreatureMode, ctxCameraActions]);

    const activeTurn = jugadorActivo === 1;

    const handleHudDragStart = useCallback(
      (target: HudEditorTarget, e: React.PointerEvent<HTMLDivElement>) => {
        if (!isHudLayoutEditorOpen) return;
        e.preventDefault();
        e.stopPropagation();
        setHudEditorTarget(target);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch (_) {}
        dragStateRef.current = {
          target,
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startLeftPx:
            target === 'wheel' ? hudLayout.wheelLeftPx : hudLayout.shortcutsLeftPx,
          startBottomPx:
            target === 'wheel' ? hudLayout.wheelBottomPx : hudLayout.shortcutsBottomPx,
        };
      },
      [
        isHudLayoutEditorOpen,
        hudLayout.wheelLeftPx,
        hudLayout.wheelBottomPx,
        hudLayout.shortcutsLeftPx,
        hudLayout.shortcutsBottomPx,
      ]
    );

    const handleHudDragMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragStateRef.current;
        if (!drag || !isHudLayoutEditorOpen || drag.pointerId !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        const dx = e.clientX - drag.startClientX;
        const dy = e.clientY - drag.startClientY;

        if (drag.target === 'wheel') {
          const nextLeft = Math.max(
            hudLayout.wheelMinLeftPx,
            Math.min(hudLayout.wheelMaxLeftPx, drag.startLeftPx + dx)
          );
          const nextBottom = Math.max(
            hudLayout.wheelMinBottomPx,
            Math.min(hudLayout.wheelMaxBottomPx, drag.startBottomPx - dy)
          );
          const spanX = Math.max(1, hudLayout.wheelMaxLeftPx - hudLayout.wheelMinLeftPx);
          const spanY = Math.max(1, hudLayout.wheelMaxBottomPx - hudLayout.wheelMinBottomPx);
          updateCombatHudPrefs({
            wheelAnchor: {
              leftRatio: Math.max(0, Math.min(1, (nextLeft - hudLayout.wheelMinLeftPx) / spanX)),
              bottomRatio: Math.max(
                0,
                Math.min(1, (nextBottom - hudLayout.wheelMinBottomPx) / spanY)
              ),
            },
          });
        } else {
          const nextLeft = Math.max(
            hudLayout.shortcutsMinLeftPx,
            Math.min(hudLayout.shortcutsMaxLeftPx, drag.startLeftPx + dx)
          );
          const nextBottom = Math.max(
            hudLayout.shortcutsMinBottomPx,
            Math.min(hudLayout.shortcutsMaxBottomPx, drag.startBottomPx - dy)
          );
          const spanX = Math.max(1, hudLayout.shortcutsMaxLeftPx - hudLayout.shortcutsMinLeftPx);
          const spanY = Math.max(
            1,
            hudLayout.shortcutsMaxBottomPx - hudLayout.shortcutsMinBottomPx
          );
          updateCombatHudPrefs({
            shortcutsAnchor: {
              leftRatio: Math.max(
                0,
                Math.min(1, (nextLeft - hudLayout.shortcutsMinLeftPx) / spanX)
              ),
              bottomRatio: Math.max(
                0,
                Math.min(1, (nextBottom - hudLayout.shortcutsMinBottomPx) / spanY)
              ),
            },
          });
        }
      },
      [isHudLayoutEditorOpen, hudLayout]
    );

    const handleHudDragEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch (_) {}
      dragStateRef.current = null;
    }, []);

    useEscapeLayer({
      enabled:
        isKeyboardActive &&
        (isHudLayoutEditorOpen ||
          isWeatherInfoOpen ||
          activeRadialDrawer !== 'none' ||
          isLogOpen ||
          Boolean(inspectedSpellId)),
      priority: ESCAPE_PRIORITY.HUD_OVERLAY,
      onEscape: (_e, control) => {
        control.consume();
        gameAudio.playCrispClick();
        if (isHudLayoutEditorOpen) {
          setIsHudLayoutEditorOpen(false);
          return;
        }
        if (isWeatherInfoOpen) {
          setIsWeatherInfoOpen(false);
          return;
        }
        if (inspectedSpellId) {
          setInspectedSpellId(null);
          return;
        }
        if (activeRadialDrawer !== 'none') {
          setActiveRadialDrawer('none');
          return;
        }
        if (isLogOpen) {
          setIsLogOpen(false);
        }
      },
    });

    useEffect(() => {
      if (!isKeyboardActive) return;

      const handleBattleKeyDown = (e: KeyboardEvent) => {
        if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
        if (hasActiveEscapeLayerAtLeast(ESCAPE_PRIORITY.COMBAT_MODAL)) return;

        const targetEl =
          (e.target as HTMLElement | null) || (document.activeElement as HTMLElement | null);
        if (
          targetEl &&
          targetEl.closest('input, textarea, select, [contenteditable="true"]')
        ) {
          return;
        }

        const key = e.key.toLowerCase();

        // Atajos globales de HUD disponibles en todo momento durante el combate
        if (key === 'h') {
          e.preventDefault();
          handleToggleLog();
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          handleQuickCameraCycle();
          return;
        }
        if (key === 'q' || key === 'r') {
          e.preventDefault();
          handleRotateBoardLeft();
          return;
        }
        if (key === 'e' || key === 't') {
          e.preventDefault();
          handleRotateBoardRight();
          return;
        }
        if (key === 'v') {
          e.preventDefault();
          handleToggleHealthBarsShortcut();
          return;
        }
        if (key === 'm') {
          e.preventDefault();
          handleToggleCreatureModeShortcut();
          return;
        }

        if (!activeTurn) return;

        // Evitar que Espacio/Enter re-dispare un botón que quedó enfocado por clic previo
        const focusedButton = targetEl?.closest('button') as HTMLButtonElement | null;

        if (key === 'a') {
          e.preventDefault();
          if (
            !dadosLanzados &&
            !rollingDiceAnimation &&
            !isActionLocked &&
            !invocacionPendiente &&
            !hechizoEnEspera
          ) {
            onRollDice();
          }
          return;
        }

        if (key === 'b' || e.key === ' ') {
          e.preventDefault();
          if (focusedButton && typeof focusedButton.blur === 'function') {
            focusedButton.blur();
          }
          if (!isActionLocked) {
            onPassTurn();
          }
          return;
        }

        if (key === 'y') {
          e.preventDefault();
          handleToggleGrimoireDrawer();
          return;
        }

        if (key === 'x') {
          e.preventDefault();
          if (lastPlayerMoveAction) {
            handleUndoMoveClick();
          } else if (!hechizoEnEspera) {
            handleToggleCrestsDrawer();
          }
          return;
        }

        if (key === 'z' || e.key === 'Backspace') {
          if (lastPlayerMoveAction) {
            e.preventDefault();
            handleUndoMoveClick();
          }
          return;
        }

        if (key === 'f') {
          e.preventDefault();
          if (invocacionPendiente && !esTransmutacionDirecta && !isBankedSummonPending) {
            handleBankCrestClick();
          } else if (invocacionPendiente && (esTransmutacionDirecta || isBankedSummonPending)) {
            handleCancelInvocationClick();
          } else if (!invocacionPendiente && !hechizoEnEspera && mana.J1 >= 4 && isOutnumbered) {
            handleSummonWithManaClick();
          }
          return;
        }

        if (e.key === 'Tab') {
          const readyUnits = playerPartyMembers.filter(
            (u) => u.hpActual > 0 && !u.yaSeMovio && !u.isFrozen
          );
          if (readyUnits.length > 0 && !isActionLocked && !invocacionPendiente && !hechizoEnEspera) {
            e.preventDefault();
            const currentIdx = readyUnits.findIndex((u) => u.id === selectedUnitId);
            const nextUnit = readyUnits[(currentIdx + 1) % readyUnits.length];
            if (nextUnit) {
              onSelectUnit?.(nextUnit);
            }
          }
          return;
        }

        // Teclas numéricas 1-6 para seleccionar hechizo o ficha en reserva cuando el submenú está abierto
        if (/^[1-6]$/.test(key)) {
          const num = parseInt(key, 10);
          if (activeRadialDrawer === 'grimoire' && !hechizoEnEspera && !invocacionPendiente && !isActionLocked) {
            const spellId = equippedSpells[num - 1];
            const spell = spellId ? GRIMOIRE_SPELLS_DATA[spellId] : undefined;
            if (spell && mana.J1 >= spell.cost) {
              e.preventDefault();
              setInspectedSpellId(null);
              setActiveRadialDrawer('none');
              onSelectSpell(spell.id);
            }
          } else if (activeRadialDrawer === 'crests' && !invocacionPendiente && !isActionLocked) {
            const count = fichas.J1[num] || 0;
            if (count > 0) {
              e.preventDefault();
              setActiveRadialDrawer('none');
              onSummonBankedCrest(num);
            }
          }
        }
      };

      window.addEventListener('keydown', handleBattleKeyDown);
      return () => window.removeEventListener('keydown', handleBattleKeyDown);
    }, [
      isKeyboardActive,
      activeTurn,
      dadosLanzados,
      rollingDiceAnimation,
      isActionLocked,
      invocacionPendiente,
      esTransmutacionDirecta,
      isBankedSummonPending,
      mana.J1,
      isOutnumbered,
      lastPlayerMoveAction,
      activeRadialDrawer,
      hechizoEnEspera,
      equippedSpells,
      GRIMOIRE_SPELLS_DATA,
      fichas.J1,
      playerPartyMembers,
      selectedUnitId,
      onRollDice,
      onPassTurn,
      onSelectSpell,
      onSummonBankedCrest,
      onSelectUnit,
      handleToggleLog,
      handleQuickCameraCycle,
      handleToggleGrimoireDrawer,
      handleToggleCrestsDrawer,
      handleUndoMoveClick,
      handleBankCrestClick,
      handleCancelInvocationClick,
      handleSummonWithManaClick,
      handleRotateBoardLeft,
      handleRotateBoardRight,
      handleToggleHealthBarsShortcut,
      handleToggleCreatureModeShortcut,
    ]);

    const currentWeatherVariant = getTimeOfDayVariant(cityTimeOfDay);
    const isListStyle = hudPrefs.wheelStyle === 'LIST';
    const radialGapClass =
      hudPrefs.buttonGapLevel === 2
        ? 'gap-4'
        : hudPrefs.buttonGapLevel === 0
        ? 'gap-2.5'
        : 'gap-3';
    const listGapClass =
      hudPrefs.buttonGapLevel === 2
        ? 'gap-2.5'
        : hudPrefs.buttonGapLevel === 0
        ? 'gap-1.5'
        : 'gap-2';

    return (
      <div
        className="fixed inset-0 pointer-events-none select-none overflow-hidden font-sans z-30"
        style={{ WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }}
      >
        <CombatHudLayoutEditor
          isOpen={isHudLayoutEditorOpen}
          onClose={() => setIsHudLayoutEditorOpen(false)}
          activeTarget={hudEditorTarget}
          onSelectTarget={setHudEditorTarget}
          hudLayout={hudLayout}
        />
        {/* 1. SUPERIOR IZQUIERDA: BANNER CARMESÍ DE OBJETIVO / SOBERANO RIVAL Y STATS (AISLADO DE HOVER) */}
        <EnemyTargetBannerAndThumbnails
          units={units}
          selectedUnit={selectedUnit}
          cellAtq={cellAtq}
          onSelectUnit={onSelectUnit}
          currentOpponentId={currentOpponentId}
          jugadorActivo={jugadorActivo}
          manaJ2={mana.J2}
          isActionLocked={isActionLocked}
          invocacionPendiente={invocacionPendiente}
          hechizoEnEspera={hechizoEnEspera}
          cityTimeOfDay={cityTimeOfDay}
          isCompactHud={hudLayout.isCompactHud}
          GRIMOIRE_SPELLS_DATA={GRIMOIRE_SPELLS_DATA}
        />

        {/* 1B. SUPERIOR DERECHA: CLIMA, CÁMARA Y MENÚ */}
        <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-30 flex flex-nowrap items-center justify-end gap-1 sm:gap-1.5 max-w-[64vw] sm:max-w-[56vw] pointer-events-auto">
          <div ref={weatherInfoContainerRef} className="relative shrink-0">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                gameAudio.playCrispClick();
                setIsWeatherInfoOpen((prev) => !prev);
              }}
              aria-expanded={isWeatherInfoOpen}
              aria-haspopup="dialog"
              aria-label={`Ver efectos del ciclo solar (${currentWeatherVariant.combatLabel})`}
              title="Ver efectos del ciclo solar (Alba, Ocaso y Noche)"
              className={`h-6 sm:h-7 md:h-8 flex items-center gap-1 sm:gap-1.5 bg-[#040b1a]/90 border px-1.5 sm:px-2 rounded-lg shadow-lg shrink-0 transition active:scale-95 cursor-pointer ${hudPanelBlur} ${
                isWeatherInfoOpen
                  ? 'border-amber-300 bg-blue-950/90 shadow-[0_0_16px_rgba(251,191,36,0.35)]'
                  : 'border-cyan-400/45 hover:border-cyan-300 hover:bg-blue-950/85'
              }`}
            >
              <span className="text-xs shrink-0 leading-none">{currentWeatherVariant.icon}</span>
              <span className="hidden sm:inline text-[9.5px] font-serif font-black tracking-wide text-cyan-200">
                {currentWeatherVariant.combatLabel}
              </span>
              <span className="hidden xl:inline text-[9px] font-sans text-cyan-300/90 border-l border-slate-700 pl-1.5">
                {currentWeatherVariant.shortEffect}
              </span>
            </button>

            {isWeatherInfoOpen && (
              <TimeOfDayEffectsPopover
                currentTimeOfDay={cityTimeOfDay}
                align="right"
                blurClass={hudPanelBlur}
                onClose={() => setIsWeatherInfoOpen(false)}
              />
            )}
          </div>

          <BattleCameraControls
            hudPanelBlur={hudPanelBlur}
            isAndroid={isAndroid}
            propCameraMode={battleCameraMode}
            propSetCameraMode={setBattleCameraMode}
            propBoardRotation={boardRotation}
            propSetBoardRotation={setBoardRotation}
            propManualHideHealthBars={manualHideHealthBars}
            propSetManualHideHealthBars={setManualHideHealthBars}
            propCreatureMode={propCreatureMode}
            propSetCreatureMode={propSetCreatureMode}
          />

          {onOpenGameMenu && (
            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                onOpenGameMenu();
              }}
              className={`h-6 sm:h-7 md:h-8 px-2 sm:px-2.5 rounded-lg bg-gradient-to-r from-blue-600/90 to-cyan-600/90 hover:brightness-110 text-white border border-cyan-300/75 text-[9.5px] sm:text-[11px] font-serif font-black shadow-[0_0_16px_rgba(37,99,235,0.45)] flex items-center gap-1 transition active:scale-95 cursor-pointer shrink-0 ${hudPanelBlur}`}
              aria-label="Abrir menú del juego"
            >
              <span>⚙️</span>
              <span className="hidden sm:inline">MENÚ</span>
            </button>
          )}
        </div>

        {/* 2. DERECHA: ESTADO ANGULAR DE UNIDADES ALIADAS (SOBERANO + CRIATURAS) */}
        <div
          className="absolute right-0 flex flex-col justify-center items-end overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          style={{
            top: hudLayout.topSafePx,
            bottom: hudLayout.bottomBarHeight + 4,
            paddingRight: hudLayout.partyRightPadPx,
            gap: hudLayout.partyGapPx,
          }}
        >
          {playerPartyMembers.map((member) => {
            const hpPercent = Math.max(
              0,
              Math.min(100, (member.hpActual / Math.max(1, member.hpMax)) * 100)
            );
            const secondaryPercent = member.esMaestra
              ? Math.max(0, Math.min(100, (mana.J1 / 10) * 100))
              : member.isFrozen
              ? 15
              : member.yaSeMovio
              ? 35
              : 100;
            const isSelected = selectedUnitId === member.id;
            const isReady = !member.yaSeMovio && !member.isFrozen && activeTurn;
            const memberShields = getUnitShieldCharges(member);
            const memberFrozen = Boolean(member.isFrozen || (member.frozenTurns || 0) > 0);
            const memberGravity = (member.gravityTurns || 0) > 0;
            const memberLavaBuff = (member.bonusDamageNextTurn || 0) > 0;
            const portraitUrls = getCombatUnitPortraitUrls(member, currentOpponentId);
            const cacheKey = getCombatUnitPortraitCacheKey(member, currentOpponentId);
            const hpFontPx =
              hudLayout.partyPortraitH < 40 ? 12 : hudLayout.partyPortraitH < 52 ? 15 : 20;
            const subFontPx =
              hudLayout.partyPortraitH < 40 ? 9 : hudLayout.partyPortraitH < 52 ? 10.5 : 13;

            return (
              <button
                key={member.id}
                type="button"
                onClick={() => {
                  if (activeTurn && !isActionLocked && !invocacionPendiente) {
                    onSelectUnit?.(member);
                  } else {
                    hoverActions?.setHoveredUnit((prev) => (prev?.id === member.id ? null : member));
                  }
                }}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') {
                    hoverActions?.setHoveredUnit(member);
                  }
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'mouse') {
                    hoverActions?.setHoveredUnit((prev) => (prev?.id === member.id ? null : prev));
                  }
                }}
                className={`relative flex items-center justify-end group pointer-events-auto cursor-pointer transition-transform duration-150 shrink-0 ${
                  isSelected
                    ? '-translate-x-1.5 scale-105'
                    : isReady
                    ? 'hover:-translate-x-1'
                    : 'opacity-80 hover:opacity-100'
                }`}
                aria-label={`Seleccionar ${member.nombre}`}
              >
                {/* Nombre y barras adaptativas a la izquierda del retrato */}
                <div className="flex flex-col items-end mr-1.5 z-10 -skew-x-12">
                  {hudLayout.partyShowName && (
                    <span
                      className={`text-[9px] font-serif font-black tracking-wide drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] mb-0.5 truncate ${
                        isSelected
                          ? 'text-cyan-300'
                          : member.esMaestra
                          ? 'text-white'
                          : 'text-slate-200'
                      }`}
                      style={{ maxWidth: hudLayout.partyBarW }}
                    >
                      {member.esMaestra ? playerName : member.nombre.split('[')[0].trim()}
                    </span>
                  )}

                  {/* Barra HP */}
                  <div
                    className="bg-slate-950/95 border border-slate-700 overflow-hidden mb-0.5 shadow"
                    style={{
                      width: hudLayout.partyBarW,
                      height: hudLayout.partyPortraitH < 44 ? 6 : 8,
                    }}
                  >
                    <div
                      className="h-full bg-gradient-to-r from-emerald-400 to-cyan-300 transition-all duration-300"
                      style={{ width: `${hpPercent}%` }}
                    />
                  </div>

                  {/* Barra Maná (Maestra) o Estado/Energía (Criatura) */}
                  <div
                    className="bg-slate-950/95 border border-slate-700 overflow-hidden shadow"
                    style={{
                      width: Math.round(hudLayout.partyBarW * 0.84),
                      height: hudLayout.partyPortraitH < 44 ? 4 : 5,
                    }}
                  >
                    <div
                      className={`h-full transition-all duration-300 ${
                        member.esMaestra
                          ? 'bg-gradient-to-r from-amber-300 to-yellow-500'
                          : member.isFrozen
                          ? 'bg-sky-400'
                          : member.yaSeMovio
                          ? 'bg-slate-600'
                          : 'bg-gradient-to-r from-blue-500 to-cyan-300'
                      }`}
                      style={{ width: `${secondaryPercent}%` }}
                    />
                  </div>
                </div>

                {/* Retrato Angular del Personaje */}
                <div
                  className={`overflow-hidden border-l-4 shadow-lg relative transition-colors shrink-0 ${
                    isSelected
                      ? 'border-amber-300 ring-1 ring-cyan-300'
                      : isReady
                      ? 'border-cyan-400'
                      : 'border-slate-500'
                  }`}
                  style={{
                    width: hudLayout.partyPortraitW,
                    height: hudLayout.partyPortraitH,
                    backgroundColor: member.esMaestra
                      ? '#1d4ed8'
                      : member.esAscendido
                      ? '#7c3aed'
                      : '#0f172a',
                    clipPath: 'polygon(18% 0, 100% 0, 100% 100%, 0% 100%)',
                  }}
                >
                  <CachedImage
                    cacheKey={cacheKey}
                    candidateUrls={portraitUrls}
                    alt={member.nombre}
                    className="w-full h-full object-cover object-top scale-105"
                    fallbackPlaceholder={
                      <span className="text-base flex items-center justify-center h-full">
                        {member.esMaestra ? '👑' : '⚔️'}
                      </span>
                    }
                  />
                  {(memberFrozen || memberShields > 0 || memberGravity || memberLavaBuff) && (
                    <div className="absolute top-0.5 right-0.5 z-10 flex items-center gap-0.5 pointer-events-none">
                      {memberFrozen && (
                        <span className="px-0.5 rounded bg-sky-950/90 border border-sky-400/75 text-[8px] leading-none">
                          ❄️
                        </span>
                      )}
                      {memberShields > 0 && (
                        <span className="px-0.5 rounded bg-emerald-950/90 border border-emerald-400/75 text-[8px] text-emerald-200 font-mono font-bold leading-none">
                          🛡️{memberShields > 1 ? memberShields : ''}
                        </span>
                      )}
                      {memberGravity && (
                        <span className="px-0.5 rounded bg-indigo-950/90 border border-indigo-400/75 text-[8px] leading-none">
                          🌌
                        </span>
                      )}
                      {memberLavaBuff && (
                        <span className="px-0.5 rounded bg-orange-950/90 border border-orange-400/75 text-[8px] leading-none">
                          🔥
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Números HP y Maná/ATK superpuestos en cursiva */}
                <div className="absolute right-1 -bottom-1 flex flex-col items-end leading-none z-20 italic font-black drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] pointer-events-none">
                  <span
                    className="text-white tracking-tighter leading-none"
                    style={{ fontSize: `${hpFontPx}px` }}
                  >
                    {member.hpActual}
                  </span>
                  <span
                    className="text-cyan-200 tracking-tighter leading-none"
                    style={{ fontSize: `${subFontPx}px` }}
                  >
                    {member.esMaestra
                      ? `${String(mana.J1).padStart(2, '0')}M`
                      : `A${member.daño}`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* 3. RUEDA RADIAL / LISTA DE COMANDOS (MOVIBLE Y ESCALABLE EN ANDROID/PC) */}
        {activeTurn || isHudLayoutEditorOpen ? (
          <div
            onPointerDown={(e) => handleHudDragStart('wheel', e)}
            onPointerMove={handleHudDragMove}
            onPointerUp={handleHudDragEnd}
            onPointerCancel={handleHudDragEnd}
            className={`absolute pointer-events-auto ${
              isHudLayoutEditorOpen
                ? `z-[95] touch-none select-none cursor-grab active:cursor-grabbing rounded-2xl border-2 border-dashed ${
                    hudEditorTarget === 'wheel'
                      ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_26px_rgba(245,158,11,0.45)]'
                      : 'border-cyan-400/70 bg-cyan-500/10'
                  }`
                : 'z-25'
            }`}
            style={{
              left: hudLayout.wheelLeftPx,
              bottom: hudLayout.wheelBottomPx,
              width: hudLayout.wheelVisualWidth,
              height: hudLayout.wheelVisualHeight,
            }}
          >
            {isHudLayoutEditorOpen && (
              <div className="absolute -top-5 left-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono font-black text-[9px] tracking-wide shadow pointer-events-none whitespace-nowrap">
                ✥ ARRASTRA COMANDOS
              </div>
            )}

            <div
              className={`relative flex items-center justify-start ${
                isHudLayoutEditorOpen ? 'pointer-events-none' : ''
              }`}
              style={{
                width: hudLayout.wheelBaseW,
                height: hudLayout.wheelBaseH,
                transform: `scale(${hudLayout.wheelScale})`,
                transformOrigin: 'bottom left',
              }}
            >
              {isListStyle ? (
                /* MODO LISTA LIMPIA: Botones separados sin solapamiento para pantallas pequeñas */
                <div
                  className={`w-full h-full rounded-2xl bg-[#040b1a]/92 border border-cyan-400/55 shadow-[0_0_24px_rgba(37,99,235,0.45)] p-2.5 flex flex-col justify-between ${listGapClass}`}
                >
                  <div className="flex items-center justify-between border-b border-cyan-500/25 pb-1">
                    <span className="text-[10px] font-serif font-black tracking-widest text-cyan-300 uppercase">
                      COMANDOS
                    </span>
                    <span className="text-[9px] font-mono text-amber-300 font-bold">
                      {mana.J1}M
                    </span>
                  </div>

                  {/* Fila 1: Acción especial / Rotar */}
                  {invocacionPendiente && !esTransmutacionDirecta && !isBankedSummonPending ? (
                    <button
                      type="button"
                      disabled={isActionLocked}
                      onClick={handleBankCrestClick}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-amber-950/80 hover:bg-amber-900 border border-amber-400/70 text-amber-200 font-serif font-black text-[11px] flex items-center justify-between cursor-pointer disabled:opacity-50"
                    >
                      <span>{nivelPendiente === 7 ? 'CANALIZAR (+3M)' : 'GUARDAR (+3M)'}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 text-[9px] font-mono">F</span>
                    </button>
                  ) : invocacionPendiente && (esTransmutacionDirecta || isBankedSummonPending) ? (
                    <button
                      type="button"
                      disabled={isActionLocked}
                      onClick={handleCancelInvocationClick}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-400/70 text-rose-200 font-serif font-black text-[11px] flex items-center justify-between cursor-pointer disabled:opacity-50"
                    >
                      <span>CANCELAR INV.</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 text-[9px] font-mono">F</span>
                    </button>
                  ) : !invocacionPendiente && !hechizoEnEspera && mana.J1 >= 4 && isOutnumbered ? (
                    <button
                      type="button"
                      disabled={isActionLocked}
                      onClick={handleSummonWithManaClick}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-400/70 text-cyan-200 font-serif font-black text-[11px] flex items-center justify-between cursor-pointer disabled:opacity-50"
                    >
                      <span>TRANSMUTAR 4M</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 text-[9px] font-mono">F</span>
                    </button>
                  ) : (
                    <div className="flex items-center justify-between gap-1.5 bg-slate-950/85 border border-slate-800 rounded-xl px-2 py-1">
                      <button
                        type="button"
                        onClick={handleRotateBoardLeft}
                        className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-400/50 text-cyan-200 text-xs font-black cursor-pointer"
                      >
                        ↺ R
                      </button>
                      <span className="text-[10px] font-serif font-bold text-cyan-200/90">ROTAR</span>
                      <button
                        type="button"
                        onClick={handleRotateBoardRight}
                        className="px-2 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-400/50 text-cyan-200 text-xs font-black cursor-pointer"
                      >
                        T ↻
                      </button>
                    </div>
                  )}

                  {/* Fila 2: Grimorio */}
                  <button
                    type="button"
                    onClick={handleToggleGrimoireDrawer}
                    className={`w-full px-2.5 py-1.5 rounded-xl border font-serif font-black text-[12px] flex items-center justify-between cursor-pointer transition ${
                      hechizoEnEspera
                        ? 'bg-cyan-500/25 border-cyan-300 text-cyan-200 animate-pulse'
                        : activeRadialDrawer === 'grimoire'
                        ? 'bg-blue-600/35 border-cyan-300 text-cyan-200'
                        : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-white'
                    }`}
                  >
                    <span>{hechizoEnEspera ? 'CANCELAR HECHIZO' : 'GRIMORIO'}</span>
                    <span className="w-5 h-5 rounded-full bg-white text-slate-950 font-black text-[10px] flex items-center justify-center">
                      Y
                    </span>
                  </button>

                  {/* Fila 3: Reserva / Deshacer + Turno */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {lastPlayerMoveAction ? (
                      <button
                        type="button"
                        disabled={isActionLocked}
                        onClick={handleUndoMoveClick}
                        className="px-2 py-1.5 rounded-xl bg-sky-950/90 border border-cyan-300 text-sky-200 font-serif font-black text-[10.5px] flex items-center justify-between cursor-pointer disabled:opacity-50"
                      >
                        <span className="truncate">DESHACER</span>
                        <span className="text-xs">↩</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(hechizoEnEspera)}
                        onClick={handleToggleCrestsDrawer}
                        className={`px-2 py-1.5 rounded-xl border font-serif font-black text-[10.5px] flex items-center justify-between ${
                          hechizoEnEspera
                            ? 'bg-slate-900/50 border-slate-800 text-slate-500 cursor-not-allowed'
                            : activeRadialDrawer === 'crests'
                            ? 'bg-blue-600/35 border-cyan-300 text-cyan-200 cursor-pointer'
                            : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-white cursor-pointer'
                        }`}
                      >
                        <span className="truncate">
                          RESERVA{totalBankedCount > 0 ? ` (${totalBankedCount})` : ''}
                        </span>
                        <span className="w-4 h-4 rounded-full bg-white text-slate-950 text-[9px] font-black flex items-center justify-center shrink-0">
                          X
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isActionLocked}
                      onClick={onPassTurn}
                      className="px-2 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-white font-serif font-black text-[10.5px] flex items-center justify-between cursor-pointer disabled:opacity-50"
                    >
                      <span>TURNO</span>
                      <span className="w-4 h-4 rounded-full bg-white text-slate-950 text-[9px] font-black flex items-center justify-center shrink-0">
                        B
                      </span>
                    </button>
                  </div>

                  {/* Fila 4: Tirar Dados */}
                  <button
                    type="button"
                    disabled={dadosLanzados || rollingDiceAnimation || isActionLocked || invocacionPendiente || Boolean(hechizoEnEspera)}
                    onClick={() => {
                      setInspectedSpellId(null);
                      setActiveRadialDrawer('none');
                      onRollDice();
                    }}
                    className={`w-full px-3 py-2 rounded-xl border font-serif font-black text-[13px] flex items-center justify-between transition ${
                      dadosLanzados || isActionLocked || invocacionPendiente || Boolean(hechizoEnEspera)
                        ? 'bg-slate-900/60 border-slate-800 text-slate-400 cursor-not-allowed'
                        : 'bg-gradient-to-r from-blue-600 to-cyan-600 hover:brightness-110 border-cyan-300 text-white shadow-[0_0_16px_rgba(34,211,238,0.45)] cursor-pointer'
                    }`}
                  >
                    <span>{dadosLanzados ? 'DADOS LANZADOS' : 'TIRAR DADOS'}</span>
                    <span className="w-5 h-5 rounded-full bg-cyan-300 text-slate-950 font-black text-[11px] flex items-center justify-center shrink-0">
                      {rollingDiceAnimation ? <RotateCw className="w-3 h-3 animate-spin" /> : 'A'}
                    </span>
                  </button>
                </div>
              ) : (
                /* MODO RADIAL CLÁSICO CON SEPARACIÓN VERTICAL GARANTIZADA (SIN SOLAPAMIENTOS) */
                <>
                  <div
                    className="absolute rounded-full border-[16px] border-blue-600/80 shadow-[0_0_28px_rgba(37,99,235,0.65)] pointer-events-none"
                    style={{
                      width: 224,
                      height: 224,
                      left: -102,
                      top: '50%',
                      transform: 'translateY(-50%)',
                    }}
                  />
                  <span className="absolute left-1 top-1 -rotate-12 text-blue-400/45 font-black italic text-[17px] tracking-widest pointer-events-none select-none">
                    COMANDOS
                  </span>

                  <div
                    className={`relative z-10 flex flex-col justify-center ${radialGapClass} pl-8 pt-6 items-start`}
                  >
                    {/* 3a. Acción Especial / Invocación / Transmutar o Rotación de Cámara (R/T) */}
                    {invocacionPendiente && !esTransmutacionDirecta && !isBankedSummonPending ? (
                      <button
                        type="button"
                        disabled={isActionLocked}
                        onClick={handleBankCrestClick}
                        className="flex items-center gap-1.5 ml-6 py-0.5 text-amber-300 hover:text-white hover:scale-105 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap leading-tight"
                      >
                        <span className="bg-slate-950 border border-amber-400 text-[9px] font-black px-1.5 py-0.5 rounded">
                          F
                        </span>
                        <span className="text-[13px] font-black italic tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                          {nivelPendiente === 7 ? 'CANALIZAR (+3M)' : 'GUARDAR (+3M)'}
                        </span>
                      </button>
                    ) : invocacionPendiente && (esTransmutacionDirecta || isBankedSummonPending) ? (
                      <button
                        type="button"
                        disabled={isActionLocked}
                        onClick={handleCancelInvocationClick}
                        className="flex items-center gap-1.5 ml-6 py-0.5 text-rose-300 hover:text-white hover:scale-105 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap leading-tight"
                      >
                        <span className="bg-rose-950 border border-rose-400 text-[9px] font-black px-1.5 py-0.5 rounded">
                          F
                        </span>
                        <span className="text-[13px] font-black italic tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                          CANCELAR INV.
                        </span>
                      </button>
                    ) : !invocacionPendiente && !hechizoEnEspera && mana.J1 >= 4 && isOutnumbered ? (
                      <button
                        type="button"
                        disabled={isActionLocked}
                        onClick={handleSummonWithManaClick}
                        className="flex items-center gap-1.5 ml-6 py-0.5 text-cyan-300 hover:text-white hover:scale-110 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap leading-tight"
                      >
                        <span className="bg-slate-950 border border-cyan-400 text-[9px] font-black px-1.5 py-0.5 rounded">
                          F
                        </span>
                        <span className="text-[14px] font-black italic tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                          TRANSMUTAR 4M
                        </span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5 ml-6 py-0.5 whitespace-nowrap leading-tight">
                        <button
                          type="button"
                          onClick={handleRotateBoardLeft}
                          className="flex items-center gap-1 text-cyan-300 hover:text-white hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                          aria-label="Rotar cámara a la izquierda (R)"
                          title="Rotar cámara a la izquierda (R)"
                        >
                          <span className="bg-slate-950 border border-cyan-400 text-[9px] font-black px-1.5 py-0.5 rounded">
                            R
                          </span>
                          <span className="text-[14px] font-black">↺</span>
                        </button>
                        <span className="text-[12px] font-black italic tracking-tight text-cyan-200/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] select-none">
                          ROTAR
                        </span>
                        <button
                          type="button"
                          onClick={handleRotateBoardRight}
                          className="flex items-center gap-1 text-cyan-300 hover:text-white hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                          aria-label="Rotar cámara a la derecha (T)"
                          title="Rotar cámara a la derecha (T)"
                        >
                          <span className="text-[14px] font-black">↻</span>
                          <span className="bg-slate-950 border border-cyan-400 text-[9px] font-black px-1.5 py-0.5 rounded">
                            T
                          </span>
                        </button>
                      </div>
                    )}

                    {/* 3b. GRIMORIO (Hechizos) */}
                    <button
                      type="button"
                      onClick={handleToggleGrimoireDrawer}
                      className={`flex items-center gap-1.5 ml-2 py-0.5 transition-transform cursor-pointer whitespace-nowrap leading-tight ${
                        hechizoEnEspera
                          ? 'text-cyan-300 animate-pulse hover:scale-105'
                          : activeRadialDrawer === 'grimoire'
                          ? 'text-cyan-300 scale-105'
                          : 'text-white hover:text-cyan-300 hover:scale-110'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white text-slate-950 font-black text-[11px] flex items-center justify-center shadow shrink-0">
                        Y
                      </span>
                      <span className="text-[19px] font-black italic tracking-tight drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)]">
                        {hechizoEnEspera ? 'CANCELAR' : 'GRIMORIO'}
                      </span>
                    </button>

                    {/* 3c. Fila intermedia: RESERVA / DESHACER + PASAR TURNO */}
                    <div className="flex items-center gap-3.5 ml-0 py-0.5 whitespace-nowrap leading-tight">
                      {lastPlayerMoveAction ? (
                        <button
                          type="button"
                          disabled={isActionLocked}
                          onClick={handleUndoMoveClick}
                          className="flex items-center gap-1.5 text-sky-300 hover:text-white hover:scale-110 transition-transform cursor-pointer animate-pulse disabled:opacity-50"
                        >
                          <span className="text-[15px] font-black italic tracking-tight drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)]">
                            DESHACER
                          </span>
                          <span className="w-5 h-5 rounded-full bg-cyan-300 text-slate-950 font-black text-[11px] flex items-center justify-center shadow shrink-0">
                            ↩
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(hechizoEnEspera)}
                          onClick={handleToggleCrestsDrawer}
                          className={`flex items-center gap-1.5 transition-transform ${
                            hechizoEnEspera
                              ? 'text-slate-500 opacity-60 cursor-not-allowed'
                              : activeRadialDrawer === 'crests'
                              ? 'text-cyan-300 scale-105 cursor-pointer'
                              : 'text-white hover:text-cyan-300 hover:scale-110 cursor-pointer'
                          }`}
                        >
                          <span className="text-[15px] font-black italic tracking-tight drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)]">
                            RESERVA
                            {totalBankedCount > 0 && (
                              <span className="text-[11px] text-cyan-300 ml-1">({totalBankedCount})</span>
                            )}
                          </span>
                          <span className="w-5 h-5 rounded-full bg-white text-slate-950 font-black text-[11px] flex items-center justify-center shadow shrink-0">
                            X
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isActionLocked}
                        onClick={onPassTurn}
                        className="flex items-center gap-1.5 text-white hover:text-cyan-300 hover:scale-110 transition-transform cursor-pointer disabled:opacity-50"
                      >
                        <span className="w-5 h-5 rounded-full bg-white text-slate-950 font-black text-[11px] flex items-center justify-center shadow shrink-0">
                          B
                        </span>
                        <span className="text-[15px] font-black italic tracking-tight drop-shadow-[0_3px_8px_rgba(0,0,0,0.95)]">
                          TURNO
                        </span>
                      </button>
                    </div>

                    {/* 3d. Acción Principal: TIRAR DADOS */}
                    <button
                      type="button"
                      disabled={dadosLanzados || rollingDiceAnimation || isActionLocked || invocacionPendiente || Boolean(hechizoEnEspera)}
                      onClick={() => {
                        setInspectedSpellId(null);
                        setActiveRadialDrawer('none');
                        onRollDice();
                      }}
                      className={`flex items-center gap-2 ml-4 py-0.5 transition-transform whitespace-nowrap leading-tight ${
                        dadosLanzados || isActionLocked || invocacionPendiente || Boolean(hechizoEnEspera)
                          ? 'text-slate-400 opacity-75 cursor-not-allowed'
                          : 'text-white hover:text-cyan-300 hover:scale-110 cursor-pointer'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full font-black text-[12px] flex items-center justify-center shadow-md shrink-0 ${
                          dadosLanzados
                            ? 'bg-slate-700 text-slate-300'
                            : 'bg-cyan-300 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.8)]'
                        }`}
                      >
                        {rollingDiceAnimation ? (
                          <RotateCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          'A'
                        )}
                      </span>
                      <span className="text-[22px] font-black italic tracking-tight drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)]">
                        {dadosLanzados ? 'LANZADOS' : 'DADOS'}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          <div
            className="absolute pointer-events-none z-25"
            style={{ left: hudLayout.wheelLeftPx + 8, bottom: hudLayout.bottomBarHeight + 14 }}
          >
            <div className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[#040b1a]/90 border-l-4 border-rose-500 -skew-x-12 shadow-[0_0_24px_rgba(244,63,94,0.45)]">
              <span className="skew-x-12 block text-[11px] sm:text-sm font-black italic tracking-wider text-rose-300 uppercase animate-pulse">
                ⏳ TURNO DEL RIVAL EN CURSO...
              </span>
            </div>
          </div>
        )}

        {/* 3B. SUBMENÚS FLOTANTES JUNTO A LA RUEDA RADIAL (GRIMORIO / RESERVA / HISTORIAL) */}
        {hechizoEnEspera && (
          <div
            className="absolute z-30 pointer-events-auto animate-fadeIn"
            style={spellAimPosStyle}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div
              className={`h-8 bg-[#040b1a]/95 border border-cyan-400 rounded-full px-2.5 shadow-[0_0_22px_rgba(56,189,248,0.45)] ${hudPanelBlur} flex items-center gap-2`}
            >
              <span className="text-sm shrink-0 leading-none">
                {GRIMOIRE_SPELLS_DATA[hechizoEnEspera]?.icon || '✨'}
              </span>
              <div className="min-w-0 flex items-center gap-1.5">
                <span className="text-[10px] sm:text-[11px] font-black font-serif text-white truncate">
                  {GRIMOIRE_SPELLS_DATA[hechizoEnEspera]?.name.toUpperCase()}
                </span>
                <span className="hidden sm:inline text-[9.5px] text-cyan-200/90 font-sans truncate">
                  • Toca objetivo
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelSpell}
                className="shrink-0 ml-auto py-0.5 px-2.5 rounded-full bg-rose-950/95 hover:bg-rose-900 text-rose-200 border border-rose-400 font-serif font-black text-[10px] tracking-wider shadow transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                ✕ CANCELAR
              </button>
            </div>
          </div>
        )}

        {activeRadialDrawer === 'grimoire' && !hechizoEnEspera && activeTurn && (
          <div
            className="absolute z-30 pointer-events-auto animate-fadeIn overflow-y-auto touch-pan-y [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            style={drawerPosStyle}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div
              className={`bg-[#040b1a]/95 border border-cyan-400/60 rounded-2xl p-2.5 shadow-[0_0_32px_rgba(2,6,23,0.95),0_0_20px_rgba(6,182,212,0.25)] ${hudPanelBlur}`}
            >
              <div className="flex items-center justify-between border-b border-cyan-500/25 pb-1.5 mb-2">
                <div>
                  <span className="text-[9.5px] font-serif font-black text-white uppercase tracking-wider">
                    GRIMORIO TÁCTICO
                  </span>
                  <span className="text-[9px] font-mono text-cyan-300 ml-2">{mana.J1}M disp.</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveRadialDrawer('none')}
                  className="text-[10px] text-slate-300 hover:text-white px-1.5 py-0.5 rounded-lg bg-slate-900 border border-slate-700 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {equippedSpells.length === 0 ? (
                <p className="text-[10px] text-slate-400 text-center py-2">
                  No hay hechizos equipados en el Grimorio.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {equippedSpells.map((spId) => {
                    const sp = GRIMOIRE_SPELLS_DATA[spId];
                    if (!sp) return null;
                    const hasMana = mana.J1 >= sp.cost;
                    const canCast =
                      activeTurn && hasMana && !isActionLocked && !invocacionPendiente;
                    const isInfoOpen = inspectedSpellId === sp.id;

                    return (
                      <div key={sp.id} className="flex items-center gap-1 w-full">
                        <button
                          type="button"
                          onClick={() => {
                            if (isActionLocked) return;
                            setInspectedSpellId(null);
                            setActiveRadialDrawer('none');
                            onSelectSpell(sp.id);
                          }}
                          disabled={!canCast}
                          className={`flex-1 min-w-0 h-8 px-2 rounded-xl flex items-center justify-between gap-1 text-[10px] font-serif font-black transition border ${
                            canCast
                              ? 'bg-slate-950/95 text-white active:scale-95 shadow hover:brightness-110 cursor-pointer'
                              : 'bg-slate-950/45 text-slate-500 border-slate-800 cursor-not-allowed'
                          }`}
                          style={{
                            borderColor: canCast ? sp.color : '#334155',
                            color: canCast ? sp.color : '#64748b',
                          }}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[8.5px] font-mono text-slate-400 shrink-0">
                              [{equippedSpells.indexOf(spId) + 1}]
                            </span>
                            <span className="text-xs shrink-0">{sp.icon}</span>
                            <span className="truncate">{sp.name}</span>
                          </span>
                          <span
                            className={`text-[9px] font-mono font-black px-1.5 py-0.5 rounded shrink-0 ${
                              canCast
                                ? 'bg-slate-900 text-cyan-300'
                                : 'bg-slate-950 text-slate-500'
                            }`}
                          >
                            {sp.cost}M
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedSpellId((prev) => (prev === sp.id ? null : sp.id));
                          }}
                          aria-label={`Ver descripción de ${sp.name}`}
                          className={`w-8 h-8 rounded-xl border flex items-center justify-center text-[10px] font-bold transition shrink-0 cursor-pointer active:scale-95 ${
                            isInfoOpen
                              ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                              : 'bg-slate-900/90 border-slate-700 hover:border-cyan-400/60 text-slate-300'
                          }`}
                        >
                          ⓘ
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {inspectedSpell && (
                <div
                  className="mt-2 p-2.5 rounded-xl bg-slate-950/95 border text-left shadow-xl animate-fadeIn"
                  style={{ borderColor: inspectedSpell.color }}
                >
                  <div className="flex items-center justify-between gap-1 border-b border-slate-800 pb-1 mb-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-xs shrink-0">{inspectedSpell.icon}</span>
                      <span
                        className="text-[10.5px] font-serif font-black truncate"
                        style={{ color: inspectedSpell.color }}
                      >
                        {inspectedSpell.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCloseInspectedSpell}
                      className="text-[9px] text-slate-400 hover:text-white px-1 rounded bg-slate-900 border border-slate-700 shrink-0 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[8.5px] font-mono text-cyan-300 mb-1">
                    <span>{inspectedSpell.category}</span>
                    <span>Coste: {inspectedSpell.cost} Maná</span>
                  </div>
                  <p className="text-[9.5px] text-slate-200 font-sans leading-snug mb-1.5">
                    {inspectedSpell.desc}
                  </p>
                  {activeTurn &&
                  mana.J1 >= inspectedSpell.cost &&
                  !isActionLocked &&
                  !invocacionPendiente ? (
                    <button
                      type="button"
                      onClick={() => {
                        const spId = inspectedSpell.id;
                        setInspectedSpellId(null);
                        setActiveRadialDrawer('none');
                        onSelectSpell(spId);
                      }}
                      className="w-full py-1.5 px-2 rounded-lg bg-gradient-to-r from-blue-600 to-cyan-600 text-white font-serif font-black text-[10px] cursor-pointer active:scale-95 transition"
                    >
                      Lanzar ({inspectedSpell.cost}M)
                    </button>
                  ) : (
                    <span className="text-[8.5px] font-mono text-slate-400 block text-center">
                      {invocacionPendiente
                        ? 'Coloca o guarda tu invocación primero'
                        : isActionLocked
                        ? 'Acción en curso...'
                        : `Falta maná (${mana.J1}/${inspectedSpell.cost}M)`}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {activeRadialDrawer === 'crests' && activeTurn && (
          <div
            className="absolute z-30 pointer-events-auto animate-fadeIn overflow-y-auto touch-pan-y [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            style={drawerPosStyle}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div
              className={`bg-[#040b1a]/95 border border-cyan-400/60 rounded-2xl p-2.5 shadow-[0_0_32px_rgba(2,6,23,0.95),0_0_20px_rgba(6,182,212,0.25)] ${hudPanelBlur}`}
            >
              <div className="flex items-center justify-between border-b border-cyan-500/25 pb-1.5 mb-2">
                <span className="text-[10px] font-serif font-black text-white uppercase tracking-wider">
                  FICHAS EN RESERVA ({totalBankedCount})
                </span>
                <button
                  type="button"
                  onClick={() => setActiveRadialDrawer('none')}
                  className="text-[10px] text-slate-300 hover:text-white px-1.5 py-0.5 rounded-lg bg-slate-900 border border-slate-700 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CREST_LEVELS.map((lvl) => {
                  const count = fichas.J1[lvl] || 0;
                  const canSummon =
                    count > 0 && activeTurn && !invocacionPendiente && !isActionLocked;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      disabled={!canSummon}
                      onClick={() => {
                        if (!canSummon) return;
                        setActiveRadialDrawer('none');
                        onSummonBankedCrest(lvl);
                      }}
                      className={`py-1.5 px-2 rounded-xl text-[10px] font-mono font-black border transition ${
                        canSummon
                          ? 'bg-blue-600/35 text-cyan-200 border-cyan-400 hover:bg-cyan-500 hover:text-slate-950 shadow active:scale-95 cursor-pointer'
                          : 'bg-slate-950/60 text-slate-600 border-slate-800 cursor-not-allowed'
                      }`}
                    >
                      L{lvl} • {count}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {isLogOpen && (
          <div
            className="absolute z-30 pointer-events-auto animate-fadeIn"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              left: Math.max(
                12,
                Math.min(
                  hudLayout.shortcutsLeftPx,
                  hudLayout.vw -
                    Math.min(288, Math.max(200, hudLayout.vw - hudLayout.rightRailWidth - 20)) -
                    12
                )
              ),
              bottom: Math.min(
                Math.max(40, hudLayout.vh - 160),
                hudLayout.shortcutsBottomPx + 34
              ),
              width: Math.min(288, Math.max(200, hudLayout.vw - hudLayout.rightRailWidth - 20)),
            }}
          >
            <div
              className={`bg-[#040b1a]/95 border border-cyan-400/55 rounded-2xl p-2.5 shadow-2xl ${hudPanelBlur} overflow-y-auto`}
              style={{
                maxHeight: Math.min(185, Math.max(100, hudLayout.vh - hudLayout.topSafePx - hudLayout.bottomBarHeight - 24)),
              }}
            >
              <div className="flex items-center justify-between border-b border-cyan-500/25 pb-1 mb-1.5">
                <span className="text-[9.5px] font-serif font-bold text-cyan-300 uppercase tracking-wider">
                  REGISTRO DE BATALLA
                </span>
                <button
                  type="button"
                  onClick={() => setIsLogOpen(false)}
                  className="text-[9px] text-slate-300 hover:text-white px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              {combatLog.length === 0 ? (
                <p className="text-[9px] text-slate-400 italic text-center py-2">
                  Sin acciones registradas aún.
                </p>
              ) : (
                <div className="space-y-1 text-left">
                  {combatLog.map((log) => (
                    <div
                      key={log.id}
                      className="text-[9px] leading-tight font-sans border-b border-slate-800/80 pb-0.5 last:border-0"
                    >
                      <span className="text-[7.5px] text-slate-500 font-mono mr-1">
                        [{log.time}]
                      </span>
                      {log.segments && log.segments.length > 0 ? (
                        log.segments.map((seg, idx) => (
                          <span
                            key={idx}
                            style={{ color: seg.color || log.color }}
                            className={seg.bold ? 'font-bold' : 'font-semibold'}
                          >
                            {seg.text}
                          </span>
                        ))
                      ) : (
                        <span style={{ color: log.color }} className="font-semibold">
                          {log.text}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. INFERIOR: BARRA DE ATAJOS TÁCTICOS */}
        <div
          onPointerDown={(e) => handleHudDragStart('shortcuts', e)}
          onPointerMove={handleHudDragMove}
          onPointerUp={handleHudDragEnd}
          onPointerCancel={handleHudDragEnd}
          className={`absolute flex flex-nowrap items-center gap-2 sm:gap-3.5 text-white text-[10px] sm:text-xs font-bold tracking-wide pointer-events-auto drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] whitespace-nowrap ${
            isHudLayoutEditorOpen
              ? `z-[95] px-2.5 py-1 rounded-xl border-2 border-dashed touch-none select-none cursor-grab active:cursor-grabbing ${
                  hudEditorTarget === 'shortcuts'
                    ? 'border-cyan-300 bg-cyan-500/20 shadow-[0_0_20px_rgba(34,211,238,0.45)]'
                    : 'border-amber-400/60 bg-slate-950/75'
                }`
              : 'z-25'
          }`}
          style={{
            left: hudLayout.shortcutsLeftPx,
            bottom: hudLayout.shortcutsBottomPx,
          }}
        >
          <div className={`flex flex-nowrap items-center gap-2 sm:gap-3.5 ${isHudLayoutEditorOpen ? 'pointer-events-none' : ''}`}>
            <button
              type="button"
              onClick={handleToggleLog}
              className={`flex items-center gap-1 sm:gap-1.5 cursor-pointer transition ${
                isLogOpen ? 'text-cyan-300' : 'hover:text-cyan-300'
              }`}
            >
              <span className="bg-slate-900/90 border border-cyan-400/60 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[9.5px] rounded">
                H
              </span>
              <span>Historial ({combatLog.length})</span>
            </button>

            <button
              type="button"
              onClick={handleQuickCameraCycle}
              className="flex items-center gap-1 sm:gap-1.5 cursor-pointer hover:text-cyan-300 transition"
            >
              <span className="bg-slate-900/90 border border-cyan-400/60 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[9.5px] rounded">
                C
              </span>
              <span>Cámara</span>
            </button>

            <button
              type="button"
              onClick={handleToggleCreatureModeShortcut}
              className={`hidden sm:flex items-center gap-1 sm:gap-1.5 cursor-pointer transition ${
                isCreatureModeActive ? 'text-cyan-300' : 'hover:text-cyan-300'
              }`}
              aria-pressed={isCreatureModeActive}
            >
              <span
                className={`border px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[9.5px] rounded ${
                  isCreatureModeActive
                    ? 'bg-cyan-500/25 border-cyan-300 text-cyan-200'
                    : 'bg-slate-900/90 border-cyan-400/60'
                }`}
              >
                M
              </span>
              <span>Criatura</span>
            </button>

            {lastPlayerMoveAction && activeTurn && (
              <button
                type="button"
                disabled={isActionLocked}
                onClick={handleUndoMoveClick}
                className="flex items-center gap-1 sm:gap-1.5 cursor-pointer text-cyan-300 hover:text-white transition animate-pulse"
              >
                <span className="bg-cyan-500/25 border border-cyan-300 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[9.5px] rounded">
                  Z
                </span>
                <span>Deshacer</span>
              </button>
            )}

            <button
              type="button"
              disabled={isRetireLocked}
              onClick={onRetire}
              className={`flex items-center gap-1 sm:gap-1.5 transition ${
                isRetireLocked
                  ? 'text-slate-500 cursor-not-allowed'
                  : 'cursor-pointer hover:text-rose-300'
              }`}
            >
              <span className="bg-slate-900/90 border border-slate-500/70 px-1 sm:px-1.5 py-0.5 text-[9px] sm:text-[9.5px] rounded">
                {isRetireLocked ? '🔒' : '🏳️'}
              </span>
              <span>Rendirse</span>
            </button>
          </div>
        </div>
      </div>
    );
};

export const BattleHud = React.memo(BattleHudInner);
BattleHud.displayName = 'BattleHud';

export default BattleHud;
