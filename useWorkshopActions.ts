import { useCallback, useMemo, useRef, useState } from 'react';
import { gameAudio } from './utils';
import { DieData, Orb } from './types';
import type { DeckPreset } from './WorkshopView';
import { useStableCallback } from './useStableCallback';
import { createUniqueOrbId } from './itemIdUtils';

export type WorkshopRarityFilter =
  | 'TODOS'
  | 'CON_RANURAS'
  | 'NORMAL'
  | 'RARO'
  | 'EPICO'
  | 'LEGENDARIO';

export interface UseWorkshopActionsParams {
  playerDeck: DieData[];
  setPlayerDeck: React.Dispatch<React.SetStateAction<DieData[]>>;
  externalPlayerDeckRef?: React.MutableRefObject<DieData[]>;
  orbBank: Orb[];
  setOrbBank: React.Dispatch<React.SetStateAction<Orb[]>>;
  externalOrbBankRef?: React.MutableRefObject<Orb[]>;
  playerLevel: number;
  deckPresets: DeckPreset[];
  onClearActivePreset?: () => void;
  triggerNotification?: (text: string, color?: string) => void;
}

function getRarityWeight(d: DieData): number {
  const rName = d?.rarity?.name || 'Normal';
  if (rName === 'Legendario') return 4;
  if (rName === 'Épico') return 3;
  if (rName === 'Raro') return 2;
  return 1;
}

function filterDiceByRarity(list: DieData[], filter: WorkshopRarityFilter): DieData[] {
  if (filter === 'TODOS') return list;
  if (filter === 'CON_RANURAS') {
    return list.filter((d) => (d?.rarity?.slots || 0) > 0);
  }
  return list.filter((d) => {
    const normalizedName = (d?.rarity?.name || 'Normal')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    return normalizedName === filter;
  });
}

export function useWorkshopActions({
  playerDeck,
  setPlayerDeck,
  externalPlayerDeckRef,
  orbBank,
  setOrbBank,
  externalOrbBankRef,
  playerLevel,
  deckPresets,
  onClearActivePreset,
  triggerNotification,
}: UseWorkshopActionsParams) {
  const [workshopRarityFilter, setWorkshopRarityFilter] =
    useState<WorkshopRarityFilter>('TODOS');
  const [selectedDieId, setSelectedDieId] = useState<string | null>(null);
  const [fusionTargetRarity, setFusionTargetRarity] = useState<
    'RARO' | 'EPICO' | 'LEGENDARIO' | null
  >(null);
  const [selectedFusionDieIds, setSelectedFusionDieIds] = useState<string[]>([]);
  const fusionSubmittingRef = useRef<boolean>(false);

  const selectedDieForOrbs = useMemo(
    () => (selectedDieId ? playerDeck.find((d) => d.id === selectedDieId) ?? null : null),
    [playerDeck, selectedDieId]
  );

  const localPlayerDeckRef = useRef<DieData[]>(playerDeck);
  if (!externalPlayerDeckRef) {
    localPlayerDeckRef.current = playerDeck;
  }
  const activePlayerDeckRef = externalPlayerDeckRef ?? localPlayerDeckRef;

  const localOrbBankRef = useRef<Orb[]>(orbBank);
  if (!externalOrbBankRef) {
    localOrbBankRef.current = orbBank;
  }
  const activeOrbBankRef = externalOrbBankRef ?? localOrbBankRef;
  const recentlyEquippedOrbRefs = useRef<WeakSet<Orb>>(new WeakSet());

  const getPresetNumbersForDie = useStableCallback((dieId: string): number[] =>
    deckPresets
      .map((preset, idx) => (preset.dieIds && preset.dieIds.includes(dieId) ? idx + 1 : null))
      .filter((num): num is number => num !== null)
  );

  const openFusionSelector = useCallback((targetRarity: 'RARO' | 'EPICO' | 'LEGENDARIO') => {
    gameAudio.playConfirmSelect();
    fusionSubmittingRef.current = false;
    setSelectedFusionDieIds([]);
    setFusionTargetRarity(targetRarity);
  }, []);

  const closeFusionSelector = useCallback(() => {
    fusionSubmittingRef.current = false;
    setFusionTargetRarity(null);
    setSelectedFusionDieIds([]);
  }, []);

  const toggleFusionDieSelection = useStableCallback((dieId: string) => {
    setSelectedFusionDieIds((prev) => {
      if (prev.includes(dieId)) {
        gameAudio.playCrispClick();
        return prev.filter((id) => id !== dieId);
      }
      if (prev.length >= 3) {
        gameAudio.playErrorBuzz();
        if (triggerNotification) {
          triggerNotification(
            '⚠️ Ya seleccionaste 3 dados. Desmarca uno para elegir otro.',
            '#f59e0b'
          );
        }
        return prev;
      }
      gameAudio.playCrispClick();
      return [...prev, dieId];
    });
  });

  const activeDice = useMemo(() => playerDeck.filter((d) => d.enMazo), [playerDeck]);
  const reserveDiceList = useMemo(() => playerDeck.filter((d) => !d.enMazo), [playerDeck]);

  const sortedActiveDice = useMemo(
    () =>
      filterDiceByRarity(
        [...activeDice].sort((a, b) => {
          const diffRarity = getRarityWeight(b) - getRarityWeight(a);
          if (diffRarity !== 0) return diffRarity;
          return (b.level || 1) - (a.level || 1) || a.name.localeCompare(b.name);
        }),
        workshopRarityFilter
      ),
    [activeDice, workshopRarityFilter]
  );

  const sortedReserveDice = useMemo(
    () =>
      filterDiceByRarity(
        [...reserveDiceList].sort((a, b) => {
          const diffRarity = getRarityWeight(b) - getRarityWeight(a);
          if (diffRarity !== 0) return diffRarity;
          return (b.level || 1) - (a.level || 1) || a.name.localeCompare(b.name);
        }),
        workshopRarityFilter
      ),
    [reserveDiceList, workshopRarityFilter]
  );

  const toggleDieInDeck = useStableCallback((dieId: string, addToDeck: boolean) => {
    const currentSnapshot = activePlayerDeckRef.current;
    const currentTarget = currentSnapshot.find((d) => d.id === dieId);
    if (!currentTarget || currentTarget.enMazo === addToDeck) {
      return;
    }

    const activeCount = currentSnapshot.filter((d) => d.enMazo).length;
    if (addToDeck && activeCount >= 24) {
      gameAudio.playErrorBuzz();
      if (triggerNotification) {
        triggerNotification(
          '⚠️ ¡Límite de Mazo Alcanzado (24/24)! Desequipa un dado antes de añadir otro.',
          '#f59e0b'
        );
      }
      return;
    }

    const nextDeck = currentSnapshot.map((d) =>
      d.id === dieId ? { ...d, enMazo: addToDeck } : d
    );
    activePlayerDeckRef.current = nextDeck;
    setPlayerDeck(nextDeck);
    if (onClearActivePreset) {
      onClearActivePreset();
    }
    gameAudio.playCrispClick();
  });

  const equipSpecificOrbToDie = useStableCallback(
    (dieId: string, orbRef: Orb, fallbackIdx?: number) => {
      const liveDeck = activePlayerDeckRef.current;
      const liveBank = activeOrbBankRef.current;

      const targetDie = liveDeck.find((d) => d.id === dieId);
      if (!targetDie) return;
      if (targetDie.rarity.slots === 0) {
        if (triggerNotification) {
          triggerNotification('Los dados Normales no tienen ranuras para orbes.', '#ef4444');
        }
        return;
      }
      if (targetDie.attachedOrbs.length >= targetDie.rarity.slots) {
        if (triggerNotification) {
          triggerNotification('Este dado ya tiene todas sus ranuras ocupadas.', '#ef4444');
        }
        return;
      }
      if (targetDie.attachedOrbs.some((o) => o === orbRef)) {
        return;
      }

      const refIdx = liveBank.indexOf(orbRef);
      if (refIdx === -1 && recentlyEquippedOrbRefs.current.has(orbRef)) {
        return;
      }
      const orbIndex =
        refIdx !== -1
          ? refIdx
          : fallbackIdx !== undefined &&
            liveBank[fallbackIdx] &&
            liveBank[fallbackIdx].name === orbRef.name &&
            liveBank[fallbackIdx].id === orbRef.id
          ? fallbackIdx
          : orbRef.id
          ? liveBank.findIndex((o) => o.id === orbRef.id)
          : -1;
      if (orbIndex === -1) {
        return;
      }

      const orbToEquip = liveBank[orbIndex];
      if (targetDie.attachedOrbs.some((o) => o === orbToEquip)) {
        return;
      }
      if (orbToEquip.minHeroLevel && playerLevel < orbToEquip.minHeroLevel) {
        if (triggerNotification) {
          triggerNotification(
            `🔒 Requiere que tu héroe alcance el Nivel ${orbToEquip.minHeroLevel} para poder engarzar el ${orbToEquip.name}.`,
            '#f59e0b'
          );
        }
        gameAudio.playErrorBuzz();
        return;
      }

      const hasIdCollisionOnDie = Boolean(
        orbToEquip.id && targetDie.attachedOrbs.some((o) => o.id === orbToEquip.id)
      );
      const orbForDie: Orb =
        !orbToEquip.id || hasIdCollisionOnDie
          ? {
              ...orbToEquip,
              templateId: orbToEquip.templateId || orbToEquip.id,
              id: createUniqueOrbId('o_eq'),
            }
          : orbToEquip;

      recentlyEquippedOrbRefs.current.add(orbRef);
      recentlyEquippedOrbRefs.current.add(orbToEquip);

      const nextBank = liveBank.filter((_, idx) => idx !== orbIndex);
      const nextDeck = liveDeck.map((d) =>
        d.id === dieId ? { ...d, attachedOrbs: [...d.attachedOrbs, orbForDie] } : d
      );

      activeOrbBankRef.current = nextBank;
      activePlayerDeckRef.current = nextDeck;
      setOrbBank(nextBank);
      setPlayerDeck(nextDeck);
      gameAudio.playConfirmSelect();
    }
  );

  const unequipSpecificOrbFromDie = useStableCallback(
    (dieId: string, orbIndex: number, expectedOrbId?: string, expectedOrbRef?: Orb) => {
      const liveDeck = activePlayerDeckRef.current;
      const liveBank = activeOrbBankRef.current;
      const targetDie = liveDeck.find((d) => d.id === dieId);
      if (!targetDie) return;

      let resolvedIdx = -1;
      if (expectedOrbRef) {
        resolvedIdx = targetDie.attachedOrbs.indexOf(expectedOrbRef);
        if (resolvedIdx === -1) return;
      } else if (expectedOrbId) {
        resolvedIdx =
          targetDie.attachedOrbs[orbIndex]?.id === expectedOrbId
            ? orbIndex
            : targetDie.attachedOrbs.findIndex((o) => o.id === expectedOrbId);
      } else {
        resolvedIdx = orbIndex;
      }
      if (resolvedIdx === -1 || !targetDie.attachedOrbs[resolvedIdx]) return;

      const removedOrb = targetDie.attachedOrbs[resolvedIdx];
      if (expectedOrbId && removedOrb.id !== expectedOrbId) return;

      const hasIdCollisionInBank = Boolean(
        removedOrb.id && liveBank.some((o) => o.id === removedOrb.id)
      );
      const orbToBank: Orb =
        !removedOrb.id || hasIdCollisionInBank
          ? {
              ...removedOrb,
              templateId: removedOrb.templateId || removedOrb.id,
              id: createUniqueOrbId('o_un'),
            }
          : removedOrb;

      recentlyEquippedOrbRefs.current.delete(removedOrb);
      recentlyEquippedOrbRefs.current.delete(orbToBank);

      const nextDeck = liveDeck.map((d) =>
        d.id === dieId
          ? { ...d, attachedOrbs: d.attachedOrbs.filter((_, idx) => idx !== resolvedIdx) }
          : d
      );
      const nextBank = liveBank.includes(orbToBank) ? liveBank : [...liveBank, orbToBank];

      activePlayerDeckRef.current = nextDeck;
      activeOrbBankRef.current = nextBank;
      setPlayerDeck(nextDeck);
      setOrbBank(nextBank);
      gameAudio.playCrispClick();
    }
  );

  return {
    workshopRarityFilter,
    setWorkshopRarityFilter,
    selectedDieId,
    setSelectedDieId,
    selectedDieForOrbs,
    fusionTargetRarity,
    setFusionTargetRarity,
    selectedFusionDieIds,
    setSelectedFusionDieIds,
    fusionSubmittingRef,
    activeDice,
    reserveDiceList,
    sortedActiveDice,
    sortedReserveDice,
    getPresetNumbersForDie,
    openFusionSelector,
    closeFusionSelector,
    toggleFusionDieSelection,
    toggleDieInDeck,
    equipSpecificOrbToDie,
    unequipSpecificOrbFromDie,
  };
}
