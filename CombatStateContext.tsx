import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { createInitialMasters } from './combatSetupHelpers';
import { CombatTurnPhase } from './combatStateMachine';
import { HouseTutorialLesson } from './houseTutorialsData';
import {
  AlleyOpponent,
  GladiatorDuelHandicap,
  TournamentContender,
} from './campaignData';
import {
  BattleCombatStats,
  ColiseumDifficulty,
  SpecialHexRune,
  UnitData,
} from './types';
import { EmergentGladiatorBark } from './useCombatResolution';
import { INITIAL_BATTLE_COMBAT_STATS } from './classicAchievementsData';
import { StoryEncounterCombatContext } from './storyModeTypes';
import {
  CampaignCombatBridge,
  CombatLiveSnapshot,
  useCampaignPlayer,
} from './CampaignPlayerContext';

export interface TutorialCompletionModalData {
  houseId: string;
  lessonTitle: string;
  residentName: string;
  residentTitle?: string;
  residentTopic: string;
  residentColor: string;
  residentIcon: string;
  residentAvatarUrl?: string;
  congratulationText: string;
  unlockedAllTutorials?: boolean;
  totalCompleted: number;
  exitPos: [number, number, number] | null;
}

export interface CombatState {
  tutorialCompletionModal: TutorialCompletionModalData | null;
  activeHouseTutorial: HouseTutorialLesson | null;
  tutorialCurrentStep: number;
  turnPhase: CombatTurnPhase;
  isCombatActionLocked: boolean;
  units: UnitData[];
  fichas: { J1: Record<number, number>; J2: Record<number, number> };
  mana: { J1: number; J2: number };
  jugadorActivo: 1 | 2;
  isSurvivalMode: boolean;
  survivalOriginScreen: 'CAMPAIGN_HUB' | 'COLISEUM_INTERIOR';
  survivalDifficulty: ColiseumDifficulty;
  survivalWave: number;
  isGladiatorDuelMode: boolean;
  gladiatorDuelRival: TournamentContender | null;
  gladiatorDuelHandicap: GladiatorDuelHandicap;
  justCrownedChampion: boolean;
  activeTournamentContender: TournamentContender | null;
  pendingTournamentContender: TournamentContender | null;
  activeAlleyOpponent: AlleyOpponent | null;
  activeStoryEncounter: StoryEncounterCombatContext | null;
  lastPlayerMoveAction: { unitId: string; fromHex: number; toHex: number } | null;
  selectedUnitId: string | null;
  cellMov: number[];
  cellAtq: number[];
  specialRunes: SpecialHexRune[];
  hechizoEnEspera: string | null;
  battleCombatStats: BattleCombatStats;
  emergentGladiatorBark: EmergentGladiatorBark | null;
  currentOpponentId: string;
}

export interface CombatShellMeta {
  justCrownedChampion: boolean;
  hasActiveTournamentContender: boolean;
  isSurvivalMode: boolean;
  isGladiatorDuelMode: boolean;
  hasActiveHouseTutorial: boolean;
  hasActiveAlleyOpponent: boolean;
  hasActiveStoryEncounter: boolean;
  hasTutorialCompletionModal: boolean;
  isEpicCombatTrack: boolean;
}

const DEFAULT_COMBAT_SHELL_META: CombatShellMeta = {
  justCrownedChampion: false,
  hasActiveTournamentContender: false,
  isSurvivalMode: false,
  isGladiatorDuelMode: false,
  hasActiveHouseTutorial: false,
  hasActiveAlleyOpponent: false,
  hasActiveStoryEncounter: false,
  hasTutorialCompletionModal: false,
  isEpicCombatTrack: false,
};

function deriveCombatShellMeta(s: CombatState): CombatShellMeta {
  return {
    justCrownedChampion: s.justCrownedChampion,
    hasActiveTournamentContender: Boolean(s.activeTournamentContender),
    isSurvivalMode: s.isSurvivalMode,
    isGladiatorDuelMode: s.isGladiatorDuelMode,
    hasActiveHouseTutorial: Boolean(s.activeHouseTutorial),
    hasActiveAlleyOpponent: Boolean(s.activeAlleyOpponent),
    hasActiveStoryEncounter: Boolean(s.activeStoryEncounter),
    hasTutorialCompletionModal: Boolean(s.tutorialCompletionModal),
    isEpicCombatTrack:
      (s.isSurvivalMode && s.survivalWave >= 5) ||
      (s.isGladiatorDuelMode && s.gladiatorDuelHandicap === 'TITAN'),
  };
}

function areShellMetaEqual(a: CombatShellMeta, b: CombatShellMeta): boolean {
  return (
    a.justCrownedChampion === b.justCrownedChampion &&
    a.hasActiveTournamentContender === b.hasActiveTournamentContender &&
    a.isSurvivalMode === b.isSurvivalMode &&
    a.isGladiatorDuelMode === b.isGladiatorDuelMode &&
    a.hasActiveHouseTutorial === b.hasActiveHouseTutorial &&
    a.hasActiveAlleyOpponent === b.hasActiveAlleyOpponent &&
    a.hasActiveStoryEncounter === b.hasActiveStoryEncounter &&
    a.hasTutorialCompletionModal === b.hasTutorialCompletionModal &&
    a.isEpicCombatTrack === b.isEpicCombatTrack
  );
}

type CombatStateAction =
  | {
      type: 'SET_FIELD';
      key: keyof CombatState;
      value: CombatState[keyof CombatState];
    }
  | {
      type: 'RESET_ALL';
      nextState: CombatState;
    };

function createInitialCombatState(): CombatState {
  return {
    tutorialCompletionModal: null,
    activeHouseTutorial: null,
    tutorialCurrentStep: 1,
    turnPhase: 'STANDBY',
    isCombatActionLocked: false,
    units: createInitialMasters(),
    fichas: {
      J1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      J2: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
    },
    mana: { J1: 0, J2: 0 },
    jugadorActivo: 1,
    isSurvivalMode: false,
    survivalOriginScreen: 'COLISEUM_INTERIOR',
    survivalDifficulty: 'NORMAL',
    survivalWave: 1,
    isGladiatorDuelMode: false,
    gladiatorDuelRival: null,
    gladiatorDuelHandicap: 'NORMAL',
    justCrownedChampion: false,
    activeTournamentContender: null,
    pendingTournamentContender: null,
    activeAlleyOpponent: null,
    activeStoryEncounter: null,
    lastPlayerMoveAction: null,
    selectedUnitId: null,
    cellMov: [],
    cellAtq: [],
    specialRunes: [],
    hechizoEnEspera: null,
    battleCombatStats: INITIAL_BATTLE_COMBAT_STATS,
    emergentGladiatorBark: null,
    currentOpponentId: 'default',
  };
}

function combatStateReducer(state: CombatState, action: CombatStateAction): CombatState {
  switch (action.type) {
    case 'SET_FIELD':
      if (Object.is(state[action.key], action.value)) {
        return state;
      }
      return {
        ...state,
        [action.key]: action.value,
      };
    case 'RESET_ALL':
      return action.nextState;
    default:
      return state;
  }
}

export interface CombatStateRefs {
  isAppMountedRef: React.MutableRefObject<boolean>;
  isTutorialBattleActiveRef: React.MutableRefObject<boolean>;
  activeHouseTutorialRef: React.MutableRefObject<HouseTutorialLesson | null>;
  tutorialSavedEquippedSpellsRef: React.MutableRefObject<string[] | null>;
  turnPhaseRef: React.MutableRefObject<CombatTurnPhase>;
  isCombatActionLockedRef: React.MutableRefObject<boolean>;
  unitsRef: React.MutableRefObject<UnitData[]>;
  playerKingTookDamageRef: React.MutableRefObject<boolean>;
  fichasRef: React.MutableRefObject<{ J1: Record<number, number>; J2: Record<number, number> }>;
  manaRef: React.MutableRefObject<{ J1: number; J2: number }>;
  jugadorActivoRef: React.MutableRefObject<1 | 2>;
  isAiRunningRef: React.MutableRefObject<boolean>;
  isSurvivalModeRef: React.MutableRefObject<boolean>;
  combatOriginScreenRef: React.MutableRefObject<
    'CAMPAIGN_HUB' | 'CITY_EXPLORATION' | 'COLISEUM_INTERIOR' | 'STORY_MODE'
  >;
  survivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  lastPlayedSurvivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  survivalWaveRef: React.MutableRefObject<number>;
  activeAlleyOpponentRef: React.MutableRefObject<AlleyOpponent | null>;
  activeStoryEncounterRef: React.MutableRefObject<StoryEncounterCombatContext | null>;
  selectedUnitIdRef: React.MutableRefObject<string | null>;
  cellMovRef: React.MutableRefObject<number[]>;
  cellAtqRef: React.MutableRefObject<number[]>;
  battleCombatStatsRef: React.MutableRefObject<BattleCombatStats>;
  hasTriggeredGladiatorBarkRef: React.MutableRefObject<boolean>;
  lastChallengedNpcCoordRef: React.MutableRefObject<[number, number, number] | null>;
  aiTimeoutsRef: React.MutableRefObject<number[]>;
  combatFxTimeoutsRef: React.MutableRefObject<number[]>;
}

export interface CombatStateBridgeValue {
  refs: CombatStateRefs;
  makeSetter: <K extends keyof CombatState>(
    key: K
  ) => React.Dispatch<React.SetStateAction<CombatState[K]>>;
  resetCombatState: () => void;
}

interface CombatShellMetaStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => CombatShellMeta;
}

const CombatStateContext: React.Context<CombatState | null> =
  createContext<CombatState | null>(null);

const CombatStateBridgeContext: React.Context<CombatStateBridgeValue | null> =
  createContext<CombatStateBridgeValue | null>(null);

const CombatShellMetaStoreContext: React.Context<CombatShellMetaStore | null> =
  createContext<CombatShellMetaStore | null>(null);

export const CombatStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { registerCombatBridge } = useCampaignPlayer();

  const [state, dispatch] = useReducer(combatStateReducer, undefined, createInitialCombatState);
  const stateRef = useRef<CombatState>(state);
  stateRef.current = state;

  const shellMetaRef = useRef<CombatShellMeta>(deriveCombatShellMeta(state));
  const shellMetaListenersRef = useRef<Set<() => void>>(new Set());

  const isAppMountedRef = useRef<boolean>(true);
  const isTutorialBattleActiveRef = useRef<boolean>(false);
  const activeHouseTutorialRef = useRef<HouseTutorialLesson | null>(state.activeHouseTutorial);
  activeHouseTutorialRef.current = state.activeHouseTutorial;
  const tutorialSavedEquippedSpellsRef = useRef<string[] | null>(null);
  const turnPhaseRef = useRef<CombatTurnPhase>(state.turnPhase);
  turnPhaseRef.current = state.turnPhase;
  const isCombatActionLockedRef = useRef<boolean>(state.isCombatActionLocked);
  isCombatActionLockedRef.current = state.isCombatActionLocked;
  const unitsRef = useRef<UnitData[]>(state.units);
  unitsRef.current = state.units;
  const playerKingTookDamageRef = useRef<boolean>(false);
  const fichasRef = useRef(state.fichas);
  fichasRef.current = state.fichas;
  const manaRef = useRef(state.mana);
  manaRef.current = state.mana;
  const jugadorActivoRef = useRef<1 | 2>(state.jugadorActivo);
  jugadorActivoRef.current = state.jugadorActivo;
  const isAiRunningRef = useRef<boolean>(false);
  const isSurvivalModeRef = useRef<boolean>(state.isSurvivalMode);
  isSurvivalModeRef.current = state.isSurvivalMode;
  const combatOriginScreenRef = useRef<
    'CAMPAIGN_HUB' | 'CITY_EXPLORATION' | 'COLISEUM_INTERIOR' | 'STORY_MODE'
  >('CAMPAIGN_HUB');
  const survivalDifficultyRef = useRef<ColiseumDifficulty>(state.survivalDifficulty);
  survivalDifficultyRef.current = state.survivalDifficulty;
  const lastPlayedSurvivalDifficultyRef = useRef<ColiseumDifficulty>('NORMAL');
  const survivalWaveRef = useRef<number>(state.survivalWave);
  survivalWaveRef.current = state.survivalWave;
  const activeAlleyOpponentRef = useRef<AlleyOpponent | null>(state.activeAlleyOpponent);
  activeAlleyOpponentRef.current = state.activeAlleyOpponent;
  const activeStoryEncounterRef = useRef<StoryEncounterCombatContext | null>(
    state.activeStoryEncounter
  );
  activeStoryEncounterRef.current = state.activeStoryEncounter;
  const selectedUnitIdRef = useRef<string | null>(state.selectedUnitId);
  selectedUnitIdRef.current = state.selectedUnitId;
  const cellMovRef = useRef<number[]>(state.cellMov);
  cellMovRef.current = state.cellMov;
  const cellAtqRef = useRef<number[]>(state.cellAtq);
  cellAtqRef.current = state.cellAtq;
  const battleCombatStatsRef = useRef<BattleCombatStats>(state.battleCombatStats);
  battleCombatStatsRef.current = state.battleCombatStats;
  const hasTriggeredGladiatorBarkRef = useRef<boolean>(false);
  const lastChallengedNpcCoordRef = useRef<[number, number, number] | null>(null);
  const aiTimeoutsRef = useRef<number[]>([]);
  const combatFxTimeoutsRef = useRef<number[]>([]);

  useEffect(() => {
    isAppMountedRef.current = true;
    return () => {
      isAppMountedRef.current = false;
      aiTimeoutsRef.current.forEach((t) => clearTimeout(t));
      aiTimeoutsRef.current = [];
      isAiRunningRef.current = false;
      combatFxTimeoutsRef.current.forEach((t) => clearTimeout(t));
      combatFxTimeoutsRef.current = [];
    };
  }, []);

  const makeSetter = useCallback(
    <K extends keyof CombatState>(
      key: K
    ): React.Dispatch<React.SetStateAction<CombatState[K]>> => {
      return (value) => {
        const prev = stateRef.current[key];
        const next =
          typeof value === 'function'
            ? (value as (p: CombatState[K]) => CombatState[K])(prev)
            : value;
        if (Object.is(prev, next)) return;
        const nextState = { ...stateRef.current, [key]: next };
        stateRef.current = nextState;
        if (key === 'units') unitsRef.current = next as UnitData[];
        else if (key === 'fichas') fichasRef.current = next as CombatState['fichas'];
        else if (key === 'mana') manaRef.current = next as { J1: number; J2: number };
        else if (key === 'jugadorActivo') jugadorActivoRef.current = next as 1 | 2;
        else if (key === 'isSurvivalMode') isSurvivalModeRef.current = next as boolean;
        else if (key === 'survivalDifficulty') survivalDifficultyRef.current = next as ColiseumDifficulty;
        else if (key === 'survivalWave') survivalWaveRef.current = next as number;
        else if (key === 'activeHouseTutorial')
          activeHouseTutorialRef.current = next as HouseTutorialLesson | null;
        else if (key === 'activeAlleyOpponent')
          activeAlleyOpponentRef.current = next as AlleyOpponent | null;
        else if (key === 'activeStoryEncounter')
          activeStoryEncounterRef.current = next as StoryEncounterCombatContext | null;
        else if (key === 'selectedUnitId') selectedUnitIdRef.current = next as string | null;
        else if (key === 'cellMov') cellMovRef.current = next as number[];
        else if (key === 'cellAtq') cellAtqRef.current = next as number[];
        else if (key === 'battleCombatStats')
          battleCombatStatsRef.current = next as BattleCombatStats;
        else if (key === 'turnPhase')
          turnPhaseRef.current = next as CombatTurnPhase;
        else if (key === 'isCombatActionLocked')
          isCombatActionLockedRef.current = next as boolean;

        if (
          key === 'justCrownedChampion' ||
          key === 'activeTournamentContender' ||
          key === 'isSurvivalMode' ||
          key === 'isGladiatorDuelMode' ||
          key === 'activeHouseTutorial' ||
          key === 'activeAlleyOpponent' ||
          key === 'activeStoryEncounter' ||
          key === 'tutorialCompletionModal' ||
          key === 'survivalWave' ||
          key === 'gladiatorDuelHandicap'
        ) {
          const nextShellMeta = deriveCombatShellMeta(nextState);
          if (!areShellMetaEqual(shellMetaRef.current, nextShellMeta)) {
            shellMetaRef.current = nextShellMeta;
            shellMetaListenersRef.current.forEach((listener) => {
              try {
                listener();
              } catch (_) {}
            });
          }
        }

        dispatch({ type: 'SET_FIELD', key, value: next });
      };
    },
    []
  );

  const resetCombatState = useCallback(() => {
    aiTimeoutsRef.current.forEach((t) => clearTimeout(t));
    aiTimeoutsRef.current = [];
    isAiRunningRef.current = false;
    combatFxTimeoutsRef.current.forEach((t) => clearTimeout(t));
    combatFxTimeoutsRef.current = [];

    const fresh = createInitialCombatState();
    stateRef.current = fresh;
    isTutorialBattleActiveRef.current = false;
    activeHouseTutorialRef.current = null;
    turnPhaseRef.current = fresh.turnPhase;
    isCombatActionLockedRef.current = false;
    unitsRef.current = fresh.units;
    playerKingTookDamageRef.current = false;
    fichasRef.current = fresh.fichas;
    manaRef.current = fresh.mana;
    jugadorActivoRef.current = fresh.jugadorActivo;
    isSurvivalModeRef.current = false;
    survivalDifficultyRef.current = fresh.survivalDifficulty;
    survivalWaveRef.current = fresh.survivalWave;
    activeAlleyOpponentRef.current = null;
    activeStoryEncounterRef.current = null;
    selectedUnitIdRef.current = null;
    cellMovRef.current = [];
    cellAtqRef.current = [];
    battleCombatStatsRef.current = fresh.battleCombatStats;
    hasTriggeredGladiatorBarkRef.current = false;

    const nextShellMeta = deriveCombatShellMeta(fresh);
    if (!areShellMetaEqual(shellMetaRef.current, nextShellMeta)) {
      shellMetaRef.current = nextShellMeta;
      shellMetaListenersRef.current.forEach((listener) => {
        try {
          listener();
        } catch (_) {}
      });
    }

    dispatch({ type: 'RESET_ALL', nextState: fresh });
  }, []);

  const setFichasDirect = useMemo(() => makeSetter('fichas'), [makeSetter]);
  const setIsSurvivalModeDirect = useMemo(() => makeSetter('isSurvivalMode'), [makeSetter]);
  const setIsGladiatorDuelModeDirect = useMemo(
    () => makeSetter('isGladiatorDuelMode'),
    [makeSetter]
  );
  const setGladiatorDuelRivalDirect = useMemo(
    () => makeSetter('gladiatorDuelRival'),
    [makeSetter]
  );
  const setPendingTournamentContenderDirect = useMemo(
    () => makeSetter('pendingTournamentContender'),
    [makeSetter]
  );

  const getLiveCombatSnapshot = useCallback((): CombatLiveSnapshot => {
    const s = stateRef.current;
    return {
      units: s.units,
      fichas: s.fichas,
      isSurvivalMode: s.isSurvivalMode,
      isGladiatorDuelMode: s.isGladiatorDuelMode,
      survivalWave: s.survivalWave,
      survivalDifficulty: s.survivalDifficulty,
      activeTournamentContender: s.activeTournamentContender,
      activeAlleyOpponent: s.activeAlleyOpponent,
      activeHouseTutorial: s.activeHouseTutorial,
      justCrownedChampion: s.justCrownedChampion,
    };
  }, []);

  useLayoutEffect(() => {
    const bridge: CampaignCombatBridge = {
      isTutorialBattleActiveRef,
      tutorialSavedEquippedSpellsRef,
      unitsRef,
      fichasRef,
      setFichas: setFichasDirect,
      manaRef,
      isSurvivalModeRef,
      setIsSurvivalMode: setIsSurvivalModeDirect,
      survivalWaveRef,
      survivalDifficultyRef,
      lastPlayedSurvivalDifficultyRef,
      setIsGladiatorDuelMode: setIsGladiatorDuelModeDirect,
      setGladiatorDuelRival: setGladiatorDuelRivalDirect,
      setPendingTournamentContender: setPendingTournamentContenderDirect,
      getLiveCombatSnapshot,
    };
    registerCombatBridge(bridge);
    return () => {
      registerCombatBridge(null, bridge);
    };
  }, [
    registerCombatBridge,
    setFichasDirect,
    setIsSurvivalModeDirect,
    setIsGladiatorDuelModeDirect,
    setGladiatorDuelRivalDirect,
    setPendingTournamentContenderDirect,
    getLiveCombatSnapshot,
  ]);

  const shellMetaStore = useMemo<CombatShellMetaStore>(
    () => ({
      subscribe: (listener) => {
        shellMetaListenersRef.current.add(listener);
        return () => {
          shellMetaListenersRef.current.delete(listener);
        };
      },
      getSnapshot: () => shellMetaRef.current,
    }),
    []
  );

  const bridgeValue = useMemo<CombatStateBridgeValue>(
    () => ({
      refs: {
        isAppMountedRef,
        isTutorialBattleActiveRef,
        activeHouseTutorialRef,
        tutorialSavedEquippedSpellsRef,
        turnPhaseRef,
        isCombatActionLockedRef,
        unitsRef,
        playerKingTookDamageRef,
        fichasRef,
        manaRef,
        jugadorActivoRef,
        isAiRunningRef,
        isSurvivalModeRef,
        combatOriginScreenRef,
        survivalDifficultyRef,
        lastPlayedSurvivalDifficultyRef,
        survivalWaveRef,
        activeAlleyOpponentRef,
        activeStoryEncounterRef,
        selectedUnitIdRef,
        cellMovRef,
        cellAtqRef,
        battleCombatStatsRef,
        hasTriggeredGladiatorBarkRef,
        lastChallengedNpcCoordRef,
        aiTimeoutsRef,
        combatFxTimeoutsRef,
      },
      makeSetter,
      resetCombatState,
    }),
    [makeSetter, resetCombatState]
  );

  return (
    <CombatShellMetaStoreContext.Provider value={shellMetaStore}>
      <CombatStateBridgeContext.Provider value={bridgeValue}>
        <CombatStateContext.Provider value={state}>{children}</CombatStateContext.Provider>
      </CombatStateBridgeContext.Provider>
    </CombatShellMetaStoreContext.Provider>
  );
};

export function useCombatState(): CombatState {
  const ctx = useContext(CombatStateContext) as CombatState | null;
  if (!ctx) {
    throw new Error('useCombatState must be used inside CombatStateProvider');
  }
  return ctx;
}

export function useCombatStateBridge(): CombatStateBridgeValue {
  const ctx = useContext(CombatStateBridgeContext) as CombatStateBridgeValue | null;
  if (!ctx) {
    throw new Error('useCombatStateBridge must be used inside CombatStateProvider');
  }
  return ctx;
}

const noopSubscribe = () => () => {};
const getDefaultShellMeta = () => DEFAULT_COMBAT_SHELL_META;

export function useCombatShellMeta(): CombatShellMeta {
  const store = useContext(CombatShellMetaStoreContext) as CombatShellMetaStore | null;
  const subscribe = useCallback(
    (listener: () => void) => (store ? store.subscribe(listener) : noopSubscribe()),
    [store]
  );
  const getSnapshot = useCallback(
    () => (store ? store.getSnapshot() : getDefaultShellMeta()),
    [store]
  );
  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
