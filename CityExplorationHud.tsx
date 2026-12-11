import React, { useEffect, useRef, useState } from 'react';
import { Settings, Footprints } from 'lucide-react';
import { gameAudio, isAndroidDevice } from './utils';
import { TimeOfDayEffectsPopover, getTimeOfDayVariant } from './TimeOfDayEffectsPopover';
import { ESCAPE_PRIORITY, useEscapeLayer } from './MenuShell';

function formatCurrentClockTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export interface CityExplorationHudProps {
  isTopHudVisible: boolean;
  onToggleTopHud: () => void;
  cityTimeOfDay: 0 | 1 | 2;
  cityCameraAngle: number;
  setCityCameraAngle: React.Dispatch<React.SetStateAction<number>>;
  cityZoomLevel: number;
  setCityZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  isPedestrianMode?: boolean;
  onTogglePedestrianMode?: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenGameMenu: () => void;
}

export const CityExplorationHud: React.FC<CityExplorationHudProps> = ({
  isTopHudVisible,
  onToggleTopHud,
  cityTimeOfDay,
  cityCameraAngle,
  setCityCameraAngle,
  cityZoomLevel,
  setCityZoomLevel,
  isPedestrianMode = false,
  onTogglePedestrianMode,
  isFullscreen,
  onToggleFullscreen,
  onOpenGameMenu,
}) => {
  const isAndroid = isAndroidDevice();
  const blurMd = isAndroid ? '' : 'backdrop-blur-md';
  const [clockText, setClockText] = useState<string>(() => formatCurrentClockTime());
  const [isWeatherInfoOpen, setIsWeatherInfoOpen] = useState(false);
  const weatherInfoContainerRef = useRef<HTMLDivElement>(null);
  const currentWeatherVariant = getTimeOfDayVariant(cityTimeOfDay);

  useEffect(() => {
    setClockText(formatCurrentClockTime());
    const intervalId = window.setInterval(() => {
      setClockText(formatCurrentClockTime());
    }, 15000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!isTopHudVisible) {
      setIsWeatherInfoOpen(false);
    }
  }, [isTopHudVisible]);

  useEscapeLayer({
    enabled: isWeatherInfoOpen,
    priority: ESCAPE_PRIORITY.HUD_OVERLAY,
    onEscape: (_e, control) => {
      control.consume();
      gameAudio.playCrispClick();
      setIsWeatherInfoOpen(false);
    },
  });

  useEffect(() => {
    if (!isWeatherInfoOpen) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      const container = weatherInfoContainerRef.current;
      if (container && e.target instanceof Node && container.contains(e.target)) {
        return;
      }
      setIsWeatherInfoOpen(false);
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointerDown, true);
    };
  }, [isWeatherInfoOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          gameAudio.playCrispClick();
          onToggleTopHud();
        }}
        className={`fixed top-2.5 right-2.5 z-40 p-2 sm:p-2.5 rounded-xl border transition transform active:scale-90 shadow-2xl flex items-center justify-center cursor-pointer select-none ${blurMd} ${
          isTopHudVisible
            ? 'bg-[#040b1a]/92 text-cyan-300 border-cyan-400/55 hover:border-cyan-300 shadow-[0_0_18px_rgba(6,182,212,0.3)]'
            : 'bg-[#040b1a]/95 text-cyan-300 border-cyan-300 ring-2 ring-cyan-400/45 shadow-[0_0_22px_rgba(6,182,212,0.6)] animate-pulse'
        }`}
        aria-label="Alternar barra superior"
      >
        <Settings
          className={`w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-300 ${
            isTopHudVisible ? '' : 'rotate-90 text-cyan-200'
          }`}
        />
      </button>

      {isTopHudVisible && (
        <header
          className={`h-14 border-b border-cyan-500/25 bg-[#040b1a]/90 ${
            isAndroid ? '' : 'backdrop-blur-md'
          } px-4 pr-14 sm:pr-14 flex items-center justify-between z-30 shrink-0 shadow-lg animate-fadeIn transition-all`}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <div ref={weatherInfoContainerRef} className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  gameAudio.playCrispClick();
                  setIsWeatherInfoOpen((prev) => !prev);
                }}
                aria-expanded={isWeatherInfoOpen}
                aria-haspopup="dialog"
                aria-label={`Ver efectos del ciclo solar (${currentWeatherVariant.cityLabel})`}
                title="Ver efectos del ciclo solar en combate"
                className={`px-3 py-1 rounded-xl text-xs font-serif font-black tracking-wide bg-slate-950/90 text-cyan-200 border shadow-[0_0_15px_rgba(6,182,212,0.22)] flex items-center gap-1.5 cursor-pointer active:scale-95 transition ${
                  isWeatherInfoOpen
                    ? 'border-amber-300 bg-blue-950/90 shadow-[0_0_18px_rgba(251,191,36,0.35)]'
                    : 'border-cyan-400/50 hover:border-cyan-300 hover:bg-slate-900'
                }`}
              >
                <span className="text-sm">{currentWeatherVariant.icon}</span>
                <span>{currentWeatherVariant.cityLabel}</span>
                <span className="text-[9px] font-mono text-cyan-300 ml-0.5">
                  {clockText}
                </span>
              </button>

              {isWeatherInfoOpen && (
                <TimeOfDayEffectsPopover
                  currentTimeOfDay={cityTimeOfDay}
                  align="left"
                  blurClass={blurMd}
                  onClose={() => setIsWeatherInfoOpen(false)}
                />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1 bg-slate-950/90 px-2 py-0.5 rounded-xl border border-cyan-400/40 shadow-[0_0_12px_rgba(6,182,212,0.18)]">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setCityCameraAngle((prev) => prev - Math.PI / 4);
                  }}
                  className="w-6 h-6 rounded-lg flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-400/35 hover:border-cyan-300 text-xs font-bold transition transform active:scale-90 cursor-pointer"
                  aria-label="Girar cámara a la izquierda"
                >
                  ↺
                </button>

                <span className="text-[9px] font-mono font-bold text-cyan-300 px-1 select-none">
                  {Math.round(
                    (((cityCameraAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) *
                      (180 / Math.PI)
                  )}
                  °
                </span>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setCityCameraAngle((prev) => prev + Math.PI / 4);
                  }}
                  className="w-6 h-6 rounded-lg flex items-center justify-center bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-400/35 hover:border-cyan-300 text-xs font-bold transition transform active:scale-90 cursor-pointer"
                  aria-label="Girar cámara a la derecha"
                >
                  ↻
                </button>

                {Math.abs(cityCameraAngle % (Math.PI * 2)) > 0.05 && (
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setCityCameraAngle(0);
                    }}
                    className="px-1.5 py-0.2 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/40 text-cyan-200 border border-cyan-400 font-mono text-[8px] font-bold transition transform active:scale-90 cursor-pointer"
                  >
                    0°
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setCityZoomLevel((prev) =>
                    prev === 1.0 ? 1.6 : prev === 1.6 ? 2.4 : prev === 2.4 ? 3.4 : 1.0
                  );
                }}
                disabled={isPedestrianMode}
                className={`px-2.5 py-1 rounded-xl bg-slate-950/90 text-cyan-200 border border-cyan-400/40 text-xs font-serif font-black tracking-wider transition transform shadow-[0_0_12px_rgba(6,182,212,0.18)] flex items-center gap-1 ${
                  isPedestrianMode
                    ? 'opacity-45 cursor-not-allowed'
                    : 'hover:bg-slate-900 hover:border-cyan-300 active:scale-95 cursor-pointer'
                }`}
                aria-label="Alejar cámara de la ciudad"
              >
                <span>🔭</span>
                <span className="font-mono text-[10px] text-cyan-300">
                  {cityZoomLevel === 1.0
                    ? 'VISTA 1x'
                    : cityZoomLevel === 1.6
                    ? 'ALEJADO 1.6x'
                    : cityZoomLevel === 2.4
                    ? 'PANORÁMICA 2.4x'
                    : 'MAPA COMPLETO 3.4x'}
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                gameAudio.playCrispClick();
                onTogglePedestrianMode?.();
              }}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center active:scale-95 cursor-pointer select-none transition ${
                isPedestrianMode
                  ? 'bg-cyan-500/25 text-cyan-100 border-cyan-300 shadow-[0_0_18px_rgba(6,182,212,0.4)]'
                  : 'bg-slate-950/90 hover:bg-blue-950/80 text-cyan-300 border-cyan-400/45 hover:border-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.22)]'
              }`}
              aria-label={isPedestrianMode ? 'Salir del modo peatonal (P)' : 'Activar modo peatonal (P)'}
              aria-pressed={isPedestrianMode}
              title="Modo peatonal (P)"
            >
              <Footprints className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                gameAudio.playCrispClick();
                onToggleFullscreen();
              }}
              className="w-9 h-9 rounded-xl bg-slate-950/90 hover:bg-blue-950/80 text-cyan-300 border border-cyan-400/45 hover:border-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.22)] flex items-center justify-center text-sm font-bold active:scale-95 cursor-pointer select-none"
              aria-label="Alternar Pantalla Completa"
            >
              <span>{isFullscreen ? '🗗' : '⛶'}</span>
            </button>

            <button
              onClick={onOpenGameMenu}
              className="px-3.5 py-1.5 text-xs font-serif font-black rounded-xl bg-gradient-to-r from-blue-600/90 to-cyan-600/90 hover:brightness-110 text-white border border-cyan-300/70 transition flex items-center gap-1.5 shadow-[0_0_18px_rgba(37,99,235,0.4)] active:scale-95"
            >
              <Settings className="w-3.5 h-3.5 text-cyan-100" />
              MENÚ
            </button>
          </div>
        </header>
      )}
    </>
  );
};
