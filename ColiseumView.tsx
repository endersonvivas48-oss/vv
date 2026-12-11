import React, { useMemo, useRef } from 'react';
import { ColiseumInterior, ColiseumDialogueData } from './ColiseumInterior';
import { COLISEUM_BACKGROUNDS } from './gladiatorImageMap';
import { TypewriterDialogue } from './TypewriterDialogue';
import { ThreeSceneCleanup } from './ThreeSceneCleanup';
import { SharedWebGLScene, useSharedWebglState } from './SharedWebGLStage';
import { virtualInput } from './virtualInput';
import { VirtualDpad } from './VirtualDpad';
import { gameAudio, isAndroidDevice } from './utils';
import { CachedImage } from './CachedImage';

const COLISEUM_CANVAS_CAMERA = {
  position: [0, 10.2, 18.5] as [number, number, number],
  lookAt: [0, 1.4, 4.3] as [number, number, number],
  fov: 45,
  near: 0.5,
  far: 90,
};
const INTERIOR_DPR: [number, number] = [1, 1.2];

export interface ColiseumViewProps {
  playerName: string;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  alleyFightNumber: number;
  isColiseumCleared: boolean;
  isRepeatedTournament?: boolean;
  tournamentRound?: 1 | 2 | 3;
  isModalActive: boolean;
  activeDialogue: ColiseumDialogueData | null;
  setActiveDialogue: (d: ColiseumDialogueData | null) => void;
  onStartTournamentBattle: () => void;
  onStartSurvivalColiseum: () => void;
  onOpenGladiatorDuel: () => void;
  onExitColiseum: () => void;
  onOpenGameMenu?: () => void;
}

export const ColiseumView: React.FC<ColiseumViewProps> = ({
  playerName,
  campaignPhase,
  alleyFightNumber,
  isColiseumCleared,
  isRepeatedTournament = false,
  tournamentRound = 1 as 1 | 2 | 3,
  isModalActive,
  activeDialogue,
  setActiveDialogue,
  onStartTournamentBattle,
  onStartSurvivalColiseum,
  onOpenGladiatorDuel,
  onExitColiseum,
  onOpenGameMenu,
}) => {
  const { isContextLost } = useSharedWebglState();
  const dialogueOverlayPointerDownRef = useRef(false);

  const coliseumSceneContent = useMemo(
    () => (
      <>
        <ThreeSceneCleanup isSharedCanvas />
        <ColiseumInterior
          playerName={playerName}
          campaignPhase={campaignPhase}
          alleyFightNumber={alleyFightNumber}
          isColiseumCleared={isColiseumCleared}
          isRepeatedTournament={isRepeatedTournament}
          tournamentRound={tournamentRound}
          isModalActive={isModalActive}
          activeDialogue={activeDialogue}
          setActiveDialogue={setActiveDialogue}
          onStartTournamentBattle={onStartTournamentBattle}
          onStartSurvivalColiseum={onStartSurvivalColiseum}
          onOpenGladiatorDuel={onOpenGladiatorDuel}
          onExitColiseum={onExitColiseum}
        />
      </>
    ),
    [
      playerName,
      campaignPhase,
      alleyFightNumber,
      isColiseumCleared,
      isRepeatedTournament,
      tournamentRound,
      isModalActive,
      activeDialogue,
      setActiveDialogue,
      onStartTournamentBattle,
      onStartSurvivalColiseum,
      onOpenGladiatorDuel,
      onExitColiseum,
    ]
  );

  return (
    <div className="flex-1 w-full min-h-0 relative z-10 flex flex-col pointer-events-none overflow-hidden animate-fadeIn">
      <SharedWebGLScene
        sceneKey="coliseum_interior"
        shadows={false}
        dpr={INTERIOR_DPR}
        camera={COLISEUM_CANVAS_CAMERA}
      >
        {coliseumSceneContent}
      </SharedWebGLScene>

      {isContextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 pointer-events-none overflow-hidden">
          <div className="absolute inset-0 pointer-events-none opacity-35">
            <CachedImage
              cacheKey="bg_coliseum_interior"
              candidateUrls={COLISEUM_BACKGROUNDS}
              alt="Fondo Coliseo Subterráneo"
              className="w-full h-full object-cover filter brightness-45 contrast-125"
              fallbackPlaceholder={<></>}
            />
          </div>
          <div className="relative z-10 px-4 py-2 rounded-2xl bg-slate-900/95 border border-amber-500/60 text-amber-300 font-serif text-xs shadow-xl">
            Restaurando gráficos 3D...
          </div>
        </div>
      )}

      {!activeDialogue && !isModalActive && onOpenGameMenu && (
        <button
          type="button"
          onClick={() => {
            gameAudio.playCrispClick();
            onOpenGameMenu();
          }}
          className={`pointer-events-auto absolute top-3 right-3 z-30 px-3.5 py-1.5 rounded-xl text-xs font-serif font-black bg-gradient-to-r from-blue-600/90 to-cyan-600/90 hover:brightness-110 text-white border border-cyan-300/75 shadow-[0_0_18px_rgba(37,99,235,0.45)] active:scale-95 transition cursor-pointer ${isAndroidDevice() ? '' : 'backdrop-blur-md'}`}
          aria-label="Abrir menú del juego"
        >
          ⚙️ MENÚ
        </button>
      )}

      {/* D-Pad táctil en pantalla para móviles (unificado con VirtualDpad / virtualInput) */}
      {!activeDialogue && !isModalActive && <VirtualDpad />}

      {activeDialogue && !isModalActive && (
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
              virtualInput.reset();
              setActiveDialogue(null);
            }
          }}
        >
          <TypewriterDialogue
            speaker={activeDialogue.speaker}
            role={activeDialogue.role}
            fullText={activeDialogue.text}
            avatarIcon="🏆"
            avatarImgUrl={activeDialogue.avatarImgUrl}
            candidateAvatarUrls={activeDialogue.candidateAvatarUrls}
            color="#ef4444"
            actionText={activeDialogue.actionText}
            onAction={() => {
              virtualInput.reset();
              if (activeDialogue.action) activeDialogue.action();
            }}
            onClose={() => {
              virtualInput.reset();
              setActiveDialogue(null);
            }}
          />
        </div>
      )}
    </div>
  );
};

export default ColiseumView;
