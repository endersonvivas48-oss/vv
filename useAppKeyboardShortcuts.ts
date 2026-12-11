import { useEffect, useRef } from 'react';
import { gameAudio } from './utils';
import { virtualInput } from './virtualInput';
import { CityDialogueData } from './types';
import { ResidentialHouseData, getHouseSafeExitPos } from './MedievalHouse';
import { TavernDialogueData } from './TavernInterior';
import { ShopDialogueData } from './ShopInterior';
import { WorkshopDialogueData } from './WorkshopInterior';
import { ColiseumDialogueData } from './ColiseumInterior';
import { AppScreen } from './classicAchievementsData';
import {
  ESCAPE_PRIORITY,
  hasActiveEscapeLayerAtLeast,
  useEscapeLayer,
} from './MenuShell';

export interface UseAppKeyboardShortcutsParams {
  currentScreen: AppScreen;
  currentScreenRef: React.MutableRefObject<AppScreen>;
  setCurrentScreen: React.Dispatch<React.SetStateAction<AppScreen>>;
  hasSavedGame: boolean;
  checkHasActualSavedGame: () => boolean;
  titleSelectedIndex: number;
  setTitleSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  isCampaignSelectorOpen: boolean;
  currentVisitedHouse: ResidentialHouseData | null;
  setIsGameMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowExitConfirmModal: React.Dispatch<React.SetStateAction<boolean>>;
  isHouseDialogueOpen: boolean;
  setIsHouseDialogueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeCityDialogue: CityDialogueData | null;
  setActiveCityDialogue: React.Dispatch<React.SetStateAction<CityDialogueData | null>>;
  tavernActiveDialogue: TavernDialogueData | null;
  setTavernActiveDialogue: React.Dispatch<React.SetStateAction<TavernDialogueData | null>>;
  isTavernContractBoardOpen: boolean;
  setIsTavernContractBoardOpen: React.Dispatch<React.SetStateAction<boolean>>;
  shopActiveDialogue: ShopDialogueData | null;
  setShopActiveDialogue: React.Dispatch<React.SetStateAction<ShopDialogueData | null>>;
  workshopActiveDialogue: WorkshopDialogueData | null;
  setWorkshopActiveDialogue: React.Dispatch<React.SetStateAction<WorkshopDialogueData | null>>;
  coliseumActiveDialogue: ColiseumDialogueData | null;
  setColiseumActiveDialogue: React.Dispatch<React.SetStateAction<ColiseumDialogueData | null>>;
  setLastCityPlayerPos: React.Dispatch<React.SetStateAction<[number, number, number]>>;
  loadSavedProgress: () => void;
  startNewCampaignFlow: () => void;
  launchSelectedCampaign: (indexToLaunch?: number, restartForce?: boolean) => void;
}

const MENU_TOGGLE_SCREENS: ReadonlySet<AppScreen> = new Set<AppScreen>([
  'COMBAT',
  'CITY_EXPLORATION',
  'TAVERN_INTERIOR',
  'SHOP_INTERIOR',
  'WORKSHOP_INTERIOR',
  'COLISEUM_INTERIOR',
]);

export function useAppKeyboardShortcuts(params: UseAppKeyboardShortcutsParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const { checkHasActualSavedGame } = params;

  const hasWorldDialogueOpen = Boolean(
    (params.currentScreen === 'CITY_EXPLORATION' && params.activeCityDialogue) ||
      (params.currentScreen === 'TAVERN_INTERIOR' &&
        (params.isTavernContractBoardOpen || params.tavernActiveDialogue)) ||
      (params.currentScreen === 'SHOP_INTERIOR' && params.shopActiveDialogue) ||
      (params.currentScreen === 'WORKSHOP_INTERIOR' && params.workshopActiveDialogue) ||
      (params.currentScreen === 'COLISEUM_INTERIOR' && params.coliseumActiveDialogue) ||
      (params.currentScreen === 'HOUSE_INTERIOR' && params.isHouseDialogueOpen)
  );

  // Capa 1 (WORLD_DIALOGUE): cierra diálogos 3D y tableros de contratos antes de abrir el Menú de Juego
  useEscapeLayer({
    enabled: hasWorldDialogueOpen,
    priority: ESCAPE_PRIORITY.WORLD_DIALOGUE,
    onEscape: (_e, control) => {
      const p = paramsRef.current;
      const scr = p.currentScreenRef.current;

      if (scr === 'CITY_EXPLORATION' && p.activeCityDialogue) {
        control.consume();
        gameAudio.playCrispClick();
        virtualInput.reset();
        p.setActiveCityDialogue(null);
      } else if (scr === 'TAVERN_INTERIOR' && p.isTavernContractBoardOpen) {
        control.consume();
        gameAudio.playCrispClick();
        virtualInput.reset();
        p.setIsTavernContractBoardOpen(false);
      } else if (scr === 'TAVERN_INTERIOR' && p.tavernActiveDialogue) {
        control.consume();
        gameAudio.playCrispClick();
        virtualInput.reset();
        p.setTavernActiveDialogue(null);
      } else if (scr === 'SHOP_INTERIOR' && p.shopActiveDialogue) {
        control.consume();
        gameAudio.playCrispClick();
        virtualInput.reset();
        p.setShopActiveDialogue(null);
      } else if (scr === 'WORKSHOP_INTERIOR' && p.workshopActiveDialogue) {
        control.consume();
        gameAudio.playCrispClick();
        virtualInput.reset();
        p.setWorkshopActiveDialogue(null);
      } else if (scr === 'COLISEUM_INTERIOR' && p.coliseumActiveDialogue) {
        control.consume();
        gameAudio.playCrispClick();
        virtualInput.reset();
        p.setColiseumActiveDialogue(null);
      } else if (scr === 'HOUSE_INTERIOR' && p.isHouseDialogueOpen) {
        control.consume();
        gameAudio.playCrispClick();
        virtualInput.reset();
        p.setIsHouseDialogueOpen(false);
      }
    },
  });

  // Capa 2 (SCREEN_FALLBACK): salir de interior de casa o abrir el Menú de Juego en escenas 3D
  useEscapeLayer({
    enabled:
      params.currentScreen === 'HOUSE_INTERIOR' || MENU_TOGGLE_SCREENS.has(params.currentScreen),
    priority: ESCAPE_PRIORITY.SCREEN_FALLBACK,
    onEscape: (_e, control) => {
      const p = paramsRef.current;
      const scr = p.currentScreenRef.current;

      if (scr === 'HOUSE_INTERIOR') {
        control.consume();
        gameAudio.playConfirmSelect();
        virtualInput.reset();
        if (p.currentVisitedHouse) {
          p.setLastCityPlayerPos(getHouseSafeExitPos(p.currentVisitedHouse));
        }
        p.setIsHouseDialogueOpen(false);
        p.setActiveCityDialogue(null);
        p.setCurrentScreen('CITY_EXPLORATION');
      } else if (MENU_TOGGLE_SCREENS.has(scr)) {
        control.consume();
        gameAudio.playCrispClick();
        p.setIsGameMenuOpen((prev) => !prev);
      }
    },
  });

  // Atajos globales NO-Escape (Splash, Selector de Campaña y Portada)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return;
      const p = paramsRef.current;
      const scr = p.currentScreenRef.current;

      if (scr === 'SPLASH') {
        if (
          e.repeat ||
          e.ctrlKey ||
          e.altKey ||
          e.metaKey ||
          e.key === 'Shift' ||
          e.key === 'Control' ||
          e.key === 'Alt' ||
          e.key === 'Meta' ||
          e.key === 'AltGraph' ||
          e.key === 'CapsLock' ||
          e.key === 'NumLock' ||
          e.key === 'ScrollLock' ||
          e.key === 'Tab' ||
          e.key === 'ContextMenu' ||
          e.key === 'PrintScreen' ||
          /^F\d{1,2}$/i.test(e.key) ||
          /^(Audio|Media|Launch|Browser)/i.test(e.key)
        ) {
          return;
        }
        if (
          e.key !== 'Enter' &&
          e.key !== ' ' &&
          e.key !== 'ArrowUp' &&
          e.key !== 'ArrowDown' &&
          e.key !== 'ArrowLeft' &&
          e.key !== 'ArrowRight' &&
          e.key.length !== 1
        ) {
          return;
        }
        e.preventDefault();
        gameAudio.playConfirmSelect();
        p.setCurrentScreen('TITLE');
        return;
      }

      if (p.isCampaignSelectorOpen) {
        if (hasActiveEscapeLayerAtLeast(ESCAPE_PRIORITY.CONFIRM_AND_ALERT)) {
          return;
        }
        const targetEl =
          e.target instanceof Element
            ? e.target
            : document.activeElement instanceof Element
              ? document.activeElement
              : null;
        const isInteractiveTarget = Boolean(
          targetEl &&
            targetEl.closest(
              'button, a, input, textarea, select, [role="button"], [contenteditable="true"]'
            )
        );
        if (isInteractiveTarget) {
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          p.launchSelectedCampaign();
          return;
        }
        return;
      }

      if (scr === 'TITLE' && !hasActiveEscapeLayerAtLeast(ESCAPE_PRIORITY.MODAL)) {
        const targetEl =
          e.target instanceof Element
            ? e.target
            : document.activeElement instanceof Element
              ? document.activeElement
              : null;
        const interactiveAncestor = targetEl
          ? (targetEl.closest(
              'button, a, input, textarea, select, [role="button"], [contenteditable="true"]'
            ) as HTMLElement | null)
          : null;
        const isInteractiveTarget = Boolean(interactiveAncestor);
        const hasActualSave = p.hasSavedGame && checkHasActualSavedGame();
        const optionCount = hasActualSave ? 3 : 2;
        const clampedCurrentIdx = Math.max(0, Math.min(p.titleSelectedIndex, optionCount - 1));
        if (e.key === 'ArrowDown' || e.key === 'Down') {
          e.preventDefault();
          if (interactiveAncestor && typeof interactiveAncestor.blur === 'function') {
            interactiveAncestor.blur();
          }
          gameAudio.playCrispClick();
          p.setTitleSelectedIndex((clampedCurrentIdx + 1) % optionCount);
        } else if (e.key === 'ArrowUp' || e.key === 'Up') {
          e.preventDefault();
          if (interactiveAncestor && typeof interactiveAncestor.blur === 'function') {
            interactiveAncestor.blur();
          }
          gameAudio.playCrispClick();
          p.setTitleSelectedIndex((clampedCurrentIdx - 1 + optionCount) % optionCount);
        } else if (!isInteractiveTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          const selIdx = clampedCurrentIdx;
          if (hasActualSave) {
            if (selIdx === 0) {
              p.loadSavedProgress();
            } else if (selIdx === 1) {
              p.startNewCampaignFlow();
            } else {
              gameAudio.playCrispClick();
              p.setShowExitConfirmModal(true);
            }
          } else {
            if (selIdx === 0) {
              p.startNewCampaignFlow();
            } else {
              gameAudio.playCrispClick();
              p.setShowExitConfirmModal(true);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [checkHasActualSavedGame]);
}
