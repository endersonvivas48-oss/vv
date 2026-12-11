import { DieData, Orb } from './types';
import { MasterCustomizationData } from './MasterPieceModal';
import { StoryEncounterDefinition, StoryId } from './storyModeTypes';

export interface StoryProgressState {
  completedEncountersByStory: Record<StoryId, string[]>;
  introSeenByStory: Record<StoryId, boolean>;
  lastGuidedMilestoneByStory: Record<StoryId, string>;
  totalStoryWins: number;
}

const STORY_PROGRESS_STORAGE_KEY = 'dungeon_dice_story_mode_progress_v1';

export function createInitialStoryProgressState(): StoryProgressState {
  return {
    completedEncountersByStory: {
      story_1: [],
      story_2: [],
      story_3: [],
      story_4: [],
    },
    introSeenByStory: {
      story_1: false,
      story_2: false,
      story_3: false,
      story_4: false,
    },
    lastGuidedMilestoneByStory: {
      story_1: '',
      story_2: '',
      story_3: '',
      story_4: '',
    },
    totalStoryWins: 0,
  };
}

function normalizeStoryStorageOwner(playerName?: string): string {
  const clean = (playerName || 'viajero').trim().toLowerCase();
  return clean ? `${STORY_PROGRESS_STORAGE_KEY}:${clean}` : STORY_PROGRESS_STORAGE_KEY;
}

export function normalizeStoryProgressState(raw: unknown): StoryProgressState {
  const empty = createInitialStoryProgressState();
  if (!raw || typeof raw !== 'object') return empty;
  const parsed = raw as Partial<StoryProgressState>;
  return {
    completedEncountersByStory: {
      story_1: Array.isArray(parsed.completedEncountersByStory?.story_1)
        ? [...parsed.completedEncountersByStory.story_1]
        : empty.completedEncountersByStory.story_1,
      story_2: Array.isArray(parsed.completedEncountersByStory?.story_2)
        ? [...parsed.completedEncountersByStory.story_2]
        : empty.completedEncountersByStory.story_2,
      story_3: Array.isArray(parsed.completedEncountersByStory?.story_3)
        ? [...parsed.completedEncountersByStory.story_3]
        : empty.completedEncountersByStory.story_3,
      story_4: Array.isArray(parsed.completedEncountersByStory?.story_4)
        ? [...parsed.completedEncountersByStory.story_4]
        : empty.completedEncountersByStory.story_4,
    },
    introSeenByStory: {
      story_1: Boolean(parsed.introSeenByStory?.story_1),
      story_2: Boolean(parsed.introSeenByStory?.story_2),
      story_3: Boolean(parsed.introSeenByStory?.story_3),
      story_4: Boolean(parsed.introSeenByStory?.story_4),
    },
    lastGuidedMilestoneByStory: {
      story_1:
        typeof parsed.lastGuidedMilestoneByStory?.story_1 === 'string'
          ? parsed.lastGuidedMilestoneByStory.story_1
          : '',
      story_2:
        typeof parsed.lastGuidedMilestoneByStory?.story_2 === 'string'
          ? parsed.lastGuidedMilestoneByStory.story_2
          : '',
      story_3:
        typeof parsed.lastGuidedMilestoneByStory?.story_3 === 'string'
          ? parsed.lastGuidedMilestoneByStory.story_3
          : '',
      story_4:
        typeof parsed.lastGuidedMilestoneByStory?.story_4 === 'string'
          ? parsed.lastGuidedMilestoneByStory.story_4
          : '',
    },
    totalStoryWins:
      typeof parsed.totalStoryWins === 'number' && Number.isFinite(parsed.totalStoryWins)
        ? parsed.totalStoryWins
        : 0,
  };
}

export function applyStoryVictoryToProgress(
  prev: StoryProgressState,
  storyId: StoryId,
  encounterId: string
): StoryProgressState {
  const prevList = prev.completedEncountersByStory[storyId] || [];
  const nextList = prevList.includes(encounterId) ? prevList : [...prevList, encounterId];
  return {
    ...prev,
    completedEncountersByStory: {
      ...prev.completedEncountersByStory,
      [storyId]: nextList,
    },
    totalStoryWins: prev.totalStoryWins + 1,
  };
}

export function applyStoryGuidanceSeenToProgress(
  prev: StoryProgressState,
  storyId: StoryId,
  milestoneKey: string,
  markIntroSeen = false
): StoryProgressState {
  const prevIntro = Boolean(prev.introSeenByStory?.[storyId]);
  const prevMilestone = prev.lastGuidedMilestoneByStory?.[storyId] || '';
  const nextIntro = markIntroSeen ? true : prevIntro;
  if (nextIntro === prevIntro && prevMilestone === milestoneKey) {
    return prev;
  }
  return {
    ...prev,
    introSeenByStory: {
      ...prev.introSeenByStory,
      [storyId]: nextIntro,
    },
    lastGuidedMilestoneByStory: {
      ...prev.lastGuidedMilestoneByStory,
      [storyId]: milestoneKey,
    },
  };
}

/**
 * Lector heredado de localStorage utilizado únicamente para migrar partidas anteriores
 * al esquema unificado (`main_save` en `playerPersistenceStore.ts`).
 */
export function loadStoryProgressState(playerName?: string): StoryProgressState {
  try {
    if (typeof localStorage === 'undefined') return createInitialStoryProgressState();
    const raw = localStorage.getItem(normalizeStoryStorageOwner(playerName));
    if (!raw) return createInitialStoryProgressState();
    return normalizeStoryProgressState(JSON.parse(raw));
  } catch {
    return createInitialStoryProgressState();
  }
}

export function saveStoryProgressState(
  state: StoryProgressState,
  playerName?: string
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(normalizeStoryStorageOwner(playerName), JSON.stringify(state));
  } catch (_) {}
}

export interface StoryTriggerEvaluationInput {
  storyId: StoryId;
  storyProgress: StoryProgressState;
  playerDeck: DieData[];
  orbBank: Orb[];
  masterCustomization: MasterCustomizationData;
  playerGold: number;
  playerLevel: number;
  maxSpellSlots: number;
  statsWon: number;
}

export type StoryTriggerRequirementKind =
  | 'DICE'
  | 'GOLD'
  | 'ORB'
  | 'LEVEL'
  | 'VICTORY'
  | 'SPELL'
  | 'PASS';

export interface StoryTriggerEvaluationResult {
  isUnlocked: boolean;
  isCompleted: boolean;
  statusBadge: string;
  requirements: Array<{
    label: string;
    met: boolean;
    kind: StoryTriggerRequirementKind;
  }>;
}

export function evaluateStoryEncounterTrigger(
  encounter: StoryEncounterDefinition,
  ctx: StoryTriggerEvaluationInput
): StoryTriggerEvaluationResult {
  const completedIds = ctx.storyProgress.completedEncountersByStory[ctx.storyId] || [];
  const isCompleted = completedIds.includes(encounter.id);

  const equippedDice = ctx.playerDeck.filter((d) => d.enMazo);
  // En algunas partidas antiguas o recién iniciadas ningún dado está marcado en el mazo.
  // Para el sello de 24 dados contamos el mazo completo en ese caso.
  const diceConsideredInDeck = equippedDice.length > 0 ? equippedDice : ctx.playerDeck;
  const hasEquippedOrb =
    ctx.playerDeck.some((d) => (d.attachedOrbs?.length || 0) > 0) ||
    (ctx.masterCustomization?.attachedOrbs?.length || 0) > 0;

  const hasRareOrBetterEquipped = equippedDice.some((d) => {
    const r = (d.rarity?.name || '').toLowerCase();
    return r === 'raro' || r === 'épico' || r === 'epico' || r === 'legendario';
  });

  const hasEpicOrBetterEquipped = equippedDice.some((d) => {
    const r = (d.rarity?.name || '').toLowerCase();
    return r === 'épico' || r === 'epico' || r === 'legendario';
  });

  const allPlayerOrbs: Orb[] = [
    ...ctx.orbBank,
    ...(ctx.masterCustomization?.attachedOrbs || []),
    ...ctx.playerDeck.flatMap((d) => d.attachedOrbs || []),
  ];
  const hasPoisonOrFireOrb = allPlayerOrbs.some(
    (o) => o.element === 'Veneno' || o.element === 'Fuego'
  );

  const completedAlleyCount = completedIds.filter((id) => !id.startsWith('s1_13') && !id.startsWith('s1_14') && !id.startsWith('s1_15')).length;
  const effectiveTotalWins = Math.max(ctx.storyProgress.totalStoryWins, ctx.statsWon);

  const requirements: Array<{
    label: string;
    met: boolean;
    kind: StoryTriggerRequirementKind;
  }> = [];

  switch (encounter.triggerRule) {
    case 'STORY_START_24_DICE':
      requirements.push({
        label: `Mazo de 24 dados (${diceConsideredInDeck.length}/24)`,
        met: diceConsideredInDeck.length >= 24,
        kind: 'DICE',
      });
      requirements.push({ label: '0 Oro requerido', met: true, kind: 'GOLD' });
      break;

    case 'DEFEAT_KAELEN_AND_100_GOLD':
      requirements.push({
        label: 'Derrotar a Kaelen Daga-Veloz',
        met: completedIds.includes('s1_1_kaelen'),
        kind: 'VICTORY',
      });
      requirements.push({
        label: `Al menos 100 de Oro (${ctx.playerGold}/100)`,
        met: ctx.playerGold >= 100,
        kind: 'GOLD',
      });
      break;

    case 'DEFEAT_GROM_AND_1_EQUIPPED_ORB':
      requirements.push({
        label: 'Derrotar a Grom el Rompemuros',
        met: completedIds.includes('s1_2_grom'),
        kind: 'VICTORY',
      });
      requirements.push({
        label: 'Al menos 1 Orbe Elemental equipado',
        met: hasEquippedOrb,
        kind: 'ORB',
      });
      break;

    case 'HERO_LVL_4_AND_120_GOLD':
      requirements.push({
        label: `Nivel de Rey 4+ (Nv.${ctx.playerLevel})`,
        met: ctx.playerLevel >= 4,
        kind: 'LEVEL',
      });
      requirements.push({
        label: `120 de Oro acumulado (${ctx.playerGold}/120)`,
        met: ctx.playerGold >= 120,
        kind: 'GOLD',
      });
      break;

    case 'DEFEAT_FIRST_4_AND_RARE_DIE_EQUIPPED':
      requirements.push({
        label: `Derrotar a los 4 primeros rivales (${['s1_1_kaelen', 's1_2_grom', 's1_3_sariel', 's1_4_varek'].filter((id) => completedIds.includes(id)).length}/4)`,
        met: ['s1_1_kaelen', 's1_2_grom', 's1_3_sariel', 's1_4_varek'].every((id) =>
          completedIds.includes(id)
        ),
        kind: 'VICTORY',
      });
      requirements.push({
        label: 'Dado Raro (o superior) equipado en mazo',
        met: hasRareOrBetterEquipped,
        kind: 'DICE',
      });
      break;

    case 'CLEAR_5_ALLEY_AND_HERO_LVL_5':
      requirements.push({
        label: `5 combates de callejuela superados (${Math.min(5, completedAlleyCount)}/5)`,
        met: completedAlleyCount >= 5,
        kind: 'VICTORY',
      });
      requirements.push({
        label: `Nivel de Rey 5+ (Nv.${ctx.playerLevel})`,
        met: ctx.playerLevel >= 5,
        kind: 'LEVEL',
      });
      break;

    case 'POISON_OR_FIRE_ORB_AND_200_GOLD':
      requirements.push({
        label: 'Orbe Veneno o Fuego en inventario',
        met: hasPoisonOrFireOrb,
        kind: 'ORB',
      });
      requirements.push({
        label: `200 de Oro (${ctx.playerGold}/200)`,
        met: ctx.playerGold >= 200,
        kind: 'GOLD',
      });
      break;

    case 'HERO_LVL_6_AND_DEFEAT_MORVATH':
      requirements.push({
        label: `Nivel de Rey 6+ (Nv.${ctx.playerLevel})`,
        met: ctx.playerLevel >= 6,
        kind: 'LEVEL',
      });
      requirements.push({
        label: 'Derrotar a Morvath el Alquimista',
        met: completedIds.includes('s1_7_morvath'),
        kind: 'VICTORY',
      });
      break;

    case 'GOLD_800_AND_HERO_LVL_7':
      requirements.push({
        label: `800 de Oro acumulado (${ctx.playerGold}/800)`,
        met: ctx.playerGold >= 800,
        kind: 'GOLD',
      });
      requirements.push({
        label: `Nivel de Rey 7+ (Nv.${ctx.playerLevel})`,
        met: ctx.playerLevel >= 7,
        kind: 'LEVEL',
      });
      break;

    case 'EPIC_DIE_IN_DECK_AND_10_WINS':
      requirements.push({
        label: 'Dado Épico (o sup.) en tu mazo',
        met: hasEpicOrBetterEquipped,
        kind: 'DICE',
      });
      requirements.push({
        label: `10 combates superados (${Math.min(10, effectiveTotalWins)}/10)`,
        met: effectiveTotalWins >= 10,
        kind: 'VICTORY',
      });
      break;

    case 'SPELL_SLOTS_3_AND_DEFEAT_BALTHAZAR':
      requirements.push({
        label: `3 ranuras de hechizos activas (${ctx.maxSpellSlots}/3)`,
        met: ctx.maxSpellSlots >= 3,
        kind: 'SPELL',
      });
      requirements.push({
        label: 'Derrotar a Balthazar el Gólem',
        met: completedIds.includes('s1_10_balthazar'),
        kind: 'VICTORY',
      });
      break;

    case 'DEFEAT_11_PREVIOUS_AND_PASS': {
      const first11Ids = [
        's1_1_kaelen',
        's1_2_grom',
        's1_3_sariel',
        's1_4_varek',
        's1_5_lyanna',
        's1_6_aldous',
        's1_7_morvath',
        's1_8_silas',
        's1_9_nyx',
        's1_10_balthazar',
        's1_11_zephyrus',
      ];
      const count11 = first11Ids.filter((id) => completedIds.includes(id)).length;
      requirements.push({
        label: `11 duelos previos superados (${count11}/11)`,
        met: count11 >= 11,
        kind: 'VICTORY',
      });
      requirements.push({
        label: 'Pase oficial al Gran Torneo habilitado',
        met: count11 >= 11,
        kind: 'PASS',
      });
      break;
    }

    case 'DEFEAT_IGNIS_STADIUM_ACCESS':
      requirements.push({
        label: 'Derrotar a Ignis y reclamar acceso al estadio',
        met: completedIds.includes('s1_12_ignis'),
        kind: 'PASS',
      });
      break;

    case 'DEFEAT_GARETH_QF':
      requirements.push({
        label: 'Vencer a Sir Gareth en Cuartos de Final',
        met: completedIds.includes('s1_13_gareth'),
        kind: 'VICTORY',
      });
      break;

    case 'DEFEAT_DARIAN_SF':
      requirements.push({
        label: 'Vencer a Lord Darian en Semifinal',
        met: completedIds.includes('s1_14_darian'),
        kind: 'VICTORY',
      });
      break;
  }

  const isUnlocked = requirements.every((r) => r.met);
  const statusBadge = isCompleted
    ? 'SUPERADO'
    : isUnlocked
    ? encounter.statusReadyLabel
    : 'BLOQUEADO';

  return {
    isUnlocked,
    isCompleted,
    statusBadge,
    requirements,
  };
}

export function evaluateDynamicSequentialTrigger(
  encounter: StoryEncounterDefinition,
  previousEncounter: StoryEncounterDefinition | null,
  ctx: StoryTriggerEvaluationInput
): StoryTriggerEvaluationResult {
  if (ctx.storyId === 'story_1' && encounter.id.startsWith('s1_')) {
    return evaluateStoryEncounterTrigger(encounter, ctx);
  }
  const completedIds = ctx.storyProgress.completedEncountersByStory[ctx.storyId] || [];
  const isCompleted = completedIds.includes(encounter.id);
  const isUnlocked =
    previousEncounter === null || completedIds.includes(previousEncounter.id);
  const statusBadge = isCompleted
    ? 'SUPERADO'
    : isUnlocked
    ? encounter.statusReadyLabel
    : 'BLOQUEADO';

  return {
    isUnlocked,
    isCompleted,
    statusBadge,
    requirements: [
      {
        label:
          previousEncounter === null
            ? 'Encuentro inicial habilitado'
            : `Derrotar a ${previousEncounter.name}`,
        met: isUnlocked,
        kind: 'VICTORY',
      },
    ],
  };
}
