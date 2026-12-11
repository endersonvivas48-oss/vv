import React, { useState, useEffect, useRef, useMemo } from 'react';
import { gameAudio, isAndroidDevice } from './utils';
import { CachedImage } from './CachedImage';
import { useResolvedDialoguePortraitUrls } from './npcPortraitResolver';
import { resolveNpcSpriteProfileBySpeaker } from './npcSpriteRegistry';
import { renderNpcPortraitDataUrl } from './npcSpriteDrawer';
import { CityDialogueChainStep, CityDialogueConditionSeal } from './types';
import { ESCAPE_PRIORITY, hasActiveEscapeLayerAtLeast } from './MenuShell';

export interface TypewriterDialogueProps {
  speaker: string;
  role?: string;
  fullText: string;
  avatarIcon?: string;
  avatarImgUrl?: string;
  candidateAvatarUrls?: string[];
  color?: string;
  actionText?: string;
  onAction?: () => void;
  secondaryActionText?: string;
  onSecondaryAction?: () => void;
  onClose: () => void;
  voicePitch?: number; // pitch variation
  variant?: 'default' | 'smt_story';
  chainSteps?: CityDialogueChainStep[];
  conditionSeal?: CityDialogueConditionSeal;
  lockedActionText?: string;
}

const MAGATSUHI_PARTICLE_SEEDS = [
  { left: '6%', size: 4, delay: '0s', dur: '3.2s', drift: '-6px' },
  { left: '14%', size: 6, delay: '0.7s', dur: '4.1s', drift: '8px' },
  { left: '24%', size: 3, delay: '1.3s', dur: '3.6s', drift: '-4px' },
  { left: '36%', size: 5, delay: '0.4s', dur: '4.5s', drift: '10px' },
  { left: '49%', size: 4, delay: '1.8s', dur: '3.4s', drift: '-8px' },
  { left: '62%', size: 6, delay: '0.9s', dur: '4.2s', drift: '6px' },
  { left: '74%', size: 3, delay: '1.5s', dur: '3.8s', drift: '-5px' },
  { left: '85%', size: 5, delay: '0.2s', dur: '4.4s', drift: '9px' },
  { left: '93%', size: 4, delay: '1.1s', dur: '3.5s', drift: '-7px' },
];

export function TypewriterDialogue({
  speaker,
  role,
  fullText,
  avatarIcon = '💬',
  avatarImgUrl,
  candidateAvatarUrls,
  color = '#38bdf8',
  actionText,
  onAction,
  secondaryActionText,
  onSecondaryAction,
  onClose,
  voicePitch = 1,
  variant = 'default',
  chainSteps,
  conditionSeal,
  lockedActionText,
}: TypewriterDialogueProps) {
  const isSmtStory = variant === 'smt_story';
  const hasChain = Boolean(chainSteps && chainSteps.length > 0);
  const [chainIdx, setChainIdx] = useState(0);

  const chainKey = useMemo(
    () =>
      chainSteps
        ? chainSteps.map((s) => `${s.speaker}|${s.text.slice(0, 24)}`).join('||')
        : '',
    [chainSteps]
  );

  useEffect(() => {
    setChainIdx(0);
  }, [chainKey, speaker, fullText]);

  const currentStep = hasChain && chainSteps ? chainSteps[chainIdx] || chainSteps[0] : null;
  const activeSpeaker = currentStep ? currentStep.speaker : speaker;
  const activeRole = currentStep ? currentStep.role : role;
  const activeFullText = currentStep ? currentStep.text : fullText;
  const activeColor = currentStep?.color || color || '#38bdf8';
  const isPlayerLine = Boolean(currentStep?.isPlayer);
  const isTacticalGuideLine = Boolean(currentStep?.isTacticalGuide);
  const isLastChainStep = !hasChain || !chainSteps || chainIdx >= chainSteps.length - 1;

  const [displayedText, setDisplayedText] = useState('');
  const [isFinished, setIsFinished] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const textIndexRef = useRef(0);
  const fullTextRef = useRef(activeFullText);
  fullTextRef.current = activeFullText;
  const voicePitchRef = useRef(voicePitch);
  voicePitchRef.current = isPlayerLine ? 1.15 : isTacticalGuideLine ? 0.9 : voicePitch;
  const timeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textScrollRef = useRef<HTMLDivElement | null>(null);
  const lastToneTimeRef = useRef<number>(0);
  const isAndroid = isAndroidDevice();

  const isLockedFinalAction = Boolean(
    isLastChainStep && conditionSeal && !conditionSeal.isUnlocked && actionText && onAction
  );

  const isFinishedRef = useRef(isFinished);
  isFinishedRef.current = isFinished;
  const advanceRef = useRef<() => void>(() => {});

  const effectiveCandidateUrls = currentStep?.candidateAvatarUrls ?? candidateAvatarUrls;
  const effectiveAvatarImgUrl = currentStep?.avatarImgUrl ?? avatarImgUrl;

  const baseCandidates = (
    effectiveCandidateUrls && effectiveCandidateUrls.length > 0
      ? effectiveCandidateUrls
      : effectiveAvatarImgUrl
      ? [effectiveAvatarImgUrl]
      : []
  ).filter(Boolean);

  const resolvedCandidates = useResolvedDialoguePortraitUrls(activeSpeaker, baseCandidates);

  const safeSpeakerKey = (activeSpeaker || 'speaker')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, '_');
  const avatarCacheKey = `dialogue_portrait_v3_${safeSpeakerKey}`;

  const proceduralPortraitFallbackUrl = useMemo(() => {
    const profile = resolveNpcSpriteProfileBySpeaker(activeSpeaker);
    if (!profile) return '';
    return renderNpcPortraitDataUrl(profile, activeColor);
  }, [activeSpeaker, activeColor]);
  const isLongText = activeFullText.length > 130;

  useEffect(() => {
    setDisplayedText('');
    setIsFinished(false);
    setIsExpanded(false);
    textIndexRef.current = 0;
    if (timeoutIdRef.current) {
      clearTimeout(timeoutIdRef.current);
    }

    const tick = () => {
      if (textIndexRef.current < fullTextRef.current.length) {
        textIndexRef.current++;
        const nextChar = fullTextRef.current[textIndexRef.current - 1];
        setDisplayedText(fullTextRef.current.slice(0, textIndexRef.current));

        // Pequeño tintineo vocal con variación de tono (throttled en Android)
        const minToneIntervalMs = isAndroid ? 95 : 42;
        const stepModulo = isAndroid ? 3 : 2;
        if (textIndexRef.current % stepModulo === 0 && nextChar !== ' ') {
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (now - lastToneTimeRef.current >= minToneIntervalMs) {
            lastToneTimeRef.current = now;
            try {
              gameAudio.playHoverMicroTone(voicePitchRef.current);
            } catch (_) {}
          }
        }

        const delay =
          nextChar === '.' || nextChar === '!' || nextChar === '?'
            ? 72
            : nextChar === ','
            ? 42
            : 22;
        timeoutIdRef.current = setTimeout(tick, delay);
      } else {
        setIsFinished(true);
      }
    };

    timeoutIdRef.current = setTimeout(tick, 35);

    return () => {
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
      }
    };
  }, [activeFullText, activeSpeaker, chainIdx, isAndroid]);

  useEffect(() => {
    if (!isFinished && textScrollRef.current) {
      textScrollRef.current.scrollTop = textScrollRef.current.scrollHeight;
    }
  }, [displayedText, isFinished]);

  const handleFastForward = () => {
    if (!isFinishedRef.current) {
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
      }
      textIndexRef.current = fullTextRef.current.length;
      setDisplayedText(fullTextRef.current);
      setIsFinished(true);
      gameAudio.playCrispClick();
    }
  };

  const handleAdvanceOrConfirm = () => {
    if (!isFinishedRef.current) {
      handleFastForward();
      return;
    }
    if (hasChain && chainSteps && chainIdx < chainSteps.length - 1) {
      gameAudio.playCrispClick();
      setChainIdx((prev) => prev + 1);
      return;
    }
    if (isLockedFinalAction) {
      gameAudio.playErrorBuzz();
      return;
    }
    gameAudio.playConfirmSelect();
    if (actionText && onAction) {
      onAction();
    } else {
      onClose();
    }
  };
  advanceRef.current = handleAdvanceOrConfirm;

  // Soporte de teclado (Enter / Espacio para acelerar o avanzar)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (hasActiveEscapeLayerAtLeast(ESCAPE_PRIORITY.MODAL)) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && targetEl.closest('button, input, textarea, select')) return;

      e.preventDefault();
      e.stopPropagation();
      advanceRef.current();
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const handleBoxClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isFinished) {
      handleFastForward();
    } else if (hasChain && chainSteps && chainIdx < chainSteps.length - 1) {
      gameAudio.playCrispClick();
      setChainIdx((prev) => prev + 1);
    } else if (!actionText && !secondaryActionText) {
      gameAudio.playCrispClick();
      onClose();
    }
  };

  if (isSmtStory) {
    const particlesToRender = isAndroid
      ? MAGATSUHI_PARTICLE_SEEDS.slice(0, 5)
      : MAGATSUHI_PARTICLE_SEEDS;
    const primaryButtonLabel = !isLastChainStep
      ? 'Siguiente Línea ▶'
      : isLockedFinalAction
      ? lockedActionText || '🔒 Sello Bloqueado'
      : actionText || 'Continuar';

    return (
      <div
        className="relative w-[96vw] max-w-4xl mb-2 sm:mb-4 pointer-events-auto select-none font-sans"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleBoxClick}
      >
        <style>{`
          @keyframes smtMagatsuhiRise {
            0% {
              transform: translate3d(0, 14px, 0) scale(0.7);
              opacity: 0;
            }
            20% {
              opacity: 0.9;
            }
            80% {
              opacity: 0.65;
            }
            100% {
              transform: translate3d(var(--smt-drift, 6px), -95px, 0) scale(1.25);
              opacity: 0;
            }
          }
          @keyframes smtPortraitSlideIn {
            0% {
              transform: translate3d(-44px, 0, 0) scale(0.92);
              opacity: 0;
            }
            100% {
              transform: translate3d(0, 0, 0) scale(1);
              opacity: 1;
            }
          }
          @keyframes smtSilhouetteFlash {
            0% {
              opacity: 0.95;
            }
            45% {
              opacity: 0.55;
            }
            100% {
              opacity: 0;
            }
          }
          @keyframes smtPortraitBreathe {
            0%, 100% {
              transform: translate3d(0, 0px, 0) scale(1);
            }
            50% {
              transform: translate3d(0, -3.5px, 0) scale(1.022);
            }
          }
          @keyframes smtNextLineBlink {
            0%, 49% {
              opacity: 1;
              transform: translateY(0px);
            }
            50%, 100% {
              opacity: 0.22;
              transform: translateY(2px);
            }
          }
          .smt-portrait-slide {
            animation: smtPortraitSlideIn 0.42s cubic-bezier(0.16, 1, 0.3, 1) both;
          }
          .smt-silhouette-flash {
            animation: smtSilhouetteFlash 0.44s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          }
          .smt-portrait-breathe {
            animation: smtPortraitBreathe 3.4s ease-in-out infinite;
          }
          .smt-next-blink {
            animation: smtNextLineBlink 0.9s steps(2, start) infinite;
          }
        `}</style>

        {/* --- ACCIONES DE DIÁLOGO SMT III --- */}
        <div className="relative flex flex-wrap items-end justify-end gap-2 px-1 sm:px-3 mb-[-2px] z-20">
          <div
            className="flex flex-wrap items-center justify-end gap-1.5 pb-1"
            onClick={(e) => e.stopPropagation()}
          >
            {hasChain && chainSteps && (
              <div className="hidden sm:flex items-center gap-1 px-2 py-1 bg-black/90 border border-slate-600/80 text-[9.5px] font-mono text-slate-300">
                {chainSteps.map((_, idx) => (
                  <span
                    key={idx}
                    className="w-2 h-2 transition-all"
                    style={{
                      backgroundColor:
                        idx === chainIdx
                          ? activeColor
                          : idx < chainIdx
                          ? '#94a3b8'
                          : '#1e293b',
                      transform: idx === chainIdx ? 'rotate(45deg) scale(1.15)' : 'rotate(45deg)',
                    }}
                  />
                ))}
                <span className="ml-1">
                  {chainIdx + 1}/{chainSteps.length}
                </span>
              </div>
            )}

            {isLongText && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  gameAudio.playCrispClick();
                  setIsExpanded((prev) => !prev);
                }}
                className="px-2.5 py-1 bg-[#050711] hover:bg-slate-900 text-slate-200 border border-slate-400/70 text-[10px] font-mono font-bold transition active:scale-95 cursor-pointer"
              >
                {isExpanded ? '▲ CONTRAER' : '▼ AMPLIAR'}
              </button>
            )}

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleAdvanceOrConfirm();
              }}
              className={`px-4 sm:px-5 py-1 sm:py-1.5 font-black text-[11px] sm:text-xs tracking-widest uppercase border transition active:scale-95 whitespace-nowrap ${
                isLockedFinalAction
                  ? 'bg-[#2a0710] text-rose-300 border-rose-500/80 cursor-not-allowed'
                  : 'bg-[#090d1c] hover:brightness-125 text-white border-white/85 shadow-[0_0_18px_rgba(255,255,255,0.22)] cursor-pointer'
              }`}
              style={{
                borderBottomColor: isLockedFinalAction ? '#f43f5e' : activeColor,
                borderBottomWidth: '2px',
                clipPath: 'polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)',
              }}
            >
              {primaryButtonLabel}
            </button>

            {secondaryActionText && onSecondaryAction && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  gameAudio.playCrispClick();
                  onSecondaryAction();
                }}
                className="px-3.5 py-1 sm:py-1.5 bg-[#050711] hover:bg-slate-900 text-slate-300 hover:text-white font-bold text-[11px] sm:text-xs tracking-wider uppercase border border-slate-500/70 transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                {secondaryActionText}
              </button>
            )}
          </div>
        </div>

        {/* --- CAJA PRINCIPAL ABISAL SMT III CON GEOMETRÍA Y MAGATSUHI --- */}
        <div
          className={`relative overflow-hidden border-2 border-slate-200/85 px-4 sm:px-7 pt-5 sm:pt-6 pb-5 sm:pb-6 shadow-[0_18px_50px_rgba(0,0,0,0.98)] flex flex-row items-center gap-3.5 sm:gap-6 ${
            isAndroid ? '' : 'backdrop-blur-md'
          }`}
          style={{
            background: `radial-gradient(circle at 18% 50%, ${activeColor}1c 0%, #05060d 48%, #010205 100%)`,
            clipPath: 'polygon(14px 0, 100% 0, calc(100% - 14px) 100%, 0 100%)',
          }}
        >
          {/* Líneas geométricas minimalistas de alto contraste */}
          <div
            className="absolute inset-x-0 top-0 h-[1px] pointer-events-none opacity-85"
            style={{
              background: `linear-gradient(90deg, ${activeColor}, rgba(255,255,255,0.75) 55%, transparent)`,
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-[1px] pointer-events-none opacity-75"
            style={{
              background: `linear-gradient(90deg, transparent, rgba(255,255,255,0.65) 45%, ${activeColor})`,
            }}
          />
          <div
            className="absolute top-2 right-4 w-12 h-[1px] pointer-events-none opacity-55"
            style={{ backgroundColor: activeColor }}
          />
          <div
            className="absolute bottom-2 left-4 w-12 h-[1px] pointer-events-none opacity-55"
            style={{ backgroundColor: '#ffffff' }}
          />

          {/* Partículas ascendentes Magatsuhi del color elemental */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
            {particlesToRender.map((p, pIdx) => (
              <span
                key={pIdx}
                className="absolute bottom-0 rounded-full"
                style={
                  {
                    left: p.left,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    backgroundColor: activeColor,
                    boxShadow: `0 0 ${p.size * 3}px ${activeColor}, 0 0 ${p.size * 5}px #ffffff88`,
                    '--smt-drift': p.drift,
                    animation: `smtMagatsuhiRise ${p.dur} linear ${p.delay} infinite`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          {/* Retrato Animado (Deslizamiento rápido + Destello de Silueta + Flotación continua) */}
          <div
            key={`smt_portrait_${activeSpeaker}_${chainIdx}`}
            className="relative z-10 w-16 h-20 sm:w-24 sm:h-24 shrink-0 overflow-hidden bg-black border border-white/80 shadow-2xl flex items-center justify-center smt-portrait-slide"
            style={{
              borderLeftWidth: '4px',
              borderLeftColor: activeColor,
              clipPath: 'polygon(12% 0, 100% 0, 88% 100%, 0 100%)',
              boxShadow: `0 0 26px ${activeColor}55`,
            }}
          >
            <div className="w-full h-full smt-portrait-breathe">
              <CachedImage
                key={`${avatarCacheKey}_${resolvedCandidates[0] || 'fallback'}`}
                cacheKey={avatarCacheKey}
                candidateUrls={resolvedCandidates}
                alt={activeSpeaker}
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover object-top scale-105"
                fallbackPlaceholder={
                  proceduralPortraitFallbackUrl ? (
                    <img
                      src={proceduralPortraitFallbackUrl}
                      alt={activeSpeaker}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span className="text-2xl sm:text-3xl">{avatarIcon}</span>
                  )
                }
              />
            </div>

            {/* Destello inicial de silueta al entrar el retrato */}
            <div
              className="absolute inset-0 pointer-events-none smt-silhouette-flash"
              style={{
                background: `linear-gradient(135deg, #ffffff 0%, ${activeColor} 70%, #ffffff 100%)`,
                mixBlendMode: 'screen',
              }}
            />
          </div>

          {/* Texto Encadenado con Scroll Seguro */}
          <div
            ref={textScrollRef}
            className={`relative z-10 flex-1 min-w-0 pr-8 ${
              isExpanded ? 'max-h-[40dvh] sm:max-h-[34dvh]' : 'max-h-28 sm:max-h-36'
            } overflow-y-auto touch-pan-y cursor-pointer [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden transition-all duration-200`}
          >
            <p
              className={`text-sm sm:text-lg md:text-xl font-medium tracking-wide drop-shadow min-h-[2.75rem] sm:min-h-[3.5rem] leading-relaxed whitespace-pre-wrap break-words ${
                isTacticalGuideLine ? 'text-amber-100' : isPlayerLine ? 'text-cyan-100' : 'text-white'
              }`}
            >
              {displayedText}
              {!isFinished && (
                <span
                  className="inline-block w-2 sm:w-2.5 h-4 sm:h-6 ml-1 animate-pulse align-middle"
                  style={{ backgroundColor: activeColor }}
                />
              )}
            </p>
          </div>

          {/* Indicador parpadeante de siguiente línea / cierre */}
          {isFinished && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleAdvanceOrConfirm();
              }}
              aria-label={isLastChainStep ? 'Confirmar diálogo' : 'Siguiente línea'}
              className="absolute right-4 sm:right-6 bottom-2.5 sm:bottom-3.5 z-20 cursor-pointer p-1 smt-next-blink"
              style={{ color: activeColor }}
            >
              <svg
                className="w-6 h-6 sm:w-7 sm:h-7"
                style={{ filter: `drop-shadow(0 0 8px ${activeColor})` }}
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M5 8l7 9 7-9H5z" />
              </svg>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-[96vw] max-w-4xl mb-2 sm:mb-4 pointer-events-auto select-none font-sans animate-fadeIn"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={handleBoxClick}
    >
      {/* --- PLACA DE IDENTIFICACIÓN DEL PERSONAJE (Superior Izquierda) --- */}
      <div
        className="relative sm:absolute sm:-top-5 left-2 sm:left-6 z-20 inline-flex items-baseline gap-2 bg-gradient-to-r from-blue-950 via-blue-700 to-blue-900 text-white px-4 sm:px-6 py-1 border-l-4 border-cyan-400 shadow-[0_6px_22px_rgba(37,99,235,0.55)] max-w-[90%] sm:max-w-[68%] -mb-1 sm:mb-0"
        style={{ clipPath: 'polygon(4% 0, 100% 0, 96% 100%, 0% 100%)' }}
      >
        <span className="text-sm sm:text-base md:text-lg font-black tracking-wider uppercase text-white drop-shadow truncate">
          {activeSpeaker}
        </span>
        {activeRole && (
          <span className="text-[9.5px] sm:text-[10.5px] font-bold tracking-widest text-cyan-300 uppercase opacity-95 truncate shrink-0 max-w-[180px] sm:max-w-[260px]">
            {activeRole}
          </span>
        )}
      </div>

      {/* --- BOTONES DE ACCIÓN EN EL BORDE SUPERIOR DERECHO --- */}
      <div
        className="sm:absolute sm:-top-4 right-2 sm:right-6 z-20 flex flex-wrap items-center justify-end gap-1.5 mb-1.5 sm:mb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {isLongText && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              gameAudio.playCrispClick();
              setIsExpanded((prev) => !prev);
            }}
            className="px-2.5 py-1 bg-[#040b1a]/95 hover:bg-slate-900 text-cyan-300 border border-cyan-400/60 text-[10px] font-mono font-bold transition active:scale-95 cursor-pointer whitespace-nowrap shadow-md"
            style={{ clipPath: 'polygon(8% 0, 100% 0, 92% 100%, 0% 100%)' }}
          >
            {isExpanded ? '▲ Contraer' : '▼ Ampliar'}
          </button>
        )}

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handleAdvanceOrConfirm();
          }}
          className="px-4 sm:px-5 py-1 sm:py-1.5 bg-gradient-to-r from-blue-600 via-cyan-500 to-blue-600 hover:brightness-110 text-white font-black text-[11px] sm:text-xs tracking-wider uppercase border border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.5)] transition active:scale-95 cursor-pointer whitespace-nowrap"
          style={{ clipPath: 'polygon(7% 0, 100% 0, 93% 100%, 0% 100%)' }}
        >
          {actionText || 'Continuar'}
        </button>

        {secondaryActionText && onSecondaryAction && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              gameAudio.playConfirmSelect();
              onSecondaryAction();
            }}
            className="px-4 sm:px-5 py-1 sm:py-1.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-black text-[11px] sm:text-xs tracking-wider uppercase border border-amber-200 shadow-[0_0_18px_rgba(245,158,11,0.5)] transition active:scale-95 cursor-pointer whitespace-nowrap"
            style={{ clipPath: 'polygon(7% 0, 100% 0, 93% 100%, 0% 100%)' }}
          >
            {secondaryActionText}
          </button>
        )}
      </div>

      {/* --- CAJA PRINCIPAL DE DIÁLOGO --- */}
      <div
        className={`relative bg-[#020617]/95 border-2 border-blue-500/80 px-4 sm:px-7 pt-5 sm:pt-7 pb-5 sm:pb-6 shadow-[0_12px_36px_rgba(0,0,0,0.9),0_0_26px_rgba(37,99,235,0.28)] flex flex-row items-center gap-3 sm:gap-5 ${
          isAndroid ? '' : 'backdrop-blur-md'
        }`}
        style={{ clipPath: 'polygon(1.5% 0, 100% 0, 98.5% 100%, 0% 100%)' }}
      >
        {/* Retrato Angular Izquierdo */}
        <div
          className="w-14 h-14 sm:w-20 sm:h-20 shrink-0 overflow-hidden bg-slate-900 border-l-4 shadow-lg relative flex items-center justify-center"
          style={{
            borderColor: activeColor || '#22d3ee',
            clipPath: 'polygon(14% 0, 100% 0, 86% 100%, 0% 100%)',
            boxShadow: `0 0 18px ${activeColor || '#22d3ee'}45`,
          }}
        >
          <CachedImage
            key={`${avatarCacheKey}_${resolvedCandidates[0] || 'fallback'}`}
            cacheKey={avatarCacheKey}
            candidateUrls={resolvedCandidates}
            alt={activeSpeaker}
            loading="eager"
            decoding="async"
            className="w-full h-full object-cover object-top scale-105 filter brightness-100"
            fallbackPlaceholder={
              proceduralPortraitFallbackUrl ? (
                <img
                  src={proceduralPortraitFallbackUrl}
                  alt={activeSpeaker}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <span className="text-2xl sm:text-3xl animate-pulse">{avatarIcon}</span>
              )
            }
          />
        </div>

        {/* Texto del Diálogo con Scroll Seguro y Cursor Cian */}
        <div
          ref={textScrollRef}
          className={`flex-1 min-w-0 pr-7 ${
            isExpanded ? 'max-h-[42dvh] sm:max-h-[38dvh]' : 'max-h-28 sm:max-h-36'
          } overflow-y-auto touch-pan-y cursor-pointer [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden transition-all duration-200`}
        >
          <p className="text-white text-sm sm:text-lg md:text-xl font-medium tracking-wide drop-shadow min-h-[2.75rem] sm:min-h-[3.5rem] leading-relaxed whitespace-pre-wrap break-words">
            {displayedText}
            {!isFinished && (
              <span className="inline-block w-2 sm:w-2.5 h-4 sm:h-6 bg-cyan-400 ml-1 animate-pulse align-middle" />
            )}
          </p>
        </div>

        {/* --- FLECHA INDICADORA DE AVANCE (Derecha Inferior) --- */}
        {isFinished && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              gameAudio.playCrispClick();
              onClose();
            }}
            aria-label="Cerrar diálogo"
            className="absolute right-4 sm:right-6 bottom-2.5 sm:bottom-3.5 text-cyan-400 hover:text-cyan-200 animate-bounce cursor-pointer p-1"
          >
            <svg
              className="w-6 h-6 sm:w-7 sm:h-7 filter drop-shadow-[0_0_8px_rgba(34,211,238,0.85)]"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
