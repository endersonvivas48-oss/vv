import React, { useEffect, useRef } from 'react';
import { gameAudio, isAndroidDevice } from './utils';
import { CATALOG_ASCENDED_TITANS } from './gameCatalogData';
import { BattleToast, useBattleToast } from './BattleFeedbackContext';
import { ESCAPE_PRIORITY, useEscapeLayer } from './MenuShell';
import type { AchievementUnlockToastData } from './CampaignPlayerContext';
import { CachedImage } from './CachedImage';
import { getTrophyBadgeCandidateUrls, resolveAchievementBadgeKey } from './trophyImageMap';

type ScreenOrientationLockType =
  | 'any'
  | 'natural'
  | 'landscape'
  | 'portrait'
  | 'portrait-primary'
  | 'portrait-secondary'
  | 'landscape-primary'
  | 'landscape-secondary';

type ScreenOrientationWithLock = Omit<ScreenOrientation, 'lock'> & {
  lock?: (orientation: ScreenOrientationLockType) => Promise<void>;
};

export function PortraitOrientationOverlay({
  onContinueCompact,
}: {
  onContinueCompact?: () => void;
}) {
  return (
    <div
      onClick={async () => {
        try {
          const orientation = window.screen.orientation as
            | ScreenOrientationWithLock
            | undefined;
          if (orientation?.lock) {
            await orientation.lock('landscape');
          }
        } catch (e) {
          // Ignore
        }
      }}
      className={`fixed inset-0 z-[200] bg-black/95 flex flex-col items-center justify-center p-6 text-center select-none ${
        isAndroidDevice() ? '' : 'backdrop-blur-md'
      }`}
    >
      <div className="w-20 h-20 rounded-3xl bg-amber-500/20 border-2 border-amber-400 flex items-center justify-center text-4xl mb-4 shadow-[0_0_40px_rgba(245,158,11,0.6)] animate-pulse">
        🔄
      </div>
      <h2 className="text-xl sm:text-2xl font-black font-serif tracking-widest text-amber-300 mb-2">
        GIRA TU DISPOSITIVO
      </h2>
      <p className="text-xs sm:text-sm text-slate-300 max-w-xs font-sans leading-relaxed mb-6">
        Para disfrutar de la mejor experiencia táctica en el tablero 3D y los dados, te{' '}
        <strong>recomendamos colocar tu dispositivo en posición horizontal</strong>.
      </p>
      <div className="px-5 py-2.5 rounded-full bg-black/90 border border-amber-500/60 text-xs font-serif font-bold text-amber-300 shadow mb-4">
        📱 Modo Horizontal (Landscape) Recomendado
      </div>
      {onContinueCompact && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            gameAudio.playCrispClick();
            onContinueCompact();
          }}
          className="px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 text-xs sm:text-sm font-serif font-black tracking-wide shadow-lg transition cursor-pointer"
        >
          Continuar en modo compacto / vertical
        </button>
      )}
    </div>
  );
}

export function SplashScreenOverlay({ onContinue }: { onContinue: () => void }) {
  const isAndroid = isAndroidDevice();
  const blurSm = isAndroid ? '' : 'backdrop-blur-sm';
  const blurMd = isAndroid ? '' : 'backdrop-blur-md';

  return (
    <div
      onClick={() => {
        gameAudio.playConfirmSelect();
        onContinue();
      }}
      className="relative w-full h-full bg-[#020617] overflow-hidden flex items-center justify-center cursor-pointer select-none z-30 animate-fadeIn"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 48%, #0d2b4e 0%, #051124 52%, #020617 100%)',
      }}
    >
      {/* Paneles prismáticos diagonales de fondo */}
      <div className="absolute inset-0 opacity-35 pointer-events-none transform -rotate-12 scale-125 flex gap-4 justify-center">
        <div
          className={`w-40 sm:w-48 h-full bg-gradient-to-b from-cyan-400/20 via-blue-500/10 to-transparent border-r border-cyan-300/30 ${blurSm}`}
        />
        <div
          className={`w-56 sm:w-64 h-full bg-gradient-to-b from-amber-300/15 via-cyan-500/15 to-transparent border-r border-amber-300/30 ${blurMd}`}
        />
        <div
          className={`w-28 sm:w-32 h-full bg-gradient-to-b from-cyan-200/20 via-indigo-600/15 to-transparent border-r border-cyan-400/25 ${blurSm}`}
        />
      </div>

      {/* Halo hexagonal sutil central */}
      <div
        className="absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full pointer-events-none opacity-30"
        style={{
          background:
            'radial-gradient(circle, rgba(56,189,248,0.35) 0%, rgba(245,158,11,0.12) 45%, transparent 72%)',
        }}
      />

      {/* Franja superior: indicación de acceso */}
      <div className="absolute top-6 left-6 sm:top-10 sm:left-12 text-cyan-200 font-mono tracking-widest text-xs sm:text-base md:text-lg animate-pulse">
        <span className="text-amber-400 font-bold">▸</span> PRESIONA CUALQUIER BOTÓN O TOCA
      </div>

      {/* Contenido central: Logotipo estilizado */}
      <div className="relative z-10 text-center flex flex-col items-center px-4 sm:px-6 max-w-full">
        <div className="relative inline-block max-w-full">
          <h1
            aria-hidden="true"
            className="text-3xl sm:text-5xl md:text-7xl lg:text-8xl font-serif font-black tracking-tighter text-cyan-400 opacity-35 blur-sm absolute -top-1 -left-1 select-none leading-none"
          >
            DUNGEON DICE BATTLE
          </h1>
          <h1 className="text-3xl sm:text-5xl md:text-7xl lg:text-8xl font-serif font-black tracking-tighter text-white drop-shadow-[0_0_20px_rgba(56,189,248,0.65)] leading-none">
            DUNGEON DICE BATTLE
          </h1>
        </div>
        <div className="mt-3 tracking-[0.28em] sm:tracking-[0.42em] text-amber-300 text-xs sm:text-sm md:text-base uppercase font-serif font-semibold border-t border-b border-cyan-400/40 py-1.5 px-6 sm:px-10 bg-slate-950/35">
          EL LEGADO
        </div>
        <p className="mt-4 text-[11px] sm:text-xs font-sans tracking-wider text-cyan-200/75 uppercase">
          Toca o pulsa cualquier tecla para entrar
        </p>
      </div>

      {/* Pie inferior */}
      <div className="absolute bottom-5 right-6 sm:bottom-6 sm:right-8 text-cyan-300/60 font-mono text-[10px] sm:text-xs tracking-wider">
        © 2026 DUNGEON DICE TEAM
      </div>
    </div>
  );
}

export function AscendedCutsceneOverlay({
  cutscene,
  onClose,
}: {
  cutscene: {
    titan: (typeof CATALOG_ASCENDED_TITANS)[0];
    ownerName: string;
    isPlayer: boolean;
  };
  onClose: () => void;
}) {
  return (
    <div
      onClick={onClose}
      className={`fixed inset-0 z-[95] bg-black/80 flex items-center justify-center p-4 animate-fadeIn cursor-pointer ${
        isAndroidDevice() ? '' : 'backdrop-blur-md'
      }`}
    >
      <div
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="max-w-sm w-full bg-slate-950/95 border-2 rounded-3xl p-5 shadow-2xl text-center flex flex-col items-center gap-2"
        style={{
          borderColor: cutscene.titan.color,
          boxShadow: `0 0 45px ${cutscene.titan.color}66`,
        }}
      >
        <span
          className="text-[10px] font-mono font-bold uppercase tracking-widest px-3 py-0.5 rounded-full border"
          style={{
            color: cutscene.titan.color,
            borderColor: `${cutscene.titan.color}66`,
            backgroundColor: `${cutscene.titan.color}1a`,
          }}
        >
          {cutscene.isPlayer ? '¡TRIPLE SAGRADO DEL SOBERANO!' : '¡TRIPLE SAGRADO RIVAL!'}
        </span>
        <h3
          className="text-lg sm:text-xl font-black font-serif tracking-wider uppercase"
          style={{ color: cutscene.titan.color }}
        >
          {cutscene.titan.name}
        </h3>
        <p className="text-xs text-slate-300 font-sans">
          Invocado por <strong>{cutscene.ownerName}</strong> ({cutscene.titan.roll}) •{' '}
          {cutscene.titan.hp} HP / {cutscene.titan.atk} ATK
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-1 px-5 py-1.5 rounded-full font-serif font-black text-xs text-black transition active:scale-95 cursor-pointer"
          style={{ backgroundColor: cutscene.titan.color }}
        >
          CONTINUAR
        </button>
      </div>
    </div>
  );
}

export function DevTestingPanel({
  onClose,
  onAddGold,
  onMaxMana,
  onDamageAiMaster,
  onInvokeTitan,
}: {
  onClose: () => void;
  onAddGold: () => void;
  onMaxMana: () => void;
  onDamageAiMaster: () => void;
  onInvokeTitan: () => void;
}) {
  useEscapeLayer({
    enabled: true,
    priority: ESCAPE_PRIORITY.MODAL,
    onEscape: (_e, control) => {
      control.consume();
      onClose();
    },
  });

  return (
    <div className="fixed top-16 right-4 w-72 bg-slate-900/95 border border-cyan-500/40 rounded-xl p-3 shadow-2xl z-50 text-xs">
      <div className="flex justify-between items-center border-b border-slate-800 pb-2 mb-2 font-bold text-cyan-400">
        <span>MODO DESARROLLADOR</span>
        <button onClick={onClose} className="text-slate-400 hover:text-white">
          ✕
        </button>
      </div>
      <div className="space-y-2">
        <button
          onClick={onAddGold}
          className="w-full py-1 px-2 rounded bg-amber-600/80 hover:bg-amber-500 text-white font-bold"
        >
          +500 Oro
        </button>
        <button
          onClick={onMaxMana}
          className="w-full py-1 px-2 rounded bg-blue-600/80 hover:bg-blue-500 text-white font-bold"
        >
          Max Maná (10)
        </button>
        <button
          onClick={onDamageAiMaster}
          className="w-full py-1 px-2 rounded bg-rose-700 hover:bg-rose-600 text-white font-bold"
        >
          Dañar Maestra IA (-8 HP)
        </button>
        <button
          onClick={onInvokeTitan}
          className="w-full py-1 px-2 rounded bg-purple-700 hover:bg-purple-600 text-white font-bold"
        >
          Invocar Titán Ascendido
        </button>
      </div>
    </div>
  );
}

export function GlobalBattleToast({
  message,
}: {
  message: BattleToast;
}) {
  return (
    <div className="fixed top-2.5 sm:top-3 left-1/2 -translate-x-1/2 pointer-events-none z-[210] w-auto max-w-[min(360px,calc(100vw-11rem))] sm:max-w-md animate-fadeIn">
      <div
        className={`px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-2xl border bg-black/90 shadow-2xl ${
          isAndroidDevice() ? '' : 'backdrop-blur-md'
        } font-serif font-bold tracking-wide text-[11px] sm:text-xs text-left flex items-center gap-2`}
        style={{
          borderColor: `${message.color}90`,
          boxShadow: `0 0 24px ${message.color}38`,
        }}
      >
        <span className="text-sm sm:text-base shrink-0 animate-pulse">⚡</span>
        <div className="flex-1 min-w-0 leading-snug" style={{ color: message.color }}>
          {message.segments && message.segments.length > 0
            ? message.segments.map((seg, idx) => (
                <span
                  key={idx}
                  style={{ color: seg.color || message.color }}
                  className={seg.bold ? 'font-black' : undefined}
                >
                  {seg.text}
                </span>
              ))
            : message.text}
        </div>
      </div>
    </div>
  );
}

export const GlobalBattleToastSlot = React.memo(function GlobalBattleToastSlot({
  visibleOutsideCombat,
}: {
  visibleOutsideCombat: boolean;
}) {
  const battleMessage = useBattleToast();
  if (!visibleOutsideCombat || !battleMessage) return null;
  return <GlobalBattleToast message={battleMessage} />;
});

export const AchievementUnlockBannerSlot = React.memo(function AchievementUnlockBannerSlot({
  canDisplay,
  queue,
  onDismiss,
  onOpenAchievements,
}: {
  canDisplay: boolean;
  queue: AchievementUnlockToastData[];
  onDismiss: () => void;
  onOpenAchievements?: (kind: 'CLASSIC' | 'TIERED') => void;
}) {
  const current = canDisplay && queue.length > 0 ? queue[0] : null;
  const lastSoundIdRef = useRef<string | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!current) return;
    if (lastSoundIdRef.current !== current.id) {
      lastSoundIdRef.current = current.id;
      gameAudio.playPowerupChime();
    }
    const timer = window.setTimeout(() => {
      onDismissRef.current();
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [current]);

  if (!current) return null;

  const isAndroid = isAndroidDevice();
  const blurMd = isAndroid ? '' : 'backdrop-blur-md';
  const resolvedBadgeKey = resolveAchievementBadgeKey(current.achievementId);
  const badgeCacheKey =
    current.kind === 'TIERED' ? `tiered_icon_${resolvedBadgeKey}` : `trophy_${resolvedBadgeKey}`;
  const badgeCandidateUrls = getTrophyBadgeCandidateUrls(resolvedBadgeKey);

  return (
    <div
      className="fixed top-[5.25rem] sm:top-[5.5rem] right-2.5 sm:right-5 z-[185] pointer-events-none max-w-[min(325px,calc(100vw-1.25rem))] w-full animate-fadeIn"
      role="status"
      aria-live="polite"
    >
      <div
        onClick={() => {
          gameAudio.playConfirmSelect();
          onOpenAchievements?.(current.kind);
        }}
        className={`pointer-events-auto cursor-pointer relative rounded-2xl border-2 bg-[#040b1a]/95 p-3 pr-8 shadow-2xl transition transform hover:scale-[1.02] active:scale-[0.98] flex items-center gap-3 ${blurMd}`}
        style={{
          borderColor: current.accentColor,
          boxShadow: `0 0 28px ${current.accentColor}55, inset 0 0 18px ${current.accentColor}20`,
        }}
      >
        <div
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border-2 p-1 flex items-center justify-center shrink-0 overflow-hidden bg-slate-950/90"
          style={{
            borderColor: `${current.accentColor}95`,
            boxShadow: `0 0 16px ${current.accentColor}50`,
          }}
        >
          <CachedImage
            cacheKey={badgeCacheKey}
            candidateUrls={badgeCandidateUrls}
            alt={current.title}
            loading="eager"
            fallbackPlaceholder={<span className="text-xl select-none">{current.icon}</span>}
            className="w-full h-full object-contain filter brightness-110 contrast-110"
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className="text-[9px] sm:text-[9.5px] font-mono font-black uppercase tracking-widest"
              style={{ color: current.accentColor }}
            >
              {current.kind === 'TIERED' ? 'LOGRO AVANZADO' : 'LOGRO DESBLOQUEADO'}
            </span>
            {queue.length > 1 && (
              <span className="text-[8.5px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200">
                +{queue.length - 1}
              </span>
            )}
          </div>
          <div className="text-xs sm:text-[13px] font-serif font-black text-white leading-tight truncate mt-0.5">
            {current.title}
          </div>
          <p className="text-[10px] text-slate-300 font-sans leading-snug line-clamp-2 mt-0.5">
            {current.subtitle}
          </p>
          <div className="flex items-center justify-between gap-2 mt-1.5 pt-1 border-t border-slate-800/90">
            {current.rewardText ? (
              <span className="text-[9.5px] font-mono font-bold text-amber-300 truncate">
                {current.rewardText}
              </span>
            ) : (
              <span className="text-[9.5px] font-mono font-bold text-emerald-300">
                Recompensa lista
              </span>
            )}
            <span className="text-[9px] font-mono font-bold text-cyan-300 shrink-0 uppercase">
              Ver ▸
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            gameAudio.playCrispClick();
            onDismiss();
          }}
          aria-label="Cerrar aviso de logro"
          className="absolute top-2 right-2 w-5 h-5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-[10px] font-bold flex items-center justify-center cursor-pointer"
        >
          ✕
        </button>
      </div>
    </div>
  );
});
