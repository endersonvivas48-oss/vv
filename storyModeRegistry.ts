import { STORY_LORE_1 } from './storyLore1';
import { STORY_LORE_2 } from './storyLore2';
import { STORY_LORE_3 } from './storyLore3';
import { STORY_LORE_4 } from './storyLore4';
import { StoryId, StoryLoreDefinition } from './storyModeTypes';

export const STORY_MODE_CHRONICLES: StoryLoreDefinition[] = [
  STORY_LORE_1,
  STORY_LORE_2,
  STORY_LORE_3,
  STORY_LORE_4,
];

export const STORY_MODE_BY_ID: Record<StoryId, StoryLoreDefinition> = {
  story_1: STORY_LORE_1,
  story_2: STORY_LORE_2,
  story_3: STORY_LORE_3,
  story_4: STORY_LORE_4,
};
