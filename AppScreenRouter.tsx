import React, { useMemo } from 'react';
import { gameAudio, GameState } from './utils';
import { ResidentialHouseData, getHouseSafeExitPos } from './MedievalHouse';
import { CodexView } from './CodexView';
import { GrimoireView } from './GrimoireView';
import { WorkshopView } from './WorkshopView';
import { ForgeContainer } from './ForgeContainer';
import { StoryModeView } from './StoryModeView';
import { StoryEncounterCombatContext, StoryId } from './storyModeTypes';
import { CampaignHubContainer } from './CampaignHubContainer';
import { ShopContainer } from './ShopContainer';
import { TitleView } from './TitleView';
import { ErrorBoundary } from './ErrorBoundary';
import { TavernInteriorView } from './TavernInteriorView';
import { WorkshopInteriorView } from './WorkshopInteriorView';
import { HouseInteriorView } from './HouseInteriorView';
import { CityContainer } from './CityContainer';
import { ColiseumContainer } from './ColiseumContainer';
import { CombatContainer, CombatContainerApi } from './CombatContainer';
import { InspectedCreatureData } from './SecondaryModals';
import { CATALOG_GRIMOIRE_SPELLS } from './gameCatalogData';
import { PlaygroundSdkLike } from './types';
import {
  MAIN_RAW_BASE,
  MAIN_CDN_BASE,
  FullscreenCodexBackground,
  FullscreenLibroBackground,
  FullscreenGameLogo,
  FullscreenWorkshopBackground,
} from './ScreenBackgrounds';
import { useUiNavigation } from './UiNavigationContext';
import { useCampaignPlayer } from './CampaignPlayerContext';
import { useCombatActions } from './CombatActionsContext';
import { SplashScreenOverlay } from './AppOverlaysAndNotifications';
import { SharedWebGLCanvasHost } from './SharedWebGLStage';

export interface AppScreenRouterProps {
  sdk: PlaygroundSdkLike | null;
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStatusRef: React.MutableRefObject<GameState['status']>;
  syncGameStatus: (nextStatus: GameState['status']) => void;
  victoryHandledRef: React.MutableRefObject<boolean>;
  combatApiRef: React.MutableRefObject<CombatContainerApi | null>;
  shouldMountCombatContainer: boolean;
  cityTimeOfDay: 0 | 1 | 2;
  effectiveCityCampaignIndex: number;
  isFullscreen: boolean;
  toggleAppFullscreen: () => void;
  isUnresolvedTournament: boolean;
  isAnyGlobalModalOpen: boolean;
  inspectedCreature: InspectedCreatureData | null;
  onStartNewCampaign: () => void;
  onStartAlleyFight: (oppId: string, spawnPos?: [number, number, number]) => void;
  onStartColiseumEncounter: () => void;
  onStartHouseLessonCombat: (house: ResidentialHouseData) => void;
  onStartStoryEncounter: (storyCtx: StoryEncounterCombatContext) => void;
  onReturnToHub: () => void;
  onEnterArena: () => void;
  onEnterShop: () => void;
  onEnterWorkshop: () => void;
  onEnterTavern: () => void;
  onOpenCodex: () => void;
  onOpenSpellbook: () => void;
  onEnterHouse: (house: ResidentialHouseData) => void;
  onExitShop: () => void;
  onExitWorkshop: () => void;
  onExitColiseum: () => void;
  onExitTavern: () => void;
  onReturnToStoryModeFromCity: () => void;
  onLaunchStoryCity: (storyId: StoryId, linkedCampaignIndex: 0 | 1 | 2 | 3) => void;
  onClaimTavernContractAchievement: (cId: string) => void;
  onUnlockAllHouseTutorialsAchievement: () => void;
}

export function AppScreenRouter({
  sdk,
  gameState,
  setGameState,
  gameStatusRef,
  syncGameStatus,
  victoryHandledRef,
  combatApiRef,
  shouldMountCombatContainer,
  cityTimeOfDay,
  effectiveCityCampaignIndex,
  isFullscreen,
  toggleAppFullscreen,
  isUnresolvedTournament,
  isAnyGlobalModalOpen,
  inspectedCreature,
  onStartNewCampaign,
  onStartAlleyFight,
  onStartColiseumEncounter,
  onStartHouseLessonCombat,
  onStartStoryEncounter,
  onReturnToHub,
  onEnterArena,
  onEnterShop,
  onEnterWorkshop,
  onEnterTavern,
  onOpenCodex,
  onOpenSpellbook,
  onEnterHouse,
  onExitShop,
  onExitWorkshop,
  onExitColiseum,
  onExitTavern,
  onReturnToStoryModeFromCity,
  onLaunchStoryCity,
  onClaimTavernContractAchievement,
  onUnlockAllHouseTutorialsAchievement,
}: AppScreenRouterProps) {
  const {
    currentScreen,
    setCurrentScreen,
    isTopHudVisible,
    setIsTopHudVisible,
    descFontSize,
    titleSelectedIndex,
    setTitleSelectedIndex,
    previousScreenBeforeShop,
    setPreviousScreenBeforeShop,
    previousScreenBeforeWorkshop,
    setPreviousScreenBeforeWorkshop,
    previousScreenBeforeSpellbook,
    setPreviousScreenBeforeSpellbook,
    previousScreenBeforeForge,
    setPreviousScreenBeforeForge,
    isCampaignLoadingActive,
    setIsCampaignLoadingActive,
    isCityModelsReady,
    setIsCityModelsReady,
    setIsCitySceneReady,
    setCitySceneError,
    citySceneRetryKey,
    setLoadingCampaignMeta,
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
    cityCameraAngle,
    setCityCameraAngle,
    cityZoomLevel,
    setCityZoomLevel,
    isCityEditorOpen,
    setIsCityEditorOpen,
    cityEditorSelectedEntity,
    setCityEditorSelectedEntity,
    cityEditorMoveOnFloorClick,
    setCityEditorMoveOnFloorClick,
    cityEditorSnapToGrid,
    setCityEditorSnapToGrid,
    cityEditorShowAllSections,
    setCityEditorShowAllSections,
    lastCityPlayerPos,
    setLastCityPlayerPos,
    activeCityDialogue,
    setActiveCityDialogue,
    isStoryCityMode,
    setIsStoryCityMode,
    activeStoryId,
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
    isCodexOpen,
    setIsCodexOpen,
    isTrophyModalOpen,
    isTieredModalOpen,
    isColiseumDifficultyModalOpen,
    setIsColiseumDifficultyModalOpen,
    isMasterPieceModalOpen,
    isAssetDownloaderOpen,
    setIsAssetDownloaderOpen,
    isGladiatorDuelModalOpen,
    setIsGladiatorDuelModalOpen,
    isStatsModalOpen,
  } = useUiNavigation();

  const { triggerBattleMessage, setSurvivalOriginScreen } = useCombatActions();

  const {
    pendingRewardModal,
    checkDeckComplete,
    forgeInventory,
    setForgeInventory,
    activeDeckPresetIndex,
    setActiveDeckPresetIndex,
    deckPresets,
    playerDeck,
    setPlayerDeck,
    playerDeckRef,
    orbBank,
    setOrbBank,
    orbBankRef,
    unlockedSpells,
    setUnlockedSpells,
    maxSpellSlots,
    setMaxSpellSlots,
    equippedSpells,
    setEquippedSpells,
    forgeMasteryLevel,
    setForgeMasteryLevel,
    forgeMasteryExp,
    setForgeMasteryExp,
    forgeTotalAttempts,
    setForgeTotalAttempts,
    forgeTotalSuccesses,
    setForgeTotalSuccesses,
    playerName,
    playerGold,
    setPlayerGold,
    playerLevel,
    masterCustomization,
    activeCampaignIndex,
    unlockedCampaigns,
    campaignsProgress,
    nextCampaignRandom,
    campaignPhase,
    alleyCurrentFight,
    tournamentRound,
    defeatedAlleyOpponents,
    defeatedTournamentContenders,
    statsWon,
    survivalHighScore,
    completedHouseTutorials,
    setCompletedHouseTutorials,
    storyProgress,
    recordStoryVictory,
    markStoryGuidanceSeen,
    dailyContracts,
    setDailyContractsInternal,
    syncDailyContractsForToday,
    hasStartedAnyCampaign,
    hasSavedGame,
    hasEnteredCampaignSession,
    checkHasActualSavedGame,
    showSaveConfirmModal,
    saveCurrentDeckToPreset,
    loadDeckFromPreset,
    fuseDice,
    saveProgress,
    loadSavedProgress,
  } = useCampaignPlayer();

  const cityStoryModeData = useMemo(
    () =>
      isStoryCityMode
        ? {
            storyId: activeStoryId,
            storyProgress,
            playerDeck,
            orbBank,
            masterCustomization,
            playerGold,
            playerLevel,
            maxSpellSlots,
            statsWon,
            onStartStoryEncounter,
            onMarkStoryGuidanceSeen: markStoryGuidanceSeen,
          }
        : undefined,
    [
      isStoryCityMode,
      activeStoryId,
      storyProgress,
      playerDeck,
      orbBank,
      masterCustomization,
      playerGold,
      playerLevel,
      maxSpellSlots,
      statsWon,
      onStartStoryEncounter,
      markStoryGuidanceSeen,
    ]
  );

  return (
    <div className="flex-1 w-full min-h-0 relative flex flex-col overflow-hidden">
      <SharedWebGLCanvasHost
        releaseContext={currentScreen === 'TITLE' || currentScreen === 'SPLASH'}
      />

      {currentScreen === 'SPLASH' && (
        <SplashScreenOverlay
          onContinue={() => {
            setCurrentScreen('TITLE');
          }}
        />
      )}

      {currentScreen === 'TITLE' && (
        <TitleView
          hasSavedGame={hasSavedGame}
          checkHasActualSavedGame={checkHasActualSavedGame}
          titleSelectedIndex={titleSelectedIndex}
          setTitleSelectedIndex={setTitleSelectedIndex}
          onContinue={() => {
            loadSavedProgress();
          }}
          onNewCampaign={onStartNewCampaign}
          onExit={() => {
            gameAudio.playCrispClick();
            setShowExitConfirmModal(true);
          }}
          onOpenAssetDownloader={() => {
            gameAudio.playCrispClick();
            setIsAssetDownloaderOpen(true);
          }}
          FullscreenGameLogo={FullscreenGameLogo}
        />
      )}

      {currentScreen === 'CAMPAIGN_HUB' && (
        <CampaignHubContainer
          activeCampaignIndex={activeCampaignIndex}
          isUnresolvedTournament={isUnresolvedTournament}
          hasStartedAnyCampaign={hasStartedAnyCampaign}
          hasEnteredCampaignSession={hasEnteredCampaignSession}
          isForgeUnlocked={unlockedCampaigns.includes(3)}
          isKeyboardNavigationBlocked={isAnyGlobalModalOpen}
          checkDeckComplete={checkDeckComplete}
          triggerBattleMessage={triggerBattleMessage}
          saveProgress={() => saveProgress('CHOOSE')}
          setCurrentScreen={setCurrentScreen}
          setShowReturnTitleConfirmModal={setShowReturnTitleConfirmModal}
          setIsCampaignSelectorOpen={setIsCampaignSelectorOpen}
          setIsColiseumDifficultyModalOpen={setIsColiseumDifficultyModalOpen}
          setIsGameMenuOpen={setIsGameMenuOpen}
          setSurvivalOriginScreen={setSurvivalOriginScreen}
          setPreviousScreenBeforeWorkshop={setPreviousScreenBeforeWorkshop}
          setPreviousScreenBeforeShop={setPreviousScreenBeforeShop}
          setPreviousScreenBeforeSpellbook={setPreviousScreenBeforeSpellbook}
          setPreviousScreenBeforeForge={setPreviousScreenBeforeForge}
          setLoadingCampaignMeta={setLoadingCampaignMeta}
          setIsCityModelsReady={setIsCityModelsReady}
          setIsCitySceneReady={setIsCitySceneReady}
          setCitySceneError={setCitySceneError}
          setIsCampaignLoadingActive={setIsCampaignLoadingActive}
        />
      )}

      {currentScreen === 'STORY_MODE' && (
        <StoryModeView
          storyProgress={storyProgress}
          initialSelectedStoryId={activeStoryId}
          onSaveStory={() => saveProgress('STORY')}
          onSelectStoryToPlay={onLaunchStoryCity}
          onClose={() => {
            setIsStoryCityMode(false);
            setCurrentScreen('CAMPAIGN_HUB');
          }}
          isEscapeBlocked={isAnyGlobalModalOpen}
        />
      )}

      {currentScreen === 'WORKSHOP' && (
        <WorkshopView
          playerDeck={playerDeck}
          setPlayerDeck={setPlayerDeck}
          playerDeckRef={playerDeckRef}
          orbBank={orbBank}
          setOrbBank={setOrbBank}
          orbBankRef={orbBankRef}
          playerLevel={playerLevel}
          onClose={() => setCurrentScreen(previousScreenBeforeWorkshop)}
          checkDeckComplete={checkDeckComplete}
          triggerNotification={(text, color) => triggerBattleMessage(text, color)}
          descFontSize={descFontSize}
          deckPresets={deckPresets}
          activeDeckPresetIndex={activeDeckPresetIndex}
          saveCurrentDeckToPreset={saveCurrentDeckToPreset}
          loadDeckFromPreset={loadDeckFromPreset}
          onClearActivePreset={() => setActiveDeckPresetIndex(null)}
          fuseDice={fuseDice}
          isEscapeBlocked={isAnyGlobalModalOpen}
          FullscreenWorkshopBackground={FullscreenWorkshopBackground}
        />
      )}

      {currentScreen === 'FORGE' && (
        <ForgeContainer
          setPlayerDeck={setPlayerDeck}
          setOrbBank={setOrbBank}
          forgeInventory={forgeInventory}
          setForgeInventory={setForgeInventory}
          forgeMasteryLevel={forgeMasteryLevel}
          setForgeMasteryLevel={setForgeMasteryLevel}
          forgeMasteryExp={forgeMasteryExp}
          setForgeMasteryExp={setForgeMasteryExp}
          forgeTotalAttempts={forgeTotalAttempts}
          setForgeTotalAttempts={setForgeTotalAttempts}
          forgeTotalSuccesses={forgeTotalSuccesses}
          setForgeTotalSuccesses={setForgeTotalSuccesses}
          previousScreenBeforeForge={previousScreenBeforeForge}
          setCurrentScreen={setCurrentScreen}
          activeCampaignIndex={activeCampaignIndex}
          nextCampaignRandom={nextCampaignRandom}
          triggerBattleMessage={triggerBattleMessage}
          descFontSize={descFontSize}
          isEscapeBlocked={isAnyGlobalModalOpen}
        />
      )}

      {currentScreen === 'SPELLBOOK' && (
        <GrimoireView
          unlockedSpells={unlockedSpells}
          maxSpellSlots={maxSpellSlots}
          equippedSpells={equippedSpells}
          setEquippedSpells={setEquippedSpells}
          playerLevel={playerLevel}
          onClose={() => setCurrentScreen(previousScreenBeforeSpellbook || 'CAMPAIGN_HUB')}
          onOpenShop={() => {
            setPreviousScreenBeforeShop('SPELLBOOK');
            setCurrentScreen('SHOP');
          }}
          FullscreenLibroBackground={FullscreenLibroBackground}
          GRIMOIRE_SPELLS={CATALOG_GRIMOIRE_SPELLS}
          MAIN_CDN_BASE={MAIN_CDN_BASE}
          MAIN_RAW_BASE={MAIN_RAW_BASE}
          descFontSize={descFontSize}
          isEscapeBlocked={isAnyGlobalModalOpen}
          triggerNotification={(text, color) => triggerBattleMessage(text, color)}
        />
      )}

      {(currentScreen === 'CODEX_BOOK' || isCodexOpen) && (
        <CodexView
          positioning={isCodexOpen ? 'fixed' : 'absolute'}
          zIndexClass={isCodexOpen ? 'z-[140]' : 'z-20'}
          playerDeck={playerDeck}
          orbBank={orbBank}
          masterOrbs={masterCustomization.attachedOrbs}
          unlockedSpells={unlockedSpells}
          defeatedAlleyOpponents={defeatedAlleyOpponents}
          defeatedTournamentContenders={defeatedTournamentContenders}
          isChampion={Boolean(campaignsProgress[activeCampaignIndex]?.completed)}
          tournamentRound={tournamentRound}
          campaignPhase={campaignPhase}
          activeCampaignIndex={activeCampaignIndex}
          campaignsProgress={campaignsProgress}
          onClose={() => {
            setIsCodexOpen(false);
            if (currentScreen === 'CODEX_BOOK') {
              setCurrentScreen('CAMPAIGN_HUB');
            }
          }}
          FullscreenCodexBackground={FullscreenCodexBackground}
          isKeyboardBlocked={
            isGameMenuOpen ||
            isHowToPlayOpen ||
            isStatsModalOpen ||
            isTrophyModalOpen ||
            isTieredModalOpen ||
            isMasterPieceModalOpen ||
            isAssetDownloaderOpen ||
            isCampaignSelectorOpen ||
            isColiseumDifficultyModalOpen ||
            isGladiatorDuelModalOpen ||
            showSaveConfirmModal ||
            showResetConfirmModal ||
            showExitConfirmModal ||
            showReturnTitleConfirmModal ||
            Boolean(inspectedCreature)
          }
        />
      )}

      {(currentScreen === 'SHOP' || currentScreen === 'SHOP_INTERIOR') && (
        <ShopContainer
          mode={currentScreen}
          playerGold={playerGold}
          setPlayerGold={setPlayerGold}
          playerDeck={playerDeck}
          setPlayerDeck={setPlayerDeck}
          orbBank={orbBank}
          setOrbBank={setOrbBank}
          unlockedSpells={unlockedSpells}
          setUnlockedSpells={setUnlockedSpells}
          maxSpellSlots={maxSpellSlots}
          setMaxSpellSlots={setMaxSpellSlots}
          playerLevel={playerLevel}
          playerName={playerName}
          isModalActive={isAnyGlobalModalOpen || isTrophyModalOpen}
          shopActiveDialogue={shopActiveDialogue}
          setShopActiveDialogue={setShopActiveDialogue}
          previousScreenBeforeShop={previousScreenBeforeShop}
          setPreviousScreenBeforeShop={setPreviousScreenBeforeShop}
          setCurrentScreen={setCurrentScreen}
          onExitShop={onExitShop}
          onOpenGameMenu={() => setIsGameMenuOpen(true)}
        />
      )}

      {currentScreen === 'CITY_EXPLORATION' && (
        <CityContainer
          isCodexOpen={isCodexOpen}
          isCampaignLoadingActive={isCampaignLoadingActive}
          isCityModelsReady={isCityModelsReady}
          citySceneRetryKey={citySceneRetryKey}
          activeCampaignIndex={effectiveCityCampaignIndex}
          isForgeUnlocked={unlockedCampaigns.includes(3)}
          playerName={playerName}
          campaignsProgress={campaignsProgress}
          isGameMenuOpen={isGameMenuOpen}
          isTrophyModalOpen={isTrophyModalOpen}
          showSaveConfirmModal={showSaveConfirmModal}
          inspectedCreature={inspectedCreature}
          pendingRewardModal={pendingRewardModal}
          isAnyGlobalModalOpen={isAnyGlobalModalOpen}
          isTopHudVisible={isTopHudVisible}
          setIsTopHudVisible={setIsTopHudVisible}
          cityTimeOfDay={cityTimeOfDay}
          cityCameraAngle={cityCameraAngle}
          setCityCameraAngle={setCityCameraAngle}
          cityZoomLevel={cityZoomLevel}
          setCityZoomLevel={setCityZoomLevel}
          isFullscreen={isFullscreen}
          toggleAppFullscreen={toggleAppFullscreen}
          setIsGameMenuOpen={setIsGameMenuOpen}
          isCityEditorOpen={isCityEditorOpen}
          setIsCityEditorOpen={setIsCityEditorOpen}
          cityEditorSelectedEntity={cityEditorSelectedEntity}
          setCityEditorSelectedEntity={setCityEditorSelectedEntity}
          cityEditorMoveOnFloorClick={cityEditorMoveOnFloorClick}
          setCityEditorMoveOnFloorClick={setCityEditorMoveOnFloorClick}
          cityEditorSnapToGrid={cityEditorSnapToGrid}
          setCityEditorSnapToGrid={setCityEditorSnapToGrid}
          cityEditorShowAllSections={cityEditorShowAllSections}
          setCityEditorShowAllSections={setCityEditorShowAllSections}
          lastCityPlayerPos={lastCityPlayerPos}
          setLastCityPlayerPos={setLastCityPlayerPos}
          activeCityDialogue={activeCityDialogue}
          setActiveCityDialogue={setActiveCityDialogue}
          campaignPhase={campaignPhase}
          alleyCurrentFight={alleyCurrentFight}
          defeatedAlleyOpponents={defeatedAlleyOpponents}
          onStartAlleyFight={onStartAlleyFight}
          onEnterArena={onEnterArena}
          onEnterShop={onEnterShop}
          onEnterWorkshop={onEnterWorkshop}
          onEnterTavern={onEnterTavern}
          onOpenCodex={onOpenCodex}
          onOpenSpellbook={onOpenSpellbook}
          onReturnToHub={onReturnToHub}
          onEnterHouse={onEnterHouse}
          setCitySceneError={setCitySceneError}
          setIsCitySceneReady={setIsCitySceneReady}
          setIsCampaignLoadingActive={setIsCampaignLoadingActive}
          setCurrentScreen={setCurrentScreen}
          isStoryMode={isStoryCityMode}
          storyModeData={cityStoryModeData}
          onReturnToStoryMode={onReturnToStoryModeFromCity}
        />
      )}

      {currentScreen === 'WORKSHOP_INTERIOR' && (
        <ErrorBoundary
          key="eb_workshop_interior"
          fallbackTitle="ERROR EN LA ESCENA 3D DEL TALLER"
          onResetToSafeScreen={() => setCurrentScreen('CAMPAIGN_HUB')}
        >
          <WorkshopInteriorView
            playerName={playerName}
            isForgeUnlocked={unlockedCampaigns.includes(3)}
            isModalActive={isAnyGlobalModalOpen || isTrophyModalOpen}
            workshopActiveDialogue={workshopActiveDialogue}
            setWorkshopActiveDialogue={setWorkshopActiveDialogue}
            onOpenWorkshopCatalog={() => {
              setPreviousScreenBeforeWorkshop('WORKSHOP_INTERIOR');
              setCurrentScreen('WORKSHOP');
            }}
            onOpenForgeCatalog={() => {
              if (!unlockedCampaigns.includes(3)) {
                gameAudio.playErrorBuzz();
                triggerBattleMessage(
                  '🔒 La Gran Fragua requiere desbloquear las campañas avanzadas.',
                  '#f43f5e'
                );
                return;
              }
              setPreviousScreenBeforeForge('WORKSHOP_INTERIOR');
              setCurrentScreen('FORGE');
            }}
            onExitWorkshop={onExitWorkshop}
            onOpenGameMenu={() => setIsGameMenuOpen(true)}
          />
        </ErrorBoundary>
      )}

      {currentScreen === 'COLISEUM_INTERIOR' && (
        <ColiseumContainer
          playerName={playerName}
          campaignPhase={campaignPhase}
          defeatedAlleyOpponentsCount={defeatedAlleyOpponents.length}
          activeCampaignIndex={activeCampaignIndex}
          campaignsProgress={campaignsProgress}
          survivalHighScore={survivalHighScore}
          tournamentRound={tournamentRound}
          isAnyGlobalModalOpen={isAnyGlobalModalOpen}
          isColiseumDifficultyModalOpen={isColiseumDifficultyModalOpen}
          isTrophyModalOpen={isTrophyModalOpen}
          isUnresolvedTournament={isUnresolvedTournament}
          activeDialogue={coliseumActiveDialogue}
          setActiveDialogue={setColiseumActiveDialogue}
          startCampaignEncounter={onStartColiseumEncounter}
          setSurvivalOriginScreen={setSurvivalOriginScreen}
          setIsColiseumDifficultyModalOpen={setIsColiseumDifficultyModalOpen}
          setIsGladiatorDuelModalOpen={setIsGladiatorDuelModalOpen}
          setCurrentScreen={setCurrentScreen}
          triggerBattleMessage={triggerBattleMessage}
          onExitColiseum={onExitColiseum}
          onOpenGameMenu={() => setIsGameMenuOpen(true)}
        />
      )}

      {currentScreen === 'TAVERN_INTERIOR' && (
        <ErrorBoundary
          key="eb_tavern_interior"
          fallbackTitle="ERROR EN LA ESCENA 3D DE LA TABERNA"
          onResetToSafeScreen={() => setCurrentScreen('CAMPAIGN_HUB')}
        >
          <TavernInteriorView
            playerName={playerName}
            dailyContracts={dailyContracts}
            setDailyContracts={setDailyContractsInternal}
            playerLevel={playerLevel}
            playerGold={playerGold}
            setPlayerGold={setPlayerGold}
            unlockedCampaigns={unlockedCampaigns}
            isAnyGlobalModalOpen={isAnyGlobalModalOpen}
            isTrophyModalOpen={isTrophyModalOpen}
            tavernActiveDialogue={tavernActiveDialogue}
            setTavernActiveDialogue={setTavernActiveDialogue}
            isTavernContractBoardOpen={isTavernContractBoardOpen}
            setIsTavernContractBoardOpen={setIsTavernContractBoardOpen}
            onOpenSpellbook={() => {
              setPreviousScreenBeforeSpellbook('TAVERN_INTERIOR');
              setCurrentScreen('SPELLBOOK');
            }}
            onOpenCodex={() => setIsCodexOpen(true)}
            onExitTavern={onExitTavern}
            onOpenGameMenu={() => setIsGameMenuOpen(true)}
            onRefreshDailyContracts={syncDailyContractsForToday}
            onClaimContractAchievement={onClaimTavernContractAchievement}
            triggerNotification={(text, color) => triggerBattleMessage(text, color)}
          />
        </ErrorBoundary>
      )}

      {currentScreen === 'HOUSE_INTERIOR' && currentVisitedHouse && (
        <ErrorBoundary
          key="eb_house_interior"
          fallbackTitle="ERROR EN EL INTERIOR 3D"
          onResetToSafeScreen={() => setCurrentScreen('CAMPAIGN_HUB')}
        >
          <HouseInteriorView
            currentVisitedHouse={currentVisitedHouse}
            playerName={playerName}
            isAnyGlobalModalOpen={isAnyGlobalModalOpen}
            isHouseDialogueOpen={isHouseDialogueOpen}
            setIsHouseDialogueOpen={setIsHouseDialogueOpen}
            completedHouseTutorials={completedHouseTutorials}
            setCompletedHouseTutorials={setCompletedHouseTutorials}
            onExit={() => {
              gameAudio.playConfirmSelect();
              if (currentVisitedHouse) {
                setLastCityPlayerPos(getHouseSafeExitPos(currentVisitedHouse));
              }
              setIsHouseDialogueOpen(false);
              setCurrentScreen('CITY_EXPLORATION');
            }}
            onStartLessonCombat={onStartHouseLessonCombat}
            onOpenGameMenu={() => setIsGameMenuOpen(true)}
            onUnlockAllTutorialsAchievement={onUnlockAllHouseTutorialsAchievement}
            triggerNotification={(text, color) => triggerBattleMessage(text, color)}
          />
        </ErrorBoundary>
      )}

      {shouldMountCombatContainer && (
        <CombatContainer
          apiRef={combatApiRef}
          sdk={sdk}
          gameStateStatus={gameState.status}
          setGameState={setGameState}
          gameStatusRef={gameStatusRef}
          syncGameStatus={syncGameStatus}
          victoryHandledRef={victoryHandledRef}
          cityTimeOfDay={cityTimeOfDay}
          isAnyAppGlobalModalOpen={isAnyGlobalModalOpen}
          inspectedCreature={inspectedCreature}
          onRecordStoryVictory={recordStoryVictory}
        />
      )}
    </div>
  );
}
