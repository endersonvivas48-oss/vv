import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CityOverworld } from './CityOverworld';
import { CityMinimap } from './CityMinimap';
import { CityPhotoCaptureBridge } from './CityPhotoCaptureBridge';
import { CitySectionDef, getCitySectionAtPosition } from './citySections';
import { TypewriterDialogue } from './TypewriterDialogue';
import { ResidentialHouseData } from './MedievalHouse';
import { ThreeSceneCleanup, createStudioRoomEnvironment, disposeObject3DResources } from './ThreeSceneCleanup';
import { SharedWebGLScene, useSharedWebglState } from './SharedWebGLStage';
import { gameAudio, isAndroidDevice } from './utils';
import { virtualInput } from './virtualInput';
import { VirtualDpad } from './VirtualDpad';
import { BattleRewardModalData, CityDialogueData } from './types';
import { StoryCityModeData } from './storyModeTypes';
import { computeStoryObjectiveSnapshot } from './storyGuideSystem';
import type { CityEditorSelection } from './CityLayoutEditorOverlay';
import { usePerformanceProfile } from './performanceProfileStore';

const CITY_CANVAS_CAMERA = { fov: 45, near: 0.5, far: 320 };

export interface CityExplorationViewProps {
  playerName: string;
  activeCampaignIndex: number;
  isForgeUnlocked?: boolean;
  isChampionOfCampaign: boolean;
  completionsCount: number;
  isGameMenuOpen: boolean;
  isCodexOpen: boolean;
  isTrophyOpen: boolean;
  isSaveModalOpen: boolean;
  isInspecting: boolean;
  pendingRewardModal: BattleRewardModalData | null;
  isGlobalModalOpen: boolean;
  cityCameraAngle: number;
  onRotateCameraLeft?: () => void;
  onRotateCameraRight?: () => void;
  cityZoomLevel: number;
  isPedestrianMode?: boolean;
  activeCityDialogue: CityDialogueData | null;
  setActiveCityDialogue: React.Dispatch<React.SetStateAction<CityDialogueData | null>>;
  lastCityPlayerPos: [number, number, number];
  setLastCityPlayerPos: (pos: [number, number, number]) => void;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  alleyCurrentFight: number;
  defeatedAlleyOpponents: string[];
  cityTimeOfDay: 0 | 1 | 2;
  onStartAlleyFight: (oppId: string, spawnPos?: [number, number, number]) => void;
  onEnterArena: () => void;
  onEnterShop: () => void;
  onEnterWorkshop: () => void;
  onEnterTavern: () => void;
  onOpenCodex: () => void;
  onOpenSpellbook: () => void;
  onReturnToHub: () => void;
  onEnterHouse: (house: ResidentialHouseData) => void;
  onSceneReady?: () => void;
  onSceneError?: (message: string) => void;
  isStoryMode?: boolean;
  storyModeData?: StoryCityModeData;
  onReturnToStoryMode?: () => void;
  isCityLoadingActive?: boolean;
  isHudHidden?: boolean;
  isEditorMode?: boolean;
  editorSelectedEntity?: CityEditorSelection | null;
  onEditorSelectEntity?: (sel: CityEditorSelection | null) => void;
  editorMoveOnFloorClick?: boolean;
  editorSnapToGrid?: boolean;
  editorShowAllSections?: boolean;
}

// Iluminación por Entorno (IBL) generada una sola vez para el Canvas de la Ciudad
function CityEnvironmentIBL({ timeOfDay = 0 }: { timeOfDay?: 0 | 1 | 2 }) {
  const { gl, scene } = useThree();
  const envTargetRef = useRef<THREE.WebGLRenderTarget | null>(null);

  useEffect(() => {
    let pmrem: THREE.PMREMGenerator | null = null;
    let roomEnv: THREE.Scene | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;

    try {
      pmrem = new THREE.PMREMGenerator(gl);
      pmrem.compileEquirectangularShader();
      roomEnv = createStudioRoomEnvironment();
      envRT = pmrem.fromScene(roomEnv, 0.04);

      envTargetRef.current = envRT;
      scene.environment = envRT.texture;
    } catch (e) {
      console.warn('No se pudo inicializar CityEnvironmentIBL:', e);
    } finally {
      if (roomEnv) {
        disposeObject3DResources(roomEnv);
      }
      if (pmrem && typeof pmrem.dispose === 'function') {
        try {
          pmrem.dispose();
        } catch (_) {}
      }
    }

    return () => {
      if (envRT) {
        if (scene.environment === envRT.texture) {
          scene.environment = null;
        }
        try {
          envRT.dispose();
        } catch (_) {}
      }
      if (envTargetRef.current === envRT) {
        envTargetRef.current = null;
      }
    };
  }, [gl, scene]);

  useEffect(() => {
    type SceneWithEnvironmentIntensity = THREE.Scene & {
      environmentIntensity?: number;
    };
    const sceneWithIntensity = scene as SceneWithEnvironmentIntensity;
    if (typeof sceneWithIntensity.environmentIntensity === 'number') {
      sceneWithIntensity.environmentIntensity =
        timeOfDay === 1 ? 0.4 : timeOfDay === 2 ? 0.28 : 0.36;
    }
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = timeOfDay === 2 ? 0.84 : 0.78;
  }, [gl, scene, timeOfDay]);

  return null;
}

export const CityExplorationView: React.FC<CityExplorationViewProps> = ({
  playerName,
  activeCampaignIndex,
  isForgeUnlocked = false,
  isChampionOfCampaign,
  completionsCount,
  isGameMenuOpen,
  isCodexOpen,
  isTrophyOpen,
  isSaveModalOpen,
  isInspecting,
  pendingRewardModal,
  isGlobalModalOpen,
  cityCameraAngle,
  onRotateCameraLeft,
  onRotateCameraRight,
  cityZoomLevel,
  isPedestrianMode = false,
  activeCityDialogue,
  setActiveCityDialogue,
  lastCityPlayerPos,
  setLastCityPlayerPos,
  campaignPhase,
  alleyCurrentFight,
  defeatedAlleyOpponents,
  cityTimeOfDay,
  onStartAlleyFight,
  onEnterArena,
  onEnterShop,
  onEnterWorkshop,
  onEnterTavern,
  onOpenCodex,
  onOpenSpellbook,
  onReturnToHub,
  onEnterHouse,
  onSceneReady,
  onSceneError,
  isStoryMode = false,
  storyModeData,
  onReturnToStoryMode,
  isCityLoadingActive = false,
  isHudHidden = false,
  isEditorMode = false,
  editorSelectedEntity = null,
  onEditorSelectEntity,
  editorMoveOnFloorClick = true,
  editorSnapToGrid = true,
  editorShowAllSections = true,
}) => {
  const { isContextLost } = useSharedWebglState();
  const performanceProfile = usePerformanceProfile();
  const cityDpr = useMemo<[number, number]>(
    () => [Math.min(1, performanceProfile.dprMax), performanceProfile.dprMax],
    [performanceProfile.dprMax]
  );
  const [isStoryCinematicActive, setIsStoryCinematicActive] = useState(false);
  const [walkTarget, setWalkTarget] = useState<{ x: number; z: number; token: number } | null>(null);
  const [storyConsultTrigger, setStoryConsultTrigger] = useState(0);
  const storyObjective = useMemo(() => {
    if (!isStoryMode || !storyModeData) return null;
    return computeStoryObjectiveSnapshot({
      storyId: storyModeData.storyId,
      storyProgress: storyModeData.storyProgress,
      playerDeck: storyModeData.playerDeck,
      orbBank: storyModeData.orbBank,
      masterCustomization: storyModeData.masterCustomization,
      playerGold: storyModeData.playerGold,
      playerLevel: storyModeData.playerLevel,
      maxSpellSlots: storyModeData.maxSpellSlots,
      statsWon: storyModeData.statsWon,
    });
  }, [isStoryMode, storyModeData]);
  const dialogueOverlayPointerDownRef = useRef(false);
  const hasNotifiedSceneReadyRef = useRef(false);
  const onSceneErrorRef = useRef(onSceneError);
  onSceneErrorRef.current = onSceneError;

  const handleOverworldSceneReady = useCallback(() => {
    hasNotifiedSceneReadyRef.current = true;
    onSceneReady?.();
  }, [onSceneReady]);

  const handleCitySceneError = useCallback((msg: string) => {
    onSceneErrorRef.current?.(msg);
  }, []);

  useEffect(() => {
    if (!isContextLost || hasNotifiedSceneReadyRef.current) return;
    const timer = setTimeout(() => {
      if (!hasNotifiedSceneReadyRef.current) {
        onSceneErrorRef.current?.(
          'El contexto gráfico WebGL se perdió al inicializar la Ciudadela 3D.'
        );
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [isContextLost]);
  const [currentSection, setCurrentSection] = useState<CitySectionDef>(() =>
    getCitySectionAtPosition(lastCityPlayerPos[0], lastCityPlayerPos[2])
  );
  const [sectionBanner, setSectionBanner] = useState<CitySectionDef | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    };
  }, []);

  const handleSectionChange = useCallback(
    (section: CitySectionDef, isTransition: boolean) => {
      setCurrentSection(section);
      if (isTransition) {
        setSectionBanner(section);
        if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = setTimeout(() => {
          setSectionBanner(null);
        }, 1800);
      }
    },
    []
  );

  const isUiBlockingDpad = Boolean(
    activeCityDialogue ||
    isGameMenuOpen ||
    isCodexOpen ||
    isTrophyOpen ||
    isSaveModalOpen ||
    isInspecting ||
    pendingRewardModal ||
    isGlobalModalOpen
  );

  const citySceneContent = useMemo(
    () => (
      <>
        <ThreeSceneCleanup isSharedCanvas />
        <CityEnvironmentIBL timeOfDay={cityTimeOfDay} />
        <CityPhotoCaptureBridge />
        <CityOverworld
          playerName={playerName}
          activeCampaignIndex={activeCampaignIndex}
          isForgeUnlocked={isForgeUnlocked}
          isChampionOfCampaign={isChampionOfCampaign}
          completionsCount={completionsCount}
          isGameMenuOpen={isGameMenuOpen}
          isCodexOpen={isCodexOpen}
          isTrophyOpen={isTrophyOpen}
          isSaveModalOpen={isSaveModalOpen}
          isInspecting={isInspecting}
          pendingRewardModal={pendingRewardModal}
          isGlobalModalOpen={isGlobalModalOpen}
          cameraYawOffset={cityCameraAngle}
          cameraZoomLevel={cityZoomLevel}
          pedestrianMode={isPedestrianMode}
          activeDialogue={activeCityDialogue}
          setActiveDialogue={setActiveCityDialogue}
          savedPlayerPos={lastCityPlayerPos}
          onSavePlayerPos={setLastCityPlayerPos}
          campaignPhase={campaignPhase}
          alleyCurrentFight={alleyCurrentFight}
          defeatedAlleyOpponents={defeatedAlleyOpponents}
          timeOfDay={cityTimeOfDay}
          onStartAlleyFight={onStartAlleyFight}
          onEnterArena={onEnterArena}
          onEnterShop={onEnterShop}
          onEnterWorkshop={onEnterWorkshop}
          onEnterTavern={onEnterTavern}
          onOpenCodex={onOpenCodex}
          onOpenSpellbook={onOpenSpellbook}
          onReturnToHub={onReturnToHub}
          onEnterHouse={onEnterHouse}
          onSceneReady={handleOverworldSceneReady}
          onSectionChange={handleSectionChange}
          isStoryMode={isStoryMode}
          storyModeData={storyModeData}
          isCityLoadingActive={isCityLoadingActive}
          storyConsultTrigger={storyConsultTrigger}
          onStoryCinematicActiveChange={setIsStoryCinematicActive}
          isEditorMode={isEditorMode}
          editorSelectedEntity={editorSelectedEntity}
          onEditorSelectEntity={onEditorSelectEntity}
          editorMoveOnFloorClick={editorMoveOnFloorClick}
          editorSnapToGrid={editorSnapToGrid}
          editorShowAllSections={editorShowAllSections}
          walkTarget={walkTarget}
        />
      </>
    ),
    [
      cityTimeOfDay,
      playerName,
      activeCampaignIndex,
      isForgeUnlocked,
      isChampionOfCampaign,
      completionsCount,
      isGameMenuOpen,
      isCodexOpen,
      isTrophyOpen,
      isSaveModalOpen,
      isInspecting,
      pendingRewardModal,
      isGlobalModalOpen,
      cityCameraAngle,
      cityZoomLevel,
      isPedestrianMode,
      activeCityDialogue,
      setActiveCityDialogue,
      lastCityPlayerPos,
      setLastCityPlayerPos,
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
      handleOverworldSceneReady,
      handleSectionChange,
      isStoryMode,
      storyModeData,
      isCityLoadingActive,
      storyConsultTrigger,
      isEditorMode,
      editorSelectedEntity,
      onEditorSelectEntity,
      editorMoveOnFloorClick,
      editorSnapToGrid,
      editorShowAllSections,
      walkTarget,
    ]
  );

  return (
    <div className="flex-1 w-full min-h-0 relative z-10 flex flex-col pointer-events-none animate-fadeIn">
      <SharedWebGLScene
        sceneKey="city_exploration"
        shadows={false}
        dpr={cityDpr}
        camera={CITY_CANVAS_CAMERA}
        onSceneError={handleCitySceneError}
      >
        {citySceneContent}
      </SharedWebGLScene>

      {/* Indicador compacto de la sección actual + Objetivo de Historia */}
      {!isUiBlockingDpad && !isStoryCinematicActive && !isHudHidden && (
        <div className="absolute top-2.5 left-2.5 z-20 flex flex-col items-start gap-1.5 select-none pointer-events-none">
          <div
            className="px-3 py-1 rounded-xl bg-[#040b1a]/88 border text-left shadow-lg flex items-center gap-2"
            style={{
              borderColor: `${currentSection.accentColor}88`,
              boxShadow: `0 0 14px ${currentSection.accentColor}30`,
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: currentSection.accentColor,
                boxShadow: `0 0 8px ${currentSection.accentColor}`,
              }}
            />
            <div className="flex flex-col leading-tight">
              <span className="text-[10px] sm:text-xs font-serif font-black text-white tracking-wide">
                {currentSection.id === 'EAST_NORTH' && !isForgeUnlocked
                  ? 'Distrito Noreste — Taller'
                  : currentSection.name}
              </span>
              <span className="text-[8.5px] sm:text-[9.5px] font-mono text-cyan-200/80 hidden sm:block">
                {currentSection.subtitle}
              </span>
            </div>
          </div>

          {isStoryMode && storyObjective && (
            <button
              type="button"
              onClick={() => setStoryConsultTrigger((n) => n + 1)}
              className="pointer-events-auto text-left px-3 py-1.5 rounded-xl bg-[#040b1a]/92 hover:bg-[#081532]/95 border border-amber-400/60 shadow-[0_0_18px_rgba(245,158,11,0.28)] max-w-[260px] sm:max-w-xs cursor-pointer transition active:scale-95"
            >
              <div className="flex items-center justify-between gap-2 text-[9px] font-mono font-bold uppercase tracking-wider text-amber-300">
                <span>
                  📖 Acto {storyObjective.currentActNumber} ({storyObjective.completedCount}/
                  {storyObjective.totalCount})
                </span>
                <span
                  className={
                    storyObjective.isStoryCompleted
                      ? 'text-emerald-300'
                      : storyObjective.nextEval?.isUnlocked
                      ? 'text-cyan-300'
                      : 'text-rose-300'
                  }
                >
                  {storyObjective.isStoryCompleted
                    ? 'COMPLETO'
                    : storyObjective.nextEval?.isUnlocked
                    ? 'APTO'
                    : 'BLOQUEADO'}
                </span>
              </div>
              <div className="text-[10.5px] sm:text-xs font-serif font-bold text-white truncate mt-0.5">
                {storyObjective.isStoryCompleted
                  ? 'Crónica conquistada — Habla con Valerius'
                  : `Objetivo: ${storyObjective.nextEncounter?.name}`}
              </div>
              {!storyObjective.isStoryCompleted && (
                <div className="text-[9px] font-mono text-cyan-200/85 truncate">
                  Toca para consultar guía
                </div>
              )}
            </button>
          )}

          {isStoryMode && onReturnToStoryMode && (
            <button
              type="button"
              onClick={() => {
                virtualInput.reset();
                gameAudio.playCrispClick();
                onReturnToStoryMode();
              }}
              className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#040b1a]/92 hover:bg-amber-950/85 border border-amber-400/65 hover:border-amber-300 text-amber-200 hover:text-amber-100 text-[10px] sm:text-xs font-serif font-black tracking-wide shadow-[0_0_16px_rgba(245,158,11,0.28)] cursor-pointer transition active:scale-95"
              aria-label="Volver al Modo Historia"
            >
              <span>↩</span>
              <span>Volver al Modo Historia</span>
            </button>
          )}
        </div>
      )}

      {/* Aviso breve al cruzar el límite hacia otra sección */}
      {sectionBanner && !isUiBlockingDpad && !isHudHidden && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-25 pointer-events-none select-none animate-fadeIn">
          <div
            className="px-4 py-1.5 rounded-2xl bg-[#040b1a]/94 border shadow-2xl text-center"
            style={{
              borderColor: sectionBanner.accentColor,
              boxShadow: `0 0 22px ${sectionBanner.accentColor}55`,
            }}
          >
            <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-cyan-300">
              Zona de la Ciudadela
            </div>
            <div className="text-xs sm:text-sm font-serif font-black text-white">
              {sectionBanner.id === 'EAST_NORTH' && !isForgeUnlocked
                ? 'Distrito Noreste — Taller'
                : sectionBanner.name}
            </div>
          </div>
        </div>
      )}

      {isContextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 pointer-events-none">
          <div className="px-4 py-2 rounded-2xl bg-slate-900/95 border border-amber-500/60 text-amber-300 font-serif text-xs shadow-xl">
            Restaurando gráficos 3D...
          </div>
        </div>
      )}

      {/* Oscurecimiento Ambiental y Bandas Cinematográficas (solo Modo Historia) */}
      {isStoryMode && (isStoryCinematicActive || activeCityDialogue?.variant === 'smt_story') && (
        <div className="absolute inset-0 z-35 pointer-events-none select-none transition-opacity duration-500">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgba(2, 6, 23, 0.12) 0%, rgba(1, 2, 8, 0.78) 82%)',
            }}
          />
          <div className="absolute inset-x-0 top-0 h-8 sm:h-11 bg-black/90 border-b border-cyan-400/30" />
          <div className="absolute inset-x-0 bottom-0 h-8 sm:h-11 bg-black/90 border-t border-cyan-400/30" />
        </div>
      )}

      {/* Cuadro de Diálogo en Pantalla con Efecto Mecanográfico y Retratos */}
      {activeCityDialogue && !isGlobalModalOpen && !isGameMenuOpen && !isCodexOpen && !isTrophyOpen && !isSaveModalOpen && !isInspecting && !pendingRewardModal && (
        <div
          className={`absolute inset-0 z-50 flex items-end justify-center p-2 sm:p-4 pb-4 sm:pb-8 pointer-events-auto ${isAndroidDevice() ? 'bg-[#020617]/82' : 'bg-[#020617]/55 backdrop-blur-sm'}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            dialogueOverlayPointerDownRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (dialogueOverlayPointerDownRef.current && e.target === e.currentTarget) {
              dialogueOverlayPointerDownRef.current = false;
              const onCloseCb = activeCityDialogue.onDialogueClose;
              virtualInput.reset();
              setActiveCityDialogue(null);
              onCloseCb?.();
            }
          }}
        >
          <TypewriterDialogue
            variant={activeCityDialogue.variant || 'default'}
            speaker={activeCityDialogue.speaker}
            role={activeCityDialogue.role}
            fullText={activeCityDialogue.text}
            avatarIcon="⚔️"
            avatarImgUrl={activeCityDialogue.avatarImgUrl}
            candidateAvatarUrls={activeCityDialogue.candidateAvatarUrls}
            color={activeCityDialogue.color || '#f59e0b'}
            chainSteps={activeCityDialogue.chainSteps}
            conditionSeal={activeCityDialogue.conditionSeal}
            actionText={activeCityDialogue.actionText}
            lockedActionText="🔒 Sello Bloqueado"
            secondaryActionText={
              activeCityDialogue.variant === 'smt_story' ? 'Cerrar' : undefined
            }
            onSecondaryAction={
              activeCityDialogue.variant === 'smt_story'
                ? () => {
                    const onCloseCb = activeCityDialogue.onDialogueClose;
                    virtualInput.reset();
                    setActiveCityDialogue(null);
                    onCloseCb?.();
                  }
                : undefined
            }
            onAction={() => {
              const act = activeCityDialogue.action;
              const onCloseCb = activeCityDialogue.onDialogueClose;
              virtualInput.reset();
              setActiveCityDialogue(null);
              onCloseCb?.();
              if (act) {
                act();
              }
            }}
            onClose={() => {
              const onCloseCb = activeCityDialogue.onDialogueClose;
              virtualInput.reset();
              setActiveCityDialogue(null);
              onCloseCb?.();
            }}
          />
        </div>
      )}

      {!isUiBlockingDpad && !isStoryCinematicActive && (
        <CityMinimap
          isStoryMode={isStoryMode}
          isForgeUnlocked={isForgeUnlocked}
          isHidden={isHudHidden}
          onNavigate={(target) =>
            setWalkTarget({ x: target.x, z: target.z, token: Date.now() })
          }
        />
      )}

      {/* D-Pad / Joystick táctil en pantalla para Móviles y Ratón con control unificado virtualInput */}
      {!isUiBlockingDpad && !isStoryCinematicActive && (
        <VirtualDpad
          onRotateCameraLeft={onRotateCameraLeft}
          onRotateCameraRight={onRotateCameraRight}
        />
      )}
    </div>
  );
};

export default CityExplorationView;
