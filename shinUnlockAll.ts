import {
  ALLEY_OPPONENTS_ROSTER,
  DUNGEON_LORDS_QUALIFIERS_ROSTER,
  DUNGEON_LORDS_TOURNAMENT_ROSTER,
  RECRUIT_PRACTICE_ROSTER,
  RECRUIT_TOURNAMENT_ROSTER,
  SHADOW_THRONE_PURGE_ROSTER,
  SHADOW_THRONE_TOURNAMENT_ROSTER,
  TOURNAMENT_CONTENDERS_ROSTER,
} from './campaignData';
import { CAMPAIGN_EXCLUSIVES } from './campaignThemeExclusives';
import { FORGE_MATERIALS, FORGE_RECIPES } from './forgeSystemData';
import {
  CATALOG_ELEMENT_ORBS,
  CATALOG_GRIMOIRE_SPELLS,
  CATALOG_PURCHASABLE_DICE,
  RARIDADES,
} from './gameCatalogData';
import { HOUSE_TUTORIAL_LESSONS } from './houseTutorialsData';
import { MasterCustomizationData } from './MasterPieceModal';
import { CampaignProgressData } from './playerPersistenceStore';
import { MASTER_HALOS_CATALOG, MASTER_TITLES_CATALOG } from './sovereignPassives';
import { Achievement } from './TrophyModal';
import { AchievementProgression, DieData, DieRarity, Orb } from './types';
import { CampaignRngState, createInitialCampaignRng } from './useCampaignPersistence';
import { createDieInstance, createOrbInstance } from './itemIdUtils';

export interface ShinEndgameBundle {
  reserveDice: DieData[];
  orbBank: Orb[];
  forgeInventory: Record<string, number>;
  forgeMasteryLevel: number;
  forgeMasteryExp: number;
  forgeTotalAttempts: number;
  forgeTotalSuccesses: number;
  unlockedCampaigns: number[];
  campaignsProgress: Record<number, CampaignProgressData>;
  defeatedAlleyOpponents: string[];
  defeatedTournamentContenders: string[];
  unlockedSpells: string[];
  maxSpellSlots: number;
  equippedSpells: string[];
  playerGold: number;
  playerLevel: number;
  playerExp: number;
  maxPlayerHpBonus: number;
  masterAtkBonus: number;
  masterStartingManaBonus: number;
  masterShieldChargeLevel: number;
  completedHouseTutorials: string[];
  masterCustomization: MasterCustomizationData;
  statsWon: number;
  statsMinionsSummoned: number;
  statsTitansAwakened: number;
  survivalHighScore: number;
  survivalHighScoresByDifficulty: { NORMAL: number; HEROICO: number; PESADILLA: number };
  unlockClassicAchievements: (prev: Achievement[]) => Achievement[];
  unlockTieredAchievements: (prev: AchievementProgression[]) => AchievementProgression[];
}

function getRarityByName(rarityName: string): DieRarity {
  if (rarityName === 'Legendario') return RARIDADES.LEGENDARIO;
  if (rarityName === 'Épico') return RARIDADES.EPICO;
  if (rarityName === 'Raro') return RARIDADES.RARO;
  return RARIDADES.NORMAL;
}

function resolveForgeRecipeRarity(recipeId: string): { rarity: DieRarity; level: number } {
  if (recipeId === 'recipe_die_legendary') {
    return {
      rarity: { ...RARIDADES.LEGENDARIO, slots: RARIDADES.LEGENDARIO.slots + 1 },
      level: 4,
    };
  }
  if (recipeId === 'recipe_die_epic') {
    return {
      rarity: { ...RARIDADES.EPICO, slots: RARIDADES.EPICO.slots + 1 },
      level: 3,
    };
  }
  return {
    rarity: { ...RARIDADES.RARO, slots: RARIDADES.RARO.slots + 1 },
    level: 2,
  };
}

export function buildShinEndgameBundle(
  rngMap: Record<number, CampaignRngState> = createInitialCampaignRng()
): ShinEndgameBundle {
  // 1. Reunir TODOS los orbes únicos del juego (Catálogo + Exclusivos de Campaña + Forja + Rivales)
  const orbByName = new Map<string, Orb>();
  const registerOrb = (rawOrb: Orb, prefix: string, forcedTemplateId?: string) => {
    const key = (rawOrb.name || '').trim().toLowerCase();
    if (!key || orbByName.has(key)) return;
    orbByName.set(
      key,
      createOrbInstance(rawOrb, prefix, forcedTemplateId || rawOrb.templateId || rawOrb.id)
    );
  };

  CATALOG_ELEMENT_ORBS.forEach((orb) => {
    registerOrb(orb, 'o_shin_cat', orb.id);
  });

  [0, 1, 2, 3].forEach((cIdx) => {
    const profile = CAMPAIGN_EXCLUSIVES[cIdx];
    profile?.exclusiveOrbs.forEach((orb) => {
      registerOrb(orb, `o_shin_c${cIdx}`, orb.id);
    });
  });

  FORGE_RECIPES.filter((r) => r.type === 'ORB').forEach((recipe) => {
    const orb: Orb = {
      id: recipe.id,
      templateId: recipe.id,
      name: recipe.resultPreview.name,
      element: recipe.orbStats?.element || 'Oscuro',
      effect: recipe.resultPreview.details,
      price: recipe.orbStats?.price ?? 250,
      bonusHp: recipe.orbStats?.bonusHp ?? 4,
      bonusAtk: recipe.orbStats?.bonusAtk ?? 2,
    };
    registerOrb(orb, 'o_forge_shin', recipe.id);
  });

  const allAlleyRosters = [
    ...ALLEY_OPPONENTS_ROSTER,
    ...DUNGEON_LORDS_QUALIFIERS_ROSTER,
    ...RECRUIT_PRACTICE_ROSTER,
    ...SHADOW_THRONE_PURGE_ROSTER,
  ];
  allAlleyRosters.forEach((opp) => {
    opp.rewards.orbsOptions.forEach((orb) => {
      registerOrb(orb, 'o_shin_opp', orb.id);
    });
  });

  registerOrb(
    {
      id: 'o_camp1_adamantio',
      templateId: 'o_camp1_adamantio',
      name: 'Orbe de Adamantio',
      element: 'Metal',
      effect: 'Blindaje de Adamantio: +8 HP Máx / +2 ATK',
      price: 380,
      bonusHp: 8,
      bonusAtk: 2,
    },
    'o_shin_camp1_adamantio',
    'o_camp1_adamantio'
  );

  const orbBank = Array.from(orbByName.values());

  // 2. Reunir TODOS los dados (Básicos + 48 de Callejuela/Liga + 12 Exclusivos de Campaña + 3 de Forja + 3 de Corona)
  const dieByName = new Map<string, DieData>();
  const registerDie = (die: Omit<DieData, 'id'>, prefix: string) => {
    const key = (die.name || '').trim().toLowerCase();
    if (!key || dieByName.has(key)) return;
    dieByName.set(key, createDieInstance(die, prefix, { cloneAttachedOrbs: false }));
  };

  CATALOG_PURCHASABLE_DICE.forEach((d) => {
    registerDie(
      {
        name: d.name,
        rarity: getRarityByName(d.rarity),
        level: 1,
        attachedOrbs: [],
        enMazo: false,
      },
      'd_shin_basic'
    );
  });

  allAlleyRosters.forEach((opp) => {
    opp.rewards.diceOptions.forEach((d) => {
      registerDie(
        {
          name: d.name,
          rarity: d.rarity,
          level: d.level,
          attachedOrbs: [],
          enMazo: false,
        },
        'd_shin_opp'
      );
    });
  });

  [0, 1, 2, 3].forEach((cIdx) => {
    const profile = CAMPAIGN_EXCLUSIVES[cIdx];
    profile?.exclusiveDice.forEach((d) => {
      registerDie(
        {
          name: d.name,
          rarity: d.rarity,
          level: d.level,
          attachedOrbs: [],
          enMazo: false,
        },
        `d_shin_exc_${cIdx}`
      );
    });
  });

  const sampleGemOrbs: Orb[] = [
    createOrbInstance(CATALOG_ELEMENT_ORBS[0], 'o_shin_gem', CATALOG_ELEMENT_ORBS[0].id),
    createOrbInstance(CATALOG_ELEMENT_ORBS[2], 'o_shin_gem', CATALOG_ELEMENT_ORBS[2].id),
    createOrbInstance(CATALOG_ELEMENT_ORBS[9], 'o_shin_gem', CATALOG_ELEMENT_ORBS[9].id),
  ];

  FORGE_RECIPES.filter((r) => r.type === 'DIE').forEach((recipe) => {
    const { rarity, level } = resolveForgeRecipeRarity(recipe.id);
    const isThroneLegendary = recipe.id === 'recipe_die_legendary';
    registerDie(
      {
        name: recipe.resultPreview.name,
        rarity,
        level,
        attachedOrbs: isThroneLegendary ? sampleGemOrbs : [],
        enMazo: false,
        bonusHp: isThroneLegendary ? 5 : 0,
        bonusAtk: isThroneLegendary ? 4 : 0,
      },
      'd_forge_shin'
    );
  });

  registerDie(
    {
      name: 'Dado Legendario Imperial',
      rarity: RARIDADES.LEGENDARIO,
      level: 4,
      attachedOrbs: [],
      enMazo: false,
    },
    'd_shin_imperial_c0'
  );
  registerDie(
    {
      name: 'Dado Raro Santificado',
      rarity: RARIDADES.RARO,
      level: 2,
      attachedOrbs: [],
      enMazo: false,
    },
    'd_shin_santificado_c2'
  );
  registerDie(
    {
      name: 'Dado Divino Supremo',
      rarity: RARIDADES.LEGENDARIO,
      level: 6,
      attachedOrbs: [],
      enMazo: false,
    },
    'd_shin_divino_c3'
  );

  const reserveDice = Array.from(dieByName.values());

  // 3. Materiales de Forja completos (50 de cada uno de los 10 materiales)
  const forgeInventory: Record<string, number> = {};
  Object.keys(FORGE_MATERIALS).forEach((matId) => {
    forgeInventory[matId] = 50;
  });

  // 4. Campañas 1-4 desbloqueadas y conquistadas + Todos los luchadores vencidos en Bestiario
  const camp0AlleyIds = ALLEY_OPPONENTS_ROSTER.map((o) => o.id);
  const camp1AlleyIds = DUNGEON_LORDS_QUALIFIERS_ROSTER.map((o) => o.id);
  const camp2AlleyIds = RECRUIT_PRACTICE_ROSTER.map((o) => o.id);
  const camp3AlleyIds = SHADOW_THRONE_PURGE_ROSTER.map((o) => o.id);

  const campaignsProgress: Record<number, CampaignProgressData> = {
    0: {
      status: 'FINALIZADA',
      phase: 'TOURNAMENT',
      fight: 12,
      defeated: camp0AlleyIds,
      round: 1,
      completed: true,
      completionsCount: 1,
      claimedReward: true,
      campaignLosses: 0,
      tournamentSavedSnapshot: null,
      rngState: rngMap[0] ? { ...rngMap[0] } : { seed: 849201, rollCount: 0, luckModifier: 1.0 },
    },
    1: {
      status: 'FINALIZADA',
      phase: 'TOURNAMENT',
      fight: 12,
      defeated: camp1AlleyIds,
      round: 1,
      completed: true,
      completionsCount: 1,
      claimedReward: true,
      campaignLosses: 0,
      tournamentSavedSnapshot: null,
      rngState: rngMap[1] ? { ...rngMap[1] } : { seed: 624103, rollCount: 0, luckModifier: 1.0 },
    },
    2: {
      status: 'FINALIZADA',
      phase: 'TOURNAMENT',
      fight: 12,
      defeated: camp2AlleyIds,
      round: 1,
      completed: true,
      completionsCount: 1,
      claimedReward: true,
      campaignLosses: 0,
      tournamentSavedSnapshot: null,
      rngState: rngMap[2] ? { ...rngMap[2] } : { seed: 395817, rollCount: 0, luckModifier: 1.0 },
    },
    3: {
      status: 'FINALIZADA',
      phase: 'TOURNAMENT',
      fight: 12,
      defeated: camp3AlleyIds,
      round: 1,
      completed: true,
      completionsCount: 1,
      claimedReward: true,
      campaignLosses: 0,
      tournamentSavedSnapshot: null,
      rngState: rngMap[3] ? { ...rngMap[3] } : { seed: 918274, rollCount: 0, luckModifier: 1.0 },
    },
  };

  const defeatedAlleyOpponents = [
    ...camp0AlleyIds,
    ...camp1AlleyIds,
    ...camp2AlleyIds,
    ...camp3AlleyIds,
  ];

  const defeatedTournamentContenders = [
    ...TOURNAMENT_CONTENDERS_ROSTER,
    ...DUNGEON_LORDS_TOURNAMENT_ROSTER,
    ...RECRUIT_TOURNAMENT_ROSTER,
    ...SHADOW_THRONE_TOURNAMENT_ROSTER,
  ].map((c) => c.id);

  // 5. Ficha Maestra al máximo (6 Títulos + 6 Aureolas + 3 Orbes supremos engarzados)
  const masterOrbs: Orb[] = [
    createOrbInstance(CATALOG_ELEMENT_ORBS[9], 'o_shin_master', CATALOG_ELEMENT_ORBS[9].id),
    createOrbInstance(
      CAMPAIGN_EXCLUSIVES[3].exclusiveOrbs[2],
      'o_shin_master',
      CAMPAIGN_EXCLUSIVES[3].exclusiveOrbs[2].id
    ),
    createOrbInstance(
      CAMPAIGN_EXCLUSIVES[3].exclusiveOrbs[0],
      'o_shin_master',
      CAMPAIGN_EXCLUSIVES[3].exclusiveOrbs[0].id
    ),
  ];

  const masterCustomization: MasterCustomizationData = {
    title: 'Señor del Trono Dorado',
    avatarColor: '#fbbf24',
    attachedOrbs: masterOrbs,
    orbSlots: [masterOrbs[0], masterOrbs[1], masterOrbs[2]],
    unlockedTitles: MASTER_TITLES_CATALOG.map((t) => t.name),
    unlockedHalos: MASTER_HALOS_CATALOG.map((h) => h.hex),
  };

  const completedHouseTutorials = Object.keys(HOUSE_TUTORIAL_LESSONS);

  return {
    reserveDice,
    orbBank,
    forgeInventory,
    forgeMasteryLevel: 12,
    forgeMasteryExp: 1200,
    forgeTotalAttempts: 25,
    forgeTotalSuccesses: 25,
    unlockedCampaigns: [0, 1, 2, 3],
    campaignsProgress,
    defeatedAlleyOpponents,
    defeatedTournamentContenders,
    unlockedSpells: Object.keys(CATALOG_GRIMOIRE_SPELLS),
    maxSpellSlots: 4,
    equippedSpells: ['rayo', 'escudo', 'transposicion', 'supremo'],
    playerGold: 99999,
    playerLevel: 20,
    playerExp: 0,
    maxPlayerHpBonus: 30,
    masterAtkBonus: 4,
    masterStartingManaBonus: 4,
    masterShieldChargeLevel: 2,
    completedHouseTutorials,
    masterCustomization,
    statsWon: 100,
    statsMinionsSummoned: 120,
    statsTitansAwakened: 10,
    survivalHighScore: 20,
    survivalHighScoresByDifficulty: {
      NORMAL: 20,
      HEROICO: 20,
      PESADILLA: 20,
    },
    unlockClassicAchievements: (prev) =>
      prev.map((a) => ({
        ...a,
        isUnlocked: true,
        isClaimed: true,
        progress: typeof a.maxProgress === 'number' && a.maxProgress > 0 ? a.maxProgress : 1,
      })),
    unlockTieredAchievements: (prev) =>
      prev.map((ta) => {
        const maxTier = ta.tiers[ta.tiers.length - 1];
        return {
          ...ta,
          currentValue: maxTier ? maxTier.target : ta.currentValue,
          unlockedLevel: 4,
          claimedLevels: [1, 2, 3, 4],
        };
      }),
  };
}
