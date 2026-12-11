import { MAIN_CDN, MAIN_RAW } from './assetSources';
import { getGladiatorPortraitUrls } from './gladiatorImageMap';
import { StoryEncounterDefinition } from './storyModeTypes';
import { StoryTriggerEvaluationResult } from './storyModeProgress';
import { CityDialogueChainStep, CityDialogueConditionSeal } from './types';

function getPortraitFallbackUrls(fileName: string): string[] {
  return [`${MAIN_CDN}/${fileName}`, `${MAIN_RAW}/${fileName}`];
}

export function buildStoryEncounterChainSteps(
  encounter: StoryEncounterDefinition
): CityDialogueChainStep[] {
  const npcPortraitUrls = getGladiatorPortraitUrls(encounter.portraitKey, encounter.name);
  const resolvedNpcUrls =
    npcPortraitUrls.length > 0 ? npcPortraitUrls : getPortraitFallbackUrls(encounter.portraitFile);
  const playerPortraitUrls = getPortraitFallbackUrls('master_avatar.webp');

  const steps: CityDialogueChainStep[] = encounter.dialogueSequence.map((line) => ({
    speaker: line.speaker,
    role: line.role,
    text: line.text,
    color: line.isPlayer ? '#38bdf8' : line.color || encounter.accentColor,
    candidateAvatarUrls: line.isPlayer ? playerPortraitUrls : resolvedNpcUrls,
    avatarImgUrl: line.isPlayer ? playerPortraitUrls[0] : resolvedNpcUrls[0],
    isPlayer: Boolean(line.isPlayer),
    isTacticalGuide: false,
  }));

  return steps;
}

export function buildStoryConditionSeal(
  encounter: StoryEncounterDefinition,
  triggerEval: StoryTriggerEvaluationResult
): CityDialogueConditionSeal {
  return {
    isUnlocked: triggerEval.isUnlocked,
    isCompleted: triggerEval.isCompleted,
    statusBadge: triggerEval.statusBadge,
    unlockConditionText: encounter.unlockConditionText,
    requirements: triggerEval.requirements,
  };
}
