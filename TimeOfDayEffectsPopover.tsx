import React from 'react';
import { gameAudio } from './utils';

export interface TimeOfDayVariantInfo {
  id: 0 | 1 | 2;
  combatLabel: string;
  cityLabel: string;
  icon: string;
  title: string;
  schedule: string;
  shortEffect: string;
  effects: string[];
  accentColor: string;
  activeCardClass: string;
  badgeClass: string;
}

export const TIME_OF_DAY_VARIANTS: readonly TimeOfDayVariantInfo[] = [
  {
    id: 0,
    combatLabel: 'ALBA',
    cityLabel: 'DÍA',
    icon: '☀️',
    title: 'Sol del Alba Sagrada',
    schedule: '06:00 – 17:59',
    shortEffect: '☀️ Equilibrio',
    effects: [
      'Combate en equilibrio bajo la luz del día.',
      'Sin bonificaciones ni penalizaciones elementales de clima.',
    ],
    accentColor: '#fbbf24',
    activeCardClass:
      'bg-amber-950/45 border-amber-400/75 shadow-[0_0_16px_rgba(251,191,36,0.22)]',
    badgeClass: 'bg-amber-400/20 text-amber-200 border-amber-300/60',
  },
  {
    id: 1,
    combatLabel: 'OCASO',
    cityLabel: 'ATARDECER',
    icon: '🌅',
    title: 'Atardecer de Brasas Ígneas',
    schedule: '18:00 – 20:59',
    shortEffect: '🔥 +1 Fuego',
    effects: [
      '+1 Daño adicional en ataques cuerpo a cuerpo con Orbes de Fuego o Magma.',
      'Se aplica a todas las unidades con afinidad ígnea en el tablero.',
    ],
    accentColor: '#fb923c',
    activeCardClass:
      'bg-orange-950/50 border-orange-400/75 shadow-[0_0_16px_rgba(251,146,60,0.25)]',
    badgeClass: 'bg-orange-400/20 text-orange-200 border-orange-300/60',
  },
  {
    id: 2,
    combatLabel: 'NOCHE',
    cityLabel: 'NOCHE',
    icon: '🌙',
    title: 'Noche Mística y Velo Lunar',
    schedule: '21:00 – 05:59',
    shortEffect: '🌙 +1 Osc./Hielo • +1 Robo',
    effects: [
      '+1 Daño adicional en ataques cuerpo a cuerpo con Orbes Oscuros o de Hielo.',
      '+1 Curación adicional en Robo de Vida (drena 3 HP en lugar de 2 HP por ataque).',
    ],
    accentColor: '#c084fc',
    activeCardClass:
      'bg-purple-950/50 border-purple-400/75 shadow-[0_0_16px_rgba(192,132,252,0.25)]',
    badgeClass: 'bg-purple-400/20 text-purple-200 border-purple-300/60',
  },
] as const;

export function getTimeOfDayVariant(timeOfDay: 0 | 1 | 2): TimeOfDayVariantInfo {
  return TIME_OF_DAY_VARIANTS[timeOfDay] || TIME_OF_DAY_VARIANTS[0];
}

export interface TimeOfDayEffectsPopoverProps {
  currentTimeOfDay: 0 | 1 | 2;
  align?: 'left' | 'right';
  blurClass?: string;
  onClose: () => void;
}

export const TimeOfDayEffectsPopover: React.FC<TimeOfDayEffectsPopoverProps> = ({
  currentTimeOfDay,
  align = 'right',
  blurClass = '',
  onClose,
}) => {
  const activeVariant = getTimeOfDayVariant(currentTimeOfDay);

  return (
    <div
      role="dialog"
      aria-label={`Efectos de ${activeVariant.combatLabel}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`absolute top-full mt-1.5 z-50 w-[min(250px,calc(100vw-16px))] max-h-[calc(100dvh-76px)] overflow-y-auto rounded-2xl border border-cyan-400/60 bg-[#040b1a]/96 p-2.5 shadow-[0_14px_38px_rgba(2,6,23,0.95),0_0_24px_rgba(6,182,212,0.24)] text-left animate-fadeIn touch-pan-y [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${blurClass} ${
        align === 'right' ? 'right-0' : 'left-0'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-cyan-500/25 pb-1.5 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-sm shrink-0">{activeVariant.icon}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3
                className="text-[10.5px] font-serif font-black tracking-wider uppercase truncate"
                style={{ color: activeVariant.accentColor }}
              >
                {activeVariant.combatLabel}
              </h3>
              <span
                className={`px-1.5 py-0.2 rounded-full border text-[7.5px] font-mono font-black tracking-wider shrink-0 ${activeVariant.badgeClass}`}
              >
                ACTIVO
              </span>
            </div>
            <p className="text-[8.5px] font-mono text-slate-400 truncate">
              {activeVariant.schedule} • Ciclo solar
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            gameAudio.playCrispClick();
            onClose();
          }}
          className="w-6 h-6 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition"
          aria-label="Cerrar efectos del tiempo"
        >
          ✕
        </button>
      </div>

      <div className={`rounded-xl border p-2 ${activeVariant.activeCardClass}`}>
        <div className="text-[10px] font-serif font-bold text-slate-100 mb-1 leading-snug">
          {activeVariant.title}
        </div>

        <ul className="space-y-1">
          {activeVariant.effects.map((line, idx) => (
            <li
              key={idx}
              className="text-[9.5px] font-sans leading-snug text-slate-100 flex items-start gap-1.5"
            >
              <span
                className="mt-0.5 shrink-0 text-[8px]"
                style={{ color: activeVariant.accentColor }}
              >
                ▸
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default TimeOfDayEffectsPopover;
