import { MutableRefObject, Dispatch, SetStateAction } from 'react';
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
import { getHexDistance, HEX_MAP } from './hexGrid';
import {
  CATALOG_ASCENDED_TITANS,
  CATALOG_CREATURES_J2,
  calculateCreatureStats,
} from './gameCatalogData';
import {
  AiSpellDecision,
  AiTactic,
  assessAiBoardSituation,
  planBestAiSpell,
  scoreAiSummonHex,
  selectNextAiUnitAndPlan,
} from './aiPlanner';
import {
  hasCadetManaOrb,
  hasGlacialAuraOrb,
  hasShieldOrb,
} from './tacticalCombatFormulas';
import { getUnitSovereignPassives } from './sovereignPassives';
import {
  CombatPhaseEvent,
  CombatTurnPhase,
  analyzeDiceCombination,
  applySymmetricWhiffProtection,
  resolveChainLightningBounceTransition,
  resolveEndOfTurnRunes,
  resolveMeleeAttackTransition,
  resolveStartOfTurnTransition,
} from './combatStateMachine';
import {
  resolveEscudoSpellTransition,
  resolveGravedadSpellTransition,
  resolveInstantEliminationSpellTransition,
  resolveIraRaSpellTransition,
  resolvePrisionSpellTransition,
  resolveRayoSpellTransition,
  resolveTitan3AbyssalStrikeTransition,
  resolveTitan4ThunderWrathTransition,
  resolveTitan6GlobalShieldTransition,
  resolveTormentaSpellTransition,
  resolveTransposicionSpellTransition,
  resolveVinculoSpellTransition,
} from './combatSpellTransitions';
import {
  COMBAT_DAMAGE_LOG_COLOR,
  COMBAT_PLAYER_LOG_COLOR,
  COMBAT_RIVAL_LOG_COLOR,
  CombatLogSegment,
  getCombatOwnerLogColor,
} from './BattleFeedbackContext';
import { gameAudio } from './utils';

export interface AscendedCutsceneState {
  titan: (typeof CATALOG_ASCENDED_TITANS)[0];
  ownerName: string;
  isPlayer: boolean;
}

export interface AiTurnRunnerParams {
  isAiRunningRef: MutableRefObject<boolean>;
  jugadorActivoRef: MutableRefObject<1 | 2>;
  setJugadorActivo: Dispatch<SetStateAction<1 | 2>>;
  dispatchCombatPhase?: (event: CombatPhaseEvent) => CombatTurnPhase;
  setCombatLock: (locked: boolean) => void;
  unitsRef: MutableRefObject<UnitData[]>;
  updateUnitsSync: (updater: UnitData[] | ((prev: UnitData[]) => UnitData[])) => UnitData[];
  manaRef: MutableRefObject<{ J1: number; J2: number }>;
  setMana: Dispatch<SetStateAction<{ J1: number; J2: number }>>;
  currentAiTacticRef: MutableRefObject<AiTactic>;
  currentAiSpellsRef: MutableRefObject<string[]>;
  aiDrawPileRef: MutableRefObject<DieData[]>;
  aiDrawPile: DieData[];
  setAiDrawPile: Dispatch<SetStateAction<DieData[]>>;
  aiUsedPileRef: MutableRefObject<DieData[]>;
  aiUsedPile: DieData[];
  setAiUsedPile: Dispatch<SetStateAction<DieData[]>>;
  aiConsecutiveWhiffsRef?: MutableRefObject<number>;
  activeCampaignIndex: number;
  nextCampaignRandom?: (campIdx: number) => number;
  rollDieWithCampaignRng: (campIdx: number) => number;
  specialRunes: SpecialHexRune[];
  cityTimeOfDay: 0 | 1 | 2;
  aiTimeoutsRef: MutableRefObject<number[]>;
  setAscendedCutscene: Dispatch<SetStateAction<AscendedCutsceneState | null>>;
  registerAscendedCutsceneCloseCallback?: (cb: (() => void) | null) => void;
  fichasRef: MutableRefObject<{ J1: Record<number, number>; J2: Record<number, number> }>;
  setFichas: Dispatch<
    SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  aiBankedCrestsRef?: MutableRefObject<BankedCrestItem[]>;
  setDadosLanzados: Dispatch<SetStateAction<boolean>>;
  setResultadoDados: Dispatch<SetStateAction<RolledDieResult[]>>;
  spawnFloatingText: (text: string, hexId: number, color?: string) => void;
  triggerSpellVFX?: (type: SpellVFX['type'], hexId: number, color?: string) => void;
  triggerBattleMessage: (text: string, color?: string, segments?: CombatLogSegment[]) => void;
  handleMasterDefeated: (winner: 1 | 2 | 'DRAW') => void;
  cancelInvocation: () => void;
  clearSelection: () => void;
  onRecordCombatStats?: (delta: Partial<BattleCombatStats>) => void;
}

export function runAiTurn({
  isAiRunningRef,
  jugadorActivoRef,
  setJugadorActivo,
  dispatchCombatPhase,
  setCombatLock,
  unitsRef,
  updateUnitsSync,
  manaRef,
  setMana,
  currentAiTacticRef,
  currentAiSpellsRef,
  aiDrawPileRef,
  aiDrawPile,
  setAiDrawPile,
  aiUsedPileRef,
  aiUsedPile,
  setAiUsedPile,
  aiConsecutiveWhiffsRef,
  activeCampaignIndex,
  nextCampaignRandom,
  rollDieWithCampaignRng,
  specialRunes,
  cityTimeOfDay,
  aiTimeoutsRef,
  setAscendedCutscene,
  registerAscendedCutsceneCloseCallback,
  fichasRef,
  setFichas,
  aiBankedCrestsRef,
  setDadosLanzados,
  setResultadoDados,
  spawnFloatingText,
  triggerSpellVFX,
  triggerBattleMessage,
  handleMasterDefeated,
  cancelInvocation,
  clearSelection,
  onRecordCombatStats,
}: AiTurnRunnerParams): void {
  // Evitar ejecución duplicada de IA o ejecución fuera de turno
  if (isAiRunningRef.current || jugadorActivoRef.current !== 2) return;
  isAiRunningRef.current = true;

  const rand = () => (nextCampaignRandom ? nextCampaignRandom(activeCampaignIndex) : Math.random());

  gameAudio.playConfirmSelect();
  const initialAiMaster = unitsRef.current.find((u) => u.dueño === 2 && u.esMaestra);
  const playerMaster = unitsRef.current.find((u) => u.dueño === 1 && u.esMaestra);

  if (!initialAiMaster) {
    isAiRunningRef.current = false;
    setCombatLock(false);
    return;
  }
  let aiMaster: UnitData = initialAiMaster;

  const updateManaSync = (
    updater: (prev: { J1: number; J2: number }) => { J1: number; J2: number }
  ): { J1: number; J2: number } => {
    const nextMana = updater(manaRef.current);
    manaRef.current = nextMana;
    setMana(nextMana);
    return nextMana;
  };

  const updateFichasJ2Sync = (
    updater: (prevJ2: Record<number, number>) => Record<number, number>
  ): Record<number, number> => {
    const nextJ2 = updater(fichasRef.current.J2);
    const nextFichas = { ...fichasRef.current, J2: nextJ2 };
    fichasRef.current = nextFichas;
    setFichas(nextFichas);
    return nextJ2;
  };

  const aiTactic = currentAiTacticRef.current;
  const aiSpells = currentAiSpellsRef.current;
  const aiMasterPassives = getUnitSovereignPassives(aiMaster);
  let castedTranspositionThisTurn = false;

  /**
   * Ejecutor unificado de conjuros de la IA sobre las mismas transiciones puras
   * de `combatSpellTransitions.ts` que usa el Jugador 1.
   */
  const executeAiSpell = (decision: AiSpellDecision): 'CONTINUE' | 'MATCH_ENDED' => {
    const liveUnits = unitsRef.current;
    const liveAiMaster = liveUnits.find((u) => u.dueño === 2 && u.esMaestra);
    const livePlayerMaster = liveUnits.find((u) => u.dueño === 1 && u.esMaestra);
    if (!liveAiMaster || !livePlayerMaster || liveAiMaster.hpActual <= 0 || livePlayerMaster.hpActual <= 0) {
      return 'CONTINUE';
    }
    if (manaRef.current.J2 < decision.cost) return 'CONTINUE';

    aiMaster = liveAiMaster;

    switch (decision.spellId) {
      case 'supremo': {
        const target =
          liveUnits.find(
            (u) => u.id === decision.targetUnitId && u.dueño === 1 && !u.esMaestra && u.hpActual > 0
          ) ||
          liveUnits
            .filter((u) => u.dueño === 1 && !u.esMaestra && u.hpActual > 0)
            .sort((a, b) => b.nivel - a.nivel || b.hpActual - a.hpActual)[0];
        if (!target) return 'CONTINUE';
        const supremo = resolveInstantEliminationSpellTransition(liveUnits, target.id);
        if (!supremo) return 'CONTINUE';

        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 5) }));
        gameAudio.playChiptuneExplosion();
        triggerSpellVFX?.('supremo', target.posicion, '#fbbf24');
        updateUnitsSync(supremo.nextUnits);

        if (supremo.revive) {
          gameAudio.playVictoryFanfare();
          spawnFloatingText(
            supremo.revive.kind === 'PHOENIX'
              ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
              : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
            target.posicion,
            supremo.revive.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
          );
          triggerBattleMessage(
            `🌟 ¡El Rival lanza Sentencia Sagrada, pero ${target.nombre} resucita con ${supremo.revive.reviveHp} HP!`,
            '#f97316'
          );
        } else {
          spawnFloatingText('¡FULMINADO!', target.posicion, '#fbbf24');
          triggerBattleMessage(
            `🌟 ¡Sentencia Sagrada rival destruyó a ${target.nombre}!`,
            COMBAT_RIVAL_LOG_COLOR,
            [
              { text: '🌟 ¡Sentencia Sagrada rival destruyó a ' },
              { text: target.nombre, color: getCombatOwnerLogColor(target.dueño), bold: true },
              { text: '!' },
            ]
          );
        }
        return 'CONTINUE';
      }

      case 'juicio': {
        const target = liveUnits.find(
          (u) => u.id === decision.targetUnitId && u.dueño === 1 && !u.esMaestra && u.hpActual > 0
        );
        if (!target) return 'CONTINUE';
        const hasAdjacentAlly = liveUnits.some(
          (au) => au.dueño === 2 && au.hpActual > 0 && getHexDistance(au.posicion, target.posicion) === 1
        );
        if (!hasAdjacentAlly) return 'CONTINUE';
        const juicio = resolveInstantEliminationSpellTransition(liveUnits, target.id);
        if (!juicio) return 'CONTINUE';

        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 4) }));
        gameAudio.playSwordClash();
        triggerSpellVFX?.('juicio', target.posicion, '#fbbf24');
        updateUnitsSync(juicio.nextUnits);

        if (juicio.revive) {
          gameAudio.playVictoryFanfare();
          spawnFloatingText(
            juicio.revive.kind === 'PHOENIX'
              ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
              : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
            target.posicion,
            juicio.revive.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
          );
        } else {
          spawnFloatingText('⚖️ ¡JUICIO RIVAL!', target.posicion, '#fbbf24');
          triggerBattleMessage(
            `⚖️ ¡Juicio rival eliminó a ${target.nombre}!`,
            COMBAT_RIVAL_LOG_COLOR,
            [
              { text: '⚖️ ¡Juicio rival eliminó a ' },
              { text: target.nombre, color: getCombatOwnerLogColor(target.dueño), bold: true },
              { text: '!' },
            ]
          );
        }
        return 'CONTINUE';
      }

      case 'vinculo': {
        const sacrifice = liveUnits.find(
          (u) => u.id === decision.targetUnitId && u.dueño === 2 && !u.esMaestra
        );
        if (!sacrifice) return 'CONTINUE';

        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 2) }));
        gameAudio.playPowerupChime();
        triggerSpellVFX?.('vinculo', sacrifice.posicion, '#f43f5e');
        triggerSpellVFX?.('escudo', liveAiMaster.posicion, '#10b981');
        spawnFloatingText('+5 HP', liveAiMaster.posicion, '#10b981');
        triggerBattleMessage(
          `🩸 ¡Vínculo rival: sacrificó a ${sacrifice.nombre} (+5 HP a su Soberano)!`,
          '#f43f5e'
        );
        updateUnitsSync((prev) => resolveVinculoSpellTransition(prev, 2, sacrifice.id));
        return 'CONTINUE';
      }

      case 'transposicion': {
        if (castedTranspositionThisTurn || !decision.swapAllyId) return 'CONTINUE';
        const swapAlly = liveUnits.find(
          (u) => u.id === decision.swapAllyId && u.dueño === 2 && u.id !== liveAiMaster.id
        );
        if (!swapAlly) return 'CONTINUE';
        const swap = resolveTransposicionSpellTransition(liveUnits, 2, swapAlly.id);
        if (!swap) return 'CONTINUE';

        castedTranspositionThisTurn = true;
        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 3) }));
        gameAudio.playConfirmSelect();
        triggerSpellVFX?.('transposicion', swap.oldMasterPos, '#a78bfa');
        triggerSpellVFX?.('transposicion', swap.oldTargetPos, '#a78bfa');
        spawnFloatingText('🔄 TRANSPOSICIÓN', swap.oldTargetPos, '#a78bfa');
        triggerBattleMessage(
          '🔄 ¡El Rival usó Transposición para reposicionar estratégicamente a su Soberano!',
          '#a78bfa'
        );
        updateUnitsSync(swap.nextUnits);
        return 'CONTINUE';
      }

      case 'gravedad': {
        const gravity = resolveGravedadSpellTransition(liveUnits, 2);
        if (!gravity) return 'CONTINUE';
        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 3) }));
        gameAudio.playShieldBlock();
        updateUnitsSync(gravity.nextUnits);

        gravity.repelledHexes.forEach((destHex) => {
          spawnFloatingText('🌌 REPELIDO', destHex, '#818cf8');
        });
        spawnFloatingText('🌌 GRAVEDAD RIVAL (2T)', gravity.master.posicion, '#818cf8');
        triggerSpellVFX?.('gravedad', gravity.master.posicion, '#818cf8');
        triggerBattleMessage(
          gravity.pushedCount > 0
            ? `🌌 ¡El Rival activa Gravedad: repele a ${gravity.pushedCount} unidad(es) y bloquea sus flancos!`
            : '🌌 ¡El Rival activa Gravedad protectora alrededor de su Soberano!',
          '#818cf8'
        );
        return 'CONTINUE';
      }

      case 'escudo': {
        const shieldTarget =
          liveUnits.find((u) => u.id === decision.targetUnitId && u.dueño === 2) || liveAiMaster;
        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 2) }));
        updateUnitsSync((prev) => resolveEscudoSpellTransition(prev, shieldTarget.id));
        triggerSpellVFX?.('escudo', shieldTarget.posicion, '#34d399');
        spawnFloatingText(
          shieldTarget.esMaestra ? '🛡️ BASTIÓN SAGRADO' : '🛡️ ESCUDO RIVAL',
          shieldTarget.posicion,
          '#38bdf8'
        );
        gameAudio.playShieldBlock();
        triggerBattleMessage(
          `🛡️ ¡El Rival protege a ${shieldTarget.nombre} con Escudo Sagrado!`,
          '#38bdf8'
        );
        return 'CONTINUE';
      }

      case 'prision': {
        const prisonTarget = liveUnits.find(
          (u) => u.id === decision.targetUnitId && u.dueño === 1 && !u.esMaestra && !u.isFrozen
        );
        if (!prisonTarget) return 'CONTINUE';

        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 3) }));
        gameAudio.playShieldBlock();
        triggerSpellVFX?.('prision', prisonTarget.posicion, '#94a3b8');
        spawnFloatingText('⛓️ PRISIÓN (2T)', prisonTarget.posicion, '#94a3b8');
        triggerBattleMessage(
          `⛓️ ¡Prisión rival inmovilizó a ${prisonTarget.nombre} por 2 turnos!`,
          COMBAT_RIVAL_LOG_COLOR,
          [
            { text: '⛓️ ¡Prisión rival inmovilizó a ' },
            { text: prisonTarget.nombre, color: getCombatOwnerLogColor(prisonTarget.dueño), bold: true },
            { text: ' por 2 turnos!' },
          ]
        );
        updateUnitsSync((prev) => resolvePrisionSpellTransition(prev, prisonTarget.id));
        return 'CONTINUE';
      }

      case 'tormenta': {
        const storm = resolveTormentaSpellTransition(liveUnits, 2);
        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 3) }));
        spawnFloatingText('🌪️ VENTISCA TOTAL (-1)', liveAiMaster.posicion, '#60a5fa');
        gameAudio.playChiptuneExplosion();
        triggerBattleMessage('¡El Rival desata Tormenta sobre todo tu ejército!', '#60a5fa');
        updateUnitsSync(storm.nextUnits);

        storm.hitEffects.forEach((fx) => {
          if (fx.shieldBroken) {
            gameAudio.playShieldBlock();
            spawnFloatingText(
              fx.effectiveDmg === 0 ? '🛡️ BARRERA ABSORBIÓ' : `🛡️ -${fx.effectiveDmg} HP`,
              fx.pos,
              '#34d399'
            );
          } else {
            spawnFloatingText(`-${fx.effectiveDmg} HP`, fx.pos, '#60a5fa');
          }
          triggerSpellVFX?.('rayo', fx.pos, '#60a5fa');
        });

        if (storm.revivedEntries.length > 0) {
          gameAudio.playVictoryFanfare();
          storm.revivedEntries.forEach((entry) => {
            spawnFloatingText(
              entry.kind === 'PHOENIX'
                ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
                : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
              entry.pos,
              entry.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
            );
          });
          triggerBattleMessage(
            storm.revivedEntries.some((e) => e.kind === 'PHOENIX')
              ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
              : '🌑 ¡La Corona del Abismo salva a una unidad con 1 HP!',
            '#f97316'
          );
        }

        if (storm.winner !== null) {
          handleMasterDefeated(storm.winner);
          isAiRunningRef.current = false;
          setCombatLock(false);
          return 'MATCH_ENDED';
        }
        return 'CONTINUE';
      }

      case 'ira_ra': {
        const chosenRow =
          decision.targetRow !== undefined
            ? decision.targetRow
            : HEX_MAP[livePlayerMaster.posicion]?.r ?? 0;
        const rowAnchorUnit =
          liveUnits.find((u) => u.dueño === 1 && HEX_MAP[u.posicion]?.r === chosenRow) ||
          livePlayerMaster;

        const ira = resolveIraRaSpellTransition(liveUnits, 2, chosenRow);
        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 4) }));
        spawnFloatingText('🔥 IRA DE RA', rowAnchorUnit.posicion, '#f97316');
        gameAudio.playChiptuneExplosion();
        triggerBattleMessage('¡El Rival detona Ira de Ra en toda la fila (-4 HP)!', '#f97316');
        updateUnitsSync(ira.nextUnits);

        ira.hitEffects.forEach((fx) => {
          if (fx.shieldBroken) {
            gameAudio.playShieldBlock();
            spawnFloatingText(
              fx.effectiveDmg === 0 ? '🛡️ BARRERA ABSORBIÓ' : `🛡️ -${fx.effectiveDmg} HP`,
              fx.pos,
              '#34d399'
            );
          } else {
            spawnFloatingText(`-${fx.effectiveDmg} HP`, fx.pos, '#f97316');
          }
          triggerSpellVFX?.('ira_ra', fx.pos, '#f97316');
        });

        if (ira.revivedEntries.length > 0) {
          gameAudio.playVictoryFanfare();
          ira.revivedEntries.forEach((entry) => {
            spawnFloatingText(
              entry.kind === 'PHOENIX'
                ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
                : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
              entry.pos,
              entry.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
            );
          });
          triggerBattleMessage(
            ira.revivedEntries.some((e) => e.kind === 'PHOENIX')
              ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
              : '🌑 ¡La Corona del Abismo salva a una unidad con 1 HP!',
            '#f97316'
          );
        }

        if (ira.winner !== null) {
          if (ira.winner === 'DRAW') {
            triggerBattleMessage(
              '⚖️ ¡EMPATE! Ambos Soberanos cayeron simultáneamente bajo la Ira de Ra.',
              '#fbbf24'
            );
          }
          handleMasterDefeated(ira.winner);
          isAiRunningRef.current = false;
          setCombatLock(false);
          return 'MATCH_ENDED';
        }
        return 'CONTINUE';
      }

      case 'rayo': {
        const target =
          liveUnits.find(
            (u) =>
              u.id === decision.targetUnitId &&
              u.dueño === 1 &&
              getHexDistance(liveAiMaster.posicion, u.posicion) <= 3
          ) || livePlayerMaster;
        const rayo = resolveRayoSpellTransition(liveUnits, 2, target.id);
        if (!rayo) return 'CONTINUE';

        updateManaSync((prev) => ({ ...prev, J2: Math.max(0, prev.J2 - 2) }));
        gameAudio.playArcadeLaser();
        triggerSpellVFX?.('rayo', target.posicion, '#38bdf8');
        updateUnitsSync(rayo.nextUnits);

        const aiRayoTargetColor = getCombatOwnerLogColor(target.dueño);
        if (rayo.spellDmg.shieldBroken) {
          gameAudio.playShieldBlock();
          spawnFloatingText('🛡️ BARRERA ANULÓ RELÁMPAGO', target.posicion, '#34d399');
          triggerBattleMessage(
            `🛡️ ¡La Barrera Solar de ${target.nombre} absorbió el Relámpago rival!`,
            '#34d399',
            [
              { text: '🛡️ ¡La Barrera Solar de ' },
              { text: target.nombre, color: aiRayoTargetColor, bold: true },
              { text: ' absorbió el Relámpago rival!' },
            ]
          );
        } else {
          spawnFloatingText(
            `⚡ RELÁMPAGO (-${rayo.spellDmg.effectiveDmg})`,
            target.posicion,
            '#f43f5e'
          );
          if (target.esMaestra) {
            triggerBattleMessage(
              `⚡ ¡El Rival descarga Relámpago directo contra ${target.nombre} (-${rayo.spellDmg.effectiveDmg} HP)!`,
              COMBAT_RIVAL_LOG_COLOR,
              [
                { text: '⚡ ¡El Rival descarga Relámpago directo contra ' },
                { text: target.nombre, color: aiRayoTargetColor, bold: true },
                { text: ' (' },
                {
                  text: `-${rayo.spellDmg.effectiveDmg} HP`,
                  color: COMBAT_DAMAGE_LOG_COLOR,
                  bold: true,
                },
                { text: ')!' },
              ]
            );
          } else {
            triggerBattleMessage(
              `⚡ ¡Relámpago rival impacta a ${target.nombre} (-${rayo.spellDmg.effectiveDmg} HP)!`,
              COMBAT_RIVAL_LOG_COLOR,
              [
                { text: '⚡ ¡Relámpago rival impacta a ' },
                { text: target.nombre, color: aiRayoTargetColor, bold: true },
                { text: ' (' },
                {
                  text: `-${rayo.spellDmg.effectiveDmg} HP`,
                  color: COMBAT_DAMAGE_LOG_COLOR,
                  bold: true,
                },
                { text: ')!' },
              ]
            );
          }
        }
        if (rayo.revive) {
          gameAudio.playVictoryFanfare();
          spawnFloatingText(
            rayo.revive.kind === 'PHOENIX'
              ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
              : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
            target.posicion,
            rayo.revive.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
          );
          triggerBattleMessage(
            rayo.revive.kind === 'PHOENIX'
              ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
              : `🌑 ¡La Corona del Abismo salva a ${target.nombre} con 1 HP!`,
            rayo.revive.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
          );
        } else if (rayo.winner !== null) {
          handleMasterDefeated(rayo.winner);
          isAiRunningRef.current = false;
          setCombatLock(false);
          return 'MATCH_ENDED';
        }
        return 'CONTINUE';
      }
    }
    return 'CONTINUE';
  };

  // 1. CAPA PRE-COMBATE: Sincronización de conjuros de apertura con evaluación del tablero
  if (playerMaster && manaRef.current.J2 >= 2) {
    const MAX_PRE_SPELLS = 6;
    for (let step = 0; step < MAX_PRE_SPELLS; step++) {
      const liveUnits = unitsRef.current;
      const liveMana = manaRef.current.J2;
      if (liveMana < 2) break;

      const assessment = assessAiBoardSituation(
        liveUnits,
        aiTactic,
        cityTimeOfDay,
        specialRunes,
        liveMana,
        aiSpells
      );
      const decision = planBestAiSpell(liveUnits, liveMana, aiSpells, {
        tactic: aiTactic,
        cityTimeOfDay,
        specialRunes,
        aiMana: liveMana,
        aiSpells,
        assessment,
        phase: 'PRE_COMBAT',
        castedTranspositionThisTurn,
      });

      if (!decision || decision.score < 85) break;

      const status = executeAiSpell(decision);
      if (status === 'MATCH_ENDED') return;
    }
  }

  // Refrescar referencia viva de aiMaster tras posibles hechizos (Transposición / Vínculo)
  aiMaster = unitsRef.current.find((u) => u.dueño === 2 && u.esMaestra) || aiMaster;

  // 2. TIRADA DE DADOS DE LA IA (Mismas reglas y sistema de aceleración simétrico)
  let currentAiDraw = [...(aiDrawPileRef.current.length > 0 ? aiDrawPileRef.current : aiDrawPile)];
  let currentAiUsed = [...(aiUsedPileRef.current.length > 0 ? aiUsedPileRef.current : aiUsedPile)];
  const aiDrawn = currentAiDraw.splice(0, 3);
  if (aiDrawn.length < 3 && currentAiUsed.length > 0) {
    currentAiDraw = [...currentAiUsed];
    currentAiUsed = [];
    for (let i = currentAiDraw.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [currentAiDraw[i], currentAiDraw[j]] = [currentAiDraw[j], currentAiDraw[i]];
    }
    const needed = 3 - aiDrawn.length;
    aiDrawn.push(...currentAiDraw.splice(0, needed));
  }
  if (aiDrawn.length < 3) {
    let aiPadIdx = 0;
    while (aiDrawn.length < 3) {
      aiDrawn.push({
        id: `ai_aux_${Date.now()}_${aiPadIdx}_${Math.random().toString(36).slice(2, 6)}`,
        name: `Dado Rival Auxiliar ${aiPadIdx + 1}`,
        rarity: { name: 'Normal', slots: 0, class: 'text-slate-300', color: '#94a3b8' },
        level: 1,
        attachedOrbs: [],
        enMazo: true,
      });
      aiPadIdx++;
    }
  }

  currentAiUsed.push(...aiDrawn);
  setAiDrawPile(currentAiDraw);
  aiDrawPileRef.current = currentAiDraw;
  setAiUsedPile(currentAiUsed);
  aiUsedPileRef.current = currentAiUsed;

  const rawAiD1 = rollDieWithCampaignRng(activeCampaignIndex);
  const rawAiD2 = rollDieWithCampaignRng(activeCampaignIndex);
  const rawAiD3 = rollDieWithCampaignRng(activeCampaignIndex);

  const aiWhiffResult = applySymmetricWhiffProtection(
    [rawAiD1, rawAiD2, rawAiD3],
    aiConsecutiveWhiffsRef ? aiConsecutiveWhiffsRef.current : 0
  );
  if (aiConsecutiveWhiffsRef) {
    aiConsecutiveWhiffsRef.current = aiWhiffResult.nextConsecutiveWhiffs;
  }

  const [aiD1, aiD2, aiD3] = aiWhiffResult.rolls;
  const aiRollAnalysis = analyzeDiceCombination([aiD1, aiD2, aiD3]);
  const aiEsTriple = aiRollAnalysis.outcome === 'TRIPLE';
  const aiEsDoble = aiRollAnalysis.outcome === 'DOUBLE';
  const aiEsEscalera = aiRollAnalysis.outcome === 'LADDER';
  const aiNivelBase = aiEsDoble ? aiRollAnalysis.level : 1;
  const aiMaestria = aiEsDoble ? aiRollAnalysis.mastery : 1;
  const aiSorted = [aiD1, aiD2, aiD3].sort((a, b) => a - b);

  triggerBattleMessage(
    `🎲 Rival lanzó: [${aiD1}, ${aiD2}, ${aiD3}] ${
      aiEsTriple
        ? '¡TRIPLE SAGRADO!'
        : aiEsDoble
        ? `(Doble Lv.${aiNivelBase} / Maestría ${aiMaestria})`
        : aiEsEscalera
        ? `¡ESCALERA TÁCTICA (${aiSorted[0]}-${aiSorted[1]}-${aiSorted[2]})!`
        : '(Sin pareja)'
    }`,
    '#f43f5e'
  );

  const occupied = new Set(unitsRef.current.map((u) => u.posicion));
  const playerGravityMasters = unitsRef.current.filter(
    (u) => u.dueño === 1 && u.esMaestra && u.hpActual > 0 && (u.gravityTurns || 0) > 0
  );
  const openAdjacent: number[] = [];
  Object.keys(HEX_MAP).forEach((k) => {
    const id = parseInt(k, 10);
    const blockedByGravity = playerGravityMasters.some((gm) => getHexDistance(gm.posicion, id) === 1);
    if (!occupied.has(id) && !blockedByGravity && getHexDistance(aiMaster.posicion, id) === 1) {
      openAdjacent.push(id);
    }
  });

  // Extraer orbes y bonificadores de los dados de la IA que formaron la tirada invocadora
  let aiSummoningDice: DieData[] = [];
  if (aiEsTriple) {
    aiSummoningDice = aiDrawn.filter(Boolean);
  } else if (aiEsDoble) {
    if (aiD1 === aiD2) {
      aiSummoningDice = [aiDrawn[0], aiDrawn[1]].filter(Boolean);
    } else if (aiD1 === aiD3) {
      aiSummoningDice = [aiDrawn[0], aiDrawn[2]].filter(Boolean);
    } else if (aiD2 === aiD3) {
      aiSummoningDice = [aiDrawn[1], aiDrawn[2]].filter(Boolean);
    }
  }
  const aiOrbsToApply: Orb[] = [];
  let aiOrbBonusHp = 0;
  let aiOrbBonusAtk = 0;
  const seenAiDieIds = new Set<string>();
  aiSummoningDice.forEach((d) => {
    if (d.id && seenAiDieIds.has(d.id)) return;
    if (d.id) seenAiDieIds.add(d.id);
    if (d.attachedOrbs && d.attachedOrbs.length > 0) {
      d.attachedOrbs.forEach((o) => {
        aiOrbsToApply.push(o);
        aiOrbBonusHp += o.bonusHp || 0;
        aiOrbBonusAtk += o.bonusAtk || 0;
      });
    }
    if (d.bonusHp) aiOrbBonusHp += d.bonusHp;
    if (d.bonusAtk) aiOrbBonusAtk += d.bonusAtk;
  });

  const aiMinionCount = unitsRef.current.filter((u) => u.dueño === 2 && !u.esMaestra).length;
  let pendingTitanCutsceneEffect: (() => boolean) | null = null;
  const summonAssessment = assessAiBoardSituation(
    unitsRef.current,
    aiTactic,
    cityTimeOfDay,
    specialRunes,
    manaRef.current.J2,
    aiSpells
  );

  if (aiEsTriple) {
    const titanId = Math.min(6, Math.max(1, aiD1));
    const titan =
      CATALOG_ASCENDED_TITANS.find((t) => t.id === titanId) || CATALOG_ASCENDED_TITANS[0];

    if (openAdjacent.length > 0 && aiMinionCount < 6) {
      const titanHp = titan.hp + aiOrbBonusHp + aiMasterPassives.minionBonusHp;
      const titanHasGlacial = hasGlacialAuraOrb(aiOrbsToApply);
      openAdjacent.sort(
        (a, b) =>
          scoreAiSummonHex(b, unitsRef.current, summonAssessment, {
            titanId,
            specialRunes,
            hasGlacialAura: titanHasGlacial,
            unitHp: titanHp,
          }) -
          scoreAiSummonHex(a, unitsRef.current, summonAssessment, {
            titanId,
            specialRunes,
            hasGlacialAura: titanHasGlacial,
            unitHp: titanHp,
          })
      );
      const chosenPos = openAdjacent[0];
      const aiTitanHasShieldOrb = hasShieldOrb(aiOrbsToApply);

      const aiTitanMinion: UnitData = {
        id: `ai_titan_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        nombre: `Titán ${titan.name}`,
        nivel: 7,
        rangoNombre: `Ascendido (${titan.roll})`,
        hpActual: titanHp,
        hpMax: titanHp,
        daño: titan.atk + aiOrbBonusAtk + aiMasterPassives.minionBonusAtk,
        dueño: 2,
        posicion: chosenPos,
        yaSeMovio: true,
        esMaestra: false,
        esAscendido: true,
        ascendidoTipo: titanId,
        equippedOrbs: aiOrbsToApply,
        ...(aiTitanHasShieldOrb ? { hasShield: true, shieldCharges: 1 } : {}),
      };
      updateUnitsSync((prev) => [...prev, aiTitanMinion]);
      if (hasCadetManaOrb(aiOrbsToApply)) {
        updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 1) }));
        spawnFloatingText('⚡ ORBE RIVAL: +1 MANÁ', chosenPos, '#38bdf8');
      }
      spawnFloatingText(`¡DESPIERTA: ${titan.name}!`, chosenPos, titan.color);
      triggerBattleMessage(`¡LA IA DESPIERTA AL TITÁN ${titan.name.toUpperCase()}!`, titan.color);

      pendingTitanCutsceneEffect = (): boolean => {
        if (!isAiRunningRef.current || jugadorActivoRef.current !== 2) return false;
        if (titanId === 1) {
          updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 2) }));
          spawnFloatingText('🌌 VACÍO RIVAL: +2 MANÁ', chosenPos, '#38bdf8');
          triggerBattleMessage(
            `🌌 ¡Poder Cósmico de ${titan.name}: +2 de Maná para el Rival!`,
            '#38bdf8'
          );
        } else if (titanId === 2) {
          updateUnitsSync((prev) =>
            prev.map((u) => {
              if (u.dueño === 2 && u.esMaestra) {
                const nextCharges = (u.shieldCharges ?? (u.hasShield ? 1 : 0)) + 1;
                return { ...u, hasShield: true, shieldCharges: nextCharges };
              }
              return u;
            })
          );
          const liveAiMasterPos =
            unitsRef.current.find((u) => u.dueño === 2 && u.esMaestra)?.posicion ?? aiMaster.posicion;
          spawnFloatingText('🛡️ BARRERA SOLAR RIVAL', liveAiMasterPos, '#fbbf24');
          triggerBattleMessage(
            `🛡️ ¡Barrera Solar de ${titan.name}: Escudo protector concedido al Soberano rival!`,
            '#fbbf24'
          );
        } else if (titanId === 3) {
          const strike = resolveTitan3AbyssalStrikeTransition(unitsRef.current, 2, chosenPos);
          if (strike) {
            updateUnitsSync(strike.nextUnits);
            const { target: nearest, result: res } = strike;
            if (res.shieldBroken) gameAudio.playShieldBlock();
            spawnFloatingText(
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
            const aiTitanTargetColor = getCombatOwnerLogColor(nearest.dueño);
            const titanStrikeSuffix =
              res.defeatedMinion || res.defeatedMaster
                ? ' y lo eliminó'
                : res.phoenixResurrected
                ? ' (¡el Fénix renace con 10 HP!)'
                : res.shadowOrbResurrected
                ? ' (¡la Corona del Abismo lo salva con 1 HP!)'
                : '';
            triggerBattleMessage(
              res.shieldBroken
                ? `🛡️ ¡El Escudo de ${nearest.nombre} absorbió el Golpe Abisal de ${titan.name} (${res.effectiveDamage} HP)!`
                : `🌑 ¡Golpe Abisal de ${titan.name}: infligió ${res.effectiveDamage} de daño directo a ${nearest.nombre}${titanStrikeSuffix}!`,
              res.shieldBroken ? '#34d399' : res.phoenixResurrected ? '#f97316' : COMBAT_RIVAL_LOG_COLOR,
              res.shieldBroken
                ? [
                    { text: '🛡️ ¡El Escudo de ' },
                    { text: nearest.nombre, color: aiTitanTargetColor, bold: true },
                    { text: ` absorbió el Golpe Abisal de ${titan.name} (${res.effectiveDamage} HP)!` },
                  ]
                : [
                    { text: `🌑 ¡Golpe Abisal de ${titan.name}: infligió ` },
                    { text: `-${res.effectiveDamage} HP`, color: COMBAT_DAMAGE_LOG_COLOR, bold: true },
                    { text: ' a ' },
                    { text: nearest.nombre, color: aiTitanTargetColor, bold: true },
                    { text: `${titanStrikeSuffix}!` },
                  ]
            );
            if (strike.winner !== null) {
              handleMasterDefeated(strike.winner);
              isAiRunningRef.current = false;
              setCombatLock(false);
              return true;
            }
          }
        } else if (titanId === 4) {
          const wrath = resolveTitan4ThunderWrathTransition(unitsRef.current, 2, chosenPos);
          updateUnitsSync(wrath.nextUnits);
          if (wrath.shieldedHexes.length > 0) gameAudio.playShieldBlock();
          wrath.shieldedHexes.forEach((entry) =>
            spawnFloatingText(
              entry.dmg === 0 ? '🛡️ BARRERA ABSORBIÓ' : `🛡️ -${entry.dmg} HP`,
              entry.pos,
              '#34d399'
            )
          );
          wrath.stunnedHexes.forEach((entry) =>
            spawnFloatingText(`⚡ ATURDIDO (-${entry.dmg})`, entry.pos, '#60a5fa')
          );
          wrath.killedHexes.forEach((entry) =>
            spawnFloatingText(`💀 FULMINADO (-${entry.dmg})`, entry.pos, '#60a5fa')
          );
          wrath.revivedHexes.forEach((entry) =>
            spawnFloatingText(
              entry.kind === 'PHOENIX'
                ? '🔥 ¡RENACER ÍGNEO (10 HP)!'
                : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
              entry.pos,
              entry.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
            )
          );
          triggerBattleMessage(
            `⚡ ¡Cólera del Trueno de ${titan.name}: descargó su rayo sobre tus tropas adyacentes!`,
            '#60a5fa'
          );
          if (wrath.winner !== null) {
            handleMasterDefeated(wrath.winner);
            isAiRunningRef.current = false;
            setCombatLock(false);
            return true;
          }
        } else if (titanId === 5) {
          updateUnitsSync((prev) =>
            prev.map((u) =>
              u.dueño === 2 && u.esMaestra
                ? { ...u, hpActual: Math.min(u.hpMax, u.hpActual + 4) }
                : u
            )
          );
          const liveAiMasterPos =
            unitsRef.current.find((u) => u.dueño === 2 && u.esMaestra)?.posicion ?? aiMaster.posicion;
          spawnFloatingText('🔥 LLAMA VITAL (+4 HP)', liveAiMasterPos, '#f97316');
          triggerBattleMessage(
            `🔥 ¡Llama Vital de ${titan.name}: restauró +4 HP al Soberano rival!`,
            '#f97316'
          );
        } else if (titanId === 6) {
          updateUnitsSync((prev) => resolveTitan6GlobalShieldTransition(prev, 2));
          spawnFloatingText('⚖️ JUICIO: ESCUDO GLOBAL', chosenPos, '#e2e8f0');
          triggerBattleMessage(
            `⚖️ ¡Sentencia Celestial de ${titan.name}: Escudo protector a todo el ejército rival!`,
            '#e2e8f0'
          );
        }
        return false;
      };

      gameAudio.playPowerupChime();
    } else {
      updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 3) }));
      triggerBattleMessage('La IA transmuta tirada triple en +3 Maná Astral', '#c084fc');
    }
  } else if (aiEsDoble) {
    const nivelBase = aiNivelBase;
    const maestria = aiMaestria;
    const stats = calculateCreatureStats(nivelBase, maestria);
    const catalogEntry =
      CATALOG_CREATURES_J2.find((c) => c.nivel === nivelBase) || CATALOG_CREATURES_J2[0];

    if (aiMinionCount >= 6 || openAdjacent.length === 0) {
      const totalBankedJ2 = Object.values(fichasRef.current.J2).reduce((acc, c) => acc + (c || 0), 0);
      if (totalBankedJ2 < 3 && (nivelBase >= 3 || rand() < 0.5)) {
        if (aiBankedCrestsRef) {
          aiBankedCrestsRef.current = [
            ...aiBankedCrestsRef.current,
            {
              id: `ai_crest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              level: nivelBase,
              maestria,
              rangoNombre: catalogEntry.rango || '',
              orbs: [...aiOrbsToApply],
              catalystHp: aiOrbBonusHp,
              catalystAtk: aiOrbBonusAtk,
            },
          ];
        }
        updateFichasJ2Sync((prevJ2) => ({
          ...prevJ2,
          [nivelBase]: (prevJ2[nivelBase] || 0) + 1,
        }));
        updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 3) }));
        triggerBattleMessage(`La IA guarda ficha Lv.${nivelBase} (+3 Maná)`, '#10b981');
      } else {
        updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 3) }));
        triggerBattleMessage('La IA convierte tirada en +3 Maná Astral', '#38bdf8');
      }
    } else {
      const minionHp = stats.hp + aiOrbBonusHp + aiMasterPassives.minionBonusHp;
      const minionHasGlacial = hasGlacialAuraOrb(aiOrbsToApply);
      openAdjacent.sort(
        (a, b) =>
          scoreAiSummonHex(b, unitsRef.current, summonAssessment, {
            specialRunes,
            hasGlacialAura: minionHasGlacial,
            unitHp: minionHp,
          }) -
          scoreAiSummonHex(a, unitsRef.current, summonAssessment, {
            specialRunes,
            hasGlacialAura: minionHasGlacial,
            unitHp: minionHp,
          })
      );
      const chosenPos = openAdjacent[0];
      const aiMinionHasShieldOrb = hasShieldOrb(aiOrbsToApply);

      const aiMinion: UnitData = {
        id: `ai_minion_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        nombre: `${catalogEntry.nombre} [${stats.rangoNombre}]`,
        nivel: nivelBase,
        maestria,
        rangoNombre: stats.rangoNombre,
        hpActual: minionHp,
        hpMax: minionHp,
        daño: stats.atk + aiOrbBonusAtk + aiMasterPassives.minionBonusAtk,
        dueño: 2,
        posicion: chosenPos,
        yaSeMovio: true,
        esMaestra: false,
        esAscendido: false,
        equippedOrbs: aiOrbsToApply,
        ...(aiMinionHasShieldOrb ? { hasShield: true, shieldCharges: 1 } : {}),
      };
      updateUnitsSync((prev) => [...prev, aiMinion]);
      if (hasCadetManaOrb(aiOrbsToApply)) {
        updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 1) }));
        spawnFloatingText('⚡ ORBE RIVAL: +1 MANÁ', chosenPos, '#38bdf8');
      }
      spawnFloatingText(`+${aiMinion.nombre}`, chosenPos, '#f43f5e');
      triggerBattleMessage(`✨ Rival invocó a ${aiMinion.nombre} en casilla #${chosenPos}`, '#f43f5e');
    }
  } else if (aiEsEscalera) {
    const liveAiMaster = unitsRef.current.find((u) => u.dueño === 2 && u.esMaestra) || aiMaster;
    const currentAiMana = manaRef.current.J2;
    const needsSurvivalHeal =
      liveAiMaster.hpActual <= liveAiMaster.hpMax * 0.62 || summonAssessment.isAiMasterInLethalDanger;
    const manaUnlocksHighSpell =
      currentAiMana < 4 &&
      aiSpells.some((sp) =>
        ['tormenta', 'gravedad', 'juicio', 'ira_ra', 'supremo'].includes(sp)
      );

    if (needsSurvivalHeal) {
      updateUnitsSync((prev) =>
        prev.map((u) => {
          if (u.id === liveAiMaster.id) {
            const nextCharges = (u.shieldCharges ?? (u.hasShield ? 1 : 0)) + 1;
            return {
              ...u,
              hpActual: Math.min(u.hpMax, u.hpActual + 3),
              hasShield: true,
              shieldCharges: nextCharges,
            };
          }
          return u;
        })
      );
      gameAudio.playPowerupChime();
      spawnFloatingText('💧 +3 HP & 🛡️ ESCUDO', liveAiMaster.posicion, '#10b981');
      triggerBattleMessage(
        `✨ ¡El Rival sacó Escalera (${aiSorted[0]}-${aiSorted[1]}-${aiSorted[2]}) y activa Bálsamo (+3 HP & Escudo)!`,
        '#10b981'
      );
    } else if (manaUnlocksHighSpell || currentAiMana < 2) {
      updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 2) }));
      gameAudio.playCoinPickup();
      spawnFloatingText('⚡ +2 MANÁ', liveAiMaster.posicion, '#38bdf8');
      triggerBattleMessage(
        `✨ ¡El Rival sacó Escalera (${aiSorted[0]}-${aiSorted[1]}-${aiSorted[2]}) y activa Sobrecarga (+2 Maná)!`,
        '#38bdf8'
      );
    } else {
      updateUnitsSync((prev) =>
        prev.map((u) => (u.dueño === 2 ? { ...u, daño: u.daño + 1 } : u))
      );
      gameAudio.playSwordClash();
      spawnFloatingText('⚔️ +1 ATK', liveAiMaster.posicion, '#f43f5e');
      triggerBattleMessage(
        `✨ ¡El Rival sacó Escalera (${aiSorted[0]}-${aiSorted[1]}-${aiSorted[2]}) y activa Fervor Marcial (+1 ATK)!`,
        '#f43f5e'
      );
    }
  } else {
    updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 1) }));
    gameAudio.playCoinPickup();
    spawnFloatingText('⚡ +1 MANÁ', aiMaster.posicion, '#38bdf8');
    triggerBattleMessage(
      `🎲 Tirada rival: ${aiD1}, ${aiD2}, ${aiD3} (Sin pareja). ¡El Rival gana +1 de Maná!`,
      '#38bdf8'
    );
  }

  const deployAiReserveMinion = () => {
  const postRollOccupied = new Set(unitsRef.current.map((u) => u.posicion));
    const postRollGravityMasters = unitsRef.current.filter(
      (u) => u.dueño === 1 && u.esMaestra && u.hpActual > 0 && (u.gravityTurns || 0) > 0
    );
    const liveAiMaster = unitsRef.current.find((u) => u.dueño === 2 && u.esMaestra) || aiMaster;
    const postRollOpenAdjacent: number[] = [];
    Object.keys(HEX_MAP).forEach((k) => {
      const id = parseInt(k, 10);
      const blockedByGravity = postRollGravityMasters.some(
        (gm) => getHexDistance(gm.posicion, id) === 1
      );
      if (
        !postRollOccupied.has(id) &&
        !blockedByGravity &&
        getHexDistance(liveAiMaster.posicion, id) === 1
      ) {
        postRollOpenAdjacent.push(id);
      }
    });
    const postRollMinionCount = unitsRef.current.filter((u) => u.dueño === 2 && !u.esMaestra).length;
    const highestBankedLevel = [6, 5, 4, 3, 2, 1].find(
      (lvl) => (fichasRef.current.J2[lvl] || 0) > 0
    );

    if (
      highestBankedLevel !== undefined &&
      postRollMinionCount < 6 &&
      postRollOpenAdjacent.length > 0
    ) {
      let savedCrestData: BankedCrestItem | undefined;
      if (aiBankedCrestsRef) {
        const idx = aiBankedCrestsRef.current.findIndex((c) => c.level === highestBankedLevel);
        if (idx !== -1) {
          savedCrestData = aiBankedCrestsRef.current[idx];
          const nextBank = [...aiBankedCrestsRef.current];
          nextBank.splice(idx, 1);
          aiBankedCrestsRef.current = nextBank;
        }
      }
      const reserveMaestria = savedCrestData?.maestria || 1;
      const reserveOrbs = savedCrestData ? [...savedCrestData.orbs] : [];
      const reserveBonusHp = savedCrestData?.catalystHp || 0;
      const reserveBonusAtk = savedCrestData?.catalystAtk || 0;
      const reserveHasShield = hasShieldOrb(reserveOrbs);

      const reserveStats = calculateCreatureStats(highestBankedLevel, reserveMaestria);
      const reserveCatalogEntry =
        CATALOG_CREATURES_J2.find((c) => c.nivel === highestBankedLevel) ||
        CATALOG_CREATURES_J2[0];
      const reserveHp = reserveStats.hp + reserveBonusHp + aiMasterPassives.minionBonusHp;
      const reserveHasGlacial = hasGlacialAuraOrb(reserveOrbs);
      const postRollAssessment = assessAiBoardSituation(
        unitsRef.current,
        aiTactic,
        cityTimeOfDay,
        specialRunes,
        manaRef.current.J2,
        aiSpells
      );

      postRollOpenAdjacent.sort(
        (a, b) =>
          scoreAiSummonHex(b, unitsRef.current, postRollAssessment, {
            specialRunes,
            hasGlacialAura: reserveHasGlacial,
            unitHp: reserveHp,
          }) -
          scoreAiSummonHex(a, unitsRef.current, postRollAssessment, {
            specialRunes,
            hasGlacialAura: reserveHasGlacial,
            unitHp: reserveHp,
          })
      );
      const chosenReservePos = postRollOpenAdjacent[0];

      updateFichasJ2Sync((prevJ2) => ({
        ...prevJ2,
        [highestBankedLevel]: Math.max(0, (prevJ2[highestBankedLevel] || 0) - 1),
      }));

      const reserveMinion: UnitData = {
        id: `ai_reserve_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        nombre: `${reserveCatalogEntry.nombre} [${reserveStats.rangoNombre}]`,
        nivel: highestBankedLevel,
        maestria: reserveMaestria,
        rangoNombre: reserveStats.rangoNombre,
        hpActual: reserveHp,
        hpMax: reserveHp,
        daño: reserveStats.atk + reserveBonusAtk + aiMasterPassives.minionBonusAtk,
        dueño: 2,
        posicion: chosenReservePos,
        yaSeMovio: true,
        esMaestra: false,
        esAscendido: false,
        equippedOrbs: reserveOrbs,
        ...(reserveHasShield ? { hasShield: true, shieldCharges: 1 } : {}),
      };
      updateUnitsSync((prev) => [...prev, reserveMinion]);
      if (hasCadetManaOrb(reserveOrbs)) {
        updateManaSync((prev) => ({ ...prev, J2: Math.min(10, prev.J2 + 1) }));
        spawnFloatingText('⚡ ORBE RIVAL: +1 MANÁ', chosenReservePos, '#38bdf8');
      }
      gameAudio.playPowerupChime();
      spawnFloatingText(`📥 +${reserveMinion.nombre}`, chosenReservePos, '#f43f5e');
      triggerBattleMessage(
        `📥 El Rival invoca desde su reserva a ${reserveMinion.nombre} (Lv.${highestBankedLevel}) en casilla #${chosenReservePos}`,
        '#f43f5e'
      );
    }
  };

  // 3. CAPA COORDINADA DE MOVIMIENTO, ATAQUE Y SINCRONIZACIÓN DE GRIMORIO EN TURNO
  const scheduleMainAiPhase = (delayMs: number) => {
    const mainAiTimer = window.setTimeout(() => {
      if (!isAiRunningRef.current || jugadorActivoRef.current !== 2) return;

      const processedUnitIds = new Set<string>();
      let midCombatSpellCasts = 0;
      let endTurnSpellCasts = 0;

      const finalizeTurnAndPassToPlayer = () => {
        const finishTimer = window.setTimeout(() => {
          if (!isAiRunningRef.current || jugadorActivoRef.current !== 2) return;
          const aiEndRunes = resolveEndOfTurnRunes(unitsRef.current, 2, specialRunes);
          aiEndRunes.runeEvents.forEach((evt) => {
            if (evt.type === 'LAVA') {
              spawnFloatingText('🔥 LAVA (-1 HP / +2 ATK)', evt.hexId, '#f97316');
            } else if (evt.type === 'HEAL') {
              spawnFloatingText('💧 MANANTIAL (+2 HP)', evt.hexId, '#10b981');
            } else if (evt.type === 'MANA') {
              spawnFloatingText('⚡ MANÁ (+1M)', evt.hexId, '#38bdf8');
            }
          });
          if (aiEndRunes.gainedMana > 0) {
            updateManaSync((m) => ({ ...m, J2: Math.min(10, m.J2 + aiEndRunes.gainedMana) }));
          }

          isAiRunningRef.current = false;
          setCombatLock(false);
          jugadorActivoRef.current = 1;
          setJugadorActivo(1);
          setDadosLanzados(false);
          setResultadoDados([]);
          cancelInvocation();
          clearSelection();
          const j1StartTurn = resolveStartOfTurnTransition(aiEndRunes.nextUnits, 1);
          if (j1StartTurn.masterRegenAmount > 0 && j1StartTurn.masterRegenHexId !== null) {
            spawnFloatingText(
              `💚 REGENERACIÓN (+${j1StartTurn.masterRegenAmount} HP)`,
              j1StartTurn.masterRegenHexId,
              '#34d399'
            );
          }
          updateUnitsSync(j1StartTurn.nextUnits);
          dispatchCombatPhase?.({ type: 'START_PLAYER_TURN' });
          onRecordCombatStats?.({ turnsPlayed: 1 });
          triggerBattleMessage('TURNO: JUGADOR (AZUL)', '#38bdf8');
        }, 700);
        aiTimeoutsRef.current.push(finishTimer);
      };

      const runEndTurnSpellPhase = () => {
        if (!isAiRunningRef.current || jugadorActivoRef.current !== 2) return;
        const liveUnits = unitsRef.current;
        const liveMana = manaRef.current.J2;

        if (endTurnSpellCasts < 2 && liveMana >= 2) {
          const assessment = assessAiBoardSituation(
            liveUnits,
            aiTactic,
            cityTimeOfDay,
            specialRunes,
            liveMana,
            aiSpells
          );
          const endDecision = planBestAiSpell(liveUnits, liveMana, aiSpells, {
            tactic: aiTactic,
            cityTimeOfDay,
            specialRunes,
            aiMana: liveMana,
            aiSpells,
            assessment,
            phase: 'END_TURN',
            castedTranspositionThisTurn,
          });
          if (endDecision && endDecision.score >= 88) {
            endTurnSpellCasts++;
            const status = executeAiSpell(endDecision);
            if (status === 'MATCH_ENDED') return;
            const nextSpellTimer = window.setTimeout(runEndTurnSpellPhase, 600);
            aiTimeoutsRef.current.push(nextSpellTimer);
            return;
          }
        }

        finalizeTurnAndPassToPlayer();
      };

      const processNextUnit = () => {
        if (!isAiRunningRef.current || jugadorActivoRef.current !== 2) return;

        const freshBattleUnits = [...unitsRef.current];
        const liveMana = manaRef.current.J2;

        // Sincronización de Grimorio en mitad del combate:
        // Permite ejecutar Juicio tras acercar una unidad, romper Escudos recién descubiertos o rematar al Soberano.
        if (midCombatSpellCasts < 3 && liveMana >= 2) {
          const midAssessment = assessAiBoardSituation(
            freshBattleUnits,
            aiTactic,
            cityTimeOfDay,
            specialRunes,
            liveMana,
            aiSpells
          );
          const midDecision = planBestAiSpell(freshBattleUnits, liveMana, aiSpells, {
            tactic: aiTactic,
            cityTimeOfDay,
            specialRunes,
            aiMana: liveMana,
            aiSpells,
            assessment: midAssessment,
            phase: 'MID_COMBAT',
            castedTranspositionThisTurn,
          });

          if (midDecision && midDecision.score >= 110) {
            midCombatSpellCasts++;
            const status = executeAiSpell(midDecision);
            if (status === 'MATCH_ENDED') return;
            const postMidSpellTimer = window.setTimeout(processNextUnit, 600);
            aiTimeoutsRef.current.push(postMidSpellTimer);
            return;
          }
        }

        const remainingReady = freshBattleUnits.filter(
          (u) =>
            u.dueño === 2 &&
            u.hpActual > 0 &&
            !u.yaSeMovio &&
            !u.isFrozen &&
            !processedUnitIds.has(u.id)
        );

        if (remainingReady.length === 0) {
          runEndTurnSpellPhase();
          return;
        }

        const stepAssessment = assessAiBoardSituation(
          freshBattleUnits,
          aiTactic,
          cityTimeOfDay,
          specialRunes,
          liveMana,
          aiSpells
        );
        const choice = selectNextAiUnitAndPlan(remainingReady, freshBattleUnits, {
          tactic: aiTactic,
          cityTimeOfDay,
          specialRunes,
          aiMana: liveMana,
          aiSpells,
          assessment: stepAssessment,
          phase: 'MID_COMBAT',
          castedTranspositionThisTurn,
        });

        if (!choice) {
          runEndTurnSpellPhase();
          return;
        }

        const { unit: stillAlive, plan } = choice;
        processedUnitIds.add(stillAlive.id);

        if (plan.type === 'ATTACK' && plan.targetUnit) {
          const target = plan.targetUnit;
          const aiAttackTransition = resolveMeleeAttackTransition(
            unitsRef.current,
            stillAlive.id,
            target.id,
            cityTimeOfDay,
            0
          );
          if (!aiAttackTransition) {
            const nextStepTimer = window.setTimeout(processNextUnit, 120);
            aiTimeoutsRef.current.push(nextStepTimer);
            return;
          }
          gameAudio.playMeleePunch();

          const {
            nextUnits: postAttackUnits,
            calc: aiCalc,
            effectiveChainLightning: aiEffectiveChainLightning,
            winner: aiAttackWinner,
            solarMasterHealedHexId: aiSolarMasterHexId,
          } = aiAttackTransition;
          const totalDmg = aiCalc.totalEstimatedDamage;
          const shieldBroken = aiCalc.shieldBrokenDefender;
          const aiTargetTeamColor = getCombatOwnerLogColor(target.dueño);
          if (shieldBroken) {
            gameAudio.playShieldBlock();
            if (target.esMaestra) {
              spawnFloatingText('🛡️ BARRERA ANULÓ TODO EL DAÑO', target.posicion, '#34d399');
              triggerBattleMessage(
                `🛡️ ¡La Barrera Solar de ${target.nombre} anuló por completo el ataque de ${stillAlive.nombre} (0 Daño)!`,
                '#34d399',
                [
                  { text: '🛡️ ¡La Barrera Solar de ' },
                  { text: target.nombre, color: aiTargetTeamColor, bold: true },
                  { text: ' anuló por completo el ataque de ' },
                  { text: stillAlive.nombre, color: COMBAT_RIVAL_LOG_COLOR, bold: true },
                  { text: ' (0 Daño)!' },
                ]
              );
            } else {
              spawnFloatingText('🛡️ BARRERA ABSORBIÓ', target.posicion, '#34d399');
            }
          }

          if (!(shieldBroken && target.esMaestra && totalDmg === 0)) {
            spawnFloatingText(`-${totalDmg} HP`, target.posicion, '#ef4444');
            triggerBattleMessage(
              `⚔️ ¡El rival ${stillAlive.nombre} atacó a ${target.nombre} (-${totalDmg} HP)!`,
              COMBAT_RIVAL_LOG_COLOR,
              [
                { text: '⚔️ ¡El rival ' },
                { text: stillAlive.nombre, color: COMBAT_RIVAL_LOG_COLOR, bold: true },
                { text: ' atacó a ' },
                { text: target.nombre, color: aiTargetTeamColor, bold: true },
                { text: ' (' },
                { text: `-${totalDmg} HP`, color: COMBAT_DAMAGE_LOG_COLOR, bold: true },
                { text: ')!' },
              ]
            );
          }
          if (aiCalc.fireResidualDmg > 0) {
            spawnFloatingText(`🔥 ¡LLAMA ÍGNEA (-${aiCalc.fireResidualDmg})!`, target.posicion, '#f97316');
          }
          if (aiCalc.defenderFrozen && (aiCalc.remainingHp > 0 || Boolean(aiCalc.resurrectionKind))) {
            spawnFloatingText('❄️ CONGELADO', target.posicion, '#38bdf8');
            triggerBattleMessage(
              `❄️ ¡Orbe de Hielo rival congeló a ${target.nombre}!`,
              COMBAT_RIVAL_LOG_COLOR,
              [
                { text: '❄️ ¡Orbe de Hielo rival congeló a ' },
                { text: target.nombre, color: COMBAT_PLAYER_LOG_COLOR, bold: true },
                { text: '!' },
              ]
            );
          }
          if (aiCalc.poisonDmg > 0) {
            spawnFloatingText(`☠️ VENENO (-${aiCalc.poisonDmg})`, target.posicion, '#22c55e');
          }
          if (aiCalc.hasLightning) {
            spawnFloatingText('⚡ DESCARGA ELÉCTRICA', target.posicion, '#facc15');
          }
          if (aiCalc.hasCosmic || aiCalc.hasSingularity) {
            spawnFloatingText('🌌 IMPACTO CÓSMICO', target.posicion, '#c084fc');
          }
          if (aiCalc.vampiricHealAmount > 0) {
            spawnFloatingText(`+${aiCalc.vampiricHealAmount} HP DRENADO`, stillAlive.posicion, '#a855f7');
          }
          if (aiSolarMasterHexId !== null) {
            spawnFloatingText('☀️ BENDICIÓN RIVAL (+1 HP)', aiSolarMasterHexId, '#fde047');
          }
          const aiResurrectionKind = aiCalc.resurrectionKind;
          if (aiResurrectionKind) {
            gameAudio.playVictoryFanfare();
            const isPhoenix = aiResurrectionKind === 'PHOENIX';
            spawnFloatingText(
              isPhoenix ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
              target.posicion,
              isPhoenix ? '#f97316' : '#c084fc'
            );
            triggerBattleMessage(
              isPhoenix
                ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
                : `🌑 ¡La Corona del Abismo resucita a ${target.nombre} con 1 HP!`,
              isPhoenix ? '#f97316' : '#c084fc'
            );
          }

          updateUnitsSync(postAttackUnits);

          if (aiAttackWinner !== null) {
            handleMasterDefeated(aiAttackWinner);
            isAiRunningRef.current = false;
            setCombatLock(false);
            return;
          }

          if (aiEffectiveChainLightning) {
            const bounce = resolveChainLightningBounceTransition(
              unitsRef.current,
              2,
              target.id,
              target.posicion
            );
            if (bounce) {
              const { nextUnits: postBounceUnits, secondary: sec, result: bRes } = bounce;
              updateUnitsSync(postBounceUnits);
              triggerSpellVFX?.('rayo', sec.posicion, '#facc15');
              spawnFloatingText(
                bRes.shieldBroken
                  ? `🛡️ ARCO (-${bRes.effectiveDamage})`
                  : `⚡ ARCO (-${bRes.effectiveDamage})`,
                sec.posicion,
                '#facc15'
              );
              if (bRes.phoenixResurrected || bRes.shadowOrbResurrected) {
                gameAudio.playVictoryFanfare();
                const isPhoenix = bRes.phoenixResurrected;
                spawnFloatingText(
                  isPhoenix ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
                  sec.posicion,
                  isPhoenix ? '#f97316' : '#c084fc'
                );
                triggerBattleMessage(
                  isPhoenix
                    ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
                    : `🌑 ¡La Corona del Abismo resucita a ${sec.nombre} con 1 HP!`,
                  isPhoenix ? '#f97316' : '#c084fc'
                );
              }
            }
          }

          const nextStepTimer = window.setTimeout(processNextUnit, 680);
          aiTimeoutsRef.current.push(nextStepTimer);
        } else if (plan.type === 'MOVE' && plan.bestMoveHex !== undefined) {
          const bestMove = plan.bestMoveHex;

          gameAudio.playCrispClick();
          const moveTag =
            plan.role === 'SCREEN_DEFENDER'
              ? `🛡️ Rival posicionó guardia con ${stillAlive.nombre}`
              : plan.role === 'RETREAT_KITE'
              ? `💨 El Soberano rival retrocedió tácticamente`
              : plan.role === 'RUNE_CAPTURER'
              ? `✨ Rival tomó posición rúnica con ${stillAlive.nombre}`
              : `👟 Rival movió a ${stillAlive.nombre}`;
          triggerBattleMessage(moveTag, '#a855f7');

          updateUnitsSync((prev) =>
            prev.map((u) => (u.id === stillAlive.id ? { ...u, posicion: bestMove, yaSeMovio: true } : u))
          );

          const nextStepTimer = window.setTimeout(processNextUnit, 700);
          aiTimeoutsRef.current.push(nextStepTimer);
        } else {
          const nextStepTimer = window.setTimeout(processNextUnit, 220);
          aiTimeoutsRef.current.push(nextStepTimer);
        }
      };

      processNextUnit();
    }, delayMs);
    aiTimeoutsRef.current.push(mainAiTimer);
  };

  if (pendingTitanCutsceneEffect) {
    const titanId = Math.min(6, Math.max(1, aiD1));
    const titan =
      CATALOG_ASCENDED_TITANS.find((t) => t.id === titanId) || CATALOG_ASCENDED_TITANS[0];
    let hasContinued = false;

    const continueAfterCutscene = () => {
      if (hasContinued) return;
      hasContinued = true;
      if (!isAiRunningRef.current || jugadorActivoRef.current !== 2) return;

      const defeatedMasterOnEntry = pendingTitanCutsceneEffect ? pendingTitanCutsceneEffect() : false;
      if (defeatedMasterOnEntry) {
        return;
      }

      deployAiReserveMinion();
      scheduleMainAiPhase(650);
    };

    if (registerAscendedCutsceneCloseCallback) {
      registerAscendedCutsceneCloseCallback(continueAfterCutscene);
    } else {
      const fallbackTimer = window.setTimeout(continueAfterCutscene, 2400);
      aiTimeoutsRef.current.push(fallbackTimer);
    }

    setAscendedCutscene({
      titan,
      ownerName: aiMaster.nombre || 'El Rival',
      isPlayer: false,
    });
    return;
  }

  deployAiReserveMinion();
  scheduleMainAiPhase(850);
}
