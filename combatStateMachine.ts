import { SpecialHexRune, UnitData } from './types';
import { getHexDistance } from './hexGrid';
import {
  AttackDamageCalculationResult,
  calculateAttackDamagePreview,
  calculateTitanEntryDirectDamageHp,
  consumeUnitShieldCharge,
  hasSerenityRegenOrb,
} from './tacticalCombatFormulas';
import { getUnitSovereignPassives } from './sovereignPassives';

/**
 * Fases canónicas de un turno de combate, sincronizadas en tiempo real
 * con `CombatStateContext` y ejecutadas por el flujo vivo de combate.
 */
export type CombatTurnPhase =
  | 'STANDBY'           // Fuera de turno activo o sesión recién reiniciada
  | 'ROLLING_DICE'      // Dados en lanzamiento / animación física
  | 'SUMMON_SELECTION'  // Elección de invocación o colocación en casilla dorada
  | 'ACTION_PHASE'      // Movimiento, ataque o lanzamiento de hechizos
  | 'RESOLVING_COMBAT'  // Resolución de impacto, efecto de entrada o conjuro
  | 'TURN_TRANSITION'   // Cierre de turno, runas y ejecución del turno IA
  | 'MATCH_RESOLVED';   // Victoria, derrota o empate concluido

export type CombatPhaseEvent =
  | { type: 'RESET_SESSION' }
  | { type: 'BEGIN_COMBAT' }
  | { type: 'START_DICE_ROLL' }
  | { type: 'FINISH_DICE_ROLL'; hasSummonOrChoice: boolean }
  | { type: 'OPEN_SUMMON_SELECTION' }
  | { type: 'COMPLETE_SUMMON_SELECTION' }
  | { type: 'BEGIN_COMBAT_RESOLUTION' }
  | { type: 'FINISH_COMBAT_RESOLUTION' }
  | { type: 'BEGIN_TURN_TRANSITION' }
  | { type: 'START_PLAYER_TURN' }
  | { type: 'RESOLVE_MATCH' };

/**
 * Transición pura de la fase de turno del motor de combate.
 */
export function transitionCombatTurnPhase(
  currentPhase: CombatTurnPhase,
  event: CombatPhaseEvent
): CombatTurnPhase {
  if (event.type === 'RESET_SESSION') return 'STANDBY';
  if (event.type === 'BEGIN_COMBAT') return 'ACTION_PHASE';
  if (event.type === 'RESOLVE_MATCH') return 'MATCH_RESOLVED';
  if (currentPhase === 'MATCH_RESOLVED') return 'MATCH_RESOLVED';

  switch (event.type) {
    case 'START_DICE_ROLL':
      return 'ROLLING_DICE';
    case 'FINISH_DICE_ROLL':
      return event.hasSummonOrChoice ? 'SUMMON_SELECTION' : 'ACTION_PHASE';
    case 'OPEN_SUMMON_SELECTION':
      return 'SUMMON_SELECTION';
    case 'COMPLETE_SUMMON_SELECTION':
      return currentPhase === 'SUMMON_SELECTION' ? 'ACTION_PHASE' : currentPhase;
    case 'BEGIN_COMBAT_RESOLUTION':
      return 'RESOLVING_COMBAT';
    case 'FINISH_COMBAT_RESOLUTION':
      return currentPhase === 'RESOLVING_COMBAT' ? 'ACTION_PHASE' : currentPhase;
    case 'BEGIN_TURN_TRANSITION':
      return 'TURN_TRANSITION';
    case 'START_PLAYER_TURN':
      return 'ACTION_PHASE';
    default:
      return currentPhase;
  }
}

/**
 * Función PURA que analiza el resultado de 3 dados:
 * Detecta Triples, Dobles con Maestría o Escaleras Consecutivas.
 */
export function analyzeDiceCombination(rolls: [number, number, number]): {
  outcome: 'NONE' | 'DOUBLE' | 'TRIPLE' | 'LADDER' | 'WHIFF';
  level: number;
  mastery: number;
} {
  const [d1, d2, d3] = rolls;
  if (!d1 || !d2 || !d3) {
    return { outcome: 'NONE', level: 0, mastery: 0 };
  }

  // Triple Sagrado
  if (d1 === d2 && d2 === d3) {
    return { outcome: 'TRIPLE', level: 7, mastery: d1 };
  }

  // Pareja (Doble): la pareja define el nivel, el dado restante la maestría
  if (d1 === d2) {
    return { outcome: 'DOUBLE', level: d1, mastery: d3 };
  }
  if (d1 === d3) {
    return { outcome: 'DOUBLE', level: d1, mastery: d2 };
  }
  if (d2 === d3) {
    return { outcome: 'DOUBLE', level: d2, mastery: d1 };
  }

  // Escalera Táctica: tres dados consecutivos (1-2-3, 2-3-4, 3-4-5, 4-5-6)
  const sorted = [...rolls].sort((a, b) => a - b);
  if (sorted[0] + 1 === sorted[1] && sorted[1] + 1 === sorted[2]) {
    return { outcome: 'LADDER', level: sorted[2], mastery: sorted[0] };
  }

  return { outcome: 'WHIFF', level: 0, mastery: 0 };
}

export const MAX_CONSECUTIVE_WHIFFS = 3;

/**
 * Protección simétrica contra malas tiradas ("whiff protection" / pity timer)
 * compartida entre Jugador 1 y la IA:
 * Tras 3 tiradas consecutivas sin Triple, Doble ni Escalera, fuerza automáticamente
 * un Doble (d2 = d1) y reinicia el contador de fallos a 0.
 */
export function applySymmetricWhiffProtection(
  rolls: [number, number, number],
  consecutiveWhiffs: number
): {
  rolls: [number, number, number];
  nextConsecutiveWhiffs: number;
  triggered: boolean;
} {
  const [d1, d2, d3] = rolls;
  const analysis = analyzeDiceCombination(rolls);

  if (analysis.outcome === 'WHIFF') {
    if (consecutiveWhiffs >= MAX_CONSECUTIVE_WHIFFS) {
      return {
        rolls: [d1, d1, d3],
        nextConsecutiveWhiffs: 0,
        triggered: true,
      };
    }
    return {
      rolls: [d1, d2, d3],
      nextConsecutiveWhiffs: consecutiveWhiffs + 1,
      triggered: false,
    };
  }

  return {
    rolls: [d1, d2, d3],
    nextConsecutiveWhiffs: 0,
    triggered: false,
  };
}

/**
 * Refresco puro de estados de unidades al iniciar el turno de `startingPlayer`:
 * - Reduce duración de Gravedad del jugador que inicia turno.
 * - Reduce turnos de congelación (si permanece congelada, no puede actuar y expira su bono de Lava).
 * - Reactiva `yaSeMovio: false` para las unidades listas del jugador que inicia turno.
 */
export function refreshUnitsForNextTurn(
  unitsList: UnitData[],
  startingPlayer?: 1 | 2
): UnitData[] {
  return unitsList.map((u) => {
    const nextGravityTurns =
      startingPlayer !== undefined && u.dueño === startingPlayer && (u.gravityTurns || 0) > 0
        ? Math.max(0, (u.gravityTurns || 0) - 1)
        : u.gravityTurns;

    const currentFrozenTurns =
      u.frozenTurns !== undefined ? u.frozenTurns : u.isFrozen ? 1 : 0;

    if (startingPlayer === undefined || u.dueño === startingPlayer) {
      if (currentFrozenTurns > 0) {
        return {
          ...u,
          isFrozen: true,
          frozenTurns: currentFrozenTurns - 1,
          yaSeMovio: true,
          gravityTurns: nextGravityTurns,
          bonusDamageNextTurn: 0,
        };
      }
      return {
        ...u,
        isFrozen: false,
        frozenTurns: 0,
        yaSeMovio: false,
        gravityTurns: nextGravityTurns,
      };
    }

    if (currentFrozenTurns <= 0 && u.isFrozen) {
      return {
        ...u,
        isFrozen: false,
        frozenTurns: 0,
        yaSeMovio: u.yaSeMovio,
        gravityTurns: nextGravityTurns,
      };
    }

    return u.isFrozen
      ? { ...u, isFrozen: true, yaSeMovio: true, gravityTurns: nextGravityTurns }
      : { ...u, yaSeMovio: u.yaSeMovio, gravityTurns: nextGravityTurns };
  });
}

export interface EndOfTurnRuneEvent {
  type: 'LAVA' | 'HEAL' | 'MANA';
  unitId: string;
  unitName: string;
  hexId: number;
}

/**
 * Transición PURA de cierre de turno para las Runas Especiales del tablero y expiración de Lava.
 * Compartida exactamente entre Jugador 1 (`passTurn`) y la IA (`finalizeTurnAndPassToPlayer`).
 */
export function resolveEndOfTurnRunes(
  units: UnitData[],
  endingPlayer: 1 | 2,
  specialRunes: SpecialHexRune[]
): {
  nextUnits: UnitData[];
  gainedMana: number;
  runeEvents: EndOfTurnRuneEvent[];
} {
  let gainedMana = 0;
  const runeEvents: EndOfTurnRuneEvent[] = [];

  const nextUnits = units.map((u) => {
    if (u.dueño !== endingPlayer) return u;
    if (u.hpActual <= 0) {
      return (u.bonusDamageNextTurn || 0) !== 0 ? { ...u, bonusDamageNextTurn: 0 } : u;
    }

    const runeOnHex =
      specialRunes.length > 0
        ? specialRunes.find((r) => r.hexId === u.posicion)
        : undefined;

    if (runeOnHex) {
      if (runeOnHex.type === 'LAVA') {
        const burnedHp = Math.max(1, u.hpActual - 1);
        runeEvents.push({
          type: 'LAVA',
          unitId: u.id,
          unitName: u.nombre,
          hexId: u.posicion,
        });
        return {
          ...u,
          hpActual: burnedHp,
          bonusDamageNextTurn: 2,
        };
      }
      if (runeOnHex.type === 'HEAL') {
        const healedHp = Math.min(u.hpMax, u.hpActual + 2);
        runeEvents.push({
          type: 'HEAL',
          unitId: u.id,
          unitName: u.nombre,
          hexId: u.posicion,
        });
        return {
          ...u,
          hpActual: healedHp,
          bonusDamageNextTurn: 0,
        };
      }
      if (runeOnHex.type === 'MANA') {
        gainedMana += 1;
        runeEvents.push({
          type: 'MANA',
          unitId: u.id,
          unitName: u.nombre,
          hexId: u.posicion,
        });
        return (u.bonusDamageNextTurn || 0) !== 0 ? { ...u, bonusDamageNextTurn: 0 } : u;
      }
    }

    // Si la unidad termina su turno sin atacar ni permanecer en Lava, expira el bono del turno previo
    return (u.bonusDamageNextTurn || 0) !== 0 ? { ...u, bonusDamageNextTurn: 0 } : u;
  });

  return { nextUnits, gainedMana, runeEvents };
}

/**
 * Transición PURA de inicio de turno: refresca estados de unidades y aplica
 * regeneración pasiva del Soberano (Orbe Luz Serena + Aureola/Título).
 */
export function resolveStartOfTurnTransition(
  units: UnitData[],
  startingPlayer: 1 | 2
): {
  nextUnits: UnitData[];
  masterRegenAmount: number;
  masterRegenHexId: number | null;
} {
  let refreshed = refreshUnitsForNextTurn(units, startingPlayer);
  const hasSerenity = refreshed.some(
    (u) =>
      u.dueño === startingPlayer &&
      u.hpActual > 0 &&
      hasSerenityRegenOrb(u.equippedOrbs || u.orbs)
  );
  const startingMaster = refreshed.find(
    (u) => u.dueño === startingPlayer && u.esMaestra && u.hpActual > 0
  );
  const masterHaloRegen = startingMaster
    ? getUnitSovereignPassives(startingMaster).masterRegenPerTurn
    : 0;
  const totalRegen = (hasSerenity ? 1 : 0) + masterHaloRegen;

  let masterRegenAmount = 0;
  let masterRegenHexId: number | null = null;

  if (totalRegen > 0 && startingMaster && startingMaster.hpActual < startingMaster.hpMax) {
    masterRegenAmount = totalRegen;
    masterRegenHexId = startingMaster.posicion;
    refreshed = refreshed.map((u) => {
      if (u.id === startingMaster.id) {
        return { ...u, hpActual: Math.min(u.hpMax, u.hpActual + totalRegen) };
      }
      return u;
    });
  }

  return {
    nextUnits: refreshed,
    masterRegenAmount,
    masterRegenHexId,
  };
}

export interface MeleeAttackTransitionResult {
  nextUnits: UnitData[];
  calc: AttackDamageCalculationResult;
  attacker: UnitData;
  defender: UnitData;
  effectiveSolarLight: boolean;
  effectiveChainLightning: boolean;
  isDefenderKilled: boolean;
  defeatedEnemyMinion: boolean;
  winner: 1 | 2 | null;
  solarMasterHealedHexId: number | null;
}

/**
 * Transición PURA y canónica para la resolución de un ataque cuerpo a cuerpo.
 * Compartida exactamente entre Jugador 1 (`useCombatResolution.ts`) y la IA (`aiTurnRunner.ts`)
 * usando las fórmulas unificadas de `calculateAttackDamagePreview`.
 */
export function resolveMeleeAttackTransition(
  units: UnitData[],
  attackerId: string,
  defenderId: string,
  cityTimeOfDay: 0 | 1 | 2 = 0,
  extraBonusDamage = 0
): MeleeAttackTransitionResult | null {
  const attacker = units.find((u) => u.id === attackerId);
  const defender = units.find((u) => u.id === defenderId);

  if (!attacker || !defender || attacker.hpActual <= 0 || defender.hpActual <= 0) {
    return null;
  }

  const calc = calculateAttackDamagePreview(
    attacker,
    defender,
    cityTimeOfDay,
    extraBonusDamage,
    units
  );

  const effectiveSolarLight = calc.hasSolarLight && !calc.isMasterShieldFullBlock;
  const effectiveChainLightning = calc.hasChainLightning && !calc.isMasterShieldFullBlock;
  const attackerAfterVampHp = Math.min(
    attacker.hpMax,
    attacker.hpActual + calc.vampiricHealAmount
  );

  const allyMasterBefore = effectiveSolarLight
    ? units.find((u) => u.dueño === attacker.dueño && u.esMaestra && u.hpActual > 0)
    : undefined;
  const solarMasterHealedHexId =
    allyMasterBefore && allyMasterBefore.hpActual < allyMasterBefore.hpMax
      ? allyMasterBefore.posicion
      : null;

  const isDefenderKilled = calc.remainingHp <= 0 && !calc.resurrectionKind;
  const defeatedEnemyMinion = isDefenderKilled && !defender.esMaestra;
  const winner: 1 | 2 | null =
    isDefenderKilled && defender.esMaestra ? (defender.dueño === 2 ? 1 : 2) : null;

  const nextUnits = units
    .map((u) => {
      if (u.id === defender.id) {
        if (calc.remainingHp <= 0 && calc.resurrectionKind) {
          const revivedHp =
            calc.resurrectionHp ?? (calc.resurrectionKind === 'SHADOW_ORB' ? 1 : 10);
          return {
            ...u,
            hpActual: revivedHp,
            hasResurrected: true,
            ...(calc.shieldBrokenDefender ? consumeUnitShieldCharge(u) : {}),
            isFrozen: calc.defenderFrozen ? true : u.isFrozen,
            frozenTurns: calc.defenderFrozen
              ? Math.max(u.frozenTurns || 0, 1)
              : u.frozenTurns,
            yaSeMovio: calc.defenderFrozen ? true : u.yaSeMovio,
          };
        }
        if (calc.remainingHp <= 0 && defender.esMaestra) {
          return {
            ...u,
            hpActual: 0,
            hasShield: false,
            shieldCharges: 0,
          };
        }
        return {
          ...u,
          hpActual: calc.remainingHp,
          ...(calc.shieldBrokenDefender ? consumeUnitShieldCharge(u) : {}),
          isFrozen: calc.defenderFrozen ? true : u.isFrozen,
          frozenTurns: calc.defenderFrozen
            ? Math.max(u.frozenTurns || 0, 1)
            : u.frozenTurns,
          yaSeMovio: calc.defenderFrozen ? true : u.yaSeMovio,
        };
      }

      if (u.id === attacker.id) {
        const effectiveHp =
          effectiveSolarLight && u.esMaestra
            ? Math.min(u.hpMax, attackerAfterVampHp + 1)
            : attackerAfterVampHp;
        return {
          ...u,
          hpActual: effectiveHp,
          yaSeMovio: true,
          bonusDamageNextTurn: 0,
          lastAttackSeq: (u.lastAttackSeq || 0) + 1,
        };
      }

      if (effectiveSolarLight && u.dueño === attacker.dueño && u.esMaestra && u.hpActual > 0) {
        return {
          ...u,
          hpActual: Math.min(u.hpMax, u.hpActual + 1),
        };
      }

      return u;
    })
    .filter((u) => u.hpActual > 0 || u.esMaestra);

  return {
    nextUnits,
    calc,
    attacker,
    defender,
    effectiveSolarLight,
    effectiveChainLightning,
    isDefenderKilled,
    defeatedEnemyMinion,
    winner,
    solarMasterHealedHexId,
  };
}

export interface ChainLightningBounceTransitionResult {
  nextUnits: UnitData[];
  secondary: UnitData;
  result: ReturnType<typeof calculateTitanEntryDirectDamageHp>;
}

/**
 * Transición PURA para el rebote secundario del Orbe Chispa Cósmica (Arco Voltaico).
 * Compartida entre Jugador 1 y la IA.
 */
export function resolveChainLightningBounceTransition(
  units: UnitData[],
  attackerOwner: 1 | 2,
  primaryDefenderId: string,
  primaryDefenderHex: number
): ChainLightningBounceTransitionResult | null {
  const bounceTargets = units.filter(
    (u) =>
      u.id !== primaryDefenderId &&
      !u.esMaestra &&
      u.hpActual > 0 &&
      u.dueño !== attackerOwner &&
      getHexDistance(primaryDefenderHex, u.posicion) <= 2
  );
  if (bounceTargets.length === 0) return null;

  bounceTargets.sort(
    (a, b) =>
      getHexDistance(primaryDefenderHex, a.posicion) -
        getHexDistance(primaryDefenderHex, b.posicion) || a.hpActual - b.hpActual
  );
  const secondary = bounceTargets[0];
  const result = calculateTitanEntryDirectDamageHp(secondary, 2);

  const nextUnits = units
    .map((u) => {
      if (u.id !== secondary.id) return u;
      return {
        ...u,
        hpActual: result.nextHp,
        ...(result.shieldBroken ? consumeUnitShieldCharge(u) : {}),
        ...(result.phoenixResurrected || result.shadowOrbResurrected
          ? { hasResurrected: true }
          : {}),
      };
    })
    .filter((u) => u.hpActual > 0 || u.esMaestra);

  return {
    nextUnits,
    secondary,
    result,
  };
}
