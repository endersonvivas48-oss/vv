import React from 'react';
import { Orb } from './types';
import {
  hasCadetManaOrb,
  hasChainLightningOrb,
  hasExtraMoveOrb,
  hasGlacialAuraOrb,
  hasIronGuardOrb,
  hasSerenityRegenOrb,
  hasShadowResurrectionOrb,
  hasShieldOrb,
  hasWindJumpOrb,
} from './tacticalCombatFormulas';

export interface OrbTraitChip {
  label: string;
  color: string;
  bgClass: string;
  borderClass: string;
  detail: string;
}

export interface OrbGameplayEffectsInfo {
  statSummary: string;
  traits: OrbTraitChip[];
  fullDescription: string;
  compactSummary: string;
}

const matchesOrb = (o: Orb, templateId: string, nameFragment?: string): boolean =>
  o.id === templateId ||
  o.templateId === templateId ||
  Boolean(nameFragment && (o.name || '').toLowerCase().includes(nameFragment));

export function getOrbGameplayEffects(orb: Orb): OrbGameplayEffectsInfo {
  const hp = orb.bonusHp || 0;
  const atk = orb.bonusAtk || 0;
  const statParts: string[] = [];
  if (hp > 0) statParts.push(`+${hp} HP`);
  if (atk > 0) statParts.push(`+${atk} ATK`);
  const statSummary = statParts.length > 0 ? statParts.join(' / ') : 'Sin bono base';

  const arr = [orb];
  const traits: OrbTraitChip[] = [];

  if (hasShadowResurrectionOrb(arr)) {
    traits.push({
      label: '🌑 Resurrección (1 HP)',
      color: '#c084fc',
      bgClass: 'bg-purple-950/85',
      borderClass: 'border-purple-400/60',
      detail: 'Resucita 1 vez por combate con 1 HP al caer',
    });
  }

  if (hasIronGuardOrb(arr)) {
    traits.push({
      label: '🛡️ -1 Daño recibido',
      color: '#34d399',
      bgClass: 'bg-emerald-950/85',
      borderClass: 'border-emerald-400/60',
      detail: 'Reduce en 1 todo daño recibido (>0)',
    });
  }

  if (hasGlacialAuraOrb(arr)) {
    traits.push({
      label: '❄️ Aura -2 ATK ady.',
      color: '#38bdf8',
      bgClass: 'bg-sky-950/85',
      borderClass: 'border-sky-400/60',
      detail: 'Los enemigos adyacentes sufren -2 ATK al atacar',
    });
  }

  if (hasChainLightningOrb(arr)) {
    traits.push({
      label: '⚡ Arco Voltaico (2 Daño)',
      color: '#facc15',
      bgClass: 'bg-amber-950/85',
      borderClass: 'border-amber-400/60',
      detail: 'Rebota 2 de daño a otro esbirro enemigo a distancia ≤2',
    });
  }

  if (hasCadetManaOrb(arr)) {
    traits.push({
      label: '⚡ +1 Maná al invocar',
      color: '#38bdf8',
      bgClass: 'bg-cyan-950/85',
      borderClass: 'border-cyan-400/60',
      detail: 'Otorga +1 de Maná inmediato al entrar al tablero',
    });
  }

  if (hasSerenityRegenOrb(arr)) {
    traits.push({
      label: '💚 +1 HP/turno al Rey',
      color: '#34d399',
      bgClass: 'bg-emerald-950/85',
      borderClass: 'border-emerald-400/60',
      detail: 'Regenera +1 HP a tu Rey al inicio de cada turno',
    });
  }

  if (matchesOrb(orb, 'orb_c4_agujero_negro', 'singularidad gravitatoria')) {
    traits.push({
      label: '🌌 +3 Daño extra',
      color: '#c084fc',
      bgClass: 'bg-purple-950/85',
      borderClass: 'border-purple-400/60',
      detail: 'Suma +3 de daño directo en cada ataque cuerpo a cuerpo',
    });
  }

  if (hasShieldOrb(arr)) {
    traits.push({
      label: '🛡️ +1 Escudo al entrar',
      color: '#34d399',
      bgClass: 'bg-emerald-950/85',
      borderClass: 'border-emerald-500/55',
      detail: 'Otorga 1 Escudo Arcano al entrar (-4 daño en tropa / anula 1 golpe en Rey)',
    });
  }

  if (hasExtraMoveOrb(arr)) {
    traits.push({
      label: '💨 +1 Casilla Mov.',
      color: '#facc15',
      bgClass: 'bg-amber-950/80',
      borderClass: 'border-amber-400/55',
      detail: 'Aumenta en +1 casilla el rango de movimiento',
    });
  }

  if (hasWindJumpOrb(arr)) {
    traits.push({
      label: '🌪️ Salto Aéreo',
      color: '#2dd4bf',
      bgClass: 'bg-teal-950/85',
      borderClass: 'border-teal-400/55',
      detail: 'Permite saltar por encima de cualquier unidad al desplazarse',
    });
  }

  const isFire =
    matchesOrb(orb, 'o1') || matchesOrb(orb, 'orb_c2_ignis', 'fuego vivo') || orb.element === 'Fuego';
  if (isFire) {
    traits.push({
      label: '🔥 +1 Quemadura (+1 Ocaso)',
      color: '#fb923c',
      bgClass: 'bg-orange-950/85',
      borderClass: 'border-orange-400/55',
      detail: 'Inflige +1 daño ígneo al golpear (y +1 daño extra al Atardecer)',
    });
  }

  const isFrost =
    matchesOrb(orb, 'o2') ||
    matchesOrb(orb, 'orb_c2_glaciar', 'glacial cero') ||
    orb.element === 'Hielo';
  if (isFrost) {
    traits.push({
      label: '❄️ Congela 1T (+1 Noche)',
      color: '#38bdf8',
      bgClass: 'bg-sky-950/85',
      borderClass: 'border-sky-400/55',
      detail: 'Congela 1 turno al enemigo golpeado (y +1 daño extra de Noche)',
    });
  }

  const isPoison = matchesOrb(orb, 'o7') || orb.element === 'Veneno';
  if (isPoison) {
    traits.push({
      label: '☠️ +1 Veneno',
      color: '#4ade80',
      bgClass: 'bg-green-950/85',
      borderClass: 'border-green-400/55',
      detail: 'Inflige +1 daño venenoso adicional en cada ataque',
    });
  }

  const isVampiric =
    matchesOrb(orb, 'o4') ||
    matchesOrb(orb, 'orb_c4_vampiro', 'sangre abisal') ||
    matchesOrb(orb, 'orb_c4_trono_eterno', 'corona del abismo') ||
    orb.element === 'Oscuro' ||
    Boolean(orb.effect && (orb.effect.includes('Roba') || orb.effect.includes('Robo')));
  if (isVampiric) {
    traits.push({
      label: '🩸 Robo +2 HP (+3 Noche)',
      color: '#f472b6',
      bgClass: 'bg-rose-950/85',
      borderClass: 'border-rose-400/55',
      detail: 'Cura +2 HP al atacante al golpear (+3 HP y +1 daño de Noche)',
    });
  }

  const isSolarLight = matchesOrb(orb, 'o8') || orb.element === 'Luz';
  if (isSolarLight) {
    traits.push({
      label: '☀️ +1 Daño • +1 HP Rey',
      color: '#fde047',
      bgClass: 'bg-yellow-950/85',
      borderClass: 'border-yellow-400/55',
      detail: 'Suma +1 daño al ataque y cura +1 HP a tu Rey al golpear',
    });
  }

  const isCosmic = matchesOrb(orb, 'o10') || orb.element === 'Cosmico';
  if (isCosmic) {
    traits.push({
      label: '🌌 +2 Daño extra',
      color: '#c084fc',
      bgClass: 'bg-purple-950/85',
      borderClass: 'border-purple-400/55',
      detail: 'Suma +2 daño celestial adicional en cada ataque',
    });
  }

  const detailParts = traits.map((t) => t.detail);
  const fullDescription =
    detailParts.length > 0
      ? `${statSummary} • ${detailParts.join(' • ')}`
      : `${statSummary}${orb.effect ? ` • ${orb.effect}` : ' • Bonificación pura de estadísticas'}`;

  const compactSummary =
    traits.length > 0
      ? `${statSummary} • ${traits.map((t) => t.label).join(' • ')}`
      : statSummary;

  return {
    statSummary,
    traits,
    fullDescription,
    compactSummary,
  };
}

export const OrbEffectBadges: React.FC<{
  orb: Orb;
  compact?: boolean;
  className?: string;
}> = React.memo(({ orb, compact = false, className = '' }) => {
  const { traits } = getOrbGameplayEffects(orb);
  if (traits.length === 0) return null;

  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {traits.map((trait, idx) => (
        <span
          key={idx}
          title={trait.detail}
          className={`${
            compact ? 'text-[8.5px] px-1.5 py-0.2' : 'text-[9.5px] px-2 py-0.5'
          } rounded-full font-mono font-bold border ${trait.bgClass} ${trait.borderClass}`}
          style={{ color: trait.color }}
        >
          {trait.label}
        </span>
      ))}
    </div>
  );
});

OrbEffectBadges.displayName = 'OrbEffectBadges';
