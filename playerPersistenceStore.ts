import { ColiseumDifficulty, DieData, Orb } from './types';
import { MasterCustomizationData } from './MasterPieceModal';
import { dexieStorage } from './dexieStorage';
import { AchievementProgression } from './types';
import { Achievement } from './TrophyModal';
import { DailyContract } from './TavernInterior';
import {
  StoryProgressState,
  loadStoryProgressState,
  normalizeStoryProgressState,
} from './storyModeProgress';

/**
 * Instantánea canónica de los recursos de campaña y perfil para el rollback de Torneos.
 * El progreso del Modo Historia NO forma parte de esta instantánea y nunca se revierte
 * al perder un Torneo de Campaña.
 */
export interface CampaignResourcesSnapshot {
  gold: number;
  deck: DieData[];
  orbs: Orb[];
  maxHp: number;
  level: number;
  exp: number;
  masterAtkBonus: number;
  masterStartingManaBonus: number;
  masterShieldChargeLevel: number;
  unlockedSpells: string[];
  maxSpellSlots: number;
  equippedSpells: string[];
  masterCustomization: MasterCustomizationData;
  forgeInventory: Record<string, number>;
  forgeMasteryLevel: number;
  forgeMasteryExp: number;
  forgeTotalAttempts: number;
  forgeTotalSuccesses: number;
  deckPresets: { name: string; dieIds: string[] }[];
  activeDeckPresetIndex: number | null;
  achievements: Achievement[];
  tieredAchievements: AchievementProgression[];
  dailyContracts: DailyContract[];
  defeatedTournamentContenders: string[];
  statsWon: number;
  statsMinionsSummoned: number;
  statsTitansAwakened: number;
  campaign1LossCount: number;
  survivalHighScore?: number;
  survivalHighScoresByDifficulty?: Record<ColiseumDifficulty, number>;
  statsColiseumLosses?: number;
  completedHouseTutorials?: string[];
}

export type TournamentRollbackSnapshot = CampaignResourcesSnapshot;

export interface CampaignProgressData {
  status: 'INACTIVA' | 'EN_PROGRESO' | 'PAUSADA' | 'FINALIZADA';
  phase: 'ALLEY' | 'TOURNAMENT';
  fight: number;
  defeated: string[];
  round: 1 | 2 | 3;
  completed: boolean;
  completionsCount: number;
  claimedReward: boolean;
  campaignLosses: number;
  tournamentSavedSnapshot?: TournamentRollbackSnapshot | null;
  rngState?: {
    seed: number;
    rollCount: number;
    luckModifier: number;
  };
  lastSavedTimestamp?: number;
}

/**
 * Perfil compartido del jugador entre Modo Campaña y Modo Historia.
 * Es el ÚNICO bloque compartido entre ambos modos.
 */
export interface SharedPlayerProfileState {
  playerName: string;
  playerGold: number;
  playerDeck: DieData[];
  orbBank: Orb[];
  unlockedSpells: string[];
  maxSpellSlots: number;
  equippedSpells: string[];
  survivalHighScore: number;
  survivalHighScoresByDifficulty?: Partial<Record<ColiseumDifficulty, number>>;
  statsWon: number;
  statsColiseumLosses: number;
  statsMinionsSummoned: number;
  statsTitansAwakened: number;
  playerExp: number;
  playerLevel: number;
  maxPlayerHp: number;
  masterAtkBonus: number;
  masterStartingManaBonus: number;
  masterShieldChargeLevel: number;
  forgeInventory: Record<string, number>;
  forgeMasteryLevel: number;
  forgeMasteryExp: number;
  forgeTotalAttempts: number;
  forgeTotalSuccesses: number;
  masterCustomization: MasterCustomizationData;
  completedHouseTutorials: string[];
  deckPresets?: { name: string; dieIds: string[] }[];
  activeDeckPresetIndex?: number | null;
  dailyContracts?: DailyContract[];
  dailyContractsDate?: string;
}

export interface SavedSharedPlayerProfileData extends Partial<SharedPlayerProfileState> {
  schemaVersion?: number;
  claimedAchievements?: string[];
  unlockedAchievements?: string[];
  achievementProgress?: Record<string, number>;
  tieredAchievements?: AchievementProgression[];
  timestamp?: number;
}

export interface SavedStoryModeProgressData {
  schemaVersion: number;
  playerName: string;
  storyProgress: StoryProgressState;
  lastSavedTimestamp: number;
}

/**
 * Estado persistente del Modo Campaña (guardado individual de Campaña + perfil compartido).
 * No contiene progreso del Modo Historia.
 */
export interface PlayerPersistentState extends SharedPlayerProfileState {
  activeCampaignIndex: number;
  unlockedCampaigns: number[];
  campaignsProgress: Record<number, CampaignProgressData>;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  alleyCurrentFight: number;
  defeatedAlleyOpponents: string[];
  campaign1LossCount: number;
  statsCampaignLosses: number;
  tournamentRound: 1 | 2 | 3;
  defeatedTournamentContenders?: string[];
}

export interface SavedPlayerProgressData extends Partial<PlayerPersistentState> {
  schemaVersion?: number;
  claimedAchievements?: string[];
  unlockedAchievements?: string[];
  achievementProgress?: Record<string, number>;
  tieredAchievements?: AchievementProgression[];
  statsLost?: number;
  timestamp?: number;
  /** Campo heredado únicamente para migración desde v2 hacia `story_mode_save`. */
  storyProgress?: StoryProgressState;
}

export const CURRENT_SAVE_SCHEMA_VERSION = 3;

// Migraciones versionadas del guardado de Campaña:
// - 0 -> 1: establece línea base versionada para partidas previas sin schemaVersion.
// - 1 -> 2: preservación compatible.
// - 2 -> 3: separa el Modo Historia en su propio slot independiente (`story_mode_save`)
//           y el perfil compartido en `player_profile_save`.
const SAVE_MIGRATIONS: Record<number, (data: SavedPlayerProgressData) => SavedPlayerProgressData> = {
  0: (data) => data,
  1: (data) => data,
  2: (data) => data,
};

export function migrateSaveData(raw: unknown): SavedPlayerProgressData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const candidate = raw as SavedPlayerProgressData;
  if (!candidate.playerName) {
    return null;
  }

  const detectedVersion =
    typeof candidate.schemaVersion === 'number' && Number.isFinite(candidate.schemaVersion)
      ? candidate.schemaVersion
      : 0;

  if (detectedVersion > CURRENT_SAVE_SCHEMA_VERSION) {
    console.warn(
      `El guardado tiene schemaVersion=${detectedVersion}, más reciente que la soportada (${CURRENT_SAVE_SCHEMA_VERSION}). Se cargará sin modificar.`
    );
    return candidate;
  }

  let data: SavedPlayerProgressData = { ...candidate };
  for (let version = detectedVersion; version < CURRENT_SAVE_SCHEMA_VERSION; version++) {
    const migrateStep = SAVE_MIGRATIONS[version];
    if (migrateStep) {
      data = migrateStep(data);
    }
  }

  data.schemaVersion = CURRENT_SAVE_SCHEMA_VERSION;
  return data;
}

export const SAVE_STORAGE_KEY = 'dungeon_dice_save';
export const PLAYER_PROFILE_STORAGE_KEY = 'dungeon_dice_player_profile';
export const STORY_SAVE_STORAGE_KEY = 'dungeon_dice_story_save';

export function getCampaignSaveStorageKey(campaignIndex: number): string {
  return `dungeon_dice_campaign_${campaignIndex}_save`;
}

export function getCampaignIdbSlotKey(campaignIndex: number): string {
  return `campaign_${campaignIndex}_slot`;
}

export function hasAnyLocalSavedGame(): boolean {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
    for (const key of [SAVE_STORAGE_KEY, PLAYER_PROFILE_STORAGE_KEY, STORY_SAVE_STORAGE_KEY]) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && (parsed.playerName || parsed.storyProgress)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function buildSharedProfilePayload(
  profile: SharedPlayerProfileState,
  achievements: Achievement[],
  tieredAchievements: AchievementProgression[],
  timestamp: number
): SavedSharedPlayerProfileData {
  const achievementProgress: Record<string, number> = {};
  achievements.forEach((a) => {
    if (typeof a.progress === 'number' && a.progress > 0) {
      achievementProgress[a.id] = a.progress;
    }
  });

  return {
    playerName: profile.playerName,
    playerGold: profile.playerGold,
    playerDeck: profile.playerDeck,
    orbBank: profile.orbBank,
    unlockedSpells: profile.unlockedSpells,
    maxSpellSlots: profile.maxSpellSlots,
    equippedSpells: profile.equippedSpells,
    survivalHighScore: profile.survivalHighScore,
    survivalHighScoresByDifficulty: profile.survivalHighScoresByDifficulty,
    statsWon: profile.statsWon,
    statsColiseumLosses: profile.statsColiseumLosses,
    statsMinionsSummoned: profile.statsMinionsSummoned,
    statsTitansAwakened: profile.statsTitansAwakened,
    playerExp: profile.playerExp,
    playerLevel: profile.playerLevel,
    maxPlayerHp: profile.maxPlayerHp,
    masterAtkBonus: profile.masterAtkBonus,
    masterStartingManaBonus: profile.masterStartingManaBonus,
    masterShieldChargeLevel: profile.masterShieldChargeLevel,
    forgeInventory: profile.forgeInventory,
    forgeMasteryLevel: profile.forgeMasteryLevel,
    forgeMasteryExp: profile.forgeMasteryExp,
    forgeTotalAttempts: profile.forgeTotalAttempts,
    forgeTotalSuccesses: profile.forgeTotalSuccesses,
    masterCustomization: profile.masterCustomization,
    completedHouseTutorials: profile.completedHouseTutorials,
    deckPresets: profile.deckPresets,
    activeDeckPresetIndex: profile.activeDeckPresetIndex,
    dailyContracts: profile.dailyContracts,
    dailyContractsDate: profile.dailyContractsDate,
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    claimedAchievements: achievements.filter((a) => a.isClaimed).map((a) => a.id),
    unlockedAchievements: achievements
      .filter((a) => a.isUnlocked || a.isClaimed)
      .map((a) => a.id),
    achievementProgress,
    tieredAchievements,
    timestamp,
  };
}

function readLocalSharedPlayerProfile(): SavedSharedPlayerProfileData | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PLAYER_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSharedPlayerProfileData;
    if (parsed && typeof parsed === 'object' && parsed.playerName) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function overlaySharedProfileOntoSave(
  baseSave: SavedPlayerProgressData,
  profile: SavedSharedPlayerProfileData
): SavedPlayerProgressData {
  return {
    ...baseSave,
    playerName: profile.playerName ?? baseSave.playerName,
    playerGold: profile.playerGold ?? baseSave.playerGold,
    playerDeck: Array.isArray(profile.playerDeck) ? profile.playerDeck : baseSave.playerDeck,
    orbBank: Array.isArray(profile.orbBank) ? profile.orbBank : baseSave.orbBank,
    unlockedSpells: Array.isArray(profile.unlockedSpells)
      ? profile.unlockedSpells
      : baseSave.unlockedSpells,
    maxSpellSlots: profile.maxSpellSlots ?? baseSave.maxSpellSlots,
    equippedSpells: Array.isArray(profile.equippedSpells)
      ? profile.equippedSpells
      : baseSave.equippedSpells,
    survivalHighScore: profile.survivalHighScore ?? baseSave.survivalHighScore,
    survivalHighScoresByDifficulty:
      profile.survivalHighScoresByDifficulty ?? baseSave.survivalHighScoresByDifficulty,
    statsWon: profile.statsWon ?? baseSave.statsWon,
    statsColiseumLosses: profile.statsColiseumLosses ?? baseSave.statsColiseumLosses,
    statsMinionsSummoned: profile.statsMinionsSummoned ?? baseSave.statsMinionsSummoned,
    statsTitansAwakened: profile.statsTitansAwakened ?? baseSave.statsTitansAwakened,
    playerExp: profile.playerExp ?? baseSave.playerExp,
    playerLevel: profile.playerLevel ?? baseSave.playerLevel,
    maxPlayerHp: profile.maxPlayerHp ?? baseSave.maxPlayerHp,
    masterAtkBonus: profile.masterAtkBonus ?? baseSave.masterAtkBonus,
    masterStartingManaBonus: profile.masterStartingManaBonus ?? baseSave.masterStartingManaBonus,
    masterShieldChargeLevel: profile.masterShieldChargeLevel ?? baseSave.masterShieldChargeLevel,
    forgeInventory: profile.forgeInventory ?? baseSave.forgeInventory,
    forgeMasteryLevel: profile.forgeMasteryLevel ?? baseSave.forgeMasteryLevel,
    forgeMasteryExp: profile.forgeMasteryExp ?? baseSave.forgeMasteryExp,
    forgeTotalAttempts: profile.forgeTotalAttempts ?? baseSave.forgeTotalAttempts,
    forgeTotalSuccesses: profile.forgeTotalSuccesses ?? baseSave.forgeTotalSuccesses,
    masterCustomization: profile.masterCustomization ?? baseSave.masterCustomization,
    completedHouseTutorials: Array.isArray(profile.completedHouseTutorials)
      ? profile.completedHouseTutorials
      : baseSave.completedHouseTutorials,
    deckPresets: Array.isArray(profile.deckPresets) ? profile.deckPresets : baseSave.deckPresets,
    activeDeckPresetIndex:
      profile.activeDeckPresetIndex !== undefined
        ? profile.activeDeckPresetIndex
        : baseSave.activeDeckPresetIndex,
    dailyContracts: Array.isArray(profile.dailyContracts)
      ? profile.dailyContracts
      : baseSave.dailyContracts,
    dailyContractsDate: profile.dailyContractsDate ?? baseSave.dailyContractsDate,
    claimedAchievements: Array.isArray(profile.claimedAchievements)
      ? profile.claimedAchievements
      : baseSave.claimedAchievements,
    unlockedAchievements: Array.isArray(profile.unlockedAchievements)
      ? profile.unlockedAchievements
      : baseSave.unlockedAchievements,
    achievementProgress: profile.achievementProgress ?? baseSave.achievementProgress,
    tieredAchievements: Array.isArray(profile.tieredAchievements)
      ? profile.tieredAchievements
      : baseSave.tieredAchievements,
  };
}

function parseStorySaveRecord(raw: unknown): SavedStoryModeProgressData | null {
  if (!raw) return null;
  try {
    const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<
      SavedStoryModeProgressData
    >;
    if (!parsed || typeof parsed !== 'object' || !parsed.storyProgress) return null;
    return {
      schemaVersion:
        typeof parsed.schemaVersion === 'number'
          ? parsed.schemaVersion
          : CURRENT_SAVE_SCHEMA_VERSION,
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName : 'Viajero',
      storyProgress: normalizeStoryProgressState(parsed.storyProgress),
      lastSavedTimestamp:
        typeof parsed.lastSavedTimestamp === 'number' && Number.isFinite(parsed.lastSavedTimestamp)
          ? parsed.lastSavedTimestamp
          : 0,
    };
  } catch {
    return null;
  }
}

function readLocalStoryModeSave(): SavedStoryModeProgressData | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const primary = parseStorySaveRecord(localStorage.getItem(STORY_SAVE_STORAGE_KEY));
    const fallback = parseStorySaveRecord(
      localStorage.getItem('idb_fallback_gameProgress_story_mode_save')
    );
    if (!primary) return fallback;
    if (!fallback) return primary;
    return fallback.lastSavedTimestamp > primary.lastSavedTimestamp ? fallback : primary;
  } catch {
    return null;
  }
}

/**
 * Guarda de forma INDIVIDUAL el progreso del Modo Historia (`story_mode_save`)
 * sin tocar el guardado de Campaña (`main_save` ni `campaign_*_slot`).
 * Opcionalmente actualiza también el perfil compartido del jugador (`player_profile_save`).
 */
export async function saveStoryModeSaveToStorage(params: {
  storyProgress: StoryProgressState;
  sharedProfile?: SharedPlayerProfileState;
  achievements?: Achievement[];
  tieredAchievements?: AchievementProgression[];
  saveSharedProfile?: boolean;
}): Promise<boolean> {
  try {
    const now = Date.now();
    const storyPayload: SavedStoryModeProgressData = {
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      playerName: params.sharedProfile?.playerName || 'Viajero',
      storyProgress: normalizeStoryProgressState(params.storyProgress),
      lastSavedTimestamp: now,
    };

    let localStoryOk = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORY_SAVE_STORAGE_KEY, JSON.stringify(storyPayload));
        localStoryOk = true;
      }
    } catch (_) {}

    const idbWrites: Promise<boolean>[] = [
      dexieStorage.set('gameProgress', 'story_mode_save', storyPayload),
    ];

    if (
      params.saveSharedProfile !== false &&
      params.sharedProfile &&
      params.achievements &&
      params.tieredAchievements
    ) {
      const profilePayload = buildSharedProfilePayload(
        params.sharedProfile,
        params.achievements,
        params.tieredAchievements,
        now
      );
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(PLAYER_PROFILE_STORAGE_KEY, JSON.stringify(profilePayload));
        }
      } catch (_) {}

      idbWrites.push(
        dexieStorage.set('gameProgress', 'player_profile_save', profilePayload),
        dexieStorage.set('inventory', 'player_deck', params.sharedProfile.playerDeck),
        dexieStorage.set('inventory', 'player_orbs', params.sharedProfile.orbBank),
        dexieStorage.set('inventory', 'forge_inventory', params.sharedProfile.forgeInventory),
        dexieStorage.set('customization', 'master_piece', params.sharedProfile.masterCustomization),
        dexieStorage.set('customization', 'tiered_achievements', params.tieredAchievements)
      );
    }

    const idbResults = await Promise.all(idbWrites);
    const idbStoryOk = idbResults[0] === true;
    return localStoryOk || idbStoryOk;
  } catch (e) {
    console.error('Error saving Story Mode progress:', e);
    return false;
  }
}

/**
 * Carga y reconcilia de forma INDIVIDUAL el guardado del Modo Historia (`story_mode_save`)
 * entre localStorage e IndexedDB, con migración transparente desde partidas antiguas si aún
 * no existe un archivo individual de Historia.
 */
export async function loadStoryModeSaveFromStorageAsync(options?: {
  fallbackPlayerName?: string;
  legacyEmbeddedStory?: StoryProgressState;
}): Promise<SavedStoryModeProgressData | null> {
  const localStory = readLocalStoryModeSave();
  let idbStory: SavedStoryModeProgressData | null = null;

  try {
    const rawIdb = await dexieStorage.get<SavedStoryModeProgressData>(
      'gameProgress',
      'story_mode_save'
    );
    idbStory = parseStorySaveRecord(rawIdb);
  } catch (_) {}

  const newest =
    idbStory && (!localStory || idbStory.lastSavedTimestamp > localStory.lastSavedTimestamp)
      ? idbStory
      : localStory;

  if (newest) {
    if (!localStory || newest.lastSavedTimestamp > localStory.lastSavedTimestamp) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORY_SAVE_STORAGE_KEY, JSON.stringify(newest));
        }
      } catch (_) {}
    }
    return newest;
  }

  // Migración de respaldo única para partidas previas (v2 embebida o clave legacy por playerName)
  const legacyFromMain = options?.legacyEmbeddedStory
    ? normalizeStoryProgressState(options.legacyEmbeddedStory)
    : null;
  const legacyFromLocal = loadStoryProgressState(options?.fallbackPlayerName);
  const hasLegacyMainProgress = Boolean(
    legacyFromMain &&
      (legacyFromMain.totalStoryWins > 0 ||
        Object.values(legacyFromMain.completedEncountersByStory).some((arr) => arr.length > 0) ||
        Object.values(legacyFromMain.introSeenByStory).some(Boolean))
  );
  const hasLegacyLocalProgress = Boolean(
    legacyFromLocal.totalStoryWins > 0 ||
      Object.values(legacyFromLocal.completedEncountersByStory).some((arr) => arr.length > 0) ||
      Object.values(legacyFromLocal.introSeenByStory).some(Boolean)
  );

  if (hasLegacyMainProgress && legacyFromMain) {
    return {
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      playerName: options?.fallbackPlayerName || 'Viajero',
      storyProgress: legacyFromMain,
      lastSavedTimestamp: 0,
    };
  }
  if (hasLegacyLocalProgress) {
    return {
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      playerName: options?.fallbackPlayerName || 'Viajero',
      storyProgress: legacyFromLocal,
      lastSavedTimestamp: 0,
    };
  }

  return null;
}

const campaignSlotMemoryCache = new Map<number, CampaignProgressData>();
const hydratedCampaignSlots = new Set<number>();
const inFlightCampaignSlotReads = new Map<number, Promise<CampaignProgressData | null>>();

function parseCampaignSlotRecord(raw: unknown): CampaignProgressData | null {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      parsed &&
      typeof parsed === 'object' &&
      ('phase' in parsed || 'status' in parsed || 'fight' in parsed)
    ) {
      return parsed as CampaignProgressData;
    }
    return null;
  } catch {
    return null;
  }
}

function pickNewestCampaignSlot(
  ...candidates: Array<CampaignProgressData | null | undefined>
): CampaignProgressData | null {
  let best: CampaignProgressData | null = null;
  let bestTime = -1;
  for (const cand of candidates) {
    if (!cand || typeof cand !== 'object') continue;
    const ts = typeof cand.lastSavedTimestamp === 'number' ? cand.lastSavedTimestamp : 0;
    if (!best || ts > bestTime) {
      best = cand;
      bestTime = ts;
    }
  }
  return best;
}

function readLocalIndividualCampaignSlot(campaignIndex: number): CampaignProgressData | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const primaryRaw = localStorage.getItem(getCampaignSaveStorageKey(campaignIndex));
    const idbFallbackRaw = localStorage.getItem(
      `idb_fallback_gameProgress_${getCampaignIdbSlotKey(campaignIndex)}`
    );
    return pickNewestCampaignSlot(
      parseCampaignSlotRecord(primaryRaw),
      parseCampaignSlotRecord(idbFallbackRaw)
    );
  } catch {
    return null;
  }
}

function writeLocalCampaignSlot(campaignIndex: number, slotData: CampaignProgressData): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const key = getCampaignSaveStorageKey(campaignIndex);
    const payload = {
      campaignIndex,
      ...slotData,
    };
    localStorage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Guarda el progreso individual de una campaña específica en su propio slot persistente
 * tanto en localStorage como en IndexedDB (Dexie), esperando a que el commit de IndexedDB finalice.
 */
export async function saveIndividualCampaignProgress(
  campaignIndex: number,
  campaignData: CampaignProgressData,
  extraContext?: {
    playerName?: string;
    playerLevel?: number;
  }
): Promise<boolean> {
  try {
    const key = getCampaignSaveStorageKey(campaignIndex);
    const payload = {
      campaignIndex,
      ...campaignData,
      playerName: extraContext?.playerName || 'Viajero',
      playerLevel: extraContext?.playerLevel || 1,
      lastSavedTimestamp: Date.now(),
    };

    campaignSlotMemoryCache.set(campaignIndex, payload);
    hydratedCampaignSlots.add(campaignIndex);

    let localSlotOk = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, JSON.stringify(payload));
        localSlotOk = true;
      }
    } catch (_) {}

    const idbSlotOk = await dexieStorage.set(
      'gameProgress',
      getCampaignIdbSlotKey(campaignIndex),
      payload
    );
    return localSlotOk || idbSlotOk;
  } catch (e) {
    console.error(`Error saving individual campaign ${campaignIndex}:`, e);
    return false;
  }
}

/**
 * Carga y reconcilia de forma asíncrona el slot individual de una campaña específica
 * combinando localStorage, caché en memoria y `campaign_${idx}_slot` en IndexedDB,
 * rehidratando localStorage automáticamente si IndexedDB contiene un estado más reciente.
 */
export async function loadIndividualCampaignProgressAsync(
  campaignIndex: number
): Promise<CampaignProgressData | null> {
  const existingInFlight = inFlightCampaignSlotReads.get(campaignIndex);
  if (existingInFlight) {
    return existingInFlight;
  }

  let promise: Promise<CampaignProgressData | null> | null = null;
  promise = (async () => {
    const localSlot = readLocalIndividualCampaignSlot(campaignIndex);
    const cachedMemSlot = campaignSlotMemoryCache.get(campaignIndex) || null;
    let idbSlot: CampaignProgressData | null = null;

    try {
      const rawIdb = await dexieStorage.get<CampaignProgressData>(
        'gameProgress',
        getCampaignIdbSlotKey(campaignIndex)
      );
      idbSlot = parseCampaignSlotRecord(rawIdb);
    } catch (_) {}

    hydratedCampaignSlots.add(campaignIndex);
    const newest = pickNewestCampaignSlot(idbSlot, localSlot, cachedMemSlot);
    if (!newest) {
      return null;
    }

    campaignSlotMemoryCache.set(campaignIndex, newest);
    const localTime = localSlot?.lastSavedTimestamp || 0;
    const newestTime = newest.lastSavedTimestamp || 0;
    if (!localSlot || newestTime > localTime) {
      writeLocalCampaignSlot(campaignIndex, newest);
    }

    return newest;
  })().finally(() => {
    if (inFlightCampaignSlotReads.get(campaignIndex) === promise) {
      inFlightCampaignSlotReads.delete(campaignIndex);
    }
  });

  inFlightCampaignSlotReads.set(campaignIndex, promise);
  return promise;
}

/**
 * Carga de forma síncrona el archivo de guardado individual de una campaña específica
 * reconciliando localStorage (clave principal y respaldo idb_fallback) con el caché hidratado
 * desde IndexedDB, y disparando una hidratación asíncrona en segundo plano si aún no se consultó IDB.
 */
export function loadIndividualCampaignProgress(campaignIndex: number): CampaignProgressData | null {
  try {
    const localSlot = readLocalIndividualCampaignSlot(campaignIndex);
    const cachedMemSlot = campaignSlotMemoryCache.get(campaignIndex) || null;

    if (!hydratedCampaignSlots.has(campaignIndex) && typeof window !== 'undefined') {
      void loadIndividualCampaignProgressAsync(campaignIndex);
    }

    const newest = pickNewestCampaignSlot(cachedMemSlot, localSlot);
    if (newest) {
      campaignSlotMemoryCache.set(campaignIndex, newest);
      const localTime = localSlot?.lastSavedTimestamp || 0;
      const newestTime = newest.lastSavedTimestamp || 0;
      if (!localSlot || newestTime > localTime) {
        writeLocalCampaignSlot(campaignIndex, newest);
      }
    }
    return newest;
  } catch {
    return null;
  }
}

/**
 * Guarda de forma INDIVIDUAL el progreso del Modo Campaña (`main_save` + `campaign_*_slot`)
 * junto con el perfil compartido del jugador (`player_profile_save`),
 * sin tocar ni sobrescribir el guardado individual del Modo Historia (`story_mode_save`).
 */
export async function savePlayerProgressToStorage(
  state: PlayerPersistentState,
  achievements: Achievement[],
  tieredAchievements: AchievementProgression[]
): Promise<boolean> {
  try {
    const now = Date.now();
    const sharedProfilePayload = buildSharedProfilePayload(
      state,
      achievements,
      tieredAchievements,
      now
    );

    const saveData: SavedPlayerProgressData = {
      ...state,
      schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      claimedAchievements: sharedProfilePayload.claimedAchievements,
      unlockedAchievements: sharedProfilePayload.unlockedAchievements,
      achievementProgress: sharedProfilePayload.achievementProgress,
      tieredAchievements,
      timestamp: now,
    };

    let localSaveOk = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(saveData));
        localStorage.setItem(PLAYER_PROFILE_STORAGE_KEY, JSON.stringify(sharedProfilePayload));
        localSaveOk = true;
      }
    } catch (_) {}

    const idbWrites: Promise<boolean>[] = [
      dexieStorage.set('gameProgress', 'main_save', saveData),
      dexieStorage.set('gameProgress', 'player_profile_save', sharedProfilePayload),
      dexieStorage.set('inventory', 'player_deck', state.playerDeck),
      dexieStorage.set('inventory', 'player_orbs', state.orbBank),
      dexieStorage.set('inventory', 'forge_inventory', state.forgeInventory),
      dexieStorage.set('customization', 'master_piece', state.masterCustomization),
      dexieStorage.set('customization', 'tiered_achievements', tieredAchievements),
    ];

    const campaignWrites: Promise<boolean>[] = [];
    if (state.campaignsProgress) {
      Object.entries(state.campaignsProgress).forEach(([idxStr, campData]) => {
        const campIdx = parseInt(idxStr, 10);
        if (!isNaN(campIdx) && campData) {
          campaignWrites.push(
            saveIndividualCampaignProgress(campIdx, campData, {
              playerName: state.playerName,
              playerLevel: state.playerLevel,
            })
          );
        }
      });
    }

    const [idbResults] = await Promise.all([
      Promise.all(idbWrites),
      Promise.all(campaignWrites),
    ]);
    const idbMainSaveOk = idbResults[0] === true;

    return localSaveOk || idbMainSaveOk;
  } catch (e) {
    console.error('Error saving game progress:', e);
    return false;
  }
}

/**
 * Lee de forma síncrona el archivo de guardado principal desde localStorage
 */
export function loadPlayerProgressFromStorage(): SavedPlayerProgressData | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = migrateSaveData(JSON.parse(raw));
    if (parsed) {
      // Migración defensiva para partidas antiguas cuyos campos solo existían en claves auxiliares
      if (parsed.completedHouseTutorials === undefined) {
        try {
          const legacyTuts = localStorage.getItem('HEX_COMPLETED_HOUSE_TUTORIALS');
          if (legacyTuts) parsed.completedHouseTutorials = JSON.parse(legacyTuts);
        } catch (_) {}
      }
      if (parsed.defeatedTournamentContenders === undefined) {
        try {
          const legacyTourney = localStorage.getItem('dungeon_dice_defeated_tourney');
          if (legacyTourney) parsed.defeatedTournamentContenders = JSON.parse(legacyTourney);
        } catch (_) {}
      }
      if (parsed.deckPresets === undefined) {
        try {
          const legacyPresets = localStorage.getItem('dungeon_dice_presets');
          if (legacyPresets) parsed.deckPresets = JSON.parse(legacyPresets);
        } catch (_) {}
      }
      if (parsed.masterCustomization === undefined) {
        try {
          const legacyCustom = localStorage.getItem('dungeon_dice_master_customization');
          if (legacyCustom) parsed.masterCustomization = JSON.parse(legacyCustom);
        } catch (_) {}
      }
      if (parsed.tieredAchievements === undefined) {
        try {
          const legacyTiered = localStorage.getItem('dungeon_dice_tiered_achievements');
          if (legacyTiered) parsed.tieredAchievements = JSON.parse(legacyTiered);
        } catch (_) {}
      }

      // Si existen guardados individuales más recientes para alguna campaña, reconciliarlos
      const activeCampIdx = typeof parsed.activeCampaignIndex === 'number' ? parsed.activeCampaignIndex : 0;
      [0, 1, 2, 3].forEach((campIdx) => {
        const indSave = loadIndividualCampaignProgress(campIdx);
        if (indSave && parsed.campaignsProgress) {
          const currentMain = parsed.campaignsProgress[campIdx];
          const indTime = indSave.lastSavedTimestamp || 0;
          const mainTime = currentMain?.lastSavedTimestamp || parsed.timestamp || 0;
          if (indTime > mainTime) {
            const mergedCamp = {
              ...currentMain,
              ...indSave,
            };
            parsed.campaignsProgress[campIdx] = mergedCamp;
            if (campIdx === activeCampIdx) {
              if (mergedCamp.phase) parsed.campaignPhase = mergedCamp.phase;
              if (mergedCamp.fight !== undefined) parsed.alleyCurrentFight = mergedCamp.fight;
              if (Array.isArray(mergedCamp.defeated)) {
                parsed.defeatedAlleyOpponents = [...mergedCamp.defeated];
              }
              if (mergedCamp.round !== undefined) parsed.tournamentRound = mergedCamp.round;
            }
          }
        }
      });
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Carga y reconcilia de forma asíncrona la partida guardada combinando localStorage
 * y el respaldo completo de IndexedDB (gameProgress/main_save, slots de campaña,
 * inventory/* y customization/*). Si localStorage fue vaciado o está desactualizado,
 * recupera íntegramente el progreso desde IndexedDB y rehidrata localStorage.
 */
export async function loadPlayerProgressFromStorageAsync(): Promise<SavedPlayerProgressData | null> {
  const localData = loadPlayerProgressFromStorage();
  const localSharedProfile = readLocalSharedPlayerProfile();

  let idbMainSave: SavedPlayerProgressData | null = null;
  let idbSharedProfile: SavedSharedPlayerProfileData | null = null;
  let idbDeck: DieData[] | null = null;
  let idbOrbs: Orb[] | null = null;
  let idbForgeInventory: Record<string, number> | null = null;
  let idbMasterPiece: MasterCustomizationData | null = null;
  let idbTieredAchievements: AchievementProgression[] | null = null;
  let idbCampaignSlots: Array<CampaignProgressData | null> = [null, null, null, null];

  try {
    const [
      mainSave,
      sharedProfile,
      deck,
      orbs,
      forgeInv,
      masterPiece,
      tieredAch,
      c0,
      c1,
      c2,
      c3,
    ] = await Promise.all([
      dexieStorage.get<SavedPlayerProgressData>('gameProgress', 'main_save'),
      dexieStorage.get<SavedSharedPlayerProfileData>('gameProgress', 'player_profile_save'),
      dexieStorage.get<DieData[]>('inventory', 'player_deck'),
      dexieStorage.get<Orb[]>('inventory', 'player_orbs'),
      dexieStorage.get<Record<string, number>>('inventory', 'forge_inventory'),
      dexieStorage.get<MasterCustomizationData>('customization', 'master_piece'),
      dexieStorage.get<AchievementProgression[]>('customization', 'tiered_achievements'),
      loadIndividualCampaignProgressAsync(0),
      loadIndividualCampaignProgressAsync(1),
      loadIndividualCampaignProgressAsync(2),
      loadIndividualCampaignProgressAsync(3),
    ]);

    idbMainSave = migrateSaveData(mainSave);
    idbSharedProfile =
      sharedProfile && typeof sharedProfile === 'object' && sharedProfile.playerName
        ? sharedProfile
        : null;
    idbDeck = Array.isArray(deck) ? deck : null;
    idbOrbs = Array.isArray(orbs) ? orbs : null;
    idbForgeInventory = forgeInv && typeof forgeInv === 'object' ? forgeInv : null;
    idbMasterPiece = masterPiece && typeof masterPiece === 'object' ? masterPiece : null;
    idbTieredAchievements = Array.isArray(tieredAch) ? tieredAch : null;
    idbCampaignSlots = [c0, c1, c2, c3];
  } catch (_) {}

  const newestSharedProfile =
    idbSharedProfile &&
    (!localSharedProfile ||
      (idbSharedProfile.timestamp || 0) > (localSharedProfile.timestamp || 0))
      ? idbSharedProfile
      : localSharedProfile;

  if (!localData && !idbMainSave && !newestSharedProfile) {
    return null;
  }

  const localTime = localData?.timestamp || 0;
  const idbTime = idbMainSave?.timestamp || 0;
  const shouldPreferIdbMain = Boolean(idbMainSave && (!localData || idbTime > localTime));

  let baseSave: SavedPlayerProgressData =
    localData || idbMainSave
      ? shouldPreferIdbMain
        ? { ...idbMainSave }
        : { ...localData }
      : { ...newestSharedProfile };

  // Si el perfil compartido fue actualizado más recientemente (p. ej. al guardar en Modo Historia),
  // aplicar únicamente los campos del perfil compartido sin alterar el progreso de Campaña.
  const baseTime = baseSave.timestamp || 0;
  const profileTime = newestSharedProfile?.timestamp || 0;
  if (newestSharedProfile && profileTime > baseTime) {
    baseSave = overlaySharedProfileOntoSave(baseSave, newestSharedProfile);
  }
  if (
    newestSharedProfile &&
    (!localSharedProfile || profileTime > (localSharedProfile.timestamp || 0)) &&
    typeof localStorage !== 'undefined'
  ) {
    try {
      localStorage.setItem(PLAYER_PROFILE_STORAGE_KEY, JSON.stringify(newestSharedProfile));
    } catch (_) {}
  }

  // Completar inventarios o personalización desde los almacenes dedicados de IndexedDB si faltan o si se recuperó desde IndexedDB
  if ((!Array.isArray(baseSave.playerDeck) || baseSave.playerDeck.length === 0) && idbDeck && idbDeck.length > 0) {
    baseSave.playerDeck = idbDeck;
  }
  if (!Array.isArray(baseSave.orbBank) && idbOrbs) {
    baseSave.orbBank = idbOrbs;
  }
  if ((!baseSave.forgeInventory || Object.keys(baseSave.forgeInventory).length === 0) && idbForgeInventory) {
    baseSave.forgeInventory = idbForgeInventory;
  }
  if (idbMasterPiece && (!baseSave.masterCustomization || shouldPreferIdbMain)) {
    baseSave.masterCustomization = idbMasterPiece;
  }
  if (idbTieredAchievements && idbTieredAchievements.length > 0 && (!baseSave.tieredAchievements || shouldPreferIdbMain)) {
    baseSave.tieredAchievements = idbTieredAchievements;
  }

  // Reconciliar slots individuales de campañas desde localStorage e IndexedDB eligiendo el más reciente
  const existingProgress =
    baseSave.campaignsProgress && typeof baseSave.campaignsProgress === 'object'
      ? baseSave.campaignsProgress
      : {};
  const mergedCampaignsProgress: Record<number, CampaignProgressData> = {
    ...existingProgress,
  };
  const activeCampIdx =
    typeof baseSave.activeCampaignIndex === 'number' ? baseSave.activeCampaignIndex : 0;

  [0, 1, 2, 3].forEach((campIdx) => {
    const currentMain = mergedCampaignsProgress[campIdx];
    const localSlot = readLocalIndividualCampaignSlot(campIdx);
    const idbSlot = idbCampaignSlots[campIdx];

    const localSlotTime = localSlot?.lastSavedTimestamp || 0;
    const idbSlotTime = idbSlot?.lastSavedTimestamp || 0;
    const mainCampTime = currentMain?.lastSavedTimestamp || baseSave.timestamp || 0;

    const newestSlot = pickNewestCampaignSlot(
      idbSlot,
      localSlot,
      campaignSlotMemoryCache.get(campIdx)
    );
    const newestSlotTime = Math.max(
      localSlotTime,
      idbSlotTime,
      newestSlot?.lastSavedTimestamp || 0
    );

    if (newestSlot) {
      campaignSlotMemoryCache.set(campIdx, newestSlot);
      if (!localSlot || newestSlotTime > localSlotTime) {
        writeLocalCampaignSlot(campIdx, newestSlot);
      }
      if (!currentMain || newestSlotTime > mainCampTime) {
        const mergedCamp = {
          ...currentMain,
          ...newestSlot,
        };
        mergedCampaignsProgress[campIdx] = mergedCamp;
        if (campIdx === activeCampIdx) {
          if (mergedCamp.phase) baseSave.campaignPhase = mergedCamp.phase;
          if (mergedCamp.fight !== undefined) baseSave.alleyCurrentFight = mergedCamp.fight;
          if (Array.isArray(mergedCamp.defeated)) {
            baseSave.defeatedAlleyOpponents = [...mergedCamp.defeated];
          }
          if (mergedCamp.round !== undefined) baseSave.tournamentRound = mergedCamp.round;
        }
      }
    } else if (currentMain) {
      campaignSlotMemoryCache.set(campIdx, currentMain);
      if (!localSlot) {
        writeLocalCampaignSlot(campIdx, currentMain);
      }
    }
  });

  if (Object.keys(mergedCampaignsProgress).length > 0) {
    baseSave.campaignsProgress = mergedCampaignsProgress;
  }

  // Si localStorage había perdido el guardado principal, rehidratarlo de inmediato desde IndexedDB
  if (!localData && baseSave && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(baseSave));
    } catch (_) {}
  }

  return baseSave;
}
