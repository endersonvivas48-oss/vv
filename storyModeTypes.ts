export type StoryId = 'story_1' | 'story_2' | 'story_3' | 'story_4';

export interface StoryCharacterSpotlight {
  name: string;
  role: string;
  faction: string;
  loreNote: string;
  portraitFile: string;
  accentColor: string;
}

export interface StoryLoreChapter {
  chapterNumber: number;
  title: string;
  location: string;
  chronicleText: string;
  keyRevelations: string[];
}

export interface StoryDialogueLine {
  speaker: string;
  role: string;
  isPlayer?: boolean;
  text: string;
  color: string;
  portraitFile?: string;
}

export type StoryTriggerRuleId =
  | 'STORY_START_24_DICE'
  | 'DEFEAT_KAELEN_AND_100_GOLD'
  | 'DEFEAT_GROM_AND_1_EQUIPPED_ORB'
  | 'HERO_LVL_4_AND_120_GOLD'
  | 'DEFEAT_FIRST_4_AND_RARE_DIE_EQUIPPED'
  | 'CLEAR_5_ALLEY_AND_HERO_LVL_5'
  | 'POISON_OR_FIRE_ORB_AND_200_GOLD'
  | 'HERO_LVL_6_AND_DEFEAT_MORVATH'
  | 'GOLD_800_AND_HERO_LVL_7'
  | 'EPIC_DIE_IN_DECK_AND_10_WINS'
  | 'SPELL_SLOTS_3_AND_DEFEAT_BALTHAZAR'
  | 'DEFEAT_11_PREVIOUS_AND_PASS'
  | 'DEFEAT_IGNIS_STADIUM_ACCESS'
  | 'DEFEAT_GARETH_QF'
  | 'DEFEAT_DARIAN_SF';

export interface StoryEncounterDefinition {
  id: string;
  orderNumber: number;
  actNumber: 1 | 2 | 3 | 4;
  stageLabel: string;
  name: string;
  roleTitle: string;
  portraitFile: string;
  portraitKey: string;
  accentColor: string;
  phaseType: 'ALLEY' | 'TOURNAMENT';
  tournamentRound?: 1 | 2 | 3;
  linkedOpponentId: string;
  masterHp: number;
  masterAtk: number;
  archetype:
    | 'Asesino Sombrío'
    | 'Baluarte de Placas'
    | 'Mago de Escarcha'
    | 'Especialista en Trampas';
  unlockConditionText: string;
  statusReadyLabel: string;
  triggerRule: StoryTriggerRuleId;
  dialogueSequence: StoryDialogueLine[];
  tacticalGuide: string;
  rewardGold: number;
  rewardExp: number;
}

export interface StoryActDefinition {
  actNumber: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  location: string;
  accentColor: string;
  encounters: StoryEncounterDefinition[];
}

export interface StoryLoreDefinition {
  id: StoryId;
  storyNumber: 1 | 2 | 3 | 4;
  linkedCampaignIndex: 0 | 1 | 2 | 3;
  linkedCampaignTitle: string;
  title: string;
  subtitle: string;
  eraLabel: string;
  accentColor: string;
  coverImageFile: string;
  synopsis: string;
  centralConflict: string;
  acts?: StoryActDefinition[];
  chapters: StoryLoreChapter[];
  keyFigures: StoryCharacterSpotlight[];
}

import { MasterCustomizationData } from './MasterPieceModal';
import type { StoryProgressState } from './storyModeProgress';
import { DieData, Orb } from './types';

export interface StoryEncounterCombatContext {
  storyId: StoryId;
  storyTitle: string;
  encounter: StoryEncounterDefinition;
}

export interface StoryCityModeData {
  storyId: StoryId;
  storyProgress: StoryProgressState;
  playerDeck: DieData[];
  orbBank: Orb[];
  masterCustomization: MasterCustomizationData;
  playerGold: number;
  playerLevel: number;
  maxSpellSlots: number;
  statsWon: number;
  onStartStoryEncounter: (storyCtx: StoryEncounterCombatContext) => void;
  onMarkStoryGuidanceSeen?: (
    storyId: StoryId,
    milestoneKey: string,
    markIntroSeen?: boolean
  ) => void;
}
