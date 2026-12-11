import React, { useCallback } from 'react';
import { gameAudio } from './utils';
import { CampaignSelectorModal } from './CampaignSelectorModal';
import { CampaignLoadingScreen } from './CampaignLoadingScreen';
import { disposeUnusedCityAssets } from './cityEnvironmentPreloader';
import { MasterPieceModal } from './MasterPieceModal';
import { LevelUpChoiceModal } from './LevelUpChoiceModal';
import { NewCampaignModal } from './NewCampaignModal';
import { DiskCacheModal } from './DiskCacheModal';
import { AchievementsManager } from './AchievementsManager';
import { ConfirmationModals } from './ConfirmationModals';
import { SecondaryModals, InspectedCreatureData } from './SecondaryModals';
import { GameMenuModal } from './GameMenuModal';
import { StatsModal } from './StatsModal';
import {
  FullscreenCodexBackground,
  FullscreenGameLogo,
  FullscreenMenuBackground,
} from './ScreenBackgrounds';
import { useUiNavigation } from './UiNavigationContext';
import { useCampaignPlayer } from './CampaignPlayerContext';
import { useCombatActions } from './CombatActionsContext';
import { requestSharedWebglRetry } from './SharedWebGLStage';

export interface AppGlobalModalsProps {
  isFullscreen: boolean;
  toggleAppFullscreen: () => void;
  inspectedCreature: InspectedCreatureData | null;
  setInspectedCreature: React.Dispatch<React.SetStateAction<InspectedCreatureData | null>>;
  returnToMenuAfterModalRef: React.MutableRefObject<boolean>;
  isUnresolvedTournament: boolean;
  isSaveBlockedByTournament: boolean;
  isStoryModeContext: boolean;
  onOpenContextualSave: () => void;
  onReturnToHub: () => void;
  onLaunchCampaign: (indexToLaunch?: number, restartForce?: boolean) => void;
  onConfirmName: (e?: React.FormEvent) => boolean;
  onConfirmReturnToTitle: () => void;
  onConfirmExitGame: () => void;
}

export function AppGlobalModals({
  isFullscreen,
  toggleAppFullscreen,
  inspectedCreature,
  setInspectedCreature,
  returnToMenuAfterModalRef,
  isUnresolvedTournament,
  isSaveBlockedByTournament,
  isStoryModeContext,
  onOpenContextualSave,
  onReturnToHub,
  onLaunchCampaign,
  onConfirmName,
  onConfirmReturnToTitle,
  onConfirmExitGame,
}: AppGlobalModalsProps) {
  const {
    currentScreen,
    setCurrentScreen,
    descFontSize,
    setDescFontSize,
    isMusicMuted,
    setIsMusicMuted,
    musicVolume,
    setMusicVolume,
    ambienceVolume,
    setAmbienceVolume,
    sfxVolume,
    setSfxVolume,
    isSfxMuted,
    setIsSfxMuted,
    isCampaignLoadingActive,
    setIsCampaignLoadingActive,
    setIsCityModelsReady,
    isCitySceneReady,
    setIsCitySceneReady,
    citySceneError,
    setCitySceneError,
    setCitySceneRetryKey,
    loadingCampaignMeta,
    isStoryCityMode,
    setIsStoryCityMode,
    isGameMenuOpen,
    setIsGameMenuOpen,
    isHowToPlayOpen,
    setIsHowToPlayOpen,
    isCampaignSelectorOpen,
    setIsCampaignSelectorOpen,
    showExitConfirmModal,
    setShowExitConfirmModal,
    showReturnTitleConfirmModal,
    setShowReturnTitleConfirmModal,
    showResetConfirmModal,
    setShowResetConfirmModal,
    showNameModal,
    setShowNameModal,
    secretCodeActivatedModal,
    setSecretCodeActivatedModal,
    isTrophyModalOpen,
    setIsTrophyModalOpen,
    isTieredModalOpen,
    setIsTieredModalOpen,
    isMasterPieceModalOpen,
    setIsMasterPieceModalOpen,
    isAssetDownloaderOpen,
    setIsAssetDownloaderOpen,
    deckFullModal,
    setDeckFullModal,
    isStatsModalOpen,
    setIsStatsModalOpen,
    showSecretUnlockModal,
    setShowSecretUnlockModal,
  } = useUiNavigation();

  const { triggerBattleMessage } = useCombatActions();

  const {
    achievements,
    tieredAchievements,
    lockedCampaignAlertModal,
    setLockedCampaignAlertModal,
    nameInput,
    setNameInput,
    assignedSummary,
    setAssignedSummary,
    trophyCategory,
    setTrophyCategory,
    deckIncompleteModal,
    setDeckIncompleteModal,
    syncAchievementsNow,
    handleClaimTieredReward,
    handleClaimTrophyReward,
    playerDeck,
    orbBank,
    setOrbBank,
    forgeMasteryLevel,
    forgeMasteryExp,
    forgeTotalAttempts,
    forgeTotalSuccesses,
    playerName,
    playerExp,
    playerLevel,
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
    activeCampaignIndex,
    selectedCampaignIndex,
    setSelectedCampaignIndex,
    unlockedCampaigns,
    campaignsProgress,
    statsWon,
    statsCampaignLosses,
    statsColiseumLosses,
    statsMinionsSummoned,
    survivalHighScore,
    levelUpChoiceModal,
    pendingLevelUpQueue,
    advanceLevelUpModal,
    showSaveConfirmModal,
    setShowSaveConfirmModal,
    saveModalScope,
    executeSaveGame,
  } = useCampaignPlayer();

  const handleOpenMasterPiece = useCallback(() => {
    returnToMenuAfterModalRef.current = true;
    setIsGameMenuOpen(false);
    setIsMasterPieceModalOpen(true);
  }, [returnToMenuAfterModalRef, setIsGameMenuOpen, setIsMasterPieceModalOpen]);

  const handleOpenStats = useCallback(() => {
    syncAchievementsNow();
    returnToMenuAfterModalRef.current = true;
    setIsGameMenuOpen(false);
    setIsStatsModalOpen(true);
  }, [returnToMenuAfterModalRef, setIsGameMenuOpen, setIsStatsModalOpen, syncAchievementsNow]);

  const handleOpenTrophies = useCallback(() => {
    syncAchievementsNow();
    returnToMenuAfterModalRef.current = true;
    setIsGameMenuOpen(false);
    setIsTrophyModalOpen(true);
  }, [returnToMenuAfterModalRef, setIsGameMenuOpen, setIsTrophyModalOpen, syncAchievementsNow]);

  const handleOpenTieredAchievements = useCallback(() => {
    syncAchievementsNow();
    returnToMenuAfterModalRef.current = true;
    setIsGameMenuOpen(false);
    setIsTieredModalOpen(true);
  }, [returnToMenuAfterModalRef, setIsGameMenuOpen, setIsTieredModalOpen, syncAchievementsNow]);

  return (
    <>
      <GameMenuModal
        isOpen={isGameMenuOpen}
        onClose={() => setIsGameMenuOpen(false)}
        currentScreen={currentScreen}
        isSfxMuted={isSfxMuted}
        setIsSfxMuted={setIsSfxMuted}
        isMusicMuted={isMusicMuted}
        setIsMusicMuted={setIsMusicMuted}
        musicVolume={musicVolume}
        setMusicVolume={setMusicVolume}
        ambienceVolume={ambienceVolume}
        setAmbienceVolume={setAmbienceVolume}
        sfxVolume={sfxVolume}
        setSfxVolume={setSfxVolume}
        descFontSize={descFontSize}
        setDescFontSize={setDescFontSize}
        isFullscreen={isFullscreen}
        toggleAppFullscreen={toggleAppFullscreen}
        onOpenMasterPiece={handleOpenMasterPiece}
        onOpenStats={handleOpenStats}
        onOpenTrophies={handleOpenTrophies}
        onOpenTieredAchievements={handleOpenTieredAchievements}
        onOpenSaveMenu={onOpenContextualSave}
        isSaveLockedInTournament={isSaveBlockedByTournament}
        isStoryModeContext={isStoryModeContext}
        isForgeUnlocked={unlockedCampaigns.includes(3)}
        onReturnToHub={onReturnToHub}
        FullscreenMenuBackground={FullscreenMenuBackground}
      />

      <StatsModal
        isOpen={isStatsModalOpen}
        onClose={() => {
          setIsStatsModalOpen(false);
          if (returnToMenuAfterModalRef.current) {
            returnToMenuAfterModalRef.current = false;
            setIsGameMenuOpen(true);
          }
        }}
        playerName={playerName}
        statsWon={statsWon}
        statsCampaignLosses={statsCampaignLosses}
        statsColiseumLosses={statsColiseumLosses}
        survivalHighScore={survivalHighScore}
        statsMinionsSummoned={statsMinionsSummoned}
        campaignsProgress={campaignsProgress}
        achievements={achievements}
        unlockedCampaigns={unlockedCampaigns}
        maxPlayerHp={maxPlayerHp}
        playerLevel={playerLevel}
        playerExp={playerExp}
        forgeMasteryLevel={forgeMasteryLevel}
        forgeMasteryExp={forgeMasteryExp}
        forgeTotalAttempts={forgeTotalAttempts}
        forgeTotalSuccesses={forgeTotalSuccesses}
        onOpenAchievements={() => {
          syncAchievementsNow();
          setIsStatsModalOpen(false);
          setIsTrophyModalOpen(true);
        }}
        FullscreenStatsBackground={FullscreenMenuBackground}
      />

      <AchievementsManager
        isTrophyModalOpen={isTrophyModalOpen}
        setIsTrophyModalOpen={setIsTrophyModalOpen}
        isTieredModalOpen={isTieredModalOpen}
        setIsTieredModalOpen={setIsTieredModalOpen}
        onCloseTrophyModal={() => {
          setIsTrophyModalOpen(false);
          if (returnToMenuAfterModalRef.current) {
            returnToMenuAfterModalRef.current = false;
            setIsGameMenuOpen(true);
          }
        }}
        onCloseTieredModal={() => {
          setIsTieredModalOpen(false);
          if (returnToMenuAfterModalRef.current) {
            returnToMenuAfterModalRef.current = false;
            setIsGameMenuOpen(true);
          }
        }}
        achievements={achievements}
        onClaimTrophyReward={handleClaimTrophyReward}
        trophyCategory={trophyCategory}
        setTrophyCategory={setTrophyCategory}
        isCampaign4Unlocked={unlockedCampaigns.includes(3)}
        descFontSize={descFontSize}
        tieredAchievements={tieredAchievements}
        onClaimTierReward={handleClaimTieredReward}
      />

      <ConfirmationModals
        showResetConfirmModal={showResetConfirmModal}
        setShowResetConfirmModal={setShowResetConfirmModal}
        onConfirmReset={() => {
          setNameInput('');
          setShowNameModal(true);
        }}
        showSaveConfirmModal={showSaveConfirmModal}
        setShowSaveConfirmModal={setShowSaveConfirmModal}
        saveModalScope={saveModalScope}
        isCampaignSaveLocked={isSaveBlockedByTournament}
        onExecuteSaveGame={executeSaveGame}
        showReturnTitleConfirmModal={showReturnTitleConfirmModal}
        setShowReturnTitleConfirmModal={setShowReturnTitleConfirmModal}
        onConfirmReturnToTitle={onConfirmReturnToTitle}
        showExitConfirmModal={showExitConfirmModal}
        setShowExitConfirmModal={setShowExitConfirmModal}
        onConfirmExitGame={onConfirmExitGame}
      />

      <CampaignSelectorModal
        isOpen={isCampaignSelectorOpen}
        onClose={() => setIsCampaignSelectorOpen(false)}
        selectedCampaignIndex={selectedCampaignIndex}
        setSelectedCampaignIndex={setSelectedCampaignIndex}
        unlockedCampaigns={unlockedCampaigns}
        activeCampaignIndex={activeCampaignIndex}
        campaignsProgress={campaignsProgress}
        isTournamentInProgress={isUnresolvedTournament}
        onLaunchCampaign={(idx, restart) => onLaunchCampaign(idx, restart)}
        onShowLockedAlert={(modalData) => setLockedCampaignAlertModal(modalData)}
      />

      <CampaignLoadingScreen
        isOpen={isCampaignLoadingActive}
        campaignNumber={loadingCampaignMeta?.num || 1}
        campaignTitle={loadingCampaignMeta?.title || 'El Camino al Torneo'}
        accentColor={loadingCampaignMeta?.accent || '#f59e0b'}
        bgUrl={loadingCampaignMeta?.bgUrl}
        isForgeUnlocked={unlockedCampaigns.includes(3)}
        isSceneReady={isCitySceneReady}
        sceneError={citySceneError}
        onModelsReady={() => setIsCityModelsReady(true)}
        onRetryScene={() => {
          setCitySceneError(null);
          setIsCitySceneReady(false);
          requestSharedWebglRetry();
          setCitySceneRetryKey((k) => k + 1);
        }}
        onCancel={() => {
          disposeUnusedCityAssets(true);
          setCitySceneError(null);
          setIsCityModelsReady(false);
          setIsCitySceneReady(false);
          setIsCampaignLoadingActive(false);
          if (isStoryCityMode) {
            setIsStoryCityMode(false);
            setCurrentScreen('STORY_MODE');
          } else {
            setCurrentScreen('CAMPAIGN_HUB');
          }
        }}
        onLoaded={() => {
          setCitySceneError(null);
          setIsCityModelsReady(true);
          setIsCampaignLoadingActive(false);
          gameAudio.playVictoryFanfare();
          triggerBattleMessage(
            `¡Modelos 3D e iluminación cargados! Explora la Ciudadela y combate.`,
            loadingCampaignMeta?.accent || '#fbbf24'
          );
        }}
      />

      <NewCampaignModal
        isOpen={showNameModal}
        nameInput={nameInput}
        setNameInput={setNameInput}
        onConfirmName={onConfirmName}
        onClose={() => setShowNameModal(false)}
        assignedSummary={assignedSummary}
        secretCodeActivatedModal={secretCodeActivatedModal}
        playerDeck={playerDeck}
        onConfirmSummary={() => {
          setAssignedSummary(null);
          setSecretCodeActivatedModal(false);
          setCurrentScreen('CAMPAIGN_HUB');
          gameAudio.playConfirmSelect();
        }}
        FullscreenGameLogo={FullscreenGameLogo}
      />

      <SecondaryModals
        lockedCampaignAlertModal={lockedCampaignAlertModal}
        onCloseLockedCampaignAlert={() => setLockedCampaignAlertModal(null)}
        deckIncompleteModal={deckIncompleteModal}
        onCloseDeckIncomplete={() => setDeckIncompleteModal(null)}
        deckFullModal={deckFullModal}
        onCloseDeckFull={() => setDeckFullModal(false)}
        secretCodeActivatedModal={secretCodeActivatedModal && !assignedSummary}
        onCloseSecretCodeModal={() => setSecretCodeActivatedModal(false)}
        showSecretUnlockModal={showSecretUnlockModal}
        onCloseSecretUnlockModal={() => setShowSecretUnlockModal(false)}
        inspectedCreature={inspectedCreature}
        onCloseInspectedCreature={() => setInspectedCreature(null)}
        FullscreenCodexBackground={FullscreenCodexBackground}
        isHowToPlayOpen={isHowToPlayOpen}
        onCloseHowToPlay={() => setIsHowToPlayOpen(false)}
      />

      {isMasterPieceModalOpen && (
        <MasterPieceModal
          playerName={playerName}
          playerLevel={playerLevel}
          maxPlayerHp={maxPlayerHp}
          masterAtkBonus={masterAtkBonus}
          masterStartingManaBonus={masterStartingManaBonus}
          masterShieldChargeLevel={masterShieldChargeLevel}
          masterCustomization={masterCustomization}
          onUpdateMasterCustomization={setMasterCustomization}
          orbBank={orbBank}
          onUpdateOrbBank={setOrbBank}
          triggerNotification={(text, color) => triggerBattleMessage(text, color)}
          onClose={() => {
            returnToMenuAfterModalRef.current = false;
            setIsMasterPieceModalOpen(false);
            setIsGameMenuOpen(true);
          }}
        />
      )}

      {isAssetDownloaderOpen && (
        <DiskCacheModal
          isOpen={isAssetDownloaderOpen}
          onClose={() => setIsAssetDownloaderOpen(false)}
        />
      )}

      {levelUpChoiceModal && (
        <LevelUpChoiceModal
          isOpen={Boolean(levelUpChoiceModal)}
          newLevel={levelUpChoiceModal.newLevel}
          pendingRemainingCount={pendingLevelUpQueue.length}
          maxPlayerHp={maxPlayerHp}
          masterAtkBonus={masterAtkBonus}
          masterStartingManaBonus={masterStartingManaBonus}
          masterShieldChargeLevel={masterShieldChargeLevel}
          onUpgradeHp={() => {
            const currentLvl = levelUpChoiceModal.newLevel;
            setMaxPlayerHp((prev) => prev + 4);
            triggerBattleMessage('❤️ ¡+4 HP Máximo permanente para tu Rey Soberano!', '#10b981');
            gameAudio.playLevelUpStinger();
            advanceLevelUpModal(currentLvl);
          }}
          onUpgradeAtk={() => {
            const currentLvl = levelUpChoiceModal.newLevel;
            setMasterAtkBonus((prev) => prev + 1);
            triggerBattleMessage('⚔️ ¡+1 de Ataque (ATK) permanente para tu Rey Soberano!', '#f43f5e');
            gameAudio.playLevelUpStinger();
            advanceLevelUpModal(currentLvl);
          }}
          onUpgradeStartingMana={() => {
            const currentLvl = levelUpChoiceModal.newLevel;
            setMasterStartingManaBonus((prev) => prev + 1);
            triggerBattleMessage('⚡ ¡+1 de Maná inicial en todas las batallas!', '#38bdf8');
            gameAudio.playLevelUpStinger();
            advanceLevelUpModal(currentLvl);
          }}
          onUpgradeShield={() => {
            const currentLvl = levelUpChoiceModal.newLevel;
            const nextShieldLevel = masterShieldChargeLevel + 1;
            setMasterShieldChargeLevel(nextShieldLevel);
            triggerBattleMessage(
              `🛡️ ¡Manto del Bastión Nv.${nextShieldLevel}! Empiezas cada combate con ${nextShieldLevel} ${
                nextShieldLevel === 1 ? 'carga' : 'cargas'
              } de Escudo Arcano.`,
              '#fbbf24'
            );
            gameAudio.playLevelUpStinger();
            advanceLevelUpModal(currentLvl);
          }}
          onClose={() => advanceLevelUpModal()}
        />
      )}
    </>
  );
}
