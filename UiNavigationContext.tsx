import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { AppScreen } from './classicAchievementsData';
import { CityDialogueData } from './types';
import { StoryId } from './storyModeTypes';
import { ResidentialHouseData } from './MedievalHouse';
import { TavernDialogueData } from './TavernInterior';
import { ShopDialogueData } from './ShopInterior';
import { WorkshopDialogueData } from './WorkshopInterior';
import { ColiseumDialogueData } from './ColiseumInterior';
import type { CityEditorSelection } from './CityLayoutEditorOverlay';
import { isCityEnvironmentLoadSettled } from './cityEnvironmentPreloader';
import { isCombatEnvironmentLoadSettled } from './Game';
import { AppModalState, useAppModalState } from './useAppModalState';

export type PreviousShopScreen =
  | 'CAMPAIGN_HUB'
  | 'CITY_EXPLORATION'
  | 'SHOP_INTERIOR'
  | 'SPELLBOOK';
export type PreviousWorkshopScreen =
  | 'CAMPAIGN_HUB'
  | 'CITY_EXPLORATION'
  | 'WORKSHOP_INTERIOR';
export type PreviousSpellbookScreen =
  | 'CAMPAIGN_HUB'
  | 'CITY_EXPLORATION'
  | 'TAVERN_INTERIOR';

export interface CampaignLoadingMeta {
  num: number;
  title: string;
  accent: string;
  bgUrl?: string;
}

export interface CombatLoadingMeta {
  title: string;
  subtitle: string;
  accent: string;
  bgUrl?: string;
  bgCandidates?: string[];
}

export interface UiNavigationReducerState {
  currentScreen: AppScreen;
  isTopHudVisible: boolean;
  descFontSize: number;
  titleSelectedIndex: number;
  isMusicMuted: boolean;
  musicVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
  isSfxMuted: boolean;
  previousScreenBeforeShop: PreviousShopScreen;
  previousScreenBeforeWorkshop: PreviousWorkshopScreen;
  previousScreenBeforeSpellbook: PreviousSpellbookScreen;
  previousScreenBeforeForge: PreviousWorkshopScreen;
  isCampaignLoadingActive: boolean;
  isCityModelsReady: boolean;
  isCitySceneReady: boolean;
  citySceneError: string | null;
  citySceneRetryKey: number;
  loadingCampaignMeta: CampaignLoadingMeta | null;
  isCombatLoadingActive: boolean;
  isCombatBoardReady: boolean;
  combatLoadingMeta: CombatLoadingMeta | null;
  tavernActiveDialogue: TavernDialogueData | null;
  isTavernContractBoardOpen: boolean;
  isHouseDialogueOpen: boolean;
  shopActiveDialogue: ShopDialogueData | null;
  workshopActiveDialogue: WorkshopDialogueData | null;
  coliseumActiveDialogue: ColiseumDialogueData | null;
  currentVisitedHouse: ResidentialHouseData | null;
  cityCameraAngle: number;
  cityZoomLevel: number;
  isCityEditorOpen: boolean;
  cityEditorSelectedEntity: CityEditorSelection | null;
  cityEditorMoveOnFloorClick: boolean;
  cityEditorSnapToGrid: boolean;
  cityEditorShowAllSections: boolean;
  lastCityPlayerPos: [number, number, number];
  activeCityDialogue: CityDialogueData | null;
  isStoryCityMode: boolean;
  activeStoryId: StoryId;
}

type UiNavigationAction =
  | {
      type: 'SET_FIELD';
      key: keyof UiNavigationReducerState;
      value: UiNavigationReducerState[keyof UiNavigationReducerState];
    }
  | { type: 'CLEAR_INTERIOR_DIALOGUES' };

const AUDIO_MIX_STORAGE_KEY = 'dungeon_dice_audio_mix_v1';

interface StoredAudioMix {
  musicVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
}

function clampVolumeValue(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

function readStoredAudioMix(): StoredAudioMix {
  const defaults: StoredAudioMix = { musicVolume: 0.15, ambienceVolume: 1, sfxVolume: 1 };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(AUDIO_MIX_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredAudioMix>;
    return {
      musicVolume: clampVolumeValue(parsed.musicVolume, defaults.musicVolume),
      ambienceVolume: clampVolumeValue(parsed.ambienceVolume, defaults.ambienceVolume),
      sfxVolume: clampVolumeValue(parsed.sfxVolume, defaults.sfxVolume),
    };
  } catch (_) {
    return defaults;
  }
}

function createInitialUiNavigationState(): UiNavigationReducerState {
  const audioMix = readStoredAudioMix();
  return {
    currentScreen: 'SPLASH',
    isTopHudVisible: true,
    descFontSize: 12,
    titleSelectedIndex: 0,
    isMusicMuted: false,
    musicVolume: audioMix.musicVolume,
    ambienceVolume: audioMix.ambienceVolume,
    sfxVolume: audioMix.sfxVolume,
    isSfxMuted: false,
    previousScreenBeforeShop: 'CAMPAIGN_HUB',
    previousScreenBeforeWorkshop: 'CAMPAIGN_HUB',
    previousScreenBeforeSpellbook: 'CAMPAIGN_HUB',
    previousScreenBeforeForge: 'CAMPAIGN_HUB',
    isCampaignLoadingActive: false,
    isCityModelsReady: isCityEnvironmentLoadSettled(),
    isCitySceneReady: false,
    citySceneError: null,
    citySceneRetryKey: 0,
    loadingCampaignMeta: null,
    isCombatLoadingActive: false,
    isCombatBoardReady: isCombatEnvironmentLoadSettled(),
    combatLoadingMeta: null,
    tavernActiveDialogue: null,
    isTavernContractBoardOpen: false,
    isHouseDialogueOpen: false,
    shopActiveDialogue: null,
    workshopActiveDialogue: null,
    coliseumActiveDialogue: null,
    currentVisitedHouse: null,
    cityCameraAngle: 0,
    cityZoomLevel: 1.0,
    isCityEditorOpen: false,
    cityEditorSelectedEntity: null,
    cityEditorMoveOnFloorClick: true,
    cityEditorSnapToGrid: true,
    cityEditorShowAllSections: true,
    lastCityPlayerPos: [0, 0, 12],
    activeCityDialogue: null,
    isStoryCityMode: false,
    activeStoryId: 'story_1',
  };
}

function uiNavigationReducer(
  state: UiNavigationReducerState,
  action: UiNavigationAction
): UiNavigationReducerState {
  switch (action.type) {
    case 'SET_FIELD':
      if (Object.is(state[action.key], action.value)) {
        return state;
      }
      return {
        ...state,
        [action.key]: action.value,
      };
    case 'CLEAR_INTERIOR_DIALOGUES':
      return {
        ...state,
        activeCityDialogue: null,
        tavernActiveDialogue: null,
        isTavernContractBoardOpen: false,
        shopActiveDialogue: null,
        workshopActiveDialogue: null,
        coliseumActiveDialogue: null,
        isHouseDialogueOpen: false,
      };
    default:
      return state;
  }
}

export interface UiNavigationContextValue extends UiNavigationReducerState, AppModalState {
  currentScreenRef: React.MutableRefObject<AppScreen>;
  clearInteriorDialogues: () => void;
  setCurrentScreen: React.Dispatch<React.SetStateAction<AppScreen>>;
  setIsTopHudVisible: React.Dispatch<React.SetStateAction<boolean>>;
  setDescFontSize: React.Dispatch<React.SetStateAction<number>>;
  setTitleSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  setIsMusicMuted: React.Dispatch<React.SetStateAction<boolean>>;
  setMusicVolume: React.Dispatch<React.SetStateAction<number>>;
  setAmbienceVolume: React.Dispatch<React.SetStateAction<number>>;
  setSfxVolume: React.Dispatch<React.SetStateAction<number>>;
  setIsSfxMuted: React.Dispatch<React.SetStateAction<boolean>>;
  setPreviousScreenBeforeShop: React.Dispatch<React.SetStateAction<PreviousShopScreen>>;
  setPreviousScreenBeforeWorkshop: React.Dispatch<React.SetStateAction<PreviousWorkshopScreen>>;
  setPreviousScreenBeforeSpellbook: React.Dispatch<React.SetStateAction<PreviousSpellbookScreen>>;
  setPreviousScreenBeforeForge: React.Dispatch<React.SetStateAction<PreviousWorkshopScreen>>;
  setIsCampaignLoadingActive: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCityModelsReady: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCitySceneReady: React.Dispatch<React.SetStateAction<boolean>>;
  setCitySceneError: React.Dispatch<React.SetStateAction<string | null>>;
  setCitySceneRetryKey: React.Dispatch<React.SetStateAction<number>>;
  setLoadingCampaignMeta: React.Dispatch<React.SetStateAction<CampaignLoadingMeta | null>>;
  setIsCombatLoadingActive: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCombatBoardReady: React.Dispatch<React.SetStateAction<boolean>>;
  setCombatLoadingMeta: React.Dispatch<React.SetStateAction<CombatLoadingMeta | null>>;
  setTavernActiveDialogue: React.Dispatch<React.SetStateAction<TavernDialogueData | null>>;
  setIsTavernContractBoardOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsHouseDialogueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShopActiveDialogue: React.Dispatch<React.SetStateAction<ShopDialogueData | null>>;
  setWorkshopActiveDialogue: React.Dispatch<React.SetStateAction<WorkshopDialogueData | null>>;
  setColiseumActiveDialogue: React.Dispatch<React.SetStateAction<ColiseumDialogueData | null>>;
  setCurrentVisitedHouse: React.Dispatch<React.SetStateAction<ResidentialHouseData | null>>;
  setCityCameraAngle: React.Dispatch<React.SetStateAction<number>>;
  setCityZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  setIsCityEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setCityEditorSelectedEntity: React.Dispatch<React.SetStateAction<CityEditorSelection | null>>;
  setCityEditorMoveOnFloorClick: React.Dispatch<React.SetStateAction<boolean>>;
  setCityEditorSnapToGrid: React.Dispatch<React.SetStateAction<boolean>>;
  setCityEditorShowAllSections: React.Dispatch<React.SetStateAction<boolean>>;
  setLastCityPlayerPos: React.Dispatch<React.SetStateAction<[number, number, number]>>;
  setActiveCityDialogue: React.Dispatch<React.SetStateAction<CityDialogueData | null>>;
  setIsStoryCityMode: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveStoryId: React.Dispatch<React.SetStateAction<StoryId>>;
}

export interface UiNavigationCoreContextValue {
  currentScreenRef: React.MutableRefObject<AppScreen>;
  setCurrentScreen: React.Dispatch<React.SetStateAction<AppScreen>>;
}

const UiNavigationContext: React.Context<UiNavigationContextValue | null> =
  createContext<UiNavigationContextValue | null>(null);

const UiNavigationCoreContext: React.Context<UiNavigationCoreContextValue | null> =
  createContext<UiNavigationCoreContextValue | null>(null);

export const UiNavigationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(uiNavigationReducer, undefined, createInitialUiNavigationState);
  const stateRef = useRef<UiNavigationReducerState>(state);
  stateRef.current = state;

  const currentScreenRef = useRef<AppScreen>(state.currentScreen);
  currentScreenRef.current = state.currentScreen;

  const modalState = useAppModalState();

  // Los tres canales de audio se guardan al mover los sliders y se recuperan al arrancar.
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          AUDIO_MIX_STORAGE_KEY,
          JSON.stringify({
            musicVolume: state.musicVolume,
            ambienceVolume: state.ambienceVolume,
            sfxVolume: state.sfxVolume,
          })
        );
      }
    } catch (_) {}
  }, [state.musicVolume, state.ambienceVolume, state.sfxVolume]);

  const makeSetter = useCallback(
    <K extends keyof UiNavigationReducerState>(
      key: K
    ): React.Dispatch<React.SetStateAction<UiNavigationReducerState[K]>> => {
      return (value) => {
        const prev = stateRef.current[key];
        const next =
          typeof value === 'function'
            ? (value as (p: UiNavigationReducerState[K]) => UiNavigationReducerState[K])(prev)
            : value;
        if (Object.is(prev, next)) return;
        stateRef.current = { ...stateRef.current, [key]: next };
        if (key === 'currentScreen') {
          currentScreenRef.current = next as AppScreen;
        }
        dispatch({ type: 'SET_FIELD', key, value: next });
      };
    },
    []
  );

  const clearInteriorDialogues = useCallback(() => {
    stateRef.current = {
      ...stateRef.current,
      activeCityDialogue: null,
      tavernActiveDialogue: null,
      isTavernContractBoardOpen: false,
      shopActiveDialogue: null,
      workshopActiveDialogue: null,
      coliseumActiveDialogue: null,
      isHouseDialogueOpen: false,
    };
    dispatch({ type: 'CLEAR_INTERIOR_DIALOGUES' });
  }, []);

  const setters = useMemo(
    () => ({
      setCurrentScreen: makeSetter('currentScreen'),
      setIsTopHudVisible: makeSetter('isTopHudVisible'),
      setDescFontSize: makeSetter('descFontSize'),
      setTitleSelectedIndex: makeSetter('titleSelectedIndex'),
      setIsMusicMuted: makeSetter('isMusicMuted'),
      setMusicVolume: makeSetter('musicVolume'),
      setAmbienceVolume: makeSetter('ambienceVolume'),
      setSfxVolume: makeSetter('sfxVolume'),
      setIsSfxMuted: makeSetter('isSfxMuted'),
      setPreviousScreenBeforeShop: makeSetter('previousScreenBeforeShop'),
      setPreviousScreenBeforeWorkshop: makeSetter('previousScreenBeforeWorkshop'),
      setPreviousScreenBeforeSpellbook: makeSetter('previousScreenBeforeSpellbook'),
      setPreviousScreenBeforeForge: makeSetter('previousScreenBeforeForge'),
      setIsCampaignLoadingActive: makeSetter('isCampaignLoadingActive'),
      setIsCityModelsReady: makeSetter('isCityModelsReady'),
      setIsCitySceneReady: makeSetter('isCitySceneReady'),
      setCitySceneError: makeSetter('citySceneError'),
      setCitySceneRetryKey: makeSetter('citySceneRetryKey'),
      setLoadingCampaignMeta: makeSetter('loadingCampaignMeta'),
      setIsCombatLoadingActive: makeSetter('isCombatLoadingActive'),
      setIsCombatBoardReady: makeSetter('isCombatBoardReady'),
      setCombatLoadingMeta: makeSetter('combatLoadingMeta'),
      setTavernActiveDialogue: makeSetter('tavernActiveDialogue'),
      setIsTavernContractBoardOpen: makeSetter('isTavernContractBoardOpen'),
      setIsHouseDialogueOpen: makeSetter('isHouseDialogueOpen'),
      setShopActiveDialogue: makeSetter('shopActiveDialogue'),
      setWorkshopActiveDialogue: makeSetter('workshopActiveDialogue'),
      setColiseumActiveDialogue: makeSetter('coliseumActiveDialogue'),
      setCurrentVisitedHouse: makeSetter('currentVisitedHouse'),
      setCityCameraAngle: makeSetter('cityCameraAngle'),
      setCityZoomLevel: makeSetter('cityZoomLevel'),
      setIsCityEditorOpen: makeSetter('isCityEditorOpen'),
      setCityEditorSelectedEntity: makeSetter('cityEditorSelectedEntity'),
      setCityEditorMoveOnFloorClick: makeSetter('cityEditorMoveOnFloorClick'),
      setCityEditorSnapToGrid: makeSetter('cityEditorSnapToGrid'),
      setCityEditorShowAllSections: makeSetter('cityEditorShowAllSections'),
      setLastCityPlayerPos: makeSetter('lastCityPlayerPos'),
      setActiveCityDialogue: makeSetter('activeCityDialogue'),
      setIsStoryCityMode: makeSetter('isStoryCityMode'),
      setActiveStoryId: makeSetter('activeStoryId'),
    }),
    [makeSetter]
  );

  const coreValue = useMemo<UiNavigationCoreContextValue>(
    () => ({
      currentScreenRef,
      setCurrentScreen: setters.setCurrentScreen,
    }),
    [setters.setCurrentScreen]
  );

  const value = useMemo<UiNavigationContextValue>(
    () => ({
      ...state,
      ...modalState,
      currentScreenRef,
      clearInteriorDialogues,
      ...setters,
    }),
    [state, modalState, clearInteriorDialogues, setters]
  );

  return (
    <UiNavigationCoreContext.Provider value={coreValue}>
      <UiNavigationContext.Provider value={value}>{children}</UiNavigationContext.Provider>
    </UiNavigationCoreContext.Provider>
  );
};

export function useUiNavigationCore(): UiNavigationCoreContextValue {
  const ctx = useContext(UiNavigationCoreContext) as UiNavigationCoreContextValue | null;
  if (!ctx) {
    throw new Error('useUiNavigationCore must be used inside UiNavigationProvider');
  }
  return ctx;
}

export function useUiNavigation(): UiNavigationContextValue {
  const ctx = useContext(UiNavigationContext) as UiNavigationContextValue | null;
  if (!ctx) {
    throw new Error('useUiNavigation must be used inside UiNavigationProvider');
  }
  return ctx;
}
