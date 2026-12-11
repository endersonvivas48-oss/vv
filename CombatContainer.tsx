import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { gameAudio, GameState } from './utils';
import {
  disposeCombatBoardAsset,
  isCombatEnvironmentLoadSettled,
} from './Game';
import { ResidentialHouseData, getHouseSafeExitPos } from './MedievalHouse';
import { ColiseumDifficultyModal } from './ColiseumDifficultyModal';
import { CombatPreloaderScreen } from './CombatPreloaderScreen';
import { createInitialMasters } from './combatSetupHelpers';
import { CombatArenaView } from './CombatArenaView';
import { BankedCrestItem, ColiseumDifficulty, PlaygroundSdkLike } from './types';
import type { TutorialAction } from './useCombatSetup';
import { GladiatorDuelModal } from './GladiatorDuelModal';
import { BattleEndOverlays } from './BattleEndOverlays';
import { InspectedCreatureData } from './SecondaryModals';
import {
  CATALOG_CREATURES_J1,
  calculateCreatureStats,
} from './gameCatalogData';
import { MAIN_RAW_BASE, MAIN_CDN_BASE } from './ScreenBackgrounds';
import { useUiNavigation } from './UiNavigationContext';
import { useCampaignPlayer } from './CampaignPlayerContext';
import { useCombatState } from './CombatStateContext';
import { useCombatActions } from './CombatActionsContext';
import { useBattleFeedbackActions } from './BattleFeedbackContext';
import { useDiceAndSummoning } from './useDiceAndSummoning';
import { INITIAL_BATTLE_COMBAT_STATS } from './classicAchievementsData';
import {
  AscendedCutsceneOverlay,
  DevTestingPanel,
  GlobalBattleToastSlot,
} from './AppOverlaysAndNotifications';
import { useStableCallback } from './useStableCallback';
import {
  useCombatFlow,
  getTournamentRosterForCampaign,
} from './useCombatFlow';
import { AlleyOpponent, TournamentContender } from './campaignData';
import { StoryEncounterCombatContext } from './storyModeTypes';
import { ErrorBoundary } from './ErrorBoundary';
import { ESCAPE_PRIORITY, useEscapeLayer } from './MenuShell';

export interface CombatContainerApi {
  startCampaignEncounter: (
    specificOppId?: string,
    npcWorldPos?: [number, number, number]
  ) => void;
  startStoryEncounter: (storyCtx: StoryEncounterCombatContext, fromStoryCity?: boolean) => void;
  startHouseTutorialCombat: (house: ResidentialHouseData) => void;
  enterCombat: (
    opponentId?: string,
    alleyOpp?: AlleyOpponent,
    tournamentContender?: TournamentContender,
    options?: {
      isSurvival?: boolean;
      survivalDiff?: ColiseumDifficulty;
      survivalWave?: number;
      isGladiatorDuel?: boolean;
      duelRival?: TournamentContender;
      duelHandicap?: 'NORMAL' | 'HARD' | 'TITAN';
    }
  ) => void;
  resetCombatSessionState: () => void;
  clearCombatResolutionTimeouts: () => void;
  clearRollDiceTimeout: () => void;
}

export interface CombatContainerProps {
  apiRef: React.MutableRefObject<CombatContainerApi | null>;
  sdk: PlaygroundSdkLike | null;
  gameStateStatus: GameState['status'];
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStatusRef: React.MutableRefObject<GameState['status']>;
  syncGameStatus: (nextStatus: GameState['status']) => void;
  victoryHandledRef: React.MutableRefObject<boolean>;
  cityTimeOfDay: 0 | 1 | 2;
  isAnyAppGlobalModalOpen: boolean;
  inspectedCreature: InspectedCreatureData | null;
  onRecordStoryVictory?: (storyCtx: StoryEncounterCombatContext) => void;
}

export const CombatContainer: React.FC<CombatContainerProps> = ({
  apiRef,
  sdk,
  gameStateStatus,
  setGameState,
  gameStatusRef,
  syncGameStatus,
  victoryHandledRef,
  cityTimeOfDay,
  isAnyAppGlobalModalOpen,
  inspectedCreature,
  onRecordStoryVictory,
}) => {
  const {
    currentScreen,
    setCurrentScreen,
    currentScreenRef,
    isCombatLoadingActive,
    setIsCombatLoadingActive,
    isCombatBoardReady,
    setIsCombatBoardReady,
    combatLoadingMeta,
    setCombatLoadingMeta,
    currentVisitedHouse,
    setLastCityPlayerPos,
    setActiveCityDialogue,
    isGameMenuOpen,
    setIsGameMenuOpen,
    isHowToPlayOpen,
    isColiseumDifficultyModalOpen,
    setIsColiseumDifficultyModalOpen,
    isGladiatorDuelModalOpen,
    setIsGladiatorDuelModalOpen,
    showRetireConfirm,
    setShowRetireConfirm,
    showDefeatResultModal,
    setShowDefeatResultModal,
    showDrawResultModal,
    setShowDrawResultModal,
    setShowSecretUnlockModal,
    showColiseumUnlockedHub,
    setShowColiseumUnlockedHub,
    showDevPanel,
    setShowDevPanel,
  } = useUiNavigation();

  const {
    setAchievements,
    setAchievementsInternal,
    victoryAchievementModal,
    setVictoryAchievementModal,
    pendingRewardModal,
    setPendingRewardModal,
    lastVictoryGoldReward,
    setLastVictoryGoldReward,
    lastVictoryExpReward,
    setLastVictoryExpReward,
    restoreTutorialEquippedSpells,
    checkDeckComplete,
    syncSovereignUnlocksNow,
    syncAchievementsNow,
    setForgeInventory,
    playerDeck,
    setPlayerDeck,
    playerDeckRef,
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
    playerName,
    playerGold,
    setPlayerGold,
    playerExp,
    setPlayerExp,
    playerLevel,
    setPlayerLevel,
    maxPlayerHp,
    setMaxPlayerHp,
    masterAtkBonus,
    masterStartingManaBonus,
    masterShieldChargeLevel,
    masterCustomization,
    activeCampaignIndex,
    unlockedCampaigns,
    setUnlockedCampaigns,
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
    defeatedTournamentContenders,
    setDefeatedTournamentContenders,
    campaign1LossCount,
    setCampaign1LossCount,
    tournamentSavedSnapshot,
    captureTournamentSnapshot,
    restoreTournamentSnapshot,
    clearTournamentSnapshot,
    setStatsWon,
    statsWonRef,
    setStatsCampaignLosses,
    setStatsColiseumLosses,
    setStatsMinionsSummoned,
    statsTitansAwakened,
    setStatsTitansAwakened,
    survivalHighScore,
    setSurvivalHighScore,
    survivalHighScoresByDifficultyRef,
    setSurvivalHighScoresByDifficulty,
    completedHouseTutorials,
    setCompletedHouseTutorials,
    setDailyContracts,
    levelUpChoiceModal,
    setLevelUpChoiceModal,
    setPendingLevelUpQueue,
    applyHeroExpAndComputeLevelUps,
    enqueueLevelUps,
  } = useCampaignPlayer();

  const {
    tutorialCompletionModal,
    activeHouseTutorial,
    tutorialCurrentStep,
    isCombatActionLocked,
    units,
    fichas,
    mana,
    jugadorActivo,
    isSurvivalMode,
    survivalOriginScreen,
    survivalDifficulty,
    survivalWave,
    isGladiatorDuelMode,
    gladiatorDuelRival,
    gladiatorDuelHandicap,
    justCrownedChampion,
    activeTournamentContender,
    pendingTournamentContender,
    activeAlleyOpponent,
    activeStoryEncounter,
    lastPlayerMoveAction,
    selectedUnitId,
    cellMov,
    cellAtq,
    specialRunes,
    hechizoEnEspera,
    battleCombatStats,
    emergentGladiatorBark,
    currentOpponentId,
  } = useCombatState();

  const {
    setTutorialCompletionModal,
    isTutorialBattleActiveRef,
    setActiveHouseTutorial,
    activeHouseTutorialRef,
    setTutorialCurrentStep,
    tutorialSavedEquippedSpellsRef,
    setCombatLog,
    triggerHapticFeedback,
    triggerBattleMessage,
    dispatchCombatPhase,
    isCombatActionLockedRef,
    setCombatLock,
    setUnits,
    unitsRef,
    updateUnitsSync,
    playerKingTookDamageRef,
    setFichas,
    fichasRef,
    manaRef,
    setMana,
    updateManaSync,
    setJugadorActivo,
    jugadorActivoRef,
    isAiRunningRef,
    setIsSurvivalMode,
    combatOriginScreenRef,
    setSurvivalDifficulty,
    lastPlayedSurvivalDifficultyRef,
    setSurvivalWave,
    setIsGladiatorDuelMode,
    setGladiatorDuelRival,
    setGladiatorDuelHandicap,
    setJustCrownedChampion,
    setActiveTournamentContender,
    setPendingTournamentContender,
    setActiveAlleyOpponent,
    activeAlleyOpponentRef,
    setActiveStoryEncounter,
    activeStoryEncounterRef,
    setLastPlayerMoveAction,
    setSelectedUnitId,
    selectedUnitIdRef,
    setCellMov,
    cellMovRef,
    setCellAtq,
    cellAtqRef,
    setSpecialRunes,
    setHechizoEnEspera,
    setBattleCombatStats,
    battleCombatStatsRef,
    recordBattleCombatStat,
    setEmergentGladiatorBark,
    hasTriggeredGladiatorBarkRef,
    setCurrentOpponentId,
    lastChallengedNpcCoordRef,
    aiTimeoutsRef,
    clearAiTimeouts,
    clearCombatFxTimeouts,
    scheduleCombatFxTimeout,
    spawnFloatingText,
    triggerSpellVFX,
    clearTransientFx,
  } = useCombatActions();
  const { setIsLogOpen } = useBattleFeedbackActions();

  const pendingPostRewardCityExitRef = useRef<boolean>(false);
  const checkTutorialStepProgressionRef = useRef<(actionDone: TutorialAction) => void>(() => {});
  const statsTitansAwakenedRef = useRef<number>(statsTitansAwakened);
  statsTitansAwakenedRef.current = statsTitansAwakened;

  useEffect(() => {
    if (
      !levelUpChoiceModal &&
      pendingPostRewardCityExitRef.current &&
      !pendingRewardModal &&
      !showColiseumUnlockedHub &&
      !victoryAchievementModal
    ) {
      pendingPostRewardCityExitRef.current = false;
      setLastVictoryGoldReward(null);
      setLastVictoryExpReward(null);
      setCurrentScreen('CITY_EXPLORATION');
      syncGameStatus('START');
    }
  }, [
    levelUpChoiceModal,
    pendingRewardModal,
    showColiseumUnlockedHub,
    victoryAchievementModal,
    setCurrentScreen,
    setLastVictoryGoldReward,
    setLastVictoryExpReward,
    syncGameStatus,
  ]);

  useEffect(() => {
    if (currentScreen === 'TITLE' || currentScreen === 'SPLASH') {
      return;
    }
    if (isTutorialBattleActiveRef.current) {
      return;
    }
    syncAchievementsNow();
    syncSovereignUnlocksNow();
  }, [
    currentScreen,
    fichas.J1,
    isTutorialBattleActiveRef,
    syncAchievementsNow,
    syncSovereignUnlocksNow,
  ]);

  const diceAndSummoning = useDiceAndSummoning({
    playerName,
    activeCampaignIndex,
    nextCampaignRandom,
    rollDieWithCampaignRng,
    playerDeck,
    playerDeckRef,
    units,
    unitsRef,
    fichas,
    setFichas,
    fichasRef,
    manaRef,
    updateManaSync,
    jugadorActivoRef,
    isCombatActionLockedRef,
    isAiRunningRef,
    dispatchCombatPhase,
    setCombatLock,
    activeHouseTutorial,
    activeHouseTutorialRef,
    checkTutorialStepProgression: (action) => checkTutorialStepProgressionRef.current(action),
    syncAchievementsNow,
    triggerBattleMessage,
    triggerHapticFeedback,
    spawnFloatingText,
    currentScreen,
    gameStatus: gameStateStatus,
    hechizoEnEspera,
    showDefeatResultModal,
    showDrawResultModal,
    hasBlockingRewardModal: Boolean(
      pendingRewardModal || victoryAchievementModal || tutorialCompletionModal
    ),
  });

  const {
    setDrawPile,
    drawPileRef,
    setUsedPile,
    usedPileRef,
    aiDrawPile,
    setAiDrawPile,
    aiDrawPileRef,
    aiUsedPile,
    setAiUsedPile,
    aiUsedPileRef,
    dadosLanzados,
    setDadosLanzados,
    rollingDiceAnimation,
    resultadoDados,
    setResultadoDados,
    cellInv,
    setCellInv,
    cellInvRef,
    invocacionPendiente,
    setInvocacionPendiente,
    invocacionPendienteRef,
    nivelPendiente,
    nivelPendienteRef,
    setNivelPendiente,
    maestriaPendiente,
    maestriaPendienteRef,
    setMaestriaPendiente,
    modalEleccionDoble,
    setModalEleccionDoble,
    modalEleccionDobleRef,
    modalEscalera,
    setModalEscalera,
    modalEscaleraRef,
    modalLimiteCriaturas,
    setModalLimiteCriaturas,
    modalLimiteCriaturasRef,
    ascendedCutscene,
    setAscendedCutscene,
    registerAscendedCutsceneCloseCallback,
    setBankedCrestsJ1,
    bankedCrestsJ1Ref,
    aiBankedCrestsRef,
    selectBankedCrestModal,
    setSelectBankedCrestModal,
    isBankedSummonPending,
    setIsBankedSummonPending,
    pendingBankedCrestRef,
    esTransmutacionDirecta,
    pendingSummonOrbsRef,
    catalystBonusesRef,
    aiConsecutiveWhiffsRef,
    clearRollDiceTimeout,
    markInvocationZones,
    rollTurnDice,
    bankLevelCrest,
    cancelInvocation,
    handleChooseInvocar,
    handleChooseGuardar,
    summonBankedCrest,
    executeSummonFromBank,
    summonWithMana,
    resetDiceAndSummonState,
  } = diceAndSummoning;

  const combatFlow = useCombatFlow({
    sdk,
    currentScreen,
    currentScreenRef,
    setCurrentScreen,
    setGameState,
    gameStatusRef,
    victoryHandledRef,
    cityTimeOfDay,
    setLastCityPlayerPos,
    currentVisitedHouse,
    activeHouseTutorial,
    setActiveHouseTutorial,
    tutorialCurrentStep,
    setTutorialCurrentStep,
    isTutorialBattleActiveRef,
    tutorialSavedEquippedSpellsRef,
    restoreTutorialEquippedSpells,
    setTutorialCompletionModal,
    units,
    setUnits,
    unitsRef,
    updateUnitsSync,
    playerKingTookDamageRef,
    fichas,
    setFichas,
    fichasRef,
    manaRef,
    setMana,
    updateManaSync,
    jugadorActivoRef,
    setJugadorActivo,
    isAiRunningRef,
    dispatchCombatPhase,
    isCombatActionLockedRef,
    setCombatLock,
    isSurvivalMode,
    setIsSurvivalMode,
    survivalOriginScreen,
    combatOriginScreenRef,
    survivalDifficulty,
    setSurvivalDifficulty,
    lastPlayedSurvivalDifficultyRef,
    survivalWave,
    setSurvivalWave,
    isGladiatorDuelMode,
    setIsGladiatorDuelMode,
    gladiatorDuelRival,
    setGladiatorDuelRival,
    gladiatorDuelHandicap,
    setGladiatorDuelHandicap,
    justCrownedChampion,
    setJustCrownedChampion,
    activeTournamentContender,
    setActiveTournamentContender,
    pendingTournamentContender,
    setPendingTournamentContender,
    activeAlleyOpponent,
    setActiveAlleyOpponent,
    activeAlleyOpponentRef,
    setActiveStoryEncounter,
    activeStoryEncounterRef,
    onRecordStoryVictory,
    currentOpponentId,
    setCurrentOpponentId,
    lastChallengedNpcCoordRef,
    playerDeck,
    setPlayerDeck,
    playerDeckRef,
    setOrbBank,
    orbBankRef,
    playerName,
    setPlayerGold,
    playerExp,
    setPlayerExp,
    playerLevel,
    setPlayerLevel,
    maxPlayerHp,
    setMaxPlayerHp,
    masterAtkBonus,
    masterStartingManaBonus,
    masterShieldChargeLevel,
    masterCustomization,
    unlockedSpells,
    setUnlockedSpells,
    unlockedSpellsRef,
    maxSpellSlots,
    setMaxSpellSlots,
    maxSpellSlotsRef,
    equippedSpells,
    setEquippedSpells,
    setForgeInventory,
    activeCampaignIndex,
    unlockedCampaigns,
    setUnlockedCampaigns,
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
    defeatedTournamentContenders,
    setDefeatedTournamentContenders,
    campaign1LossCount,
    setCampaign1LossCount,
    tournamentSavedSnapshot,
    captureTournamentSnapshot,
    restoreTournamentSnapshot,
    clearTournamentSnapshot,
    setStatsWon,
    statsWonRef,
    setStatsCampaignLosses,
    setStatsColiseumLosses,
    setStatsMinionsSummoned,
    setStatsTitansAwakened,
    statsTitansAwakenedRef,
    survivalHighScore,
    setSurvivalHighScore,
    survivalHighScoresByDifficultyRef,
    setSurvivalHighScoresByDifficulty,
    completedHouseTutorials,
    setCompletedHouseTutorials,
    setDailyContracts,
    setAchievements,
    setAchievementsInternal,
    applyHeroExpAndComputeLevelUps,
    enqueueLevelUps,
    syncSovereignUnlocksNow,
    syncAchievementsNow,
    checkDeckComplete,
    setIsCombatBoardReady,
    setIsCombatLoadingActive,
    setCombatLoadingMeta,
    setVictoryAchievementModal,
    setPendingRewardModal,
    setLastVictoryGoldReward,
    setLastVictoryExpReward,
    setShowColiseumUnlockedHub,
    setShowSecretUnlockModal,
    setShowDefeatResultModal,
    setShowDrawResultModal,
    setShowRetireConfirm,
    lastPlayerMoveAction,
    setLastPlayerMoveAction,
    selectedUnitIdRef,
    setSelectedUnitId,
    cellMovRef,
    setCellMov,
    cellAtqRef,
    setCellAtq,
    specialRunes,
    setSpecialRunes,
    hechizoEnEspera,
    setHechizoEnEspera,
    battleCombatStatsRef,
    setBattleCombatStats,
    recordBattleCombatStat,
    emergentGladiatorBark,
    setEmergentGladiatorBark,
    hasTriggeredGladiatorBarkRef,
    aiTimeoutsRef,
    clearAiTimeouts,
    clearCombatFxTimeouts,
    scheduleCombatFxTimeout,
    triggerHapticFeedback,
    triggerBattleMessage,
    setCombatLog,
    spawnFloatingText,
    triggerSpellVFX,
    clearTransientFx,
    setDrawPile,
    drawPileRef,
    setUsedPile,
    usedPileRef,
    aiDrawPile,
    setAiDrawPile,
    aiDrawPileRef,
    aiUsedPile,
    setAiUsedPile,
    aiUsedPileRef,
    aiConsecutiveWhiffsRef,
    setDadosLanzados,
    setResultadoDados,
    cellInvRef,
    setCellInv,
    invocacionPendienteRef,
    setInvocacionPendiente,
    nivelPendiente,
    nivelPendienteRef,
    maestriaPendiente,
    maestriaPendienteRef,
    setModalEleccionDoble,
    setModalEscalera,
    setModalLimiteCriaturas,
    setAscendedCutscene,
    registerAscendedCutsceneCloseCallback,
    setBankedCrestsJ1,
    bankedCrestsJ1Ref,
    aiBankedCrestsRef,
    setSelectBankedCrestModal,
    pendingBankedCrestRef,
    setIsBankedSummonPending,
    pendingSummonOrbsRef,
    catalystBonusesRef,
    clearRollDiceTimeout,
    cancelInvocation,
    resetDiceAndSummonState,
    checkTutorialStepProgressionRef,
    initialBattleCombatStats: INITIAL_BATTLE_COMBAT_STATS,
  });

  const {
    spellToConfirm,
    setSpellToConfirm,
    selectSpell,
    confirmSpellCast,
    cancelSpellCast,
    clearCombatResolutionTimeouts,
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
  } = combatFlow;

  useLayoutEffect(() => {
    const api: CombatContainerApi = {
      startCampaignEncounter,
      startStoryEncounter,
      startHouseTutorialCombat,
      enterCombat,
      resetCombatSessionState,
      clearCombatResolutionTimeouts,
      clearRollDiceTimeout,
    };
    apiRef.current = api;
    return () => {
      if (apiRef.current === api) {
        apiRef.current = null;
      }
    };
  }, [
    apiRef,
    startCampaignEncounter,
    startStoryEncounter,
    startHouseTutorialCombat,
    enterCombat,
    resetCombatSessionState,
    clearCombatResolutionTimeouts,
    clearRollDiceTimeout,
  ]);

  const cleanupTransientCombatRuntimeRef = useRef<() => void>(() => {});
  cleanupTransientCombatRuntimeRef.current = () => {
    clearAiTimeouts();
    clearRollDiceTimeout();
    clearCombatFxTimeouts();
    clearCombatResolutionTimeouts();
    setIsSurvivalMode(false);
    setIsGladiatorDuelMode(false);
    setGladiatorDuelRival(null);
    activeAlleyOpponentRef.current = null;
    setActiveAlleyOpponent(null);
    activeStoryEncounterRef.current = null;
    setActiveStoryEncounter(null);
    isTutorialBattleActiveRef.current = false;
    setActiveHouseTutorial(null);
    restoreTutorialEquippedSpells();
    setIsLogOpen(false);
  };

  useEffect(() => {
    return () => {
      // Al desmontarse CombatContainer (fuera de combate), liberar todos los timers y estado transitorio.
      cleanupTransientCombatRuntimeRef.current();
    };
  }, []);

  useEffect(() => {
    if (currentScreen !== 'COMBAT') {
      cleanupTransientCombatRuntimeRef.current();
    }
  }, [currentScreen]);

  useEffect(() => {
    if (currentScreen === 'TITLE' || currentScreen === 'SPLASH') {
      setAscendedCutscene(null);
      setSelectBankedCrestModal(null);
      setModalEleccionDoble(null);
      setModalEscalera(null);
      setModalLimiteCriaturas(null);
      setSpellToConfirm(null);
      pendingPostRewardCityExitRef.current = false;
    }
  }, [
    currentScreen,
    setAscendedCutscene,
    setSelectBankedCrestModal,
    setModalEleccionDoble,
    setModalEscalera,
    setModalLimiteCriaturas,
    setSpellToConfirm,
  ]);

  const hasActiveCombatModalForEscape = Boolean(
    showRetireConfirm ||
      spellToConfirm ||
      selectBankedCrestModal ||
      ascendedCutscene ||
      modalEleccionDoble ||
      modalEscalera ||
      modalLimiteCriaturas ||
      tutorialCompletionModal
  );

  useEscapeLayer({
    enabled: currentScreen === 'COMBAT' && hasActiveCombatModalForEscape,
    priority: ESCAPE_PRIORITY.COMBAT_MODAL,
    onEscape: (_e, control) => {
      if (showRetireConfirm) {
        control.consume();
        setShowRetireConfirm(false);
      } else if (spellToConfirm) {
        control.consume();
        cancelSpellCast();
      } else if (selectBankedCrestModal) {
        control.consume();
        setSelectBankedCrestModal(null);
      } else if (ascendedCutscene) {
        control.consume();
        setAscendedCutscene(null);
      } else if (
        modalEleccionDobleRef.current ||
        modalEscaleraRef.current ||
        modalLimiteCriaturasRef.current ||
        tutorialCompletionModal
      ) {
        control.consume();
      }
    },
  });

  useEscapeLayer({
    enabled: currentScreen === 'COMBAT' && Boolean(hechizoEnEspera),
    priority: ESCAPE_PRIORITY.HUD_OVERLAY + 1,
    onEscape: (_e, control) => {
      control.consume();
      cancelSpellCast();
    },
  });

  const handleSafeExitCombatToHub = useStableCallback(() => {
    resetCombatSessionState();
    clearTransientFx();
    setIsLogOpen(false);
    updateManaSync({ J1: 0, J2: 0 });
    const resetMasters = createInitialMasters();
    unitsRef.current = resetMasters;
    setUnits(resetMasters);
    pendingPostRewardCityExitRef.current = false;
    setPendingRewardModal(null);
    setTutorialCompletionModal(null);
    setVictoryAchievementModal(null);
    setShowColiseumUnlockedHub(false);
    setShowSecretUnlockModal(false);
    setPendingLevelUpQueue([]);
    setLevelUpChoiceModal(null);
    setIsCombatLoadingActive(false);
    setIsSurvivalMode(false);
    setIsGladiatorDuelMode(false);
    setGladiatorDuelRival(null);
    setActiveHouseTutorial(null);
    isTutorialBattleActiveRef.current = false;
    restoreTutorialEquippedSpells();
    const returnScreen =
      combatOriginScreenRef.current === 'STORY_MODE'
        ? 'STORY_MODE'
        : combatOriginScreenRef.current === 'CITY_EXPLORATION'
        ? 'CITY_EXPLORATION'
        : 'CAMPAIGN_HUB';
    setCurrentScreen(returnScreen);
    syncGameStatus('START');
  });

  const handleOpenGameMenuModal = useCallback(() => setIsGameMenuOpen(true), [setIsGameMenuOpen]);
  const handleCloseBankedCrestModal = useCallback(
    () => setSelectBankedCrestModal(null),
    [setSelectBankedCrestModal]
  );
  const handleCloseModalLimiteCriaturas = useCallback(() => {}, []);
  const handleCloseRetireConfirm = useCallback(
    () => setShowRetireConfirm(false),
    [setShowRetireConfirm]
  );
  const handleExecuteRetire = useStableCallback(() => {
    setShowRetireConfirm(false);
    handleMasterDefeated(2);
  });
  const handleCloseModalEleccionDoble = useCallback(
    () => cancelInvocation(),
    [cancelInvocation]
  );
  const handleCloseModalEscalera = useCallback(
    () => setModalEscalera(null),
    [setModalEscalera]
  );
  const handleCombatRetireClick = useStableCallback(() => {
    if (
      !activeStoryEncounterRef.current &&
      !activeHouseTutorial &&
      !activeAlleyOpponentRef.current &&
      campaignPhase === 'TOURNAMENT' &&
      !isSurvivalMode &&
      !isGladiatorDuelMode
    ) {
      triggerBattleMessage('¡NO PUEDES RETIRARTE DEL GRAN TORNEO!', '#ef4444');
      gameAudio.playErrorBuzz();
      return;
    }
    gameAudio.playCrispClick();
    setShowRetireConfirm(true);
  });

  const handleBankCrestFromLimit = useStableCallback((lvl: number) => {
    if (!modalLimiteCriaturasRef.current) return;
    const limitSnapshot = modalLimiteCriaturasRef.current;
    setModalLimiteCriaturas(null);
    if (lvl > 0 && lvl < 7) {
      const maestriaVal = limitSnapshot.maestria || 1;
      const stats = calculateCreatureStats(lvl, maestriaVal);
      const catalogEntry = CATALOG_CREATURES_J1.find((c) => c.nivel === lvl);
      const creatureTitle = catalogEntry ? catalogEntry.nombre : `Guardián L${lvl}`;
      const newBankedItem: BankedCrestItem = {
        id: 'bcrest_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        level: lvl,
        maestria: maestriaVal,
        rangoNombre: stats.rangoNombre,
        orbs: [...pendingSummonOrbsRef.current],
        name: creatureTitle,
        catalystHp: catalystBonusesRef.current.hp,
        catalystAtk: catalystBonusesRef.current.atk,
      };
      bankedCrestsJ1Ref.current = [...bankedCrestsJ1Ref.current, newBankedItem];
      setBankedCrestsJ1(bankedCrestsJ1Ref.current);
      const nextFichasState = {
        ...fichasRef.current,
        J1: {
          ...fichasRef.current.J1,
          [lvl]: (fichasRef.current.J1[lvl] || 0) + 1,
        },
      };
      fichasRef.current = nextFichasState;
      setFichas(nextFichasState);
      const nextBankedCount: number = Object.values(nextFichasState.J1).reduce<number>(
        (acc, c) => acc + (typeof c === 'number' ? c : 0),
        0
      );
      const nextMana = updateManaSync((prev) => ({
        ...prev,
        J1: Math.min(10, prev.J1 + 3),
      }));
      if (nextBankedCount >= 5 || nextMana.J1 >= 10) {
        syncAchievementsNow({
          totalBankedCount: nextBankedCount,
          manaJ1: nextMana.J1,
        });
      }
      triggerBattleMessage(`Ficha Lv.${lvl} guardada en tu reserva (+3 Maná)`, '#10b981');
    } else {
      const nextMana = updateManaSync((prev) => ({
        ...prev,
        J1: Math.min(10, prev.J1 + 3),
      }));
      if (nextMana.J1 >= 10) {
        syncAchievementsNow({ manaJ1: nextMana.J1 });
      }
      triggerBattleMessage(`¡Poder del Titán canalizado (+3 Maná)!`, '#fbbf24');
    }
    gameAudio.playCoinPickup();
    cancelInvocation();
    checkTutorialStepProgression('BANK_CREST');
  });

  const handleConvertCrestToMana = useStableCallback(() => {
    if (!modalLimiteCriaturasRef.current) return;
    setModalLimiteCriaturas(null);
    const nextMana = updateManaSync((prev) => ({
      ...prev,
      J1: Math.min(10, prev.J1 + 3),
    }));
    if (nextMana.J1 >= 10) {
      syncAchievementsNow({ manaJ1: nextMana.J1 });
    }
    gameAudio.playPowerupChime();
    triggerBattleMessage(`¡Tirada convertida en +3 Maná Astral!`, '#38bdf8');
    cancelInvocation();
    checkTutorialStepProgression('BANK_CREST');
  });

  const handleChooseLadderBuff = useStableCallback((choice: 'HP' | 'MANA' | 'ATK') => {
    if (!modalEscaleraRef.current) return;
    setModalEscalera(null);
    dispatchCombatPhase({ type: 'COMPLETE_SUMMON_SELECTION' });
    const liveUnits = unitsRef.current.length > 0 ? unitsRef.current : units;
    const king = liveUnits.find((u) => u.dueño === 1 && u.esMaestra);
    if (choice === 'HP') {
      if (king) spawnFloatingText('💧 +3 HP & 🛡️ ESCUDO', king.posicion, '#10b981');
      updateUnitsSync((prev) =>
        prev.map((u) => {
          if (u.dueño === 1 && u.esMaestra) {
            const nextCharges = (u.shieldCharges ?? (u.hasShield ? 1 : 0)) + 1;
            return {
              ...u,
              hpActual: Math.min(u.hpMax, u.hpActual + 3),
              hasShield: true,
              shieldCharges: nextCharges,
            };
          }
          return u;
        })
      );
      gameAudio.playPowerupChime();
      triggerHapticFeedback([30, 40]);
      triggerBattleMessage(
        '🛡️ ¡BÁLSAMO REAL! El Soberano recupera +3 HP y activa Escudo Arcano.',
        '#10b981'
      );
    } else if (choice === 'MANA') {
      if (king) spawnFloatingText('⚡ +2 MANÁ', king.posicion, '#38bdf8');
      const nextMana = updateManaSync((prev) => ({
        ...prev,
        J1: Math.min(10, prev.J1 + 2),
      }));
      if (nextMana.J1 >= 10) {
        syncAchievementsNow({ manaJ1: nextMana.J1 });
      }
      gameAudio.playCoinPickup();
      triggerHapticFeedback([30, 40]);
      triggerBattleMessage(
        '⚡ ¡SOBRECARGA ARCANA! Has obtenido +2 de Maná inmediato.',
        '#38bdf8'
      );
    } else if (choice === 'ATK') {
      const updatedUnits = updateUnitsSync((prev) =>
        prev.map((u) => (u.dueño === 1 ? { ...u, daño: u.daño + 1 } : u))
      );
      updatedUnits
        .filter((u) => u.dueño === 1)
        .forEach((u) => {
          spawnFloatingText('⚔️ +1 ATK', u.posicion, '#f43f5e');
        });
      gameAudio.playSwordClash();
      triggerHapticFeedback([30, 40]);
      triggerBattleMessage(
        '⚔️ ¡FERVOR MARCIAL! Todas tus piezas aliadas ganan +1 de Ataque.',
        '#f43f5e'
      );
    }
    checkTutorialStepProgression('LADDER_CHOICE');
  });

  const handleFinishTutorialEarly = useStableCallback(() => {
    const exitPos = currentVisitedHouse ? getHouseSafeExitPos(currentVisitedHouse) : null;
    if (exitPos) {
      setLastCityPlayerPos(exitPos);
    }
    if (
      activeHouseTutorial &&
      !completedHouseTutorials.includes(activeHouseTutorial.houseId)
    ) {
      const updated = [...completedHouseTutorials, activeHouseTutorial.houseId];
      setCompletedHouseTutorials(updated);
      setAchievementsInternal((prev) =>
        prev.map((a) =>
          a.id === 'ach_all_tutorials'
            ? { ...a, progress: Math.min(12, updated.length), isUnlocked: updated.length >= 12 }
            : a
        )
      );
      if (updated.length >= 12) {
        syncSovereignUnlocksNow({ completedHouseTutorialsCount: updated.length });
      }
    }
    resetCombatSessionState();
    clearTransientFx();
    updateManaSync({ J1: 0, J2: 0 });
    const resetMasters = createInitialMasters();
    unitsRef.current = resetMasters;
    setUnits(resetMasters);
    setActiveHouseTutorial(null);
    isTutorialBattleActiveRef.current = false;
    restoreTutorialEquippedSpells();
    setCurrentScreen('CITY_EXPLORATION');
    syncGameStatus('START');
    gameAudio.playVictoryFanfare();
  });

  const hasCombatLocalBlockingModal = Boolean(
    modalEleccionDoble ||
      modalEscalera ||
      showRetireConfirm ||
      selectBankedCrestModal ||
      modalLimiteCriaturas ||
      spellToConfirm ||
      ascendedCutscene ||
      tutorialCompletionModal
  );

  const isOverlayBlockingHud = Boolean(
    isAnyAppGlobalModalOpen || hasCombatLocalBlockingModal || Boolean(inspectedCreature)
  );

  return (
    <>
      {currentScreen === 'COMBAT' && (!isCombatLoadingActive || isCombatBoardReady) && (
        <ErrorBoundary
          key="eb_combat"
          fallbackTitle="ERROR EN LA ARENA DE COMBATE 3D"
          fallbackMessage="Ocurrió un error al cargar el tablero o los modelos 3D del combate."
          onResetToSafeScreen={handleSafeExitCombatToHub}
        >
          <CombatArenaView
            units={units}
            selectedUnitId={selectedUnitId}
            cellMov={cellMov}
            cellAtq={cellAtq}
            cellInv={cellInv}
            rollingDiceAnimation={rollingDiceAnimation}
            specialRunes={specialRunes}
            resultadoDados={resultadoDados}
            cityTimeOfDay={cityTimeOfDay}
            isGameMenuOpen={isGameMenuOpen}
            isHowToPlayOpen={isHowToPlayOpen}
            isCombatLoadingActive={isCombatLoadingActive}
            gameStateStatus={gameStateStatus}
            onTileClick={handleTileClick}
            onUnitClick={handleUnitClick}
            jugadorActivo={jugadorActivo}
            mana={mana}
            playerName={playerName}
            dadosLanzados={dadosLanzados}
            isCombatActionLocked={isCombatActionLocked || isAiRunningRef.current}
            onRollDice={rollTurnDice}
            invocacionPendiente={invocacionPendiente}
            nivelPendiente={nivelPendiente}
            esTransmutacionDirecta={esTransmutacionDirecta}
            isBankedSummonPending={isBankedSummonPending}
            onBankCrest={bankLevelCrest}
            onCancelInvocation={cancelInvocation}
            onSummonWithMana={summonWithMana}
            equippedSpells={equippedSpells}
            hechizoEnEspera={hechizoEnEspera}
            onSelectSpell={selectSpell}
            onCancelSpell={cancelSpellCast}
            lastPlayerMoveAction={lastPlayerMoveAction}
            onUndoMove={undoLastPlayerMove}
            onPassTurn={passTurn}
            onRetire={handleCombatRetireClick}
            campaignPhase={campaignPhase}
            isTutorialBattle={Boolean(activeHouseTutorial)}
            isAlleyBattle={Boolean(activeAlleyOpponent)}
            isSurvivalMode={isSurvivalMode}
            isGladiatorDuelMode={isGladiatorDuelMode}
            fichas={fichas}
            onSummonBankedCrest={summonBankedCrest}
            currentOpponentId={currentOpponentId}
            selectBankedCrestModal={selectBankedCrestModal}
            onCloseBankedCrestModal={handleCloseBankedCrestModal}
            onExecuteSummonFromBank={executeSummonFromBank}
            modalLimiteCriaturas={modalLimiteCriaturas}
            onCloseModalLimiteCriaturas={handleCloseModalLimiteCriaturas}
            onBankCrestFromLimit={handleBankCrestFromLimit}
            onConvertCrestToMana={handleConvertCrestToMana}
            showRetireConfirm={showRetireConfirm}
            onCloseRetireConfirm={handleCloseRetireConfirm}
            onExecuteRetire={handleExecuteRetire}
            modalEleccionDoble={modalEleccionDoble}
            onCloseModalEleccionDoble={handleCloseModalEleccionDoble}
            onSummonDouble={handleChooseInvocar}
            onBankDouble={handleChooseGuardar}
            modalEscalera={modalEscalera}
            onCloseModalEscalera={handleCloseModalEscalera}
            onChooseLadderBuff={handleChooseLadderBuff}
            spellToConfirm={spellToConfirm}
            onCloseSpellToConfirm={cancelSpellCast}
            onConfirmCastSpell={confirmSpellCast}
            emergentGladiatorBark={emergentGladiatorBark}
            setEmergentGladiatorBark={setEmergentGladiatorBark}
            activeHouseTutorial={activeHouseTutorial}
            tutorialCurrentStep={tutorialCurrentStep}
            completedHouseTutorials={completedHouseTutorials}
            onFinishTutorialEarly={handleFinishTutorialEarly}
            onOpenGameMenu={handleOpenGameMenuModal}
            onExitToHub={handleSafeExitCombatToHub}
            isOverlayBlockingHud={isOverlayBlockingHud}
          />
        </ErrorBoundary>
      )}

      {showDevPanel && (
        <DevTestingPanel
          onClose={() => setShowDevPanel(false)}
          onAddGold={() => {
            setPlayerGold((g) => g + 500);
            gameAudio.playCoinPickup();
          }}
          onMaxMana={() => {
            updateManaSync({ J1: 10, J2: 10 });
            gameAudio.playPowerupChime();
          }}
          onDamageAiMaster={() => {
            const enemyMaster = unitsRef.current.find((u) => u.dueño === 2 && u.esMaestra);
            if (enemyMaster && enemyMaster.hpActual > 0) {
              const nextHp = Math.max(0, enemyMaster.hpActual - 8);
              recordBattleCombatStat({
                damageDealt: Math.min(8, enemyMaster.hpActual),
                enemiesDefeated: nextHp <= 0 ? 1 : 0,
              });
              updateUnitsSync((prev) =>
                prev.map((u) => (u.id === enemyMaster.id ? { ...u, hpActual: nextHp } : u))
              );
              spawnFloatingText('-8 HP', enemyMaster.posicion, '#ef4444');
              gameAudio.playSwordClash();
              if (nextHp <= 0) {
                setShowDevPanel(false);
                handleMasterDefeated(1);
              }
            }
          }}
          onInvokeTitan={() => {
            setNivelPendiente(7);
            setMaestriaPendiente(6);
            invocacionPendienteRef.current = true;
            setInvocacionPendiente(true);
            markInvocationZones(7);
          }}
        />
      )}

      <CombatPreloaderScreen
        isOpen={isCombatLoadingActive}
        encounterTitle={combatLoadingMeta?.title || 'Arena de Combate'}
        encounterSubtitle={combatLoadingMeta?.subtitle}
        accentColor={combatLoadingMeta?.accent || '#f59e0b'}
        bgUrl={combatLoadingMeta?.bgUrl}
        bgCandidates={combatLoadingMeta?.bgCandidates}
        isForgeUnlocked={unlockedCampaigns.includes(3)}
        isStoryTransition={Boolean(activeStoryEncounter)}
        onBoardReady={() => setIsCombatBoardReady(true)}
        onCancel={() => {
          if (!isCombatEnvironmentLoadSettled()) {
            disposeCombatBoardAsset(true);
            setIsCombatBoardReady(false);
          }
          if (
            campaignPhase === 'TOURNAMENT' &&
            !isSurvivalMode &&
            !isGladiatorDuelMode &&
            Boolean(activeTournamentContender)
          ) {
            if (tournamentRound === 1) {
              clearTournamentSnapshot(activeCampaignIndex);
              setPendingTournamentContender(null);
            } else {
              setPendingTournamentContender(activeTournamentContender);
            }
          }
          resetCombatSessionState();
          updateManaSync({ J1: 0, J2: 0 });
          const resetMasters = createInitialMasters();
          unitsRef.current = resetMasters;
          setUnits(resetMasters);
          setIsLogOpen(false);
          setIsCombatLoadingActive(false);
          setIsSurvivalMode(false);
          setIsGladiatorDuelMode(false);
          setGladiatorDuelRival(null);
          const targetScreen = combatOriginScreenRef.current || 'CAMPAIGN_HUB';
          if (targetScreen === 'COLISEUM_INTERIOR') {
            setLastCityPlayerPos([0, 0, -32.0]);
          }
          setCurrentScreen(targetScreen);
          syncGameStatus('START');
        }}
        onLoaded={() => {
          setIsCombatBoardReady(true);
          setIsCombatLoadingActive(false);
          if (specialRunes.length > 0) {
            setTimeout(() => {
              triggerBattleMessage(
                isSurvivalMode
                  ? `🔥 ¡COLISEO AVANZADO: EL SUELO ARDE CON ${specialRunes.length} RUNAS MÍSTICAS DE PODER!`
                  : `🔮 ¡EL TABLERO CONTIENE ${specialRunes.length} CASILLAS CON RUNAS MÍSTICAS (Fuego, Curación o Maná)!`,
                isSurvivalMode ? '#f43f5e' : activeCampaignIndex === 3 ? '#22d3ee' : '#f97316'
              );
            }, 600);
          }
        }}
      />

      <ColiseumDifficultyModal
        isOpen={isColiseumDifficultyModalOpen}
        onClose={() => setIsColiseumDifficultyModalOpen(false)}
        survivalDifficulty={survivalDifficulty}
        setSurvivalDifficulty={setSurvivalDifficulty}
        onStartSurvival={(diff) => {
          setIsColiseumDifficultyModalOpen(false);
          if (!checkDeckComplete('entrar al Coliseo')) {
            return;
          }
          gameAudio.playConfirmSelect();
          setIsSurvivalMode(true);
          setSurvivalWave(1);
          setSurvivalDifficulty(diff);
          lastPlayedSurvivalDifficultyRef.current = diff;
          enterCombat('survival_wave_1', undefined, undefined, {
            isSurvival: true,
            survivalDiff: diff,
            survivalWave: 1,
          });
          triggerBattleMessage(`¡ENTRANDO AL COLISEO EN MODO ${diff}!`, '#f43f5e');
        }}
        MAIN_RAW_BASE={MAIN_RAW_BASE}
        MAIN_CDN_BASE={MAIN_CDN_BASE}
      />

      {isGladiatorDuelModalOpen && (
        <GladiatorDuelModal
          playerGold={playerGold}
          activeCampaignIndex={activeCampaignIndex}
          unlockedCampaigns={unlockedCampaigns}
          completedCampaigns={Object.entries(campaignsProgress)
            .filter(([, p]) => Boolean(p?.completed))
            .map(([idx]) => Number(idx))}
          unlockedGladiators={defeatedTournamentContenders}
          onStartDuel={(contender, handicap) => {
            setIsGladiatorDuelModalOpen(false);
            if (!checkDeckComplete('entrar al Duelo de Gladiadores')) {
              return;
            }
            gameAudio.playConfirmSelect();
            setIsGladiatorDuelMode(true);
            setGladiatorDuelRival(contender);
            setGladiatorDuelHandicap(handicap);
            enterCombat(`duel_${contender.id}`, undefined, contender, {
              isGladiatorDuel: true,
              duelRival: contender,
              duelHandicap: handicap,
            });
            triggerBattleMessage(
              `⚔️ ¡DUELO DE GLADIADORES: ${contender.name.toUpperCase()} [${handicap}]!`,
              '#f59e0b'
            );
          }}
          onClose={() => setIsGladiatorDuelModalOpen(false)}
        />
      )}

      <BattleEndOverlays
        battleStats={battleCombatStats}
        pendingRewardModal={pendingRewardModal}
        setPendingRewardModal={setPendingRewardModal}
        activeCampaignIndex={activeCampaignIndex}
        playerLevel={playerLevel}
        setPlayerDeck={setPlayerDeck}
        setOrbBank={setOrbBank}
        setLevelUpChoiceModal={setLevelUpChoiceModal}
        onTriggerLevelUps={enqueueLevelUps}
        isLevelUpChoiceModalOpen={Boolean(levelUpChoiceModal)}
        triggerNotification={(text, color) => triggerBattleMessage(text, color)}
        victoryAchievementModal={victoryAchievementModal}
        onContinueFromVictoryAchievement={() => {
          clearTransientFx();
          setVictoryAchievementModal(null);
          setLastVictoryGoldReward(null);
          setLastVictoryExpReward(null);
          setJustCrownedChampion(false);
          setTournamentRound(1);
          setCurrentScreen('CITY_EXPLORATION');
          syncGameStatus('START');
          gameAudio.playVictoryFanfare();
        }}
        tutorialCompletionModal={tutorialCompletionModal}
        onCloseTutorialCompletion={() => {
          gameAudio.playConfirmSelect();
          clearTransientFx();
          if (tutorialCompletionModal?.exitPos) {
            setLastCityPlayerPos(tutorialCompletionModal.exitPos);
          }
          setModalEscalera(null);
          setTutorialCompletionModal(null);
          setActiveHouseTutorial(null);
          isTutorialBattleActiveRef.current = false;
          restoreTutorialEquippedSpells();
          setActiveCityDialogue(null);
          setCurrentScreen('CITY_EXPLORATION');
          syncGameStatus('START');
        }}
        showColiseumUnlockedHub={showColiseumUnlockedHub}
        onContinueFromColiseumUnlocked={() => {
          clearTransientFx();
          setShowColiseumUnlockedHub(false);
          setLastVictoryGoldReward(null);
          setLastVictoryExpReward(null);
          setCurrentScreen('CITY_EXPLORATION');
          syncGameStatus('START');
          gameAudio.playConfirmSelect();
        }}
        showDefeatResultModal={showDefeatResultModal}
        onCloseDefeatResult={() => {
          const wasTutorial = Boolean(activeHouseTutorial);
          const wasStory = Boolean(activeStoryEncounter);
          const houseExitPos = currentVisitedHouse
            ? getHouseSafeExitPos(currentVisitedHouse)
            : null;
          clearTransientFx();
          setShowDefeatResultModal(false);
          setActiveHouseTutorial(null);
          isTutorialBattleActiveRef.current = false;
          restoreTutorialEquippedSpells();
          if (wasStory) {
            const storyReturn =
              combatOriginScreenRef.current === 'CITY_EXPLORATION'
                ? 'CITY_EXPLORATION'
                : 'STORY_MODE';
            activeStoryEncounterRef.current = null;
            setActiveStoryEncounter(null);
            setCurrentScreen(storyReturn);
          } else if (wasTutorial) {
            if (houseExitPos) setLastCityPlayerPos(houseExitPos);
            setCurrentScreen('CITY_EXPLORATION');
          } else if (isGladiatorDuelMode) {
            setIsGladiatorDuelMode(false);
            setGladiatorDuelRival(null);
            setLastCityPlayerPos([0, 0, -32.0]);
            setCurrentScreen('COLISEUM_INTERIOR');
          } else if (isSurvivalMode) {
            setIsSurvivalMode(false);
            if (survivalOriginScreen === 'CAMPAIGN_HUB') {
              setCurrentScreen('CAMPAIGN_HUB');
            } else {
              setLastCityPlayerPos([0, 0, -32.0]);
              setCurrentScreen('COLISEUM_INTERIOR');
            }
          } else if (
            currentScreen === 'COMBAT' &&
            campaignPhase === 'TOURNAMENT' &&
            !activeAlleyOpponentRef.current
          ) {
            setLastCityPlayerPos([0, 0, -32.0]);
            setCurrentScreen('COLISEUM_INTERIOR');
          } else {
            if (lastChallengedNpcCoordRef.current) {
              setLastCityPlayerPos(lastChallengedNpcCoordRef.current);
            }
            setCurrentScreen('CITY_EXPLORATION');
          }
          syncGameStatus('START');
        }}
        showDrawResultModal={showDrawResultModal}
        onCloseDrawResult={() => {
          const wasTutorial = Boolean(activeHouseTutorial);
          const wasStory = Boolean(activeStoryEncounter);
          const houseExitPos = currentVisitedHouse
            ? getHouseSafeExitPos(currentVisitedHouse)
            : null;
          clearTransientFx();
          setShowDrawResultModal(false);
          setActiveHouseTutorial(null);
          isTutorialBattleActiveRef.current = false;
          restoreTutorialEquippedSpells();
          if (wasStory) {
            const storyReturn =
              combatOriginScreenRef.current === 'CITY_EXPLORATION'
                ? 'CITY_EXPLORATION'
                : 'STORY_MODE';
            activeStoryEncounterRef.current = null;
            setActiveStoryEncounter(null);
            setCurrentScreen(storyReturn);
          } else if (wasTutorial) {
            if (houseExitPos) setLastCityPlayerPos(houseExitPos);
            setCurrentScreen('CITY_EXPLORATION');
          } else if (isGladiatorDuelMode) {
            setIsGladiatorDuelMode(false);
            setGladiatorDuelRival(null);
            setLastCityPlayerPos([0, 0, -32.0]);
            setCurrentScreen('COLISEUM_INTERIOR');
          } else if (isSurvivalMode) {
            setIsSurvivalMode(false);
            if (survivalOriginScreen === 'CAMPAIGN_HUB') {
              setCurrentScreen('CAMPAIGN_HUB');
            } else {
              setLastCityPlayerPos([0, 0, -32.0]);
              setCurrentScreen('COLISEUM_INTERIOR');
            }
          } else if (
            currentScreen === 'COMBAT' &&
            campaignPhase === 'TOURNAMENT' &&
            !activeAlleyOpponentRef.current
          ) {
            setLastCityPlayerPos([0, 0, -32.0]);
            setCurrentScreen('COLISEUM_INTERIOR');
          } else {
            if (lastChallengedNpcCoordRef.current) {
              setLastCityPlayerPos(lastChallengedNpcCoordRef.current);
            }
            setCurrentScreen('CITY_EXPLORATION');
          }
          syncGameStatus('START');
        }}
        isGladiatorDuelMode={isGladiatorDuelMode}
        gladiatorDuelRival={gladiatorDuelRival}
        gladiatorDuelHandicap={gladiatorDuelHandicap}
        isSurvivalMode={isSurvivalMode}
        survivalWave={survivalWave}
        survivalDifficulty={survivalDifficulty}
        campaignPhase={campaignPhase}
        isAlleyBattle={Boolean(activeAlleyOpponent)}
        isTutorialBattle={Boolean(activeHouseTutorial)}
        isStoryBattle={Boolean(activeStoryEncounter)}
        activeStoryEncounter={activeStoryEncounter}
        survivalOriginScreen={survivalOriginScreen}
        isVictoryOverlayOpen={
          gameStateStatus === 'VICTORY' && !pendingPostRewardCityExitRef.current
        }
        survivalHighScore={survivalHighScore}
        tournamentRound={tournamentRound}
        completedTournamentRound={
          activeTournamentContender?.phaseRound ??
          (justCrownedChampion ? 3 : Math.max(1, tournamentRound - 1))
        }
        activeTournamentContender={activeTournamentContender}
        nextTournamentContender={(() => {
          if (campaignPhase !== 'TOURNAMENT' || !activeTournamentContender || justCrownedChampion) {
            return null;
          }
          if (pendingTournamentContender && pendingTournamentContender.phaseRound === tournamentRound) {
            return pendingTournamentContender;
          }
          const roster = getTournamentRosterForCampaign(activeCampaignIndex);
          const roundContenders = roster.filter((c) => c.phaseRound === tournamentRound);
          const undefeated = roundContenders.filter(
            (c) => !defeatedTournamentContenders.includes(c.id)
          );
          return undefeated[0] || roundContenders[0] || null;
        })()}
        defeatedAlleyOpponentsCount={defeatedAlleyOpponents.length}
        isCampaignAlreadyCompleted={Boolean(campaignsProgress[activeCampaignIndex]?.completed)}
        tournamentCompletionsCount={campaignsProgress[activeCampaignIndex]?.completionsCount || 0}
        victoryRewardGold={lastVictoryGoldReward}
        victoryRewardExp={lastVictoryExpReward}
        isChampionOfCampaign={justCrownedChampion}
        onFinishAlleyReward={(willOpenLevelUp) => {
          if (showColiseumUnlockedHub) {
            pendingPostRewardCityExitRef.current = false;
            return;
          }
          if (willOpenLevelUp) {
            pendingPostRewardCityExitRef.current = true;
          } else {
            clearTransientFx();
            pendingPostRewardCityExitRef.current = false;
            setLastVictoryGoldReward(null);
            setLastVictoryExpReward(null);
            setCurrentScreen('CITY_EXPLORATION');
            syncGameStatus('START');
          }
        }}
        onVictoryContinue={() => {
          clearTransientFx();
          const isCampCompleted = Boolean(campaignsProgress[activeCampaignIndex]?.completed);
          if (isSurvivalMode) {
            syncGameStatus('START');
            enterCombat(`survival_wave_${survivalWave}`, undefined, undefined, {
              isSurvival: true,
              survivalDiff: survivalDifficulty,
              survivalWave: survivalWave,
            });
            triggerBattleMessage(`🔥 ¡COLISEO INFINITO: OLEADA ${survivalWave}!`, '#fbbf24');
          } else if (
            !isGladiatorDuelMode &&
            !isCampCompleted &&
            (showColiseumUnlockedHub ||
              (defeatedAlleyOpponents.length >= 12 &&
                tournamentRound === 1 &&
                !activeTournamentContender))
          ) {
            setLastVictoryGoldReward(null);
            setLastVictoryExpReward(null);
            setCurrentScreen('CITY_EXPLORATION');
            syncGameStatus('START');
          } else if (
            !isGladiatorDuelMode &&
            campaignPhase === 'TOURNAMENT' &&
            activeTournamentContender &&
            !justCrownedChampion
          ) {
            syncGameStatus('START');
            startCampaignEncounter();
          } else {
            const wasChampionVictory = justCrownedChampion;
            setIsGladiatorDuelMode(false);
            setGladiatorDuelRival(null);
            setLastVictoryGoldReward(null);
            setLastVictoryExpReward(null);
            setJustCrownedChampion(false);
            if (wasChampionVictory) {
              setTournamentRound(1);
            }
            setCurrentScreen('CITY_EXPLORATION');
            syncGameStatus('START');
          }
        }}
        onVictoryReturnFromStory={() => {
          const storyReturn =
            combatOriginScreenRef.current === 'CITY_EXPLORATION'
              ? 'CITY_EXPLORATION'
              : 'STORY_MODE';
          clearTransientFx();
          activeStoryEncounterRef.current = null;
          setActiveStoryEncounter(null);
          setLastVictoryGoldReward(null);
          setLastVictoryExpReward(null);
          setCurrentScreen(storyReturn);
          syncGameStatus('START');
        }}
        onVictoryReturnToColiseumDuel={() => {
          clearTransientFx();
          setIsGladiatorDuelMode(false);
          setGladiatorDuelRival(null);
          setLastVictoryGoldReward(null);
          setLastVictoryExpReward(null);
          setLastCityPlayerPos((prev) => (prev && prev[2] < -10 ? prev : [0, 0, -20]));
          setCurrentScreen('COLISEUM_INTERIOR');
          syncGameStatus('START');
        }}
        onVictoryReturnFromSurvival={() => {
          clearTransientFx();
          setIsSurvivalMode(false);
          setLastVictoryGoldReward(null);
          setLastVictoryExpReward(null);
          if (survivalOriginScreen === 'CAMPAIGN_HUB') {
            setCurrentScreen('CAMPAIGN_HUB');
          } else {
            setLastCityPlayerPos((prev) => (prev && prev[2] < -10 ? prev : [0, 0, -20]));
            setCurrentScreen('COLISEUM_INTERIOR');
          }
          syncGameStatus('START');
        }}
      />

      {ascendedCutscene &&
        !modalLimiteCriaturas &&
        gameStateStatus === 'PLAYING' &&
        !showDefeatResultModal &&
        !showDrawResultModal && (
          <AscendedCutsceneOverlay
            cutscene={ascendedCutscene}
            onClose={() => setAscendedCutscene(null)}
          />
        )}

      {currentScreen === 'COMBAT' && (
        <GlobalBattleToastSlot visibleOutsideCombat={isOverlayBlockingHud} />
      )}
    </>
  );
};
