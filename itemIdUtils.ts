import { DieData, Orb } from './types';
import type { MasterCustomizationData } from './MasterPieceModal';
import type { TournamentRollbackSnapshot } from './playerPersistenceStore';

let uniqueItemSequence = 0;

function generateUniqueToken(): string {
  uniqueItemSequence += 1;
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    }
  } catch {
    // Fallback determinista-seguro si crypto.randomUUID no está disponible
  }
  const timePart = Date.now().toString(36);
  const seqPart = uniqueItemSequence.toString(36);
  const randPart = Math.random().toString(36).slice(2, 8);
  return `${timePart}_${seqPart}_${randPart}`;
}

/**
 * Genera un identificador irrepetible para una instancia concreta de Dado,
 * preservando el prefijo semántico (p. ej. `d_forge`, `d_shop`, `d_init`).
 */
export function createUniqueDieId(prefix = 'd'): string {
  const safePrefix = prefix.replace(/_+$/, '') || 'd';
  return `${safePrefix}_${generateUniqueToken()}`;
}

/**
 * Genera un identificador irrepetible para una instancia concreta de Orbe,
 * preservando el prefijo semántico (p. ej. `o_shop`, `o_forge`, `o_camp_0`).
 */
export function createUniqueOrbId(prefix = 'o'): string {
  const safePrefix = prefix.replace(/_+$/, '') || 'o';
  return `${safePrefix}_${generateUniqueToken()}`;
}

/**
 * Crea una nueva instancia de Orbe con `id` único garantizado y preserva `templateId`
 * para resolución de imágenes, efectos y catálogo.
 */
export function createOrbInstance(
  source: Orb,
  prefix = 'o',
  explicitTemplateId?: string
): Orb {
  const resolvedTemplateId = explicitTemplateId || source.templateId || source.id;
  return {
    ...source,
    templateId: resolvedTemplateId,
    id: createUniqueOrbId(prefix),
  };
}

/**
 * Crea una nueva instancia de Dado con `id` único garantizado, clonando su rareza
 * y cualquier orbe engarzado con instancias independientes.
 */
export function createDieInstance(
  source: Omit<DieData, 'id'> & { id?: string },
  prefix = 'd',
  options?: { cloneAttachedOrbs?: boolean }
): DieData {
  const shouldCloneOrbs = options?.cloneAttachedOrbs !== false;
  const attachedOrbs = Array.isArray(source.attachedOrbs)
    ? shouldCloneOrbs
      ? source.attachedOrbs.map((orb) => createOrbInstance(orb, 'o_att'))
      : [...source.attachedOrbs]
    : [];

  return {
    ...source,
    id: createUniqueDieId(prefix),
    rarity: { ...source.rarity },
    attachedOrbs,
  };
}

/**
 * Garantiza que un orbe que vuelve al inventario o entra a una colección tenga un `id`
 * válido y sin colisiones respecto a `existingIds`, registrándolo en el conjunto.
 */
export function ensureUniqueOrbInSet(
  orb: Orb,
  existingIds: Set<string>,
  fallbackPrefix = 'o'
): Orb {
  const rawId = typeof orb.id === 'string' ? orb.id.trim() : '';
  if (!rawId || existingIds.has(rawId)) {
    let freshId = createUniqueOrbId(fallbackPrefix);
    while (existingIds.has(freshId)) {
      freshId = createUniqueOrbId(fallbackPrefix);
    }
    existingIds.add(freshId);
    return {
      ...orb,
      templateId: orb.templateId || rawId || undefined,
      id: freshId,
    };
  }
  existingIds.add(rawId);
  return orb.templateId
    ? orb
    : {
        ...orb,
        templateId: rawId,
      };
}

export interface NormalizedPlayerInventoryResult {
  playerDeck: DieData[];
  orbBank: Orb[];
  masterCustomization: MasterCustomizationData;
  deckPresets: { name: string; dieIds: string[] }[];
}

/**
 * Normaliza un inventario completo (p. ej. al cargar una partida guardada o restaurar un rollback)
 * asegurando unicidad global de `id` en todos los dados y en todos los orbes a través de
 * `orbBank`, `playerDeck[*].attachedOrbs` y `masterCustomization`, sin romper `deckPresets`.
 */
export function normalizePlayerInventoryIds(params: {
  playerDeck?: DieData[];
  orbBank?: Orb[];
  masterCustomization?: MasterCustomizationData;
  deckPresets?: { name: string; dieIds: string[] }[];
}): NormalizedPlayerInventoryResult {
  const seenDieIds = new Set<string>();
  const seenOrbIds = new Set<string>();

  const rawDeck = Array.isArray(params.playerDeck) ? params.playerDeck : [];
  const normalizedDeck: DieData[] = rawDeck.map((die) => {
    const rawId = typeof die.id === 'string' ? die.id.trim() : '';
    let resolvedDieId = rawId;
    if (!resolvedDieId || seenDieIds.has(resolvedDieId)) {
      resolvedDieId = createUniqueDieId('d_norm');
      while (seenDieIds.has(resolvedDieId)) {
        resolvedDieId = createUniqueDieId('d_norm');
      }
    }
    seenDieIds.add(resolvedDieId);

    const normalizedAttachedOrbs = Array.isArray(die.attachedOrbs)
      ? die.attachedOrbs.map((orb) => ensureUniqueOrbInSet(orb, seenOrbIds, 'o_norm'))
      : [];

    return {
      ...die,
      id: resolvedDieId,
      attachedOrbs: normalizedAttachedOrbs,
    };
  });

  const rawBank = Array.isArray(params.orbBank) ? params.orbBank : [];
  const normalizedBank: Orb[] = rawBank.map((orb) =>
    ensureUniqueOrbInSet(orb, seenOrbIds, 'o_norm')
  );

  const rawMaster: MasterCustomizationData = params.masterCustomization || {
    title: '',
    avatarColor: '',
    attachedOrbs: [],
    unlockedTitles: [],
    unlockedHalos: [],
  };

  let normalizedMaster: MasterCustomizationData;
  if (Array.isArray(rawMaster.orbSlots)) {
    const normalizedSlots = [0, 1, 2].map((idx) => {
      const slotOrb = rawMaster.orbSlots?.[idx] ?? null;
      return slotOrb ? ensureUniqueOrbInSet(slotOrb, seenOrbIds, 'o_norm') : null;
    });
    normalizedMaster = {
      ...rawMaster,
      orbSlots: normalizedSlots,
      attachedOrbs: normalizedSlots.filter((o): o is Orb => Boolean(o)),
    };
  } else {
    const normalizedAttached = Array.isArray(rawMaster.attachedOrbs)
      ? rawMaster.attachedOrbs.map((orb) => ensureUniqueOrbInSet(orb, seenOrbIds, 'o_norm'))
      : [];
    normalizedMaster = {
      ...rawMaster,
      attachedOrbs: normalizedAttached,
    };
  }

  const validDieIdSet = seenDieIds;
  const rawPresets = Array.isArray(params.deckPresets) ? params.deckPresets : [];
  const normalizedPresets = rawPresets.map((preset) => ({
    ...preset,
    dieIds: Array.isArray(preset.dieIds)
      ? Array.from(new Set(preset.dieIds.filter((id) => validDieIdSet.has(id))))
      : [],
  }));

  return {
    playerDeck: normalizedDeck,
    orbBank: normalizedBank,
    masterCustomization: normalizedMaster,
    deckPresets: normalizedPresets,
  };
}

/**
 * Normaliza los IDs de dados y orbes contenidos dentro de un snapshot de rollback de Torneo.
 */
export function normalizeTournamentSnapshotIds(
  snapshot: TournamentRollbackSnapshot | null | undefined
): TournamentRollbackSnapshot | null {
  if (!snapshot) return null;
  const normalized = normalizePlayerInventoryIds({
    playerDeck: snapshot.deck,
    orbBank: snapshot.orbs,
    masterCustomization: snapshot.masterCustomization,
    deckPresets: snapshot.deckPresets,
  });
  return {
    ...snapshot,
    deck: normalized.playerDeck,
    orbs: normalized.orbBank,
    masterCustomization: normalized.masterCustomization,
    deckPresets: normalized.deckPresets,
  };
}
