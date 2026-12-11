import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { HouseTutorialLesson } from './houseTutorialsData';
import {
  AlleyOpponent,
  GladiatorDuelHandicap,
  TournamentContender,
} from './campaignData';
import {
  BattleCombatStats,
  ColiseumDifficulty,
  FloatingText,
  SpecialHexRune,
  SpellVFX,
  UnitData,
} from './types';
import { EmergentGladiatorBark } from './useCombatResolution';
import { StoryEncounterCombatContext } from './storyModeTypes';
import { useBattleFeedbackActions } from './BattleFeedbackContext';
import type { CombatLogEntry, CombatLogSegment } from './BattleFeedbackContext';
import {
  CombatTransientFxStore,
  useCombatTransientFxActions,
} from './CombatTransientFxContext';
import {
  CombatStateRefs,
  TutorialCompletionModalData,
  useCombatStateBridge,
} from './CombatStateContext';
import {
  CombatPhaseEvent,
  CombatTurnPhase,
  transitionCombatTurnPhase,
} from './combatStateMachine';

export interface CombatActionsContextValue extends CombatStateRefs {
  setTutorialCompletionModal: React.Dispatch<
    React.SetStateAction<TutorialCompletionModalData | null>
  >;
  setActiveHouseTutorial: React.Dispatch<React.SetStateAction<HouseTutorialLesson | null>>;
  setTutorialCurrentStep: React.Dispatch<React.SetStateAction<number>>;
  dispatchCombatPhase: (event: CombatPhaseEvent) => CombatTurnPhase;
  setCombatLock: (locked: boolean) => void;
  setUnits: React.Dispatch<React.SetStateAction<UnitData[]>>;
  updateUnitsSync: (updater: UnitData[] | ((prev: UnitData[]) => UnitData[])) => UnitData[];
  setFichas: React.Dispatch<
    React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  setMana: React.Dispatch<React.SetStateAction<{ J1: number; J2: number }>>;
  updateManaSync: (
    updater:
      | { J1: number; J2: number }
      | ((prev: { J1: number; J2: number }) => { J1: number; J2: number })
  ) => { J1: number; J2: number };
  setJugadorActivo: React.Dispatch<React.SetStateAction<1 | 2>>;
  setIsSurvivalMode: React.Dispatch<React.SetStateAction<boolean>>;
  setSurvivalOriginScreen: React.Dispatch<
    React.SetStateAction<'CAMPAIGN_HUB' | 'COLISEUM_INTERIOR'>
  >;
  setSurvivalDifficulty: React.Dispatch<React.SetStateAction<ColiseumDifficulty>>;
  setSurvivalWave: React.Dispatch<React.SetStateAction<number>>;
  setIsGladiatorDuelMode: React.Dispatch<React.SetStateAction<boolean>>;
  setGladiatorDuelRival: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  setGladiatorDuelHandicap: React.Dispatch<React.SetStateAction<GladiatorDuelHandicap>>;
  setJustCrownedChampion: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  setPendingTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  setActiveAlleyOpponent: React.Dispatch<React.SetStateAction<AlleyOpponent | null>>;
  setActiveStoryEncounter: React.Dispatch<React.SetStateAction<StoryEncounterCombatContext | null>>;
  setLastPlayerMoveAction: React.Dispatch<
    React.SetStateAction<{ unitId: string; fromHex: number; toHex: number } | null>
  >;
  setSelectedUnitId: React.Dispatch<React.SetStateAction<string | null>>;
  setCellMov: React.Dispatch<React.SetStateAction<number[]>>;
  setCellAtq: React.Dispatch<React.SetStateAction<number[]>>;
  setSpecialRunes: React.Dispatch<React.SetStateAction<SpecialHexRune[]>>;
  setHechizoEnEspera: React.Dispatch<React.SetStateAction<string | null>>;
  setBattleCombatStats: React.Dispatch<React.SetStateAction<BattleCombatStats>>;
  recordBattleCombatStat: (delta: Partial<BattleCombatStats>) => void;
  setEmergentGladiatorBark: React.Dispatch<React.SetStateAction<EmergentGladiatorBark | null>>;
  setCurrentOpponentId: React.Dispatch<React.SetStateAction<string>>;
  resetCombatState: () => void;
  clearAiTimeouts: () => void;
  clearCombatFxTimeouts: () => void;
  scheduleCombatFxTimeout: (fn: () => void, delayMs: number) => void;
  fxStore: CombatTransientFxStore;
  setFloatingTexts: React.Dispatch<React.SetStateAction<FloatingText[]>>;
  setSpellVFXList: React.Dispatch<React.SetStateAction<SpellVFX[]>>;
  spawnFloatingText: (text: string, hexId: number, color?: string) => void;
  triggerSpellVFX: (type: SpellVFX['type'], hexId: number, color?: string) => void;
  clearTransientFx: () => void;
  setCombatLog: React.Dispatch<React.SetStateAction<CombatLogEntry[]>>;
  triggerHapticFeedback: (duration?: number | number[]) => void;
  triggerBattleMessage: (text: string, color?: string, segments?: CombatLogSegment[]) => void;
}

const CombatActionsContext: React.Context<CombatActionsContextValue | null> =
  createContext<CombatActionsContextValue | null>(null);

export const CombatActionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { refs, makeSetter, resetCombatState } = useCombatStateBridge();
  const {
    fxStore,
    setFloatingTexts,
    setSpellVFXList,
    spawnFloatingText,
    triggerSpellVFX,
    clearTransientFx,
  } = useCombatTransientFxActions();
  const { setCombatLog, triggerHapticFeedback, triggerBattleMessage } = useBattleFeedbackActions();

  const setters = useMemo(
    () => ({
      setTutorialCompletionModal: makeSetter('tutorialCompletionModal'),
      setActiveHouseTutorial: makeSetter('activeHouseTutorial'),
      setTutorialCurrentStep: makeSetter('tutorialCurrentStep'),
      setTurnPhase: makeSetter('turnPhase'),
      setIsCombatActionLocked: makeSetter('isCombatActionLocked'),
      setUnits: makeSetter('units'),
      setFichas: makeSetter('fichas'),
      setMana: makeSetter('mana'),
      setJugadorActivo: makeSetter('jugadorActivo'),
      setIsSurvivalMode: makeSetter('isSurvivalMode'),
      setSurvivalOriginScreen: makeSetter('survivalOriginScreen'),
      setSurvivalDifficulty: makeSetter('survivalDifficulty'),
      setSurvivalWave: makeSetter('survivalWave'),
      setIsGladiatorDuelMode: makeSetter('isGladiatorDuelMode'),
      setGladiatorDuelRival: makeSetter('gladiatorDuelRival'),
      setGladiatorDuelHandicap: makeSetter('gladiatorDuelHandicap'),
      setJustCrownedChampion: makeSetter('justCrownedChampion'),
      setActiveTournamentContender: makeSetter('activeTournamentContender'),
      setPendingTournamentContender: makeSetter('pendingTournamentContender'),
      setActiveAlleyOpponent: makeSetter('activeAlleyOpponent'),
      setActiveStoryEncounter: makeSetter('activeStoryEncounter'),
      setLastPlayerMoveAction: makeSetter('lastPlayerMoveAction'),
      setSelectedUnitId: makeSetter('selectedUnitId'),
      setCellMov: makeSetter('cellMov'),
      setCellAtq: makeSetter('cellAtq'),
      setSpecialRunes: makeSetter('specialRunes'),
      setHechizoEnEspera: makeSetter('hechizoEnEspera'),
      setBattleCombatStats: makeSetter('battleCombatStats'),
      setEmergentGladiatorBark: makeSetter('emergentGladiatorBark'),
      setCurrentOpponentId: makeSetter('currentOpponentId'),
    }),
    [makeSetter]
  );

  const dispatchCombatPhase = useCallback(
    (event: CombatPhaseEvent): CombatTurnPhase => {
      const nextPhase = transitionCombatTurnPhase(refs.turnPhaseRef.current, event);
      refs.turnPhaseRef.current = nextPhase;
      setters.setTurnPhase(nextPhase);
      return nextPhase;
    },
    [refs, setters]
  );

  const setCombatLock = useCallback(
    (locked: boolean) => {
      refs.isCombatActionLockedRef.current = locked;
      setters.setIsCombatActionLocked(locked);
    },
    [refs, setters]
  );

  const updateUnitsSync = useCallback(
    (updater: UnitData[] | ((prev: UnitData[]) => UnitData[])): UnitData[] => {
      const prevPlayerKing = refs.unitsRef.current.find((u) => u.dueño === 1 && u.esMaestra);
      const nextUnits = typeof updater === 'function' ? updater(refs.unitsRef.current) : updater;
      const nextPlayerKing = nextUnits.find((u) => u.dueño === 1 && u.esMaestra);
      if (prevPlayerKing && nextPlayerKing && nextPlayerKing.hpActual < prevPlayerKing.hpActual) {
        refs.playerKingTookDamageRef.current = true;
      }
      refs.unitsRef.current = nextUnits;
      setters.setUnits(nextUnits);
      return nextUnits;
    },
    [refs, setters]
  );

  const updateManaSync = useCallback(
    (
      updater:
        | { J1: number; J2: number }
        | ((prev: { J1: number; J2: number }) => { J1: number; J2: number })
    ): { J1: number; J2: number } => {
      const nextMana = typeof updater === 'function' ? updater(refs.manaRef.current) : updater;
      refs.manaRef.current = nextMana;
      setters.setMana(nextMana);
      return nextMana;
    },
    [refs, setters]
  );

  const recordBattleCombatStat = useCallback(
    (delta: Partial<BattleCombatStats>) => {
      const prev = refs.battleCombatStatsRef.current;
      const next: BattleCombatStats = {
        damageDealt: prev.damageDealt + (delta.damageDealt || 0),
        minionsSummoned: prev.minionsSummoned + (delta.minionsSummoned || 0),
        spellsCast: prev.spellsCast + (delta.spellsCast || 0),
        enemiesDefeated: prev.enemiesDefeated + (delta.enemiesDefeated || 0),
        turnsPlayed: prev.turnsPlayed + (delta.turnsPlayed || 0),
      };
      refs.battleCombatStatsRef.current = next;
      setters.setBattleCombatStats(next);
    },
    [refs, setters]
  );

  const clearAiTimeouts = useCallback(() => {
    refs.aiTimeoutsRef.current.forEach((t) => clearTimeout(t));
    refs.aiTimeoutsRef.current = [];
    refs.isAiRunningRef.current = false;
  }, [refs]);

  const clearCombatFxTimeouts = useCallback(() => {
    refs.combatFxTimeoutsRef.current.forEach((t) => clearTimeout(t));
    refs.combatFxTimeoutsRef.current = [];
  }, [refs]);

  const scheduleCombatFxTimeout = useCallback(
    (fn: () => void, delayMs: number) => {
      const id = window.setTimeout(() => {
        refs.combatFxTimeoutsRef.current = refs.combatFxTimeoutsRef.current.filter((t) => t !== id);
        if (!refs.isAppMountedRef.current) return;
        fn();
      }, delayMs);
      refs.combatFxTimeoutsRef.current.push(id);
    },
    [refs]
  );

  const value = useMemo<CombatActionsContextValue>(
    () => ({
      ...refs,
      setTutorialCompletionModal: setters.setTutorialCompletionModal,
      setActiveHouseTutorial: setters.setActiveHouseTutorial,
      setTutorialCurrentStep: setters.setTutorialCurrentStep,
      dispatchCombatPhase,
      setCombatLock,
      setUnits: setters.setUnits,
      updateUnitsSync,
      setFichas: setters.setFichas,
      setMana: setters.setMana,
      updateManaSync,
      setJugadorActivo: setters.setJugadorActivo,
      setIsSurvivalMode: setters.setIsSurvivalMode,
      setSurvivalOriginScreen: setters.setSurvivalOriginScreen,
      setSurvivalDifficulty: setters.setSurvivalDifficulty,
      setSurvivalWave: setters.setSurvivalWave,
      setIsGladiatorDuelMode: setters.setIsGladiatorDuelMode,
      setGladiatorDuelRival: setters.setGladiatorDuelRival,
      setGladiatorDuelHandicap: setters.setGladiatorDuelHandicap,
      setJustCrownedChampion: setters.setJustCrownedChampion,
      setActiveTournamentContender: setters.setActiveTournamentContender,
      setPendingTournamentContender: setters.setPendingTournamentContender,
      setActiveAlleyOpponent: setters.setActiveAlleyOpponent,
      setActiveStoryEncounter: setters.setActiveStoryEncounter,
      setLastPlayerMoveAction: setters.setLastPlayerMoveAction,
      setSelectedUnitId: setters.setSelectedUnitId,
      setCellMov: setters.setCellMov,
      setCellAtq: setters.setCellAtq,
      setSpecialRunes: setters.setSpecialRunes,
      setHechizoEnEspera: setters.setHechizoEnEspera,
      setBattleCombatStats: setters.setBattleCombatStats,
      recordBattleCombatStat,
      setEmergentGladiatorBark: setters.setEmergentGladiatorBark,
      setCurrentOpponentId: setters.setCurrentOpponentId,
      resetCombatState,
      clearAiTimeouts,
      clearCombatFxTimeouts,
      scheduleCombatFxTimeout,
      fxStore,
      setFloatingTexts,
      setSpellVFXList,
      spawnFloatingText,
      triggerSpellVFX,
      clearTransientFx,
      setCombatLog,
      triggerHapticFeedback,
      triggerBattleMessage,
    }),
    [
      refs,
      setters,
      dispatchCombatPhase,
      setCombatLock,
      updateUnitsSync,
      updateManaSync,
      recordBattleCombatStat,
      resetCombatState,
      clearAiTimeouts,
      clearCombatFxTimeouts,
      scheduleCombatFxTimeout,
      fxStore,
      setFloatingTexts,
      setSpellVFXList,
      spawnFloatingText,
      triggerSpellVFX,
      clearTransientFx,
      setCombatLog,
      triggerHapticFeedback,
      triggerBattleMessage,
    ]
  );

  return (
    <CombatActionsContext.Provider value={value}>{children}</CombatActionsContext.Provider>
  );
};

export function useCombatActions(): CombatActionsContextValue {
  const ctx = useContext(CombatActionsContext) as CombatActionsContextValue | null;
  if (!ctx) {
    throw new Error('useCombatActions must be used inside CombatActionsProvider');
  }
  return ctx;
}
