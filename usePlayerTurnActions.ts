import { gameAudio, GameState } from './utils';
import { useStableCallback } from './useStableCallback';
import { getHexDistance, HEX_MAP } from './hexGrid';
import {
  BankedCrestItem,
  BattleCombatStats,
  DieData,
  Orb,
  RolledDieResult,
  SpecialHexRune,
  SpellVFX,
  UnitData,
} from './types';
import type { SovereignUnlockOverrides } from './CampaignPlayerContext';
import type { ModalEscaleraData, AscendedCutsceneData } from './useDiceAndSummoning';
import {
  CATALOG_ASCENDED_TITANS,
  CATALOG_CREATURES_J1,
  CATALOG_CREATURES_J2,
  CATALOG_GRIMOIRE_SPELLS,
  calculateCreatureStats,
} from './gameCatalogData';
import { AiTactic } from './aiPlanner';
import {
  computeReachableMoveHexes,
  hasCadetManaOrb,
  hasShieldOrb,
} from './tacticalCombatFormulas';
import { getUnitSovereignPassives } from './sovereignPassives';
import {
  CombatPhaseEvent,
  CombatTurnPhase,
  refreshUnitsForNextTurn,
  resolveEndOfTurnRunes,
  resolveStartOfTurnTransition,
} from './combatStateMachine';
import {
  resolveTitan3AbyssalStrikeTransition,
  resolveTitan4ThunderWrathTransition,
  resolveTitan6GlobalShieldTransition,
} from './combatSpellTransitions';
import { runAiTurn } from './aiTurnRunner';
import { ClassicAchievementSnapshot, TieredAchievementSnapshot } from './achievementEvaluator';
import { DailyContract } from './TavernInterior';
import { Achievement } from './TrophyModal';
import { HouseTutorialLesson } from './houseTutorialsData';
import { AppScreen } from './classicAchievementsData';
import {
  COMBAT_DAMAGE_LOG_COLOR,
  COMBAT_PLAYER_LOG_COLOR,
  CombatLogSegment,
  getCombatOwnerLogColor,
} from './BattleFeedbackContext';

export { refreshUnitsForNextTurn };

export interface UsePlayerTurnActionsParams {
  currentScreenRef: React.MutableRefObject<AppScreen>;
  gameStatusRef: React.MutableRefObject<GameState['status']>;
  victoryHandledRef: React.MutableRefObject<boolean>;
  cityTimeOfDay: 0 | 1 | 2;
  activeHouseTutorial: HouseTutorialLesson | null;
  isTutorialBattleActiveRef: React.MutableRefObject<boolean>;
  units: UnitData[];
  unitsRef: React.MutableRefObject<UnitData[]>;
  updateUnitsSync: (updater: UnitData[] | ((prev: UnitData[]) => UnitData[])) => UnitData[];
  setFichas: React.Dispatch<
    React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  fichasRef: React.MutableRefObject<{ J1: Record<number, number>; J2: Record<number, number> }>;
  manaRef: React.MutableRefObject<{ J1: number; J2: number }>;
  setMana: React.Dispatch<React.SetStateAction<{ J1: number; J2: number }>>;
  updateManaSync: (
    updater:
      | { J1: number; J2: number }
      | ((prev: { J1: number; J2: number }) => { J1: number; J2: number })
  ) => { J1: number; J2: number };
  jugadorActivoRef: React.MutableRefObject<1 | 2>;
  setJugadorActivo: React.Dispatch<React.SetStateAction<1 | 2>>;
  isAiRunningRef: React.MutableRefObject<boolean>;
  dispatchCombatPhase?: (event: CombatPhaseEvent) => CombatTurnPhase;
  isCombatActionLockedRef: React.MutableRefObject<boolean>;
  setCombatLock: (locked: boolean) => void;
  activeCampaignIndex: number;
  nextCampaignRandom: (idx: number) => number;
  rollDieWithCampaignRng: (idx: number) => number;
  setStatsMinionsSummoned: React.Dispatch<React.SetStateAction<number>>;
  setStatsTitansAwakened: React.Dispatch<React.SetStateAction<number>>;
  statsTitansAwakenedRef: React.MutableRefObject<number>;
  setDailyContracts: React.Dispatch<React.SetStateAction<DailyContract[]>>;
  setAchievements: React.Dispatch<React.SetStateAction<Achievement[]>>;
  syncSovereignUnlocksNow: (overrides?: SovereignUnlockOverrides) => void;
  syncAchievementsNow: (
    classicOverrides?: Partial<ClassicAchievementSnapshot>,
    tieredOverrides?: Partial<TieredAchievementSnapshot>
  ) => void;
  lastPlayerMoveAction: { unitId: string; fromHex: number; toHex: number } | null;
  setLastPlayerMoveAction: React.Dispatch<
    React.SetStateAction<{ unitId: string; fromHex: number; toHex: number } | null>
  >;
  selectedUnitIdRef: React.MutableRefObject<string | null>;
  setSelectedUnitId: React.Dispatch<React.SetStateAction<string | null>>;
  cellMovRef: React.MutableRefObject<number[]>;
  setCellMov: React.Dispatch<React.SetStateAction<number[]>>;
  cellAtqRef: React.MutableRefObject<number[]>;
  setCellAtq: React.Dispatch<React.SetStateAction<number[]>>;
  specialRunes: SpecialHexRune[];
  hechizoEnEspera: string | null;
  setHechizoEnEspera: React.Dispatch<React.SetStateAction<string | null>>;
  recordBattleCombatStat: (delta: Partial<BattleCombatStats>) => void;
  aiTimeoutsRef: React.MutableRefObject<number[]>;
  scheduleCombatFxTimeout: (fn: () => void, delayMs: number) => void;
  triggerBattleMessage: (text: string, color?: string, segments?: CombatLogSegment[]) => void;
  spawnFloatingText: (text: string, hexId: number, color?: string) => void;
  triggerSpellVFX: (type: SpellVFX['type'], hexId: number, color?: string) => void;
  aiDrawPile: DieData[];
  setAiDrawPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  aiDrawPileRef: React.MutableRefObject<DieData[]>;
  aiUsedPile: DieData[];
  setAiUsedPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  aiUsedPileRef: React.MutableRefObject<DieData[]>;
  aiConsecutiveWhiffsRef: React.MutableRefObject<number>;
  setDadosLanzados: React.Dispatch<React.SetStateAction<boolean>>;
  setResultadoDados: React.Dispatch<React.SetStateAction<RolledDieResult[]>>;
  cellInvRef: React.MutableRefObject<number[]>;
  setCellInv: React.Dispatch<React.SetStateAction<number[]>>;
  invocacionPendienteRef: React.MutableRefObject<boolean>;
  setInvocacionPendiente: React.Dispatch<React.SetStateAction<boolean>>;
  nivelPendienteRef: React.MutableRefObject<number>;
  maestriaPendienteRef: React.MutableRefObject<number>;
  setModalEscalera: (val: ModalEscaleraData | null) => void;
  setAscendedCutscene: React.Dispatch<React.SetStateAction<AscendedCutsceneData | null>>;
  registerAscendedCutsceneCloseCallback: (cb: (() => void) | null) => void;
  setBankedCrestsJ1: React.Dispatch<React.SetStateAction<BankedCrestItem[]>>;
  bankedCrestsJ1Ref: React.MutableRefObject<BankedCrestItem[]>;
  aiBankedCrestsRef: React.MutableRefObject<BankedCrestItem[]>;
  pendingBankedCrestRef: React.MutableRefObject<{
    level: number;
    crestItem?: BankedCrestItem;
  } | null>;
  setIsBankedSummonPending: React.Dispatch<React.SetStateAction<boolean>>;
  pendingSummonOrbsRef: React.MutableRefObject<Orb[]>;
  catalystBonusesRef: React.MutableRefObject<{ hp: number; atk: number }>;
  cancelInvocation: () => void;
  clearSelection: () => void;
  executeMeleeAttack: (attacker: UnitData, defender: UnitData) => void;
  castSpellOnTarget: (target: UnitData) => void;
  handleMasterDefeated: (winner: 1 | 2 | 'DRAW') => void;
  checkTutorialStepProgression: (
    actionDone:
      | 'ROLL_DICE'
      | 'SUMMON'
      | 'BANK_CREST'
      | 'MOVE'
      | 'ATTACK'
      | 'CAST_SPELL'
      | 'TRANSMUTE'
      | 'LADDER_CHOICE'
  ) => void;
  currentAiTacticRef: React.MutableRefObject<AiTactic>;
  currentAiSpellsRef: React.MutableRefObject<string[]>;
}

export function usePlayerTurnActions(p: UsePlayerTurnActionsParams) {
  const undoLastPlayerMove = useStableCallback(() => {
    if (
      !p.lastPlayerMoveAction ||
      p.gameStatusRef.current !== 'PLAYING' ||
      p.jugadorActivoRef.current !== 1 ||
      p.isCombatActionLockedRef.current ||
      p.isAiRunningRef.current
    ) {
      return;
    }
    if (p.invocacionPendienteRef.current) {
      gameAudio.playErrorBuzz();
      p.triggerBattleMessage(
        '⚠️ Coloca o guarda tu invocación pendiente antes de deshacer el movimiento.',
        '#fbbf24'
      );
      return;
    }
    if (p.hechizoEnEspera) {
      gameAudio.playErrorBuzz();
      p.triggerBattleMessage(
        '⚠️ Cancela o lanza el hechizo en espera antes de deshacer el movimiento.',
        '#fbbf24'
      );
      return;
    }
    const { unitId, fromHex } = p.lastPlayerMoveAction;
    const liveUnits = p.unitsRef.current.length > 0 ? p.unitsRef.current : p.units;
    const targetUnit = liveUnits.find((u) => u.id === unitId);
    if (!targetUnit || targetUnit.hpActual <= 0 || targetUnit.isFrozen) {
      p.setLastPlayerMoveAction(null);
      return;
    }
    const isFromHexOccupied = liveUnits.some((u) => u.id !== unitId && u.posicion === fromHex);
    if (isFromHexOccupied) {
      p.setLastPlayerMoveAction(null);
      p.clearSelection();
      gameAudio.playErrorBuzz();
      p.triggerBattleMessage(
        '⚠️ No se puede deshacer el movimiento porque la casilla de origen ya está ocupada.',
        '#f59e0b'
      );
      return;
    }

    p.updateUnitsSync((prev) =>
      prev.map((u) => (u.id === unitId ? { ...u, posicion: fromHex, yaSeMovio: false } : u))
    );
    p.setLastPlayerMoveAction(null);
    p.clearSelection();
    gameAudio.playPowerupChime();
    p.spawnFloatingText(`↩️ REGRESO`, fromHex, '#38bdf8');
    p.triggerBattleMessage(`↩️ Movimiento de ${targetUnit.nombre} deshecho con éxito.`, '#38bdf8');
  });

  const handleUnitClick = useStableCallback((unit: UnitData) => {
    if (
      p.gameStatusRef.current !== 'PLAYING' ||
      p.isCombatActionLockedRef.current ||
      p.isAiRunningRef.current ||
      p.jugadorActivoRef.current !== 1
    ) {
      return;
    }

    if (p.invocacionPendienteRef.current) {
      p.triggerBattleMessage(
        'Coloca la criatura en una casilla dorada o pulsa "Guardar Ficha".',
        '#fbbf24'
      );
      return;
    }

    const activePlayer = p.jugadorActivoRef.current;
    const liveUnits = p.unitsRef.current;

    if (p.hechizoEnEspera) {
      const spell = CATALOG_GRIMOIRE_SPELLS[p.hechizoEnEspera];
      if (!spell) {
        p.setHechizoEnEspera(null);
        return;
      }

      const liveTarget = liveUnits.find((u) => u.id === unit.id);
      if (!liveTarget || unit.hpActual <= 0 || liveTarget.hpActual <= 0) {
        gameAudio.playErrorBuzz();
        p.triggerBattleMessage('El objetivo seleccionado ya ha caído en combate.', '#ef4444');
        return;
      }

      if (p.hechizoEnEspera === 'rayo' && liveTarget.dueño === activePlayer) {
        gameAudio.playErrorBuzz();
        p.triggerBattleMessage(
          'Relámpago solo puede ser lanzado contra una unidad enemiga.',
          '#ef4444'
        );
        return;
      }
      if (p.hechizoEnEspera === 'escudo' && liveTarget.dueño !== activePlayer) {
        gameAudio.playErrorBuzz();
        p.triggerBattleMessage('Escudo solo puede ser otorgado a una unidad aliada.', '#ef4444');
        return;
      }
      if (p.hechizoEnEspera === 'juicio' && (liveTarget.dueño === activePlayer || liveTarget.esMaestra)) {
        gameAudio.playErrorBuzz();
        p.triggerBattleMessage('Juicio solo destruye criaturas enemigas no Maestras.', '#ef4444');
        return;
      }
      if (p.hechizoEnEspera === 'vinculo' && (liveTarget.dueño !== activePlayer || liveTarget.esMaestra)) {
        gameAudio.playErrorBuzz();
        p.triggerBattleMessage(
          'Vínculo requiere sacrificar una criatura aliada no Maestra.',
          '#ef4444'
        );
        return;
      }
      if (p.hechizoEnEspera === 'prision' && (liveTarget.dueño === activePlayer || liveTarget.esMaestra)) {
        gameAudio.playErrorBuzz();
        p.triggerBattleMessage(
          'Prisión solo se puede aplicar a criaturas enemigas no Maestras.',
          '#ef4444'
        );
        return;
      }
      if (p.hechizoEnEspera === 'transposicion') {
        const myMaster = liveUnits.find((u) => u.dueño === activePlayer && u.esMaestra && u.hpActual > 0);
        if (myMaster && liveTarget.id === myMaster.id) {
          gameAudio.playErrorBuzz();
          p.triggerBattleMessage(
            'Selecciona otra unidad en el tablero para intercambiar posición con tu Soberano.',
            '#ef4444'
          );
          return;
        }
      }

      p.castSpellOnTarget(liveTarget);
      return;
    }

    if (p.selectedUnitIdRef.current === unit.id) {
      gameAudio.playCrispClick();
      p.clearSelection();
      p.triggerBattleMessage('Selección cancelada', '#94a3b8');
      return;
    }

    const liveClickedUnit = liveUnits.find((u) => u.id === unit.id);
    if (!liveClickedUnit || unit.hpActual <= 0 || liveClickedUnit.hpActual <= 0) {
      return;
    }

    if (liveClickedUnit.dueño === activePlayer && liveClickedUnit.isFrozen) {
      gameAudio.playErrorBuzz();
      p.triggerBattleMessage(
        `❄️ ${liveClickedUnit.nombre} está congelada y no puede actuar este turno.`,
        '#38bdf8'
      );
      return;
    }

    if (liveClickedUnit.dueño === activePlayer && liveClickedUnit.yaSeMovio) {
      gameAudio.playCrispClick();
      p.triggerBattleMessage(
        `⏳ ${liveClickedUnit.nombre} ya actuó o descansa tras ser invocada este turno.`,
        '#94a3b8'
      );
      return;
    }

    if (
      liveClickedUnit.dueño === activePlayer &&
      liveClickedUnit.hpActual > 0 &&
      !liveClickedUnit.yaSeMovio &&
      !liveClickedUnit.isFrozen
    ) {
      gameAudio.playCrispClick();
      p.selectedUnitIdRef.current = liveClickedUnit.id;
      p.setSelectedUnitId(liveClickedUnit.id);

      const moves = computeReachableMoveHexes(liveClickedUnit, liveUnits);
      const attacks: number[] = [];

      const occupiedHexMap = new Map<number, UnitData>();
      liveUnits.forEach((u) => occupiedHexMap.set(u.posicion, u));

      Object.keys(HEX_MAP).forEach((k) => {
        const id = parseInt(k, 10);
        if (getHexDistance(liveClickedUnit.posicion, id) === 1) {
          const occ = occupiedHexMap.get(id);
          if (occ && occ.dueño !== activePlayer && occ.hpActual > 0) {
            attacks.push(id);
          }
        }
      });

      p.cellMovRef.current = moves;
      p.setCellMov(moves);
      p.cellAtqRef.current = attacks;
      p.setCellAtq(attacks);
    } else if (liveClickedUnit.dueño !== activePlayer && p.selectedUnitIdRef.current) {
      const selected = liveUnits.find((u) => u.id === p.selectedUnitIdRef.current);
      if (
        selected &&
        selected.hpActual > 0 &&
        liveClickedUnit.hpActual > 0 &&
        !selected.yaSeMovio &&
        !selected.isFrozen &&
        getHexDistance(selected.posicion, liveClickedUnit.posicion) === 1
      ) {
        p.clearSelection();
        p.executeMeleeAttack(selected, liveClickedUnit);
      } else {
        gameAudio.playCrispClick();
        p.clearSelection();
      }
    }
  });

  const handleTileClick = useStableCallback((hexId: number) => {
    if (
      p.gameStatusRef.current !== 'PLAYING' ||
      p.isCombatActionLockedRef.current ||
      p.isAiRunningRef.current ||
      p.jugadorActivoRef.current !== 1
    ) {
      return;
    }

    if (p.invocacionPendienteRef.current) {
      if (p.cellInvRef.current.includes(hexId)) {
        if (p.unitsRef.current.some((u) => u.posicion === hexId)) {
          gameAudio.playErrorBuzz();
          p.triggerBattleMessage(
            '⚠️ Esa casilla acaba de ser ocupada. Elige otra casilla dorada libre.',
            '#fbbf24'
          );
          return;
        }
        const summonLevel = p.nivelPendienteRef.current;
        const summonMastery = p.maestriaPendienteRef.current;
        const pendingBanked = p.pendingBankedCrestRef.current;
        if (pendingBanked && (p.fichasRef.current.J1[pendingBanked.level] || 0) <= 0) {
          p.cancelInvocation();
          return;
        }
        p.invocacionPendienteRef.current = false;
        p.setInvocacionPendiente(false);
        p.cellInvRef.current = [];
        p.setCellInv([]);

        if (pendingBanked) {
          p.pendingBankedCrestRef.current = null;
          p.setIsBankedSummonPending(false);
          p.fichasRef.current = {
            ...p.fichasRef.current,
            J1: {
              ...p.fichasRef.current.J1,
              [pendingBanked.level]: Math.max(
                0,
                (p.fichasRef.current.J1[pendingBanked.level] || 0) - 1
              ),
            },
          };
          p.setFichas((prev) => ({
            ...prev,
            J1: {
              ...prev.J1,
              [pendingBanked.level]: Math.max(0, (prev.J1[pendingBanked.level] || 0) - 1),
            },
          }));
          if (pendingBanked.crestItem) {
            const targetCrestId = pendingBanked.crestItem.id;
            const idx = p.bankedCrestsJ1Ref.current.findIndex((c) => c.id === targetCrestId);
            if (idx !== -1) {
              const nextCrests = [...p.bankedCrestsJ1Ref.current];
              nextCrests.splice(idx, 1);
              p.bankedCrestsJ1Ref.current = nextCrests;
              p.setBankedCrestsJ1(nextCrests);
            }
          }
        }

        gameAudio.playPowerupChime();
        let newUnit: UnitData;
        let summonedAnnouncement: string;

        const isTutorialBattle = Boolean(
          p.isTutorialBattleActiveRef.current || p.activeHouseTutorial
        );
        const allyMaster = p.unitsRef.current.find(
          (u) => u.dueño === p.jugadorActivoRef.current && u.esMaestra
        );
        const allyMasterPassives = getUnitSovereignPassives(allyMaster);
        const orbsToApply = [...p.pendingSummonOrbsRef.current];
        let orbBonusHp = p.catalystBonusesRef.current.hp + allyMasterPassives.minionBonusHp;
        let orbBonusAtk = p.catalystBonusesRef.current.atk + allyMasterPassives.minionBonusAtk;
        orbsToApply.forEach((o) => {
          orbBonusHp += o.bonusHp || 0;
          orbBonusAtk += o.bonusAtk || 0;
        });

        if (summonLevel === 7) {
          const titanId = summonMastery || 6;
          const titanInfo =
            CATALOG_ASCENDED_TITANS.find((t) => t.id === titanId) || CATALOG_ASCENDED_TITANS[5];

          if (!isTutorialBattle) {
            p.setAchievements((prev) =>
              prev.map((a) =>
                a.id === 'ach_triple' ? { ...a, progress: 1, isUnlocked: true } : a
              )
            );
            p.setDailyContracts((prev) =>
              prev.map((c) =>
                c.id === 'contract_titan_awakening'
                  ? {
                      ...c,
                      currentCount: Math.min(c.targetCount, c.currentCount + 1),
                      isCompleted: true,
                    }
                  : c
              )
            );
          }
          const titanHasOrbShield = hasShieldOrb(orbsToApply);
          summonedAnnouncement = `¡TITÁN ASCENDIDO: ${titanInfo.name.toUpperCase()}! (Descansa este turno)`;
          newUnit = {
            id: `u_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            nombre: titanInfo.name,
            nivel: 7,
            rangoNombre: `Ascendido (${titanInfo.roll})`,
            hpActual: titanInfo.hp + orbBonusHp,
            hpMax: titanInfo.hp + orbBonusHp,
            daño: titanInfo.atk + orbBonusAtk,
            dueño: p.jugadorActivoRef.current,
            posicion: hexId,
            yaSeMovio: true,
            esMaestra: false,
            esAscendido: true,
            ascendidoTipo: titanId,
            equippedOrbs: orbsToApply,
            ...(titanHasOrbShield ? { hasShield: true, shieldCharges: 1 } : {}),
          };

          if (titanId === 1) {
            const nextMana = p.updateManaSync((prev) => ({
              ...prev,
              J1: Math.min(10, prev.J1 + 2),
            }));
            if (!isTutorialBattle && nextMana.J1 >= 10) {
              p.syncAchievementsNow({ manaJ1: nextMana.J1 });
            }
            p.scheduleCombatFxTimeout(() => {
              p.spawnFloatingText('🌌 VACÍO: +2 MANÁ', hexId, '#38bdf8');
            }, 300);
            p.triggerBattleMessage(
              `🌌 ¡Poder Cósmico de ${titanInfo.name}: +2 de Maná acumulado!`,
              '#38bdf8'
            );
          } else if (titanId === 2) {
            p.updateUnitsSync((prev) =>
              prev.map((u) => {
                if (u.dueño === 1 && u.esMaestra && u.hpActual > 0) {
                  const nextCharges = (u.shieldCharges ?? (u.hasShield ? 1 : 0)) + 1;
                  return { ...u, hasShield: true, shieldCharges: nextCharges };
                }
                return u;
              })
            );
            p.scheduleCombatFxTimeout(() => {
              const king = p.unitsRef.current.find((u) => u.dueño === 1 && u.esMaestra);
              if (king) p.spawnFloatingText('🛡️ BARRERA SOLAR', king.posicion, '#fbbf24');
            }, 300);
            p.triggerBattleMessage(
              `🛡️ ¡Barrera Solar de ${titanInfo.name}: Escudo protector concedido a tu Soberano!`,
              '#fbbf24'
            );
          } else if (titanId === 3) {
            const hasEnemiesNow = p.unitsRef.current.some((u) => u.dueño === 2 && u.hpActual > 0);
            if (hasEnemiesNow) {
              p.setCombatLock(true);
              p.scheduleCombatFxTimeout(() => {
                if (
                  p.currentScreenRef.current !== 'COMBAT' ||
                  p.gameStatusRef.current !== 'PLAYING' ||
                  p.victoryHandledRef.current
                ) {
                  p.setCombatLock(false);
                  return;
                }
                const strike = resolveTitan3AbyssalStrikeTransition(p.unitsRef.current, 1, hexId);
                if (strike) {
                  p.updateUnitsSync(strike.nextUnits);
                  const { target: nearest, result: res } = strike;
                  if (res.effectiveDamage > 0 || res.defeatedMinion || res.defeatedMaster) {
                    p.recordBattleCombatStat({
                      damageDealt: res.effectiveDamage,
                      enemiesDefeated: res.defeatedMinion || res.defeatedMaster ? 1 : 0,
                    });
                  }
                  if (res.shieldBroken) gameAudio.playShieldBlock();
                  if (res.defeatedMinion && !isTutorialBattle) {
                    p.setDailyContracts((prev) =>
                      prev.map((c) =>
                        c.id === 'contract_minion_slayer'
                          ? {
                              ...c,
                              currentCount: Math.min(c.targetCount, c.currentCount + 1),
                              isCompleted: c.currentCount + 1 >= c.targetCount,
                            }
                          : c
                      )
                    );
                  }
                  p.spawnFloatingText(
                    res.shieldBroken
                      ? res.effectiveDamage === 0
                        ? '🛡️ BARRERA ABSORBIÓ'
                        : `🛡️ -${res.effectiveDamage} HP`
                      : res.defeatedMinion || res.defeatedMaster
                      ? `💀 DEVORADO (-${res.effectiveDamage})`
                      : res.phoenixResurrected
                      ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
                      : res.shadowOrbResurrected
                      ? '🌑 ¡CORONA DEL ABISMO (1 HP)!'
                      : `🌑 DEVORADO (-${res.effectiveDamage})`,
                    nearest.posicion,
                    res.shieldBroken
                      ? '#34d399'
                      : res.phoenixResurrected
                      ? '#f97316'
                      : res.shadowOrbResurrected
                      ? '#c084fc'
                      : '#a855f7'
                  );
                  const titanTargetColor = getCombatOwnerLogColor(nearest.dueño);
                  const titanStrikeSuffix =
                    res.defeatedMinion || res.defeatedMaster
                      ? ' y lo eliminó'
                      : res.phoenixResurrected
                      ? ' (¡el Fénix renace con 10 HP!)'
                      : res.shadowOrbResurrected
                      ? ' (¡la Corona del Abismo lo salva con 1 HP!)'
                      : '';
                  p.triggerBattleMessage(
                    res.shieldBroken
                      ? `🛡️ ¡El Escudo de ${nearest.nombre} absorbió el Golpe Abisal de ${titanInfo.name} (${res.effectiveDamage} HP)!`
                      : `🌑 ¡Golpe Abisal de ${titanInfo.name}: infligió ${res.effectiveDamage} de daño directo a ${nearest.nombre}${titanStrikeSuffix}!`,
                    res.shieldBroken
                      ? '#34d399'
                      : res.phoenixResurrected
                      ? '#f97316'
                      : COMBAT_PLAYER_LOG_COLOR,
                    res.shieldBroken
                      ? [
                          { text: '🛡️ ¡El Escudo de ' },
                          { text: nearest.nombre, color: titanTargetColor, bold: true },
                          {
                            text: ` absorbió el Golpe Abisal de ${titanInfo.name} (${res.effectiveDamage} HP)!`,
                          },
                        ]
                      : [
                          { text: `🌑 ¡Golpe Abisal de ${titanInfo.name}: infligió ` },
                          {
                            text: `-${res.effectiveDamage} HP`,
                            color: COMBAT_DAMAGE_LOG_COLOR,
                            bold: true,
                          },
                          { text: ' a ' },
                          { text: nearest.nombre, color: titanTargetColor, bold: true },
                          { text: `${titanStrikeSuffix}!` },
                        ]
                  );
                  if (strike.winner !== null) {
                    p.handleMasterDefeated(strike.winner);
                    return;
                  }
                }
                p.setCombatLock(false);
              }, 400);
            }
          } else if (titanId === 4) {
            const hasAdjacentEnemies = p.unitsRef.current.some(
              (u) => u.dueño === 2 && u.hpActual > 0 && getHexDistance(hexId, u.posicion) === 1
            );
            if (hasAdjacentEnemies) {
              p.setCombatLock(true);
              p.scheduleCombatFxTimeout(() => {
                if (
                  p.currentScreenRef.current !== 'COMBAT' ||
                  p.gameStatusRef.current !== 'PLAYING' ||
                  p.victoryHandledRef.current
                ) {
                  p.setCombatLock(false);
                  return;
                }
                const wrath = resolveTitan4ThunderWrathTransition(p.unitsRef.current, 1, hexId);
                p.updateUnitsSync(wrath.nextUnits);
                const thunderKills =
                  wrath.killedMinionCount + (wrath.defeatedEnemyMaster ? 1 : 0);
                if (wrath.totalDamage > 0 || thunderKills > 0) {
                  p.recordBattleCombatStat({
                    damageDealt: wrath.totalDamage,
                    enemiesDefeated: thunderKills,
                  });
                }
                if (wrath.shieldedHexes.length > 0) gameAudio.playShieldBlock();
                if (wrath.killedMinionCount > 0 && !isTutorialBattle) {
                  p.setDailyContracts((prev) =>
                    prev.map((c) =>
                      c.id === 'contract_minion_slayer'
                        ? {
                            ...c,
                            currentCount: Math.min(
                              c.targetCount,
                              c.currentCount + wrath.killedMinionCount
                            ),
                            isCompleted:
                              c.currentCount + wrath.killedMinionCount >= c.targetCount,
                          }
                        : c
                    )
                  );
                }
                wrath.shieldedHexes.forEach((entry) =>
                  p.spawnFloatingText(
                    entry.dmg === 0 ? '🛡️ BARRERA ABSORBIÓ' : `🛡️ -${entry.dmg} HP`,
                    entry.pos,
                    '#34d399'
                  )
                );
                wrath.stunnedHexes.forEach((entry) =>
                  p.spawnFloatingText(`⚡ ATURDIDO (-${entry.dmg})`, entry.pos, '#60a5fa')
                );
                wrath.killedHexes.forEach((entry) =>
                  p.spawnFloatingText(`💀 FULMINADO (-${entry.dmg})`, entry.pos, '#60a5fa')
                );
                wrath.revivedHexes.forEach((entry) =>
                  p.spawnFloatingText(
                    entry.kind === 'PHOENIX'
                      ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
                      : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
                    entry.pos,
                    entry.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
                  )
                );
                p.triggerBattleMessage(
                  `⚡ ¡Cólera del Trueno de ${titanInfo.name}: descargó su rayo sobre los enemigos adyacentes!`,
                  '#60a5fa'
                );
                if (wrath.winner !== null) {
                  p.handleMasterDefeated(wrath.winner);
                } else {
                  p.setCombatLock(false);
                }
              }, 350);
            }
          } else if (titanId === 5) {
            p.updateUnitsSync((prev) =>
              prev.map((u) =>
                u.dueño === 1 && u.esMaestra && u.hpActual > 0
                  ? { ...u, hpActual: Math.min(u.hpMax, u.hpActual + 4) }
                  : u
              )
            );
            p.scheduleCombatFxTimeout(() => {
              const king = p.unitsRef.current.find((u) => u.dueño === 1 && u.esMaestra);
              if (king) p.spawnFloatingText('🔥 LLAMA VITAL (+4 HP)', king.posicion, '#f97316');
            }, 300);
            p.triggerBattleMessage(
              `🔥 ¡Renacer Ígneo de ${titanInfo.name}: bendición vital al Soberano y aura de resurrección!`,
              '#f97316'
            );
          } else if (titanId === 6) {
            p.setCombatLock(true);
            p.scheduleCombatFxTimeout(() => {
              if (
                p.currentScreenRef.current !== 'COMBAT' ||
                p.gameStatusRef.current !== 'PLAYING' ||
                p.victoryHandledRef.current
              ) {
                p.setCombatLock(false);
                return;
              }
              p.updateUnitsSync((prev) => resolveTitan6GlobalShieldTransition(prev, 1));
              p.spawnFloatingText('⚖️ JUICIO: ESCUDO GLOBAL', hexId, '#e2e8f0');
              p.triggerBattleMessage(
                `⚖️ ¡Sentencia Celestial de ${titanInfo.name}: Escudo protector a todo el ejército aliado!`,
                '#e2e8f0'
              );
              p.setCombatLock(false);
            }, 300);
          }
        } else {
          const activeP = p.jugadorActivoRef.current;
          const stats = calculateCreatureStats(summonLevel, summonMastery);
          const refList = activeP === 1 ? CATALOG_CREATURES_J1 : CATALOG_CREATURES_J2;
          const catalogEntry = refList.find((c) => c.nivel === summonLevel);
          const creatureTitle = catalogEntry ? catalogEntry.nombre : `Guardián L${summonLevel}`;
          const finalHp = stats.hp + orbBonusHp;
          const finalAtk = stats.atk + orbBonusAtk;
          const orbBadge =
            orbsToApply.length > 0 ? ` (+${orbBonusHp}HP/+${orbBonusAtk}ATK por Orbes)` : '';
          const minionHasOrbShield = hasShieldOrb(orbsToApply);
          summonedAnnouncement = `¡Has invocado a ${creatureTitle.toUpperCase()} (${stats.rangoNombre})${orbBadge}${
            minionHasOrbShield ? ' [🛡️ Escudo]' : ''
          }! (Descansa este turno)`;

          newUnit = {
            id: `u_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            nombre: `${creatureTitle} [${stats.rangoNombre}]`,
            nivel: summonLevel,
            maestria: summonMastery,
            rangoNombre: stats.rangoNombre,
            hpActual: finalHp,
            hpMax: finalHp,
            daño: finalAtk,
            dueño: activeP,
            posicion: hexId,
            yaSeMovio: true,
            esMaestra: false,
            esAscendido: false,
            equippedOrbs: orbsToApply,
            ...(minionHasOrbShield ? { hasShield: true, shieldCharges: 1 } : {}),
          };
        }

        p.recordBattleCombatStat({ minionsSummoned: 1 });
        if (!isTutorialBattle) {
          if (summonLevel === 7) {
            p.statsTitansAwakenedRef.current = p.statsTitansAwakenedRef.current + 1;
            p.setStatsTitansAwakened(p.statsTitansAwakenedRef.current);
            p.syncSovereignUnlocksNow({ statsTitansAwakened: p.statsTitansAwakenedRef.current });
          } else {
            p.setStatsMinionsSummoned((prev) => prev + 1);
          }

          if (p.activeCampaignIndex === 2) {
            p.setDailyContracts((prev) =>
              prev.map((c) =>
                c.id === 'contract_camp3_recruit'
                  ? {
                      ...c,
                      currentCount: Math.min(c.targetCount, c.currentCount + 1),
                      isCompleted: c.currentCount + 1 >= c.targetCount,
                    }
                  : c
              )
            );
          }
        }
        const updatedUnitsAfterSummon = p.updateUnitsSync((prev) => [...prev, newUnit]);
        p.setLastPlayerMoveAction(null);
        if (hasCadetManaOrb(orbsToApply)) {
          const nextManaAfterCadet = p.updateManaSync((prev) => ({
            ...prev,
            J1: Math.min(10, prev.J1 + 1),
          }));
          if (!isTutorialBattle && nextManaAfterCadet.J1 >= 10) {
            p.syncAchievementsNow({ manaJ1: nextManaAfterCadet.J1 });
          }
          p.scheduleCombatFxTimeout(() => {
            p.spawnFloatingText('⚡ ORBE: +1 MANÁ', hexId, '#38bdf8');
          }, 220);
        }
        const myMinionsAfterSummon = updatedUnitsAfterSummon.filter(
          (u) => u.dueño === 1 && !u.esMaestra
        ).length;
        if (!isTutorialBattle && myMinionsAfterSummon >= 4) {
          p.syncAchievementsNow({ myMinionsCount: myMinionsAfterSummon });
        }
        p.spawnFloatingText(`+${newUnit.nombre}`, hexId, '#38bdf8');
        if (orbBonusHp > 0 || orbBonusAtk > 0 || hasShieldOrb(orbsToApply)) {
          p.scheduleCombatFxTimeout(() => {
            p.spawnFloatingText(
              hasShieldOrb(orbsToApply)
                ? `🛡️ ESCUDO ORBE: +${orbBonusHp}HP / +${orbBonusAtk}ATK`
                : `🔮 ORBE: +${orbBonusHp}HP / +${orbBonusAtk}ATK`,
              hexId,
              hasShieldOrb(orbsToApply) ? '#34d399' : '#c084fc'
            );
          }, 350);
        }
        p.triggerBattleMessage(summonedAnnouncement, '#38bdf8');
        p.checkTutorialStepProgression('SUMMON');
        p.pendingSummonOrbsRef.current = [];
        p.catalystBonusesRef.current = { hp: 0, atk: 0 };
        p.cancelInvocation();
      } else {
        p.triggerBattleMessage(
          'Solo puedes interactuar con las casillas doradas de invocación o "Guardar Ficha".',
          '#fbbf24'
        );
      }
      return;
    }

    if (p.hechizoEnEspera) {
      p.triggerBattleMessage(
        'Selecciona una ficha objetivo en el tablero o pulsa CANCELAR HECHIZO.',
        '#f87171'
      );
      gameAudio.playErrorBuzz();
      return;
    }

    const clickedRune = p.specialRunes.find((r) => r.hexId === hexId);
    if (clickedRune) {
      gameAudio.playCrispClick();
      p.triggerBattleMessage(
        `${clickedRune.symbol} ${clickedRune.title}: ${clickedRune.desc}`,
        clickedRune.emissive
      );
      p.spawnFloatingText(
        `${clickedRune.symbol} ${clickedRune.title.split(' ')[0]}`,
        hexId,
        clickedRune.emissive
      );
    }

    const activeSelectedId = p.selectedUnitIdRef.current;
    if (activeSelectedId && p.cellMovRef.current.includes(hexId)) {
      const liveUnits = p.unitsRef.current.length > 0 ? p.unitsRef.current : p.units;
      const movingUnit = liveUnits.find((u) => u.id === activeSelectedId);
      const hexOccupied = liveUnits.some((u) => u.posicion === hexId);
      p.clearSelection();
      if (!movingUnit || movingUnit.hpActual <= 0 || movingUnit.yaSeMovio || movingUnit.isFrozen || hexOccupied) {
        return;
      }

      gameAudio.playConfirmSelect();
      p.setLastPlayerMoveAction({
        unitId: activeSelectedId,
        fromHex: movingUnit.posicion,
        toHex: hexId,
      });

      p.updateUnitsSync((prev) =>
        prev.map((u) => (u.id === activeSelectedId ? { ...u, posicion: hexId, yaSeMovio: true } : u))
      );
      p.spawnFloatingText(`👟 ${movingUnit.nombre}`, hexId, '#38bdf8');
      p.triggerBattleMessage(
        `👟 Has movido a ${movingUnit.nombre}. (¡Puedes pulsar Deshacer si fue un error!)`,
        '#38bdf8'
      );
      p.checkTutorialStepProgression('MOVE');
    } else if (activeSelectedId && !p.cellMovRef.current.includes(hexId)) {
      const liveUnits = p.unitsRef.current;
      const selectedU = liveUnits.find((u) => u.id === activeSelectedId);
      const rivalGravityMasters = liveUnits.filter(
        (u) =>
          u.dueño !== p.jugadorActivoRef.current &&
          u.esMaestra &&
          u.hpActual > 0 &&
          (u.gravityTurns || 0) > 0
      );
      const blockedByGravity =
        selectedU &&
        getHexDistance(selectedU.posicion, hexId) <= 3 &&
        rivalGravityMasters.some((gm) => getHexDistance(gm.posicion, hexId) === 1);

      if (blockedByGravity) {
        gameAudio.playErrorBuzz();
        p.triggerBattleMessage(
          '🌌 ¡El campo de Gravedad bloquea el acceso a las casillas adyacentes al Soberano rival!',
          '#818cf8'
        );
      } else {
        gameAudio.playCrispClick();
      }
      p.clearSelection();
    }
  });

  const executeAITurn = () => {
    runAiTurn({
      isAiRunningRef: p.isAiRunningRef,
      jugadorActivoRef: p.jugadorActivoRef,
      setJugadorActivo: p.setJugadorActivo,
      dispatchCombatPhase: p.dispatchCombatPhase,
      setCombatLock: p.setCombatLock,
      unitsRef: p.unitsRef,
      updateUnitsSync: p.updateUnitsSync,
      manaRef: p.manaRef,
      setMana: p.setMana,
      currentAiTacticRef: p.currentAiTacticRef,
      currentAiSpellsRef: p.currentAiSpellsRef,
      aiDrawPileRef: p.aiDrawPileRef,
      aiDrawPile: p.aiDrawPile,
      setAiDrawPile: p.setAiDrawPile,
      aiUsedPileRef: p.aiUsedPileRef,
      aiUsedPile: p.aiUsedPile,
      setAiUsedPile: p.setAiUsedPile,
      aiConsecutiveWhiffsRef: p.aiConsecutiveWhiffsRef,
      activeCampaignIndex: p.activeCampaignIndex,
      nextCampaignRandom: p.nextCampaignRandom,
      rollDieWithCampaignRng: p.rollDieWithCampaignRng,
      specialRunes: p.specialRunes,
      cityTimeOfDay: p.cityTimeOfDay,
      aiTimeoutsRef: p.aiTimeoutsRef,
      setAscendedCutscene: p.setAscendedCutscene,
      registerAscendedCutsceneCloseCallback: p.registerAscendedCutsceneCloseCallback,
      fichasRef: p.fichasRef,
      setFichas: p.setFichas,
      aiBankedCrestsRef: p.aiBankedCrestsRef,
      setDadosLanzados: p.setDadosLanzados,
      setResultadoDados: p.setResultadoDados,
      spawnFloatingText: p.spawnFloatingText,
      triggerSpellVFX: p.triggerSpellVFX,
      triggerBattleMessage: p.triggerBattleMessage,
      handleMasterDefeated: p.handleMasterDefeated,
      cancelInvocation: p.cancelInvocation,
      clearSelection: p.clearSelection,
      onRecordCombatStats: p.recordBattleCombatStat,
    });
  };

  const passTurn = useStableCallback(() => {
    if (
      p.gameStatusRef.current !== 'PLAYING' ||
      p.isAiRunningRef.current ||
      p.isCombatActionLockedRef.current
    ) {
      return;
    }

    p.setAscendedCutscene(null);
    p.setLastPlayerMoveAction(null);
    p.cancelInvocation();
    p.clearSelection();
    p.setHechizoEnEspera(null);
    p.setModalEscalera(null);
    p.setDadosLanzados(false);
    p.setResultadoDados([]);
    p.dispatchCombatPhase?.({ type: 'BEGIN_TURN_TRANSITION' });
    p.setCombatLock(true);

    const currentP = p.jugadorActivoRef.current;

    const currentUnitsSnapshot = p.unitsRef.current.length > 0 ? p.unitsRef.current : p.units;
    const endTurnRunes = resolveEndOfTurnRunes(currentUnitsSnapshot, currentP, p.specialRunes);

    endTurnRunes.runeEvents.forEach((evt) => {
      if (evt.type === 'LAVA') {
        p.spawnFloatingText('🔥 LAVA (-1 HP / +2 ATK)', evt.hexId, '#f97316');
        p.triggerBattleMessage(
          `🔥 ${evt.unitName} se impregna de Lava: -1 HP de quemadura pero +2 ATK en su próximo turno.`,
          '#f97316'
        );
      } else if (evt.type === 'HEAL') {
        p.spawnFloatingText('💧 MANANTIAL (+2 HP)', evt.hexId, '#10b981');
        p.triggerBattleMessage(
          `💧 Fuente de Manantial: ${evt.unitName} recupera +2 HP.`,
          '#10b981'
        );
      } else if (evt.type === 'MANA') {
        p.spawnFloatingText('⚡ MANÁ CÓSMICO (+1M)', evt.hexId, '#38bdf8');
        p.triggerBattleMessage(
          `⚡ Runa Cósmica: Otorga +1 Maná adicional al Invocador.`,
          '#38bdf8'
        );
      }
    });

    if (endTurnRunes.gainedMana > 0) {
      const playerKey = `J${currentP}` as 'J1' | 'J2';
      const nextMana = p.updateManaSync((m) => ({
        ...m,
        [playerKey]: Math.min(10, m[playerKey] + endTurnRunes.gainedMana),
      }));
      if (
        currentP === 1 &&
        nextMana.J1 >= 10 &&
        !p.isTutorialBattleActiveRef.current &&
        !p.activeHouseTutorial
      ) {
        p.syncAchievementsNow({ manaJ1: nextMana.J1 });
      }
    }

    const nextPlayer: 1 | 2 = currentP === 1 ? 2 : 1;
    p.jugadorActivoRef.current = nextPlayer;
    p.setJugadorActivo(nextPlayer);

    const startTurn = resolveStartOfTurnTransition(endTurnRunes.nextUnits, nextPlayer);
    if (startTurn.masterRegenAmount > 0 && startTurn.masterRegenHexId !== null) {
      p.spawnFloatingText(
        `💚 REGENERACIÓN (+${startTurn.masterRegenAmount} HP)`,
        startTurn.masterRegenHexId,
        '#34d399'
      );
    }
    p.updateUnitsSync(startTurn.nextUnits);

    p.triggerBattleMessage(`TURNO JUGADOR ${nextPlayer}`, nextPlayer === 1 ? '#38bdf8' : '#f43f5e');

    if (nextPlayer === 2) {
      p.scheduleCombatFxTimeout(() => {
        executeAITurn();
      }, 800);
    } else {
      p.dispatchCombatPhase?.({ type: 'START_PLAYER_TURN' });
      p.setCombatLock(false);
    }
  });

  return {
    undoLastPlayerMove,
    handleUnitClick,
    handleTileClick,
    passTurn,
  };
}
