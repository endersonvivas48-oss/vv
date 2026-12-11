import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { gameAudio } from './utils';
import { useStableCallback } from './useStableCallback';
import { getConfig } from './constants';
import {
  DieData,
  Orb,
  UnitData,
  ColiseumDifficulty,
  AchievementProgression,
} from './types';
import { AlleyOpponent, TournamentContender } from './campaignData';
import { HouseTutorialLesson } from './houseTutorialsData';
import { RARIDADES } from './gameCatalogData';
import { DailyContract } from './TavernInterior';
import {
  getOrRotateDailyContracts,
  getTodayDateKey,
  sanitizeDailyContractsForCampaigns,
} from './dailyContractSystem';
import { MasterCustomizationData } from './MasterPieceModal';
import { Achievement } from './TrophyModal';
import {
  INITIAL_TIERED_ACHIEVEMENTS,
  mergeTieredAchievementsWithDefaults,
} from './AchievementsModal';
import {
  evaluateClassicAchievements,
  evaluateTieredAchievements,
  syncMutualAchievementClaims,
} from './achievementEvaluator';
import { evaluateSovereignUnlocks } from './sovereignPassives';
import {
  savePlayerProgressToStorage,
  saveStoryModeSaveToStorage,
  loadPlayerProgressFromStorageAsync,
  loadStoryModeSaveFromStorageAsync,
  hasAnyLocalSavedGame,
  CampaignProgressData,
  SharedPlayerProfileState,
  TournamentRollbackSnapshot,
} from './playerPersistenceStore';
import {
  createDieInstance,
  ensureUniqueOrbInSet,
  normalizePlayerInventoryIds,
  normalizeTournamentSnapshotIds,
} from './itemIdUtils';
import {
  StoryProgressState,
  applyStoryGuidanceSeenToProgress,
  applyStoryVictoryToProgress,
  createInitialStoryProgressState,
} from './storyModeProgress';
import { StoryEncounterCombatContext, StoryId } from './storyModeTypes';

export type SaveModalScope = 'CAMPAIGN' | 'STORY' | 'CHOOSE';
export type CampaignExecutionStatus = 'INACTIVA' | 'EN_PROGRESO' | 'PAUSADA' | 'FINALIZADA';

export interface CampaignRngState {
  seed: number;
  rollCount: number;
  luckModifier: number;
}

export function createInitialForgeInventory(): Record<string, number> {
  return {
    obsidiana_sombras: 0,
    polvo_astral: 0,
    lingote_runico: 0,
    chispa_vacio: 0,
    cristal_eterio: 0,
    lagrima_fenix: 0,
    piedra_filosofal_astral: 0,
    nucleo_adamantio_puro: 0,
    esencia_del_titan_belico: 0,
    orbe_de_ranura_ancestral: 0,
  };
}

export function createDefaultDeckPresets(): { name: string; dieIds: string[] }[] {
  return [
    { name: 'Mazo Principal (Equilibrado)', dieIds: [] },
    { name: 'Mazo Furia (Agresivo)', dieIds: [] },
    { name: 'Mazo Bastión (Defensivo)', dieIds: [] },
  ];
}

export function createInitialCampaignRng(): Record<number, CampaignRngState> {
  return {
    0: { seed: 849201, rollCount: 0, luckModifier: 1.0 },
    1: { seed: 624103, rollCount: 0, luckModifier: 1.0 },
    2: { seed: 395817, rollCount: 0, luckModifier: 1.0 },
    3: { seed: 918274, rollCount: 0, luckModifier: 1.0 },
  };
}

export function createInitialCampaignsProgress(
  allUnlocked = false
): Record<number, CampaignProgressData> {
  return {
    0: {
      status: 'EN_PROGRESO',
      phase: 'ALLEY',
      fight: 1,
      defeated: [],
      round: 1,
      completed: false,
      completionsCount: 0,
      claimedReward: false,
      campaignLosses: 0,
      rngState: { seed: 849201, rollCount: 0, luckModifier: 1.0 },
    },
    1: {
      status: allUnlocked ? 'EN_PROGRESO' : 'INACTIVA',
      phase: 'ALLEY',
      fight: 1,
      defeated: [],
      round: 1,
      completed: false,
      completionsCount: 0,
      claimedReward: false,
      campaignLosses: 0,
      rngState: { seed: 624103, rollCount: 0, luckModifier: 1.0 },
    },
    2: {
      status: allUnlocked ? 'EN_PROGRESO' : 'INACTIVA',
      phase: 'ALLEY',
      fight: 1,
      defeated: [],
      round: 1,
      completed: false,
      completionsCount: 0,
      claimedReward: false,
      campaignLosses: 0,
      rngState: { seed: 395817, rollCount: 0, luckModifier: 1.0 },
    },
    3: {
      status: allUnlocked ? 'EN_PROGRESO' : 'INACTIVA',
      phase: 'ALLEY',
      fight: 1,
      defeated: [],
      round: 1,
      completed: false,
      completionsCount: 0,
      claimedReward: false,
      campaignLosses: 0,
      rngState: { seed: 918274, rollCount: 0, luckModifier: 1.0 },
    },
  };
}

export function stepCampaignRng(
  current: CampaignRngState | undefined,
  fallbackSeed: number
): { value: number; nextState: CampaignRngState } {
  const base = current || {
    seed: fallbackSeed,
    rollCount: 0,
    luckModifier: 1.0,
  };
  let s = base.seed;

  s = (s ^ (s >>> 13)) >>> 0;
  s = (Math.imul(s, 1597334677) + 1013904223) >>> 0;
  s = (s ^ (s >>> 16)) >>> 0;
  if (s === 0) s = fallbackSeed;

  return {
    value: (s >>> 0) / 4294967296,
    nextState: {
      seed: s,
      rollCount: base.rollCount + 1,
      luckModifier: base.luckModifier || 1.0,
    },
  };
}

export function generateNewCampaignDeck(randomFn: () => number = Math.random): {
  deck: DieData[];
  hasEpic: boolean;
  hasLegendary: boolean;
} {
  const deck: DieData[] = [];
  const hasLegendary = randomFn() < 0.1;
  const hasEpic = randomFn() < 0.5;

  const legendaryIdx = hasLegendary ? Math.floor(randomFn() * 24) + 1 : -1;
  let epicIdx = -1;
  if (hasEpic) {
    do {
      epicIdx = Math.floor(randomFn() * 24) + 1;
    } while (epicIdx === legendaryIdx);
  }

  for (let i = 1; i <= 24; i++) {
    const isLegendary = i === legendaryIdx;
    const isEpic = i === epicIdx;

    let rarity = RARIDADES.NORMAL;
    let name = `Dado ${i}`;

    if (isLegendary) {
      rarity = RARIDADES.LEGENDARIO;
      name = `Dado Legendario ${i}`;
    } else if (isEpic) {
      rarity = RARIDADES.EPICO;
      name = `Dado Épico ${i}`;
    }

    deck.push(
      createDieInstance(
        {
          name,
          rarity,
          level: 1,
          attachedOrbs: [],
          enMazo: true,
        },
        'd_init'
      )
    );
  }

  return { deck, hasEpic, hasLegendary };
}

export interface UseCampaignPersistenceParams {
  isAppMountedRef: React.MutableRefObject<boolean>;
  currentScreenRef: React.MutableRefObject<string>;
  isTutorialBattleActiveRef: React.MutableRefObject<boolean>;
  tutorialSavedEquippedSpellsRef: React.MutableRefObject<string[] | null>;
  achievements: Achievement[];
  achievementsRef: React.MutableRefObject<Achievement[]>;
  setAchievements: React.Dispatch<React.SetStateAction<Achievement[]>>;
  setAchievementsInternal: React.Dispatch<React.SetStateAction<Achievement[]>>;
  tieredAchievements: AchievementProgression[];
  setTieredAchievements: React.Dispatch<React.SetStateAction<AchievementProgression[]>>;
  setTieredAchievementsInternal: React.Dispatch<React.SetStateAction<AchievementProgression[]>>;
  tieredAchievementsRef: React.MutableRefObject<AchievementProgression[]>;
  clearPendingAchievementToasts?: () => void;
  claimingTierKeysRef: React.MutableRefObject<Set<string>>;
  claimingTrophyIdsRef: React.MutableRefObject<Set<string>>;
  unitsRef: React.MutableRefObject<UnitData[]>;
  setFichas: React.Dispatch<
    React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  manaRef: React.MutableRefObject<{ J1: number; J2: number }>;
  setIsSurvivalMode: React.Dispatch<React.SetStateAction<boolean>>;
  lastPlayedSurvivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  setIsGladiatorDuelMode: React.Dispatch<React.SetStateAction<boolean>>;
  setGladiatorDuelRival: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  setPendingTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  triggerBattleMessage: (text: string, color?: string) => void;
  triggerHapticFeedback: (pattern?: number | number[]) => void;
  onNavigateScreen: (screen: 'CAMPAIGN_HUB' | 'TITLE') => void;
  getLiveCombatSnapshot: () => {
    units: UnitData[];
    fichas: { J1: Record<number, number>; J2: Record<number, number> };
    isSurvivalMode: boolean;
    isGladiatorDuelMode: boolean;
    survivalWave: number;
    survivalDifficulty: ColiseumDifficulty;
    activeTournamentContender: TournamentContender | null;
    activeAlleyOpponent: AlleyOpponent | null;
    activeHouseTutorial: HouseTutorialLesson | null;
    justCrownedChampion: boolean;
  };
}

export function useCampaignPersistence({
  isAppMountedRef,
  currentScreenRef,
  isTutorialBattleActiveRef,
  tutorialSavedEquippedSpellsRef,
  achievements,
  achievementsRef,
  setAchievements,
  setAchievementsInternal,
  tieredAchievements,
  setTieredAchievements,
  setTieredAchievementsInternal,
  tieredAchievementsRef,
  clearPendingAchievementToasts,
  claimingTierKeysRef,
  claimingTrophyIdsRef,
  unitsRef,
  setFichas,
  manaRef,
  setIsSurvivalMode,
  lastPlayedSurvivalDifficultyRef,
  setIsGladiatorDuelMode,
  setGladiatorDuelRival,
  setPendingTournamentContender,
  triggerBattleMessage,
  triggerHapticFeedback,
  onNavigateScreen,
  getLiveCombatSnapshot,
}: UseCampaignPersistenceParams) {
  const [forgeInventory, setForgeInventory] = useState<Record<string, number>>(
    createInitialForgeInventory
  );
  const forgeInventoryRef = useRef<Record<string, number>>(forgeInventory);
  forgeInventoryRef.current = forgeInventory;

  const [activeDeckPresetIndex, setActiveDeckPresetIndex] = useState<number | null>(null);
  const [deckPresets, setDeckPresets] = useState<{ name: string; dieIds: string[] }[]>(
    createDefaultDeckPresets
  );

  const campaignRngRef = useRef<Record<number, CampaignRngState>>(createInitialCampaignRng());

  const [playerDeck, setPlayerDeckInternal] = useState<DieData[]>(() => {
    const initialRand = () => {
      const { value, nextState } = stepCampaignRng(campaignRngRef.current[0], 849201);
      campaignRngRef.current[0] = nextState;
      return value;
    };
    return generateNewCampaignDeck(initialRand).deck;
  });
  const playerDeckRef = useRef<DieData[]>(playerDeck);
  const setPlayerDeck: React.Dispatch<React.SetStateAction<DieData[]>> = useCallback((action) => {
    const next = typeof action === 'function' ? action(playerDeckRef.current) : action;
    playerDeckRef.current = next;
    setPlayerDeckInternal(next);
  }, []);

  const [orbBank, setOrbBankInternal] = useState<Orb[]>([]);
  const orbBankRef = useRef<Orb[]>(orbBank);
  const setOrbBank: React.Dispatch<React.SetStateAction<Orb[]>> = useCallback((action) => {
    const next = typeof action === 'function' ? action(orbBankRef.current) : action;
    orbBankRef.current = next;
    setOrbBankInternal(next);
  }, []);

  const [unlockedSpells, setUnlockedSpells] = useState<string[]>(['rayo', 'escudo']);
  const unlockedSpellsRef = useRef<string[]>(unlockedSpells);
  unlockedSpellsRef.current = unlockedSpells;
  const [maxSpellSlots, setMaxSpellSlots] = useState<number>(1);
  const maxSpellSlotsRef = useRef<number>(maxSpellSlots);
  maxSpellSlotsRef.current = maxSpellSlots;
  const [equippedSpells, setEquippedSpells] = useState<string[]>([]);

  const [forgeMasteryLevel, setForgeMasteryLevel] = useState<number>(1);
  const forgeMasteryLevelRef = useRef<number>(forgeMasteryLevel);
  forgeMasteryLevelRef.current = forgeMasteryLevel;
  const [forgeMasteryExp, setForgeMasteryExp] = useState<number>(0);
  const [forgeTotalAttempts, setForgeTotalAttempts] = useState<number>(0);
  const [forgeTotalSuccesses, setForgeTotalSuccesses] = useState<number>(0);

  const [playerName, setPlayerName] = useState<string>('Viajero');
  const [playerGold, setPlayerGold] = useState<number>(() => getConfig('startingGold'));
  const [playerExp, setPlayerExp] = useState<number>(0);
  const [playerLevel, setPlayerLevel] = useState<number>(1);
  const playerLevelRef = useRef<number>(playerLevel);
  playerLevelRef.current = playerLevel;
  const [maxPlayerHp, setMaxPlayerHp] = useState<number>(() => getConfig('masterMaxHp'));
  const [masterAtkBonus, setMasterAtkBonus] = useState<number>(0);
  const [masterStartingManaBonus, setMasterStartingManaBonus] = useState<number>(0);
  const [masterShieldChargeLevel, setMasterShieldChargeLevel] = useState<number>(0);

  const [masterCustomization, setMasterCustomization] = useState<MasterCustomizationData>(() => ({
    title: '',
    avatarColor: '',
    attachedOrbs: [],
    unlockedTitles: [],
    unlockedHalos: [],
  }));
  const masterCustomizationRef = useRef<MasterCustomizationData>(masterCustomization);
  masterCustomizationRef.current = masterCustomization;

  const [activeCampaignIndex, setActiveCampaignIndex] = useState<number>(0);
  const activeCampaignIndexRef = useRef<number>(activeCampaignIndex);
  activeCampaignIndexRef.current = activeCampaignIndex;
  const [selectedCampaignIndex, setSelectedCampaignIndex] = useState(0);
  const [unlockedCampaigns, setUnlockedCampaigns] = useState<number[]>([0]);
  const unlockedCampaignsRef = useRef<number[]>(unlockedCampaigns);
  unlockedCampaignsRef.current = unlockedCampaigns;

  const [campaignsProgress, setCampaignsProgress] = useState<Record<number, CampaignProgressData>>(
    () => createInitialCampaignsProgress(false)
  );
  const campaignsProgressRef = useRef<Record<number, CampaignProgressData>>(campaignsProgress);
  campaignsProgressRef.current = campaignsProgress;

  const [campaignPhase, setCampaignPhase] = useState<'ALLEY' | 'TOURNAMENT'>('ALLEY');
  const [alleyCurrentFight, setAlleyCurrentFight] = useState<number>(1);
  const [tournamentRound, setTournamentRound] = useState<1 | 2 | 3>(1);
  const [defeatedAlleyOpponents, setDefeatedAlleyOpponents] = useState<string[]>([]);
  const defeatedAlleyOpponentsRef = useRef<string[]>(defeatedAlleyOpponents);
  defeatedAlleyOpponentsRef.current = defeatedAlleyOpponents;
  const [defeatedTournamentContenders, setDefeatedTournamentContenders] = useState<string[]>([]);
  const [campaign1LossCount, setCampaign1LossCount] = useState<number>(0);
  const [tournamentSavedSnapshot, setTournamentSavedSnapshotInternal] =
    useState<TournamentRollbackSnapshot | null>(null);
  const tournamentSavedSnapshotRef = useRef<TournamentRollbackSnapshot | null>(
    tournamentSavedSnapshot
  );
  tournamentSavedSnapshotRef.current = tournamentSavedSnapshot;
  const setTournamentSavedSnapshot: React.Dispatch<
    React.SetStateAction<TournamentRollbackSnapshot | null>
  > = useCallback((action) => {
    const next =
      typeof action === 'function'
        ? (
            action as (
              prev: TournamentRollbackSnapshot | null
            ) => TournamentRollbackSnapshot | null
          )(tournamentSavedSnapshotRef.current)
        : action;
    tournamentSavedSnapshotRef.current = next;
    setTournamentSavedSnapshotInternal(next);
  }, []);

  const [statsWon, setStatsWon] = useState<number>(0);
  const statsWonRef = useRef<number>(statsWon);
  statsWonRef.current = statsWon;
  const [statsCampaignLosses, setStatsCampaignLosses] = useState<number>(0);
  const [statsColiseumLosses, setStatsColiseumLosses] = useState<number>(0);
  const [statsMinionsSummoned, setStatsMinionsSummoned] = useState<number>(0);
  const [statsTitansAwakened, setStatsTitansAwakened] = useState<number>(0);

  const [survivalHighScore, setSurvivalHighScore] = useState<number>(0);
  const survivalHighScoreRef = useRef<number>(survivalHighScore);
  survivalHighScoreRef.current = survivalHighScore;
  const [survivalHighScoresByDifficulty, setSurvivalHighScoresByDifficulty] = useState<
    Record<ColiseumDifficulty, number>
  >({ NORMAL: 0, HEROICO: 0, PESADILLA: 0 });
  const survivalHighScoresByDifficultyRef = useRef<Record<ColiseumDifficulty, number>>(
    survivalHighScoresByDifficulty
  );
  survivalHighScoresByDifficultyRef.current = survivalHighScoresByDifficulty;

  const [completedHouseTutorials, setCompletedHouseTutorials] = useState<string[]>([]);
  const completedHouseTutorialsRef = useRef<string[]>(completedHouseTutorials);
  completedHouseTutorialsRef.current = completedHouseTutorials;

  const [storyProgress, setStoryProgressInternal] = useState<StoryProgressState>(
    createInitialStoryProgressState
  );
  const storyProgressRef = useRef<StoryProgressState>(storyProgress);
  storyProgressRef.current = storyProgress;

  const setStoryProgress: React.Dispatch<React.SetStateAction<StoryProgressState>> = useCallback(
    (action) => {
      const next =
        typeof action === 'function'
          ? (action as (prev: StoryProgressState) => StoryProgressState)(storyProgressRef.current)
          : action;
      storyProgressRef.current = next;
      setStoryProgressInternal(next);
    },
    []
  );

  const recordStoryVictory = useCallback(
    (storyCtx: StoryEncounterCombatContext) => {
      setStoryProgress((prev) =>
        applyStoryVictoryToProgress(prev, storyCtx.storyId, storyCtx.encounter.id)
      );
    },
    [setStoryProgress]
  );

  const markStoryGuidanceSeen = useCallback(
    (storyId: StoryId, milestoneKey: string, markIntroSeen = false) => {
      setStoryProgress((prev) =>
        applyStoryGuidanceSeenToProgress(prev, storyId, milestoneKey, markIntroSeen)
      );
    },
    [setStoryProgress]
  );

  const resetStoryProgress = useCallback(() => {
    setStoryProgress(createInitialStoryProgressState());
  }, [setStoryProgress]);

  const [dailyContracts, setDailyContractsInternal] = useState<DailyContract[]>(() =>
    getOrRotateDailyContracts([0], 1, { persist: false, ignoreStorage: true })
  );
  const dailyContractsRef = useRef<DailyContract[]>(dailyContracts);
  dailyContractsRef.current = dailyContracts;
  const dailyContractsDateRef = useRef<string>(getTodayDateKey());

  const setDailyContracts: React.Dispatch<React.SetStateAction<DailyContract[]>> = useCallback(
    (action) => {
      if (isTutorialBattleActiveRef.current) {
        return;
      }
      setDailyContractsInternal(action);
    },
    [isTutorialBattleActiveRef]
  );

  const syncDailyContractsForToday = useCallback(() => {
    const todayKey = getTodayDateKey();
    if (dailyContractsDateRef.current !== todayKey) {
      dailyContractsDateRef.current = todayKey;
      setDailyContractsInternal(
        getOrRotateDailyContracts(unlockedCampaignsRef.current, playerLevelRef.current, {
          persist: false,
          ignoreStorage: true,
        })
      );
      return;
    }
    setDailyContractsInternal((prev) => {
      if (!prev || prev.length === 0) {
        return getOrRotateDailyContracts(unlockedCampaignsRef.current, playerLevelRef.current, {
          persist: false,
          ignoreStorage: true,
        });
      }
      const sanitized = sanitizeDailyContractsForCampaigns(prev, unlockedCampaignsRef.current);
      const changed = sanitized.some((c, idx) => c.id !== prev[idx]?.id);
      return changed ? sanitized : prev;
    });
  }, []);

  // Cola y modal de subida de nivel de héroe
  const [levelUpChoiceModal, setLevelUpChoiceModalState] = useState<{
    newLevel: number;
  } | null>(null);
  const levelUpChoiceModalRef = useRef<{ newLevel: number } | null>(null);
  const setLevelUpChoiceModal = useCallback((val: { newLevel: number } | null) => {
    levelUpChoiceModalRef.current = val;
    setLevelUpChoiceModalState(val);
  }, []);

  const [pendingLevelUpQueue, setPendingLevelUpQueueState] = useState<number[]>([]);
  const pendingLevelUpQueueRef = useRef<number[]>([]);
  const setPendingLevelUpQueue = useCallback((val: number[]) => {
    pendingLevelUpQueueRef.current = val;
    setPendingLevelUpQueueState(val);
  }, []);

  const applyHeroExpAndComputeLevelUps = useCallback(
    (currentExp: number, currentLevel: number, gainedExp: number) => {
      let nextExp = currentExp + gainedExp;
      let nextLevel = currentLevel;
      const gainedLevels: number[] = [];

      while (nextLevel < 20 && nextExp >= nextLevel * 180) {
        nextExp -= nextLevel * 180;
        nextLevel += 1;
        gainedLevels.push(nextLevel);
      }

      return {
        nextExp,
        nextLevel,
        hasLeveledUp: gainedLevels.length > 0,
        gainedLevels,
      };
    },
    []
  );

  const enqueueLevelUps = useCallback(
    (levels: number[]) => {
      if (!levels || levels.length === 0) return;
      if (!levelUpChoiceModalRef.current) {
        setLevelUpChoiceModal({ newLevel: levels[0] });
        if (levels.length > 1) {
          setPendingLevelUpQueue([...pendingLevelUpQueueRef.current, ...levels.slice(1)]);
        }
      } else {
        setPendingLevelUpQueue([...pendingLevelUpQueueRef.current, ...levels]);
      }
    },
    [setLevelUpChoiceModal, setPendingLevelUpQueue]
  );

  const advanceLevelUpModal = useCallback(
    (expectedLevel?: number) => {
      if (
        expectedLevel !== undefined &&
        levelUpChoiceModalRef.current?.newLevel !== expectedLevel
      ) {
        return;
      }
      const queue = pendingLevelUpQueueRef.current;
      if (queue.length > 0) {
        const [nextLevel, ...rest] = queue;
        setPendingLevelUpQueue(rest);
        setLevelUpChoiceModal({ newLevel: nextLevel });
        gameAudio.playLevelUpStinger();
      } else {
        setLevelUpChoiceModal(null);
      }
    },
    [setLevelUpChoiceModal, setPendingLevelUpQueue]
  );

  const [hasStartedAnyCampaign, setHasStartedAnyCampaign] = useState(false);
  const [hasSavedGame, setHasSavedGame] = useState(() => hasAnyLocalSavedGame());
  const [hasEnteredCampaignSession, setHasEnteredCampaignSession] = useState(false);
  const hasIndexedDbSaveRef = useRef<boolean>(false);
  const loadProgressEpochRef = useRef<number>(0);
  const isSavingGameRef = useRef<boolean>(false);
  const [showSaveConfirmModal, setShowSaveConfirmModal] = useState(false);
  const [saveModalScope, setSaveModalScope] = useState<SaveModalScope>('CAMPAIGN');

  const checkHasActualSavedGame = useCallback((): boolean => {
    return hasAnyLocalSavedGame() || hasIndexedDbSaveRef.current;
  }, []);

  // Sincronización automática de activeDeckPresetIndex cuando cambia el mazo activo o los preajustes
  useEffect(() => {
    if (activeDeckPresetIndex === null) return;
    const activePreset = deckPresets[activeDeckPresetIndex];
    if (!activePreset || !activePreset.dieIds || activePreset.dieIds.length === 0) {
      setActiveDeckPresetIndex(null);
      return;
    }
    const currentActiveIds = playerDeck.filter((d) => d.enMazo).map((d) => d.id);
    const presetSet = new Set(activePreset.dieIds);
    const stillMatches =
      currentActiveIds.length === presetSet.size &&
      currentActiveIds.every((id) => presetSet.has(id));
    if (!stillMatches) {
      setActiveDeckPresetIndex(null);
    }
  }, [playerDeck, deckPresets, activeDeckPresetIndex]);

  // Verificar partida guardada al montar (localStorage + IndexedDB fallback recovery)
  useEffect(() => {
    let isMounted = true;
    let foundLocal = false;

    try {
      const saved =
        typeof localStorage !== 'undefined' ? localStorage.getItem('dungeon_dice_save') : null;
      if (saved) {
        const data = JSON.parse(saved);
        if (data && typeof data === 'object' && data.playerName) {
          foundLocal = true;
          setHasSavedGame(true);
          const mountClaimed = Array.isArray(data.claimedAchievements)
            ? data.claimedAchievements
            : [];
          const mountUnlocked = Array.isArray(data.unlockedAchievements)
            ? data.unlockedAchievements
            : [];
          const mountProg =
            data.achievementProgress && typeof data.achievementProgress === 'object'
              ? data.achievementProgress
              : {};
          if (
            mountClaimed.length > 0 ||
            mountUnlocked.length > 0 ||
            Object.keys(mountProg).length > 0
          ) {
            setAchievementsInternal((prev) =>
              prev.map((a) => {
                const isClaimed = mountClaimed.includes(a.id);
                const isUnlocked = isClaimed || mountUnlocked.includes(a.id);
                const savedProg = typeof mountProg[a.id] === 'number' ? mountProg[a.id] : 0;
                const restoredProgress =
                  isUnlocked && typeof a.maxProgress === 'number' && a.maxProgress > 0
                    ? Math.max(savedProg, a.maxProgress)
                    : savedProg;
                return { ...a, isClaimed, isUnlocked, progress: restoredProgress };
              })
            );
          }
        }
      }
    } catch (_) {}

    if (!foundLocal) {
      foundLocal = hasAnyLocalSavedGame();
      if (foundLocal) {
        setHasSavedGame(true);
      } else {
        setHasSavedGame(false);
        setHasStartedAnyCampaign(false);
      }
    }

    Promise.all([
      loadPlayerProgressFromStorageAsync().catch(() => null),
      loadStoryModeSaveFromStorageAsync().catch(() => null),
    ])
      .then(([asyncData, asyncStory]) => {
        if (!isMounted) return;
        if (!asyncData && !asyncStory) return;
        hasIndexedDbSaveRef.current = true;
        setHasSavedGame(true);
        if (!asyncData) return;
        const asyncClaimedIds = Array.isArray(asyncData.claimedAchievements)
          ? asyncData.claimedAchievements
          : [];
        const asyncUnlockedIds = Array.isArray(asyncData.unlockedAchievements)
          ? asyncData.unlockedAchievements
          : [];
        const asyncProg =
          asyncData.achievementProgress && typeof asyncData.achievementProgress === 'object'
            ? asyncData.achievementProgress
            : {};
        if (
          asyncClaimedIds.length > 0 ||
          asyncUnlockedIds.length > 0 ||
          Object.keys(asyncProg).length > 0
        ) {
          setAchievementsInternal((prev) =>
            prev.map((a) => {
              const isClaimed = asyncClaimedIds.includes(a.id);
              const isUnlocked = isClaimed || asyncUnlockedIds.includes(a.id);
              const savedProg = typeof asyncProg[a.id] === 'number' ? asyncProg[a.id] : 0;
              const restoredProgress =
                isUnlocked && typeof a.maxProgress === 'number' && a.maxProgress > 0
                  ? Math.max(savedProg, a.maxProgress)
                  : savedProg;
              return { ...a, isClaimed, isUnlocked, progress: restoredProgress };
            })
          );
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [setAchievementsInternal]);

  const nextCampaignRandom = useCallback((campIdx?: number): number => {
    const resolvedIdx = campIdx !== undefined ? campIdx : activeCampaignIndexRef.current;
    const { value, nextState } = stepCampaignRng(
      campaignRngRef.current[resolvedIdx],
      849201 + resolvedIdx * 1000
    );
    campaignRngRef.current[resolvedIdx] = nextState;
    return value;
  }, []);

  const rollDieWithCampaignRng = useCallback(
    (campIdx?: number): number => {
      const r = nextCampaignRandom(campIdx);
      return Math.floor(r * 6) + 1;
    },
    [nextCampaignRandom]
  );

  const syncCampaignRngToProgress = useStableCallback((campIdx?: number) => {
    const targetIdx = campIdx !== undefined ? campIdx : activeCampaignIndexRef.current;
    const liveRng = campaignRngRef.current[targetIdx];
    if (!liveRng) return;
    setCampaignsProgress((prev) => {
      const current = prev[targetIdx];
      if (!current) return prev;
      if (
        current.rngState &&
        current.rngState.seed === liveRng.seed &&
        current.rngState.rollCount === liveRng.rollCount &&
        current.rngState.luckModifier === liveRng.luckModifier
      ) {
        return prev;
      }
      return {
        ...prev,
        [targetIdx]: {
          ...current,
          rngState: { ...liveRng },
        },
      };
    });
  });

  const saveCurrentDeckToPreset = useStableCallback((presetIdx: number) => {
    const liveDeck = playerDeckRef.current;
    const activeDieIds = liveDeck.filter((d) => d.enMazo).map((d) => d.id);
    if (activeDieIds.length !== 24) {
      gameAudio.playErrorBuzz();
      triggerBattleMessage(
        `⚠️ Tu mazo debe tener exactamente 24 dados equipados para guardarlo en un preajuste (actual: ${activeDieIds.length}/24).`,
        '#f59e0b'
      );
      return;
    }

    const presetName = deckPresets[presetIdx]?.name || `Preajuste #${presetIdx + 1}`;
    setDeckPresets((prev) =>
      prev.map((preset, idx) =>
        idx === presetIdx ? { ...preset, dieIds: activeDieIds } : preset
      )
    );
    setActiveDeckPresetIndex(presetIdx);
    gameAudio.playPowerupChime();
    triggerBattleMessage(
      `💾 ¡Preajuste #${presetIdx + 1} (${presetName}) actualizado en el Taller!`,
      '#38bdf8'
    );
  });

  const loadDeckFromPreset = useStableCallback((presetIdx: number) => {
    const preset = deckPresets[presetIdx];
    if (!preset || !preset.dieIds || preset.dieIds.length === 0) {
      gameAudio.playErrorBuzz();
      triggerBattleMessage(
        `⚠️ El Preajuste #${presetIdx + 1} está vacío. Configura tu mazo y pulsa "Guardar Preajuste".`,
        '#f59e0b'
      );
      return;
    }

    const liveDeck = playerDeckRef.current;
    const existingIds = new Set(preset.dieIds.filter((id) => liveDeck.some((d) => d.id === id)));
    let didAutoComplete = false;
    if (existingIds.size < 24) {
      const otherDice = liveDeck.filter((d) => !existingIds.has(d.id));
      for (const d of otherDice) {
        if (existingIds.size >= 24) break;
        existingIds.add(d.id);
        didAutoComplete = true;
      }
    }

    const presetSet = new Set(preset.dieIds);
    const matchesExactPreset =
      !didAutoComplete &&
      existingIds.size === presetSet.size &&
      preset.dieIds.every((id) => existingIds.has(id));

    const nextDeck = liveDeck.map((d) => ({
      ...d,
      enMazo: existingIds.has(d.id),
    }));
    setPlayerDeck(nextDeck);
    setActiveDeckPresetIndex(matchesExactPreset ? presetIdx : null);
    gameAudio.playConfirmSelect();
    triggerBattleMessage(
      matchesExactPreset
        ? `⚔️ ¡Preajuste #${presetIdx + 1} (${preset.name}) cargado al combate!`
        : `⚔️ ¡Preajuste #${presetIdx + 1} (${preset.name}) cargado y completado con dados de reserva!`,
      '#fbbf24'
    );
  });

  const fuseDice = useStableCallback((diceIds: string[], targetRarity: 'RARO' | 'EPICO' | 'LEGENDARIO') => {
    const uniqueSelectedIds = Array.from(new Set(diceIds));
    if (uniqueSelectedIds.length !== 3) return;
    const liveDeck = playerDeckRef.current;
    const selectedDice = liveDeck.filter((d) => uniqueSelectedIds.includes(d.id));
    if (selectedDice.length !== 3) return;

    if (selectedDice.some((d) => d.enMazo)) {
      gameAudio.playErrorBuzz();
      triggerBattleMessage(
        '⚠️ Solo puedes fusionar dados que estén en la Reserva (fuera del mazo).',
        '#ef4444'
      );
      return;
    }

    const expectedSourceRarityName =
      targetRarity === 'RARO'
        ? RARIDADES.NORMAL.name
        : targetRarity === 'EPICO'
        ? RARIDADES.RARO.name
        : RARIDADES.EPICO.name;

    if (selectedDice.some((d) => (d.rarity?.name || 'Normal') !== expectedSourceRarityName)) {
      gameAudio.playErrorBuzz();
      triggerBattleMessage(
        `⚠️ Para forjar un Dado ${targetRarity}, los 3 dados deben ser de rareza ${expectedSourceRarityName}.`,
        '#ef4444'
      );
      return;
    }

    const affectedPresetNumbers = deckPresets
      .map((preset, idx) =>
        preset.dieIds && preset.dieIds.some((id) => uniqueSelectedIds.includes(id)) ? idx + 1 : null
      )
      .filter((num): num is number => num !== null);

    const orbsToRecover: Orb[] = [];
    selectedDice.forEach((d) => {
      if (d.attachedOrbs && d.attachedOrbs.length > 0) {
        orbsToRecover.push(...d.attachedOrbs);
      }
    });

    const rarityObj = RARIDADES[targetRarity] || RARIDADES.RARO;
    const newFusedDie: DieData = createDieInstance(
      {
        name: `Dado ${rarityObj.name}`,
        rarity: rarityObj,
        level: 1,
        attachedOrbs: [],
        enMazo: false,
      },
      `d_fused_${targetRarity.toLowerCase()}`
    );

    if (orbsToRecover.length > 0) {
      setOrbBank((prev) => {
        const existingIds = new Set<string>(
          prev.map((o) => o.id).filter((id): id is string => Boolean(id))
        );
        const normalized = orbsToRecover.map((o) =>
          ensureUniqueOrbInSet(o, existingIds, 'o_fuse')
        );
        return [...prev, ...normalized];
      });
    }

    setPlayerDeck((prev) => {
      const stillPresent = prev.filter((d) => uniqueSelectedIds.includes(d.id));
      if (stillPresent.length !== 3) return prev;
      return [...prev.filter((d) => !uniqueSelectedIds.includes(d.id)), newFusedDie];
    });
    gameAudio.playVictoryFanfare();
    triggerHapticFeedback([40, 60, 40]);
    const orbsNote =
      orbsToRecover.length > 0 ? ` (+${orbsToRecover.length} orbe(s) devueltos al cofre)` : '';
    const presetsNote =
      affectedPresetNumbers.length > 0
        ? ` (Preajuste ${affectedPresetNumbers.map((n) => `#${n}`).join(', ')} requerirá autocompletado)`
        : '';
    const slotsCount = rarityObj.slots;
    const accentColor =
      targetRarity === 'LEGENDARIO'
        ? '#f59e0b'
        : targetRarity === 'EPICO'
        ? '#c084fc'
        : '#38bdf8';
    triggerBattleMessage(
      `✨ ¡FUSIÓN EXITOSA! 3 dados transmutados en: Dado ${rarityObj.name} (${slotsCount} ${
        slotsCount === 1 ? 'Ranura' : 'Ranuras'
      })${orbsNote}${presetsNote}`,
      accentColor
    );
  });

  // Espejo vivo de los recursos escalares de campaña para captura/restauración atómica sin cierres obsoletos
  const liveResourcesRef = useRef({
    playerGold,
    maxPlayerHp,
    playerLevel,
    playerExp,
    masterAtkBonus,
    masterStartingManaBonus,
    masterShieldChargeLevel,
    equippedSpells,
    forgeMasteryExp,
    forgeTotalAttempts,
    forgeTotalSuccesses,
    deckPresets,
    activeDeckPresetIndex,
    defeatedTournamentContenders,
    statsMinionsSummoned,
    statsTitansAwakened,
    campaign1LossCount,
    statsColiseumLosses,
  });
  liveResourcesRef.current = {
    playerGold,
    maxPlayerHp,
    playerLevel,
    playerExp,
    masterAtkBonus,
    masterStartingManaBonus,
    masterShieldChargeLevel,
    equippedSpells,
    forgeMasteryExp,
    forgeTotalAttempts,
    forgeTotalSuccesses,
    deckPresets,
    activeDeckPresetIndex,
    defeatedTournamentContenders,
    statsMinionsSummoned,
    statsTitansAwakened,
    campaign1LossCount,
    statsColiseumLosses,
  };

  /**
   * Construye la instantánea canónica de TODOS los recursos de campaña del jugador
   * desde una única fuente de verdad (reutilizada por el rollback de Torneos).
   */
  const captureCampaignResourcesSnapshot = useCallback((): TournamentRollbackSnapshot => {
    const live = liveResourcesRef.current;
    return {
      gold: live.playerGold,
      deck: structuredClone(playerDeckRef.current),
      orbs: structuredClone(orbBankRef.current),
      maxHp: live.maxPlayerHp,
      level: live.playerLevel,
      exp: live.playerExp,
      masterAtkBonus: live.masterAtkBonus,
      masterStartingManaBonus: live.masterStartingManaBonus,
      masterShieldChargeLevel: live.masterShieldChargeLevel,
      unlockedSpells: [...unlockedSpellsRef.current],
      maxSpellSlots: maxSpellSlotsRef.current,
      equippedSpells: [...live.equippedSpells],
      masterCustomization: structuredClone(masterCustomizationRef.current),
      forgeInventory: { ...forgeInventoryRef.current },
      forgeMasteryLevel: forgeMasteryLevelRef.current,
      forgeMasteryExp: live.forgeMasteryExp,
      forgeTotalAttempts: live.forgeTotalAttempts,
      forgeTotalSuccesses: live.forgeTotalSuccesses,
      deckPresets: structuredClone(live.deckPresets),
      activeDeckPresetIndex: live.activeDeckPresetIndex,
      achievements: structuredClone(achievementsRef.current),
      tieredAchievements: structuredClone(tieredAchievementsRef.current),
      dailyContracts: structuredClone(dailyContractsRef.current),
      defeatedTournamentContenders: [...live.defeatedTournamentContenders],
      statsWon: statsWonRef.current,
      statsMinionsSummoned: live.statsMinionsSummoned,
      statsTitansAwakened: live.statsTitansAwakened,
      campaign1LossCount: live.campaign1LossCount,
      survivalHighScore: survivalHighScoreRef.current,
      survivalHighScoresByDifficulty: { ...survivalHighScoresByDifficultyRef.current },
      statsColiseumLosses: live.statsColiseumLosses,
      completedHouseTutorials: [...completedHouseTutorialsRef.current],
    };
  }, [achievementsRef, tieredAchievementsRef]);

  /**
   * Restaura todos los recursos de campaña desde una instantánea canónica
   * (normalizando IDs de inventario y resincronizando referencias y bloqueos de cobro).
   */
  const applyCampaignResourcesSnapshot = useCallback(
    (rawSnapshot: TournamentRollbackSnapshot): { campaign1LossCount: number } => {
      const normalizedSnap = normalizeTournamentSnapshotIds(rawSnapshot) || rawSnapshot;
      const live = liveResourcesRef.current;

      const restoredDeck = structuredClone(normalizedSnap.deck);
      const restoredOrbs = structuredClone(normalizedSnap.orbs);
      const restoredMasterCustom = normalizedSnap.masterCustomization
        ? structuredClone(normalizedSnap.masterCustomization)
        : masterCustomizationRef.current;
      const restoredPresets = Array.isArray(normalizedSnap.deckPresets)
        ? structuredClone(normalizedSnap.deckPresets)
        : live.deckPresets;
      const restoredForgeInv = { ...normalizedSnap.forgeInventory };
      const restoredAchievements = structuredClone(normalizedSnap.achievements);
      const restoredTiered = structuredClone(normalizedSnap.tieredAchievements);
      const restoredContracts = structuredClone(normalizedSnap.dailyContracts || []);
      const restoredContenders = [...(normalizedSnap.defeatedTournamentContenders || [])];
      const restoredUnlockedSpells = Array.isArray(normalizedSnap.unlockedSpells)
        ? [...normalizedSnap.unlockedSpells]
        : unlockedSpellsRef.current;
      const restoredEquippedSpells = Array.isArray(normalizedSnap.equippedSpells)
        ? [...normalizedSnap.equippedSpells]
        : live.equippedSpells;

      setPlayerGold(normalizedSnap.gold);
      setPlayerDeck(restoredDeck);
      setOrbBank(restoredOrbs);
      setMaxPlayerHp(normalizedSnap.maxHp);
      setPlayerLevel(normalizedSnap.level);
      setPlayerExp(normalizedSnap.exp);
      setMasterAtkBonus(normalizedSnap.masterAtkBonus ?? live.masterAtkBonus);
      setMasterStartingManaBonus(
        normalizedSnap.masterStartingManaBonus ?? live.masterStartingManaBonus
      );
      setMasterShieldChargeLevel(
        normalizedSnap.masterShieldChargeLevel ?? live.masterShieldChargeLevel
      );
      unlockedSpellsRef.current = restoredUnlockedSpells;
      setUnlockedSpells(restoredUnlockedSpells);
      if (normalizedSnap.maxSpellSlots !== undefined) {
        maxSpellSlotsRef.current = normalizedSnap.maxSpellSlots;
        setMaxSpellSlots(normalizedSnap.maxSpellSlots);
      }
      setEquippedSpells(restoredEquippedSpells);
      masterCustomizationRef.current = restoredMasterCustom;
      setMasterCustomization(restoredMasterCustom);
      setPendingLevelUpQueue([]);
      setLevelUpChoiceModal(null);
      forgeInventoryRef.current = restoredForgeInv;
      setForgeInventory(restoredForgeInv);
      if (normalizedSnap.forgeMasteryLevel !== undefined) {
        forgeMasteryLevelRef.current = normalizedSnap.forgeMasteryLevel;
        setForgeMasteryLevel(normalizedSnap.forgeMasteryLevel);
      }
      if (normalizedSnap.forgeMasteryExp !== undefined) {
        setForgeMasteryExp(normalizedSnap.forgeMasteryExp);
      }
      if (normalizedSnap.forgeTotalAttempts !== undefined) {
        setForgeTotalAttempts(normalizedSnap.forgeTotalAttempts);
      }
      if (normalizedSnap.forgeTotalSuccesses !== undefined) {
        setForgeTotalSuccesses(normalizedSnap.forgeTotalSuccesses);
      }
      setDeckPresets(restoredPresets);
      if (normalizedSnap.activeDeckPresetIndex !== undefined) {
        setActiveDeckPresetIndex(normalizedSnap.activeDeckPresetIndex);
      }
      clearPendingAchievementToasts?.();
      setAchievementsInternal(restoredAchievements);
      tieredAchievementsRef.current = restoredTiered;
      setTieredAchievementsInternal(restoredTiered);
      dailyContractsRef.current = restoredContracts;
      setDailyContractsInternal(restoredContracts);
      setDefeatedTournamentContenders(restoredContenders);
      statsWonRef.current = normalizedSnap.statsWon;
      setStatsWon(normalizedSnap.statsWon);
      setStatsMinionsSummoned(normalizedSnap.statsMinionsSummoned);
      setStatsTitansAwakened(normalizedSnap.statsTitansAwakened);
      setCampaign1LossCount(normalizedSnap.campaign1LossCount);
      if (normalizedSnap.survivalHighScore !== undefined) {
        survivalHighScoreRef.current = normalizedSnap.survivalHighScore;
        setSurvivalHighScore(normalizedSnap.survivalHighScore);
      }
      if (normalizedSnap.survivalHighScoresByDifficulty) {
        const restoredDiffScores = { ...normalizedSnap.survivalHighScoresByDifficulty };
        survivalHighScoresByDifficultyRef.current = restoredDiffScores;
        setSurvivalHighScoresByDifficulty(restoredDiffScores);
      }
      if (normalizedSnap.statsColiseumLosses !== undefined) {
        setStatsColiseumLosses(normalizedSnap.statsColiseumLosses);
      }
      if (Array.isArray(normalizedSnap.completedHouseTutorials)) {
        completedHouseTutorialsRef.current = [...normalizedSnap.completedHouseTutorials];
        setCompletedHouseTutorials([...normalizedSnap.completedHouseTutorials]);
      }

      claimingTrophyIdsRef.current.clear();
      restoredAchievements.forEach((a: Achievement) => {
        if (a.isClaimed) {
          claimingTrophyIdsRef.current.add(a.id);
        }
      });
      claimingTierKeysRef.current.clear();
      restoredTiered.forEach((ta: AchievementProgression) => {
        ta.claimedLevels.forEach((lvl) => {
          claimingTierKeysRef.current.add(`${ta.id}:${lvl}`);
        });
      });

      return { campaign1LossCount: normalizedSnap.campaign1LossCount };
    },
    [
      claimingTierKeysRef,
      claimingTrophyIdsRef,
      setAchievementsInternal,
      setLevelUpChoiceModal,
      setOrbBank,
      setPendingLevelUpQueue,
      clearPendingAchievementToasts,
      setPlayerDeck,
      setTieredAchievementsInternal,
      tieredAchievementsRef,
    ]
  );

  const captureTournamentSnapshot = useCallback(
    (campIdx?: number): TournamentRollbackSnapshot => {
      const targetCampIdx = campIdx !== undefined ? campIdx : activeCampaignIndexRef.current;
      const snapshot = captureCampaignResourcesSnapshot();
      setTournamentSavedSnapshot(snapshot);
      campaignsProgressRef.current = {
        ...campaignsProgressRef.current,
        [targetCampIdx]: {
          ...campaignsProgressRef.current[targetCampIdx],
          tournamentSavedSnapshot: snapshot,
        },
      };
      setCampaignsProgress((prev) => ({
        ...prev,
        [targetCampIdx]: {
          ...prev[targetCampIdx],
          tournamentSavedSnapshot: snapshot,
        },
      }));
      return snapshot;
    },
    [captureCampaignResourcesSnapshot, setTournamentSavedSnapshot]
  );

  const clearTournamentSnapshot = useCallback(
    (campIdx?: number, options?: { resetRound?: boolean }) => {
      const targetCampIdx = campIdx !== undefined ? campIdx : activeCampaignIndexRef.current;
      setTournamentSavedSnapshot(null);
      campaignsProgressRef.current = {
        ...campaignsProgressRef.current,
        [targetCampIdx]: {
          ...campaignsProgressRef.current[targetCampIdx],
          ...(options?.resetRound ? { round: 1 as const } : {}),
          tournamentSavedSnapshot: null,
        },
      };
      setCampaignsProgress((prev) => ({
        ...prev,
        [targetCampIdx]: {
          ...prev[targetCampIdx],
          ...(options?.resetRound ? { round: 1 as const } : {}),
          tournamentSavedSnapshot: null,
        },
      }));
    },
    [setTournamentSavedSnapshot]
  );

  const restoreTournamentSnapshot = useCallback(
    (campIdx?: number): { restored: boolean; campaign1LossCount: number } => {
      const targetCampIdx = campIdx !== undefined ? campIdx : activeCampaignIndexRef.current;
      const activeSnapshot =
        tournamentSavedSnapshotRef.current ||
        campaignsProgressRef.current[targetCampIdx]?.tournamentSavedSnapshot ||
        null;
      if (!activeSnapshot) {
        return {
          restored: false,
          campaign1LossCount: liveResourcesRef.current.campaign1LossCount,
        };
      }
      const result = applyCampaignResourcesSnapshot(activeSnapshot);
      clearTournamentSnapshot(targetCampIdx, { resetRound: true });
      return {
        restored: true,
        campaign1LossCount: result.campaign1LossCount,
      };
    },
    [applyCampaignResourcesSnapshot, clearTournamentSnapshot]
  );

  const computeIsSaveBlockedByTournament = useCallback((): boolean => {
    const liveSnap = getLiveCombatSnapshot();
    const liveJustCrowned = liveSnap.justCrownedChampion;
    const liveUnresolved = Boolean(
      campaignPhase === 'TOURNAMENT' &&
        !liveJustCrowned &&
        (tournamentRound > 1 || Boolean(tournamentSavedSnapshot))
    );
    return Boolean(
      liveUnresolved ||
        (campaignPhase === 'TOURNAMENT' &&
          currentScreenRef.current === 'COMBAT' &&
          !liveJustCrowned &&
          Boolean(liveSnap.activeTournamentContender) &&
          !liveSnap.isSurvivalMode &&
          !liveSnap.isGladiatorDuelMode &&
          !liveSnap.activeHouseTutorial &&
          !liveSnap.activeAlleyOpponent)
    );
  }, [
    campaignPhase,
    currentScreenRef,
    getLiveCombatSnapshot,
    tournamentRound,
    tournamentSavedSnapshot,
  ]);

  const saveProgress = useStableCallback((scopeOrBlocked?: SaveModalScope | boolean) => {
    const resolvedScope: SaveModalScope =
      scopeOrBlocked === 'STORY' || scopeOrBlocked === 'CAMPAIGN' || scopeOrBlocked === 'CHOOSE'
        ? scopeOrBlocked
        : 'CAMPAIGN';

    if (resolvedScope === 'CAMPAIGN') {
      const isBlocked =
        typeof scopeOrBlocked === 'boolean'
          ? scopeOrBlocked
          : computeIsSaveBlockedByTournament();
      if (isBlocked) {
        triggerBattleMessage(
          '¡TORNEO EN CURSO! No puedes guardar la Campaña hasta finalizar la Gran Final.',
          '#ef4444'
        );
        gameAudio.playErrorBuzz();
        return;
      }
    }

    setSaveModalScope(resolvedScope);
    setShowSaveConfirmModal(true);
    gameAudio.playCrispClick();
  });

  const executeSaveGame = useStableCallback(async (explicitScope?: 'CAMPAIGN' | 'STORY') => {
    if (isSavingGameRef.current) return;
    const targetScope: 'CAMPAIGN' | 'STORY' =
      explicitScope || (saveModalScope === 'STORY' ? 'STORY' : 'CAMPAIGN');

    if (targetScope === 'CAMPAIGN' && computeIsSaveBlockedByTournament()) {
      setShowSaveConfirmModal(false);
      triggerBattleMessage(
        '¡TORNEO EN CURSO! No puedes guardar la Campaña hasta finalizar la Gran Final.',
        '#ef4444'
      );
      gameAudio.playErrorBuzz();
      return;
    }

    isSavingGameRef.current = true;
    loadProgressEpochRef.current += 1;
    try {
      const liveSnap = getLiveCombatSnapshot();
      const liveUnits = unitsRef.current.length > 0 ? unitsRef.current : liveSnap.units;
      const liveFichas = liveSnap.fichas;
      const liveIsSurvival = liveSnap.isSurvivalMode;
      const liveSurvivalWave = liveSnap.survivalWave;
      const liveSurvivalDifficulty = liveSnap.survivalDifficulty;

      const evaluateAchievementsForSave = (
        progressSnapshot: Record<number, CampaignProgressData>
      ) => {
        const evaluatedClassic = evaluateClassicAchievements(achievements, {
          completedHouseTutorialsCount: completedHouseTutorials.length,
          defeatedAlleyOpponentsCount: defeatedAlleyOpponents.length,
          campaignsProgress: progressSnapshot,
          playerDeck,
          maxSpellSlots,
          unlockedSpells,
          survivalHighScore,
          survivalWave: liveSurvivalWave,
          isSurvivalMode: liveIsSurvival,
          orbBank,
          masterOrbs: masterCustomization.attachedOrbs || [],
          forgeInventory,
          manaJ1: manaRef.current.J1,
          myMinionsCount: liveUnits.filter((u) => u.dueño === 1 && !u.esMaestra).length,
          totalBankedCount: Object.values(liveFichas.J1).reduce((acc, c) => acc + c, 0),
          isTutorialBattleActive: isTutorialBattleActiveRef.current,
        });
        const evaluatedTiered = isTutorialBattleActiveRef.current
          ? tieredAchievements
          : evaluateTieredAchievements(tieredAchievements, {
              statsWon,
              survivalHighScore,
              survivalHighScoresByDifficulty,
              survivalWave: liveSurvivalWave,
              isSurvivalMode: liveIsSurvival,
              survivalDifficulty: liveIsSurvival
                ? liveSurvivalDifficulty
                : lastPlayedSurvivalDifficultyRef.current,
              campaignsProgress: progressSnapshot,
              unlockedSpells,
              maxSpellSlots,
              playerDeck,
              forgeMasteryLevel,
            });
        return syncMutualAchievementClaims(evaluatedClassic, evaluatedTiered);
      };

      const sharedProfile: SharedPlayerProfileState = {
        playerName,
        playerGold,
        playerDeck,
        orbBank,
        unlockedSpells,
        maxSpellSlots,
        equippedSpells:
          tutorialSavedEquippedSpellsRef.current !== null
            ? tutorialSavedEquippedSpellsRef.current
            : equippedSpells,
        survivalHighScore,
        survivalHighScoresByDifficulty,
        statsWon,
        statsColiseumLosses,
        statsMinionsSummoned,
        statsTitansAwakened,
        playerExp,
        playerLevel,
        maxPlayerHp,
        masterAtkBonus,
        masterStartingManaBonus,
        masterShieldChargeLevel,
        forgeInventory,
        forgeMasteryLevel,
        forgeMasteryExp,
        forgeTotalAttempts,
        forgeTotalSuccesses,
        masterCustomization,
        completedHouseTutorials,
        deckPresets,
        activeDeckPresetIndex,
        dailyContracts,
        dailyContractsDate: getTodayDateKey(),
      };

      if (targetScope === 'STORY') {
        const isCampaignTournamentActive = computeIsSaveBlockedByTournament();
        const { nextClassic, nextTiered } = evaluateAchievementsForSave(
          campaignsProgressRef.current
        );

        const success = await saveStoryModeSaveToStorage({
          storyProgress: storyProgressRef.current,
          sharedProfile,
          achievements: nextClassic,
          tieredAchievements: nextTiered,
          saveSharedProfile: !isCampaignTournamentActive,
        });

        if (!isAppMountedRef.current) return;

        if (success) {
          if (!isCampaignTournamentActive) {
            setAchievements(nextClassic);
            setTieredAchievements(nextTiered);
          }
          hasIndexedDbSaveRef.current = true;
          setHasSavedGame(true);
          setShowSaveConfirmModal(false);
          gameAudio.playPowerupChime();
          triggerBattleMessage(
            isCampaignTournamentActive
              ? '📖 ¡Avance del Modo Historia guardado individualmente! (El perfil compartido se guardará al terminar tu Torneo de Campaña.)'
              : '📖 ¡Guardado del Modo Historia y perfil de jugador actualizado!',
            '#fbbf24'
          );
        } else {
          throw new Error('Story save error');
        }
        return;
      }

      const syncedProgress: Record<number, CampaignProgressData> = { ...campaignsProgress };
      [0, 1, 2, 3].forEach((idx) => {
        if (syncedProgress[idx] && campaignRngRef.current[idx]) {
          syncedProgress[idx] = {
            ...syncedProgress[idx],
            rngState: { ...campaignRngRef.current[idx] },
          };
        }
      });

      const safeActiveCampaignIndex = unlockedCampaignsRef.current.includes(activeCampaignIndex)
        ? activeCampaignIndex
        : unlockedCampaignsRef.current[0] ?? 0;

      const updatedCampaignsProgress = {
        ...syncedProgress,
        [safeActiveCampaignIndex]: {
          status: (campaignsProgress[safeActiveCampaignIndex]?.completed
            ? 'FINALIZADA'
            : 'PAUSADA') as CampaignExecutionStatus,
          phase: campaignPhase,
          fight: alleyCurrentFight,
          defeated: defeatedAlleyOpponents,
          round: liveSnap.justCrownedChampion ? 1 : tournamentRound,
          completed: campaignsProgress[safeActiveCampaignIndex]?.completed || false,
          completionsCount: campaignsProgress[safeActiveCampaignIndex]?.completionsCount || 0,
          claimedReward: campaignsProgress[safeActiveCampaignIndex]?.claimedReward || false,
          campaignLosses: campaignsProgress[safeActiveCampaignIndex]?.campaignLosses || 0,
          tournamentSavedSnapshot:
            campaignsProgress[safeActiveCampaignIndex]?.tournamentSavedSnapshot ??
            tournamentSavedSnapshot ??
            null,
          rngState: campaignRngRef.current[safeActiveCampaignIndex]
            ? { ...campaignRngRef.current[safeActiveCampaignIndex] }
            : campaignsProgress[safeActiveCampaignIndex]?.rngState || {
                seed: 849201,
                rollCount: 0,
                luckModifier: 1.0,
              },
        },
      };

      const { nextClassic, nextTiered } = evaluateAchievementsForSave(updatedCampaignsProgress);

      const success = await savePlayerProgressToStorage(
        {
          ...sharedProfile,
          activeCampaignIndex: safeActiveCampaignIndex,
          unlockedCampaigns,
          campaignsProgress: updatedCampaignsProgress,
          campaignPhase,
          alleyCurrentFight,
          defeatedAlleyOpponents,
          campaign1LossCount,
          statsCampaignLosses,
          tournamentRound,
          defeatedTournamentContenders,
        },
        nextClassic,
        nextTiered
      );

      if (!isAppMountedRef.current) return;

      if (success) {
        // Confirmar logros y progreso de Campaña únicamente después de persistir en disco con éxito.
        setAchievements(nextClassic);
        setTieredAchievements(nextTiered);

        hasIndexedDbSaveRef.current = true;
        setCampaignsProgress(updatedCampaignsProgress);
        setHasSavedGame(true);
        setShowSaveConfirmModal(false);
        gameAudio.playPowerupChime();
        triggerBattleMessage('⚔️ ¡Guardado de Campaña y perfil de jugador actualizado!', '#10b981');
      } else {
        throw new Error('Save error');
      }
    } catch (e) {
      if (!isAppMountedRef.current) return;
      setShowSaveConfirmModal(false);
      gameAudio.playErrorBuzz();
      triggerBattleMessage(
        'No se pudo guardar la partida (almacenamiento lleno o bloqueado).',
        '#ef4444'
      );
    } finally {
      isSavingGameRef.current = false;
    }
  });

  const loadSavedProgress = useStableCallback(async (options?: { targetScreen?: 'CAMPAIGN_HUB' | 'TITLE' }) => {
    const requestEpoch = ++loadProgressEpochRef.current;
    try {
      const targetScreen = options?.targetScreen ?? 'CAMPAIGN_HUB';
      const data = await loadPlayerProgressFromStorageAsync();
      const storySave = await loadStoryModeSaveFromStorageAsync({
        fallbackPlayerName: data?.playerName,
        legacyEmbeddedStory: data?.storyProgress,
      });
      if (!isAppMountedRef.current || requestEpoch !== loadProgressEpochRef.current) {
        return;
      }
      if (targetScreen === 'TITLE' && currentScreenRef.current !== 'TITLE') {
        return;
      }
      if (data || storySave) {
        setStoryProgress(
          storySave ? storySave.storyProgress : createInitialStoryProgressState()
        );
      }
      if (data) {
        hasIndexedDbSaveRef.current = true;
        setHasSavedGame(true);
        if (data.playerName) setPlayerName(data.playerName);
        if (data.playerGold !== undefined) setPlayerGold(data.playerGold);

        const rawLoadedPresets =
          Array.isArray(data.deckPresets) && data.deckPresets.length > 0
            ? data.deckPresets
            : createDefaultDeckPresets();
        const normalizedInventory = normalizePlayerInventoryIds({
          playerDeck: Array.isArray(data.playerDeck) ? data.playerDeck : playerDeckRef.current,
          orbBank: Array.isArray(data.orbBank) ? data.orbBank : [],
          masterCustomization: data.masterCustomization,
          deckPresets: rawLoadedPresets,
        });

        if (Array.isArray(data.playerDeck)) {
          setPlayerDeck(normalizedInventory.playerDeck);
        }
        setOrbBank(normalizedInventory.orbBank);
        setFichas({
          J1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
          J2: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
        });
        if (data.unlockedSpells) setUnlockedSpells(data.unlockedSpells);
        if (data.maxSpellSlots) setMaxSpellSlots(data.maxSpellSlots);
        if (data.equippedSpells) setEquippedSpells(data.equippedSpells);
        const loadedUnlockedCampaigns =
          Array.isArray(data.unlockedCampaigns) && data.unlockedCampaigns.length > 0
            ? data.unlockedCampaigns
            : [0];
        const rawLoadedCampIdx =
          data.activeCampaignIndex !== undefined ? data.activeCampaignIndex : 0;
        const loadedCampIdx = loadedUnlockedCampaigns.includes(rawLoadedCampIdx)
          ? rawLoadedCampIdx
          : loadedUnlockedCampaigns[0] ?? 0;
        setActiveCampaignIndex(loadedCampIdx);
        setSelectedCampaignIndex(loadedCampIdx);
        setUnlockedCampaigns(loadedUnlockedCampaigns);
        const loadedProgress = data.campaignsProgress;
        if (loadedProgress) {
          setCampaignsProgress(loadedProgress);
          const freshRng = createInitialCampaignRng();
          [0, 1, 2, 3].forEach((idx) => {
            const rngState = loadedProgress[idx]?.rngState;
            campaignRngRef.current[idx] = rngState ? { ...rngState } : freshRng[idx];
          });
        } else {
          const fallbackProgress = createInitialCampaignsProgress(false);
          setCampaignsProgress(fallbackProgress);
          campaignRngRef.current = createInitialCampaignRng();
        }
        const activeCampSlot = loadedProgress?.[loadedCampIdx];
        const resolvedPhase = activeCampSlot?.phase || data.campaignPhase || 'ALLEY';
        const resolvedFight = activeCampSlot?.fight ?? data.alleyCurrentFight ?? 1;
        const resolvedDefeated = activeCampSlot?.defeated || data.defeatedAlleyOpponents || [];
        const resolvedRound = (activeCampSlot?.round ?? data.tournamentRound ?? 1) as 1 | 2 | 3;
        setCampaignPhase(resolvedPhase);
        setAlleyCurrentFight(resolvedFight);
        setDefeatedAlleyOpponents(resolvedDefeated);
        setSurvivalHighScore(data.survivalHighScore ?? 0);
        const loadedScoresByDiff: Record<ColiseumDifficulty, number> = {
          NORMAL: data.survivalHighScoresByDifficulty?.NORMAL || 0,
          HEROICO: data.survivalHighScoresByDifficulty?.HEROICO || 0,
          PESADILLA: data.survivalHighScoresByDifficulty?.PESADILLA || 0,
        };
        survivalHighScoresByDifficultyRef.current = loadedScoresByDiff;
        setSurvivalHighScoresByDifficulty(loadedScoresByDiff);
        setCampaign1LossCount(data.campaign1LossCount ?? 0);
        setStatsWon(data.statsWon ?? 0);
        setStatsCampaignLosses(data.statsCampaignLosses ?? data.statsLost ?? 0);
        setStatsColiseumLosses(data.statsColiseumLosses ?? 0);
        setStatsMinionsSummoned(data.statsMinionsSummoned ?? 0);
        setStatsTitansAwakened(data.statsTitansAwakened ?? 0);
        setPendingLevelUpQueue([]);
        setLevelUpChoiceModal(null);
        setPlayerExp(data.playerExp ?? 0);
        setPlayerLevel(data.playerLevel ?? 1);
        setMaxPlayerHp(data.maxPlayerHp ?? getConfig('masterMaxHp'));
        setMasterAtkBonus(data.masterAtkBonus ?? 0);
        setMasterStartingManaBonus(data.masterStartingManaBonus ?? 0);
        setMasterShieldChargeLevel(data.masterShieldChargeLevel ?? 0);
        setIsSurvivalMode(false);
        setIsGladiatorDuelMode(false);
        setGladiatorDuelRival(null);
        setTournamentSavedSnapshot(
          normalizeTournamentSnapshotIds(activeCampSlot?.tournamentSavedSnapshot)
        );
        setPendingTournamentContender(null);
        setTournamentRound(resolvedRound);
        if (data.defeatedTournamentContenders && Array.isArray(data.defeatedTournamentContenders)) {
          setDefeatedTournamentContenders(data.defeatedTournamentContenders);
        } else {
          setDefeatedTournamentContenders([]);
        }
        setForgeInventory({
          ...createInitialForgeInventory(),
          ...(data.forgeInventory || {}),
        });
        setForgeMasteryLevel(data.forgeMasteryLevel ?? 1);
        setForgeMasteryExp(data.forgeMasteryExp ?? 0);
        setForgeTotalAttempts(data.forgeTotalAttempts ?? 0);
        setForgeTotalSuccesses(data.forgeTotalSuccesses ?? 0);
        const loadedClaimedIds = Array.isArray(data.claimedAchievements)
          ? data.claimedAchievements
          : [];
        const loadedUnlockedIds = Array.isArray(data.unlockedAchievements)
          ? data.unlockedAchievements
          : [];
        const loadedTutorialsForUnlocks = Array.isArray(data.completedHouseTutorials)
          ? data.completedHouseTutorials
          : [];
        const loadedUntouchableWin =
          loadedClaimedIds.includes('ach_untouchable_king') ||
          loadedUnlockedIds.includes('ach_untouchable_king');

        const evaluatedLoadUnlocks = evaluateSovereignUnlocks({
          campaignsProgress: loadedProgress || campaignsProgressRef.current,
          completedHouseTutorialsCount: loadedTutorialsForUnlocks.length,
          statsTitansAwakened: data.statsTitansAwakened ?? 0,
          survivalHighScore: data.survivalHighScore ?? 0,
          survivalHighScoresByDifficulty: loadedScoresByDiff,
          unlockedSpellsCount: Array.isArray(data.unlockedSpells)
            ? data.unlockedSpells.length
            : unlockedSpells.length,
          hasUntouchableKingWin: loadedUntouchableWin,
          existingUnlockedTitles: Array.isArray(data.masterCustomization?.unlockedTitles)
            ? data.masterCustomization.unlockedTitles
            : [],
          existingUnlockedHalos: Array.isArray(data.masterCustomization?.unlockedHalos)
            ? data.masterCustomization.unlockedHalos
            : [],
        });

        const rawSavedTitle = data.masterCustomization?.title || '';
        const rawSavedHalo = data.masterCustomization?.avatarColor || '';
        const sanitizedTitle = evaluatedLoadUnlocks.unlockedTitles.includes(rawSavedTitle)
          ? rawSavedTitle
          : '';
        const sanitizedHalo = evaluatedLoadUnlocks.unlockedHalos.some(
          (h) => h.toLowerCase() === rawSavedHalo.toLowerCase()
        )
          ? rawSavedHalo
          : '';

        setMasterCustomization({
          title: sanitizedTitle,
          avatarColor: sanitizedHalo,
          attachedOrbs: normalizedInventory.masterCustomization.attachedOrbs,
          ...(Array.isArray(normalizedInventory.masterCustomization.orbSlots)
            ? { orbSlots: normalizedInventory.masterCustomization.orbSlots }
            : {}),
          unlockedTitles: evaluatedLoadUnlocks.unlockedTitles,
          unlockedHalos: evaluatedLoadUnlocks.unlockedHalos,
        });
        const loadedAchProgress =
          data.achievementProgress && typeof data.achievementProgress === 'object'
            ? data.achievementProgress
            : {};
        const loadedTutorials = loadedTutorialsForUnlocks;
        clearPendingAchievementToasts?.();
        setCompletedHouseTutorials(loadedTutorials);
        setAchievementsInternal((prev) =>
          prev.map((a) => {
            const isClaimed = loadedClaimedIds.includes(a.id);
            if (a.id === 'ach_all_tutorials') {
              return {
                ...a,
                isClaimed,
                progress: Math.min(12, loadedTutorials.length),
                isUnlocked: loadedTutorials.length >= 12 || isClaimed,
              };
            }
            const savedProg =
              typeof loadedAchProgress[a.id] === 'number' ? loadedAchProgress[a.id] : 0;
            const isUnlocked = isClaimed || loadedUnlockedIds.includes(a.id);
            const restoredProgress =
              isUnlocked && typeof a.maxProgress === 'number' && a.maxProgress > 0
                ? Math.max(savedProg, a.maxProgress)
                : savedProg;
            return {
              ...a,
              isClaimed,
              isUnlocked,
              progress: restoredProgress,
            };
          })
        );
        claimingTierKeysRef.current.clear();
        claimingTrophyIdsRef.current.clear();
        loadedClaimedIds.forEach((id) => claimingTrophyIdsRef.current.add(id));
        if (data.tieredAchievements && Array.isArray(data.tieredAchievements)) {
          const mergedTiered = mergeTieredAchievementsWithDefaults(data.tieredAchievements);
          tieredAchievementsRef.current = mergedTiered;
          setTieredAchievementsInternal(mergedTiered);
        } else {
          tieredAchievementsRef.current = INITIAL_TIERED_ACHIEVEMENTS;
          setTieredAchievementsInternal(INITIAL_TIERED_ACHIEVEMENTS);
        }
        const nextLoadedPresets = normalizedInventory.deckPresets;
        setDeckPresets(nextLoadedPresets);
        if (typeof data.activeDeckPresetIndex === 'number' && data.activeDeckPresetIndex >= 0) {
          const loadedDeck = Array.isArray(data.playerDeck)
            ? normalizedInventory.playerDeck
            : playerDeck;
          const candidatePreset = nextLoadedPresets[data.activeDeckPresetIndex];
          const activeIds = new Set(loadedDeck.filter((d) => d.enMazo).map((d) => d.id));
          const presetIds = candidatePreset?.dieIds || [];
          const presetSet = new Set(presetIds);
          const matchesPreset =
            presetIds.length > 0 &&
            presetSet.size === activeIds.size &&
            presetIds.every((id) => activeIds.has(id));
          setActiveDeckPresetIndex(matchesPreset ? data.activeDeckPresetIndex : null);
        } else {
          setActiveDeckPresetIndex(null);
        }
        const todayKey = getTodayDateKey();
        dailyContractsDateRef.current = todayKey;
        if (
          Array.isArray(data.dailyContracts) &&
          data.dailyContracts.length > 0 &&
          data.dailyContractsDate === todayKey
        ) {
          setDailyContractsInternal(
            sanitizeDailyContractsForCampaigns(
              data.dailyContracts,
              data.unlockedCampaigns || [0]
            )
          );
        } else {
          setDailyContractsInternal(
            getOrRotateDailyContracts(data.unlockedCampaigns || [0], data.playerLevel || 1, {
              persist: false,
              ignoreStorage: true,
            })
          );
        }

        if (targetScreen === 'CAMPAIGN_HUB') {
          setHasStartedAnyCampaign(true);
          setHasEnteredCampaignSession(true);
          gameAudio.playConfirmSelect();
          onNavigateScreen('CAMPAIGN_HUB');
        } else {
          onNavigateScreen(targetScreen);
        }
      } else if (storySave) {
        hasIndexedDbSaveRef.current = true;
        setHasSavedGame(true);
        if (storySave.playerName) setPlayerName(storySave.playerName);
        if (targetScreen === 'CAMPAIGN_HUB') {
          setHasStartedAnyCampaign(true);
          gameAudio.playConfirmSelect();
          onNavigateScreen('CAMPAIGN_HUB');
        } else {
          onNavigateScreen(targetScreen);
        }
      } else if (targetScreen === 'CAMPAIGN_HUB') {
        triggerBattleMessage('No se encontró ninguna partida guardada.', '#ef4444');
      } else if (targetScreen === 'TITLE') {
        setHasSavedGame(false);
        setHasStartedAnyCampaign(false);
        setHasEnteredCampaignSession(false);
      }
    } catch (e) {
      triggerBattleMessage('Error al cargar la partida guardada.', '#ef4444');
    }
  });

  return useMemo(
    () => ({
      forgeInventory,
      setForgeInventory,
      forgeInventoryRef,
      activeDeckPresetIndex,
      setActiveDeckPresetIndex,
      deckPresets,
      setDeckPresets,
      playerDeck,
      setPlayerDeck,
      playerDeckRef,
      orbBank,
      setOrbBank,
      orbBankRef,
      unlockedSpells,
      setUnlockedSpells,
      unlockedSpellsRef,
      maxSpellSlots,
      setMaxSpellSlots,
      maxSpellSlotsRef,
      equippedSpells,
      setEquippedSpells,
      forgeMasteryLevel,
      setForgeMasteryLevel,
      forgeMasteryLevelRef,
      forgeMasteryExp,
      setForgeMasteryExp,
      forgeTotalAttempts,
      setForgeTotalAttempts,
      forgeTotalSuccesses,
      setForgeTotalSuccesses,
      playerName,
      setPlayerName,
      playerGold,
      setPlayerGold,
      playerExp,
      setPlayerExp,
      playerLevel,
      setPlayerLevel,
      playerLevelRef,
      maxPlayerHp,
      setMaxPlayerHp,
      masterAtkBonus,
      setMasterAtkBonus,
      masterStartingManaBonus,
      setMasterStartingManaBonus,
      masterShieldChargeLevel,
      setMasterShieldChargeLevel,
      masterCustomization,
      setMasterCustomization,
      masterCustomizationRef,
      activeCampaignIndex,
      setActiveCampaignIndex,
      selectedCampaignIndex,
      setSelectedCampaignIndex,
      unlockedCampaigns,
      setUnlockedCampaigns,
      unlockedCampaignsRef,
      campaignsProgress,
      setCampaignsProgress,
      campaignsProgressRef,
      campaignRngRef,
      nextCampaignRandom,
      rollDieWithCampaignRng,
      syncCampaignRngToProgress,
      campaignPhase,
      setCampaignPhase,
      alleyCurrentFight,
      setAlleyCurrentFight,
      tournamentRound,
      setTournamentRound,
      defeatedAlleyOpponents,
      setDefeatedAlleyOpponents,
      defeatedAlleyOpponentsRef,
      defeatedTournamentContenders,
      setDefeatedTournamentContenders,
      campaign1LossCount,
      setCampaign1LossCount,
      tournamentSavedSnapshot,
      setTournamentSavedSnapshot,
      statsWon,
      setStatsWon,
      statsWonRef,
      statsCampaignLosses,
      setStatsCampaignLosses,
      statsColiseumLosses,
      setStatsColiseumLosses,
      statsMinionsSummoned,
      setStatsMinionsSummoned,
      statsTitansAwakened,
      setStatsTitansAwakened,
      survivalHighScore,
      setSurvivalHighScore,
      survivalHighScoreRef,
      survivalHighScoresByDifficulty,
      setSurvivalHighScoresByDifficulty,
      survivalHighScoresByDifficultyRef,
      completedHouseTutorials,
      setCompletedHouseTutorials,
      completedHouseTutorialsRef,
      storyProgress,
      setStoryProgress,
      storyProgressRef,
      recordStoryVictory,
      markStoryGuidanceSeen,
      resetStoryProgress,
      captureCampaignResourcesSnapshot,
      captureTournamentSnapshot,
      restoreTournamentSnapshot,
      clearTournamentSnapshot,
      dailyContracts,
      dailyContractsRef,
      dailyContractsDateRef,
      setDailyContracts,
      setDailyContractsInternal,
      syncDailyContractsForToday,
      levelUpChoiceModal,
      setLevelUpChoiceModal,
      pendingLevelUpQueue,
      setPendingLevelUpQueue,
      applyHeroExpAndComputeLevelUps,
      enqueueLevelUps,
      advanceLevelUpModal,
      hasStartedAnyCampaign,
      setHasStartedAnyCampaign,
      hasSavedGame,
      setHasSavedGame,
      hasEnteredCampaignSession,
      setHasEnteredCampaignSession,
      loadProgressEpochRef,
      checkHasActualSavedGame,
      showSaveConfirmModal,
      setShowSaveConfirmModal,
      saveModalScope,
      setSaveModalScope,
      saveCurrentDeckToPreset,
      loadDeckFromPreset,
      fuseDice,
      saveProgress,
      executeSaveGame,
      loadSavedProgress,
    }),
    [
      forgeInventory,
      activeDeckPresetIndex,
      deckPresets,
      playerDeck,
      setPlayerDeck,
      orbBank,
      setOrbBank,
      unlockedSpells,
      maxSpellSlots,
      equippedSpells,
      forgeMasteryLevel,
      forgeMasteryExp,
      forgeTotalAttempts,
      forgeTotalSuccesses,
      playerName,
      playerGold,
      playerExp,
      playerLevel,
      maxPlayerHp,
      masterAtkBonus,
      masterStartingManaBonus,
      masterShieldChargeLevel,
      masterCustomization,
      activeCampaignIndex,
      selectedCampaignIndex,
      unlockedCampaigns,
      campaignsProgress,
      nextCampaignRandom,
      rollDieWithCampaignRng,
      syncCampaignRngToProgress,
      campaignPhase,
      alleyCurrentFight,
      tournamentRound,
      defeatedAlleyOpponents,
      defeatedTournamentContenders,
      campaign1LossCount,
      tournamentSavedSnapshot,
      setTournamentSavedSnapshot,
      statsWon,
      statsCampaignLosses,
      statsColiseumLosses,
      statsMinionsSummoned,
      statsTitansAwakened,
      survivalHighScore,
      survivalHighScoresByDifficulty,
      completedHouseTutorials,
      storyProgress,
      setStoryProgress,
      recordStoryVictory,
      markStoryGuidanceSeen,
      resetStoryProgress,
      captureCampaignResourcesSnapshot,
      captureTournamentSnapshot,
      restoreTournamentSnapshot,
      clearTournamentSnapshot,
      dailyContracts,
      setDailyContracts,
      syncDailyContractsForToday,
      levelUpChoiceModal,
      setLevelUpChoiceModal,
      pendingLevelUpQueue,
      setPendingLevelUpQueue,
      applyHeroExpAndComputeLevelUps,
      enqueueLevelUps,
      advanceLevelUpModal,
      hasStartedAnyCampaign,
      hasSavedGame,
      hasEnteredCampaignSession,
      checkHasActualSavedGame,
      showSaveConfirmModal,
      saveModalScope,
      saveCurrentDeckToPreset,
      loadDeckFromPreset,
      fuseDice,
      saveProgress,
      executeSaveGame,
      loadSavedProgress,
    ]
  );
}
