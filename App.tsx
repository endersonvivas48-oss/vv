import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useIsMobile, gameAudio, GameState } from './utils';
import { usePlayground, usePlaygroundGameLifecycle } from './utils/usePlayground';
import MelancholicMusicPlayer from './MelancholicMusicPlayer';
import { disposeCombatBoardAsset, disposeCombatTransientResources } from './Game';
import { disposeCityTextures } from './cityTextures';
import { disposeCharacterSpriteResources } from './spriteCharacterRenderer';
import { isMobileOptimizationTarget } from './glbRuntimeOptimizer';
import { ResidentialHouseData } from './MedievalHouse';
import { STORY_MODE_BY_ID } from './storyModeRegistry';
import { StoryEncounterCombatContext } from './storyModeTypes';
import { isCityEnvironmentLoadSettled, disposeUnusedCityAssets } from './cityEnvironmentPreloader';
import { UniversalAssetCache } from './UniversalAssetCache';
import { ErrorBoundary } from './ErrorBoundary';
import { CombatContainerApi } from './CombatContainer';
import { InspectedCreatureData } from './SecondaryModals';
import { buildCampaignLoadingMeta } from './ScreenBackgrounds';
import { useAppDisplayControls } from './useAppDisplayControls';
import { UiNavigationProvider, useUiNavigation } from './UiNavigationContext';
import { CampaignPlayerProvider, useCampaignPlayer } from './CampaignPlayerContext';
import { CombatTransientFxProvider } from './CombatTransientFxContext';
import { CombatStateProvider, useCombatShellMeta } from './CombatStateContext';
import { CombatActionsProvider, useCombatActions } from './CombatActionsContext';
import {
  PortraitOrientationOverlay,
  GlobalBattleToastSlot,
  AchievementUnlockBannerSlot,
} from './AppOverlaysAndNotifications';
import { BattleFeedbackProvider } from './BattleFeedbackContext';
import { useGameAudioAndClock } from './useGameAudioAndClock';
import { useAppKeyboardShortcuts } from './useAppKeyboardShortcuts';
import {
  PendingCombatLaunchRequest,
  useAppCampaignFlows,
} from './useAppCampaignFlows';
import { AppScreenRouter } from './AppScreenRouter';
import { AppGlobalModals } from './AppGlobalModals';

if (typeof window !== 'undefined' && window.parent) {
  try {
    window.parent.postMessage({ type: 'PREVIEW_READY' }, '*');
  } catch (_) {}
}

export type { BattleRewardModalData } from './types';

export default function App() {
  return (
    <BattleFeedbackProvider>
      <UiNavigationProvider>
        <CampaignPlayerProvider>
          <CombatTransientFxProvider>
            <CombatStateProvider>
              <CombatActionsProvider>
                <AppContent />
              </CombatActionsProvider>
            </CombatStateProvider>
          </CombatTransientFxProvider>
        </CampaignPlayerProvider>
      </UiNavigationProvider>
    </BattleFeedbackProvider>
  );
}

function AppContent() {
  const {
    currentScreen,
    setCurrentScreen,
    currentScreenRef,
    titleSelectedIndex,
    setTitleSelectedIndex,
    isMusicMuted,
    setIsMusicMuted,
    musicVolume,
    ambienceVolume,
    sfxVolume,
    setIsSfxMuted,
    isCampaignLoadingActive,
    setIsCampaignLoadingActive,
    setIsCityModelsReady,
    setIsCitySceneReady,
    setCitySceneError,
    setLoadingCampaignMeta,
    isCombatLoadingActive,
    setIsCombatLoadingActive,
    setIsCombatBoardReady,
    tavernActiveDialogue,
    setTavernActiveDialogue,
    isTavernContractBoardOpen,
    setIsTavernContractBoardOpen,
    isHouseDialogueOpen,
    setIsHouseDialogueOpen,
    shopActiveDialogue,
    setShopActiveDialogue,
    workshopActiveDialogue,
    setWorkshopActiveDialogue,
    coliseumActiveDialogue,
    setColiseumActiveDialogue,
    currentVisitedHouse,
    setCurrentVisitedHouse,
    setIsCityEditorOpen,
    setCityEditorSelectedEntity,
    setLastCityPlayerPos,
    activeCityDialogue,
    setActiveCityDialogue,
    isStoryCityMode,
    setIsStoryCityMode,
    activeStoryId,
    setIsGameMenuOpen,
    setIsHowToPlayOpen,
    isCampaignSelectorOpen,
    setIsCampaignSelectorOpen,
    setShowExitConfirmModal,
    setShowReturnTitleConfirmModal,
    setShowResetConfirmModal,
    setIsCodexOpen,
    showDevPanel,
    setShowDevPanel,
    setShowNameModal,
    setSecretCodeActivatedModal,
    setIsTrophyModalOpen,
    setIsTieredModalOpen,
    isColiseumDifficultyModalOpen,
    setIsColiseumDifficultyModalOpen,
    setIsMasterPieceModalOpen,
    setIsAssetDownloaderOpen,
    isGladiatorDuelModalOpen,
    setIsGladiatorDuelModalOpen,
    setDeckFullModal,
    setShowRetireConfirm,
    setIsStatsModalOpen,
    showDefeatResultModal,
    setShowDefeatResultModal,
    showDrawResultModal,
    setShowDrawResultModal,
    setShowSecretUnlockModal,
    showColiseumUnlockedHub,
    setShowColiseumUnlockedHub,
  } = useUiNavigation();

  const { sdk } = usePlayground();
  const isMobile = useIsMobile();
  const combatShellMeta = useCombatShellMeta();
  const {
    isAppMountedRef,
    setTutorialCompletionModal,
    isTutorialBattleActiveRef,
  } = useCombatActions();

  const {
    setLockedCampaignAlertModal,
    setAssignedSummary,
    victoryAchievementModal,
    setVictoryAchievementModal,
    pendingRewardModal,
    setPendingRewardModal,
    setDeckIncompleteModal,
    syncSovereignUnlocksNow,
    syncAchievementsNow,
    forgeInventory,
    playerDeck,
    orbBank,
    unlockedSpells,
    maxSpellSlots,
    forgeMasteryLevel,
    playerLevel,
    masterCustomization,
    activeCampaignIndex,
    campaignsProgress,
    campaignPhase,
    tournamentRound,
    defeatedAlleyOpponents,
    statsWon,
    statsTitansAwakened,
    survivalHighScore,
    survivalHighScoresByDifficulty,
    completedHouseTutorials,
    syncDailyContractsForToday,
    setLevelUpChoiceModal,
    setPendingLevelUpQueue,
    hasSavedGame,
    checkHasActualSavedGame,
    setShowSaveConfirmModal,
    loadSavedProgress,
    pendingAchievementToasts,
    dismissCurrentAchievementToast,
  } = useCampaignPlayer();

  const combatApiRef = useRef<CombatContainerApi | null>(null);
  const returnToMenuAfterModalRef = useRef<boolean>(false);
  const [pendingCombatLaunch, setPendingCombatLaunch] =
    useState<PendingCombatLaunchRequest | null>(null);
  const [inspectedCreature, setInspectedCreature] = useState<InspectedCreatureData | null>(null);

  const {
    isPortrait,
    dismissPortraitOverlay,
    isFullscreen,
    toggleAppFullscreen,
  } = useAppDisplayControls(isMobile, isAppMountedRef);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: 0,
    level: 1,
  });
  const gameStatusRef = useRef<GameState['status']>(gameState.status);
  gameStatusRef.current = gameState.status;
  const syncGameStatus = useCallback((nextStatus: GameState['status']) => {
    gameStatusRef.current = nextStatus;
    setGameState((prev) => (prev.status === nextStatus ? prev : { ...prev, status: nextStatus }));
  }, []);
  const victoryHandledRef = useRef<boolean>(false);
  usePlaygroundGameLifecycle(gameState, sdk);

  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      if (!hasAutoplayed.current) {
        hasAutoplayed.current = true;
        setCurrentScreen('CITY_EXPLORATION');
        gameStatusRef.current = 'PLAYING';
        setGameState((prev) => ({ ...prev, status: 'PLAYING', score: 0, level: 1 }));
      }
      if (sdk && typeof sdk.startGame === 'function') {
        try {
          sdk.startGame();
        } catch (_) {}
      }
      try {
        window.parent.postMessage({ type: 'PREVIEW_READY' }, '*');
      } catch (_) {}
    }
  }, [sdk, setCurrentScreen]);

  const prevScreenRef = useRef(currentScreen);
  useEffect(() => {
    const prevScreen = prevScreenRef.current;
    if (prevScreen !== currentScreen) {
      const isMobileClient = isMobileOptimizationTarget();

      if (prevScreen === 'COMBAT' && currentScreen !== 'COMBAT') {
        disposeCombatTransientResources({ disposeBoardGlb: isMobileClient });
      }
      if (prevScreen === 'CITY_EXPLORATION' && currentScreen !== 'CITY_EXPLORATION') {
        disposeCityTextures();
      }
      if (currentScreen === 'TITLE' || currentScreen === 'SPLASH') {
        UniversalAssetCache.releaseMemory();
        disposeCityTextures();
        disposeCharacterSpriteResources();
        disposeUnusedCityAssets(true);
        disposeCombatTransientResources({ disposeBoardGlb: true });
        disposeCombatBoardAsset(true);
        setIsCityModelsReady(false);
        setIsCitySceneReady(false);
        setCitySceneError(null);
        setIsCombatBoardReady(false);
      }
      prevScreenRef.current = currentScreen;
    }
  }, [
    currentScreen,
    setCitySceneError,
    setIsCityModelsReady,
    setIsCitySceneReady,
    setIsCombatBoardReady,
  ]);

  useEffect(() => {
    setGameState((prev) => (prev.level === playerLevel ? prev : { ...prev, level: playerLevel }));
  }, [playerLevel]);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).canHandleBackKey = [
      'PLAYING',
      'PAUSED',
    ].includes(gameState.status);
  }, [gameState.status]);

  useEffect(() => {
    if (currentScreen === 'TITLE' || currentScreen === 'SPLASH') {
      return;
    }
    if (isTutorialBattleActiveRef.current) {
      syncSovereignUnlocksNow();
      return;
    }
    syncAchievementsNow();
    syncSovereignUnlocksNow();
  }, [
    currentScreen,
    completedHouseTutorials,
    defeatedAlleyOpponents,
    campaignsProgress,
    playerDeck,
    maxSpellSlots,
    unlockedSpells,
    survivalHighScore,
    survivalHighScoresByDifficulty,
    statsTitansAwakened,
    orbBank,
    masterCustomization,
    forgeInventory,
    statsWon,
    forgeMasteryLevel,
    isTutorialBattleActiveRef,
    syncAchievementsNow,
    syncSovereignUnlocksNow,
  ]);

  const { cityTimeOfDay, isMusicPlaying, resolvedBgmUrl } = useGameAudioAndClock({
    currentScreen,
    gameStatus: gameState.status,
    isCampaignLoadingActive,
    isCombatLoadingActive,
    activeCampaignIndex,
    campaignPhase,
    tournamentRound,
    isEpicCombatTrack: combatShellMeta.isEpicCombatTrack,
    isMusicMuted,
    setIsMusicMuted,
    setIsSfxMuted,
    syncDailyContractsForToday,
  });

  useEffect(() => {
    gameAudio.setSfxVolume(sfxVolume);
  }, [sfxVolume]);

  useEffect(() => {
    gameAudio.setAmbienceVolume(ambienceVolume);
  }, [ambienceVolume]);

  const effectiveCityCampaignIndex = isStoryCityMode
    ? STORY_MODE_BY_ID[activeStoryId]?.linkedCampaignIndex ?? activeCampaignIndex
    : activeCampaignIndex;

  useEffect(() => {
    if (currentScreen !== 'CITY_EXPLORATION') {
      setIsCitySceneReady(false);
      setCitySceneError(null);
      return;
    }
    const settled = isCityEnvironmentLoadSettled();
    setIsCityModelsReady(settled);
    setCitySceneError(null);
    if (!settled) {
      setLoadingCampaignMeta(buildCampaignLoadingMeta(effectiveCityCampaignIndex));
      setIsCitySceneReady(false);
      setIsCampaignLoadingActive(true);
    } else {
      setIsCampaignLoadingActive(false);
    }
  }, [
    currentScreen,
    effectiveCityCampaignIndex,
    setCitySceneError,
    setIsCampaignLoadingActive,
    setIsCityModelsReady,
    setIsCitySceneReady,
    setLoadingCampaignMeta,
  ]);

  useEffect(() => {
    if (currentScreen === 'TITLE' || currentScreen === 'SPLASH') {
      returnToMenuAfterModalRef.current = false;
      setIsCodexOpen(false);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsTrophyModalOpen(false);
      setIsTieredModalOpen(false);
      setIsStatsModalOpen(false);
      setIsMasterPieceModalOpen(false);
      setIsAssetDownloaderOpen(false);
      setIsColiseumDifficultyModalOpen(false);
      setIsGladiatorDuelModalOpen(false);
      setIsCampaignSelectorOpen(false);
      setShowSaveConfirmModal(false);
      setShowExitConfirmModal(false);
      setShowReturnTitleConfirmModal(false);
      setShowResetConfirmModal(false);
      setShowNameModal(false);
      setLockedCampaignAlertModal(null);
      setDeckIncompleteModal(null);
      setDeckFullModal(false);
      setVictoryAchievementModal(null);
      setPendingRewardModal(null);
      setTutorialCompletionModal(null);
      setPendingLevelUpQueue([]);
      setLevelUpChoiceModal(null);
      setShowColiseumUnlockedHub(false);
      setSecretCodeActivatedModal(false);
      setAssignedSummary(null);
      setIsCampaignLoadingActive(false);
      setIsCombatLoadingActive(false);
      setShowDevPanel(false);
      setShowDefeatResultModal(false);
      setShowDrawResultModal(false);
      setShowSecretUnlockModal(false);
      setShowRetireConfirm(false);
      setInspectedCreature(null);
      setActiveCityDialogue(null);
      setTavernActiveDialogue(null);
      setIsTavernContractBoardOpen(false);
      setShopActiveDialogue(null);
      setWorkshopActiveDialogue(null);
      setColiseumActiveDialogue(null);
      setIsHouseDialogueOpen(false);
      setCurrentVisitedHouse(null);
      setIsCityEditorOpen(false);
      setCityEditorSelectedEntity(null);
      setIsStoryCityMode(false);
      setPendingCombatLaunch(null);
    }
  }, [
    currentScreen,
    setActiveCityDialogue,
    setAssignedSummary,
    setCityEditorSelectedEntity,
    setColiseumActiveDialogue,
    setCurrentVisitedHouse,
    setDeckFullModal,
    setDeckIncompleteModal,
    setIsAssetDownloaderOpen,
    setIsCampaignLoadingActive,
    setIsCampaignSelectorOpen,
    setIsCityEditorOpen,
    setIsCodexOpen,
    setIsColiseumDifficultyModalOpen,
    setIsCombatLoadingActive,
    setIsGameMenuOpen,
    setIsGladiatorDuelModalOpen,
    setIsHouseDialogueOpen,
    setIsHowToPlayOpen,
    setIsMasterPieceModalOpen,
    setIsStatsModalOpen,
    setIsStoryCityMode,
    setIsTavernContractBoardOpen,
    setIsTieredModalOpen,
    setIsTrophyModalOpen,
    setLevelUpChoiceModal,
    setLockedCampaignAlertModal,
    setPendingLevelUpQueue,
    setPendingRewardModal,
    setSecretCodeActivatedModal,
    setShopActiveDialogue,
    setShowColiseumUnlockedHub,
    setShowDefeatResultModal,
    setShowDevPanel,
    setShowDrawResultModal,
    setShowExitConfirmModal,
    setShowNameModal,
    setShowResetConfirmModal,
    setShowRetireConfirm,
    setShowReturnTitleConfirmModal,
    setShowSaveConfirmModal,
    setShowSecretUnlockModal,
    setTavernActiveDialogue,
    setTutorialCompletionModal,
    setVictoryAchievementModal,
    setWorkshopActiveDialogue,
  ]);

  const flows = useAppCampaignFlows({
    combatApiRef,
    setPendingCombatLaunch,
    gameState,
    setGameState,
    gameStatusRef,
    syncGameStatus,
    returnToMenuAfterModalRef,
    inspectedCreature,
    setInspectedCreature,
  });

  useAppKeyboardShortcuts({
    currentScreen,
    currentScreenRef,
    setCurrentScreen,
    hasSavedGame,
    checkHasActualSavedGame,
    titleSelectedIndex,
    setTitleSelectedIndex,
    isCampaignSelectorOpen,
    currentVisitedHouse,
    setIsGameMenuOpen,
    setShowExitConfirmModal,
    isHouseDialogueOpen,
    setIsHouseDialogueOpen,
    activeCityDialogue,
    setActiveCityDialogue,
    tavernActiveDialogue,
    setTavernActiveDialogue,
    isTavernContractBoardOpen,
    setIsTavernContractBoardOpen,
    shopActiveDialogue,
    setShopActiveDialogue,
    workshopActiveDialogue,
    setWorkshopActiveDialogue,
    coliseumActiveDialogue,
    setColiseumActiveDialogue,
    setLastCityPlayerPos,
    loadSavedProgress,
    startNewCampaignFlow: flows.startNewCampaignFlow,
    launchSelectedCampaign: flows.launchSelectedCampaign,
  });

  const shouldMountCombatContainer = Boolean(
    currentScreen === 'COMBAT' ||
      isCombatLoadingActive ||
      isColiseumDifficultyModalOpen ||
      isGladiatorDuelModalOpen ||
      showDevPanel ||
      showDefeatResultModal ||
      showDrawResultModal ||
      pendingRewardModal ||
      victoryAchievementModal ||
      showColiseumUnlockedHub ||
      combatShellMeta.hasTutorialCompletionModal ||
      pendingCombatLaunch !== null ||
      gameState.status === 'VICTORY' ||
      gameState.status === 'GAME_OVER'
  );

  useEffect(() => {
    if (!pendingCombatLaunch || !shouldMountCombatContainer) return;
    const api = combatApiRef.current;
    if (!api) return;
    setPendingCombatLaunch(null);
    if (pendingCombatLaunch.kind === 'CAMPAIGN') {
      api.startCampaignEncounter(
        pendingCombatLaunch.specificOppId,
        pendingCombatLaunch.npcWorldPos
      );
    } else if (pendingCombatLaunch.kind === 'STORY') {
      api.startStoryEncounter(pendingCombatLaunch.storyCtx, pendingCombatLaunch.fromStoryCity);
    } else if (pendingCombatLaunch.kind === 'HOUSE_TUTORIAL') {
      api.startHouseTutorialCombat(pendingCombatLaunch.house);
    }
  }, [pendingCombatLaunch, shouldMountCombatContainer]);

  const handleStartAlleyFight = useCallback(
    (oppId: string, spawnPos?: [number, number, number]) => {
      if (combatApiRef.current) {
        combatApiRef.current.startCampaignEncounter(oppId, spawnPos);
      } else {
        setPendingCombatLaunch({ kind: 'CAMPAIGN', specificOppId: oppId, npcWorldPos: spawnPos });
      }
    },
    []
  );

  const handleStartColiseumEncounter = useCallback(() => {
    if (combatApiRef.current) {
      combatApiRef.current.startCampaignEncounter();
    } else {
      setPendingCombatLaunch({ kind: 'CAMPAIGN' });
    }
  }, []);

  const handleStartHouseLessonCombat = useCallback((house: ResidentialHouseData) => {
    if (combatApiRef.current) {
      combatApiRef.current.startHouseTutorialCombat(house);
    } else {
      setPendingCombatLaunch({ kind: 'HOUSE_TUTORIAL', house });
    }
  }, []);

  const handleStartStoryEncounter = useCallback((storyCtx: StoryEncounterCombatContext) => {
    if (combatApiRef.current) {
      combatApiRef.current.startStoryEncounter(storyCtx, true);
    } else {
      setPendingCombatLaunch({ kind: 'STORY', storyCtx, fromStoryCity: true });
    }
  }, []);

  return (
    <ErrorBoundary
      key="eb_app_safe"
      fallbackTitle="SE PRODUJO UN ERROR INESPERADO"
      fallbackMessage="Se detectó un fallo de interfaz. Puedes regresar a la pantalla segura sin perder tu progreso."
      resetLabel="Volver al Título"
      onResetToSafeScreen={flows.handleResetToSafeScreen}
    >
      <div
        className="fixed inset-0 w-full h-[100dvh] max-h-[100dvh] overflow-hidden flex flex-col bg-slate-950 text-white font-sans select-none pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pr-[env(safe-area-inset-right,0px)] pl-[env(safe-area-inset-left,0px)]"
        style={{ height: 'var(--app-dvh, 100dvh)', maxHeight: 'var(--app-dvh, 100dvh)', width: '100%' }}
      >
        {isPortrait && (
          <PortraitOrientationOverlay onContinueCompact={dismissPortraitOverlay} />
        )}

        <MelancholicMusicPlayer
          url={resolvedBgmUrl}
          isPlaying={isMusicPlaying}
          isMuted={isMusicMuted}
          volume={musicVolume}
        />

        <AppScreenRouter
          sdk={sdk}
          gameState={gameState}
          setGameState={setGameState}
          gameStatusRef={gameStatusRef}
          syncGameStatus={syncGameStatus}
          victoryHandledRef={victoryHandledRef}
          combatApiRef={combatApiRef}
          shouldMountCombatContainer={shouldMountCombatContainer}
          cityTimeOfDay={cityTimeOfDay}
          effectiveCityCampaignIndex={effectiveCityCampaignIndex}
          isFullscreen={isFullscreen}
          toggleAppFullscreen={toggleAppFullscreen}
          isUnresolvedTournament={flows.isUnresolvedTournament}
          isAnyGlobalModalOpen={flows.isAnyGlobalModalOpen}
          inspectedCreature={inspectedCreature}
          onStartNewCampaign={flows.startNewCampaignFlow}
          onStartAlleyFight={handleStartAlleyFight}
          onStartColiseumEncounter={handleStartColiseumEncounter}
          onStartHouseLessonCombat={handleStartHouseLessonCombat}
          onStartStoryEncounter={handleStartStoryEncounter}
          onReturnToHub={flows.handleReturnToHub}
          onEnterArena={flows.handleEnterArena}
          onEnterShop={flows.handleEnterShop}
          onEnterWorkshop={flows.handleEnterWorkshop}
          onEnterTavern={flows.handleEnterTavern}
          onOpenCodex={flows.handleOpenCodex}
          onOpenSpellbook={flows.handleOpenSpellbook}
          onEnterHouse={flows.handleEnterHouse}
          onExitShop={flows.handleExitShop}
          onExitWorkshop={flows.handleExitWorkshop}
          onExitColiseum={flows.handleExitColiseum}
          onExitTavern={flows.handleExitTavern}
          onReturnToStoryModeFromCity={flows.handleReturnToStoryModeFromCity}
          onLaunchStoryCity={flows.handleLaunchStoryCity}
          onClaimTavernContractAchievement={flows.handleClaimTavernContractAchievement}
          onUnlockAllHouseTutorialsAchievement={flows.handleUnlockAllHouseTutorialsAchievement}
        />

        <AppGlobalModals
          isFullscreen={isFullscreen}
          toggleAppFullscreen={toggleAppFullscreen}
          inspectedCreature={inspectedCreature}
          setInspectedCreature={setInspectedCreature}
          returnToMenuAfterModalRef={returnToMenuAfterModalRef}
          isUnresolvedTournament={flows.isUnresolvedTournament}
          isSaveBlockedByTournament={flows.isSaveBlockedByTournament}
          isStoryModeContext={flows.isStoryModeContext}
          onOpenContextualSave={flows.handleOpenContextualSave}
          onReturnToHub={flows.handleReturnToHub}
          onLaunchCampaign={flows.launchSelectedCampaign}
          onConfirmName={flows.handleConfirmName}
          onConfirmReturnToTitle={flows.handleConfirmReturnToTitle}
          onConfirmExitGame={flows.handleConfirmExitGame}
        />

        {currentScreen !== 'COMBAT' && <GlobalBattleToastSlot visibleOutsideCombat />}

        <AchievementUnlockBannerSlot
          canDisplay={
            (currentScreen === 'CITY_EXPLORATION' || currentScreen === 'CAMPAIGN_HUB') &&
            !flows.isAnyGlobalModalOpen
          }
          queue={pendingAchievementToasts}
          onDismiss={dismissCurrentAchievementToast}
          onOpenAchievements={(kind) => {
            dismissCurrentAchievementToast();
            if (kind === 'TIERED') {
              setIsTieredModalOpen(true);
            } else {
              setIsTrophyModalOpen(true);
            }
          }}
        />
      </div>
    </ErrorBoundary>
  );
}
