import React, { useState } from 'react';
import { BookOpen, Compass } from 'lucide-react';
import { gameAudio, isAndroidDevice, useCompactViewport } from './utils';
import { CachedImage } from './CachedImage';
import {
  ESCAPE_PRIORITY,
  MenuFooterInfoPanel,
  MenuHeader,
  MenuIconRail,
  MenuScreenShell,
  useEscapeLayer,
} from './MenuShell';
import { MAIN_CDN as MAIN_CDN_BASE, MAIN_RAW as MAIN_RAW_BASE } from './assetSources';
import { STORY_MODE_CHRONICLES } from './storyModeRegistry';
import { StoryId } from './storyModeTypes';
import { StoryProgressState } from './storyModeProgress';

const STORY_SAVE_ICON_CANDIDATES = [
  `${MAIN_CDN_BASE}/icono_guardar.webp`,
  `${MAIN_RAW_BASE}/icono_guardar.webp`,
];

export interface StoryModeViewProps {
  storyProgress: StoryProgressState;
  initialSelectedStoryId?: StoryId;
  onSelectStoryToPlay: (storyId: StoryId, linkedCampaignIndex: 0 | 1 | 2 | 3) => void;
  onSaveStory?: () => void;
  onClose: () => void;
  isEscapeBlocked?: boolean;
}

function getStoryBgCandidates(fileName: string): string[] {
  return [
    `${MAIN_CDN_BASE}/${fileName}`,
    `${MAIN_RAW_BASE}/${fileName}`,
    `${MAIN_CDN_BASE}/master_throne.webp`,
    `${MAIN_RAW_BASE}/master_throne.webp`,
  ];
}

export const StoryModeView: React.FC<StoryModeViewProps> = ({
  storyProgress,
  initialSelectedStoryId = 'story_1' as StoryId,
  onSelectStoryToPlay,
  onSaveStory,
  onClose,
  isEscapeBlocked = false,
}) => {
  const [selectedStoryId, setSelectedStoryId] = useState<StoryId>(initialSelectedStoryId);
  const isCompact = useCompactViewport(500, 640);
  const isAndroid = isAndroidDevice();
  const blurMd = isAndroid ? '' : 'backdrop-blur-md';

  const selectedStory =
    STORY_MODE_CHRONICLES.find((s) => s.id === selectedStoryId) || STORY_MODE_CHRONICLES[0];

  useEscapeLayer({
    enabled: !isEscapeBlocked,
    priority: ESCAPE_PRIORITY.SCREEN,
    onEscape: (_e, control) => {
      control.consume();
      gameAudio.playCrispClick();
      onClose();
    },
  });

  const launchSelectedStory = (storyIdToPlay: StoryId) => {
    const target =
      STORY_MODE_CHRONICLES.find((s) => s.id === storyIdToPlay) || STORY_MODE_CHRONICLES[0];
    gameAudio.playConfirmSelect();
    onSelectStoryToPlay(target.id, target.linkedCampaignIndex);
  };

  const completedInSelected =
    storyProgress.completedEncountersByStory[selectedStory.id]?.length || 0;
  const totalInSelected = selectedStory.acts
    ? selectedStory.acts.reduce((acc, a) => acc + a.encounters.length, 0)
    : 0;

  return (
    <MenuScreenShell
      positioning="absolute"
      zIndexClass="z-20"
      vignetteClassName="from-transparent via-black/45 to-black/90"
      background={
        <CachedImage
          key={`story_bg_${selectedStory.id}`}
          cacheKey={`story_bg_${selectedStory.id}`}
          candidateUrls={getStoryBgCandidates(selectedStory.coverImageFile)}
          alt={selectedStory.title}
          loading="eager"
          fallbackPlaceholder={
            <div className="w-full h-full bg-gradient-to-br from-slate-950 via-amber-950/30 to-black" />
          }
          className="w-full h-full object-cover object-center filter brightness-65 contrast-115 transition-all duration-500 pointer-events-none select-none"
        />
      }
    >
      <MenuHeader
        eyebrow={`MODO HISTORIA • LORE EN LA CIUDAD (${selectedStory.eraLabel})`}
        eyebrowColor={selectedStory.accentColor}
        title={`HISTORIA ${selectedStory.storyNumber}: ${selectedStory.linkedCampaignTitle}`}
        titleColor="#ffffff"
        boxed
        boxBorderClass="border-amber-400/45"
        rightActions={
          onSaveStory ? (
            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                onSaveStory();
              }}
              className={`flex flex-col items-center justify-center p-1.5 sm:p-2 px-3 rounded-xl border border-amber-400/50 hover:border-amber-300/85 outline-none focus:outline-none transition-all duration-300 transform active:scale-95 cursor-pointer group relative ${blurMd} shrink-0`}
              style={{
                backgroundColor: 'rgba(4, 11, 26, 0.88)',
                boxShadow:
                  '0 0 24px rgba(251, 191, 36, 0.3), inset 0 0 12px rgba(245, 158, 11, 0.16)',
              }}
              aria-label="Guardar progreso del Modo Historia"
              title="Guardar Modo Historia (archivo individual)"
            >
              <CachedImage
                cacheKey="icono_guardar_main"
                candidateUrls={STORY_SAVE_ICON_CANDIDATES}
                alt="Guardar Historia"
                loading="eager"
                fallbackPlaceholder={<></>}
                className="w-7 h-7 sm:w-8 sm:h-8 object-contain filter brightness-115 contrast-110 pointer-events-none group-hover:scale-110 transition-transform"
                style={{ mixBlendMode: 'screen' }}
              />
              <span className="font-serif font-bold tracking-widest text-amber-200/95 group-hover:text-amber-300 transition-colors text-[9px] sm:text-[10px] mt-0.5">
                GUARDAR
              </span>
            </button>
          ) : undefined
        }
        onBack={onClose}
        backButtonProps={{
          label: 'VOLVER AL HUB',
          ariaLabel: 'Volver al Hub de Campaña',
          glowRgba: 'rgba(251, 191, 36, 0.32)',
          insetGlowRgba: 'rgba(245, 158, 11, 0.18)',
          hoverTextClass: 'group-hover:text-amber-300',
        }}
      />

      <MenuIconRail
        items={STORY_MODE_CHRONICLES.map((story) => ({
          id: story.id,
          title: story.title,
          color: story.accentColor,
          cacheKey: `story_cover_${story.id}`,
          candidateUrls: getStoryBgCandidates(story.coverImageFile),
          badgeText: `H${story.storyNumber}`,
        }))}
        activeId={selectedStoryId}
        isCompact={isCompact}
        variant="cover"
        showActiveRing
        desktopSizeStyle={{
          width: 'clamp(46px, 13vh, 80px)',
          height: 'clamp(46px, 13vh, 80px)',
        }}
        onSelect={(id) => {
          const sId = id as StoryId;
          if (selectedStoryId === sId) {
            launchSelectedStory(sId);
          } else {
            gameAudio.playCrispClick();
            setSelectedStoryId(sId);
          }
        }}
        onHoverSelect={(id) => {
          const sId = id as StoryId;
          setSelectedStoryId(sId);
          gameAudio.playCrispClick();
        }}
        sideContent={
          <div
            className={`hidden md:flex flex-col gap-2 max-w-md px-5 py-4 rounded-2xl bg-[#040b1a]/88 border border-amber-400/35 ${blurMd} shadow-[0_0_32px_rgba(2,6,23,0.9)] animate-fadeIn`}
          >
            <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-amber-300">
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                Crónica Jugable en Ciudad 3D • Historia {selectedStory.storyNumber}
              </span>
            </div>
            <h3
              className="text-base font-serif font-black uppercase tracking-wide"
              style={{ color: selectedStory.accentColor }}
            >
              {selectedStory.title}
            </h3>
            <p className="text-xs text-slate-200 font-sans leading-relaxed">
              {selectedStory.synopsis}
            </p>
            <div className="pt-1 border-t border-slate-800/90 text-[11px] text-cyan-200/90 font-sans leading-snug">
              <strong className="text-amber-300">Eventos en la Ciudadela:</strong>{' '}
              {selectedStory.centralConflict}
            </div>
            <button
              type="button"
              onClick={() => launchSelectedStory(selectedStory.id)}
              className="mt-1 self-start px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-serif font-black text-xs uppercase tracking-wider border border-amber-200 shadow-[0_0_18px_rgba(245,158,11,0.45)] flex items-center gap-1.5 cursor-pointer active:scale-95 transition"
            >
              <Compass className="w-4 h-4" />
              <span>Entrar a la Ciudad</span>
            </button>
          </div>
        }
      />

      <MenuFooterInfoPanel
        description={selectedStory.subtitle}
        badge={
          totalInSelected > 0
            ? `ENTRAR A LA CIUDAD • ${completedInSelected}/${totalInSelected} EVENTOS`
            : `ENTRAR A LA CIUDAD • HISTORIA ${selectedStory.storyNumber}`
        }
        color={selectedStory.accentColor}
        borderClass="border-amber-400/45 hover:border-amber-300/80"
        onEnter={() => launchSelectedStory(selectedStory.id)}
      />
    </MenuScreenShell>
  );
};

export default StoryModeView;
