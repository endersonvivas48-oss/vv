import React, { useMemo } from 'react';
import { gameAudio } from './utils';
import { FORGE_MATERIALS, ForgeMaterial, ForgeRecipe } from './forgeSystemData';
import { DieRarity, Orb } from './types';
import { getDieImageCandidateUrls, getDieImageCacheKey } from './diceImageMap';
import { getOrbAllCandidateUrls } from './irvbeOrbImages';
import { getForgeMaterialImageUrls, getForgeFailImageUrls } from './forgeImageMap';
import { CachedImage } from './CachedImage';
import { OrbEffectBadges, getOrbGameplayEffects } from './orbEffectsDisplay';

export const MAX_FORGE_MASTERY_LEVEL = 12;

export interface ForgeResultData {
  success: boolean;
  title: string;
  itemName: string;
  itemDetails: string;
  color: string;
  icon: string;
  expGained: number;
  message: string;
  itemType?: 'DIE' | 'ORB';
  itemId?: string;
  itemTemplateId?: string;
  itemRarity?: string;
  itemElement?: Orb['element'];
}

export function resolveOrbRecipeElement(recipe: ForgeRecipe): Orb['element'] {
  if (recipe.orbStats?.element) {
    return recipe.orbStats.element;
  }
  const searchText = `${recipe.id} ${recipe.name} ${recipe.resultPreview.name} ${recipe.description}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (
    searchText.includes('fuego') ||
    searchText.includes('ignea') ||
    searchText.includes('fenix') ||
    searchText.includes('llama')
  ) {
    return 'Fuego';
  }
  if (searchText.includes('hielo') || searchText.includes('glacial') || searchText.includes('escarcha')) {
    return 'Hielo';
  }
  if (
    searchText.includes('rayo') ||
    searchText.includes('relampago') ||
    searchText.includes('trueno') ||
    searchText.includes('electric')
  ) {
    return 'Rayo';
  }
  if (
    searchText.includes('vampir') ||
    searchText.includes('oscur') ||
    searchText.includes('sangre') ||
    searchText.includes('abisal')
  ) {
    return 'Oscuro';
  }
  if (searchText.includes('viento') || searchText.includes('cefiro') || searchText.includes('aire')) {
    return 'Viento';
  }
  if (searchText.includes('sombra') || searchText.includes('umbri')) return 'Sombra';
  if (
    searchText.includes('luz') ||
    searchText.includes('solar') ||
    searchText.includes('alba') ||
    searchText.includes('sagrad')
  ) {
    return 'Luz';
  }
  if (searchText.includes('venen') || searchText.includes('toxic')) return 'Veneno';
  if (searchText.includes('metal') || searchText.includes('acero') || searchText.includes('adamantio')) {
    return 'Metal';
  }
  if (searchText.includes('cosm') || searchText.includes('astral') || searchText.includes('singularidad')) {
    return 'Cosmico';
  }
  return 'Tierra';
}

export const ForgeCatalystSelector = React.memo(function ForgeCatalystSelector({
  forgeTab,
  forgeInventory,
  selectedForgeCatalyst,
  onSelectCatalyst,
  blurMd,
}: {
  forgeTab: 'RECETAS_DADOS' | 'RECETAS_ORBES';
  forgeInventory: Record<string, number>;
  selectedForgeCatalyst: string | null;
  onSelectCatalyst: (catalystId: string | null) => void;
  blurMd: string;
}) {
  const catalysts = useMemo(
    () =>
      Object.values(FORGE_MATERIALS).filter(
        (m) => m.isCatalyst && (forgeTab !== 'RECETAS_ORBES' || !m.bonusSlots)
      ),
    [forgeTab]
  );

  return (
    <div className={`mb-4 p-3 rounded-2xl bg-black/80 border border-purple-500/40 shadow-lg ${blurMd}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-sm">🌟</span>
          <div>
            <h4 className="font-serif font-black text-xs text-amber-300">
              CATALIZADOR DE IMBUICIÓN ASTRAL (OPCIONAL)
            </h4>
            <p className="text-[10px] text-slate-400 font-sans">
              {forgeTab === 'RECETAS_ORBES'
                ? 'Garantiza 100% éxito o añade bonificaciones de salud y ataque al orbe (los de estadísticas se preservan si falla).'
                : 'Garantiza 100% éxito o añade bonificaciones de salud, ataque y ranuras (los de estadísticas se preservan si falla).'}
            </p>
          </div>
        </div>
        {selectedForgeCatalyst && (
          <button
            type="button"
            onClick={() => onSelectCatalyst(null)}
            className="text-[10px] font-mono text-rose-400 hover:text-rose-300 underline cursor-pointer"
          >
            Quitar Catalizador
          </button>
        )}
      </div>

      <div
        className={`grid gap-2 ${
          forgeTab === 'RECETAS_ORBES' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        {catalysts.map((cat) => {
          const owned = forgeInventory[cat.id] || 0;
          const isSelected = selectedForgeCatalyst === cat.id;
          const catImgUrls = getForgeMaterialImageUrls(cat.id, cat.name);
          return (
            <button
              key={cat.id}
              type="button"
              disabled={owned <= 0}
              onClick={() => {
                if (owned <= 0) return;
                onSelectCatalyst(isSelected ? null : cat.id);
                gameAudio.playCrispClick();
              }}
              className={`p-2 rounded-xl border text-left transition relative flex flex-col justify-between ${
                isSelected
                  ? 'bg-amber-950/70 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]'
                  : owned > 0
                  ? 'bg-slate-950/80 border-slate-800 hover:border-slate-600 cursor-pointer'
                  : 'bg-black/40 border-slate-900 opacity-40 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="w-7 h-7 rounded-lg bg-black/80 border border-slate-700/80 overflow-hidden shrink-0 flex items-center justify-center relative">
                  <CachedImage
                    cacheKey={`forge_cat_${cat.id}`}
                    candidateUrls={catImgUrls}
                    alt={cat.name}
                    className="w-full h-full object-cover"
                  />
                  <span className="text-sm absolute inset-0 flex items-center justify-center -z-10">
                    {cat.icon}
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold text-amber-300">x{owned}</span>
              </div>
              <span
                className="font-serif font-bold text-[11px] truncate block"
                style={{ color: cat.rarityColor }}
              >
                {cat.name.split(' ')[0]} {cat.name.split(' ')[1] || ''}
              </span>
              <span className="text-[9px] text-cyan-300 font-mono mt-0.5 block">
                {cat.guaranteesSuccess && '100% Éxito'}
                {cat.bonusHp ? `+${cat.bonusHp} HP` : ''}
                {cat.bonusAtk ? `+${cat.bonusAtk} ATK` : ''}
                {cat.bonusSlots ? `+${cat.bonusSlots} Ranura` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
});

export const ForgeRecipeCard = React.memo(function ForgeRecipeCard({
  recipe,
  forgeInventory,
  forgeMasteryLevel,
  activeCatalyst,
  RARIDADES,
  descFontSize,
  blurMd,
  onCraft,
}: {
  recipe: ForgeRecipe;
  forgeInventory: Record<string, number>;
  forgeMasteryLevel: number;
  activeCatalyst: ForgeMaterial | null;
  RARIDADES: Record<string, DieRarity>;
  descFontSize: number;
  blurMd: string;
  onCraft: (recipe: ForgeRecipe) => void;
}) {
  const isOrb = recipe.type === 'ORB';
  const canCraft = recipe.requiredMaterials.every(
    (m) => (forgeInventory[m.materialId] || 0) >= m.amount
  );

  const masteryBonus = (forgeMasteryLevel - 1) * 5;
  const isGuaranteed = Boolean(activeCatalyst?.guaranteesSuccess);
  const effectiveRate = isGuaranteed ? 100 : Math.min(100, recipe.baseSuccessRate + masteryBonus);

  const orbElement = useMemo(() => (isOrb ? resolveOrbRecipeElement(recipe) : null), [isOrb, recipe]);

  const previewOrb = useMemo<Orb | null>(() => {
    if (!isOrb || !orbElement) return null;
    return {
      id: recipe.id,
      templateId: recipe.id,
      name: recipe.resultPreview.name,
      element: orbElement,
      effect: recipe.resultPreview.details,
      price: recipe.orbStats?.price ?? 250,
      bonusHp: (recipe.orbStats?.bonusHp ?? 3) + (activeCatalyst?.bonusHp || 0),
      bonusAtk: (recipe.orbStats?.bonusAtk ?? 1) + (activeCatalyst?.bonusAtk || 0),
    };
  }, [isOrb, orbElement, recipe, activeCatalyst]);

  const previewEffects = useMemo(
    () => (previewOrb ? getOrbGameplayEffects(previewOrb) : null),
    [previewOrb]
  );

  const candidateUrls = useMemo(() => {
    if (isOrb && orbElement) {
      return getOrbAllCandidateUrls(recipe.resultPreview.name, orbElement, recipe.id);
    }
    const recipeRarityName =
      recipe.id === 'recipe_die_legendary'
        ? RARIDADES.LEGENDARIO.name
        : recipe.id === 'recipe_die_epic'
        ? RARIDADES.EPICO.name
        : RARIDADES.RARO.name;
    return getDieImageCandidateUrls(recipe.resultPreview.name, recipe.id, recipeRarityName);
  }, [isOrb, orbElement, recipe, RARIDADES]);

  return (
    <div
      className={`p-3.5 rounded-2xl bg-black/85 border flex flex-col justify-between shadow-lg transition group ${
        isOrb ? 'hover:border-cyan-400' : 'hover:border-purple-400'
      } ${blurMd}`}
      style={{ borderColor: `${recipe.resultPreview.color}60` }}
    >
      <div>
        <div className="w-full h-32 rounded-xl bg-slate-950/80 border border-slate-800/80 overflow-hidden relative mb-2.5 flex items-center justify-center">
          <CachedImage
            cacheKey={isOrb ? `forge_orb_recipe_${recipe.id}` : `forge_die_recipe_${recipe.id}`}
            candidateUrls={candidateUrls}
            alt={recipe.resultPreview.name}
            className={
              isOrb
                ? 'w-full h-full object-contain filter drop-shadow-[0_0_15px_rgba(56,189,248,0.4)] group-hover:scale-105 transition-transform duration-300'
                : 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-300'
            }
          />
          <span
            className="absolute top-1.5 right-1.5 text-[9px] px-2 py-0.5 rounded-full font-serif font-bold border bg-black/80"
            style={{
              borderColor: recipe.resultPreview.color,
              color: recipe.resultPreview.color,
            }}
          >
            {isOrb && orbElement && previewEffects
              ? `${orbElement} • ${previewEffects.statSummary}`
              : recipe.resultPreview.details}
          </span>
        </div>

        <h5
          className={`font-serif font-bold text-xs sm:text-sm text-slate-100 transition truncate mb-1 ${
            isOrb ? 'group-hover:text-cyan-300' : 'group-hover:text-amber-300'
          }`}
        >
          {recipe.resultPreview.name}
        </h5>

        {isOrb && previewOrb && previewEffects ? (
          <>
            <p
              style={{ fontSize: `${descFontSize}px` }}
              className="text-[11px] text-cyan-300 font-sans leading-snug mb-1.5"
            >
              {previewEffects.fullDescription}
            </p>
            <OrbEffectBadges orb={previewOrb} compact className="mb-2" />
          </>
        ) : (
          <p
            style={{ fontSize: `${descFontSize}px` }}
            className="text-[11px] text-slate-300 font-sans leading-snug mb-2"
          >
            {recipe.description}
          </p>
        )}

        <div className="flex items-center justify-between bg-black/70 px-2.5 py-1 rounded-xl border border-slate-800 mb-2 text-[10.5px]">
          <span className="text-slate-400 font-serif">Tasa de Éxito:</span>
          <span
            className={`font-mono font-bold ${
              effectiveRate >= 100
                ? 'text-yellow-400'
                : effectiveRate >= 80
                ? 'text-emerald-400'
                : 'text-amber-300'
            }`}
          >
            {isGuaranteed ? '100% GARANTIZADO' : `${effectiveRate}%`}
          </span>
        </div>

        <div className="bg-black/80 rounded-xl p-2 border border-slate-800 space-y-1 mb-2">
          <span className="text-[9.5px] font-serif font-bold text-slate-400 block mb-0.5">
            Requisitos:
          </span>
          {recipe.requiredMaterials.map((req) => {
            const matInfo = FORGE_MATERIALS[req.materialId];
            const currentOwned = forgeInventory[req.materialId] || 0;
            const hasEnough = currentOwned >= req.amount;
            return (
              <div
                key={req.materialId}
                className={`flex items-center justify-between text-[10px] ${
                  hasEnough ? 'text-slate-300' : 'text-rose-400 font-bold'
                }`}
              >
                <span>
                  {matInfo?.icon} {matInfo?.name.split(' ')[0]}
                </span>
                <span className="font-mono">
                  {currentOwned} / {req.amount}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
        <span className="text-[10px] font-serif text-slate-400">
          {canCraft
            ? isOrb
              ? 'Listo para cristalizar'
              : 'Listo para forjar'
            : 'Faltan materiales'}
        </span>
        <button
          type="button"
          disabled={!canCraft}
          onClick={() => {
            if (canCraft) onCraft(recipe);
          }}
          className={`py-1.5 px-4 rounded-full font-serif font-bold text-xs tracking-wider border shadow transition transform active:scale-95 ${
            canCraft
              ? isOrb
                ? 'bg-slate-900 hover:bg-slate-800 text-cyan-200 border-cyan-500/50 cursor-pointer'
                : 'bg-slate-900 hover:bg-slate-800 text-purple-200 border-purple-500/50 cursor-pointer'
              : 'bg-black/50 text-slate-600 border-slate-800 cursor-not-allowed'
          }`}
        >
          {isOrb ? 'Cristalizar' : 'Forjar'}
        </button>
      </div>
    </div>
  );
});

export const ForgeResultModal = React.memo(function ForgeResultModal({
  result,
  isAtMaxMastery,
  blurMd,
  onClose,
}: {
  result: ForgeResultData;
  isAtMaxMastery: boolean;
  blurMd: string;
  onClose: () => void;
}) {
  return (
    <div
      className={`fixed inset-0 bg-black/90 z-[195] overflow-y-auto touch-pan-y p-4 flex flex-col items-center justify-center ${blurMd} animate-fadeIn [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden`}
      onClick={onClose}
    >
      <div
        className="m-auto max-w-sm w-full bg-black/95 border-2 rounded-3xl p-5 sm:p-6 shadow-[0_0_60px_rgba(0,0,0,0.95)] text-center flex flex-col items-center max-h-[92dvh] overflow-y-auto touch-pan-y pointer-events-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        style={{
          borderColor: result.color,
          boxShadow: `0 0 50px ${result.color}50`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="w-full h-40 sm:h-44 rounded-2xl border-2 overflow-hidden relative mb-3 shadow-[0_0_35px_rgba(0,0,0,0.9)] flex items-center justify-center bg-black/90"
          style={{
            borderColor: result.color,
            boxShadow: `0 0 30px ${result.color}60`,
          }}
        >
          {result.success ? (
            result.itemType === 'DIE' ? (
              <CachedImage
                cacheKey={getDieImageCacheKey(result.itemName, result.itemId, result.itemRarity)}
                candidateUrls={getDieImageCandidateUrls(
                  result.itemName,
                  result.itemId,
                  result.itemRarity
                )}
                alt={result.itemName}
                className="w-full h-full object-contain filter drop-shadow-[0_0_20px_rgba(255,255,255,0.3)] transform scale-105"
              />
            ) : (
              <CachedImage
                cacheKey={`forge_res_orb_${result.itemId || result.itemName}`}
                candidateUrls={getOrbAllCandidateUrls(
                  result.itemName,
                  result.itemElement || 'Oscuro',
                  result.itemTemplateId || result.itemId
                )}
                alt={result.itemName}
                className="w-full h-full object-contain filter drop-shadow-[0_0_20px_rgba(168,85,247,0.4)] transform scale-105"
              />
            )
          ) : (
            <div className="relative w-full h-full flex items-center justify-center">
              <CachedImage
                cacheKey={`forge_fail_${result.itemType}`}
                candidateUrls={getForgeFailImageUrls(result.itemType === 'ORB' ? 'ORB' : 'DIE')}
                alt={result.title}
                className="w-full h-full object-contain filter drop-shadow-[0_0_25px_rgba(239,68,68,0.7)]"
              />
              <span className="text-5xl absolute -z-10 animate-bounce">{result.icon}</span>
            </div>
          )}
        </div>

        <span
          className="text-[10px] font-mono uppercase tracking-widest font-bold px-3 py-0.5 rounded-full mb-1 border"
          style={{
            color: result.color,
            backgroundColor: `${result.color}15`,
            borderColor: `${result.color}40`,
          }}
        >
          {result.success ? 'RANGO DE ARTÍFICE' : 'INESTABILIDAD MATERIAL'}
        </span>

        <h3
          className="text-lg sm:text-xl font-black font-serif tracking-widest mb-1 leading-tight"
          style={{ color: result.color }}
        >
          {result.title}
        </h3>

        <div className="w-full bg-slate-950/90 p-3.5 rounded-2xl border border-slate-800 mb-3 text-center flex flex-col gap-1 shadow-inner">
          <span className="font-serif font-black text-sm text-slate-100">{result.itemName}</span>
          <span className="text-[11px] text-slate-400 font-sans leading-tight">
            {result.itemDetails}
          </span>
          <p className="text-[10px] text-slate-300 font-serif italic mt-1 border-t border-slate-800/80 pt-1.5">
            «{result.message}»
          </p>
        </div>

        <div className="w-full bg-purple-950/40 border border-purple-500/40 rounded-xl p-2 mb-4 flex items-center justify-between text-xs font-serif font-bold text-purple-200">
          <span>Experiencia de Maestría:</span>
          <span className="text-amber-300 font-mono">
            {result.expGained <= 0
              ? `NIVEL MÁXIMO (${MAX_FORGE_MASTERY_LEVEL}/${MAX_FORGE_MASTERY_LEVEL})`
              : isAtMaxMastery
              ? `+${result.expGained} EXP • ¡NIVEL MÁXIMO!`
              : `+${result.expGained} EXP`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            gameAudio.playCrispClick();
          }}
          className="w-full py-2.5 px-6 rounded-full font-serif font-black text-xs sm:text-sm tracking-wider uppercase transition transform active:scale-95 shadow-xl border cursor-pointer text-black"
          style={{
            backgroundColor: result.color,
            borderColor: '#ffffff',
            boxShadow: `0 0 20px ${result.color}80`,
          }}
        >
          {result.success ? 'RECOGER ARTÍCULO' : 'CONTINUAR'}
        </button>
      </div>
    </div>
  );
});
