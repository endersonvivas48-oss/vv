import { UnitData } from './types';
import { getHexDistance, HEX_MAP } from './hexGrid';
import {
  calculateSpellDamageWithShield,
  calculateTitanEntryDirectDamageHp,
  consumeUnitShieldCharge,
  resolveUnitDefeatResurrection,
} from './tacticalCombatFormulas';

type UnitDefeatResurrectionResult = NonNullable<ReturnType<typeof resolveUnitDefeatResurrection>>;
import { getUnitSovereignPassives } from './sovereignPassives';

/**
 * Transiciones PURAS y canónicas para todos los hechizos del Grimorio y efectos
 * de entrada de Titanes Ascendidos.
 * Compartidas exactamente entre Jugador 1 (`useCombatResolution.ts`, `usePlayerTurnActions.ts`)
 * y la IA (`aiTurnRunner.ts`) para garantizar paridad total de reglas, escudos y resurrecciones.
 */

export interface SpellHitVisualEffect {
  pos: number;
  effectiveDmg: number;
  shieldBroken: boolean;
}

export interface SpellRevivedVisualEntry {
  pos: number;
  kind: 'PHOENIX' | 'SHADOW_ORB';
}

export function resolveTormentaSpellTransition(
  units: UnitData[],
  casterOwner: 1 | 2
): {
  nextUnits: UnitData[];
  spellDmgBonus: number;
  hitEffects: SpellHitVisualEffect[];
  revivedEntries: SpellRevivedVisualEntry[];
  totalDamage: number;
  killedEnemyMinions: number;
  enemyMasterKilled: boolean;
  winner: 1 | 2 | null;
} {
  const casterMaster = units.find((u) => u.dueño === casterOwner && u.esMaestra);
  const spellDmgBonus = getUnitSovereignPassives(casterMaster).spellDamageBonus;

  let enemyMasterKilled = false;
  let killedEnemyMinions = 0;
  let totalDamage = 0;
  const revivedEntries: SpellRevivedVisualEntry[] = [];
  const hitEffects: SpellHitVisualEffect[] = [];

  const nextUnits = units
    .map((u) => {
      if (u.dueño !== casterOwner && u.hpActual > 0) {
        const spellDmg = calculateSpellDamageWithShield(u, 1, spellDmgBonus);
        totalDamage += spellDmg.effectiveDmg;
        hitEffects.push({
          pos: u.posicion,
          effectiveDmg: spellDmg.effectiveDmg,
          shieldBroken: spellDmg.shieldBroken,
        });
        const revInfo = spellDmg.remainingHp <= 0 ? resolveUnitDefeatResurrection(u) : null;
        if (revInfo) {
          revivedEntries.push({ pos: u.posicion, kind: revInfo.kind });
          return {
            ...u,
            hpActual: revInfo.reviveHp,
            hasResurrected: true,
            ...(spellDmg.shieldBroken ? consumeUnitShieldCharge(u) : {}),
          };
        }
        if (spellDmg.remainingHp <= 0 && u.esMaestra) {
          enemyMasterKilled = true;
        } else if (spellDmg.remainingHp <= 0 && !u.esMaestra) {
          killedEnemyMinions++;
        }
        return {
          ...u,
          hpActual: spellDmg.remainingHp,
          ...(spellDmg.shieldBroken ? consumeUnitShieldCharge(u) : {}),
        };
      }
      return u;
    })
    .filter((u) => u.hpActual > 0 || u.esMaestra);

  return {
    nextUnits,
    spellDmgBonus,
    hitEffects,
    revivedEntries,
    totalDamage,
    killedEnemyMinions,
    enemyMasterKilled,
    winner: enemyMasterKilled ? casterOwner : null,
  };
}

export function resolveIraRaSpellTransition(
  units: UnitData[],
  casterOwner: 1 | 2,
  targetRow: number
): {
  nextUnits: UnitData[];
  hitEffects: SpellHitVisualEffect[];
  revivedEntries: SpellRevivedVisualEntry[];
  totalEnemyDamage: number;
  killedEnemyMinions: number;
  enemyMasterKilled: boolean;
  casterMasterKilled: boolean;
  winner: 1 | 2 | 'DRAW' | null;
} {
  const casterMaster = units.find((u) => u.dueño === casterOwner && u.esMaestra);
  const spellDmgBonus = getUnitSovereignPassives(casterMaster).spellDamageBonus;

  let enemyMasterKilled = false;
  let casterMasterKilled = false;
  let killedEnemyMinions = 0;
  let totalEnemyDamage = 0;
  const revivedEntries: SpellRevivedVisualEntry[] = [];
  const hitEffects: SpellHitVisualEffect[] = [];

  const nextUnits = units
    .map((u) => {
      const c = HEX_MAP[u.posicion];
      if (c && c.r === targetRow && u.hpActual > 0) {
        const spellDmg = calculateSpellDamageWithShield(u, 4, spellDmgBonus);
        if (u.dueño !== casterOwner) {
          totalEnemyDamage += spellDmg.effectiveDmg;
        }
        hitEffects.push({
          pos: u.posicion,
          effectiveDmg: spellDmg.effectiveDmg,
          shieldBroken: spellDmg.shieldBroken,
        });
        const revInfo = spellDmg.remainingHp <= 0 ? resolveUnitDefeatResurrection(u) : null;
        if (revInfo) {
          revivedEntries.push({ pos: u.posicion, kind: revInfo.kind });
          return {
            ...u,
            hpActual: revInfo.reviveHp,
            hasResurrected: true,
            ...(spellDmg.shieldBroken ? consumeUnitShieldCharge(u) : {}),
          };
        }
        if (spellDmg.remainingHp <= 0 && u.esMaestra) {
          if (u.dueño !== casterOwner) enemyMasterKilled = true;
          else casterMasterKilled = true;
        } else if (spellDmg.remainingHp <= 0 && !u.esMaestra && u.dueño !== casterOwner) {
          killedEnemyMinions++;
        }
        return {
          ...u,
          hpActual: spellDmg.remainingHp,
          ...(spellDmg.shieldBroken ? consumeUnitShieldCharge(u) : {}),
        };
      }
      return u;
    })
    .filter((u) => u.hpActual > 0 || u.esMaestra);

  const winner: 1 | 2 | 'DRAW' | null =
    enemyMasterKilled && casterMasterKilled
      ? 'DRAW'
      : enemyMasterKilled
      ? casterOwner
      : casterMasterKilled
      ? casterOwner === 1
        ? 2
        : 1
      : null;

  return {
    nextUnits,
    hitEffects,
    revivedEntries,
    totalEnemyDamage,
    killedEnemyMinions,
    enemyMasterKilled,
    casterMasterKilled,
    winner,
  };
}

export function resolveRayoSpellTransition(
  units: UnitData[],
  casterOwner: 1 | 2,
  targetId: string
): {
  nextUnits: UnitData[];
  target: UnitData;
  spellDmg: ReturnType<typeof calculateSpellDamageWithShield>;
  revive: UnitDefeatResurrectionResult | null;
  minionKilled: boolean;
  masterKilled: boolean;
  winner: 1 | 2 | null;
} | null {
  const target = units.find(
    (u) => u.id === targetId && u.dueño !== casterOwner && u.hpActual > 0
  );
  if (!target) return null;

  const casterMaster = units.find(
    (u) => u.dueño === casterOwner && u.esMaestra && u.hpActual > 0
  );
  if (casterMaster && getHexDistance(casterMaster.posicion, target.posicion) > 3) {
    return null;
  }

  const spellDmgBonus = getUnitSovereignPassives(casterMaster).spellDamageBonus;
  const spellDmg = calculateSpellDamageWithShield(target, 2, spellDmgBonus);
  const revive = spellDmg.remainingHp <= 0 ? resolveUnitDefeatResurrection(target) : null;
  const minionKilled = !revive && spellDmg.remainingHp <= 0 && !target.esMaestra;
  const masterKilled = !revive && spellDmg.remainingHp <= 0 && target.esMaestra;

  const nextUnits = units
    .map((u) => {
      if (u.id !== target.id) return u;
      if (revive) {
        return {
          ...u,
          hpActual: revive.reviveHp,
          hasResurrected: true,
          ...(spellDmg.shieldBroken ? consumeUnitShieldCharge(u) : {}),
        };
      }
      return {
        ...u,
        hpActual: spellDmg.remainingHp,
        ...(spellDmg.shieldBroken ? consumeUnitShieldCharge(u) : {}),
      };
    })
    .filter((u) => u.hpActual > 0 || u.esMaestra);

  return {
    nextUnits,
    target,
    spellDmg,
    revive,
    minionKilled,
    masterKilled,
    winner: masterKilled ? casterOwner : null,
  };
}

export function resolveInstantEliminationSpellTransition(
  units: UnitData[],
  targetId: string
): {
  nextUnits: UnitData[];
  target: UnitData;
  revive: UnitDefeatResurrectionResult | null;
  defeatedMinion: boolean;
} | null {
  const target = units.find((u) => u.id === targetId && !u.esMaestra && u.hpActual > 0);
  if (!target) return null;

  const revive = resolveUnitDefeatResurrection(target);
  const nextUnits = revive
    ? units.map((u) =>
        u.id === target.id ? { ...u, hpActual: revive.reviveHp, hasResurrected: true } : u
      )
    : units.filter((u) => u.id !== target.id);

  return {
    nextUnits,
    target,
    revive,
    defeatedMinion: !revive,
  };
}

export function resolveGravedadSpellTransition(
  units: UnitData[],
  casterOwner: 1 | 2
): {
  nextUnits: UnitData[];
  master: UnitData;
  repelledHexes: number[];
  pushedCount: number;
} | null {
  const liveMaster = units.find(
    (u) => u.dueño === casterOwner && u.esMaestra && u.hpActual > 0
  );
  if (!liveMaster || (liveMaster.gravityTurns || 0) >= 2) return null;

  const occupiedSet = new Set(units.map((u) => u.posicion));
  const enemyMaster = units.find((u) => u.dueño !== casterOwner && u.esMaestra);
  const repelledPositions = new Map<string, number>();
  const repelledHexes: number[] = [];

  units.forEach((u) => {
    if (
      u.dueño !== casterOwner &&
      !u.esMaestra &&
      u.hpActual > 0 &&
      getHexDistance(liveMaster.posicion, u.posicion) === 1
    ) {
      const pushCandidates = Object.keys(HEX_MAP)
        .map((k) => parseInt(k, 10))
        .filter(
          (hexId) =>
            !occupiedSet.has(hexId) &&
            getHexDistance(u.posicion, hexId) === 1 &&
            getHexDistance(liveMaster.posicion, hexId) === 2
        );
      if (pushCandidates.length > 0) {
        if (enemyMaster) {
          pushCandidates.sort(
            (a, b) =>
              getHexDistance(a, enemyMaster.posicion) - getHexDistance(b, enemyMaster.posicion)
          );
        }
        const destHex = pushCandidates[0];
        occupiedSet.delete(u.posicion);
        occupiedSet.add(destHex);
        repelledPositions.set(u.id, destHex);
        repelledHexes.push(destHex);
      }
    }
  });

  const nextUnits = units.map((u) => {
    if (u.id === liveMaster.id) {
      return { ...u, gravityTurns: 2 };
    }
    const pushedHex = repelledPositions.get(u.id);
    if (pushedHex !== undefined) {
      return { ...u, posicion: pushedHex };
    }
    return u;
  });

  return {
    nextUnits,
    master: liveMaster,
    repelledHexes,
    pushedCount: repelledHexes.length,
  };
}

export function resolveEscudoSpellTransition(units: UnitData[], targetId: string): UnitData[] {
  return units.map((u) => {
    if (u.id !== targetId) return u;
    const nextCharges = (u.shieldCharges ?? (u.hasShield ? 1 : 0)) + 1;
    return { ...u, hasShield: true, shieldCharges: nextCharges };
  });
}

export function resolvePrisionSpellTransition(units: UnitData[], targetId: string): UnitData[] {
  return units.map((u) =>
    u.id === targetId
      ? {
          ...u,
          yaSeMovio: true,
          isFrozen: true,
          frozenTurns: Math.max(u.frozenTurns || 0, 2),
        }
      : u
  );
}

export function resolveVinculoSpellTransition(
  units: UnitData[],
  casterOwner: 1 | 2,
  sacrificeId: string
): UnitData[] {
  return units
    .filter((u) => u.id !== sacrificeId)
    .map((u) =>
      u.esMaestra && u.dueño === casterOwner && u.hpActual > 0
        ? { ...u, hpActual: Math.min(u.hpMax, u.hpActual + 5) }
        : u
    );
}

export function resolveTransposicionSpellTransition(
  units: UnitData[],
  casterOwner: 1 | 2,
  swapTargetId: string
): {
  nextUnits: UnitData[];
  master: UnitData;
  swapTarget: UnitData;
  oldMasterPos: number;
  oldTargetPos: number;
} | null {
  const master = units.find((u) => u.dueño === casterOwner && u.esMaestra && u.hpActual > 0);
  const swapTarget = units.find(
    (u) => u.id === swapTargetId && u.id !== master?.id && u.hpActual > 0
  );
  if (!master || !swapTarget) return null;

  const oldMasterPos = master.posicion;
  const oldTargetPos = swapTarget.posicion;
  const nextUnits = units.map((u) => {
    if (u.id === master.id) return { ...u, posicion: oldTargetPos };
    if (u.id === swapTarget.id) return { ...u, posicion: oldMasterPos };
    return u;
  });

  return {
    nextUnits,
    master,
    swapTarget,
    oldMasterPos,
    oldTargetPos,
  };
}

export function resolveTitan3AbyssalStrikeTransition(
  units: UnitData[],
  casterOwner: 1 | 2,
  summonHex: number
): {
  nextUnits: UnitData[];
  target: UnitData;
  result: ReturnType<typeof calculateTitanEntryDirectDamageHp>;
  winner: 1 | 2 | null;
} | null {
  const enemies = units.filter((u) => u.dueño !== casterOwner && u.hpActual > 0);
  if (enemies.length === 0) return null;

  const nearest = [...enemies].sort(
    (a, b) => getHexDistance(summonHex, a.posicion) - getHexDistance(summonHex, b.posicion)
  )[0];
  const result = calculateTitanEntryDirectDamageHp(nearest, 2);

  const nextUnits = units
    .map((u) => {
      if (u.id !== nearest.id) return u;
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
    target: nearest,
    result,
    winner: result.defeatedMaster ? casterOwner : null,
  };
}

export function resolveTitan4ThunderWrathTransition(
  units: UnitData[],
  casterOwner: 1 | 2,
  summonHex: number
): {
  nextUnits: UnitData[];
  stunnedHexes: Array<{ pos: number; dmg: number }>;
  shieldedHexes: Array<{ pos: number; dmg: number }>;
  killedHexes: Array<{ pos: number; dmg: number }>;
  revivedHexes: Array<{ pos: number; dmg: number; kind: 'PHOENIX' | 'SHADOW_ORB' }>;
  killedMinionCount: number;
  totalDamage: number;
  defeatedEnemyMaster: boolean;
  winner: 1 | 2 | null;
} {
  const stunnedHexes: Array<{ pos: number; dmg: number }> = [];
  const shieldedHexes: Array<{ pos: number; dmg: number }> = [];
  const killedHexes: Array<{ pos: number; dmg: number }> = [];
  const revivedHexes: Array<{ pos: number; dmg: number; kind: 'PHOENIX' | 'SHADOW_ORB' }> = [];
  let defeatedEnemyMaster = false;
  let killedMinionCount = 0;
  let totalDamage = 0;

  const nextUnits = units
    .map((u) => {
      if (
        u.dueño !== casterOwner &&
        u.hpActual > 0 &&
        getHexDistance(summonHex, u.posicion) === 1
      ) {
        const res = calculateTitanEntryDirectDamageHp(u, 2);
        totalDamage += res.effectiveDamage;
        if (res.defeatedMaster) {
          defeatedEnemyMaster = true;
          killedHexes.push({ pos: u.posicion, dmg: res.effectiveDamage });
        } else if (res.defeatedMinion) {
          killedMinionCount++;
          killedHexes.push({ pos: u.posicion, dmg: res.effectiveDamage });
        } else if (res.phoenixResurrected || res.shadowOrbResurrected) {
          revivedHexes.push({
            pos: u.posicion,
            dmg: res.effectiveDamage,
            kind: res.phoenixResurrected ? 'PHOENIX' : 'SHADOW_ORB',
          });
        } else if (res.shieldBroken) {
          shieldedHexes.push({ pos: u.posicion, dmg: res.effectiveDamage });
        } else {
          stunnedHexes.push({ pos: u.posicion, dmg: res.effectiveDamage });
        }
        return {
          ...u,
          hpActual: res.nextHp,
          ...(res.shieldBroken ? consumeUnitShieldCharge(u) : {}),
          ...(res.phoenixResurrected || res.shadowOrbResurrected
            ? { hasResurrected: true }
            : {}),
          isFrozen: res.nextHp > 0 && !res.shieldBroken ? true : u.isFrozen,
          frozenTurns:
            res.nextHp > 0 && !res.shieldBroken
              ? Math.max(u.frozenTurns || 0, 1)
              : u.frozenTurns,
          yaSeMovio: res.shieldBroken ? u.yaSeMovio : true,
        };
      }
      return u;
    })
    .filter((u) => u.hpActual > 0 || u.esMaestra);

  return {
    nextUnits,
    stunnedHexes,
    shieldedHexes,
    killedHexes,
    revivedHexes,
    killedMinionCount,
    totalDamage,
    defeatedEnemyMaster,
    winner: defeatedEnemyMaster ? casterOwner : null,
  };
}

export function resolveTitan6GlobalShieldTransition(
  units: UnitData[],
  casterOwner: 1 | 2
): UnitData[] {
  return units.map((u) => {
    if (u.dueño === casterOwner && u.hpActual > 0) {
      const nextCharges = (u.shieldCharges ?? (u.hasShield ? 1 : 0)) + 1;
      return { ...u, hasShield: true, shieldCharges: nextCharges };
    }
    return u;
  });
}
