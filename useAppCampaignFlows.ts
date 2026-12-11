import React, { useCallback, useRef } from 'react';
import { gameAudio, GameState } from './utils';
import { getConfig } from './constants';
import { ResidentialHouseData, getHouseSafeExitPos } from './MedievalHouse';
import { StoryEncounterCombatContext, StoryId } from './storyModeTypes';
import { isCityEnvironmentLoadSettled } from './cityEnvironmentPreloader';
import { createInitialMasters } from './combatSetupHelpers';
import { ColiseumDifficulty } from './types';
import { INITIAL_TIERED_ACHIEVEMENTS } from './AchievementsModal';
import { CombatContainerApi } from './CombatContainer';
import { InspectedCreatureData } from './SecondaryModals';
import { CampaignProgressData } from './playerPersistenceStore';
import {
  getTodayDateKey,
  getOrRotateDailyContracts,
  MASTER_CONTRACTS_POOL,
} from './dailyContractSystem';
import { buildCampaignLoadingMeta } from './ScreenBackgrounds';
import { useUiNavigation } from './UiNavigationContext';
import { useCampaignPlayer } from './CampaignPlayerContext';
import { useCombatShellMeta } from './CombatStateContext';
import { useCombatActions } from './CombatActionsContext';
import {
  createInitialForgeInventory,
  createDefaultDeckPresets,
  createInitialCampaignRng,
  createInitialCampaignsProgress,
  generateNewCampaignDeck,
  CampaignExecutionStatus,
} from './useCampaignPersistence';
import { buildShinEndgameBundle } from './shinUnlockAll';
import { getResolvedBuildingSafeExitPos } from './cityLayoutStore';

export type PendingCombatLaunchRequest =
  | { kind: 'CAMPAIGN'; specificOppId?: string; npcWorldPos?: [number, number, number] }
  | { kind: 'STORY'; storyCtx: StoryEncounterCombatContext; fromStoryCity: boolean }
  | { kind: 'HOUSE_TUTORIAL'; house: ResidentialHouseData };

export interface UseAppCampaignFlowsParams {
  combatApiRef: React.MutableRefObject<CombatContainerApi | null>;
  setPendingCombatLaunch: React.Dispatch<React.SetStateAction<PendingCombatLaunchRequest | null>>;
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStatusRef: React.MutableRefObject<GameState['status']>;
  syncGameStatus: (nextStatus: GameState['status']) => void;
  returnToMenuAfterModalRef: React.MutableRefObject<boolean>;
  inspectedCreature: InspectedCreatureData | null;
  setInspectedCreature: React.Dispatch<React.SetStateAction<InspectedCreatureData | null>>;
}

export function useAppCampaignFlows({
  combatApiRef,
  setPendingCombatLaunch,
  gameState,
  setGameState,
  gameStatusRef,
  syncGameStatus,
  returnToMenuAfterModalRef,
  inspectedCreature,
  setInspectedCreature,
}: UseAppCampaignFlowsParams) {
  const {
    currentScreen,
    setCurrentScreen,
    currentScreenRef,
    setPreviousScreenBeforeShop,
    setPreviousScreenBeforeWorkshop,
    setPreviousScreenBeforeSpellbook,
    isCampaignLoadingActive,
    setIsCampaignLoadingActive,
    setIsCityModelsReady,
    setIsCitySceneReady,
    setCitySceneError,
    setLoadingCampaignMeta,
    isCombatLoadingActive,
    setIsCombatLoadingActive,
    setCombatLoadingMeta,
    setTavernActiveDialogue,
    setIsTavernContractBoardOpen,
    setIsHouseDialogueOpen,
    setShopActiveDialogue,
    setWorkshopActiveDialogue,
    setColiseumActiveDialogue,
    setCurrentVisitedHouse,
    setLastCityPlayerPos,
    setActiveCityDialogue,
    isStoryCityMode,
    setIsStoryCityMode,
    setActiveStoryId,
    clearInteriorDialogues,
    isGameMenuOpen,
    setIsGameMenuOpen,
    isHowToPlayOpen,
    isCampaignSelectorOpen,
    setIsCampaignSelectorOpen,
    showExitConfirmModal,
    setShowExitConfirmModal,
    showReturnTitleConfirmModal,
    setShowReturnTitleConfirmModal,
    showResetConfirmModal,
    setShowResetConfirmModal,
    isCodexOpen,
    setIsCodexOpen,
    showDevPanel,
    showNameModal,
    setShowNameModal,
    secretCodeActivatedModal,
    setSecretCodeActivatedModal,
    isTrophyModalOpen,
    isTieredModalOpen,
    isColiseumDifficultyModalOpen,
    isMasterPieceModalOpen,
    isAssetDownloaderOpen,
    isGladiatorDuelModalOpen,
    deckFullModal,
    isStatsModalOpen,
    showDefeatResultModal,
    showDrawResultModal,
    showSecretUnlockModal,
    setShowSecretUnlockModal,
    showColiseumUnlockedHub,
    setShowColiseumUnlockedHub,
  } = useUiNavigation();

  const combatShellMeta = useCombatShellMeta();
  const {
    setTutorialCompletionModal,
    isTutorialBattleActiveRef,
    setActiveHouseTutorial,
    tutorialSavedEquippedSpellsRef,
    triggerBattleMessage,
    setCombatLock,
    setUnits,
    unitsRef,
    setFichas,
    updateManaSync,
    setIsSurvivalMode,
    setSurvivalWave,
    setIsGladiatorDuelMode,
    setGladiatorDuelRival,
    setJustCrownedChampion,
    setActiveTournamentContender,
    setPendingTournamentContender,
    setActiveAlleyOpponent,
    activeAlleyOpponentRef,
    lastChallengedNpcCoordRef,
    resetCombatState,
    clearAiTimeouts,
    clearCombatFxTimeouts,
    clearTransientFx,
  } = useCombatActions();

  const {
    setAchievements,
    setAchievementsInternal,
    setTieredAchievementsInternal,
    tieredAchievementsRef,
    clearPendingAchievementToasts,
    claimingTierKeysRef,
    claimingTrophyIdsRef,
    lockedCampaignAlertModal,
    setLockedCampaignAlertModal,
    nameInput,
    setNameInput,
    assignedSummary,
    setAssignedSummary,
    victoryAchievementModal,
    setVictoryAchievementModal,
    pendingRewardModal,
    setPendingRewardModal,
    deckIncompleteModal,
    restoreTutorialEquippedSpells,
    checkDeckComplete,
    syncSovereignUnlocksNow,
    setForgeInventory,
    setActiveDeckPresetIndex,
    setDeckPresets,
    setPlayerDeck,
    playerDeckRef,
    setOrbBank,
    orbBankRef,
    setUnlockedSpells,
    unlockedSpellsRef,
    setMaxSpellSlots,
    setEquippedSpells,
    setForgeMasteryLevel,
    setForgeMasteryExp,
    setForgeTotalAttempts,
    setForgeTotalSuccesses,
    setPlayerName,
    setPlayerGold,
    setPlayerExp,
    setPlayerLevel,
    setMaxPlayerHp,
    setMasterAtkBonus,
    setMasterStartingManaBonus,
    setMasterShieldChargeLevel,
    setMasterCustomization,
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
    campaignPhase,
    setCampaignPhase,
    alleyCurrentFight,
    setAlleyCurrentFight,
    tournamentRound,
    setTournamentRound,
    defeatedAlleyOpponents,
    setDefeatedAlleyOpponents,
    setDefeatedTournamentContenders,
    setCampaign1LossCount,
    setTournamentSavedSnapshot,
    tournamentSavedSnapshot,
    setStatsWon,
    setStatsCampaignLosses,
    setStatsColiseumLosses,
    setStatsMinionsSummoned,
    setStatsTitansAwakened,
    setSurvivalHighScore,
    setSurvivalHighScoresByDifficulty,
    survivalHighScoresByDifficultyRef,
    setCompletedHouseTutorials,
    resetStoryProgress,
    dailyContracts,
    dailyContractsRef,
    dailyContractsDateRef,
    setDailyContractsInternal,
    syncDailyContractsForToday,
    levelUpChoiceModal,
    setLevelUpChoiceModal,
    setPendingLevelUpQueue,
    hasStartedAnyCampaign,
    setHasStartedAnyCampaign,
    hasSavedGame,
    setHasSavedGame,
    setHasEnteredCampaignSession,
    loadProgressEpochRef,
    checkHasActualSavedGame,
    showSaveConfirmModal,
    saveProgress,
    loadSavedProgress,
  } = useCampaignPlayer();

  const showNameModalRef = useRef(showNameModal);
  showNameModalRef.current = showNameModal;

  const isUnresolvedTournament = Boolean(
    campaignPhase === 'TOURNAMENT' &&
      !combatShellMeta.justCrownedChampion &&
      (tournamentRound > 1 || Boolean(tournamentSavedSnapshot))
  );

  const isSaveBlockedByTournament = Boolean(
    isUnresolvedTournament ||
      (campaignPhase === 'TOURNAMENT' &&
        currentScreen === 'COMBAT' &&
        !combatShellMeta.justCrownedChampion &&
        combatShellMeta.hasActiveTournamentContender &&
        !combatShellMeta.isSurvivalMode &&
        !combatShellMeta.isGladiatorDuelMode &&
        !combatShellMeta.hasActiveHouseTutorial &&
        !combatShellMeta.hasActiveAlleyOpponent)
  );

  const isStoryModeContext = Boolean(
    currentScreen === 'STORY_MODE' ||
      isStoryCityMode ||
      (currentScreen === 'COMBAT' && combatShellMeta.hasActiveStoryEncounter)
  );

  const isAnyGlobalModalOpen = Boolean(
    isGameMenuOpen ||
      isCodexOpen ||
      isTrophyModalOpen ||
      isTieredModalOpen ||
      isStatsModalOpen ||
      showSaveConfirmModal ||
      showExitConfirmModal ||
      showReturnTitleConfirmModal ||
      showResetConfirmModal ||
      lockedCampaignAlertModal ||
      secretCodeActivatedModal ||
      assignedSummary ||
      isHowToPlayOpen ||
      isCampaignSelectorOpen ||
      isCampaignLoadingActive ||
      isCombatLoadingActive ||
      isColiseumDifficultyModalOpen ||
      isMasterPieceModalOpen ||
      isAssetDownloaderOpen ||
      isGladiatorDuelModalOpen ||
      showNameModal ||
      showSecretUnlockModal ||
      showColiseumUnlockedHub ||
      showDefeatResultModal ||
      showDrawResultModal ||
      victoryAchievementModal ||
      pendingRewardModal ||
      deckFullModal ||
      deckIncompleteModal ||
      inspectedCreature ||
      levelUpChoiceModal ||
      showDevPanel ||
      gameState.status === 'VICTORY' ||
      gameState.status === 'GAME_OVER' ||
      gameState.status === 'PAUSED'
  );

  const handleOpenContextualSave = useCallback(() => {
    if (isStoryModeContext) {
      saveProgress('STORY');
      return;
    }
    if (
      currentScreen === 'CAMPAIGN_HUB' ||
      currentScreen === 'WORKSHOP' ||
      currentScreen === 'SHOP' ||
      currentScreen === 'FORGE' ||
      currentScreen === 'SPELLBOOK' ||
      currentScreen === 'CODEX_BOOK'
    ) {
      saveProgress('CHOOSE');
      return;
    }
    saveProgress('CAMPAIGN');
  }, [currentScreen, isStoryModeContext, saveProgress]);

  const handleReturnToHub = useCallback(() => {
    returnToMenuAfterModalRef.current = false;
    setIsGameMenuOpen(false);
    setIsStoryCityMode(false);
    clearInteriorDialogues();
    setCurrentScreen('CAMPAIGN_HUB');
    gameAudio.playCrispClick();
  }, [
    clearInteriorDialogues,
    returnToMenuAfterModalRef,
    setCurrentScreen,
    setIsGameMenuOpen,
    setIsStoryCityMode,
  ]);

  const handleEnterArena = useCallback(() => {
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('ARENA'));
    setColiseumActiveDialogue(null);
    setCurrentScreen('COLISEUM_INTERIOR');
    triggerBattleMessage('Has entrado al Coliseo de la Gran Arena', '#ef4444');
  }, [setColiseumActiveDialogue, setCurrentScreen, setLastCityPlayerPos, triggerBattleMessage]);

  const handleEnterShop = useCallback(() => {
    setPreviousScreenBeforeShop('CITY_EXPLORATION');
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('SHOP'));
    setShopActiveDialogue(null);
    setCurrentScreen('SHOP_INTERIOR');
    triggerBattleMessage('Has entrado al Bazar de Dados de Solomon', '#c084fc');
  }, [
    setCurrentScreen,
    setLastCityPlayerPos,
    setPreviousScreenBeforeShop,
    setShopActiveDialogue,
    triggerBattleMessage,
  ]);

  const handleEnterWorkshop = useCallback(() => {
    setPreviousScreenBeforeWorkshop('CITY_EXPLORATION');
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('FORGE'));
    setWorkshopActiveDialogue(null);
    setCurrentScreen('WORKSHOP_INTERIOR');
    triggerBattleMessage(
      unlockedCampaignsRef.current.includes(3)
        ? 'Has entrado a la Forja y Taller de Vulkan'
        : 'Has entrado al Taller de Dados de Vulkan',
      '#f97316'
    );
  }, [
    setCurrentScreen,
    setLastCityPlayerPos,
    setPreviousScreenBeforeWorkshop,
    setWorkshopActiveDialogue,
    triggerBattleMessage,
    unlockedCampaignsRef,
  ]);

  const handleEnterTavern = useCallback(() => {
    syncDailyContractsForToday();
    gameAudio.playConfirmSelect();
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('TAVERN'));
    setTavernActiveDialogue(null);
    setIsTavernContractBoardOpen(false);
    setCurrentScreen('TAVERN_INTERIOR');
    triggerBattleMessage('Has entrado a la Taberna del Dragón Astral', '#f59e0b');
  }, [
    setCurrentScreen,
    setIsTavernContractBoardOpen,
    setLastCityPlayerPos,
    setTavernActiveDialogue,
    syncDailyContractsForToday,
    triggerBattleMessage,
  ]);

  const handleOpenCodex = useCallback(() => {
    setIsCodexOpen(true);
  }, [setIsCodexOpen]);

  const handleOpenSpellbook = useCallback(() => {
    setPreviousScreenBeforeSpellbook('CITY_EXPLORATION');
    setCurrentScreen('SPELLBOOK');
  }, [setCurrentScreen, setPreviousScreenBeforeSpellbook]);

  const handleEnterHouse = useCallback(
    (house: ResidentialHouseData) => {
      gameAudio.playConfirmSelect();
      setLastCityPlayerPos(getHouseSafeExitPos(house));
      setCurrentVisitedHouse(house);
      setIsHouseDialogueOpen(false);
      setCurrentScreen('HOUSE_INTERIOR');
      triggerBattleMessage(`Has entrado a ${house.houseName}`, house.resident.color);
    },
    [
      setCurrentScreen,
      setCurrentVisitedHouse,
      setIsHouseDialogueOpen,
      setLastCityPlayerPos,
      triggerBattleMessage,
    ]
  );

  const handleExitShop = useCallback(() => {
    gameAudio.playConfirmSelect();
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('SHOP'));
    setCurrentScreen('CITY_EXPLORATION');
  }, [setCurrentScreen, setLastCityPlayerPos]);

  const handleExitWorkshop = useCallback(() => {
    gameAudio.playConfirmSelect();
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('FORGE'));
    setCurrentScreen('CITY_EXPLORATION');
  }, [setCurrentScreen, setLastCityPlayerPos]);

  const handleExitColiseum = useCallback(() => {
    gameAudio.playConfirmSelect();
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('ARENA'));
    setCurrentScreen('CITY_EXPLORATION');
  }, [setCurrentScreen, setLastCityPlayerPos]);

  const handleExitTavern = useCallback(() => {
    gameAudio.playConfirmSelect();
    setLastCityPlayerPos(getResolvedBuildingSafeExitPos('TAVERN'));
    setCurrentScreen('CITY_EXPLORATION');
  }, [setCurrentScreen, setLastCityPlayerPos]);

  const handleReturnToStoryModeFromCity = useCallback(() => {
    setIsStoryCityMode(false);
    setCurrentScreen('STORY_MODE');
  }, [setCurrentScreen, setIsStoryCityMode]);

  const handleLaunchStoryCity = useCallback(
    (storyId: StoryId, linkedCampaignIndex: 0 | 1 | 2 | 3) => {
      if (!checkDeckComplete('entrar a la Ciudadela en Modo Historia')) {
        return;
      }
      setActiveStoryId(storyId);
      setIsStoryCityMode(true);
      setLastCityPlayerPos([0, 0, 14]);
      setActiveCityDialogue(null);
      const settledNow = isCityEnvironmentLoadSettled();
      setLoadingCampaignMeta(buildCampaignLoadingMeta(linkedCampaignIndex));
      setIsCityModelsReady(settledNow);
      setIsCitySceneReady(false);
      setCitySceneError(null);
      setIsCampaignLoadingActive(!settledNow);
      setCurrentScreen('CITY_EXPLORATION');
      triggerBattleMessage(
        `📖 Modo Historia activado: explora la Ciudadela y sigue tu objetivo en el minimapa.`,
        '#fbbf24'
      );
    },
    [
      checkDeckComplete,
      setActiveCityDialogue,
      setActiveStoryId,
      setCitySceneError,
      setCurrentScreen,
      setIsCampaignLoadingActive,
      setIsCityModelsReady,
      setIsCitySceneReady,
      setIsStoryCityMode,
      setLastCityPlayerPos,
      setLoadingCampaignMeta,
      triggerBattleMessage,
    ]
  );

  const handleClaimTavernContractAchievement = useCallback(
    (cId: string) => {
      const contractMaterials =
        dailyContracts.find((c) => c.id === cId)?.rewardMaterials ||
        MASTER_CONTRACTS_POOL.find((c) => c.id === cId)?.rewardMaterials;
      if (contractMaterials && Object.keys(contractMaterials).length > 0) {
        setForgeInventory((inv) => {
          const next = { ...inv };
          Object.entries(contractMaterials).forEach(([matId, qty]) => {
            if (qty > 0) {
              next[matId] = (next[matId] || 0) + qty;
            }
          });
          return next;
        });
      }
      setAchievements((prev) =>
        prev.map((a) => {
          if (a.id === 'ach_contract_first_claim') {
            return { ...a, progress: 1, isUnlocked: true };
          }
          if (a.id === 'ach_contract_five_claims') {
            const nextP = Math.min(5, (a.progress || 0) + 1);
            return { ...a, progress: nextP, isUnlocked: nextP >= 5 };
          }
          if (cId === 'contract_camp2_abyss' && a.id === 'ach_contract_abyss_clear') {
            return { ...a, progress: 3, isUnlocked: true };
          }
          if (cId === 'contract_camp3_recruit' && a.id === 'ach_contract_recruit_clear') {
            return { ...a, progress: 4, isUnlocked: true };
          }
          if (cId === 'contract_camp4_shadow' && a.id === 'ach_contract_shadow_clear') {
            return { ...a, progress: 2, isUnlocked: true };
          }
          if (cId === 'contract_minion_slayer' && a.id === 'ach_contract_master_slayer') {
            return { ...a, progress: 4, isUnlocked: true };
          }
          if (cId === 'contract_coliseum_gladiator' && a.id === 'ach_contract_coliseum_glory') {
            return { ...a, progress: 2, isUnlocked: true };
          }
          return a;
        })
      );
    },
    [dailyContracts, setAchievements, setForgeInventory]
  );

  const handleUnlockAllHouseTutorialsAchievement = useCallback(() => {
    setAchievements((prev) =>
      prev.map((a) =>
        a.id === 'ach_all_tutorials' ? { ...a, progress: 12, isUnlocked: true } : a
      )
    );
    syncSovereignUnlocksNow({ completedHouseTutorialsCount: 12 });
    gameAudio.playVictoryFanfare();
    triggerBattleMessage(
      '🏆 ¡LOGRO Y AUREOLA DESBLOQUEADOS: GRAN ERUDITO Y AUREOLA REY CELESTE! (12/12 Lecciones)',
      '#fbbf24'
    );
  }, [setAchievements, syncSovereignUnlocksNow, triggerBattleMessage]);

  const launchSelectedCampaign = (indexToLaunch?: number, restartForce = false) => {
    loadProgressEpochRef.current += 1;
    const campaignIdx = indexToLaunch !== undefined ? indexToLaunch : selectedCampaignIndex;

    if (isUnresolvedTournament && (campaignIdx !== activeCampaignIndex || restartForce)) {
      gameAudio.playErrorBuzz();
      triggerBattleMessage(
        '⚠️ ¡Torneo en curso sin resolver! Concluye el Gran Torneo (gana la Gran Final o resuelve el intento) antes de cambiar o reiniciar campaña.',
        '#ef4444'
      );
      return;
    }

    setIsCampaignSelectorOpen(false);
    gameAudio.playConfirmSelect();

    if (
      (campaignIdx === 1 || campaignIdx === 2 || campaignIdx === 3) &&
      !unlockedCampaigns.includes(campaignIdx)
    ) {
      gameAudio.playErrorBuzz();
      if (campaignIdx === 3) {
        setLockedCampaignAlertModal({
          campaignTitle: 'Campaña 4: El Trono de las Sombras',
          description:
            'El Modo Maestro Táctico Supremo enfrenta a los 12 estrategas abisales y los 8 Emperadores.',
          requirement:
            'Debes coronarte Campeón Supremo en las Campañas 1, 2 y 3 para romper el sello del Trono.',
          accentColor: '#f43f5e',
        });
      } else if (campaignIdx === 1) {
        setLockedCampaignAlertModal({
          campaignTitle: 'Campaña 2: Señores del Calabozo',
          description:
            'Enfrenta las profundidades abisales, rivales con defensas acorazadas y trampas corrosivas.',
          requirement:
            'Debes vencer a Lady Aurelia y conquistar la Campaña 1 (El Camino al Torneo) para desbloquear este desafío.',
          accentColor: '#c084fc',
        });
      } else if (campaignIdx === 2) {
        setLockedCampaignAlertModal({
          campaignTitle: 'Campaña 3: El Torneíllo del Recluta',
          description:
            'Senda didáctica y de perfeccionamiento táctico con combates didácticos y dados raros santificados.',
          requirement:
            'Debes conquistar la Campaña 1 o resistir 20 combates en las Callejuelas para que el Gran Maestro te acepte.',
          accentColor: '#34d399',
        });
      }
      return;
    }

    const nextProgressSnapshot = { ...campaignsProgressRef.current };
    if (activeCampaignIndex !== campaignIdx) {
      const prevData: CampaignProgressData = {
        status: (campaignsProgress[activeCampaignIndex]?.completed
          ? 'FINALIZADA'
          : 'PAUSADA') as CampaignExecutionStatus,
        phase: campaignPhase,
        fight: alleyCurrentFight,
        defeated: defeatedAlleyOpponents,
        round: combatShellMeta.justCrownedChampion ? 1 : tournamentRound,
        completed: campaignsProgress[activeCampaignIndex]?.completed || false,
        completionsCount: campaignsProgress[activeCampaignIndex]?.completionsCount || 0,
        claimedReward: campaignsProgress[activeCampaignIndex]?.claimedReward || false,
        campaignLosses: campaignsProgress[activeCampaignIndex]?.campaignLosses || 0,
        tournamentSavedSnapshot:
          campaignsProgress[activeCampaignIndex]?.tournamentSavedSnapshot ?? null,
        rngState: campaignRngRef.current[activeCampaignIndex]
          ? { ...campaignRngRef.current[activeCampaignIndex] }
          : campaignsProgress[activeCampaignIndex]?.rngState || {
              seed: 849201,
              rollCount: 0,
              luckModifier: 1.0,
            },
      };
      nextProgressSnapshot[activeCampaignIndex] = prevData;
    }

    setIsStoryCityMode(false);
    setIsSurvivalMode(false);
    setIsGladiatorDuelMode(false);
    setGladiatorDuelRival(null);
    setPendingTournamentContender(null);
    setActiveTournamentContender(null);
    activeAlleyOpponentRef.current = null;
    setActiveAlleyOpponent(null);
    setJustCrownedChampion(false);
    setActiveCityDialogue(null);
    lastChallengedNpcCoordRef.current = null;
    setLastCityPlayerPos([0, 0, 12]);
    setActiveCampaignIndex(campaignIdx);

    const targetProgress = nextProgressSnapshot[campaignIdx];
    const isTargetRestart = restartForce || !targetProgress;

    if (isTargetRestart) {
      const freshRng = createInitialCampaignRng()[campaignIdx] || {
        seed: 849201 + campaignIdx * 1000,
        rollCount: 0,
        luckModifier: 1.0,
      };
      campaignRngRef.current[campaignIdx] = { ...freshRng };
      setCampaignPhase('ALLEY');
      setAlleyCurrentFight(1);
      setDefeatedAlleyOpponents([]);
      setTournamentRound(1);
      setTournamentSavedSnapshot(null);
      setFichas({
        J1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
        J2: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      });
      nextProgressSnapshot[campaignIdx] = {
        ...nextProgressSnapshot[campaignIdx],
        status: 'EN_PROGRESO',
        phase: 'ALLEY',
        fight: 1,
        defeated: [],
        round: 1,
        tournamentSavedSnapshot: null,
        rngState: { ...freshRng },
      };
    } else {
      setCampaignPhase(targetProgress.phase || 'ALLEY');
      setAlleyCurrentFight(targetProgress.fight || 1);
      setDefeatedAlleyOpponents(targetProgress.defeated || []);
      setTournamentRound(targetProgress.round || 1);
      setTournamentSavedSnapshot(targetProgress.tournamentSavedSnapshot ?? null);
      if (targetProgress.rngState) {
        campaignRngRef.current[campaignIdx] = { ...targetProgress.rngState };
      }
      setFichas({
        J1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
        J2: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      });
      nextProgressSnapshot[campaignIdx] = {
        ...nextProgressSnapshot[campaignIdx],
        status: 'EN_PROGRESO',
      };
    }

    campaignsProgressRef.current = nextProgressSnapshot;
    setCampaignsProgress(nextProgressSnapshot);

    const settledNow = isCityEnvironmentLoadSettled();
    setLoadingCampaignMeta(buildCampaignLoadingMeta(campaignIdx));
    setIsCityModelsReady(settledNow);
    setIsCitySceneReady(false);
    setCitySceneError(null);
    setIsCampaignLoadingActive(true);
    setCurrentScreen('CITY_EXPLORATION');
    setHasStartedAnyCampaign(true);
    setHasEnteredCampaignSession(true);
    triggerBattleMessage(
      restartForce
        ? `¡Campaña reiniciada! Disfruta nuevamente el desafío.`
        : campaignIdx === 3
        ? '👑 ¡Campaña 4: El Trono de las Sombras! ¡Modo Maestro Táctico Desbloqueado!'
        : campaignIdx === 2
        ? '¡Campaña 3: El Torneíllo del Recluta! ¡Modo Didáctico y Accesible!'
        : campaignIdx === 1
        ? '¡Campaña 2: El Desafío de los Señores del Calabozo! ¡Nivel Medio Desbloqueado!'
        : '¡Campaña 1: El Camino al Torneo de Campeones! Explora la Ciudad y lucha.',
      '#fbbf24'
    );
  };

  const startNewCampaignFlow = () => {
    loadProgressEpochRef.current += 1;
    if (hasSavedGame || hasStartedAnyCampaign) {
      gameAudio.playCrispClick();
      setShowResetConfirmModal(true);
      return;
    }
    gameAudio.playConfirmSelect();
    setNameInput('');
    setShowNameModal(true);
  };

  const handleConfirmName = (e?: React.FormEvent): boolean => {
    if (e) e.preventDefault();
    if (!showNameModalRef.current) return false;
    loadProgressEpochRef.current += 1;
    showNameModalRef.current = false;
    const finalName = nameInput.trim() || 'Viajero';
    setPlayerName(finalName);
    setShowNameModal(false);

    setHasStartedAnyCampaign(true);
    setHasEnteredCampaignSession(false);
    setCompletedHouseTutorials([]);
    setDefeatedTournamentContenders([]);

    setDeckPresets(createDefaultDeckPresets());
    setActiveDeckPresetIndex(null);

    setPendingCombatLaunch(null);
    if (combatApiRef.current) {
      combatApiRef.current.resetCombatSessionState();
    } else {
      resetCombatState();
    }
    clearTransientFx();

    campaignRngRef.current = createInitialCampaignRng();
    const { deck: baseDeck, hasEpic: baseHasEpic, hasLegendary: baseHasLegendary } =
      generateNewCampaignDeck(() => nextCampaignRandom(0));
    const isShinCheat = finalName.toLowerCase() === 'shin';
    const shinBundle = isShinCheat ? buildShinEndgameBundle(campaignRngRef.current) : null;

    const fullDeck = shinBundle ? [...baseDeck, ...shinBundle.reserveDice] : baseDeck;
    const hasEpic = shinBundle ? true : baseHasEpic;
    const hasLegendary = shinBundle ? true : baseHasLegendary;
    playerDeckRef.current = fullDeck;
    setPlayerDeck(fullDeck);

    const nextOrbBank = shinBundle ? shinBundle.orbBank : [];
    orbBankRef.current = nextOrbBank;
    setOrbBank(nextOrbBank);

    const initialSlots = shinBundle
      ? shinBundle.maxSpellSlots
      : nextCampaignRandom(0) < 0.03
      ? 2
      : 1;
    setMaxSpellSlots(initialSlots);

    const baseInitialSpells = ['rayo', 'escudo'];
    const chosenInitialSpell =
      baseInitialSpells[Math.floor(nextCampaignRandom(0) * baseInitialSpells.length)];
    const nextUnlockedSpells = shinBundle ? shinBundle.unlockedSpells : [chosenInitialSpell];
    unlockedSpellsRef.current = nextUnlockedSpells;
    setUnlockedSpells(nextUnlockedSpells);
    setEquippedSpells(shinBundle ? shinBundle.equippedSpells : []);
    setPlayerGold(shinBundle ? shinBundle.playerGold : getConfig('startingGold'));
    setActiveCampaignIndex(0);
    setSelectedCampaignIndex(0);

    const initialUnlockedCampaigns = shinBundle ? shinBundle.unlockedCampaigns : [0];
    unlockedCampaignsRef.current = initialUnlockedCampaigns;
    setUnlockedCampaigns(initialUnlockedCampaigns);

    dailyContractsDateRef.current = getTodayDateKey();
    const freshDailyContracts = getOrRotateDailyContracts(
      initialUnlockedCampaigns,
      shinBundle ? shinBundle.playerLevel : 1,
      {
        persist: false,
        ignoreStorage: true,
      }
    );
    dailyContractsRef.current = freshDailyContracts;
    setDailyContractsInternal(freshDailyContracts);

    setCampaignPhase(shinBundle ? 'TOURNAMENT' : 'ALLEY');
    setAlleyCurrentFight(shinBundle ? 12 : 1);
    setDefeatedAlleyOpponents(shinBundle ? shinBundle.defeatedAlleyOpponents : []);
    setDefeatedTournamentContenders(shinBundle ? shinBundle.defeatedTournamentContenders : []);
    setTournamentSavedSnapshot(null);
    setPlayerExp(shinBundle ? shinBundle.playerExp : 0);
    setPlayerLevel(shinBundle ? shinBundle.playerLevel : 1);
    setPendingLevelUpQueue([]);
    setLevelUpChoiceModal(null);
    setMaxPlayerHp(
      shinBundle ? getConfig('masterMaxHp') + shinBundle.maxPlayerHpBonus : getConfig('masterMaxHp')
    );
    setMasterAtkBonus(shinBundle ? shinBundle.masterAtkBonus : 0);
    setMasterStartingManaBonus(shinBundle ? shinBundle.masterStartingManaBonus : 0);
    setMasterShieldChargeLevel(shinBundle ? shinBundle.masterShieldChargeLevel : 0);
    setTournamentRound(1);
    setCampaign1LossCount(0);
    setLastCityPlayerPos([0, 0, 12]);
    setActiveCityDialogue(null);
    setActiveHouseTutorial(null);
    setCurrentVisitedHouse(null);
    setCompletedHouseTutorials(shinBundle ? shinBundle.completedHouseTutorials : []);
    setStatsWon(shinBundle ? shinBundle.statsWon : 0);
    setStatsCampaignLosses(0);
    setStatsColiseumLosses(0);
    setStatsMinionsSummoned(shinBundle ? shinBundle.statsMinionsSummoned : 0);
    setStatsTitansAwakened(shinBundle ? shinBundle.statsTitansAwakened : 0);
    setSurvivalHighScore(shinBundle ? shinBundle.survivalHighScore : 0);
    const nextDiffScores: Record<ColiseumDifficulty, number> = shinBundle
      ? shinBundle.survivalHighScoresByDifficulty
      : {
          NORMAL: 0,
          HEROICO: 0,
          PESADILLA: 0,
        };
    survivalHighScoresByDifficultyRef.current = nextDiffScores;
    setSurvivalHighScoresByDifficulty(nextDiffScores);
    setSurvivalWave(1);
    setIsSurvivalMode(false);
    setIsGladiatorDuelMode(false);
    setGladiatorDuelRival(null);
    const freshProgress = shinBundle
      ? shinBundle.campaignsProgress
      : createInitialCampaignsProgress(false);
    if (!shinBundle && freshProgress[0] && campaignRngRef.current[0]) {
      freshProgress[0] = {
        ...freshProgress[0],
        rngState: { ...campaignRngRef.current[0] },
      };
    }
    campaignsProgressRef.current = freshProgress;
    setCampaignsProgress(freshProgress);
    clearPendingAchievementToasts();
    claimingTierKeysRef.current.clear();
    claimingTrophyIdsRef.current.clear();
    if (shinBundle) {
      setAchievementsInternal((prev) => {
        const unlocked = shinBundle.unlockClassicAchievements(prev);
        unlocked.forEach((a) => {
          if (a.isClaimed) claimingTrophyIdsRef.current.add(a.id);
        });
        return unlocked;
      });
      const unlockedTiered = shinBundle.unlockTieredAchievements(INITIAL_TIERED_ACHIEVEMENTS);
      unlockedTiered.forEach((ta) => {
        ta.claimedLevels.forEach((lvl) => claimingTierKeysRef.current.add(`${ta.id}:${lvl}`));
      });
      tieredAchievementsRef.current = unlockedTiered;
      setTieredAchievementsInternal(unlockedTiered);
    } else {
      setAchievementsInternal((prev) =>
        prev.map((a) => ({ ...a, isUnlocked: false, isClaimed: false, progress: 0 }))
      );
      tieredAchievementsRef.current = INITIAL_TIERED_ACHIEVEMENTS;
      setTieredAchievementsInternal(INITIAL_TIERED_ACHIEVEMENTS);
    }
    setMasterCustomization(
      shinBundle
        ? shinBundle.masterCustomization
        : {
            title: '',
            avatarColor: '',
            attachedOrbs: [],
            unlockedTitles: [],
            unlockedHalos: [],
          }
    );
    setForgeInventory(
      shinBundle ? shinBundle.forgeInventory : createInitialForgeInventory()
    );
    setForgeMasteryLevel(shinBundle ? shinBundle.forgeMasteryLevel : 1);
    setForgeMasteryExp(shinBundle ? shinBundle.forgeMasteryExp : 0);
    setForgeTotalAttempts(shinBundle ? shinBundle.forgeTotalAttempts : 0);
    setForgeTotalSuccesses(shinBundle ? shinBundle.forgeTotalSuccesses : 0);
    setIsStoryCityMode(false);
    resetStoryProgress();
    tutorialSavedEquippedSpellsRef.current = null;
    setPendingTournamentContender(null);
    setShowSecretUnlockModal(false);
    setShowColiseumUnlockedHub(false);
    setVictoryAchievementModal(null);
    setPendingRewardModal(null);
    setTutorialCompletionModal(null);
    updateManaSync({ J1: 0, J2: 0 });
    const resetMasters = createInitialMasters();
    unitsRef.current = resetMasters;
    setUnits(resetMasters);
    gameStatusRef.current = 'START';
    setGameState({ status: 'START', score: 0, level: 1 });

    if (isShinCheat) {
      gameAudio.playVictoryFanfare();
      setSecretCodeActivatedModal(true);
    }

    gameAudio.playPowerupChime();
    setAssignedSummary({
      name: finalName,
      hasEpic,
      hasLegendary,
      slots: initialSlots,
    });
    setCurrentScreen('CAMPAIGN_HUB');
    return true;
  };

  const handleConfirmReturnToTitle = useCallback(() => {
    clearPendingAchievementToasts();
    setShowReturnTitleConfirmModal(false);
    setIsCampaignLoadingActive(false);
    setIsCombatLoadingActive(false);
    setLoadingCampaignMeta(null);
    setCombatLoadingMeta(null);
    setPendingCombatLaunch(null);
    if (combatApiRef.current) {
      combatApiRef.current.resetCombatSessionState();
    } else {
      resetCombatState();
    }
    clearTransientFx();
    setActiveHouseTutorial(null);
    isTutorialBattleActiveRef.current = false;
    restoreTutorialEquippedSpells();
    setTournamentSavedSnapshot(null);
    setPendingTournamentContender(null);
    setHasStartedAnyCampaign(false);
    setHasEnteredCampaignSession(false);
    gameStatusRef.current = 'START';
    setGameState((prev) => ({ ...prev, status: 'START' }));
    currentScreenRef.current = 'TITLE';
    setCurrentScreen('TITLE');
    gameAudio.playCrispClick();
    if (checkHasActualSavedGame()) {
      loadSavedProgress({ targetScreen: 'TITLE' });
    } else {
      setHasSavedGame(false);
    }
  }, [
    checkHasActualSavedGame,
    clearPendingAchievementToasts,
    clearTransientFx,
    combatApiRef,
    currentScreenRef,
    gameStatusRef,
    isTutorialBattleActiveRef,
    loadSavedProgress,
    resetCombatState,
    restoreTutorialEquippedSpells,
    setActiveHouseTutorial,
    setCombatLoadingMeta,
    setCurrentScreen,
    setGameState,
    setHasEnteredCampaignSession,
    setHasSavedGame,
    setHasStartedAnyCampaign,
    setIsCampaignLoadingActive,
    setIsCombatLoadingActive,
    setLoadingCampaignMeta,
    setPendingCombatLaunch,
    setPendingTournamentContender,
    setShowReturnTitleConfirmModal,
    setTournamentSavedSnapshot,
  ]);

  const handleConfirmExitGame = useCallback(() => {
    interface CordovaNavigator extends Navigator {
      app?: { exitApp?: () => void };
      device?: { exitApp?: () => void };
    }
    const nav = navigator as CordovaNavigator;
    if (nav.app?.exitApp) {
      try {
        nav.app.exitApp();
        return;
      } catch (_) {}
    }
    if (nav.device?.exitApp) {
      try {
        nav.device.exitApp();
        return;
      } catch (_) {}
    }
    try {
      window.close();
    } catch (_) {}
    try {
      window.parent.postMessage({ type: 'EXIT_GAME' }, '*');
    } catch (_) {}
    setShowExitConfirmModal(false);
    setCurrentScreen('TITLE');
  }, [setCurrentScreen, setShowExitConfirmModal]);

  const handleResetToSafeScreen = useCallback(() => {
    clearPendingAchievementToasts();
    setPendingCombatLaunch(null);
    clearAiTimeouts();
    combatApiRef.current?.clearRollDiceTimeout();
    clearCombatFxTimeouts();
    combatApiRef.current?.clearCombatResolutionTimeouts();
    setCombatLock(false);
    setPendingLevelUpQueue([]);
    setLevelUpChoiceModal(null);
    setIsCampaignLoadingActive(false);
    setIsCombatLoadingActive(false);
    setActiveCityDialogue(null);
    setTavernActiveDialogue(null);
    setIsTavernContractBoardOpen(false);
    setShopActiveDialogue(null);
    setWorkshopActiveDialogue(null);
    setColiseumActiveDialogue(null);
    setIsHouseDialogueOpen(false);
    setCurrentVisitedHouse(null);
    setInspectedCreature(null);
    setCurrentScreen('TITLE');
    syncGameStatus('START');
  }, [
    clearAiTimeouts,
    clearCombatFxTimeouts,
    clearPendingAchievementToasts,
    combatApiRef,
    setActiveCityDialogue,
    setColiseumActiveDialogue,
    setCombatLock,
    setCurrentScreen,
    setCurrentVisitedHouse,
    setInspectedCreature,
    setIsCampaignLoadingActive,
    setIsCombatLoadingActive,
    setIsHouseDialogueOpen,
    setIsTavernContractBoardOpen,
    setLevelUpChoiceModal,
    setPendingCombatLaunch,
    setPendingLevelUpQueue,
    setShopActiveDialogue,
    setTavernActiveDialogue,
    setWorkshopActiveDialogue,
    syncGameStatus,
  ]);

  return {
    isUnresolvedTournament,
    isSaveBlockedByTournament,
    isStoryModeContext,
    isAnyGlobalModalOpen,
    handleOpenContextualSave,
    handleReturnToHub,
    handleEnterArena,
    handleEnterShop,
    handleEnterWorkshop,
    handleEnterTavern,
    handleOpenCodex,
    handleOpenSpellbook,
    handleEnterHouse,
    handleExitShop,
    handleExitWorkshop,
    handleExitColiseum,
    handleExitTavern,
    handleReturnToStoryModeFromCity,
    handleLaunchStoryCity,
    handleClaimTavernContractAchievement,
    handleUnlockAllHouseTutorialsAchievement,
    launchSelectedCampaign,
    startNewCampaignFlow,
    handleConfirmName,
    handleConfirmReturnToTitle,
    handleConfirmExitGame,
    handleResetToSafeScreen,
  };
}
