import { ColiseumDifficulty, DieData, Orb } from './types';
import { AlleyOpponent } from './campaignData';
import { FORGE_MATERIALS } from './forgeSystemData';
import {
  generateCampaignThemedRewardDie,
  generateCampaignThemedRewardOrb,
} from './campaignThemeExclusives';
import {
  CATALOG_ELEMENT_ORBS,
  CATALOG_GRIMOIRE_SPELLS,
  RARIDADES,
} from './gameCatalogData';
import { createDieInstance, createOrbInstance } from './itemIdUtils';
import type { CampaignProgressData } from './playerPersistenceStore';

/**
 * Lógica pura de recompensas de combate y progresión de campañas/torneos,
 * desacoplada de la orquestación React de `useTournamentFlow.ts`.
 */

const CAMPAIGN_4_RARE_MATERIALS_POOL = [
  'obsidiana_sombras',
  'polvo_astral',
  'lingote_runico',
  'chispa_vacio',
  'cristal_eterio',
  'lagrima_fenix',
  'piedra_filosofal_astral',
  'nucleo_adamantio_puro',
  'esencia_del_titan_belico',
  'orbe_de_ranura_ancestral',
] as const;

export function rollCampaign4RareMaterialDrop(
  randomFn: () => number
): { matId: string; icon: string; name: string; color: string } | null {
  if (randomFn() * 100 >= 10) return null;
  const matId =
    CAMPAIGN_4_RARE_MATERIALS_POOL[
      Math.floor(randomFn() * CAMPAIGN_4_RARE_MATERIALS_POOL.length)
    ];
  const matInfo = FORGE_MATERIALS[matId];
  return {
    matId,
    icon: matInfo?.icon || '💎',
    name: matInfo?.name || matId,
    color: matInfo?.rarityColor || '#fbbf24',
  };
}

export function rollCampaign4AlleyForgeMaterialDrop(
  randomFn: () => number
): { matId: string; amount: number; name?: string } {
  const matRoll = randomFn();
  let matId = 'obsidiana_sombras';
  let amount = 2;
  if (matRoll < 0.25) {
    matId = 'chispa_vacio';
    amount = 1;
  } else if (matRoll < 0.6) {
    matId = 'lingote_runico';
    amount = 2;
  } else if (matRoll < 0.8) {
    matId = 'polvo_astral';
    amount = 3;
  }
  return {
    matId,
    amount,
    name: FORGE_MATERIALS[matId]?.name,
  };
}

export function computeSurvivalWaveVictoryOutcome(params: {
  survivalWave: number;
  survivalDifficulty: ColiseumDifficulty;
  currentHighScore: number;
  currentHighScoresByDiff: Record<ColiseumDifficulty, number>;
}): {
  clearedWave: number;
  nextWave: number;
  nextHighScore: number;
  nextHighScoresByDiff: Record<ColiseumDifficulty, number>;
  rewardWaveGold: number;
  scoreDelta: number;
  grantsObsidian: boolean;
} {
  const clearedWave = params.survivalWave;
  const nextWave = params.survivalWave + 1;
  const nextHighScore = Math.max(params.currentHighScore, clearedWave);
  const nextHighScoresByDiff: Record<ColiseumDifficulty, number> = {
    ...params.currentHighScoresByDiff,
    [params.survivalDifficulty]: Math.max(
      params.currentHighScoresByDiff[params.survivalDifficulty] || 0,
      clearedWave
    ),
  };
  const diffMultiplier =
    params.survivalDifficulty === 'PESADILLA'
      ? 3.0
      : params.survivalDifficulty === 'HEROICO'
      ? 1.8
      : 1.0;

  return {
    clearedWave,
    nextWave,
    nextHighScore,
    nextHighScoresByDiff,
    rewardWaveGold: Math.round((150 + params.survivalWave * 60) * diffMultiplier),
    scoreDelta: Math.round(500 * params.survivalWave * diffMultiplier),
    grantsObsidian: params.survivalDifficulty === 'PESADILLA' || clearedWave % 3 === 0,
  };
}

export function computeAlleyVictoryRewards(params: {
  activeCampaignIndex: number;
  alleyCurrentFight: number;
  playerLevel: number;
  currentOpp: AlleyOpponent | undefined;
  isCampCompleted: boolean;
  randomFn: () => number;
}): {
  rewardGold: number;
  rewardExp: number;
  randomDie: DieData;
  randomOrb: Orb;
  forgeMaterialDrop: { matId: string; amount: number; name?: string } | null;
} {
  const rewardGold = params.isCampCompleted
    ? 100
    : params.currentOpp?.rewards?.gold || 100 + params.alleyCurrentFight * 15;
  const rewardExp = params.isCampCompleted
    ? 80
    : params.currentOpp?.rewards?.exp || 120 + params.alleyCurrentFight * 20;

  const randomDie = generateCampaignThemedRewardDie(
    params.activeCampaignIndex,
    params.playerLevel,
    params.randomFn
  );
  const randomOrb = generateCampaignThemedRewardOrb(params.activeCampaignIndex, params.randomFn);

  const forgeMaterialDrop =
    !params.isCampCompleted && params.activeCampaignIndex === 3
      ? rollCampaign4AlleyForgeMaterialDrop(params.randomFn)
      : null;

  return {
    rewardGold,
    rewardExp,
    randomDie,
    randomOrb,
    forgeMaterialDrop,
  };
}

export function computeAlleyClearBannerMessage(
  activeCampaignIndex: number,
  isCampCompleted: boolean
): string {
  if (isCampCompleted) {
    return '⚔️ ¡Fase clasificatoria completada! El Coliseo de la Gran Arena está listo para el Torneo.';
  }
  if (activeCampaignIndex === 3) {
    return '👑 ¡EL TRONO DE LAS SOMBRAS SE HA MANIFESTADO! ¡El Coliseo Supremo está disponible!';
  }
  if (activeCampaignIndex === 2) {
    return '🛡️ ¡HAS CONQUISTADO LA PRÁCTICA! ¡El Torneíllo del Gran Maestro está disponible!';
  }
  if (activeCampaignIndex === 1) {
    return '⚔️ ¡HAS DOBLEGADO LA FOSA! ¡El Torneo de los 8 Señores del Calabozo está abierto!';
  }
  return '🏆 ¡HAS VENCIDO A LOS 12 RIVALES! ¡El Coliseo de Campeones ya está disponible!';
}

export function computeTournamentFinalRepeatOutcome(params: {
  activeCampaignIndex: number;
  completions: number;
  randomFn: () => number;
}): {
  goldReward: number;
  grantedDie: DieData | null;
  grantedOrb: Orb | null;
  mediumBonusText: string;
  modalData: {
    campaignIndex: number;
    title: string;
    badge: string;
    goldReward: number;
    specialBonus: string;
  };
} {
  const isMediumDie = params.randomFn() < 0.5;
  if (isMediumDie) {
    const medDieNum = Math.floor(params.randomFn() * 6) + 1;
    const medIsEpic = params.randomFn() < 0.3;
    const grantedDie: DieData = createDieInstance(
      {
        name: `Dado Campeón Veterano ${medDieNum}`,
        rarity: medIsEpic ? RARIDADES.EPICO : RARIDADES.RARO,
        level: 2,
        attachedOrbs: [],
        enMazo: false,
      },
      'd_med'
    );
    const mediumBonusText = `Dado ${grantedDie.rarity.name} (Nivel 2)`;
    return {
      goldReward: 1000,
      grantedDie,
      grantedOrb: null,
      mediumBonusText,
      modalData: {
        campaignIndex: params.activeCampaignIndex,
        title: 'Victoria de Torneo Repetido',
        badge: `👑 ${params.completions}ª Victoria en el Torneo`,
        goldReward: 1000,
        specialBonus: `+1000 de Oro y ${mediumBonusText}`,
      },
    };
  }

  const mediumOrbs = [
    CATALOG_ELEMENT_ORBS[2],
    CATALOG_ELEMENT_ORBS[4],
    CATALOG_ELEMENT_ORBS[5],
  ];
  const chosenOrb = mediumOrbs[Math.floor(params.randomFn() * mediumOrbs.length)];
  const grantedOrb = createOrbInstance(
    chosenOrb,
    'o_med',
    chosenOrb.templateId || chosenOrb.id
  );
  const mediumBonusText = `Orbe: ${grantedOrb.name} (${grantedOrb.element})`;
  return {
    goldReward: 1000,
    grantedDie: null,
    grantedOrb,
    mediumBonusText,
    modalData: {
      campaignIndex: params.activeCampaignIndex,
      title: 'Victoria de Torneo Repetido',
      badge: `👑 ${params.completions}ª Victoria en el Torneo`,
      goldReward: 1000,
      specialBonus: `+1000 de Oro y ${mediumBonusText}`,
    },
  };
}

export function computeTournamentFinalFirstClearOutcome(params: {
  activeCampaignIndex: number;
  currentMaxSpellSlots: number;
  currentUnlockedSpells: string[];
}): {
  achGold: number;
  achHpBonus: number;
  grantedDie: DieData | null;
  grantedOrb: Orb | null;
  nextMaxSlots: number;
  nextUnlockedSpells: string[];
  modalData: {
    campaignIndex: number;
    title: string;
    badge: string;
    goldReward: number;
    specialBonus: string;
  };
} {
  let title = 'Campeón del Legado';
  let badge = '🏆 Corona del Alba';
  let achGold = 600;
  let achHpBonus = 6;
  let specialBonus =
    '+6 HP Máximo Permanente, Dado Legendario Imperial y Título: Rey Soberano Celeste';

  let grantedDie: DieData | null = null;
  let grantedOrb: Orb | null = null;
  let nextMaxSlots = params.currentMaxSpellSlots;
  let nextUnlockedSpells = params.currentUnlockedSpells;

  if (params.activeCampaignIndex === 1) {
    title = 'Señor del Calabozo';
    badge = '⚔️ Blasón de los 8 Grandes';
    achGold = 1000;
    achHpBonus = 8;
    specialBonus =
      '+8 HP Máximo, Orbe de Adamantio, Ranura Extra y Título: Campeón de los Siete Dados';
    grantedOrb = createOrbInstance(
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
      'o_camp1_adamantio',
      'o_camp1_adamantio'
    );
    nextMaxSlots = Math.min(4, params.currentMaxSpellSlots + 1);
  } else if (params.activeCampaignIndex === 2) {
    title = 'Graduado de Honor';
    badge = '🛡️ Medalla del Recluta Ilustre';
    achGold = 500;
    achHpBonus = 5;
    specialBonus =
      '+5 HP Máximo, Dado Raro Santificado y Título: Comandante de la Orden Astral';
    grantedDie = createDieInstance(
      {
        name: 'Dado Raro Santificado',
        rarity: RARIDADES.RARO,
        level: 1,
        attachedOrbs: [],
        enMazo: false,
      },
      'd_camp2_santificado'
    );
  } else if (params.activeCampaignIndex === 3) {
    title = 'Emperador del Trono de las Sombras';
    badge = '🌑 Corona del Abismo Eterno';
    achGold = 2000;
    achHpBonus = 12;
    specialBonus =
      '+12 HP Máximo, Dado Divino Supremo, Grimorio Maestro y Título: Señor del Trono Dorado';
    grantedDie = createDieInstance(
      {
        name: 'Dado Divino Supremo',
        rarity: RARIDADES.LEGENDARIO,
        level: 1,
        attachedOrbs: [],
        enMazo: false,
      },
      'd_camp3_divino'
    );
    const allSpellIds = Object.keys(CATALOG_GRIMOIRE_SPELLS);
    nextUnlockedSpells = Array.from(new Set([...params.currentUnlockedSpells, ...allSpellIds]));
    nextMaxSlots = 4;
  } else {
    grantedDie = createDieInstance(
      {
        name: 'Dado Legendario Imperial',
        rarity: RARIDADES.LEGENDARIO,
        level: 1,
        attachedOrbs: [],
        enMazo: false,
      },
      'd_camp0_imperial'
    );
  }

  return {
    achGold,
    achHpBonus,
    grantedDie,
    grantedOrb,
    nextMaxSlots,
    nextUnlockedSpells,
    modalData: {
      campaignIndex: params.activeCampaignIndex,
      title,
      badge,
      goldReward: 400 + achGold,
      specialBonus,
    },
  };
}

export function computeCampaignUnlockDecision(
  activeCampaignIndex: number,
  nextCampaignsProgress: Record<number, CampaignProgressData>
): {
  campaignsToUnlock: number[];
  message: string | null;
  color: string;
} {
  const allThreeRequiredDone =
    Boolean(nextCampaignsProgress[0]?.completed) &&
    Boolean(nextCampaignsProgress[1]?.completed) &&
    Boolean(nextCampaignsProgress[2]?.completed);

  if (activeCampaignIndex === 0) {
    return {
      campaignsToUnlock: [1, 2, ...(allThreeRequiredDone ? [3] : [])],
      message: allThreeRequiredDone
        ? '🌑 ¡HAS DESBLOQUEADO EL TRONO DE LAS SOMBRAS: MODO MAESTRO SUPREMO!'
        : '👑 ¡NUEVAS CAMPAÑAS DESBLOQUEADAS: EL DESAFÍO DE LOS SEÑORES Y EL TORNEÍLLO DEL RECLUTA!',
      color: allThreeRequiredDone ? '#f43f5e' : '#fbbf24',
    };
  }

  if (activeCampaignIndex === 1 || activeCampaignIndex === 2) {
    if (allThreeRequiredDone) {
      return {
        campaignsToUnlock: [3],
        message: '🌑 ¡HAS DESBLOQUEADO EL TRONO DE LAS SOMBRAS: MODO MAESTRO SUPREMO!',
        color: '#f43f5e',
      };
    }

    const missingCampaigns: string[] = [];
    if (!nextCampaignsProgress[0]?.completed) missingCampaigns.push('la Campaña 1');
    if (!nextCampaignsProgress[1]?.completed) missingCampaigns.push('la Campaña 2');
    if (!nextCampaignsProgress[2]?.completed) missingCampaigns.push('la Campaña 3');
    const missingText =
      missingCampaigns.length > 1
        ? `${missingCampaigns.slice(0, -1).join(', ')} y ${missingCampaigns[missingCampaigns.length - 1]}`
        : missingCampaigns[0] || 'las campañas restantes';

    return {
      campaignsToUnlock: [],
      message: `⚔️ ¡Victoria Suprema! Conquista también ${missingText} para desbloquear el Trono de las Sombras.`,
      color: '#c084fc',
    };
  }

  return { campaignsToUnlock: [], message: null, color: '#fbbf24' };
}
