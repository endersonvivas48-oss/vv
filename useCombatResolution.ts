import { useState, useCallback, useEffect, useRef, MutableRefObject, Dispatch, SetStateAction } from 'react';
import { useStableCallback } from './useStableCallback';
import { UnitData, SpellVFX, BattleCombatStats } from './types';
import { CATALOG_GRIMOIRE_SPELLS, SpellItem } from './gameCatalogData';
import {
  resolveChainLightningBounceTransition,
  resolveMeleeAttackTransition,
} from './combatStateMachine';
import {
  resolveEscudoSpellTransition,
  resolveGravedadSpellTransition,
  resolveInstantEliminationSpellTransition,
  resolveIraRaSpellTransition,
  resolvePrisionSpellTransition,
  resolveRayoSpellTransition,
  resolveTormentaSpellTransition,
  resolveTransposicionSpellTransition,
  resolveVinculoSpellTransition,
} from './combatSpellTransitions';
import { getHexDistance, HEX_MAP } from './hexGrid';
import { getGladiatorPortraitUrls } from './gladiatorImageMap';
import { DailyContract } from './TavernInterior';
import { Achievement } from './TrophyModal';
import {
  COMBAT_DAMAGE_LOG_COLOR,
  CombatLogSegment,
  getCombatOwnerLogColor,
} from './BattleFeedbackContext';
import { gameAudio } from './utils';

export interface EmergentGladiatorBark {
  name: string;
  quote: string;
  portraitUrls: string[];
  color: string;
}

export interface UseCombatResolutionParams {
  unitsRef: MutableRefObject<UnitData[]>;
  updateUnitsSync: (updater: UnitData[] | ((prev: UnitData[]) => UnitData[])) => UnitData[];
  manaRef: MutableRefObject<{ J1: number; J2: number }>;
  setMana: Dispatch<SetStateAction<{ J1: number; J2: number }>>;
  jugadorActivoRef: MutableRefObject<1 | 2>;
  isCombatActionLockedRef?: MutableRefObject<boolean>;
  isAiRunningRef?: MutableRefObject<boolean>;
  invocacionPendienteRef?: MutableRefObject<boolean>;
  isTutorialBattleActiveRef?: MutableRefObject<boolean>;
  hechizoEnEspera: string | null;
  setHechizoEnEspera: Dispatch<SetStateAction<string | null>>;
  cityTimeOfDay: 0 | 1 | 2;
  currentOpponentId: string;
  triggerHapticFeedback: (duration?: number | number[]) => void;
  triggerBattleMessage: (text: string, color?: string, segments?: CombatLogSegment[]) => void;
  spawnFloatingText: (text: string, hexId: number, color?: string) => void;
  triggerSpellVFX: (type: SpellVFX['type'], hexId: number, color?: string) => void;
  clearSelection: () => void;
  cancelInvocation: () => void;
  checkTutorialStepProgression: (
    actionDone: 'ROLL_DICE' | 'SUMMON' | 'BANK_CREST' | 'MOVE' | 'ATTACK' | 'CAST_SPELL' | 'TRANSMUTE' | 'LADDER_CHOICE'
  ) => void;
  handleMasterDefeated: (winner: 1 | 2 | 'DRAW') => void;
  setAchievements: (action: SetStateAction<Achievement[]>) => void;
  setDailyContracts: Dispatch<SetStateAction<DailyContract[]>>;
  setLastPlayerMoveAction: Dispatch<
    SetStateAction<{ unitId: string; fromHex: number; toHex: number } | null>
  >;
  hasTriggeredGladiatorBarkRef: MutableRefObject<boolean>;
  setEmergentGladiatorBark: Dispatch<SetStateAction<EmergentGladiatorBark | null>>;
  onRecordCombatStats?: (delta: Partial<BattleCombatStats>) => void;
}

export function useCombatResolution({
  unitsRef,
  updateUnitsSync,
  manaRef,
  setMana,
  jugadorActivoRef,
  isCombatActionLockedRef,
  isAiRunningRef,
  invocacionPendienteRef,
  isTutorialBattleActiveRef,
  hechizoEnEspera,
  setHechizoEnEspera,
  cityTimeOfDay,
  currentOpponentId,
  triggerHapticFeedback,
  triggerBattleMessage,
  spawnFloatingText,
  triggerSpellVFX,
  clearSelection,
  cancelInvocation,
  checkTutorialStepProgression,
  handleMasterDefeated,
  setAchievements,
  setDailyContracts,
  setLastPlayerMoveAction,
  hasTriggeredGladiatorBarkRef,
  setEmergentGladiatorBark,
  onRecordCombatStats,
}: UseCombatResolutionParams) {
  const [spellToConfirm, setSpellToConfirm] = useState<SpellItem | null>(null);
  const isMountedRef = useRef(true);
  const pendingTimeoutsRef = useRef<number[]>([]);

  const spendManaSync = useCallback(
    (player: 1 | 2, cost: number) => {
      const playerKey = `J${player}` as 'J1' | 'J2';
      const nextMana = {
        ...manaRef.current,
        [playerKey]: Math.max(0, manaRef.current[playerKey] - cost),
      };
      manaRef.current = nextMana;
      setMana(nextMana);
      return nextMana;
    },
    [manaRef, setMana]
  );

  const advanceArcaneMightContract = useCallback(() => {
    if (isTutorialBattleActiveRef?.current) return;
    setDailyContracts((prev) =>
      prev.map((c) => {
        if (c.id === 'contract_arcane_might') {
          const nextVal = c.currentCount + 1;
          return {
            ...c,
            currentCount: Math.min(c.targetCount, nextVal),
            isCompleted: nextVal >= c.targetCount,
          };
        }
        return c;
      })
    );
  }, [isTutorialBattleActiveRef, setDailyContracts]);

  const advanceMinionSlayerContract = useCallback(
    (killsCount: number = 1) => {
      if (killsCount <= 0 || isTutorialBattleActiveRef?.current) return;
      setDailyContracts((prev) =>
        prev.map((c) =>
          c.id === 'contract_minion_slayer'
            ? {
                ...c,
                currentCount: Math.min(c.targetCount, c.currentCount + killsCount),
                isCompleted: c.currentCount + killsCount >= c.targetCount,
              }
            : c
        )
      );
    },
    [isTutorialBattleActiveRef, setDailyContracts]
  );

  const clearCombatResolutionTimeouts = useCallback(() => {
    pendingTimeoutsRef.current.forEach((id) => clearTimeout(id));
    pendingTimeoutsRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      pendingTimeoutsRef.current = pendingTimeoutsRef.current.filter((t) => t !== id);
      if (!isMountedRef.current) return;
      fn();
    }, delayMs);
    pendingTimeoutsRef.current.push(id);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearCombatResolutionTimeouts();
    };
  }, [clearCombatResolutionTimeouts]);

  const executeMeleeAttack = useStableCallback((attacker: UnitData, defender: UnitData) => {
    const transition = resolveMeleeAttackTransition(
      unitsRef.current,
      attacker.id,
      defender.id,
      cityTimeOfDay,
      0
    );
    if (!transition) {
      clearSelection();
      return;
    }

    const {
      nextUnits,
      calc,
      attacker: liveAttacker,
      defender: liveDefender,
      effectiveChainLightning,
      isDefenderKilled,
      defeatedEnemyMinion,
      winner,
      solarMasterHealedHexId,
    } = transition;
    const {
      shieldBrokenDefender: shieldConsumed,
      fireResidualDmg,
      poisonDmg,
      totalEstimatedDamage: totalSubtracted,
      remainingHp: newHp,
      resurrectionKind,
      hasVampiric,
      masterVampHeal,
      defenderFrozen,
      hasLightning,
      hasCosmic,
      hasSingularity,
      vampiricHealAmount,
    } = calc;

    triggerHapticFeedback(40);
    gameAudio.playSwordClash();
    gameAudio.playMeleePunch();

    const attackerTeamColor = getCombatOwnerLogColor(liveAttacker.dueño);
    const defenderTeamColor = getCombatOwnerLogColor(liveDefender.dueño);

    if (shieldConsumed) {
      const remainingCharges = Math.max(0, (liveDefender.shieldCharges ?? 1) - 1);
      gameAudio.playShieldBlock();
      if (liveDefender.esMaestra) {
        const suffix =
          remainingCharges > 0 ? ` — quedan ${remainingCharges} cargas` : '';
        spawnFloatingText(
          remainingCharges > 0
            ? `🛡️ ¡ESCUDO ANULÓ DAÑO (${remainingCharges} rest.)!`
            : '🛡️ ¡ESCUDO ANULÓ TODO EL DAÑO!',
          liveDefender.posicion,
          '#34d399'
        );
        triggerBattleMessage(
          `🛡️ ¡La Barrera Solar de ${liveDefender.nombre} anuló por completo el ataque enemigo (0 Daño)${suffix}!`,
          '#34d399',
          [
            { text: '🛡️ ¡La Barrera Solar de ' },
            { text: liveDefender.nombre, color: defenderTeamColor, bold: true },
            { text: ` anuló por completo el ataque enemigo (0 Daño)${suffix}!` },
          ]
        );
      } else {
        spawnFloatingText('🛡️ ¡ESCUDO ABSORBIÓ DAÑO!', liveDefender.posicion, '#34d399');
        triggerBattleMessage(
          `🛡️ ¡El Escudo Arcano de ${liveDefender.nombre} absorbió 4 de daño!`,
          '#34d399',
          [
            { text: '🛡️ ¡El Escudo Arcano de ' },
            { text: liveDefender.nombre, color: defenderTeamColor, bold: true },
            { text: ' absorbió 4 de daño!' },
          ]
        );
      }
    }

    if (!(liveDefender.esMaestra && shieldConsumed && totalSubtracted === 0)) {
      spawnFloatingText(`-${totalSubtracted} HP`, liveDefender.posicion, '#ef4444');
      triggerBattleMessage(
        `⚔️ ¡${liveAttacker.nombre} atacó a ${liveDefender.nombre} infligiendo -${totalSubtracted} HP!`,
        attackerTeamColor,
        [
          { text: '⚔️ ¡' },
          { text: liveAttacker.nombre, color: attackerTeamColor, bold: true },
          { text: ' atacó a ' },
          { text: liveDefender.nombre, color: defenderTeamColor, bold: true },
          { text: ' infligiendo ' },
          { text: `-${totalSubtracted} HP`, color: COMBAT_DAMAGE_LOG_COLOR, bold: true },
          { text: '!' },
        ]
      );
    }

    if (fireResidualDmg > 0) {
      scheduleTimeout(() => {
        spawnFloatingText(`🔥 ¡LLAMA ÍGNEA (-${fireResidualDmg})!`, liveDefender.posicion, '#f97316');
      }, 250);
    }

    if (defenderFrozen && (newHp > 0 || Boolean(resurrectionKind))) {
      scheduleTimeout(() => {
        spawnFloatingText('❄️ CONGELADO', liveDefender.posicion, '#38bdf8');
      }, 280);
      triggerBattleMessage(
        `❄️ ¡Orbe de Hielo congeló a ${liveDefender.nombre}!`,
        attackerTeamColor,
        [
          { text: '❄️ ¡Orbe de Hielo congeló a ' },
          { text: liveDefender.nombre, color: defenderTeamColor, bold: true },
          { text: '!' },
        ]
      );
    }

    if (poisonDmg > 0) {
      scheduleTimeout(() => {
        spawnFloatingText(`☠️ VENENO (-${poisonDmg})`, liveDefender.posicion, '#22c55e');
      }, 320);
    }

    if (!isTutorialBattleActiveRef?.current && liveAttacker.dueño === 1 && totalSubtracted >= 10) {
      setAchievements((prev) =>
        prev.map((a) =>
          a.id === 'ach_damage_10'
            ? { ...a, progress: Math.max(a.progress || 0, totalSubtracted), isUnlocked: true }
            : a
        )
      );
    }

    if (hasLightning) {
      scheduleTimeout(() => {
        spawnFloatingText('⚡ DESCARGA ELÉCTRICA', liveDefender.posicion, '#facc15');
      }, 200);
    }

    if (hasCosmic || hasSingularity) {
      scheduleTimeout(() => {
        spawnFloatingText('🌌 IMPACTO CÓSMICO', liveDefender.posicion, '#c084fc');
      }, 300);
    }

    if ((hasVampiric || masterVampHeal > 0) && vampiricHealAmount > 0) {
      scheduleTimeout(() => {
        spawnFloatingText(
          cityTimeOfDay === 2 && hasVampiric
            ? `+${vampiricHealAmount} HP DRENADO (LUNA 🌙)`
            : `+${vampiricHealAmount} HP DRENADO`,
          liveAttacker.posicion,
          '#a855f7'
        );
      }, 300);
    }

    if (solarMasterHealedHexId !== null) {
      scheduleTimeout(() => {
        spawnFloatingText('☀️ BENDICIÓN (+1 HP)', solarMasterHealedHexId, '#fde047');
      }, 350);
    }

    // Tras atacar cuerpo a cuerpo se consolida la acción y ya no se puede deshacer el movimiento previo
    setLastPlayerMoveAction(null);

    if (liveAttacker.dueño === 1 && (totalSubtracted > 0 || isDefenderKilled)) {
      onRecordCombatStats?.({
        damageDealt: totalSubtracted,
        enemiesDefeated: isDefenderKilled && liveDefender.dueño === 2 ? 1 : 0,
      });
    }

    const triggerChainLightningBounce = () => {
      if (!effectiveChainLightning) return;
      const bounce = resolveChainLightningBounceTransition(
        unitsRef.current,
        liveAttacker.dueño,
        liveDefender.id,
        liveDefender.posicion
      );
      if (!bounce) return;
      const { nextUnits: postBounceUnits, secondary, result: bounceRes } = bounce;
      updateUnitsSync(postBounceUnits);
      if (liveAttacker.dueño === 1) {
        onRecordCombatStats?.({
          damageDealt: bounceRes.effectiveDamage,
          enemiesDefeated: bounceRes.defeatedMinion ? 1 : 0,
        });
        if (bounceRes.defeatedMinion) {
          advanceMinionSlayerContract(1);
        }
      }
      scheduleTimeout(() => {
        triggerSpellVFX('rayo', secondary.posicion, '#facc15');
        spawnFloatingText(
          bounceRes.shieldBroken
            ? `🛡️ ARCO (-${bounceRes.effectiveDamage})`
            : `⚡ ARCO (-${bounceRes.effectiveDamage})`,
          secondary.posicion,
          '#facc15'
        );
        if (bounceRes.phoenixResurrected || bounceRes.shadowOrbResurrected) {
          gameAudio.playVictoryFanfare();
          const isPhoenix = bounceRes.phoenixResurrected;
          spawnFloatingText(
            isPhoenix ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
            secondary.posicion,
            isPhoenix ? '#f97316' : '#c084fc'
          );
          triggerBattleMessage(
            isPhoenix
              ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
              : `🌑 ¡La Corona del Abismo resucita a ${secondary.nombre} con 1 HP!`,
            isPhoenix ? '#f97316' : '#c084fc'
          );
        }
      }, 240);
    };

    // Aplicar la transición pura canónica de ataque cuerpo a cuerpo
    updateUnitsSync(nextUnits);

    if (newHp <= 0 && resurrectionKind) {
      const isPhoenix = resurrectionKind === 'PHOENIX';
      gameAudio.playVictoryFanfare();
      spawnFloatingText(
        isPhoenix ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
        liveDefender.posicion,
        isPhoenix ? '#f97316' : '#c084fc'
      );
      triggerBattleMessage(
        isPhoenix
          ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
          : `🌑 ¡La Corona del Abismo resucita a ${liveDefender.nombre} con 1 HP!`,
        isPhoenix ? '#f97316' : '#c084fc'
      );
      triggerChainLightningBounce();
      clearSelection();
      return;
    }

    if (winner !== null) {
      handleMasterDefeated(winner);
      checkTutorialStepProgression('ATTACK');
      clearSelection();
      return;
    }

    if (defeatedEnemyMinion) {
      gameAudio.playMeleePunch();
      spawnFloatingText('💀 CAÍDO', liveDefender.posicion, '#94a3b8');
      triggerBattleMessage(
        `💀 ¡${liveDefender.nombre} ha caído en combate!`,
        '#94a3b8',
        [
          { text: '💀 ¡' },
          { text: liveDefender.nombre, color: defenderTeamColor, bold: true },
          { text: ' ha caído en combate!' },
        ]
      );
      if (liveDefender.dueño === 2) {
        advanceMinionSlayerContract(1);
      }
      triggerChainLightningBounce();
    } else {
      // Línea de diálogo emergente del gladiador si su salud baja del 45% (Crisis en combate)
      if (
        liveDefender.esMaestra &&
        liveDefender.dueño === 2 &&
        newHp > 0 &&
        newHp <= liveDefender.hpMax * 0.45 &&
        !hasTriggeredGladiatorBarkRef.current
      ) {
        hasTriggeredGladiatorBarkRef.current = true;
        const gladiatorName = liveDefender.nombre || 'El Rival';
        const portUrls = getGladiatorPortraitUrls(currentOpponentId, gladiatorName);

        const barkQuotes: Record<string, string> = {
          'Sir Gareth': '«¡Mi escudo no cederá tan fácilmente ante tus dados, Soberano!»',
          Vespera: '«Las sombras del abismo se alimentan del dolor... ¡aún no has ganado!»',
          Zephyrus: '«¡El viento ruge con más fuerza cuando la tormenta arrecia!»',
          Ignis: '«¡Arderemos juntos antes de que reclames mi corona de fuego!»',
          'Lady Aurelia': '«¡Digno rival! Pero el trono del Legado exige sangre y templanza.»',
          Malakor: '«¡Mi dominio arcano trasciende esta herida pasajera!»',
          'Lord Malakor': '«¡El abismo aún guarda su último conjuro para ti!»',
          Kaelen: '«¡Un verdadero emperador no se rinde ni al borde de la caída!»',
          'Soberano Oscuro': '«¡La oscuridad eterna devorará tu estrategia!»',
          'Señor del Trono': '«¡Mi guardia de hierro resistirá hasta el final!»',
        };

        const matchingQuote =
          Object.entries(barkQuotes).find(([k]) => gladiatorName.includes(k))?.[1] ||
          '«¡No subestimes el temple de un gladiador en el momento de la verdad!»';

        scheduleTimeout(() => {
          setEmergentGladiatorBark({
            name: gladiatorName,
            quote: matchingQuote,
            portraitUrls: portUrls,
            color: '#f43f5e',
          });
          gameAudio.playPowerupChime();
        }, 300);

        scheduleTimeout(() => {
          setEmergentGladiatorBark(null);
        }, 5500);
      }
      triggerChainLightningBounce();
    }
    checkTutorialStepProgression('ATTACK');
    clearSelection();
  });

  const selectSpell = useCallback(
    (spellType: string) => {
      if (isCombatActionLockedRef?.current || isAiRunningRef?.current || jugadorActivoRef.current !== 1) {
        return;
      }
      if (invocacionPendienteRef?.current) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('Coloca o guarda tu invocación pendiente antes de lanzar hechizos.', '#fbbf24');
        return;
      }
      const spell = CATALOG_GRIMOIRE_SPELLS[spellType];
      if (!spell) return;
      const activeP = jugadorActivoRef.current;
      const currentMana = manaRef.current[`J${activeP}`];
      if (currentMana < spell.cost) {
        triggerBattleMessage(`¡Maná insuficiente! Requiere ${spell.cost} Maná.`, '#ef4444');
        return;
      }
      // Abrir confirmación antes de gastar maná
      setSpellToConfirm(spell);
      gameAudio.playCrispClick();
    },
    [isCombatActionLockedRef, isAiRunningRef, invocacionPendienteRef, jugadorActivoRef, manaRef, triggerBattleMessage]
  );

  const confirmSpellCast = useStableCallback(() => {
    if (!spellToConfirm) return;
    if (
      isCombatActionLockedRef?.current ||
      isAiRunningRef?.current ||
      jugadorActivoRef.current !== 1 ||
      invocacionPendienteRef?.current
    ) {
      if (invocacionPendienteRef?.current) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('Coloca o guarda tu invocación pendiente antes de lanzar hechizos.', '#fbbf24');
      }
      setSpellToConfirm(null);
      return;
    }
    const spell = spellToConfirm;
    const cost = spell.cost;
    const activeP = jugadorActivoRef.current;
    const currentMana = manaRef.current[`J${activeP}`];
    if (currentMana < cost) {
      triggerBattleMessage('¡Maná insuficiente!', '#ef4444');
      setSpellToConfirm(null);
      return;
    }

    if (spell.id === 'tormenta') {
      const storm = resolveTormentaSpellTransition(unitsRef.current, activeP);
      setLastPlayerMoveAction(null);
      gameAudio.playChiptuneExplosion();
      spendManaSync(activeP, cost);
      triggerBattleMessage(
        storm.spellDmgBonus > 0
          ? `¡Tormenta Potenciada (+${storm.spellDmgBonus}): Ráfaga sobre todos los rivales!`
          : '¡Tormenta: Ráfaga sobre todos los rivales!',
        '#60a5fa'
      );
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
      }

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
        triggerSpellVFX('rayo', fx.pos, '#60a5fa');
      });

      if (storm.revivedEntries.length > 0) {
        gameAudio.playVictoryFanfare();
        storm.revivedEntries.forEach((entry) => {
          spawnFloatingText(
            entry.kind === 'PHOENIX' ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
            entry.pos,
            entry.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
          );
        });
        triggerBattleMessage(
          storm.revivedEntries.some((e) => e.kind === 'PHOENIX')
            ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
            : '🌑 ¡La Corona del Abismo evita la caída y resucita con 1 HP!',
          '#f97316'
        );
      }
      if (activeP === 1) {
        onRecordCombatStats?.({
          spellsCast: 1,
          damageDealt: storm.totalDamage,
          enemiesDefeated: storm.killedEnemyMinions + (storm.enemyMasterKilled ? 1 : 0),
        });
        if (storm.killedEnemyMinions > 0) {
          advanceMinionSlayerContract(storm.killedEnemyMinions);
        }
      }
      if (storm.winner !== null) {
        handleMasterDefeated(storm.winner);
      }
      setSpellToConfirm(null);
    } else if (spell.id === 'supremo') {
      const rivalMinions = unitsRef.current.filter(
        (u) => u.dueño !== activeP && !u.esMaestra && u.hpActual > 0
      );
      if (rivalMinions.length === 0) {
        triggerBattleMessage('No hay criaturas rivales en el tablero para eliminar.', '#f87171');
        setSpellToConfirm(null);
        return;
      }
      const strongest = [...rivalMinions].sort(
        (a, b) => b.nivel - a.nivel || b.hpActual - a.hpActual
      )[0];
      const supremo = resolveInstantEliminationSpellTransition(unitsRef.current, strongest.id);
      if (!supremo) {
        setSpellToConfirm(null);
        return;
      }
      setLastPlayerMoveAction(null);
      gameAudio.playChiptuneExplosion();
      triggerSpellVFX('supremo', strongest.posicion, '#fbbf24');
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
      }
      updateUnitsSync(supremo.nextUnits);

      if (supremo.revive) {
        gameAudio.playVictoryFanfare();
        const isPhoenix = supremo.revive.kind === 'PHOENIX';
        spawnFloatingText(
          isPhoenix ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
          strongest.posicion,
          isPhoenix ? '#f97316' : '#c084fc'
        );
        triggerBattleMessage(
          isPhoenix
            ? '🔥 ¡El Fénix Eterno resiste la Sentencia Sagrada y renace con 10 HP!'
            : `🌑 ¡${strongest.nombre} resucita con 1 HP gracias a la Corona del Abismo!`,
          isPhoenix ? '#f97316' : '#c084fc'
        );
        if (activeP === 1) {
          onRecordCombatStats?.({
            spellsCast: 1,
            damageDealt: strongest.hpActual,
          });
        }
      } else {
        const strongestColor = getCombatOwnerLogColor(strongest.dueño);
        spawnFloatingText('¡FULMINADO!', strongest.posicion, '#fbbf24');
        triggerBattleMessage(
          `¡Sentencia Sagrada: ${strongest.nombre} ha sido destruido!`,
          '#fbbf24',
          [
            { text: '¡Sentencia Sagrada: ' },
            { text: strongest.nombre, color: strongestColor, bold: true },
            { text: ' ha sido destruido!' },
          ]
        );
        if (activeP === 1) {
          onRecordCombatStats?.({
            spellsCast: 1,
            damageDealt: strongest.hpActual,
            enemiesDefeated: 1,
          });
          advanceMinionSlayerContract(1);
        }
      }
      setSpellToConfirm(null);
    } else if (spell.id === 'gravedad') {
      const master = unitsRef.current.find((u) => u.dueño === activeP && u.esMaestra && u.hpActual > 0);
      if (!master) {
        triggerBattleMessage('No se encontró a tu Soberano en el tablero.', '#ef4444');
        setSpellToConfirm(null);
        return;
      }
      const gravity = resolveGravedadSpellTransition(unitsRef.current, activeP);
      if (!gravity) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('🌌 ¡La barrera de Gravedad ya está activa al máximo (2 turnos)!', '#818cf8');
        setSpellToConfirm(null);
        return;
      }

      setLastPlayerMoveAction(null);
      gameAudio.playShieldBlock();
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
        onRecordCombatStats?.({ spellsCast: 1 });
      }
      updateUnitsSync(gravity.nextUnits);

      gravity.repelledHexes.forEach((destHex) => {
        spawnFloatingText('🌌 REPELIDO', destHex, '#818cf8');
      });
      spawnFloatingText('🌌 GRAVEDAD ACTIVA (2T)', gravity.master.posicion, '#818cf8');
      triggerSpellVFX('gravedad', gravity.master.posicion, '#818cf8');
      triggerBattleMessage(
        gravity.pushedCount > 0
          ? `🌌 ¡Gravedad activa (2 turnos): ${gravity.pushedCount} rival(es) repelido(s) y casillas adyacentes bloqueadas!`
          : '🌌 ¡Gravedad activa (2 turnos): las casillas adyacentes a tu Soberano bloquean el paso rival!',
        '#818cf8'
      );
      setSpellToConfirm(null);
    } else {
      // Hechizos dirigidos a objetivo (Relámpago, Escudo, Transposición, Juicio, Vínculo, Prisión, Ira de Ra)
      clearSelection();
      cancelInvocation();
      setHechizoEnEspera(spell.id);
      setSpellToConfirm(null);
      triggerBattleMessage(
        `Selecciona la unidad objetivo para ${spell.name} (o pulsa Cancelar Hechizo)`,
        spell.color
      );
    }
  });

  const cancelSpellCast = useCallback(() => {
    setSpellToConfirm(null);
    setHechizoEnEspera(null);
    gameAudio.playCrispClick();
  }, [setHechizoEnEspera]);

  const castSpellOnTarget = useStableCallback((target: UnitData) => {
    if (!hechizoEnEspera) return;
    if (isCombatActionLockedRef?.current || isAiRunningRef?.current || jugadorActivoRef.current !== 1) {
      setHechizoEnEspera(null);
      return;
    }
    const liveUnitsSnapshot = unitsRef.current;
    const liveTarget = liveUnitsSnapshot.find((u) => u.id === target.id);
    if (!liveTarget || target.hpActual <= 0 || liveTarget.hpActual <= 0) {
      gameAudio.playErrorBuzz();
      triggerBattleMessage('El objetivo seleccionado ya ha caído en combate.', '#ef4444');
      return;
    }
    const spell = CATALOG_GRIMOIRE_SPELLS[hechizoEnEspera];
    if (!spell) {
      setHechizoEnEspera(null);
      return;
    }
    const cost = spell.cost;
    const activeP = jugadorActivoRef.current;
    const currentMana = manaRef.current[`J${activeP}`];
    if (currentMana < cost) {
      triggerBattleMessage('¡Maná insuficiente!', '#ef4444');
      setHechizoEnEspera(null);
      return;
    }

    const myMaster = liveUnitsSnapshot.find(
      (u) => u.dueño === activeP && u.esMaestra && u.hpActual > 0
    );
    target = liveTarget;

    if (hechizoEnEspera === 'rayo') {
      if (target.dueño === activeP) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('Relámpago debe ser lanzado contra un enemigo.', '#f87171');
        return;
      }
      if (myMaster && getHexDistance(myMaster.posicion, target.posicion) > 3) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('El objetivo está fuera del rango de 3 celdas de tu Maestra.', '#f87171');
        return;
      }
      const rayo = resolveRayoSpellTransition(unitsRef.current, activeP, target.id);
      if (!rayo) return;

      setLastPlayerMoveAction(null);
      gameAudio.playArcadeLaser();
      triggerSpellVFX('rayo', target.posicion, '#38bdf8');
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
      }

      const rayoTargetColor = getCombatOwnerLogColor(target.dueño);
      const rayoCasterColor = getCombatOwnerLogColor(activeP);
      if (rayo.spellDmg.shieldBroken) {
        gameAudio.playShieldBlock();
        spawnFloatingText(
          rayo.spellDmg.effectiveDmg === 0
            ? '🛡️ BARRERA ABSORBIÓ'
            : `🛡️ -${rayo.spellDmg.effectiveDmg} HP`,
          target.posicion,
          '#34d399'
        );
        triggerBattleMessage(
          `🛡️ ¡El Escudo de ${target.nombre} absorbió el Relámpago (${rayo.spellDmg.effectiveDmg} HP)!`,
          '#34d399',
          [
            { text: '🛡️ ¡El Escudo de ' },
            { text: target.nombre, color: rayoTargetColor, bold: true },
            { text: ` absorbió el Relámpago (${rayo.spellDmg.effectiveDmg} HP)!` },
          ]
        );
      } else {
        spawnFloatingText(`-${rayo.spellDmg.effectiveDmg} Relámpago`, target.posicion, '#38bdf8');
        triggerBattleMessage(
          `⚡ ¡Relámpago impactó a ${target.nombre} (-${rayo.spellDmg.effectiveDmg} HP)!`,
          rayoCasterColor,
          [
            { text: '⚡ ¡Relámpago impactó a ' },
            { text: target.nombre, color: rayoTargetColor, bold: true },
            { text: ' (' },
            { text: `-${rayo.spellDmg.effectiveDmg} HP`, color: COMBAT_DAMAGE_LOG_COLOR, bold: true },
            { text: ')!' },
          ]
        );
      }

      updateUnitsSync(rayo.nextUnits);

      if (activeP === 1) {
        onRecordCombatStats?.({
          spellsCast: 1,
          damageDealt: rayo.spellDmg.effectiveDmg,
          enemiesDefeated: rayo.minionKilled || rayo.masterKilled ? 1 : 0,
        });
      }
      if (rayo.revive) {
        gameAudio.playVictoryFanfare();
        const isPhoenix = rayo.revive.kind === 'PHOENIX';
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
      } else if (activeP === 1 && rayo.minionKilled) {
        advanceMinionSlayerContract(1);
      }

      if (rayo.winner !== null) {
        handleMasterDefeated(rayo.winner);
      }
    } else if (hechizoEnEspera === 'escudo') {
      if (target.dueño !== activeP) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('El Escudo solo puede ser otorgado a una unidad aliada.', '#f87171');
        return;
      }
      setLastPlayerMoveAction(null);
      gameAudio.playShieldBlock();
      triggerSpellVFX('escudo', target.posicion, '#34d399');
      spendManaSync(activeP, cost);
      spawnFloatingText('🛡️ BARRERA ACTIVA', target.posicion, '#34d399');
      triggerBattleMessage(
        `🛡️ ¡Escudo divino activo en ${target.nombre} (Absorberá el próximo daño recibido)!`,
        '#34d399'
      );
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
        onRecordCombatStats?.({ spellsCast: 1 });
      }
      updateUnitsSync((prev) => resolveEscudoSpellTransition(prev, target.id));
    } else if (hechizoEnEspera === 'transposicion') {
      if (!myMaster) {
        setHechizoEnEspera(null);
        return;
      }
      if (target.id === myMaster.id) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage(
          'Selecciona otra unidad en el tablero para intercambiar lugares con tu Soberano.',
          '#f87171'
        );
        return;
      }
      const swap = resolveTransposicionSpellTransition(unitsRef.current, activeP, target.id);
      if (!swap) {
        setHechizoEnEspera(null);
        return;
      }
      setLastPlayerMoveAction(null);
      gameAudio.playConfirmSelect();
      triggerSpellVFX('transposicion', swap.oldMasterPos, '#a78bfa');
      triggerSpellVFX('transposicion', swap.oldTargetPos, '#a78bfa');
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
        onRecordCombatStats?.({ spellsCast: 1 });
      }
      updateUnitsSync(swap.nextUnits);
      spawnFloatingText('🔄 TRANSPOSICIÓN', swap.oldTargetPos, '#a78bfa');
      triggerBattleMessage(
        `🔄 ¡Transposición: ${swap.master.nombre} y ${swap.swapTarget.nombre} han intercambiado lugares!`,
        '#a78bfa'
      );
    } else if (hechizoEnEspera === 'juicio') {
      if (target.dueño === activeP || target.esMaestra) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('Juicio solo destruye criaturas enemigas no Maestras.', '#f87171');
        return;
      }
      const hasAdjacentAlly = liveUnitsSnapshot.some(
        (u) => u.dueño === activeP && u.hpActual > 0 && getHexDistance(u.posicion, target.posicion) === 1
      );
      if (!hasAdjacentAlly) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('Juicio requiere que una de tus criaturas esté adyacente al objetivo.', '#f87171');
        return;
      }
      const juicio = resolveInstantEliminationSpellTransition(unitsRef.current, target.id);
      if (!juicio) return;

      setLastPlayerMoveAction(null);
      gameAudio.playSwordClash();
      triggerSpellVFX('juicio', target.posicion, '#fbbf24');
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
      }
      updateUnitsSync(juicio.nextUnits);

      if (juicio.revive) {
        gameAudio.playVictoryFanfare();
        const isPhoenix = juicio.revive.kind === 'PHOENIX';
        spawnFloatingText(
          isPhoenix ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
          target.posicion,
          isPhoenix ? '#f97316' : '#c084fc'
        );
        triggerBattleMessage(
          isPhoenix
            ? '🔥 ¡El Fénix Eterno resiste el Juicio y renace de sus cenizas con 10 HP!'
            : `🌑 ¡${target.nombre} resucita con 1 HP tras el Juicio!`,
          isPhoenix ? '#f97316' : '#c084fc'
        );
        if (activeP === 1) {
          onRecordCombatStats?.({
            spellsCast: 1,
            damageDealt: target.hpActual,
          });
        }
      } else {
        const juicioTargetColor = getCombatOwnerLogColor(target.dueño);
        spawnFloatingText('⚖️ ¡JUICIO!', target.posicion, '#fbbf24');
        triggerBattleMessage(
          `¡Juicio: ${target.nombre} ha sido eliminado!`,
          '#fbbf24',
          [
            { text: '¡Juicio: ' },
            { text: target.nombre, color: juicioTargetColor, bold: true },
            { text: ' ha sido eliminado!' },
          ]
        );
        if (activeP === 1) {
          onRecordCombatStats?.({
            spellsCast: 1,
            damageDealt: target.hpActual,
            enemiesDefeated: 1,
          });
          advanceMinionSlayerContract(1);
        }
      }
    } else if (hechizoEnEspera === 'vinculo') {
      if (target.dueño !== activeP || target.esMaestra) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('Debes sacrificar una criatura aliada no Maestra.', '#f87171');
        return;
      }
      setLastPlayerMoveAction(null);
      gameAudio.playPowerupChime();
      triggerSpellVFX('vinculo', target.posicion, '#f43f5e');
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
        onRecordCombatStats?.({ spellsCast: 1 });
      }
      if (myMaster) {
        triggerSpellVFX('escudo', myMaster.posicion, '#10b981');
        spawnFloatingText('+5 HP', myMaster.posicion, '#10b981');
      }
      triggerBattleMessage(`¡Vínculo: Sacrificio completado (+5 HP al Rey)!`, '#f43f5e');
      updateUnitsSync((prev) => resolveVinculoSpellTransition(prev, activeP, target.id));
    } else if (hechizoEnEspera === 'prision') {
      if (target.dueño === activeP || target.esMaestra) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage('Prisión solo se aplica a criaturas enemigas no Maestras.', '#f87171');
        return;
      }
      setLastPlayerMoveAction(null);
      gameAudio.playShieldBlock();
      triggerSpellVFX('prision', target.posicion, '#94a3b8');
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
        onRecordCombatStats?.({ spellsCast: 1 });
      }
      const prisionTargetColor = getCombatOwnerLogColor(target.dueño);
      spawnFloatingText('⛓️ PRISIÓN (2T)', target.posicion, '#94a3b8');
      triggerBattleMessage(
        `¡Prisión: ${target.nombre} ha sido inmovilizado durante 2 turnos!`,
        '#94a3b8',
        [
          { text: '¡Prisión: ' },
          { text: target.nombre, color: prisionTargetColor, bold: true },
          { text: ' ha sido inmovilizado durante 2 turnos!' },
        ]
      );
      updateUnitsSync((prev) => resolvePrisionSpellTransition(prev, target.id));
    } else if (hechizoEnEspera === 'ira_ra') {
      setLastPlayerMoveAction(null);
      gameAudio.playChiptuneExplosion();
      triggerSpellVFX('ira_ra', target.posicion, '#f97316');
      spendManaSync(activeP, cost);
      checkTutorialStepProgression('CAST_SPELL');
      if (activeP === 1) {
        advanceArcaneMightContract();
      }
      const targetCoord = HEX_MAP[target.posicion];
      const targetRow = targetCoord ? targetCoord.r : 0;
      spawnFloatingText('🔥 IRA DE RA', target.posicion, '#f97316');
      triggerBattleMessage('¡Ira de Ra: Línea de fuego calcinante (-4 HP)!', '#f97316');

      const ira = resolveIraRaSpellTransition(unitsRef.current, activeP, targetRow);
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
        triggerSpellVFX('ira_ra', fx.pos, '#f97316');
      });

      if (ira.revivedEntries.length > 0) {
        gameAudio.playVictoryFanfare();
        ira.revivedEntries.forEach((entry) => {
          spawnFloatingText(
            entry.kind === 'PHOENIX' ? '🔥 ¡RENACER ÍGNEO (10 HP)!' : '🌑 ¡CORONA DEL ABISMO (1 HP)!',
            entry.pos,
            entry.kind === 'PHOENIX' ? '#f97316' : '#c084fc'
          );
        });
        triggerBattleMessage(
          ira.revivedEntries.some((e) => e.kind === 'PHOENIX')
            ? '🔥 ¡El Fénix Eterno renace de sus cenizas con 10 HP!'
            : '🌑 ¡La Corona del Abismo evita la caída y resucita con 1 HP!',
          '#f97316'
        );
      }
      if (activeP === 1) {
        onRecordCombatStats?.({
          spellsCast: 1,
          damageDealt: ira.totalEnemyDamage,
          enemiesDefeated: ira.killedEnemyMinions + (ira.enemyMasterKilled ? 1 : 0),
        });
        if (ira.killedEnemyMinions > 0) {
          advanceMinionSlayerContract(ira.killedEnemyMinions);
        }
      }

      if (ira.winner === 'DRAW') {
        triggerBattleMessage(
          '⚖️ ¡EMPATE! Ambos Soberanos cayeron simultáneamente bajo la Ira de Ra.',
          '#fbbf24'
        );
        handleMasterDefeated('DRAW');
      } else if (ira.winner !== null) {
        handleMasterDefeated(ira.winner);
      }
    }

    setHechizoEnEspera(null);
  });

  return {
    spellToConfirm,
    setSpellToConfirm,
    executeMeleeAttack,
    selectSpell,
    confirmSpellCast,
    cancelSpellCast,
    castSpellOnTarget,
    clearCombatResolutionTimeouts,
  };
}
