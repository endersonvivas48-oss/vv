import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { gameAudio } from './utils';
import {
  AchievementProgression,
  BattleRewardModalData,
  ColiseumDifficulty,
  UnitData,
} from './types';
import { AlleyOpponent, TournamentContender } from './campaignData';
import { HouseTutorialLesson } from './houseTutorialsData';
import { Achievement } from './TrophyModal';
import { INITIAL_TIERED_ACHIEVEMENTS } from './AchievementsModal';
import { INITIAL_CLASSIC_ACHIEVEMENTS } from './classicAchievementsData';
import { CampaignProgressData } from './playerPersistenceStore';
import { useCampaignPersistence } from './useCampaignPersistence';
import { useUiNavigationCore } from './UiNavigationContext';
import { useBattleFeedbackActions } from './BattleFeedbackContext';
import { evaluateSovereignUnlocks } from './sovereignPassives';
import {
  MUTUAL_ACHIEVEMENT_LINKS,
  evaluateClassicAchievements,
  evaluateTieredAchievements,
  ClassicAchievementSnapshot,
  TieredAchievementSnapshot,
} from './achievementEvaluator';

export type TrophyCategory =
  | 'ALL'
  | 'CONTRACTS'
  | 'COMBAT'
  | 'CAMPAIGN'
  | 'FORGE'
  | 'SPELLS'
  | 'COLISEUM';

export interface LockedCampaignAlertModalData {
  campaignTitle: string;
  description: string;
  requirement: string;
  accentColor: string;
}

export interface AssignedSummaryData {
  name: string;
  hasEpic: boolean;
  hasLegendary: boolean;
  slots: number;
}

export interface VictoryAchievementModalData {
  campaignIndex: number;
  title: string;
  badge: string;
  goldReward: number;
  specialBonus: string;
}

export interface DeckIncompleteModalData {
  count: number;
  needed: number;
  destinationName: string;
}

export interface AchievementUnlockToastData {
  id: string;
  achievementId: string;
  kind: 'CLASSIC' | 'TIERED';
  icon: string;
  title: string;
  subtitle: string;
  rewardText?: string;
  accentColor: string;
}

export interface SovereignUnlockOverrides {
  campaignsProgress?: Record<number, CampaignProgressData>;
  completedHouseTutorialsCount?: number;
  statsTitansAwakened?: number;
  survivalHighScore?: number;
  survivalHighScoresByDifficulty?: Record<ColiseumDifficulty, number>;
  unlockedSpellsCount?: number;
  hasUntouchableKingWin?: boolean;
  hasGladiatorDuelWin?: boolean;
}

export interface CombatLiveSnapshot {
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
}

export interface CampaignCombatBridge {
  isTutorialBattleActiveRef: React.MutableRefObject<boolean>;
  tutorialSavedEquippedSpellsRef: React.MutableRefObject<string[] | null>;
  unitsRef: React.MutableRefObject<UnitData[]>;
  fichasRef: React.MutableRefObject<{ J1: Record<number, number>; J2: Record<number, number> }>;
  setFichas: React.Dispatch<
    React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  manaRef: React.MutableRefObject<{ J1: number; J2: number }>;
  isSurvivalModeRef: React.MutableRefObject<boolean>;
  setIsSurvivalMode: React.Dispatch<React.SetStateAction<boolean>>;
  survivalWaveRef: React.MutableRefObject<number>;
  survivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  lastPlayedSurvivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  setIsGladiatorDuelMode: React.Dispatch<React.SetStateAction<boolean>>;
  setGladiatorDuelRival: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  setPendingTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  getLiveCombatSnapshot: () => CombatLiveSnapshot;
}

const DEFAULT_COMBAT_LIVE_SNAPSHOT: CombatLiveSnapshot = {
  units: [],
  fichas: {
    J1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
    J2: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
  },
  isSurvivalMode: false,
  isGladiatorDuelMode: false,
  survivalWave: 1,
  survivalDifficulty: 'NORMAL',
  activeTournamentContender: null,
  activeAlleyOpponent: null,
  activeHouseTutorial: null,
  justCrownedChampion: false,
};

export interface CampaignPlayerReducerState {
  achievements: Achievement[];
  tieredAchievements: AchievementProgression[];
  lockedCampaignAlertModal: LockedCampaignAlertModalData | null;
  nameInput: string;
  assignedSummary: AssignedSummaryData | null;
  victoryAchievementModal: VictoryAchievementModalData | null;
  pendingRewardModal: BattleRewardModalData | null;
  lastVictoryGoldReward: number | null;
  lastVictoryExpReward: number | null;
  trophyCategory: TrophyCategory;
  deckIncompleteModal: DeckIncompleteModalData | null;
}

type CampaignPlayerAction = {
  type: 'SET_FIELD';
  key: keyof CampaignPlayerReducerState;
  value: CampaignPlayerReducerState[keyof CampaignPlayerReducerState];
};

function createInitialCampaignPlayerState(): CampaignPlayerReducerState {
  return {
    achievements: INITIAL_CLASSIC_ACHIEVEMENTS,
    tieredAchievements: INITIAL_TIERED_ACHIEVEMENTS,
    lockedCampaignAlertModal: null,
    nameInput: '',
    assignedSummary: null,
    victoryAchievementModal: null,
    pendingRewardModal: null,
    lastVictoryGoldReward: null,
    lastVictoryExpReward: null,
    trophyCategory: 'ALL',
    deckIncompleteModal: null,
  };
}

function campaignPlayerReducer(
  state: CampaignPlayerReducerState,
  action: CampaignPlayerAction
): CampaignPlayerReducerState {
  switch (action.type) {
    case 'SET_FIELD':
      if (Object.is(state[action.key], action.value)) {
        return state;
      }
      return {
        ...state,
        [action.key]: action.value,
      };
    default:
      return state;
  }
}

type PersistenceHookReturn = ReturnType<typeof useCampaignPersistence>;

export interface CampaignPlayerContextValue
  extends CampaignPlayerReducerState,
    PersistenceHookReturn {
  achievementsRef: React.MutableRefObject<Achievement[]>;
  tieredAchievementsRef: React.MutableRefObject<AchievementProgression[]>;
  claimingTierKeysRef: React.MutableRefObject<Set<string>>;
  claimingTrophyIdsRef: React.MutableRefObject<Set<string>>;
  registerCombatBridge: (
    bridge: CampaignCombatBridge | null,
    expectedPrev?: CampaignCombatBridge
  ) => void;
  setAchievements: React.Dispatch<React.SetStateAction<Achievement[]>>;
  setAchievementsInternal: React.Dispatch<React.SetStateAction<Achievement[]>>;
  setTieredAchievements: React.Dispatch<React.SetStateAction<AchievementProgression[]>>;
  setTieredAchievementsInternal: React.Dispatch<React.SetStateAction<AchievementProgression[]>>;
  setLockedCampaignAlertModal: React.Dispatch<
    React.SetStateAction<LockedCampaignAlertModalData | null>
  >;
  setNameInput: React.Dispatch<React.SetStateAction<string>>;
  setAssignedSummary: React.Dispatch<React.SetStateAction<AssignedSummaryData | null>>;
  setVictoryAchievementModal: React.Dispatch<
    React.SetStateAction<VictoryAchievementModalData | null>
  >;
  setPendingRewardModal: React.Dispatch<React.SetStateAction<BattleRewardModalData | null>>;
  setLastVictoryGoldReward: React.Dispatch<React.SetStateAction<number | null>>;
  setLastVictoryExpReward: React.Dispatch<React.SetStateAction<number | null>>;
  setTrophyCategory: React.Dispatch<React.SetStateAction<TrophyCategory>>;
  setDeckIncompleteModal: React.Dispatch<React.SetStateAction<DeckIncompleteModalData | null>>;
  restoreTutorialEquippedSpells: () => void;
  checkDeckComplete: (destinationName?: string) => boolean;
  syncSovereignUnlocksNow: (overrides?: SovereignUnlockOverrides) => void;
  syncAchievementsNow: (
    classicOverrides?: Partial<ClassicAchievementSnapshot>,
    tieredOverrides?: Partial<TieredAchievementSnapshot>
  ) => void;
  handleClaimTieredReward: (achId: string, levelNumber: number) => void;
  handleClaimTrophyReward: (achId: string) => void;
  pendingAchievementToasts: AchievementUnlockToastData[];
  dismissCurrentAchievementToast: () => void;
  clearPendingAchievementToasts: () => void;
}

const CampaignPlayerContext: React.Context<CampaignPlayerContextValue | null> =
  createContext<CampaignPlayerContextValue | null>(null);

export const CampaignPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentScreenRef, setCurrentScreen } = useUiNavigationCore();
  const { triggerBattleMessage, triggerHapticFeedback } = useBattleFeedbackActions();

  const [state, dispatch] = useReducer(
    campaignPlayerReducer,
    undefined,
    createInitialCampaignPlayerState
  );
  const stateRef = useRef<CampaignPlayerReducerState>(state);
  stateRef.current = state;

  const isAppMountedRef = useRef<boolean>(true);
  const unlockToastTimeoutRef = useRef<number | null>(null);
  useEffect(() => {
    isAppMountedRef.current = true;
    return () => {
      isAppMountedRef.current = false;
      if (unlockToastTimeoutRef.current !== null) {
        clearTimeout(unlockToastTimeoutRef.current);
        unlockToastTimeoutRef.current = null;
      }
    };
  }, []);

  const combatBridgeRef = useRef<CampaignCombatBridge | null>(null);
  const registerCombatBridge = useCallback(
    (bridge: CampaignCombatBridge | null, expectedPrev?: CampaignCombatBridge) => {
      if (bridge === null) {
        if (!expectedPrev || combatBridgeRef.current === expectedPrev) {
          combatBridgeRef.current = null;
        }
        return;
      }
      combatBridgeRef.current = bridge;
    },
    []
  );

  const makeSetter = useCallback(
    <K extends keyof CampaignPlayerReducerState>(
      key: K
    ): React.Dispatch<React.SetStateAction<CampaignPlayerReducerState[K]>> => {
      return (value) => {
        const prev = stateRef.current[key];
        const next =
          typeof value === 'function'
            ? (
                value as (
                  p: CampaignPlayerReducerState[K]
                ) => CampaignPlayerReducerState[K]
              )(prev)
            : value;
        if (Object.is(prev, next)) return;
        stateRef.current = { ...stateRef.current, [key]: next };
        dispatch({ type: 'SET_FIELD', key, value: next });
      };
    },
    []
  );

  const setAchievementsInternal = useMemo(() => makeSetter('achievements'), [makeSetter]);
  const setTieredAchievementsInternal = useMemo(
    () => makeSetter('tieredAchievements'),
    [makeSetter]
  );

  const [pendingAchievementToasts, setPendingAchievementToasts] = React.useState<
    AchievementUnlockToastData[]
  >([]);
  const pendingAchievementToastsRef = useRef<AchievementUnlockToastData[]>(
    pendingAchievementToasts
  );
  pendingAchievementToastsRef.current = pendingAchievementToasts;
  const unlockedCampaignsForToastsRef = useRef<number[]>([0]);

  const enqueueAchievementToasts = useCallback((items: AchievementUnlockToastData[]) => {
    if (!items || items.length === 0) return;
    setPendingAchievementToasts((prev) => {
      const existingIds = new Set(prev.map((item) => item.id));
      const fresh = items.filter((item) => !existingIds.has(item.id));
      if (fresh.length === 0) return prev;
      return [...prev, ...fresh];
    });
  }, []);

  const dismissCurrentAchievementToast = useCallback(() => {
    setPendingAchievementToasts((prev) => (prev.length > 0 ? prev.slice(1) : prev));
  }, []);

  const clearPendingAchievementToasts = useCallback(() => {
    setPendingAchievementToasts((prev) => (prev.length > 0 ? [] : prev));
  }, []);

  const setAchievements: React.Dispatch<React.SetStateAction<Achievement[]>> = useCallback(
    (action) => {
      const prev = stateRef.current.achievements;
      const rawNext = typeof action === 'function' ? action(prev) : action;
      const nextList = combatBridgeRef.current?.isTutorialBattleActiveRef.current
        ? rawNext.map((a) => {
            if (a.id === 'ach_all_tutorials') return a;
            const prevAch = prev.find((p) => p.id === a.id);
            return prevAch || a;
          })
        : rawNext;

      if (nextList === prev) return;

      const screenNow = currentScreenRef.current;
      if (screenNow !== 'TITLE' && screenNow !== 'SPLASH') {
        const newlyUnlocked: AchievementUnlockToastData[] = [];
        for (let i = 0; i < nextList.length; i++) {
          const nextAch = nextList[i];
          const prevAch = prev.find((p) => p.id === nextAch.id);
          if (nextAch.isUnlocked && !nextAch.isClaimed && !prevAch?.isUnlocked && !prevAch?.isClaimed) {
            newlyUnlocked.push({
              id: `classic:${nextAch.id}`,
              achievementId: nextAch.id,
              kind: 'CLASSIC',
              icon: nextAch.icon || '🏆',
              title: nextAch.name,
              subtitle: nextAch.desc || nextAch.description || '',
              rewardText: nextAch.rewardLabel,
              accentColor: '#fbbf24',
            });
          }
        }
        if (newlyUnlocked.length > 0) {
          enqueueAchievementToasts(newlyUnlocked);
        }
      }

      setAchievementsInternal(nextList);
    },
    [currentScreenRef, enqueueAchievementToasts, setAchievementsInternal]
  );

  const setTieredAchievements: React.Dispatch<React.SetStateAction<AchievementProgression[]>> =
    useCallback(
      (action) => {
        if (combatBridgeRef.current?.isTutorialBattleActiveRef.current) {
          return;
        }
        const prev = stateRef.current.tieredAchievements;
        const nextList = typeof action === 'function' ? action(prev) : action;
        if (nextList === prev) return;

        const screenNow = currentScreenRef.current;
        if (screenNow !== 'TITLE' && screenNow !== 'SPLASH') {
          const isForgeUnlockedNow = unlockedCampaignsForToastsRef.current.includes(3);
          const newlyUnlocked: AchievementUnlockToastData[] = [];
          for (let i = 0; i < nextList.length; i++) {
            const nextAch = nextList[i];
            if (!isForgeUnlockedNow && nextAch.category === 'FORJA') continue;
            const prevAch = prev.find((p) => p.id === nextAch.id);
            const prevLvl = prevAch?.unlockedLevel ?? 0;
            if (nextAch.unlockedLevel > prevLvl) {
              const tier = nextAch.tiers.find((t) => t.levelNumber === nextAch.unlockedLevel);
              const rewardText = tier
                ? isForgeUnlockedNow && tier.rewardMaterials
                  ? `+${tier.rewardGold} Oro • ${tier.rewardMaterials}`
                  : `+${tier.rewardGold} Oro`
                : undefined;
              newlyUnlocked.push({
                id: `tiered:${nextAch.id}:${nextAch.unlockedLevel}`,
                achievementId: nextAch.id,
                kind: 'TIERED',
                icon: tier?.badgeIcon || '🏅',
                title: `${nextAch.name} (${tier?.tierName || `Nv.${nextAch.unlockedLevel}`})`,
                subtitle: tier?.conditionDesc || nextAch.description,
                rewardText,
                accentColor: tier?.badgeColor || '#38bdf8',
              });
            }
          }
          if (newlyUnlocked.length > 0) {
            enqueueAchievementToasts(newlyUnlocked);
          }
        }

        setTieredAchievementsInternal(nextList);
      },
      [currentScreenRef, enqueueAchievementToasts, setTieredAchievementsInternal]
    );

  const achievementsRef = useRef<Achievement[]>(state.achievements);
  achievementsRef.current = state.achievements;
  const tieredAchievementsRef = useRef<AchievementProgression[]>(state.tieredAchievements);
  tieredAchievementsRef.current = state.tieredAchievements;
  const claimingTierKeysRef = useRef<Set<string>>(new Set());
  const claimingTrophyIdsRef = useRef<Set<string>>(new Set());

  // Proxies estables que leen siempre la instancia viva de combatBridgeRef
  const proxyIsTutorialBattleActiveRef = useMemo<React.MutableRefObject<boolean>>(
    () => ({
      get current() {
        return combatBridgeRef.current?.isTutorialBattleActiveRef.current ?? false;
      },
      set current(val: boolean) {
        if (combatBridgeRef.current) {
          combatBridgeRef.current.isTutorialBattleActiveRef.current = val;
        }
      },
    }),
    []
  );

  const proxyTutorialSavedEquippedSpellsRef = useMemo<React.MutableRefObject<string[] | null>>(
    () => ({
      get current() {
        return combatBridgeRef.current?.tutorialSavedEquippedSpellsRef.current ?? null;
      },
      set current(val: string[] | null) {
        if (combatBridgeRef.current) {
          combatBridgeRef.current.tutorialSavedEquippedSpellsRef.current = val;
        }
      },
    }),
    []
  );

  const proxyUnitsRef = useMemo<React.MutableRefObject<UnitData[]>>(
    () => ({
      get current() {
        return combatBridgeRef.current?.unitsRef.current ?? [];
      },
      set current(val: UnitData[]) {
        if (combatBridgeRef.current) {
          combatBridgeRef.current.unitsRef.current = val;
        }
      },
    }),
    []
  );

  const proxyManaRef = useMemo<React.MutableRefObject<{ J1: number; J2: number }>>(
    () => ({
      get current() {
        return combatBridgeRef.current?.manaRef.current ?? { J1: 0, J2: 0 };
      },
      set current(val: { J1: number; J2: number }) {
        if (combatBridgeRef.current) {
          combatBridgeRef.current.manaRef.current = val;
        }
      },
    }),
    []
  );

  const proxyLastPlayedSurvivalDifficultyRef = useMemo<
    React.MutableRefObject<ColiseumDifficulty>
  >(
    () => ({
      get current() {
        return combatBridgeRef.current?.lastPlayedSurvivalDifficultyRef.current ?? 'NORMAL';
      },
      set current(val: ColiseumDifficulty) {
        if (combatBridgeRef.current) {
          combatBridgeRef.current.lastPlayedSurvivalDifficultyRef.current = val;
        }
      },
    }),
    []
  );

  const setFichasViaBridge = useCallback<
    React.Dispatch<React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>>
  >((action) => {
    combatBridgeRef.current?.setFichas(action);
  }, []);

  const setIsSurvivalModeViaBridge = useCallback<React.Dispatch<React.SetStateAction<boolean>>>(
    (action) => {
      combatBridgeRef.current?.setIsSurvivalMode(action);
    },
    []
  );

  const setIsGladiatorDuelModeViaBridge = useCallback<
    React.Dispatch<React.SetStateAction<boolean>>
  >((action) => {
    combatBridgeRef.current?.setIsGladiatorDuelMode(action);
  }, []);

  const setGladiatorDuelRivalViaBridge = useCallback<
    React.Dispatch<React.SetStateAction<TournamentContender | null>>
  >((rival) => {
    combatBridgeRef.current?.setGladiatorDuelRival(rival);
  }, []);

  const setPendingTournamentContenderViaBridge = useCallback<
    React.Dispatch<React.SetStateAction<TournamentContender | null>>
  >((contender) => {
    combatBridgeRef.current?.setPendingTournamentContender(contender);
  }, []);

  const getLiveCombatSnapshot = useCallback((): CombatLiveSnapshot => {
    return combatBridgeRef.current?.getLiveCombatSnapshot() ?? DEFAULT_COMBAT_LIVE_SNAPSHOT;
  }, []);

  const onNavigateScreen = useCallback(
    (screen: 'CAMPAIGN_HUB' | 'TITLE') => setCurrentScreen(screen),
    [setCurrentScreen]
  );

  const persistence = useCampaignPersistence({
    isAppMountedRef,
    currentScreenRef,
    isTutorialBattleActiveRef: proxyIsTutorialBattleActiveRef,
    tutorialSavedEquippedSpellsRef: proxyTutorialSavedEquippedSpellsRef,
    achievements: state.achievements,
    achievementsRef,
    setAchievements,
    setAchievementsInternal,
    tieredAchievements: state.tieredAchievements,
    setTieredAchievements,
    setTieredAchievementsInternal,
    tieredAchievementsRef,
    clearPendingAchievementToasts,
    claimingTierKeysRef,
    claimingTrophyIdsRef,
    unitsRef: proxyUnitsRef,
    setFichas: setFichasViaBridge,
    manaRef: proxyManaRef,
    setIsSurvivalMode: setIsSurvivalModeViaBridge,
    lastPlayedSurvivalDifficultyRef: proxyLastPlayedSurvivalDifficultyRef,
    setIsGladiatorDuelMode: setIsGladiatorDuelModeViaBridge,
    setGladiatorDuelRival: setGladiatorDuelRivalViaBridge,
    setPendingTournamentContender: setPendingTournamentContenderViaBridge,
    triggerBattleMessage,
    triggerHapticFeedback,
    onNavigateScreen,
    getLiveCombatSnapshot,
  });

  const {
    setEquippedSpells,
    playerDeck,
    playerDeckRef,
    setForgeInventory,
    setPlayerGold,
    setMaxPlayerHp,
    masterCustomizationRef,
    setMasterCustomization,
    campaignsProgressRef,
    completedHouseTutorialsRef,
    statsTitansAwakened,
    survivalHighScoreRef,
    survivalHighScoresByDifficultyRef,
    unlockedSpellsRef,
    defeatedAlleyOpponentsRef,
    forgeInventoryRef,
    forgeMasteryLevelRef,
    maxSpellSlotsRef,
    orbBankRef,
    statsWonRef,
    unlockedCampaigns,
  } = persistence;
  unlockedCampaignsForToastsRef.current = unlockedCampaigns;

  const statsTitansAwakenedRef = useRef<number>(statsTitansAwakened);
  statsTitansAwakenedRef.current = statsTitansAwakened;

  const restoreTutorialEquippedSpells = useCallback(() => {
    const savedRef = combatBridgeRef.current?.tutorialSavedEquippedSpellsRef;
    if (savedRef && savedRef.current !== null) {
      const savedSpells = savedRef.current;
      savedRef.current = null;
      setEquippedSpells(savedSpells);
    }
  }, [setEquippedSpells]);

  const setDeckIncompleteModal = useMemo(
    () => makeSetter('deckIncompleteModal'),
    [makeSetter]
  );

  const checkDeckComplete = useCallback(
    (destinationName = 'combatir'): boolean => {
      const liveDeck = playerDeckRef.current.length > 0 ? playerDeckRef.current : playerDeck;
      const activeCount = liveDeck.filter((d) => d.enMazo).length;
      if (activeCount !== 24) {
        gameAudio.playErrorBuzz();
        setDeckIncompleteModal({
          count: activeCount,
          needed: 24 - activeCount,
          destinationName,
        });
        triggerBattleMessage(
          activeCount > 24
            ? `⚠️ ¡Exceso en el mazo! Llevas ${activeCount}/24 dados equipados.`
            : `⚠️ ¡Mazo incompleto! Llevas ${activeCount}/24 dados equipados.`,
          '#f59e0b'
        );
        return false;
      }
      return true;
    },
    [playerDeck, playerDeckRef, setDeckIncompleteModal, triggerBattleMessage]
  );

  const syncSovereignUnlocksNow = useCallback(
    (overrides?: SovereignUnlockOverrides) => {
      const currentCustom = masterCustomizationRef.current;
      const achUntouchable = achievementsRef.current.some(
        (a) => a.id === 'ach_untouchable_king' && (a.isUnlocked || a.isClaimed)
      );
      const res = evaluateSovereignUnlocks({
        campaignsProgress: overrides?.campaignsProgress ?? campaignsProgressRef.current,
        completedHouseTutorialsCount:
          overrides?.completedHouseTutorialsCount ?? completedHouseTutorialsRef.current.length,
        statsTitansAwakened: overrides?.statsTitansAwakened ?? statsTitansAwakenedRef.current,
        survivalHighScore: overrides?.survivalHighScore ?? survivalHighScoreRef.current,
        survivalHighScoresByDifficulty:
          overrides?.survivalHighScoresByDifficulty ?? survivalHighScoresByDifficultyRef.current,
        unlockedSpellsCount: overrides?.unlockedSpellsCount ?? unlockedSpellsRef.current.length,
        hasUntouchableKingWin: Boolean(overrides?.hasUntouchableKingWin || achUntouchable),
        hasGladiatorDuelWin: Boolean(overrides?.hasGladiatorDuelWin),
        existingUnlockedTitles: currentCustom.unlockedTitles || [],
        existingUnlockedHalos: currentCustom.unlockedHalos || [],
      });

      const prevTitles = currentCustom.unlockedTitles || [];
      const prevHalos = currentCustom.unlockedHalos || [];
      const sanitizedTitle =
        currentCustom.title && res.unlockedTitles.includes(currentCustom.title)
          ? currentCustom.title
          : '';
      const sanitizedHalo =
        currentCustom.avatarColor &&
        res.unlockedHalos.some((h) => h.toLowerCase() === currentCustom.avatarColor.toLowerCase())
          ? currentCustom.avatarColor
          : '';

      const listChanged =
        res.unlockedTitles.length !== prevTitles.length ||
        res.unlockedHalos.length !== prevHalos.length ||
        sanitizedTitle !== currentCustom.title ||
        sanitizedHalo !== currentCustom.avatarColor;

      if (!listChanged) return;

      const nextCustom = {
        ...currentCustom,
        title: sanitizedTitle,
        avatarColor: sanitizedHalo,
        unlockedTitles: res.unlockedTitles,
        unlockedHalos: res.unlockedHalos,
      };
      masterCustomizationRef.current = nextCustom;
      setMasterCustomization(nextCustom);

      if (res.newlyUnlockedTitles.length > 0 || res.newlyUnlockedHalos.length > 0) {
        const titleLabels = res.newlyUnlockedTitles.map((t) => `${t.icon} Título "${t.name}"`);
        const haloLabels = res.newlyUnlockedHalos.map((h) => `${h.icon} Aureola "${h.label}"`);
        const combined = [...titleLabels, ...haloLabels].join(' • ');
        if (unlockToastTimeoutRef.current !== null) {
          clearTimeout(unlockToastTimeoutRef.current);
        }
        unlockToastTimeoutRef.current = window.setTimeout(() => {
          unlockToastTimeoutRef.current = null;
          if (!isAppMountedRef.current) return;
          gameAudio.playPowerupChime();
          triggerBattleMessage(
            `👑 ¡NUEVO DESBLOQUEO EN FICHA MAESTRA! ${combined} (Equípalos en Menú > Ficha Maestra)`,
            '#fbbf24'
          );
        }, 900);
      }
    },
    [
      campaignsProgressRef,
      completedHouseTutorialsRef,
      masterCustomizationRef,
      setMasterCustomization,
      survivalHighScoreRef,
      survivalHighScoresByDifficultyRef,
      triggerBattleMessage,
      unlockedSpellsRef,
    ]
  );

  const syncAchievementsNow = useCallback(
    (
      classicOverrides?: Partial<ClassicAchievementSnapshot>,
      tieredOverrides?: Partial<TieredAchievementSnapshot>
    ) => {
      const bridge = combatBridgeRef.current;
      const liveUnits = bridge?.unitsRef.current ?? [];
      const liveMinionsCount = liveUnits.filter((u) => u.dueño === 1 && !u.esMaestra).length;
      const liveBankedJ1: Record<number, number> = bridge?.fichasRef.current.J1 ?? {
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
        6: 0,
      };
      const liveBankedCount: number = Object.values(liveBankedJ1).reduce<number>(
        (acc, c) => acc + (typeof c === 'number' ? c : 0),
        0
      );
      const liveIsSurvival = bridge?.isSurvivalModeRef.current ?? false;
      const liveTutorialActive = bridge?.isTutorialBattleActiveRef.current ?? false;

      const classicSnapshot: ClassicAchievementSnapshot = {
        completedHouseTutorialsCount: completedHouseTutorialsRef.current.length,
        defeatedAlleyOpponentsCount: defeatedAlleyOpponentsRef.current.length,
        campaignsProgress: campaignsProgressRef.current,
        playerDeck: playerDeckRef.current,
        maxSpellSlots: maxSpellSlotsRef.current,
        unlockedSpells: unlockedSpellsRef.current,
        survivalHighScore: survivalHighScoreRef.current,
        survivalWave: bridge?.survivalWaveRef.current ?? 1,
        isSurvivalMode: liveIsSurvival,
        orbBank: orbBankRef.current,
        masterOrbs: masterCustomizationRef.current.attachedOrbs || [],
        forgeInventory: forgeInventoryRef.current,
        manaJ1: bridge?.manaRef.current.J1 ?? 0,
        myMinionsCount: liveMinionsCount,
        totalBankedCount: liveBankedCount,
        isTutorialBattleActive: liveTutorialActive,
        ...classicOverrides,
      };

      const tieredSnapshot: TieredAchievementSnapshot = {
        statsWon: statsWonRef.current,
        survivalHighScore: survivalHighScoreRef.current,
        survivalHighScoresByDifficulty: survivalHighScoresByDifficultyRef.current,
        survivalWave: bridge?.survivalWaveRef.current ?? 1,
        isSurvivalMode: liveIsSurvival,
        survivalDifficulty: liveIsSurvival
          ? bridge?.survivalDifficultyRef.current ?? 'NORMAL'
          : bridge?.lastPlayedSurvivalDifficultyRef.current ?? 'NORMAL',
        campaignsProgress: campaignsProgressRef.current,
        unlockedSpells: unlockedSpellsRef.current,
        maxSpellSlots: maxSpellSlotsRef.current,
        playerDeck: playerDeckRef.current,
        forgeMasteryLevel: forgeMasteryLevelRef.current,
        ...tieredOverrides,
      };

      setAchievements((prev) => evaluateClassicAchievements(prev, classicSnapshot));
      if (!liveTutorialActive) {
        setTieredAchievements((prev) => evaluateTieredAchievements(prev, tieredSnapshot));
      }
    },
    [
      campaignsProgressRef,
      completedHouseTutorialsRef,
      defeatedAlleyOpponentsRef,
      forgeInventoryRef,
      forgeMasteryLevelRef,
      masterCustomizationRef,
      maxSpellSlotsRef,
      orbBankRef,
      playerDeckRef,
      setAchievements,
      setTieredAchievements,
      statsWonRef,
      survivalHighScoreRef,
      survivalHighScoresByDifficultyRef,
      unlockedSpellsRef,
    ]
  );

  const handleClaimTieredReward = useCallback(
    (achId: string, levelNumber: number) => {
      if (combatBridgeRef.current?.isTutorialBattleActiveRef.current) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage(
          '⚠️ Finaliza o sal de la lección tutorial antes de reclamar recompensas de logros.',
          '#f59e0b'
        );
        return;
      }
      const claimKey = `${achId}:${levelNumber}`;
      if (claimingTierKeysRef.current.has(claimKey)) return;

      const currentAch = tieredAchievementsRef.current.find((a) => a.id === achId);
      const targetTier = currentAch?.tiers.find((t) => t.levelNumber === levelNumber);
      if (
        !currentAch ||
        !targetTier ||
        currentAch.unlockedLevel < levelNumber ||
        currentAch.claimedLevels.includes(levelNumber)
      ) {
        return;
      }

      claimingTierKeysRef.current.add(claimKey);
      tieredAchievementsRef.current = tieredAchievementsRef.current.map((ach) =>
        ach.id === achId && !ach.claimedLevels.includes(levelNumber)
          ? { ...ach, claimedLevels: [...ach.claimedLevels, levelNumber] }
          : ach
      );

      const materialAwards = targetTier.materialAwards || {};
      if (Object.keys(materialAwards).length > 0) {
        setForgeInventory((prev) => {
          const next = { ...prev };
          Object.entries(materialAwards).forEach(([matId, qty]) => {
            next[matId] = (next[matId] || 0) + qty;
          });
          return next;
        });
      }

      setPlayerGold((g) => g + targetTier.rewardGold);

      setTieredAchievements((prev) =>
        prev.map((ach) => {
          if (ach.id !== achId) return ach;
          if (ach.claimedLevels.includes(levelNumber)) return ach;
          return { ...ach, claimedLevels: [...ach.claimedLevels, levelNumber] };
        })
      );

      const linkedClassicIds = Object.entries(MUTUAL_ACHIEVEMENT_LINKS)
        .filter(([, link]) => link.tieredId === achId && link.levelNumber === levelNumber)
        .map(([classicId]) => classicId);
      if (linkedClassicIds.length > 0) {
        linkedClassicIds.forEach((cid) => claimingTrophyIdsRef.current.add(cid));
        setAchievements((prev) =>
          prev.map((a) => (linkedClassicIds.includes(a.id) ? { ...a, isClaimed: true } : a))
        );
      }

      gameAudio.playVictoryFanfare();
      triggerBattleMessage(
        `🏆 ¡NIVEL ${targetTier.tierName.toUpperCase()} RECLAMADO! +${targetTier.rewardGold} ORO Y ${targetTier.rewardMaterials.toUpperCase()} AÑADIDOS A LA FORJA`,
        targetTier.badgeColor
      );
    },
    [setAchievements, setForgeInventory, setPlayerGold, setTieredAchievements, triggerBattleMessage]
  );

  const handleClaimTrophyReward = useCallback(
    (achId: string) => {
      if (combatBridgeRef.current?.isTutorialBattleActiveRef.current) {
        gameAudio.playErrorBuzz();
        triggerBattleMessage(
          '⚠️ Finaliza o sal de la lección tutorial antes de reclamar recompensas de logros.',
          '#f59e0b'
        );
        return;
      }
      if (claimingTrophyIdsRef.current.has(achId)) return;
      const target = achievementsRef.current.find((a) => a.id === achId);
      if (!target || !target.isUnlocked || target.isClaimed) return;

      const linkedTier = MUTUAL_ACHIEVEMENT_LINKS[achId];
      if (linkedTier) {
        const claimKey = `${linkedTier.tieredId}:${linkedTier.levelNumber}`;
        const advancedAch = tieredAchievementsRef.current.find(
          (ta) => ta.id === linkedTier.tieredId
        );
        if (
          claimingTierKeysRef.current.has(claimKey) ||
          (advancedAch && advancedAch.claimedLevels.includes(linkedTier.levelNumber))
        ) {
          gameAudio.playErrorBuzz();
          triggerBattleMessage(
            `⚠️ Este logro ya fue cobrado en la Sala de Logros Avanzados (Nivel ${linkedTier.levelNumber}). No se puede duplicar.`,
            '#ef4444'
          );
          return;
        }
        claimingTierKeysRef.current.add(claimKey);
        tieredAchievementsRef.current = tieredAchievementsRef.current.map((ta) =>
          ta.id === linkedTier.tieredId && !ta.claimedLevels.includes(linkedTier.levelNumber)
            ? { ...ta, claimedLevels: [...ta.claimedLevels, linkedTier.levelNumber] }
            : ta
        );
      }

      claimingTrophyIdsRef.current.add(achId);

      if (target.rewardType === 'GOLD') {
        setPlayerGold((g) => g + target.rewardAmount);
      } else if (target.rewardType === 'HP') {
        const goldPart = target.rewardGold ?? 0;
        if (goldPart > 0) {
          setPlayerGold((g) => g + goldPart);
        }
        setMaxPlayerHp((h) => h + target.rewardAmount);
      }

      setAchievements((prev) =>
        prev.map((a) => (a.id === achId ? { ...a, isClaimed: true } : a))
      );

      if (linkedTier) {
        setTieredAchievements((prev) =>
          prev.map((ta) => {
            if (ta.id !== linkedTier.tieredId) return ta;
            if (ta.claimedLevels.includes(linkedTier.levelNumber)) return ta;
            return { ...ta, claimedLevels: [...ta.claimedLevels, linkedTier.levelNumber] };
          })
        );
      }

      gameAudio.playPowerupChime();
      triggerBattleMessage(`🏆 ¡RECOMPENSA RECLAMADA: ${target.name}!`, '#fbbf24');
    },
    [setAchievements, setMaxPlayerHp, setPlayerGold, setTieredAchievements, triggerBattleMessage]
  );

  const uiSetters = useMemo(
    () => ({
      setLockedCampaignAlertModal: makeSetter('lockedCampaignAlertModal'),
      setNameInput: makeSetter('nameInput'),
      setAssignedSummary: makeSetter('assignedSummary'),
      setVictoryAchievementModal: makeSetter('victoryAchievementModal'),
      setPendingRewardModal: makeSetter('pendingRewardModal'),
      setLastVictoryGoldReward: makeSetter('lastVictoryGoldReward'),
      setLastVictoryExpReward: makeSetter('lastVictoryExpReward'),
      setTrophyCategory: makeSetter('trophyCategory'),
      setDeckIncompleteModal,
    }),
    [makeSetter, setDeckIncompleteModal]
  );

  const value = useMemo<CampaignPlayerContextValue>(
    () => ({
      ...state,
      ...persistence,
      achievementsRef,
      tieredAchievementsRef,
      claimingTierKeysRef,
      claimingTrophyIdsRef,
      registerCombatBridge,
      setAchievements,
      setAchievementsInternal,
      setTieredAchievements,
      setTieredAchievementsInternal,
      ...uiSetters,
      restoreTutorialEquippedSpells,
      checkDeckComplete,
      syncSovereignUnlocksNow,
      syncAchievementsNow,
      handleClaimTieredReward,
      handleClaimTrophyReward,
      pendingAchievementToasts,
      dismissCurrentAchievementToast,
      clearPendingAchievementToasts,
    }),
    [
      state,
      persistence,
      registerCombatBridge,
      setAchievements,
      setAchievementsInternal,
      setTieredAchievements,
      setTieredAchievementsInternal,
      uiSetters,
      restoreTutorialEquippedSpells,
      checkDeckComplete,
      syncSovereignUnlocksNow,
      syncAchievementsNow,
      handleClaimTieredReward,
      handleClaimTrophyReward,
      pendingAchievementToasts,
      dismissCurrentAchievementToast,
      clearPendingAchievementToasts,
    ]
  );

  return (
    <CampaignPlayerContext.Provider value={value}>{children}</CampaignPlayerContext.Provider>
  );
};

export function useCampaignPlayer(): CampaignPlayerContextValue {
  const ctx = useContext(CampaignPlayerContext) as CampaignPlayerContextValue | null;
  if (!ctx) {
    throw new Error('useCampaignPlayer must be used inside CampaignPlayerProvider');
  }
  return ctx;
}
