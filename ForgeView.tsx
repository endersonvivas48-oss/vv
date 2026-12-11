import React, { useState, useRef, useMemo, useCallback } from 'react';
import { gameAudio, isAndroidDevice, useCompactViewport } from './utils';
import { useStableCallback } from './useStableCallback';
import { FORGE_MATERIALS, FORGE_RECIPES, ForgeMaterial, ForgeRecipe } from './forgeSystemData';
import { DieData, Orb, DieRarity } from './types';
import { createDieInstance, createOrbInstance } from './itemIdUtils';
import { getForgeMaterialImageUrls } from './forgeImageMap';
import { CachedImage } from './CachedImage';
import { getOrbGameplayEffects } from './orbEffectsDisplay';
import {
  ESCAPE_PRIORITY,
  MenuScreenShell,
  MenuHeader,
  MenuIconRail,
  MenuFooterInfoPanel,
  MenuSectionOverlay,
  useEscapeLayer,
} from './MenuShell';
import { MAIN_RAW as MAIN_RAW_BASE, MAIN_CDN as MAIN_CDN_BASE } from './assetSources';
import {
  ForgeCatalystSelector,
  ForgeRecipeCard,
  ForgeResultData,
  ForgeResultModal,
  MAX_FORGE_MASTERY_LEVEL,
  resolveOrbRecipeElement,
} from './ForgeSubcomponents';

export type { ForgeResultData } from './ForgeSubcomponents';

export interface ForgeViewProps {
  setPlayerDeck: React.Dispatch<React.SetStateAction<DieData[]>>;
  setOrbBank: React.Dispatch<React.SetStateAction<Orb[]>>;
  forgeInventory: Record<string, number>;
  setForgeInventory: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  forgeMasteryLevel: number;
  setForgeMasteryLevel: React.Dispatch<React.SetStateAction<number>>;
  forgeMasteryExp: number;
  setForgeMasteryExp: React.Dispatch<React.SetStateAction<number>>;
  forgeTotalAttempts: number;
  setForgeTotalAttempts: React.Dispatch<React.SetStateAction<number>>;
  forgeTotalSuccesses: number;
  setForgeTotalSuccesses: React.Dispatch<React.SetStateAction<number>>;
  onClose: () => void;
  activeCampaignIndex: number;
  nextCampaignRandom?: (campIdx?: number) => number;
  triggerNotification?: (text: string, color?: string) => void;
  RARIDADES: Record<string, DieRarity>;
  descFontSize?: number;
  isEscapeBlocked?: boolean;
  FullscreenForgeBackground: React.FC<{ className?: string }>;
}

const DIE_RECIPES = FORGE_RECIPES.filter((r) => r.type === 'DIE');
const ORB_RECIPES = FORGE_RECIPES.filter((r) => r.type === 'ORB');
const ALL_FORGE_MATERIALS = Object.values(FORGE_MATERIALS);

const FORGE_BACK_PROPS = {
  glowRgba: 'rgba(168, 85, 247, 0.55)',
  insetGlowRgba: 'rgba(168, 85, 247, 0.35)',
  hoverTextClass: 'group-hover:text-purple-300',
};

const FORGE_ICON_CANDIDATES = {
  RECETAS_DADOS: [
    `${MAIN_CDN_BASE}/icono_forja_dados.webp`,
    `${MAIN_RAW_BASE}/icono_forja_dados.webp`,
  ],
  RECETAS_ORBES: [
    `${MAIN_CDN_BASE}/icono_forja_orbes.webp`,
    `${MAIN_RAW_BASE}/icono_forja_orbes.webp`,
  ],
  INVENTARIO: [
    `${MAIN_CDN_BASE}/icono_forja_materiales.webp`,
    `${MAIN_RAW_BASE}/icono_forja_materiales.webp`,
  ],
};

export const ForgeView: React.FC<ForgeViewProps> = ({
  setPlayerDeck,
  setOrbBank,
  forgeInventory,
  setForgeInventory,
  forgeMasteryLevel,
  setForgeMasteryLevel,
  forgeMasteryExp,
  setForgeMasteryExp,
  forgeTotalAttempts,
  setForgeTotalAttempts,
  forgeTotalSuccesses,
  setForgeTotalSuccesses,
  onClose,
  activeCampaignIndex,
  nextCampaignRandom,
  triggerNotification,
  RARIDADES,
  descFontSize = 12,
  isEscapeBlocked = false,
  FullscreenForgeBackground,
}) => {
  const [forgeTab, setForgeTab] = useState<'RECETAS_DADOS' | 'RECETAS_ORBES' | 'INVENTARIO'>(
    'RECETAS_DADOS'
  );
  const [isSectionModalOpen, setIsSectionModalOpen] = useState<boolean>(false);
  const isSectionModalOpenRef = useRef<boolean>(false);
  isSectionModalOpenRef.current = isSectionModalOpen;
  const isCompact = useCompactViewport(460, 640);
  const isAndroid = isAndroidDevice();
  const blurMd = isAndroid ? '' : 'backdrop-blur-md';
  const [selectedForgeCatalyst, setSelectedForgeCatalyst] = useState<string | null>(null);
  const selectedForgeCatalystRef = useRef<string | null>(selectedForgeCatalyst);
  selectedForgeCatalystRef.current = selectedForgeCatalyst;
  const [forgeResultModal, setForgeResultModal] = useState<ForgeResultData | null>(null);
  const forgeResultModalRef = useRef<ForgeResultData | null>(forgeResultModal);
  forgeResultModalRef.current = forgeResultModal;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEscapeLayer({
    enabled: !isEscapeBlocked && Boolean(forgeResultModal),
    priority: ESCAPE_PRIORITY.SCREEN_SUB_OVERLAY + 2,
    onEscape: (_e, control) => {
      control.consume();
      gameAudio.playCrispClick();
      forgeResultModalRef.current = null;
      setForgeResultModal(null);
    },
  });

  useEscapeLayer({
    enabled: !isEscapeBlocked && isSectionModalOpen,
    priority: ESCAPE_PRIORITY.SCREEN_SUB_OVERLAY,
    onEscape: (_e, control) => {
      control.consume();
      gameAudio.playCrispClick();
      isSectionModalOpenRef.current = false;
      setIsSectionModalOpen(false);
    },
  });

  useEscapeLayer({
    enabled: !isEscapeBlocked,
    priority: ESCAPE_PRIORITY.SCREEN,
    onEscape: (_e, control) => {
      control.consume();
      gameAudio.playCrispClick();
      onCloseRef.current();
    },
  });

  const forgeInventoryRef = useRef<Record<string, number>>(forgeInventory);
  forgeInventoryRef.current = forgeInventory;
  const forgeMasteryLevelRef = useRef<number>(forgeMasteryLevel);
  forgeMasteryLevelRef.current = forgeMasteryLevel;
  const forgeMasteryExpRef = useRef<number>(forgeMasteryExp);
  forgeMasteryExpRef.current = forgeMasteryExp;

  const openForgeResultModal = useCallback((data: ForgeResultData) => {
    forgeResultModalRef.current = data;
    setForgeResultModal(data);
  }, []);

  const closeForgeResultModal = useCallback(() => {
    forgeResultModalRef.current = null;
    setForgeResultModal(null);
  }, []);

  const activeCatalyst = selectedForgeCatalyst ? FORGE_MATERIALS[selectedForgeCatalyst] : null;
  const isAtMaxMastery = forgeMasteryLevel >= MAX_FORGE_MASTERY_LEVEL;
  const currentLevelExpCap = Math.min(MAX_FORGE_MASTERY_LEVEL, forgeMasteryLevel) * 100;
  const displayedMasteryExp = isAtMaxMastery
    ? currentLevelExpCap
    : Math.min(forgeMasteryExp, currentLevelExpCap);

  const resolveForgeAttempt = (
    recipe: ForgeRecipe
  ): {
    aborted: boolean;
    isSuccess: boolean;
    expGained: number;
    didLevelUpMastery: boolean;
    newMasteryLevel: number;
    catalystConsumed: boolean;
    catalystSnapshot: ForgeMaterial | null;
    isGuaranteed: boolean;
  } => {
    if (forgeResultModalRef.current) {
      return {
        aborted: true,
        isSuccess: false,
        expGained: 0,
        didLevelUpMastery: false,
        newMasteryLevel: forgeMasteryLevelRef.current,
        catalystConsumed: false,
        catalystSnapshot: null,
        isGuaranteed: false,
      };
    }

    const liveInventory = forgeInventoryRef.current;
    const hasEnoughMaterials = recipe.requiredMaterials.every(
      (req) => (liveInventory[req.materialId] || 0) >= req.amount
    );
    if (!hasEnoughMaterials) {
      gameAudio.playErrorBuzz();
      return {
        aborted: true,
        isSuccess: false,
        expGained: 0,
        didLevelUpMastery: false,
        newMasteryLevel: forgeMasteryLevelRef.current,
        catalystConsumed: false,
        catalystSnapshot: null,
        isGuaranteed: false,
      };
    }

    const activeCatId = selectedForgeCatalystRef.current;
    const rawCatalystSnapshot =
      activeCatId && (liveInventory[activeCatId] || 0) > 0
        ? FORGE_MATERIALS[activeCatId] || null
        : null;
    const catalystSnapshot =
      recipe.type === 'ORB' && rawCatalystSnapshot?.bonusSlots ? null : rawCatalystSnapshot;

    const liveLevel = forgeMasteryLevelRef.current;
    const liveExp = forgeMasteryExpRef.current;
    const masteryBonus = (liveLevel - 1) * 5;
    const isGuaranteed = Boolean(catalystSnapshot?.guaranteesSuccess);
    const effectiveRate = isGuaranteed ? 100 : Math.min(100, recipe.baseSuccessRate + masteryBonus);

    const roll = (nextCampaignRandom ? nextCampaignRandom(activeCampaignIndex) : Math.random()) * 100;
    const isSuccess = roll < effectiveRate;

    const consumeCatalyst = Boolean(
      catalystSnapshot &&
        (isSuccess || catalystSnapshot.guaranteesSuccess) &&
        (liveInventory[catalystSnapshot.id] || 0) > 0
    );

    const applyInventoryDeduction = (inv: Record<string, number>) => {
      const next = { ...inv };
      recipe.requiredMaterials.forEach((req) => {
        next[req.materialId] = Math.max(0, (next[req.materialId] || 0) - req.amount);
      });
      if (consumeCatalyst && catalystSnapshot && (next[catalystSnapshot.id] || 0) > 0) {
        next[catalystSnapshot.id] = Math.max(0, next[catalystSnapshot.id] - 1);
      }
      return next;
    };

    const nextLiveInventory = applyInventoryDeduction(liveInventory);
    forgeInventoryRef.current = nextLiveInventory;
    if (consumeCatalyst && catalystSnapshot && (nextLiveInventory[catalystSnapshot.id] || 0) <= 0) {
      selectedForgeCatalystRef.current = null;
      setSelectedForgeCatalyst((curr) => (curr === catalystSnapshot.id ? null : curr));
    }

    setForgeInventory((prev) => applyInventoryDeduction(prev));
    setForgeTotalAttempts((prev) => prev + 1);

    const rawExpGain = isSuccess ? 15 : 5;
    const liveCap = Math.min(MAX_FORGE_MASTERY_LEVEL, liveLevel) * 100;
    const clampedCurrentExp = Math.min(liveExp, liveCap);
    let expGained: number;
    let didLevelUpMastery = false;
    let newMasteryLevel = liveLevel;

    if (liveLevel >= MAX_FORGE_MASTERY_LEVEL) {
      expGained = 0;
      forgeMasteryExpRef.current = liveCap;
      setForgeMasteryExp(liveCap);
    } else {
      expGained = rawExpGain;
      const nextExpTotal = clampedCurrentExp + rawExpGain;
      didLevelUpMastery = nextExpTotal >= liveCap;

      if (didLevelUpMastery) {
        const nextLevel = Math.min(MAX_FORGE_MASTERY_LEVEL, liveLevel + 1);
        newMasteryLevel = nextLevel;
        const overflowExp = nextExpTotal - liveCap;
        const nextCap = nextLevel * 100;
        const clampedOverflow =
          nextLevel >= MAX_FORGE_MASTERY_LEVEL ? nextCap : Math.min(nextCap, overflowExp);

        forgeMasteryLevelRef.current = nextLevel;
        forgeMasteryExpRef.current = clampedOverflow;

        setForgeMasteryLevel((prevLvl) => Math.min(MAX_FORGE_MASTERY_LEVEL, prevLvl + 1));
        setForgeMasteryExp(() => clampedOverflow);
        gameAudio.playLevelUpStinger();
      } else {
        forgeMasteryExpRef.current = nextExpTotal;
        setForgeMasteryExp((prevExp) => {
          const currentCap = Math.min(MAX_FORGE_MASTERY_LEVEL, forgeMasteryLevelRef.current) * 100;
          return Math.min(currentCap, Math.min(prevExp, currentCap) + rawExpGain);
        });
      }
    }

    return {
      aborted: false,
      isSuccess,
      expGained,
      didLevelUpMastery,
      newMasteryLevel,
      catalystConsumed: consumeCatalyst,
      catalystSnapshot,
      isGuaranteed,
    };
  };

  const handleCraftRecipe = useStableCallback((recipe: ForgeRecipe) => {
    const {
      aborted,
      isSuccess,
      expGained,
      didLevelUpMastery,
      newMasteryLevel,
      catalystSnapshot,
      isGuaranteed: resolvedGuaranteed,
    } = resolveForgeAttempt(recipe);
    if (aborted) return;

    const masteryLevelUpSuffix = didLevelUpMastery
      ? newMasteryLevel >= MAX_FORGE_MASTERY_LEVEL
        ? ` ¡MAESTRÍA MÁXIMA Nv.${newMasteryLevel}/${MAX_FORGE_MASTERY_LEVEL}!`
        : ` ¡Subiste a Maestría Nv.${newMasteryLevel} (+5% éxito)!`
      : '';

    const isOrb = recipe.type === 'ORB';
    const orbElement = isOrb ? resolveOrbRecipeElement(recipe) : undefined;

    if (isSuccess) {
      setForgeTotalSuccesses((prev) => prev + 1);
      const bonusHpFromCat = catalystSnapshot?.bonusHp || 0;
      const bonusAtkFromCat = catalystSnapshot?.bonusAtk || 0;

      if (isOrb && orbElement) {
        const baseHp =
          recipe.orbStats?.bonusHp ?? (recipe.id === 'recipe_orb_escudo_titan' ? 6 : 3);
        const baseAtk =
          recipe.orbStats?.bonusAtk ?? (recipe.id === 'recipe_orb_vampirico' ? 2 : 1);
        const catalystEffectParts = [
          bonusHpFromCat > 0 ? `+${bonusHpFromCat} HP` : '',
          bonusAtkFromCat > 0 ? `+${bonusAtkFromCat} ATK` : '',
        ].filter(Boolean);
        const updatedEffect =
          catalystEffectParts.length > 0
            ? `${recipe.resultPreview.details} (${catalystEffectParts.join(' / ')} Catalizador)`
            : recipe.resultPreview.details;

        const newOrb: Orb = createOrbInstance(
          {
            id: recipe.id,
            templateId: recipe.id,
            name:
              recipe.resultPreview.name +
              (catalystSnapshot ? ` [${catalystSnapshot.name.split(' ')[0]}]` : ''),
            element: orbElement,
            effect: updatedEffect,
            price: recipe.orbStats?.price ?? 250,
            bonusHp: baseHp + bonusHpFromCat,
            bonusAtk: baseAtk + bonusAtkFromCat,
          },
          'o_forge',
          recipe.id
        );
        setOrbBank((prev) => [...prev, newOrb]);
        gameAudio.playVictoryFanfare();
        const forgedEffects = getOrbGameplayEffects(newOrb);
        openForgeResultModal({
          success: true,
          title: resolvedGuaranteed
            ? '¡CRISTALIZACIÓN ASTRAL GARANTIZADA!'
            : '¡CRISTALIZACIÓN EXITOSA!',
          itemName: newOrb.name,
          itemDetails: forgedEffects.fullDescription,
          color: recipe.resultPreview.color,
          icon: '🔮',
          expGained,
          message: catalystSnapshot
            ? catalystSnapshot.guaranteesSuccess
              ? `¡El catalizador ${catalystSnapshot.name} garantizó la cristalización a la perfección!`
              : bonusHpFromCat > 0 || bonusAtkFromCat > 0
              ? `¡El catalizador ${catalystSnapshot.name} potenció las estadísticas del orbe!`
              : '¡La energía elemental ha sido canalizada y cristalizada en la esfera!'
            : '¡La energía elemental ha sido canalizada y cristalizada en la esfera!',
          itemType: 'ORB',
          itemId: newOrb.id,
          itemTemplateId: newOrb.templateId,
          itemElement: newOrb.element,
        });
        triggerNotification?.(
          `¡CRISTALIZACIÓN EXITOSA! Has creado: ${newOrb.name}.${masteryLevelUpSuffix}`,
          didLevelUpMastery ? '#fbbf24' : recipe.resultPreview.color
        );
      } else {
        const bonusSlotsFromCat = catalystSnapshot?.bonusSlots || 0;
        const forgedRarity =
          recipe.id === 'recipe_die_legendary'
            ? RARIDADES.LEGENDARIO
            : recipe.id === 'recipe_die_epic'
            ? RARIDADES.EPICO
            : RARIDADES.RARO;
        const forgedLevel =
          recipe.id === 'recipe_die_legendary' ? 4 : recipe.id === 'recipe_die_epic' ? 3 : 2;
        const forgedBaseSlots = forgedRarity.slots + 1;
        const newDie: DieData = createDieInstance(
          {
            name:
              recipe.resultPreview.name +
              (catalystSnapshot ? ` [${catalystSnapshot.name.split(' ')[0]}]` : ''),
            rarity: {
              ...forgedRarity,
              slots: forgedBaseSlots + bonusSlotsFromCat,
            },
            level: forgedLevel,
            attachedOrbs: [],
            enMazo: false,
            bonusHp: bonusHpFromCat,
            bonusAtk: bonusAtkFromCat,
          },
          'd_forge'
        );
        setPlayerDeck((prev) => [...prev, newDie]);
        gameAudio.playVictoryFanfare();
        openForgeResultModal({
          success: true,
          title: resolvedGuaranteed ? '¡FORJA ASTRAL GARANTIZADA!' : '¡FORJA EXITOSA!',
          itemName: newDie.name,
          itemDetails: `${recipe.resultPreview.details}${
            bonusSlotsFromCat ? ' • +1 Ranura Extra' : ''
          }${bonusHpFromCat ? ` • +${bonusHpFromCat} HP` : ''}${
            bonusAtkFromCat ? ` • +${bonusAtkFromCat} ATK` : ''
          }`,
          color: recipe.resultPreview.color,
          icon: '🎲',
          expGained,
          message: catalystSnapshot
            ? catalystSnapshot.guaranteesSuccess
              ? `¡El catalizador ${catalystSnapshot.name} garantizó la forja a la perfección!`
              : `¡El catalizador ${catalystSnapshot.name} imbuyó el dado con poder adicional!`
            : '¡La aleación mágica se ha consolidado a la perfección en el yunque!',
          itemType: 'DIE',
          itemId: newDie.id,
          itemRarity: forgedRarity.name,
        });
        triggerNotification?.(
          `¡ÉXITO EN LA FORJA! Has creado: ${newDie.name}.${masteryLevelUpSuffix}`,
          didLevelUpMastery ? '#fbbf24' : recipe.resultPreview.color
        );
      }
      return;
    }

    gameAudio.playErrorBuzz();
    const preservedCatalystNote = catalystSnapshot
      ? ` Tu catalizador ${catalystSnapshot.name} fue preservado.`
      : '';

    if (isOrb) {
      openForgeResultModal({
        success: false,
        title: '¡FALLO AL CRISTALIZAR!',
        itemName: recipe.resultPreview.name,
        itemDetails: 'Los materiales base no pudieron contener la resonancia astral',
        color: '#ef4444',
        icon: '💥',
        expGained,
        message: `La energía cósmica colapsó antes de solidificar.${preservedCatalystNote}${
          expGained > 0 ? ' Has ganado Experiencia de Maestría.' : ''
        }${masteryLevelUpSuffix}`,
        itemType: 'ORB',
        itemId: recipe.id,
        itemTemplateId: recipe.id,
        itemElement: orbElement,
      });
      triggerNotification?.(
        expGained > 0
          ? `¡FALLO AL CRISTALIZAR! La energía astral colapsó.${preservedCatalystNote} Ganaste +${expGained} EXP de Maestría.${masteryLevelUpSuffix}`
          : `¡FALLO AL CRISTALIZAR! La energía astral colapsó.${preservedCatalystNote}`,
        didLevelUpMastery ? '#fbbf24' : '#ef4444'
      );
    } else {
      openForgeResultModal({
        success: false,
        title: '¡FALLO EN LA FORJA!',
        itemName: recipe.resultPreview.name,
        itemDetails: 'Los materiales base se disiparon durante el proceso',
        color: '#ef4444',
        icon: '💥',
        expGained,
        message: `La aleación se desestabilizó y colapsó.${preservedCatalystNote}${
          expGained > 0 ? ' Has ganado Experiencia de Maestría.' : ''
        }${masteryLevelUpSuffix}`,
        itemType: 'DIE',
        itemId: recipe.id,
      });
      triggerNotification?.(
        expGained > 0
          ? `¡FALLO EN LA FORJA! La aleación se desestabilizó.${preservedCatalystNote} Ganaste +${expGained} EXP de Maestría.${masteryLevelUpSuffix}`
          : `¡FALLO EN LA FORJA! La aleación se desestabilizó.${preservedCatalystNote}`,
        didLevelUpMastery ? '#fbbf24' : '#ef4444'
      );
    }
  });

  const totalMaterialsCount = useMemo(
    () =>
      Object.values(forgeInventory).reduce<number>((acc, qty) => acc + (Number(qty) || 0), 0),
    [forgeInventory]
  );

  const forgeSections = useMemo(
    () => [
      {
        id: 'RECETAS_DADOS' as const,
        title: 'FORJAR DADOS',
        sub: 'Yunque de Aleaciones Élite',
        color: '#c084fc',
        badge: `${DIE_RECIPES.length} Recetas de Dados`,
        desc: 'Forja dados Raros, Épicos y Legendarios combinando minerales rúnicos y catalizadores astrales.',
        iconCandidates: FORGE_ICON_CANDIDATES.RECETAS_DADOS,
      },
      {
        id: 'RECETAS_ORBES' as const,
        title: 'CRISTALIZAR ORBES',
        sub: 'Alquimia Elemental',
        color: '#38bdf8',
        badge: `${ORB_RECIPES.length} Recetas de Orbes`,
        desc: 'Sintetiza orbes mágicos de alta potencia canalizando esencias puras y catalizadores en la fragua.',
        iconCandidates: FORGE_ICON_CANDIDATES.RECETAS_ORBES,
      },
      {
        id: 'INVENTARIO' as const,
        title: 'MATERIALES',
        sub: 'Alforja y Maestría del Herrero',
        color: '#f59e0b',
        badge: `${totalMaterialsCount} Materiales • Nv. ${forgeMasteryLevel}${
          isAtMaxMastery ? ' (MÁX)' : ''
        }`,
        desc: 'Consulta tu alforja de minerales, catalizadores astrales y tu progreso de Maestría en la Gran Fragua.',
        iconCandidates: FORGE_ICON_CANDIDATES.INVENTARIO,
      },
    ],
    [totalMaterialsCount, forgeMasteryLevel, isAtMaxMastery]
  );

  const selectedSec = forgeSections.find((s) => s.id === forgeTab) || forgeSections[0];

  const openSectionModal = (tabId: typeof forgeTab) => {
    if (isSectionModalOpenRef.current) return;
    isSectionModalOpenRef.current = true;
    gameAudio.playConfirmSelect();
    if (
      tabId === 'RECETAS_ORBES' &&
      selectedForgeCatalystRef.current &&
      FORGE_MATERIALS[selectedForgeCatalystRef.current]?.bonusSlots
    ) {
      selectedForgeCatalystRef.current = null;
      setSelectedForgeCatalyst(null);
    }
    setForgeTab(tabId);
    setIsSectionModalOpen(true);
  };

  const closeSectionModal = () => {
    isSectionModalOpenRef.current = false;
    setIsSectionModalOpen(false);
  };

  const activeRecipeList =
    forgeTab === 'RECETAS_DADOS' ? DIE_RECIPES : forgeTab === 'RECETAS_ORBES' ? ORB_RECIPES : [];

  return (
    <MenuScreenShell
      positioning="absolute"
      zIndexClass="z-20"
      background={<FullscreenForgeBackground />}
    >
      {!isSectionModalOpen && (
        <>
          <MenuHeader
            eyebrow="GRAN FRAGUA DE DADOS Y ORBES"
            eyebrowColorClass="text-purple-300"
            eyebrowExtra={
              activeCampaignIndex === 3 ? (
                <span className="text-[8.5px] px-1.5 py-0.2 rounded-full bg-rose-500 text-white font-mono font-bold animate-pulse">
                  CAMPAÑA 4
                </span>
              ) : undefined
            }
            boxBorderClass="border-purple-500/50"
            title={selectedSec.title}
            titleColor={selectedSec.color}
            onBack={onClose}
            backButtonProps={FORGE_BACK_PROPS}
          />

          <MenuIconRail
            items={forgeSections.map((sec) => ({
              id: sec.id,
              title: sec.title,
              color: sec.color,
              cacheKey: `forge_sec_icon_${sec.id}`,
              candidateUrls: sec.iconCandidates,
            }))}
            activeId={forgeTab}
            isCompact={isCompact}
            variant="luminous"
            desktopSizeStyle={{ width: 'clamp(50px, 13vh, 78px)', height: 'clamp(50px, 13vh, 78px)' }}
            gapClassName="gap-3.5 sm:gap-5"
            onSelect={(id, e) => {
              const secId = id as typeof forgeTab;
              if (forgeTab === secId || e.detail >= 2) {
                openSectionModal(secId);
              } else {
                setForgeTab(secId);
                gameAudio.playCrispClick();
              }
            }}
            onHoverSelect={(id) => {
              setForgeTab(id as typeof forgeTab);
              gameAudio.playCrispClick();
            }}
          />

          <MenuFooterInfoPanel
            description={selectedSec.desc}
            badge={selectedSec.badge}
            color={selectedSec.color}
            borderClass="border-purple-500/40 hover:border-purple-400"
            onEnter={() => openSectionModal(selectedSec.id)}
          />
        </>
      )}

      <MenuSectionOverlay
        isOpen={isSectionModalOpen}
        onClose={closeSectionModal}
        contentClassName=""
        header={
          <MenuHeader
            eyebrow="GRAN FRAGUA DE DADOS Y ORBES"
            eyebrowColorClass="text-purple-300"
            boxBorderClass="border-purple-500/50"
            extraClassName="mb-2"
            title={selectedSec.title}
            titleColor={selectedSec.color}
            onBack={closeSectionModal}
            backButtonProps={FORGE_BACK_PROPS}
            stopPropagation
          />
        }
      >
        {(forgeTab === 'RECETAS_DADOS' || forgeTab === 'RECETAS_ORBES') && (
          <>
            <ForgeCatalystSelector
              forgeTab={forgeTab}
              forgeInventory={forgeInventory}
              selectedForgeCatalyst={selectedForgeCatalyst}
              onSelectCatalyst={setSelectedForgeCatalyst}
              blurMd={blurMd}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pb-4">
              {activeRecipeList.map((recipe) => (
                <ForgeRecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  forgeInventory={forgeInventory}
                  forgeMasteryLevel={forgeMasteryLevel}
                  activeCatalyst={activeCatalyst}
                  RARIDADES={RARIDADES}
                  descFontSize={descFontSize}
                  blurMd={blurMd}
                  onCraft={handleCraftRecipe}
                />
              ))}
            </div>
          </>
        )}

        {forgeTab === 'INVENTARIO' && (
          <div className="space-y-4 pb-4">
            <div
              className={`p-3.5 bg-purple-950/60 border border-purple-500/50 rounded-2xl text-xs text-slate-200 leading-relaxed font-sans ${blurMd}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-500/30 pb-2.5 mb-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-serif font-black text-amber-300">
                      Maestría del Herrero: Nivel {forgeMasteryLevel}/{MAX_FORGE_MASTERY_LEVEL}
                    </span>
                    {isAtMaxMastery && (
                      <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-300 font-mono font-bold border border-amber-400/60">
                        NIVEL MÁXIMO
                      </span>
                    )}
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono font-bold border border-emerald-500/40">
                      +{(forgeMasteryLevel - 1) * 5}% Éxito Base
                    </span>
                  </div>
                  <span className="text-[9.5px] text-slate-300 font-sans block mt-0.5">
                    {isAtMaxMastery
                      ? `EXP de Forja: ${currentLevelExpCap} / ${currentLevelExpCap} (NIVEL MÁXIMO ${MAX_FORGE_MASTERY_LEVEL}/${MAX_FORGE_MASTERY_LEVEL})`
                      : `EXP de Forja: ${displayedMasteryExp} / ${currentLevelExpCap}`}{' '}
                    • Forjas: {forgeTotalSuccesses}/{forgeTotalAttempts} exitosas
                    {forgeTotalAttempts > 0
                      ? ` (${Math.round((forgeTotalSuccesses / forgeTotalAttempts) * 100)}%)`
                      : ''}
                  </span>
                </div>
                <div className="w-full sm:w-48 h-2 bg-slate-900/90 rounded-full border border-purple-400/40 overflow-hidden shadow-inner">
                  <div
                    className="h-full bg-gradient-to-r from-purple-500 to-indigo-400 transition-all duration-300 shadow-[0_0_8px_rgba(168,85,247,0.8)]"
                    style={{
                      width: `${
                        isAtMaxMastery
                          ? 100
                          : Math.min(100, (displayedMasteryExp / Math.max(1, currentLevelExpCap)) * 100)
                      }%`,
                    }}
                  />
                </div>
              </div>
              <strong>Sistema de Probabilidades y Maestría de la Forja:</strong>
              <p className="mt-1 text-slate-300 text-[11px]">
                La forja de artefactos de alta rareza no siempre está garantizada: las recetas poseen
                porcentajes base de éxito y fallo. Sin embargo,{' '}
                <strong>cada intento en el yunque otorga Experiencia de Maestría</strong> (+15 en
                acierto, +5 en fallo).
              </p>
              <p className="mt-1 text-amber-300 text-[11px] font-bold">
                Al subir de Nivel de Maestría aumentas permanentemente un +5% la probabilidad de éxito
                en todas tus recetas hasta garantizar el 100% de efectividad en el taller.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {ALL_FORGE_MATERIALS.map((mat) => {
                const matImgUrls = getForgeMaterialImageUrls(mat.id, mat.name);
                return (
                  <div
                    key={mat.id}
                    className={`p-3.5 rounded-2xl bg-black/85 border flex flex-col justify-between shadow-lg ${blurMd}`}
                    style={{ borderColor: `${mat.rarityColor}50` }}
                  >
                    <div>
                      <div className="w-full h-32 rounded-xl bg-slate-950/80 border border-slate-800/80 overflow-hidden relative mb-2.5 flex items-center justify-center">
                        <CachedImage
                          cacheKey={`forge_mat_card_${mat.id}`}
                          candidateUrls={matImgUrls}
                          alt={mat.name}
                          className="w-full h-full object-cover"
                        />
                        <span className="text-3xl absolute inset-0 flex items-center justify-center -z-10">
                          {mat.icon}
                        </span>
                        <span
                          className="absolute top-1.5 right-1.5 text-[9px] px-2 py-0.5 rounded-full font-serif font-bold border bg-black/80"
                          style={{ borderColor: mat.rarityColor, color: mat.rarityColor }}
                        >
                          {mat.category === 'CATALYST' ? 'CATALIZADOR' : mat.category}
                        </span>
                      </div>

                      <h5
                        className="font-serif font-bold text-xs sm:text-sm truncate mb-1"
                        style={{ color: mat.rarityColor }}
                      >
                        {mat.name}
                      </h5>
                      <p
                        style={{ fontSize: `${descFontSize}px` }}
                        className="text-[11px] text-slate-300 font-sans leading-snug mb-2"
                      >
                        {mat.description}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs font-serif font-bold">
                      <span className="text-slate-400">En inventario:</span>
                      <span className="text-amber-300 font-mono">
                        {forgeInventory[mat.id] || 0} unidades
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </MenuSectionOverlay>

      {forgeResultModal && (
        <ForgeResultModal
          result={forgeResultModal}
          isAtMaxMastery={isAtMaxMastery}
          blurMd={blurMd}
          onClose={closeForgeResultModal}
        />
      )}
    </MenuScreenShell>
  );
};

export default ForgeView;
