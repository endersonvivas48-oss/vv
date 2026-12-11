import React, { useCallback, useEffect, useState } from 'react';
import { BattleRewardModalData, CityDialogueData } from './types';
import { StoryCityModeData } from './storyModeTypes';
import { ResidentialHouseData } from './MedievalHouse';
import { CampaignProgressData } from './playerPersistenceStore';
import { InspectedCreatureData } from './SecondaryModals';
import { AppScreen } from './classicAchievementsData';
import { ErrorBoundary } from './ErrorBoundary';
import { CityExplorationView } from './CityExplorationView';
import { CityExplorationHud } from './CityExplorationHud';
import {
  CityLayoutEditorOverlay,
  CityEditorSelection,
} from './CityLayoutEditorOverlay';

export interface CityContainerProps {
  isCodexOpen: boolean;
  isCampaignLoadingActive: boolean;
  isCityModelsReady: boolean;
  citySceneRetryKey: number;
  activeCampaignIndex: number;
  isForgeUnlocked: boolean;
  playerName: string;
  campaignsProgress: Record<number, CampaignProgressData>;
  isGameMenuOpen: boolean;
  isTrophyModalOpen: boolean;
  showSaveConfirmModal: boolean;
  inspectedCreature: InspectedCreatureData | null;
  pendingRewardModal: BattleRewardModalData | null;
  isAnyGlobalModalOpen: boolean;
  isTopHudVisible: boolean;
  setIsTopHudVisible: React.Dispatch<React.SetStateAction<boolean>>;
  cityTimeOfDay: 0 | 1 | 2;
  cityCameraAngle: number;
  setCityCameraAngle: React.Dispatch<React.SetStateAction<number>>;
  cityZoomLevel: number;
  setCityZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  isFullscreen: boolean;
  toggleAppFullscreen: () => void;
  setIsGameMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isCityEditorOpen: boolean;
  setIsCityEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  cityEditorSelectedEntity: CityEditorSelection | null;
  setCityEditorSelectedEntity: React.Dispatch<React.SetStateAction<CityEditorSelection | null>>;
  cityEditorMoveOnFloorClick: boolean;
  setCityEditorMoveOnFloorClick: React.Dispatch<React.SetStateAction<boolean>>;
  cityEditorSnapToGrid: boolean;
  setCityEditorSnapToGrid: React.Dispatch<React.SetStateAction<boolean>>;
  cityEditorShowAllSections: boolean;
  setCityEditorShowAllSections: React.Dispatch<React.SetStateAction<boolean>>;
  lastCityPlayerPos: [number, number, number];
  setLastCityPlayerPos: React.Dispatch<React.SetStateAction<[number, number, number]>>;
  activeCityDialogue: CityDialogueData | null;
  setActiveCityDialogue: React.Dispatch<React.SetStateAction<CityDialogueData | null>>;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  alleyCurrentFight: number;
  defeatedAlleyOpponents: string[];
  onStartAlleyFight: (oppId: string, spawnPos?: [number, number, number]) => void;
  onEnterArena: () => void;
  onEnterShop: () => void;
  onEnterWorkshop: () => void;
  onEnterTavern: () => void;
  onOpenCodex: () => void;
  onOpenSpellbook: () => void;
  onReturnToHub: () => void;
  onEnterHouse: (house: ResidentialHouseData) => void;
  setCitySceneError: React.Dispatch<React.SetStateAction<string | null>>;
  setIsCitySceneReady: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCampaignLoadingActive: React.Dispatch<React.SetStateAction<boolean>>;
  setCurrentScreen: React.Dispatch<React.SetStateAction<AppScreen>>;
  isStoryMode?: boolean;
  storyModeData?: StoryCityModeData;
  onReturnToStoryMode?: () => void;
}

export const CityContainer: React.FC<CityContainerProps> = ({
  isCodexOpen,
  isCampaignLoadingActive,
  isCityModelsReady,
  citySceneRetryKey,
  activeCampaignIndex,
  isForgeUnlocked,
  playerName,
  campaignsProgress,
  isGameMenuOpen,
  isTrophyModalOpen,
  showSaveConfirmModal,
  inspectedCreature,
  pendingRewardModal,
  isAnyGlobalModalOpen,
  isTopHudVisible,
  setIsTopHudVisible,
  cityTimeOfDay,
  cityCameraAngle,
  setCityCameraAngle,
  cityZoomLevel,
  setCityZoomLevel,
  isFullscreen,
  toggleAppFullscreen,
  setIsGameMenuOpen,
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
  campaignPhase,
  alleyCurrentFight,
  defeatedAlleyOpponents,
  onStartAlleyFight,
  onEnterArena,
  onEnterShop,
  onEnterWorkshop,
  onEnterTavern,
  onOpenCodex,
  onOpenSpellbook,
  onReturnToHub,
  onEnterHouse,
  setCitySceneError,
  setIsCitySceneReady,
  setIsCampaignLoadingActive,
  setCurrentScreen,
  isStoryMode = false,
  storyModeData,
  onReturnToStoryMode,
}) => {
  const [isHudHidden, setIsHudHidden] = useState(false);
  const [isPedestrianMode, setIsPedestrianMode] = useState(false);

  const handleRotateCameraLeft = useCallback(
    () => setCityCameraAngle((prev) => prev - Math.PI / 4),
    [setCityCameraAngle]
  );
  const handleRotateCameraRight = useCallback(
    () => setCityCameraAngle((prev) => prev + Math.PI / 4),
    [setCityCameraAngle]
  );
  const handleCitySceneReady = useCallback(() => {
    setCitySceneError(null);
    setIsCitySceneReady(true);
  }, [setCitySceneError, setIsCitySceneReady]);
  const isModalBlockingHudToggle = Boolean(
    isAnyGlobalModalOpen ||
      isCodexOpen ||
      isGameMenuOpen ||
      isTrophyModalOpen ||
      showSaveConfirmModal ||
      inspectedCreature ||
      pendingRewardModal ||
      activeCityDialogue
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isModalBlockingHudToggle) return;
      const key = event.key.toLowerCase();
      if ((key !== 'h' && key !== 'p') || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (key === 'h') {
        setIsHudHidden((previous) => !previous);
        return;
      }
      setIsPedestrianMode((previous) => {
        const next = !previous;
        if (next) setCityZoomLevel(1.0);
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalBlockingHudToggle, setCityZoomLevel]);

  return (
    <>
      {!isCodexOpen && !isHudHidden && (
        <CityExplorationHud
          isTopHudVisible={isTopHudVisible}
          onToggleTopHud={() => setIsTopHudVisible((prev) => !prev)}
          cityTimeOfDay={cityTimeOfDay}
          cityCameraAngle={cityCameraAngle}
          setCityCameraAngle={setCityCameraAngle}
          cityZoomLevel={cityZoomLevel}
          setCityZoomLevel={setCityZoomLevel}
          isPedestrianMode={isPedestrianMode}
          onTogglePedestrianMode={() => {
            setIsPedestrianMode((previous) => {
              const next = !previous;
              if (next) setCityZoomLevel(1.0);
              return next;
            });
          }}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleAppFullscreen}
          onOpenGameMenu={() => setIsGameMenuOpen(true)}
        />
      )}

      {!isCodexOpen && (
        <CityLayoutEditorOverlay
          isOpen={isCityEditorOpen && !isAnyGlobalModalOpen && !activeCityDialogue}
          onClose={() => setIsCityEditorOpen(false)}
          activeCampaignIndex={activeCampaignIndex}
          playerPos={lastCityPlayerPos}
          selectedEntity={cityEditorSelectedEntity}
          onSelectEntity={setCityEditorSelectedEntity}
          moveOnFloorClick={cityEditorMoveOnFloorClick}
          setMoveOnFloorClick={setCityEditorMoveOnFloorClick}
          snapToGrid={cityEditorSnapToGrid}
          setSnapToGrid={setCityEditorSnapToGrid}
          showAllSections={cityEditorShowAllSections}
          setShowAllSections={setCityEditorShowAllSections}
          onFocusPosition={(pos) => setLastCityPlayerPos(pos)}
        />
      )}

      {(!isCampaignLoadingActive || isCityModelsReady) && (
        <ErrorBoundary
          key={`eb_city_${citySceneRetryKey}`}
          fallbackTitle="ERROR EN EL ENTORNO 3D DE LA CIUDAD"
          fallbackMessage="El dispositivo no pudo renderizar la escena 3D de la Ciudadela."
          onError={(err) => {
            const errMsg =
              err instanceof Error
                ? err.message
                : 'No se pudo inicializar el entorno 3D de la Ciudadela.';
            setCitySceneError(errMsg);
          }}
          onResetToSafeScreen={() => {
            setCitySceneError(null);
            setIsCitySceneReady(false);
            setIsCampaignLoadingActive(false);
            if (isStoryMode && onReturnToStoryMode) {
              onReturnToStoryMode();
            } else {
              setCurrentScreen('CAMPAIGN_HUB');
            }
          }}
        >
          <CityExplorationView
            key={`city_view_${citySceneRetryKey}`}
            playerName={playerName}
            activeCampaignIndex={activeCampaignIndex}
            isForgeUnlocked={isForgeUnlocked}
            isChampionOfCampaign={Boolean(campaignsProgress[activeCampaignIndex]?.completed)}
            completionsCount={campaignsProgress[activeCampaignIndex]?.completionsCount || 0}
            isGameMenuOpen={isGameMenuOpen}
            isCodexOpen={isCodexOpen}
            isTrophyOpen={isTrophyModalOpen}
            isSaveModalOpen={showSaveConfirmModal}
            isInspecting={Boolean(inspectedCreature)}
            pendingRewardModal={pendingRewardModal}
            isGlobalModalOpen={isAnyGlobalModalOpen}
            cityCameraAngle={cityCameraAngle}
            onRotateCameraLeft={handleRotateCameraLeft}
            onRotateCameraRight={handleRotateCameraRight}
            cityZoomLevel={cityZoomLevel}
            isPedestrianMode={isPedestrianMode}
            activeCityDialogue={activeCityDialogue}
            setActiveCityDialogue={setActiveCityDialogue}
            lastCityPlayerPos={lastCityPlayerPos}
            setLastCityPlayerPos={setLastCityPlayerPos}
            campaignPhase={campaignPhase}
            alleyCurrentFight={alleyCurrentFight}
            defeatedAlleyOpponents={defeatedAlleyOpponents}
            cityTimeOfDay={cityTimeOfDay}
            onStartAlleyFight={onStartAlleyFight}
            onEnterArena={onEnterArena}
            onEnterShop={onEnterShop}
            onEnterWorkshop={onEnterWorkshop}
            onEnterTavern={onEnterTavern}
            onOpenCodex={onOpenCodex}
            onOpenSpellbook={onOpenSpellbook}
            onReturnToHub={onReturnToHub}
            onEnterHouse={onEnterHouse}
            onSceneReady={handleCitySceneReady}
            onSceneError={setCitySceneError}
            isStoryMode={isStoryMode}
            storyModeData={storyModeData}
            onReturnToStoryMode={isStoryMode ? onReturnToStoryMode : undefined}
            isCityLoadingActive={isCampaignLoadingActive}
            isHudHidden={isHudHidden}
            isEditorMode={isCityEditorOpen && !isAnyGlobalModalOpen && !activeCityDialogue}
            editorSelectedEntity={cityEditorSelectedEntity}
            onEditorSelectEntity={setCityEditorSelectedEntity}
            editorMoveOnFloorClick={cityEditorMoveOnFloorClick}
            editorSnapToGrid={cityEditorSnapToGrid}
            editorShowAllSections={cityEditorShowAllSections}
          />
        </ErrorBoundary>
      )}

      {isHudHidden && !isModalBlockingHudToggle && (
        <button
          type="button"
          onClick={() => setIsHudHidden(false)}
          className="fixed bottom-2 left-2 z-40 px-2 py-1 rounded-lg bg-[#040b1a]/85 border border-cyan-400/40 text-cyan-200 text-[9px] font-mono font-bold shadow-lg cursor-pointer hover:border-cyan-300"
          aria-label="Mostrar controles de la ciudad"
        >
          H · HUD
        </button>
      )}
    </>
  );
};
