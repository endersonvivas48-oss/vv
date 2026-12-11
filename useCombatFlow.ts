import { useRef } from 'react';
import { GameState } from './utils';
import { ResidentialHouseData } from './MedievalHouse';
import { HouseTutorialLesson } from './houseTutorialsData';
import type { TutorialCompletionModalData } from './CombatStateContext';
import {
  BankedCrestItem,
  DieData,
  Orb,
  PlaygroundSdkLike,
  RolledDieResult,
  UnitData,
  ColiseumDifficulty,
  SpecialHexRune,
  BattleRewardModalData,
  BattleCombatStats,
  SpellVFX,
} from './types';
import type { TutorialAction } from './useCombatSetup';
import type { CombatLogEntry, CombatLogSegment } from './BattleFeedbackContext';
import type { MasterCustomizationData } from './MasterPieceModal';
import type { CampaignRngState } from './useCampaignPersistence';
import type { SovereignUnlockOverrides } from './CampaignPlayerContext';
import type {
  ModalEleccionDobleData,
  ModalEscaleraData,
  ModalLimiteCriaturasData,
  AscendedCutsceneData,
} from './useDiceAndSummoning';
import {
  AlleyOpponent,
  TournamentContender,
  GladiatorDuelHandicap,
} from './campaignData';
import { Achievement } from './TrophyModal';
import {
  CampaignProgressData,
  TournamentRollbackSnapshot,
} from './playerPersistenceStore';
import { AiTactic } from './aiPlanner';
import { useCombatResolution, EmergentGladiatorBark } from './useCombatResolution';
import { StoryEncounterCombatContext } from './storyModeTypes';
import { ClassicAchievementSnapshot, TieredAchievementSnapshot } from './achievementEvaluator';
import { DailyContract } from './TavernInterior';
import { AppScreen } from './classicAchievementsData';
import {
  useTournamentFlow,
  getTournamentRosterForCampaign,
} from './useTournamentFlow';
import { useCombatSetup } from './useCombatSetup';
import { usePlayerTurnActions } from './usePlayerTurnActions';
import {
  CombatPhaseEvent,
  CombatTurnPhase,
  refreshUnitsForNextTurn,
} from './combatStateMachine';

export {
  getTournamentRosterForCampaign,
  refreshUnitsForNextTurn,
  useTournamentFlow,
  useCombatSetup,
  usePlayerTurnActions,
};

export interface UseCombatFlowParams {
  sdk: PlaygroundSdkLike | null;
  currentScreen: AppScreen;
  currentScreenRef: React.MutableRefObject<AppScreen>;
  setCurrentScreen: React.Dispatch<React.SetStateAction<AppScreen>>;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStatusRef: React.MutableRefObject<GameState['status']>;
  victoryHandledRef: React.MutableRefObject<boolean>;
  cityTimeOfDay: 0 | 1 | 2;
  setLastCityPlayerPos: React.Dispatch<React.SetStateAction<[number, number, number]>>;
  currentVisitedHouse: ResidentialHouseData | null;
  activeHouseTutorial: HouseTutorialLesson | null;
  setActiveHouseTutorial: React.Dispatch<React.SetStateAction<HouseTutorialLesson | null>>;
  tutorialCurrentStep: number;
  setTutorialCurrentStep: React.Dispatch<React.SetStateAction<number>>;
  isTutorialBattleActiveRef: React.MutableRefObject<boolean>;
  tutorialSavedEquippedSpellsRef: React.MutableRefObject<string[] | null>;
  restoreTutorialEquippedSpells: () => void;
  setTutorialCompletionModal: React.Dispatch<
    React.SetStateAction<TutorialCompletionModalData | null>
  >;
  units: UnitData[];
  setUnits: React.Dispatch<React.SetStateAction<UnitData[]>>;
  unitsRef: React.MutableRefObject<UnitData[]>;
  updateUnitsSync: (updater: UnitData[] | ((prev: UnitData[]) => UnitData[])) => UnitData[];
  playerKingTookDamageRef: React.MutableRefObject<boolean>;
  fichas: { J1: Record<number, number>; J2: Record<number, number> };
  setFichas: React.Dispatch<
    React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  fichasRef: React.MutableRefObject<{ J1: Record<number, number>; J2: Record<number, number> }>;
  manaRef: React.MutableRefObject<{ J1: number; J2: number }>;
  setMana: React.Dispatch<React.SetStateAction<{ J1: number; J2: number }>>;
  updateManaSync: (
    updater:
      | { J1: number; J2: number }
      | ((prev: { J1: number; J2: number }) => { J1: number; J2: number })
  ) => { J1: number; J2: number };
  jugadorActivoRef: React.MutableRefObject<1 | 2>;
  setJugadorActivo: React.Dispatch<React.SetStateAction<1 | 2>>;
  isAiRunningRef: React.MutableRefObject<boolean>;
  dispatchCombatPhase?: (event: CombatPhaseEvent) => CombatTurnPhase;
  isCombatActionLockedRef: React.MutableRefObject<boolean>;
  setCombatLock: (locked: boolean) => void;
  isSurvivalMode: boolean;
  setIsSurvivalMode: React.Dispatch<React.SetStateAction<boolean>>;
  survivalOriginScreen: 'CAMPAIGN_HUB' | 'COLISEUM_INTERIOR';
  combatOriginScreenRef: React.MutableRefObject<
    'CAMPAIGN_HUB' | 'CITY_EXPLORATION' | 'COLISEUM_INTERIOR' | 'STORY_MODE'
  >;
  survivalDifficulty: ColiseumDifficulty;
  setSurvivalDifficulty: React.Dispatch<React.SetStateAction<ColiseumDifficulty>>;
  lastPlayedSurvivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  survivalWave: number;
  setSurvivalWave: React.Dispatch<React.SetStateAction<number>>;
  isGladiatorDuelMode: boolean;
  setIsGladiatorDuelMode: React.Dispatch<React.SetStateAction<boolean>>;
  gladiatorDuelRival: TournamentContender | null;
  setGladiatorDuelRival: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  gladiatorDuelHandicap: GladiatorDuelHandicap;
  setGladiatorDuelHandicap: React.Dispatch<React.SetStateAction<GladiatorDuelHandicap>>;
  justCrownedChampion: boolean;
  setJustCrownedChampion: React.Dispatch<React.SetStateAction<boolean>>;
  activeTournamentContender: TournamentContender | null;
  setActiveTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  pendingTournamentContender: TournamentContender | null;
  setPendingTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  activeAlleyOpponent: AlleyOpponent | null;
  setActiveAlleyOpponent: React.Dispatch<React.SetStateAction<AlleyOpponent | null>>;
  activeAlleyOpponentRef: React.MutableRefObject<AlleyOpponent | null>;
  setActiveStoryEncounter: React.Dispatch<
    React.SetStateAction<StoryEncounterCombatContext | null>
  >;
  activeStoryEncounterRef: React.MutableRefObject<StoryEncounterCombatContext | null>;
  onRecordStoryVictory?: (storyCtx: StoryEncounterCombatContext) => void;
  currentOpponentId: string;
  setCurrentOpponentId: React.Dispatch<React.SetStateAction<string>>;
  lastChallengedNpcCoordRef: React.MutableRefObject<[number, number, number] | null>;
  playerDeck: DieData[];
  setPlayerDeck: React.Dispatch<React.SetStateAction<DieData[]>>;
  playerDeckRef: React.MutableRefObject<DieData[]>;
  setOrbBank: React.Dispatch<React.SetStateAction<Orb[]>>;
  orbBankRef: React.MutableRefObject<Orb[]>;
  playerName: string;
  setPlayerGold: React.Dispatch<React.SetStateAction<number>>;
  playerExp: number;
  setPlayerExp: React.Dispatch<React.SetStateAction<number>>;
  playerLevel: number;
  setPlayerLevel: React.Dispatch<React.SetStateAction<number>>;
  maxPlayerHp: number;
  setMaxPlayerHp: React.Dispatch<React.SetStateAction<number>>;
  masterAtkBonus: number;
  masterStartingManaBonus: number;
  masterShieldChargeLevel: number;
  masterCustomization: MasterCustomizationData;
  unlockedSpells: string[];
  setUnlockedSpells: React.Dispatch<React.SetStateAction<string[]>>;
  unlockedSpellsRef: React.MutableRefObject<string[]>;
  maxSpellSlots: number;
  setMaxSpellSlots: React.Dispatch<React.SetStateAction<number>>;
  maxSpellSlotsRef: React.MutableRefObject<number>;
  equippedSpells: string[];
  setEquippedSpells: React.Dispatch<React.SetStateAction<string[]>>;
  setForgeInventory: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  activeCampaignIndex: number;
  unlockedCampaigns: number[];
  setUnlockedCampaigns: React.Dispatch<React.SetStateAction<number[]>>;
  campaignsProgress: Record<number, CampaignProgressData>;
  setCampaignsProgress: React.Dispatch<React.SetStateAction<Record<number, CampaignProgressData>>>;
  campaignsProgressRef: React.MutableRefObject<Record<number, CampaignProgressData>>;
  campaignRngRef: React.MutableRefObject<Record<number, CampaignRngState>>;
  nextCampaignRandom: (idx: number) => number;
  rollDieWithCampaignRng: (idx: number) => number;
  syncCampaignRngToProgress: (idx: number) => void;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  setCampaignPhase: React.Dispatch<React.SetStateAction<'ALLEY' | 'TOURNAMENT'>>;
  alleyCurrentFight: number;
  setAlleyCurrentFight: React.Dispatch<React.SetStateAction<number>>;
  tournamentRound: 1 | 2 | 3;
  setTournamentRound: React.Dispatch<React.SetStateAction<1 | 2 | 3>>;
  defeatedAlleyOpponents: string[];
  setDefeatedAlleyOpponents: React.Dispatch<React.SetStateAction<string[]>>;
  defeatedTournamentContenders: string[];
  setDefeatedTournamentContenders: React.Dispatch<React.SetStateAction<string[]>>;
  campaign1LossCount: number;
  setCampaign1LossCount: React.Dispatch<React.SetStateAction<number>>;
  tournamentSavedSnapshot: TournamentRollbackSnapshot | null;
  captureTournamentSnapshot: (campIdx?: number) => TournamentRollbackSnapshot;
  restoreTournamentSnapshot: (campIdx?: number) => {
    restored: boolean;
    campaign1LossCount: number;
  };
  clearTournamentSnapshot: (campIdx?: number, options?: { resetRound?: boolean }) => void;
  setStatsWon: React.Dispatch<React.SetStateAction<number>>;
  statsWonRef: React.MutableRefObject<number>;
  setStatsCampaignLosses: React.Dispatch<React.SetStateAction<number>>;
  setStatsColiseumLosses: React.Dispatch<React.SetStateAction<number>>;
  setStatsMinionsSummoned: React.Dispatch<React.SetStateAction<number>>;
  setStatsTitansAwakened: React.Dispatch<React.SetStateAction<number>>;
  statsTitansAwakenedRef: React.MutableRefObject<number>;
  survivalHighScore: number;
  setSurvivalHighScore: React.Dispatch<React.SetStateAction<number>>;
  survivalHighScoresByDifficultyRef: React.MutableRefObject<Record<ColiseumDifficulty, number>>;
  setSurvivalHighScoresByDifficulty: React.Dispatch<
    React.SetStateAction<Record<ColiseumDifficulty, number>>
  >;
  completedHouseTutorials: string[];
  setCompletedHouseTutorials: React.Dispatch<React.SetStateAction<string[]>>;
  setDailyContracts: React.Dispatch<React.SetStateAction<DailyContract[]>>;
  setAchievements: React.Dispatch<React.SetStateAction<Achievement[]>>;
  setAchievementsInternal: React.Dispatch<React.SetStateAction<Achievement[]>>;
  applyHeroExpAndComputeLevelUps: (
    exp: number,
    level: number,
    deltaExp: number
  ) => {
    nextExp: number;
    nextLevel: number;
    hasLeveledUp: boolean;
    gainedLevels: number[];
  };
  enqueueLevelUps: (levels: number[]) => void;
  syncSovereignUnlocksNow: (overrides?: SovereignUnlockOverrides) => void;
  syncAchievementsNow: (
    classicOverrides?: Partial<ClassicAchievementSnapshot>,
    tieredOverrides?: Partial<TieredAchievementSnapshot>
  ) => void;
  checkDeckComplete: (destinationName?: string) => boolean;
  setIsCombatBoardReady: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCombatLoadingActive: React.Dispatch<React.SetStateAction<boolean>>;
  setCombatLoadingMeta: React.Dispatch<
    React.SetStateAction<{
      title: string;
      subtitle: string;
      accent: string;
      bgUrl?: string;
      bgCandidates?: string[];
    } | null>
  >;
  setVictoryAchievementModal: React.Dispatch<
    React.SetStateAction<{
      campaignIndex: number;
      title: string;
      badge: string;
      goldReward: number;
      specialBonus: string;
    } | null>
  >;
  setPendingRewardModal: React.Dispatch<React.SetStateAction<BattleRewardModalData | null>>;
  setLastVictoryGoldReward: React.Dispatch<React.SetStateAction<number | null>>;
  setLastVictoryExpReward: React.Dispatch<React.SetStateAction<number | null>>;
  setShowColiseumUnlockedHub: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSecretUnlockModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDefeatResultModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDrawResultModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowRetireConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  lastPlayerMoveAction: { unitId: string; fromHex: number; toHex: number } | null;
  setLastPlayerMoveAction: React.Dispatch<
    React.SetStateAction<{ unitId: string; fromHex: number; toHex: number } | null>
  >;
  selectedUnitIdRef: React.MutableRefObject<string | null>;
  setSelectedUnitId: React.Dispatch<React.SetStateAction<string | null>>;
  cellMovRef: React.MutableRefObject<number[]>;
  setCellMov: React.Dispatch<React.SetStateAction<number[]>>;
  cellAtqRef: React.MutableRefObject<number[]>;
  setCellAtq: React.Dispatch<React.SetStateAction<number[]>>;
  specialRunes: SpecialHexRune[];
  setSpecialRunes: React.Dispatch<React.SetStateAction<SpecialHexRune[]>>;
  hechizoEnEspera: string | null;
  setHechizoEnEspera: React.Dispatch<React.SetStateAction<string | null>>;
  battleCombatStatsRef: React.MutableRefObject<BattleCombatStats>;
  setBattleCombatStats: React.Dispatch<React.SetStateAction<BattleCombatStats>>;
  recordBattleCombatStat: (delta: Partial<BattleCombatStats>) => void;
  emergentGladiatorBark: EmergentGladiatorBark | null;
  setEmergentGladiatorBark: React.Dispatch<React.SetStateAction<EmergentGladiatorBark | null>>;
  hasTriggeredGladiatorBarkRef: React.MutableRefObject<boolean>;
  aiTimeoutsRef: React.MutableRefObject<number[]>;
  clearAiTimeouts: () => void;
  clearCombatFxTimeouts: () => void;
  scheduleCombatFxTimeout: (fn: () => void, delayMs: number) => void;
  triggerHapticFeedback: (pattern?: number | number[]) => void;
  triggerBattleMessage: (text: string, color?: string, segments?: CombatLogSegment[]) => void;
  setCombatLog: React.Dispatch<React.SetStateAction<CombatLogEntry[]>>;
  spawnFloatingText: (text: string, hexId: number, color?: string) => void;
  triggerSpellVFX: (type: SpellVFX['type'], hexId: number, color?: string) => void;
  clearTransientFx?: () => void;
  setDrawPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  drawPileRef: React.MutableRefObject<DieData[]>;
  setUsedPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  usedPileRef: React.MutableRefObject<DieData[]>;
  aiDrawPile: DieData[];
  setAiDrawPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  aiDrawPileRef: React.MutableRefObject<DieData[]>;
  aiUsedPile: DieData[];
  setAiUsedPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  aiUsedPileRef: React.MutableRefObject<DieData[]>;
  aiConsecutiveWhiffsRef: React.MutableRefObject<number>;
  setDadosLanzados: React.Dispatch<React.SetStateAction<boolean>>;
  setResultadoDados: React.Dispatch<React.SetStateAction<RolledDieResult[]>>;
  cellInvRef: React.MutableRefObject<number[]>;
  setCellInv: React.Dispatch<React.SetStateAction<number[]>>;
  invocacionPendienteRef: React.MutableRefObject<boolean>;
  setInvocacionPendiente: React.Dispatch<React.SetStateAction<boolean>>;
  nivelPendiente: number;
  nivelPendienteRef: React.MutableRefObject<number>;
  maestriaPendiente: number;
  maestriaPendienteRef: React.MutableRefObject<number>;
  setModalEleccionDoble: (val: ModalEleccionDobleData | null) => void;
  setModalEscalera: (val: ModalEscaleraData | null) => void;
  setModalLimiteCriaturas: (val: ModalLimiteCriaturasData | null) => void;
  setAscendedCutscene: React.Dispatch<React.SetStateAction<AscendedCutsceneData | null>>;
  registerAscendedCutsceneCloseCallback: (cb: (() => void) | null) => void;
  setBankedCrestsJ1: React.Dispatch<React.SetStateAction<BankedCrestItem[]>>;
  bankedCrestsJ1Ref: React.MutableRefObject<BankedCrestItem[]>;
  aiBankedCrestsRef: React.MutableRefObject<BankedCrestItem[]>;
  setSelectBankedCrestModal: React.Dispatch<
    React.SetStateAction<{ level: number; crests: BankedCrestItem[] } | null>
  >;
  pendingBankedCrestRef: React.MutableRefObject<{
    level: number;
    crestItem?: BankedCrestItem;
  } | null>;
  setIsBankedSummonPending: React.Dispatch<React.SetStateAction<boolean>>;
  pendingSummonOrbsRef: React.MutableRefObject<Orb[]>;
  catalystBonusesRef: React.MutableRefObject<{ hp: number; atk: number }>;
  clearRollDiceTimeout: () => void;
  cancelInvocation: () => void;
  resetDiceAndSummonState: () => void;
  checkTutorialStepProgressionRef: React.MutableRefObject<(actionDone: TutorialAction) => void>;
  initialBattleCombatStats: BattleCombatStats;
}

export function useCombatFlow(p: UseCombatFlowParams) {
  const currentAiTacticRef = useRef<AiTactic>('BALANCED');
  const currentAiSpellsRef = useRef<string[]>(['rayo']);
  const clearResolutionRef = useRef<() => void>(() => {});
  const resetSpellToConfirmRef = useRef<() => void>(() => {});

  const clearSelection = () => {
    p.selectedUnitIdRef.current = null;
    p.cellMovRef.current = [];
    p.cellAtqRef.current = [];
    p.setSelectedUnitId(null);
    p.setCellMov([]);
    p.setCellAtq([]);
  };

  const { handleMasterDefeated } = useTournamentFlow({
    currentScreenRef: p.currentScreenRef,
    setGameState: p.setGameState,
    gameStatusRef: p.gameStatusRef,
    victoryHandledRef: p.victoryHandledRef,
    currentVisitedHouse: p.currentVisitedHouse,
    activeHouseTutorial: p.activeHouseTutorial,
    setTutorialCompletionModal: p.setTutorialCompletionModal,
    units: p.units,
    unitsRef: p.unitsRef,
    playerKingTookDamageRef: p.playerKingTookDamageRef,
    setFichas: p.setFichas,
    dispatchCombatPhase: p.dispatchCombatPhase,
    setCombatLock: p.setCombatLock,
    isSurvivalMode: p.isSurvivalMode,
    survivalDifficulty: p.survivalDifficulty,
    lastPlayedSurvivalDifficultyRef: p.lastPlayedSurvivalDifficultyRef,
    survivalWave: p.survivalWave,
    setSurvivalWave: p.setSurvivalWave,
    isGladiatorDuelMode: p.isGladiatorDuelMode,
    gladiatorDuelRival: p.gladiatorDuelRival,
    gladiatorDuelHandicap: p.gladiatorDuelHandicap,
    setJustCrownedChampion: p.setJustCrownedChampion,
    activeTournamentContender: p.activeTournamentContender,
    setActiveTournamentContender: p.setActiveTournamentContender,
    setPendingTournamentContender: p.setPendingTournamentContender,
    activeAlleyOpponentRef: p.activeAlleyOpponentRef,
    activeStoryEncounterRef: p.activeStoryEncounterRef,
    onRecordStoryVictory: p.onRecordStoryVictory,
    currentOpponentId: p.currentOpponentId,
    playerDeck: p.playerDeck,
    setPlayerDeck: p.setPlayerDeck,
    playerDeckRef: p.playerDeckRef,
    setOrbBank: p.setOrbBank,
    orbBankRef: p.orbBankRef,
    setPlayerGold: p.setPlayerGold,
    playerExp: p.playerExp,
    setPlayerExp: p.setPlayerExp,
    playerLevel: p.playerLevel,
    setPlayerLevel: p.setPlayerLevel,
    setMaxPlayerHp: p.setMaxPlayerHp,
    unlockedSpells: p.unlockedSpells,
    setUnlockedSpells: p.setUnlockedSpells,
    unlockedSpellsRef: p.unlockedSpellsRef,
    maxSpellSlots: p.maxSpellSlots,
    setMaxSpellSlots: p.setMaxSpellSlots,
    maxSpellSlotsRef: p.maxSpellSlotsRef,
    setForgeInventory: p.setForgeInventory,
    activeCampaignIndex: p.activeCampaignIndex,
    unlockedCampaigns: p.unlockedCampaigns,
    setUnlockedCampaigns: p.setUnlockedCampaigns,
    campaignsProgress: p.campaignsProgress,
    setCampaignsProgress: p.setCampaignsProgress,
    campaignsProgressRef: p.campaignsProgressRef,
    campaignRngRef: p.campaignRngRef,
    nextCampaignRandom: p.nextCampaignRandom,
    syncCampaignRngToProgress: p.syncCampaignRngToProgress,
    campaignPhase: p.campaignPhase,
    setCampaignPhase: p.setCampaignPhase,
    alleyCurrentFight: p.alleyCurrentFight,
    setAlleyCurrentFight: p.setAlleyCurrentFight,
    tournamentRound: p.tournamentRound,
    setTournamentRound: p.setTournamentRound,
    defeatedAlleyOpponents: p.defeatedAlleyOpponents,
    setDefeatedAlleyOpponents: p.setDefeatedAlleyOpponents,
    defeatedTournamentContenders: p.defeatedTournamentContenders,
    setDefeatedTournamentContenders: p.setDefeatedTournamentContenders,
    campaign1LossCount: p.campaign1LossCount,
    setCampaign1LossCount: p.setCampaign1LossCount,
    restoreTournamentSnapshot: p.restoreTournamentSnapshot,
    clearTournamentSnapshot: p.clearTournamentSnapshot,
    setStatsWon: p.setStatsWon,
    statsWonRef: p.statsWonRef,
    setStatsCampaignLosses: p.setStatsCampaignLosses,
    setStatsColiseumLosses: p.setStatsColiseumLosses,
    survivalHighScore: p.survivalHighScore,
    setSurvivalHighScore: p.setSurvivalHighScore,
    survivalHighScoresByDifficultyRef: p.survivalHighScoresByDifficultyRef,
    setSurvivalHighScoresByDifficulty: p.setSurvivalHighScoresByDifficulty,
    completedHouseTutorials: p.completedHouseTutorials,
    setCompletedHouseTutorials: p.setCompletedHouseTutorials,
    setDailyContracts: p.setDailyContracts,
    setAchievements: p.setAchievements,
    setAchievementsInternal: p.setAchievementsInternal,
    applyHeroExpAndComputeLevelUps: p.applyHeroExpAndComputeLevelUps,
    enqueueLevelUps: p.enqueueLevelUps,
    syncSovereignUnlocksNow: p.syncSovereignUnlocksNow,
    syncAchievementsNow: p.syncAchievementsNow,
    setVictoryAchievementModal: p.setVictoryAchievementModal,
    setPendingRewardModal: p.setPendingRewardModal,
    setLastVictoryGoldReward: p.setLastVictoryGoldReward,
    setLastVictoryExpReward: p.setLastVictoryExpReward,
    setShowColiseumUnlockedHub: p.setShowColiseumUnlockedHub,
    setShowSecretUnlockModal: p.setShowSecretUnlockModal,
    setShowDefeatResultModal: p.setShowDefeatResultModal,
    setShowDrawResultModal: p.setShowDrawResultModal,
    setShowRetireConfirm: p.setShowRetireConfirm,
    setHechizoEnEspera: p.setHechizoEnEspera,
    battleCombatStatsRef: p.battleCombatStatsRef,
    setBattleCombatStats: p.setBattleCombatStats,
    setEmergentGladiatorBark: p.setEmergentGladiatorBark,
    hasTriggeredGladiatorBarkRef: p.hasTriggeredGladiatorBarkRef,
    clearAiTimeouts: p.clearAiTimeouts,
    clearCombatFxTimeouts: p.clearCombatFxTimeouts,
    scheduleCombatFxTimeout: p.scheduleCombatFxTimeout,
    triggerBattleMessage: p.triggerBattleMessage,
    clearTransientFx: p.clearTransientFx,
    setModalEleccionDoble: p.setModalEleccionDoble,
    setModalEscalera: p.setModalEscalera,
    setModalLimiteCriaturas: p.setModalLimiteCriaturas,
    setAscendedCutscene: p.setAscendedCutscene,
    registerAscendedCutsceneCloseCallback: p.registerAscendedCutsceneCloseCallback,
    setSelectBankedCrestModal: p.setSelectBankedCrestModal,
    clearRollDiceTimeout: p.clearRollDiceTimeout,
    cancelInvocation: p.cancelInvocation,
    clearSelection,
    clearResolutionRef,
    resetSpellToConfirmRef,
  });

  const {
    spellToConfirm,
    setSpellToConfirm,
    executeMeleeAttack,
    selectSpell,
    confirmSpellCast,
    cancelSpellCast,
    castSpellOnTarget,
    clearCombatResolutionTimeouts,
  } = useCombatResolution({
    unitsRef: p.unitsRef,
    updateUnitsSync: p.updateUnitsSync,
    manaRef: p.manaRef,
    setMana: p.setMana,
    jugadorActivoRef: p.jugadorActivoRef,
    isCombatActionLockedRef: p.isCombatActionLockedRef,
    isAiRunningRef: p.isAiRunningRef,
    invocacionPendienteRef: p.invocacionPendienteRef,
    isTutorialBattleActiveRef: p.isTutorialBattleActiveRef,
    hechizoEnEspera: p.hechizoEnEspera,
    setHechizoEnEspera: p.setHechizoEnEspera,
    cityTimeOfDay: p.cityTimeOfDay,
    currentOpponentId: p.currentOpponentId,
    triggerHapticFeedback: p.triggerHapticFeedback,
    triggerBattleMessage: p.triggerBattleMessage,
    spawnFloatingText: p.spawnFloatingText,
    triggerSpellVFX: p.triggerSpellVFX,
    clearSelection,
    cancelInvocation: p.cancelInvocation,
    checkTutorialStepProgression: (action) => p.checkTutorialStepProgressionRef.current(action),
    handleMasterDefeated,
    setAchievements: p.setAchievements,
    setDailyContracts: p.setDailyContracts,
    setLastPlayerMoveAction: p.setLastPlayerMoveAction,
    hasTriggeredGladiatorBarkRef: p.hasTriggeredGladiatorBarkRef,
    setEmergentGladiatorBark: p.setEmergentGladiatorBark,
    onRecordCombatStats: p.recordBattleCombatStat,
  });

  clearResolutionRef.current = clearCombatResolutionTimeouts;
  resetSpellToConfirmRef.current = () => setSpellToConfirm(null);

  const {
    resetCombatSessionState,
    startHouseTutorialCombat,
    checkTutorialStepProgression,
    enterCombat,
    startCampaignEncounter,
    startStoryEncounter,
  } = useCombatSetup({
    sdk: p.sdk,
    currentScreenRef: p.currentScreenRef,
    setCurrentScreen: p.setCurrentScreen,
    setGameState: p.setGameState,
    gameStatusRef: p.gameStatusRef,
    victoryHandledRef: p.victoryHandledRef,
    setLastCityPlayerPos: p.setLastCityPlayerPos,
    currentVisitedHouse: p.currentVisitedHouse,
    activeHouseTutorial: p.activeHouseTutorial,
    setActiveHouseTutorial: p.setActiveHouseTutorial,
    tutorialCurrentStep: p.tutorialCurrentStep,
    setTutorialCurrentStep: p.setTutorialCurrentStep,
    isTutorialBattleActiveRef: p.isTutorialBattleActiveRef,
    tutorialSavedEquippedSpellsRef: p.tutorialSavedEquippedSpellsRef,
    restoreTutorialEquippedSpells: p.restoreTutorialEquippedSpells,
    setTutorialCompletionModal: p.setTutorialCompletionModal,
    setUnits: p.setUnits,
    unitsRef: p.unitsRef,
    playerKingTookDamageRef: p.playerKingTookDamageRef,
    setFichas: p.setFichas,
    fichasRef: p.fichasRef,
    updateManaSync: p.updateManaSync,
    jugadorActivoRef: p.jugadorActivoRef,
    setJugadorActivo: p.setJugadorActivo,
    isAiRunningRef: p.isAiRunningRef,
    dispatchCombatPhase: p.dispatchCombatPhase,
    setCombatLock: p.setCombatLock,
    setIsSurvivalMode: p.setIsSurvivalMode,
    survivalOriginScreen: p.survivalOriginScreen,
    combatOriginScreenRef: p.combatOriginScreenRef,
    survivalDifficulty: p.survivalDifficulty,
    setSurvivalDifficulty: p.setSurvivalDifficulty,
    lastPlayedSurvivalDifficultyRef: p.lastPlayedSurvivalDifficultyRef,
    survivalWave: p.survivalWave,
    setSurvivalWave: p.setSurvivalWave,
    setIsGladiatorDuelMode: p.setIsGladiatorDuelMode,
    gladiatorDuelRival: p.gladiatorDuelRival,
    setGladiatorDuelRival: p.setGladiatorDuelRival,
    gladiatorDuelHandicap: p.gladiatorDuelHandicap,
    setGladiatorDuelHandicap: p.setGladiatorDuelHandicap,
    setJustCrownedChampion: p.setJustCrownedChampion,
    setActiveTournamentContender: p.setActiveTournamentContender,
    pendingTournamentContender: p.pendingTournamentContender,
    setPendingTournamentContender: p.setPendingTournamentContender,
    setActiveAlleyOpponent: p.setActiveAlleyOpponent,
    activeAlleyOpponentRef: p.activeAlleyOpponentRef,
    setActiveStoryEncounter: p.setActiveStoryEncounter,
    activeStoryEncounterRef: p.activeStoryEncounterRef,
    setCurrentOpponentId: p.setCurrentOpponentId,
    lastChallengedNpcCoordRef: p.lastChallengedNpcCoordRef,
    playerDeck: p.playerDeck,
    playerDeckRef: p.playerDeckRef,
    playerName: p.playerName,
    playerLevel: p.playerLevel,
    maxPlayerHp: p.maxPlayerHp,
    masterAtkBonus: p.masterAtkBonus,
    masterStartingManaBonus: p.masterStartingManaBonus,
    masterShieldChargeLevel: p.masterShieldChargeLevel,
    masterCustomization: p.masterCustomization,
    equippedSpells: p.equippedSpells,
    setEquippedSpells: p.setEquippedSpells,
    activeCampaignIndex: p.activeCampaignIndex,
    nextCampaignRandom: p.nextCampaignRandom,
    campaignPhase: p.campaignPhase,
    alleyCurrentFight: p.alleyCurrentFight,
    tournamentRound: p.tournamentRound,
    defeatedTournamentContenders: p.defeatedTournamentContenders,
    tournamentSavedSnapshot: p.tournamentSavedSnapshot,
    captureTournamentSnapshot: p.captureTournamentSnapshot,
    completedHouseTutorials: p.completedHouseTutorials,
    setCompletedHouseTutorials: p.setCompletedHouseTutorials,
    setAchievementsInternal: p.setAchievementsInternal,
    syncSovereignUnlocksNow: p.syncSovereignUnlocksNow,
    checkDeckComplete: p.checkDeckComplete,
    setIsCombatBoardReady: p.setIsCombatBoardReady,
    setIsCombatLoadingActive: p.setIsCombatLoadingActive,
    setCombatLoadingMeta: p.setCombatLoadingMeta,
    setLastVictoryGoldReward: p.setLastVictoryGoldReward,
    setLastVictoryExpReward: p.setLastVictoryExpReward,
    setShowDefeatResultModal: p.setShowDefeatResultModal,
    setShowDrawResultModal: p.setShowDrawResultModal,
    setShowRetireConfirm: p.setShowRetireConfirm,
    setLastPlayerMoveAction: p.setLastPlayerMoveAction,
    selectedUnitIdRef: p.selectedUnitIdRef,
    setSelectedUnitId: p.setSelectedUnitId,
    cellMovRef: p.cellMovRef,
    setCellMov: p.setCellMov,
    cellAtqRef: p.cellAtqRef,
    setCellAtq: p.setCellAtq,
    setSpecialRunes: p.setSpecialRunes,
    setHechizoEnEspera: p.setHechizoEnEspera,
    battleCombatStatsRef: p.battleCombatStatsRef,
    setBattleCombatStats: p.setBattleCombatStats,
    setEmergentGladiatorBark: p.setEmergentGladiatorBark,
    hasTriggeredGladiatorBarkRef: p.hasTriggeredGladiatorBarkRef,
    clearAiTimeouts: p.clearAiTimeouts,
    clearCombatFxTimeouts: p.clearCombatFxTimeouts,
    scheduleCombatFxTimeout: p.scheduleCombatFxTimeout,
    triggerBattleMessage: p.triggerBattleMessage,
    setCombatLog: p.setCombatLog,
    clearTransientFx: p.clearTransientFx,
    setDrawPile: p.setDrawPile,
    drawPileRef: p.drawPileRef,
    setUsedPile: p.setUsedPile,
    usedPileRef: p.usedPileRef,
    setAiDrawPile: p.setAiDrawPile,
    aiDrawPileRef: p.aiDrawPileRef,
    setAiUsedPile: p.setAiUsedPile,
    aiUsedPileRef: p.aiUsedPileRef,
    registerAscendedCutsceneCloseCallback: p.registerAscendedCutsceneCloseCallback,
    clearRollDiceTimeout: p.clearRollDiceTimeout,
    cancelInvocation: p.cancelInvocation,
    resetDiceAndSummonState: p.resetDiceAndSummonState,
    clearSelection,
    clearResolutionRef,
    resetSpellToConfirmRef,
    currentAiTacticRef,
    currentAiSpellsRef,
    checkTutorialStepProgressionRef: p.checkTutorialStepProgressionRef,
    initialBattleCombatStats: p.initialBattleCombatStats,
  });

  const {
    undoLastPlayerMove,
    handleUnitClick,
    handleTileClick,
    passTurn,
  } = usePlayerTurnActions({
    currentScreenRef: p.currentScreenRef,
    gameStatusRef: p.gameStatusRef,
    victoryHandledRef: p.victoryHandledRef,
    cityTimeOfDay: p.cityTimeOfDay,
    activeHouseTutorial: p.activeHouseTutorial,
    isTutorialBattleActiveRef: p.isTutorialBattleActiveRef,
    units: p.units,
    unitsRef: p.unitsRef,
    updateUnitsSync: p.updateUnitsSync,
    setFichas: p.setFichas,
    fichasRef: p.fichasRef,
    manaRef: p.manaRef,
    setMana: p.setMana,
    updateManaSync: p.updateManaSync,
    jugadorActivoRef: p.jugadorActivoRef,
    setJugadorActivo: p.setJugadorActivo,
    isAiRunningRef: p.isAiRunningRef,
    dispatchCombatPhase: p.dispatchCombatPhase,
    isCombatActionLockedRef: p.isCombatActionLockedRef,
    setCombatLock: p.setCombatLock,
    activeCampaignIndex: p.activeCampaignIndex,
    nextCampaignRandom: p.nextCampaignRandom,
    rollDieWithCampaignRng: p.rollDieWithCampaignRng,
    setStatsMinionsSummoned: p.setStatsMinionsSummoned,
    setStatsTitansAwakened: p.setStatsTitansAwakened,
    statsTitansAwakenedRef: p.statsTitansAwakenedRef,
    setDailyContracts: p.setDailyContracts,
    setAchievements: p.setAchievements,
    syncSovereignUnlocksNow: p.syncSovereignUnlocksNow,
    syncAchievementsNow: p.syncAchievementsNow,
    lastPlayerMoveAction: p.lastPlayerMoveAction,
    setLastPlayerMoveAction: p.setLastPlayerMoveAction,
    selectedUnitIdRef: p.selectedUnitIdRef,
    setSelectedUnitId: p.setSelectedUnitId,
    cellMovRef: p.cellMovRef,
    setCellMov: p.setCellMov,
    cellAtqRef: p.cellAtqRef,
    setCellAtq: p.setCellAtq,
    specialRunes: p.specialRunes,
    hechizoEnEspera: p.hechizoEnEspera,
    setHechizoEnEspera: p.setHechizoEnEspera,
    recordBattleCombatStat: p.recordBattleCombatStat,
    aiTimeoutsRef: p.aiTimeoutsRef,
    scheduleCombatFxTimeout: p.scheduleCombatFxTimeout,
    triggerBattleMessage: p.triggerBattleMessage,
    spawnFloatingText: p.spawnFloatingText,
    triggerSpellVFX: p.triggerSpellVFX,
    aiDrawPile: p.aiDrawPile,
    setAiDrawPile: p.setAiDrawPile,
    aiDrawPileRef: p.aiDrawPileRef,
    aiUsedPile: p.aiUsedPile,
    setAiUsedPile: p.setAiUsedPile,
    aiUsedPileRef: p.aiUsedPileRef,
    aiConsecutiveWhiffsRef: p.aiConsecutiveWhiffsRef,
    setDadosLanzados: p.setDadosLanzados,
    setResultadoDados: p.setResultadoDados,
    cellInvRef: p.cellInvRef,
    setCellInv: p.setCellInv,
    invocacionPendienteRef: p.invocacionPendienteRef,
    setInvocacionPendiente: p.setInvocacionPendiente,
    nivelPendienteRef: p.nivelPendienteRef,
    maestriaPendienteRef: p.maestriaPendienteRef,
    setModalEscalera: p.setModalEscalera,
    setAscendedCutscene: p.setAscendedCutscene,
    registerAscendedCutsceneCloseCallback: p.registerAscendedCutsceneCloseCallback,
    setBankedCrestsJ1: p.setBankedCrestsJ1,
    bankedCrestsJ1Ref: p.bankedCrestsJ1Ref,
    aiBankedCrestsRef: p.aiBankedCrestsRef,
    pendingBankedCrestRef: p.pendingBankedCrestRef,
    setIsBankedSummonPending: p.setIsBankedSummonPending,
    pendingSummonOrbsRef: p.pendingSummonOrbsRef,
    catalystBonusesRef: p.catalystBonusesRef,
    cancelInvocation: p.cancelInvocation,
    clearSelection,
    executeMeleeAttack,
    castSpellOnTarget,
    handleMasterDefeated,
    checkTutorialStepProgression,
    currentAiTacticRef,
    currentAiSpellsRef,
  });

  return {
    spellToConfirm,
    setSpellToConfirm,
    selectSpell,
    confirmSpellCast,
    cancelSpellCast,
    clearCombatResolutionTimeouts,
    clearSelection,
    resetCombatSessionState,
    startHouseTutorialCombat,
    checkTutorialStepProgression,
    startCampaignEncounter,
    startStoryEncounter,
    enterCombat,
    handleMasterDefeated,
    undoLastPlayerMove,
    handleUnitClick,
    handleTileClick,
    passTurn,
  };
}
