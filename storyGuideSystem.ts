import { MAIN_CDN, MAIN_RAW } from './assetSources';
import {
  DUNGEON_LORDS_QUALIFIERS_ROSTER,
  RECRUIT_PRACTICE_ROSTER,
  SHADOW_THRONE_PURGE_ROSTER,
} from './campaignData';
import { buildStoryConditionSeal } from './storyDialogueBuilder';
import {
  evaluateDynamicSequentialTrigger,
  StoryTriggerEvaluationInput,
  StoryTriggerEvaluationResult,
} from './storyModeProgress';
import { STORY_MODE_BY_ID } from './storyModeRegistry';
import { StoryEncounterDefinition, StoryId } from './storyModeTypes';
import { CityDialogueChainStep, CityDialogueConditionSeal } from './types';

export const STORY_GUIDE_NPC_POSITION: [number, number, number] = [2.4, 0, 10.6];

const HERALD_PORTRAIT_URLS = [
  `${MAIN_CDN}/herald_valerius.webp`,
  `${MAIN_RAW}/herald_valerius.webp`,
];

const PLAYER_PORTRAIT_URLS = [
  `${MAIN_CDN}/master_avatar.webp`,
  `${MAIN_RAW}/master_avatar.webp`,
];

export interface StoryObjectiveSnapshot {
  storyId: StoryId;
  storyTitle: string;
  completedCount: number;
  totalCount: number;
  currentActNumber: 1 | 2 | 3 | 4;
  milestoneKey: string;
  nextEncounter: StoryEncounterDefinition | null;
  nextEval: StoryTriggerEvaluationResult | null;
  isStoryCompleted: boolean;
}

export function getStoryEncountersForStory(storyId: StoryId): StoryEncounterDefinition[] {
  const storyDef = STORY_MODE_BY_ID[storyId];
  if (storyDef?.acts && storyDef.acts.length > 0) {
    return storyDef.acts.flatMap((a) => a.encounters);
  }

  const roster =
    storyId === 'story_2'
      ? DUNGEON_LORDS_QUALIFIERS_ROSTER
      : storyId === 'story_3'
      ? RECRUIT_PRACTICE_ROSTER
      : SHADOW_THRONE_PURGE_ROSTER;

  return roster.map((r, idx) => ({
    id: `${storyId}_${r.id}`,
    orderNumber: idx + 1,
    actNumber: (idx < 4 ? 1 : idx < 8 ? 2 : 3) as 1 | 2 | 3,
    stageLabel: `${idx + 1}. ${storyDef.linkedCampaignTitle}`,
    name: r.name,
    roleTitle: r.title,
    portraitFile: `${r.id}.webp`,
    portraitKey: r.id,
    accentColor: r.avatarColor || storyDef.accentColor,
    phaseType: 'ALLEY',
    linkedOpponentId: r.id,
    masterHp: r.masterHp,
    masterAtk: r.masterAtk,
    archetype: r.archetype,
    unlockConditionText:
      idx === 0
        ? `Inicio de ${storyDef.title}.`
        : `Derrotar a ${roster[idx - 1].name} en la ciudad.`,
    statusReadyLabel: 'APTO',
    triggerRule: 'STORY_START_24_DICE',
    dialogueSequence: [
      {
        speaker: r.name,
        role: r.title,
        text: r.description || '¡Acepta el duelo!',
        color: r.avatarColor || storyDef.accentColor,
      },
      {
        speaker: 'Jugador',
        role: 'Aspirante al Legado',
        isPlayer: true,
        text: '«Mis dados están listos para el duelo.»',
        color: '#38bdf8',
        portraitFile: 'master_avatar.webp',
      },
    ],
    tacticalGuide: r.description,
    rewardGold: r.rewards.gold,
    rewardExp: r.rewards.exp,
  }));
}

export function computeStoryObjectiveSnapshot(
  ctx: StoryTriggerEvaluationInput
): StoryObjectiveSnapshot {
  const storyDef = STORY_MODE_BY_ID[ctx.storyId];
  const encounters = getStoryEncountersForStory(ctx.storyId);

  let nextEncounter: StoryEncounterDefinition | null = null;
  let nextEval: StoryTriggerEvaluationResult | null = null;
  let completedCount = 0;

  for (let i = 0; i < encounters.length; i++) {
    const enc = encounters[i];
    const prevEnc = i > 0 ? encounters[i - 1] : null;
    const evalRes = evaluateDynamicSequentialTrigger(enc, prevEnc, ctx);
    if (evalRes.isCompleted) {
      completedCount += 1;
      continue;
    }
    if (!nextEncounter) {
      nextEncounter = enc;
      nextEval = evalRes;
    }
  }

  const isStoryCompleted = encounters.length > 0 && completedCount >= encounters.length;
  const currentActNumber: 1 | 2 | 3 | 4 = isStoryCompleted
    ? ((encounters[encounters.length - 1]?.actNumber || 4) as 1 | 2 | 3 | 4)
    : nextEncounter?.actNumber || 1;

  const milestoneKey = isStoryCompleted
    ? `${ctx.storyId}:completed`
    : `${ctx.storyId}:act_${currentActNumber}`;

  return {
    storyId: ctx.storyId,
    storyTitle: storyDef.title,
    completedCount,
    totalCount: encounters.length,
    currentActNumber,
    milestoneKey,
    nextEncounter,
    nextEval,
    isStoryCompleted,
  };
}

function getPreparationAdviceForLockedRequirements(
  evalRes: StoryTriggerEvaluationResult | null
): string {
  if (!evalRes || evalRes.isUnlocked) return '';
  const unmet = evalRes.requirements.filter((r) => !r.met);
  if (unmet.length === 0) return '';

  const hints: string[] = [];
  if (unmet.some((u) => u.kind === 'GOLD')) {
    hints.push('acumula más Oro ganando duelos repetibles o cumpliendo contratos');
  }
  if (unmet.some((u) => u.kind === 'LEVEL')) {
    hints.push('sube el Nivel de tu Rey ganando experiencia en batallas');
  }
  if (unmet.some((u) => u.kind === 'ORB')) {
    hints.push('consigue o equipa el Orbe requerido desde el Taller o el Bazar de Solomon');
  }
  if (unmet.some((u) => u.kind === 'DICE')) {
    hints.push('equipa el Dado requerido en tu mazo de 24 piezas dentro del Taller');
  }
  if (unmet.some((u) => u.kind === 'SPELL')) {
    hints.push('amplía tus ranuras de Grimorio en la Tienda de Solomon o venciendo en las callejuelas');
  }
  if (unmet.some((u) => u.kind === 'VICTORY' || u.kind === 'PASS')) {
    hints.push('derrota antes a los rivales previos de tu crónica en la ciudad');
  }

  return hints.length > 0
    ? `Para romper este sello: ${hints.join('; ')}.`
    : 'Revisa los requisitos del Sello de Condición antes de desafiarle.';
}

export function buildStoryGuideDialogue(params: {
  mode: 'INTRO' | 'MILESTONE_UPDATE' | 'CONSULT';
  snapshot: StoryObjectiveSnapshot;
  playerName: string;
}): {
  steps: CityDialogueChainStep[];
  conditionSeal?: CityDialogueConditionSeal;
  accentColor: string;
} {
  const { mode, snapshot, playerName } = params;
  const storyDef = STORY_MODE_BY_ID[snapshot.storyId];
  const heroName = playerName || 'Viajero';
  const nextEnc = snapshot.nextEncounter;
  const nextEval = snapshot.nextEval;

  const introByStory: Record<StoryId, string> = {
    story_1: `«Bienvenido a las Crónicas de Aethelgard, ${heroName}. Lady Aurelia custodia la Corona de los Siete Sellos desde lo alto del Gran Coliseo, pero primero debes sobrevivir a los doce duelistas repartidos por esta ciudadela.»`,
    story_2: `«Adéntrate con cautela, ${heroName}. Bajo las losas de la Arena late el Cónclave de los Señores del Calabozo: doce guardianes elementales que protegen la cámara del sello prohibido.»`,
    story_3: `«¡Qué alegría verte en la Academia del Campamento, ${heroName}! Aquí forjamos el temple desde cero junto a reclutas, maestros de casa y el Capitán Roldán.»`,
    story_4: `«La noche eterna cae sobre esta crónica, ${heroName}. Has cruzado al dominio de la Purga de los Vigilantes, los Archimagos Herejes y los Senescales del Trono de las Sombras.»`,
  };

  const steps: CityDialogueChainStep[] = [];

  if (mode === 'INTRO') {
    steps.push({
      speaker: 'Heraldo Valerius',
      role: `Cronista y Guía • ${storyDef.eraLabel}`,
      text: introByStory[snapshot.storyId],
      color: storyDef.accentColor,
      candidateAvatarUrls: HERALD_PORTRAIT_URLS,
      avatarImgUrl: HERALD_PORTRAIT_URLS[0],
    });
    steps.push({
      speaker: heroName,
      role: 'Aspirante al Legado',
      isPlayer: true,
      text: '«Estoy listo para recorrer la ciudadela. ¿Por dónde debo comenzar?»',
      color: '#38bdf8',
      candidateAvatarUrls: PLAYER_PORTRAIT_URLS,
      avatarImgUrl: PLAYER_PORTRAIT_URLS[0],
    });
  } else if (mode === 'MILESTONE_UPDATE') {
    const actBanner = snapshot.isStoryCompleted
      ? `«¡Has completado los ${snapshot.totalCount} encuentros de ${storyDef.title}, ${heroName}! Tu hazaña ha quedado grabada en las crónicas eternas del Legado.»`
      : snapshot.currentActNumber === 4
      ? `«¡Las puertas del Gran Coliseo se han abierto, ${heroName}! Has alcanzado el Acto IV: La Fase Final frente a los campeones oficiales del estadio.»`
      : `«¡Excelente avance, ${heroName}! Has desbloqueado el Acto ${snapshot.currentActNumber} (${snapshot.completedCount}/${snapshot.totalCount} objetivos superados).»`;

    steps.push({
      speaker: 'Heraldo Valerius',
      role: `Actualización de Crónica • Acto ${snapshot.currentActNumber}`,
      text: actBanner,
      color: storyDef.accentColor,
      candidateAvatarUrls: HERALD_PORTRAIT_URLS,
      avatarImgUrl: HERALD_PORTRAIT_URLS[0],
    });
  } else {
    steps.push({
      speaker: 'Heraldo Valerius',
      role: `Guía de Crónica (${snapshot.completedCount}/${snapshot.totalCount})`,
      text: snapshot.isStoryCompleted
        ? `«¡Gloria eterna, ${heroName}! Ya completaste todos los desafíos de ${storyDef.title}. Puedes repetir duelos en la ciudad o volver a HISTORIAS para iniciar otra crónica.»`
        : `«Llevas ${snapshot.completedCount} de ${snapshot.totalCount} objetivos superados en ${storyDef.title}. Te mantendré al tanto de tu siguiente paso.»`,
      color: storyDef.accentColor,
      candidateAvatarUrls: HERALD_PORTRAIT_URLS,
      avatarImgUrl: HERALD_PORTRAIT_URLS[0],
    });
  }

  if (nextEnc && nextEval) {
    const isUnlocked = nextEval.isUnlocked;
    const directiveText = isUnlocked
      ? `Tu objetivo actual es ${nextEnc.name}. Recorre la ciudadela guiándote por el minimapa y acércate para desafiarlo.`
      : `Tu próximo objetivo es ${nextEnc.name}, pero su Sello de Condición aún está bloqueado. ${getPreparationAdviceForLockedRequirements(
          nextEval
        )}`;

    steps.push({
      speaker: `📜 Objetivo Actual — Acto ${nextEnc.actNumber}`,
      role: isUnlocked
        ? `${nextEnc.name} • SELLO HABILITADO`
        : `${nextEnc.name} • SELLO BLOQUEADO`,
      text: directiveText,
      color: isUnlocked ? '#22d3ee' : '#fb7185',
      candidateAvatarUrls: HERALD_PORTRAIT_URLS,
      avatarImgUrl: HERALD_PORTRAIT_URLS[0],
      isTacticalGuide: true,
    });
  }

  return {
    steps,
    conditionSeal:
      nextEnc && nextEval ? buildStoryConditionSeal(nextEnc, nextEval) : undefined,
    accentColor: storyDef.accentColor,
  };
}
