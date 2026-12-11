import { gameAudio, GameState } from './utils';
import {
  getHexDistance,
  HEX_GRID,
  HEX_MAP,
  PLAYER_MASTER_START_HEX,
  AI_MASTER_START_HEX,
} from './hexGrid';
import { isCombatEnvironmentLoadSettled } from './Game';
import { ResidentialHouseData, getHouseSafeExitPos } from './MedievalHouse';
import { DEFAULT_CITY_HOUSES } from './cityLayoutData';
import type { TutorialCompletionModalData } from './CombatStateContext';
import {
  HOUSE_TUTORIAL_LESSONS,
  HouseTutorialLesson,
  isHouseBattleLesson,
} from './houseTutorialsData';
import {
  prepareCombatSetup,
  generateAiCustomDeckAndProfile,
} from './combatSetupHelpers';
import { CombatPhaseEvent, CombatTurnPhase } from './combatStateMachine';
import {
  BattleCombatStats,
  ColiseumDifficulty,
  DieData,
  Orb,
  PlaygroundSdkLike,
  SpecialHexRune,
  UnitData,
} from './types';
import type { CombatLogEntry } from './BattleFeedbackContext';
import type { MasterCustomizationData } from './MasterPieceModal';
import type { SovereignUnlockOverrides } from './CampaignPlayerContext';
import {
  ALLEY_OPPONENTS_ROSTER,
  DUNGEON_LORDS_QUALIFIERS_ROSTER,
  RECRUIT_PRACTICE_ROSTER,
  SHADOW_THRONE_PURGE_ROSTER,
  TOURNAMENT_CONTENDERS_ROSTER,
  AlleyOpponent,
  TournamentContender,
} from './campaignData';
import { StoryEncounterCombatContext } from './storyModeTypes';
import { Achievement } from './TrophyModal';
import { TournamentRollbackSnapshot } from './playerPersistenceStore';
import { RARIDADES } from './gameCatalogData';
import { createDieInstance } from './itemIdUtils';
import { AiTactic } from './aiPlanner';
import { EmergentGladiatorBark } from './useCombatResolution';
import { resolveSovereignPassiveStats } from './sovereignPassives';
import { hasShieldOrb } from './tacticalCombatFormulas';
import { AppScreen } from './classicAchievementsData';
import {
  getTournamentRosterForCampaign,
  pickTournamentContenderForRound,
} from './useTournamentFlow';

export type TutorialAction =
  | 'ROLL_DICE'
  | 'SUMMON'
  | 'BANK_CREST'
  | 'MOVE'
  | 'ATTACK'
  | 'CAST_SPELL'
  | 'TRANSMUTE'
  | 'LADDER_CHOICE';

export interface UseCombatSetupParams {
  sdk: PlaygroundSdkLike | null;
  currentScreenRef: React.MutableRefObject<AppScreen>;
  setCurrentScreen: React.Dispatch<React.SetStateAction<AppScreen>>;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStatusRef: React.MutableRefObject<GameState['status']>;
  victoryHandledRef: React.MutableRefObject<boolean>;
  setLastCityPlayerPos: React.Dispatch<React.SetStateAction<[number, number, number]>>;
  currentVisitedHouse: ResidentialHouseData | null;
  activeHouseTutorial: HouseTutorialLesson | null;
  setActiveHouseTutorial: React.Dispatch<React.SetStateAction<HouseTutorialLesson | null>>;
  tutorialCurrentStep: number;
  setTutorialCurrentStep: React.Dispatch<React.SetStateAction<number>>;
  isTutorialBattleActiveRef: React.MutableRefObject<boolean>;
  tutorialSavedEquippedSpellsRef: React.MutableRefObject<string[] | null>;
  restoreTutorialEquippedSpells: () => void;
  setTutorialCompletionModal: React.Dispatch<
    React.SetStateAction<TutorialCompletionModalData | null>
  >;
  setUnits: React.Dispatch<React.SetStateAction<UnitData[]>>;
  unitsRef: React.MutableRefObject<UnitData[]>;
  playerKingTookDamageRef: React.MutableRefObject<boolean>;
  setFichas: React.Dispatch<
    React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  fichasRef: React.MutableRefObject<{ J1: Record<number, number>; J2: Record<number, number> }>;
  updateManaSync: (
    updater:
      | { J1: number; J2: number }
      | ((prev: { J1: number; J2: number }) => { J1: number; J2: number })
  ) => { J1: number; J2: number };
  jugadorActivoRef: React.MutableRefObject<1 | 2>;
  setJugadorActivo: React.Dispatch<React.SetStateAction<1 | 2>>;
  isAiRunningRef: React.MutableRefObject<boolean>;
  dispatchCombatPhase?: (event: CombatPhaseEvent) => CombatTurnPhase;
  setCombatLock: (locked: boolean) => void;
  setIsSurvivalMode: React.Dispatch<React.SetStateAction<boolean>>;
  survivalOriginScreen: 'CAMPAIGN_HUB' | 'COLISEUM_INTERIOR';
  combatOriginScreenRef: React.MutableRefObject<
    'CAMPAIGN_HUB' | 'CITY_EXPLORATION' | 'COLISEUM_INTERIOR' | 'STORY_MODE'
  >;
  survivalDifficulty: ColiseumDifficulty;
  setSurvivalDifficulty: React.Dispatch<React.SetStateAction<ColiseumDifficulty>>;
  lastPlayedSurvivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  survivalWave: number;
  setSurvivalWave: React.Dispatch<React.SetStateAction<number>>;
  setIsGladiatorDuelMode: React.Dispatch<React.SetStateAction<boolean>>;
  gladiatorDuelRival: TournamentContender | null;
  setGladiatorDuelRival: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  gladiatorDuelHandicap: 'NORMAL' | 'HARD' | 'TITAN';
  setGladiatorDuelHandicap: React.Dispatch<React.SetStateAction<'NORMAL' | 'HARD' | 'TITAN'>>;
  setJustCrownedChampion: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  pendingTournamentContender: TournamentContender | null;
  setPendingTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  setActiveAlleyOpponent: React.Dispatch<React.SetStateAction<AlleyOpponent | null>>;
  activeAlleyOpponentRef: React.MutableRefObject<AlleyOpponent | null>;
  setActiveStoryEncounter: React.Dispatch<
    React.SetStateAction<StoryEncounterCombatContext | null>
  >;
  activeStoryEncounterRef: React.MutableRefObject<StoryEncounterCombatContext | null>;
  setCurrentOpponentId: React.Dispatch<React.SetStateAction<string>>;
  lastChallengedNpcCoordRef: React.MutableRefObject<[number, number, number] | null>;
  playerDeck: DieData[];
  playerDeckRef: React.MutableRefObject<DieData[]>;
  playerName: string;
  playerLevel: number;
  maxPlayerHp: number;
  masterAtkBonus: number;
  masterStartingManaBonus: number;
  masterShieldChargeLevel: number;
  masterCustomization: MasterCustomizationData;
  equippedSpells: string[];
  setEquippedSpells: React.Dispatch<React.SetStateAction<string[]>>;
  activeCampaignIndex: number;
  nextCampaignRandom: (idx: number) => number;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  alleyCurrentFight: number;
  tournamentRound: 1 | 2 | 3;
  defeatedTournamentContenders: string[];
  tournamentSavedSnapshot: TournamentRollbackSnapshot | null;
  captureTournamentSnapshot: (campIdx?: number) => TournamentRollbackSnapshot;
  completedHouseTutorials: string[];
  setCompletedHouseTutorials: React.Dispatch<React.SetStateAction<string[]>>;
  setAchievementsInternal: React.Dispatch<React.SetStateAction<Achievement[]>>;
  syncSovereignUnlocksNow: (overrides?: SovereignUnlockOverrides) => void;
  checkDeckComplete: (destinationName?: string) => boolean;
  setIsCombatBoardReady: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCombatLoadingActive: React.Dispatch<React.SetStateAction<boolean>>;
  setCombatLoadingMeta: React.Dispatch<
    React.SetStateAction<{
      title: string;
      subtitle: string;
      accent: string;
      bgUrl?: string;
      bgCandidates?: string[];
    } | null>
  >;
  setLastVictoryGoldReward: React.Dispatch<React.SetStateAction<number | null>>;
  setLastVictoryExpReward: React.Dispatch<React.SetStateAction<number | null>>;
  setShowDefeatResultModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDrawResultModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowRetireConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  setLastPlayerMoveAction: React.Dispatch<
    React.SetStateAction<{ unitId: string; fromHex: number; toHex: number } | null>
  >;
  selectedUnitIdRef: React.MutableRefObject<string | null>;
  setSelectedUnitId: React.Dispatch<React.SetStateAction<string | null>>;
  cellMovRef: React.MutableRefObject<number[]>;
  setCellMov: React.Dispatch<React.SetStateAction<number[]>>;
  cellAtqRef: React.MutableRefObject<number[]>;
  setCellAtq: React.Dispatch<React.SetStateAction<number[]>>;
  setSpecialRunes: React.Dispatch<React.SetStateAction<SpecialHexRune[]>>;
  setHechizoEnEspera: React.Dispatch<React.SetStateAction<string | null>>;
  battleCombatStatsRef: React.MutableRefObject<BattleCombatStats>;
  setBattleCombatStats: React.Dispatch<React.SetStateAction<BattleCombatStats>>;
  setEmergentGladiatorBark: React.Dispatch<React.SetStateAction<EmergentGladiatorBark | null>>;
  hasTriggeredGladiatorBarkRef: React.MutableRefObject<boolean>;
  clearAiTimeouts: () => void;
  clearCombatFxTimeouts: () => void;
  scheduleCombatFxTimeout: (fn: () => void, delayMs: number) => void;
  triggerBattleMessage: (text: string, color?: string) => void;
  setCombatLog: React.Dispatch<React.SetStateAction<CombatLogEntry[]>>;
  clearTransientFx?: () => void;
  setDrawPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  drawPileRef: React.MutableRefObject<DieData[]>;
  setUsedPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  usedPileRef: React.MutableRefObject<DieData[]>;
  setAiDrawPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  aiDrawPileRef: React.MutableRefObject<DieData[]>;
  setAiUsedPile: React.Dispatch<React.SetStateAction<DieData[]>>;
  aiUsedPileRef: React.MutableRefObject<DieData[]>;
  registerAscendedCutsceneCloseCallback: (cb: (() => void) | null) => void;
  clearRollDiceTimeout: () => void;
  cancelInvocation: () => void;
  resetDiceAndSummonState: () => void;
  clearSelection: () => void;
  clearResolutionRef: React.MutableRefObject<() => void>;
  resetSpellToConfirmRef: React.MutableRefObject<() => void>;
  currentAiTacticRef: React.MutableRefObject<AiTactic>;
  currentAiSpellsRef: React.MutableRefObject<string[]>;
  checkTutorialStepProgressionRef: React.MutableRefObject<(actionDone: TutorialAction) => void>;
  initialBattleCombatStats: BattleCombatStats;
}

export function useCombatSetup(p: UseCombatSetupParams) {
  const resetCombatSessionState = () => {
    p.clearAiTimeouts();
    p.clearCombatFxTimeouts();
    p.clearTransientFx?.();
    p.clearResolutionRef.current();
    p.resetSpellToConfirmRef.current();
    p.resetDiceAndSummonState();

    p.victoryHandledRef.current = false;
    p.registerAscendedCutsceneCloseCallback(null);
    p.battleCombatStatsRef.current = p.initialBattleCombatStats;
    p.setBattleCombatStats(p.initialBattleCombatStats);
    p.dispatchCombatPhase?.({ type: 'RESET_SESSION' });
    p.setCombatLock(false);
    p.playerKingTookDamageRef.current = false;
    p.setJustCrownedChampion(false);
    p.setLastVictoryGoldReward(null);
    p.setLastVictoryExpReward(null);
    p.setLastPlayerMoveAction(null);

    const emptyFichas = {
      J1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
      J2: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
    };
    p.fichasRef.current = emptyFichas;
    p.setFichas(emptyFichas);

    p.jugadorActivoRef.current = 1;
    p.setJugadorActivo(1);
    p.isAiRunningRef.current = false;
    p.selectedUnitIdRef.current = null;
    p.setSelectedUnitId(null);
    p.cellMovRef.current = [];
    p.setCellMov([]);
    p.cellAtqRef.current = [];
    p.setCellAtq([]);
    p.setHechizoEnEspera(null);
    p.setShowRetireConfirm(false);
    p.setShowDefeatResultModal(false);
    p.setShowDrawResultModal(false);
    p.hasTriggeredGladiatorBarkRef.current = false;
    p.setEmergentGladiatorBark(null);
    p.setSpecialRunes([]);
    p.setCombatLog([]);
    p.setActiveTournamentContender(null);
    p.activeAlleyOpponentRef.current = null;
    p.setActiveAlleyOpponent(null);
    p.activeStoryEncounterRef.current = null;
    p.setActiveStoryEncounter(null);
  };

  const checkTutorialStepProgression = (actionDone: TutorialAction) => {
    if (!p.activeHouseTutorial || p.victoryHandledRef.current) return;
    const currentStepDef = p.activeHouseTutorial.guideSteps.find(
      (s) => s.stepNumber === p.tutorialCurrentStep
    );
    if (currentStepDef && currentStepDef.requiredAction === actionDone) {
      const nextStep = p.tutorialCurrentStep + 1;
      if (nextStep <= p.activeHouseTutorial.guideSteps.length) {
        p.setTutorialCurrentStep(nextStep);
        gameAudio.playPowerupChime();
        p.triggerBattleMessage(
          `✓ ¡Paso ${p.tutorialCurrentStep} completado! Siguiente instrucción lista`,
          '#34d399'
        );
      } else {
        const completedLesson = p.activeHouseTutorial;
        const houseId = completedLesson.houseId;
        const resolvedHouse =
          p.currentVisitedHouse || DEFAULT_CITY_HOUSES.find((h) => h.id === houseId) || null;
        let updatedCount = p.completedHouseTutorials.length;
        let unlockedAllNow = false;
        if (!p.completedHouseTutorials.includes(houseId)) {
          const updated = [...p.completedHouseTutorials, houseId];
          p.setCompletedHouseTutorials(updated);
          updatedCount = updated.length;
          p.setAchievementsInternal((prev) =>
            prev.map((a) =>
              a.id === 'ach_all_tutorials'
                ? { ...a, progress: Math.min(12, updated.length), isUnlocked: updated.length >= 12 }
                : a
            )
          );
          if (updated.length >= 12) {
            unlockedAllNow = true;
            p.syncSovereignUnlocksNow({ completedHouseTutorialsCount: updated.length });
          }
        }

        const residentName = resolvedHouse?.resident.name || 'El Instructor';
        const residentTitle = resolvedHouse?.resident.title || completedLesson.topic;
        const residentTopic = resolvedHouse?.resident.topic || completedLesson.topic;
        const residentColor = resolvedHouse?.resident.color || '#38bdf8';
        const residentIcon = resolvedHouse?.resident.icon || '🎓';
        const residentAvatarUrl = resolvedHouse?.resident.avatarUrl;
        const exitPosCoord = resolvedHouse ? getHouseSafeExitPos(resolvedHouse) : null;
        const congratulationText =
          completedLesson.completionQuote ||
          `¡Felicidades, ${p.playerName || 'Soberano'}! Has completado con éxito la lección «${completedLesson.title}».`;

        p.victoryHandledRef.current = true;
        p.setTutorialCurrentStep(nextStep);
        p.clearAiTimeouts();
        p.clearRollDiceTimeout();
        p.clearSelection();
        p.setHechizoEnEspera(null);
        p.resetSpellToConfirmRef.current();
        p.setCombatLock(true);
        gameAudio.playPowerupChime();
        p.triggerBattleMessage(
          `🎓 ¡Objetivo cumplido! ${residentName} se acerca para felicitarte...`,
          '#34d399'
        );

        // Pausa breve para que el jugador vea completarse su acción/hechizo en el tablero
        // antes de que aparezca el instructor felicitándolo.
        p.scheduleCombatFxTimeout(() => {
          if (p.currentScreenRef.current !== 'COMBAT') return;
          p.clearResolutionRef.current();
          p.setCombatLock(false);
          p.gameStatusRef.current = 'START';
          p.setGameState((prev) => (prev.status === 'START' ? prev : { ...prev, status: 'START' }));
          gameAudio.playVictoryFanfare();
          if (unlockedAllNow) {
            p.triggerBattleMessage(
              '🏆 ¡LOGRO Y AUREOLA DESBLOQUEADOS: GRAN ERUDITO Y AUREOLA REY CELESTE! (12/12 Lecciones)',
              '#fbbf24'
            );
          }
          p.setTutorialCompletionModal({
            houseId,
            lessonTitle: completedLesson.title,
            residentName,
            residentTitle,
            residentTopic,
            residentColor,
            residentIcon,
            residentAvatarUrl,
            congratulationText,
            unlockedAllTutorials: unlockedAllNow,
            totalCompleted: Math.min(12, updatedCount),
            exitPos: exitPosCoord,
          });
        }, 1100);
      }
    }
  };
  p.checkTutorialStepProgressionRef.current = checkTutorialStepProgression;

  const startHouseTutorialCombat = (house: ResidentialHouseData) => {
    if (!isHouseBattleLesson(house.id)) {
      gameAudio.playPowerupChime();
      p.triggerBattleMessage(
        `¡Recomendación de ${house.resident.name} asimilada!`,
        house.resident.color
      );
      return;
    }

    const lesson = HOUSE_TUTORIAL_LESSONS[house.id];
    if (!lesson) {
      p.isTutorialBattleActiveRef.current = false;
      return;
    }

    resetCombatSessionState();
    p.setPendingTournamentContender(null);
    p.setCurrentOpponentId('default');
    p.setIsSurvivalMode(false);
    p.setIsGladiatorDuelMode(false);
    p.setGladiatorDuelRival(null);
    p.isTutorialBattleActiveRef.current = true;

    const baseEquippedSpells =
      p.tutorialSavedEquippedSpellsRef.current !== null
        ? p.tutorialSavedEquippedSpellsRef.current
        : p.equippedSpells;
    if (house.id === 'house_6') {
      if (!baseEquippedSpells.includes('escudo')) {
        p.tutorialSavedEquippedSpellsRef.current = [...baseEquippedSpells];
        p.setEquippedSpells(
          ['escudo', ...baseEquippedSpells.filter((id) => id !== 'escudo')].slice(
            0,
            Math.max(baseEquippedSpells.length, 1)
          )
        );
        p.triggerBattleMessage(
          '🛡️ ¡Hechizo de Escudo equipado provisionalmente para la lección!',
          '#34d399'
        );
      } else {
        p.tutorialSavedEquippedSpellsRef.current = null;
      }
    } else if (house.id === 'house_7') {
      const hasOffensiveSpell = baseEquippedSpells.some((id) =>
        ['rayo', 'tormenta', 'ira_ra'].includes(id)
      );
      if (!hasOffensiveSpell) {
        p.tutorialSavedEquippedSpellsRef.current = [...baseEquippedSpells];
        p.setEquippedSpells(
          ['rayo', ...baseEquippedSpells.filter((id) => id !== 'rayo')].slice(
            0,
            Math.max(baseEquippedSpells.length, 1)
          )
        );
        p.triggerBattleMessage(
          '⚡ ¡Hechizo de Relámpago equipado provisionalmente para la lección!',
          '#38bdf8'
        );
      } else {
        p.tutorialSavedEquippedSpellsRef.current = null;
      }
    } else {
      p.restoreTutorialEquippedSpells();
    }

    p.setActiveHouseTutorial(lesson);
    p.setTutorialCurrentStep(1);

    const unlockedTutTitles = new Set(p.masterCustomization?.unlockedTitles || []);
    const unlockedTutHalos = new Set(
      (p.masterCustomization?.unlockedHalos || []).map((h: string) => h.toLowerCase())
    );
    const tutorialJ1Title =
      p.masterCustomization?.title && unlockedTutTitles.has(p.masterCustomization.title)
        ? p.masterCustomization.title
        : '';
    const tutorialJ1Halo =
      p.masterCustomization?.avatarColor &&
      unlockedTutHalos.has(p.masterCustomization.avatarColor.toLowerCase())
        ? p.masterCustomization.avatarColor
        : '';
    const tutorialJ1Passives = resolveSovereignPassiveStats(
      tutorialJ1Title || undefined,
      tutorialJ1Halo || undefined,
      p.playerLevel
    );

    const initialUnits: UnitData[] = [
      {
        id: 'master_j2',
        nombre: `INSTRUCTOR ${house.resident.name.toUpperCase().split(' ')[0]}`,
        nivel: 1,
        hpActual: 18,
        hpMax: 18,
        daño: 3,
        dueño: 2,
        posicion: AI_MASTER_START_HEX,
        yaSeMovio: false,
        esMaestra: true,
        esAscendido: false,
      },
      {
        id: 'master_j1',
        nombre: (tutorialJ1Title || p.playerName || 'SOBERANO (J1)').toUpperCase(),
        nivel: p.playerLevel,
        masterTitle: tutorialJ1Title || undefined,
        haloColor: tutorialJ1Halo || undefined,
        hpActual:
          p.maxPlayerHp +
          (p.masterCustomization?.attachedOrbs || []).reduce(
            (acc: number, o: Orb) => acc + (o.bonusHp || 0),
            0
          ) +
          tutorialJ1Passives.bonusHp,
        hpMax:
          p.maxPlayerHp +
          (p.masterCustomization?.attachedOrbs || []).reduce(
            (acc: number, o: Orb) => acc + (o.bonusHp || 0),
            0
          ) +
          tutorialJ1Passives.bonusHp,
        daño:
          6 +
          p.masterAtkBonus +
          (p.masterCustomization?.attachedOrbs || []).reduce(
            (acc: number, o: Orb) => acc + (o.bonusAtk || 0),
            0
          ) +
          tutorialJ1Passives.bonusAtk,
        dueño: 1,
        posicion: PLAYER_MASTER_START_HEX,
        yaSeMovio: false,
        esMaestra: true,
        esAscendido: false,
        equippedOrbs: [...(p.masterCustomization?.attachedOrbs || [])],
        ...(() => {
          const hasOrbShield = hasShieldOrb(p.masterCustomization?.attachedOrbs || []);
          const charges =
            p.masterShieldChargeLevel +
            (hasOrbShield ? 1 : 0) +
            tutorialJ1Passives.startingShieldCharges;
          return charges > 0
            ? { hasShield: true, shieldCharges: charges }
            : { hasShield: false, shieldCharges: 0 };
        })(),
      },
    ];

    const occupiedHexes = new Set<number>(initialUnits.map((u) => u.posicion));
    const pickValidFreeHex = (
      anchorHexId: number,
      preferredHexId?: number,
      preferForwardZ = true
    ): number | null => {
      if (
        preferredHexId !== undefined &&
        Boolean(HEX_MAP[preferredHexId]) &&
        !occupiedHexes.has(preferredHexId) &&
        getHexDistance(anchorHexId, preferredHexId) === 1
      ) {
        return preferredHexId;
      }
      const adjacentCandidates = HEX_GRID.filter(
        (c) =>
          Boolean(HEX_MAP[c.id]) &&
          !occupiedHexes.has(c.id) &&
          getHexDistance(anchorHexId, c.id) === 1
      ).sort((a, b) =>
        preferForwardZ
          ? a.worldZ - b.worldZ || Math.abs(a.worldX) - Math.abs(b.worldX)
          : b.worldZ - a.worldZ || Math.abs(a.worldX) - Math.abs(b.worldX)
      );
      if (adjacentCandidates.length > 0) {
        return adjacentCandidates[0].id;
      }
      const fallbackCandidates = HEX_GRID.filter(
        (c) => Boolean(HEX_MAP[c.id]) && !occupiedHexes.has(c.id)
      ).sort((a, b) => getHexDistance(anchorHexId, a.id) - getHexDistance(anchorHexId, b.id));
      return fallbackCandidates.length > 0 ? fallbackCandidates[0].id : null;
    };

    if (lesson.aiUnitsCount >= 2) {
      const dummy1Hex = pickValidFreeHex(AI_MASTER_START_HEX, 5, false);
      if (dummy1Hex !== null) {
        occupiedHexes.add(dummy1Hex);
        initialUnits.push({
          id: 'dummy_minion_1',
          nombre: 'Maniquí de Práctica 1',
          nivel: 1,
          hpActual: 6,
          hpMax: 6,
          daño: 2,
          dueño: 2,
          posicion: dummy1Hex,
          yaSeMovio: true,
          esMaestra: false,
          esAscendido: false,
        });
      }
      const dummy2Hex = pickValidFreeHex(AI_MASTER_START_HEX, 6, false);
      if (dummy2Hex !== null) {
        occupiedHexes.add(dummy2Hex);
        initialUnits.push({
          id: 'dummy_minion_2',
          nombre: 'Maniquí de Práctica 2',
          nivel: 1,
          hpActual: 6,
          hpMax: 6,
          daño: 2,
          dueño: 2,
          posicion: dummy2Hex,
          yaSeMovio: true,
          esMaestra: false,
          esAscendido: false,
        });
      }
    }

    if (house.id === 'house_7') {
      const spellTargetCandidates = HEX_GRID.filter((c) => {
        const distFromPlayerMaster = getHexDistance(PLAYER_MASTER_START_HEX, c.id);
        return (
          Boolean(HEX_MAP[c.id]) &&
          !occupiedHexes.has(c.id) &&
          distFromPlayerMaster >= 2 &&
          distFromPlayerMaster <= 3
        );
      }).sort(
        (a, b) =>
          getHexDistance(PLAYER_MASTER_START_HEX, a.id) -
            getHexDistance(PLAYER_MASTER_START_HEX, b.id) ||
          Math.abs(a.worldX) - Math.abs(b.worldX)
      );
      if (spellTargetCandidates.length > 0) {
        const spellDummyHex = spellTargetCandidates[0].id;
        occupiedHexes.add(spellDummyHex);
        initialUnits.push({
          id: 'dummy_spell_target',
          nombre: 'Maniquí Arcano',
          nivel: 1,
          hpActual: 6,
          hpMax: 6,
          daño: 2,
          dueño: 2,
          posicion: spellDummyHex,
          yaSeMovio: true,
          esMaestra: false,
          esAscendido: false,
        });
      }
    }

    if (house.id === 'house_5' || house.id === 'house_11') {
      const allyPracticeHex = pickValidFreeHex(PLAYER_MASTER_START_HEX, undefined, true);
      if (allyPracticeHex !== null) {
        occupiedHexes.add(allyPracticeHex);
        initialUnits.push({
          id: 'ally_practice_unit',
          nombre: 'Caballero Aliado',
          nivel: 3,
          hpActual: 10,
          hpMax: 10,
          daño: 4,
          dueño: 1,
          posicion: allyPracticeHex,
          yaSeMovio: false,
          esMaestra: false,
          esAscendido: false,
        });
        if (house.id === 'house_11') {
          const dummyTargetHex = pickValidFreeHex(allyPracticeHex, undefined, true);
          if (dummyTargetHex !== null) {
            occupiedHexes.add(dummyTargetHex);
            initialUnits.push({
              id: 'dummy_shield_target',
              nombre: 'Muñeco con Escudo',
              nivel: 2,
              hpActual: 8,
              hpMax: 8,
              daño: 2,
              dueño: 2,
              posicion: dummyTargetHex,
              yaSeMovio: true,
              esMaestra: false,
              esAscendido: false,
              hasShield: true,
            });
          }
        }
      }
    }

    p.setUnits(initialUnits);
    p.unitsRef.current = initialUnits;
    p.updateManaSync({ J1: lesson.startingMana, J2: 0 });

    const livePlayerDeck = p.playerDeckRef.current.length > 0 ? p.playerDeckRef.current : p.playerDeck;
    const activeDeck = livePlayerDeck.filter((d) => d.enMazo);
    const tutorialDeck = activeDeck.length > 0 ? [...activeDeck] : [...livePlayerDeck.slice(0, 24)];
    p.setDrawPile(tutorialDeck);
    p.drawPileRef.current = tutorialDeck;
    p.setUsedPile([]);
    p.usedPileRef.current = [];

    const tutorialAiDeck: DieData[] = Array.from({ length: 24 }, (_, idx) =>
      createDieInstance(
        {
          name: `Dado Instructor ${idx + 1}`,
          rarity: RARIDADES.NORMAL,
          level: 1,
          attachedOrbs: [],
          enMazo: true,
        },
        'ai_tut_die'
      )
    );
    p.setAiDrawPile(tutorialAiDeck);
    p.aiDrawPileRef.current = tutorialAiDeck;
    p.setAiUsedPile([]);
    p.aiUsedPileRef.current = [];
    p.currentAiTacticRef.current = 'BALANCED';
    p.currentAiSpellsRef.current = [];

    p.victoryHandledRef.current = false;
    p.dispatchCombatPhase?.({ type: 'BEGIN_COMBAT' });
    p.gameStatusRef.current = 'PLAYING';
    p.currentScreenRef.current = 'COMBAT';
    p.setCurrentScreen('COMBAT');
    p.setGameState((prev) => ({ ...prev, status: 'PLAYING' }));
    gameAudio.playConfirmSelect();
    p.triggerBattleMessage(
      `⚔️ ¡LECCIÓN PRÁCTICA: ${lesson.title.toUpperCase()}!`,
      house.resident.color
    );
  };

  const enterCombat = (
    opponentId = 'default',
    alleyOpp?: AlleyOpponent,
    tournamentContender?: TournamentContender,
    options?: {
      isSurvival?: boolean;
      survivalDiff?: ColiseumDifficulty;
      survivalWave?: number;
      isGladiatorDuel?: boolean;
      duelRival?: TournamentContender;
      duelHandicap?: 'NORMAL' | 'HARD' | 'TITAN';
    }
  ) => {
    if (!p.checkDeckComplete('combatir')) {
      return;
    }

    const prevScreen = p.currentScreenRef.current;
    resetCombatSessionState();

    p.restoreTutorialEquippedSpells();
    p.setActiveHouseTutorial(null);
    p.isTutorialBattleActiveRef.current = false;

    const nextIsSurvival =
      options?.isSurvival !== undefined
        ? Boolean(options.isSurvival)
        : opponentId.startsWith('survival_wave_');
    const nextIsGladiator =
      options?.isGladiatorDuel !== undefined
        ? Boolean(options.isGladiatorDuel)
        : opponentId.startsWith('duel_');
    const nextGladiatorRival = nextIsGladiator
      ? options?.duelRival !== undefined
        ? options.duelRival
        : p.gladiatorDuelRival
      : null;

    if (!nextIsSurvival) {
      p.setIsSurvivalMode(false);
    } else {
      p.setIsSurvivalMode(true);
      if (options?.survivalDiff) {
        p.setSurvivalDifficulty(options.survivalDiff);
        p.lastPlayedSurvivalDifficultyRef.current = options.survivalDiff;
      } else {
        p.lastPlayedSurvivalDifficultyRef.current = p.survivalDifficulty;
      }
      if (options?.survivalWave !== undefined) p.setSurvivalWave(options.survivalWave);
    }

    if (!nextIsGladiator) {
      p.setIsGladiatorDuelMode(false);
      p.setGladiatorDuelRival(null);
    } else {
      p.setIsGladiatorDuelMode(true);
      if (nextGladiatorRival) p.setGladiatorDuelRival(nextGladiatorRival);
      if (options?.duelHandicap) p.setGladiatorDuelHandicap(options.duelHandicap);
    }

    p.combatOriginScreenRef.current = nextIsSurvival
      ? p.survivalOriginScreen
      : nextIsGladiator ||
        prevScreen === 'COLISEUM_INTERIOR' ||
        Boolean(tournamentContender)
      ? 'COLISEUM_INTERIOR'
      : prevScreen === 'CITY_EXPLORATION'
      ? 'CITY_EXPLORATION'
      : 'CAMPAIGN_HUB';

    if (!tournamentContender || nextIsGladiator || nextIsSurvival) {
      p.setActiveTournamentContender(null);
    } else {
      p.setActiveTournamentContender(tournamentContender);
    }

    if (alleyOpp && !nextIsGladiator && !nextIsSurvival && !tournamentContender) {
      p.activeAlleyOpponentRef.current = alleyOpp;
      p.setActiveAlleyOpponent(alleyOpp);
    } else {
      p.activeAlleyOpponentRef.current = null;
      p.setActiveAlleyOpponent(null);
    }

    const setup = prepareCombatSetup(opponentId, alleyOpp, tournamentContender, options, {
      playerDeck: p.playerDeckRef.current.length > 0 ? p.playerDeckRef.current : p.playerDeck,
      playerName: p.playerName,
      playerLevel: p.playerLevel,
      maxPlayerHp: p.maxPlayerHp,
      masterAtkBonus: p.masterAtkBonus,
      masterStartingManaBonus: p.masterStartingManaBonus,
      masterShieldChargeLevel: p.masterShieldChargeLevel,
      masterCustomization: p.masterCustomization,
      activeCampaignIndex: p.activeCampaignIndex,
      randomFn: () => p.nextCampaignRandom(p.activeCampaignIndex),
      survivalWave: p.survivalWave,
      survivalDifficulty: p.survivalDifficulty,
      isSurvivalMode: nextIsSurvival,
      isGladiatorDuelMode: nextIsGladiator,
      gladiatorDuelRival: nextGladiatorRival,
      gladiatorDuelHandicap: options?.duelHandicap || p.gladiatorDuelHandicap,
      generateAiCustomDeckAndProfile,
    });

    p.setCurrentOpponentId(opponentId);
    p.currentAiTacticRef.current = setup.aiTactics;
    p.currentAiSpellsRef.current = setup.aiSpells;

    p.setDrawPile(setup.shuffledPlayerDeck);
    p.drawPileRef.current = setup.shuffledPlayerDeck;
    p.setUsedPile([]);
    p.usedPileRef.current = [];
    p.setAiDrawPile(setup.shuffledAiDeck);
    p.aiDrawPileRef.current = setup.shuffledAiDeck;
    p.setAiUsedPile([]);
    p.aiUsedPileRef.current = [];

    p.updateManaSync({ J1: setup.playerStartingMana, J2: setup.aiStartingMana });
    p.setSpecialRunes(setup.specialRunes);
    p.setUnits(setup.initialUnits);
    p.unitsRef.current = setup.initialUnits;

    p.setCombatLoadingMeta({
      title: setup.battleTitle,
      subtitle: setup.battleSubtitle,
      accent: setup.battleAccent,
      bgUrl: setup.battleBgUrl,
      bgCandidates: setup.battleBgCandidates,
    });
    p.setIsCombatBoardReady(isCombatEnvironmentLoadSettled());
    p.setIsCombatLoadingActive(true);

    p.victoryHandledRef.current = false;
    p.dispatchCombatPhase?.({ type: 'BEGIN_COMBAT' });
    p.gameStatusRef.current = 'PLAYING';
    p.currentScreenRef.current = 'COMBAT';
    p.setCurrentScreen('COMBAT');
    p.setGameState((prev) => ({ ...prev, status: 'PLAYING' }));
    if (p.sdk) p.sdk.startGame();
    gameAudio.playConfirmSelect();

    if (tournamentContender) {
      p.triggerBattleMessage(
        `¡${tournamentContender.difficulty.toUpperCase()}: ${tournamentContender.name.toUpperCase()}!`,
        '#f59e0b'
      );
    } else if (alleyOpp) {
      p.triggerBattleMessage(
        `¡CALLEJUELA (${p.alleyCurrentFight}/12): ${alleyOpp.name.toUpperCase()} [${alleyOpp.archetype}]!`,
        alleyOpp.avatarColor
      );
    } else {
      p.triggerBattleMessage('¡COMIENZA EL COMBATE DE ENTRENAMIENTO!', '#38bdf8');
    }
  };

  const startCampaignEncounter = (
    specificOppId?: string,
    npcWorldPos?: [number, number, number]
  ) => {
    if (!p.checkDeckComplete('entrar a la batalla')) {
      return;
    }

    if (npcWorldPos) {
      p.lastChallengedNpcCoordRef.current = npcWorldPos;
      p.setLastCityPlayerPos(npcWorldPos);
    }

    let currentQualifiersRoster = ALLEY_OPPONENTS_ROSTER;
    if (p.activeCampaignIndex === 1) currentQualifiersRoster = DUNGEON_LORDS_QUALIFIERS_ROSTER;
    else if (p.activeCampaignIndex === 2) currentQualifiersRoster = RECRUIT_PRACTICE_ROSTER;
    else if (p.activeCampaignIndex === 3) currentQualifiersRoster = SHADOW_THRONE_PURGE_ROSTER;
    const currentTournamentRoster = getTournamentRosterForCampaign(p.activeCampaignIndex);

    if (p.campaignPhase === 'ALLEY' || Boolean(specificOppId)) {
      let opponent: AlleyOpponent | undefined;
      if (specificOppId) {
        opponent = currentQualifiersRoster.find((o) => o.id === specificOppId);
      }
      if (!opponent) {
        const oppIdx = Math.min(p.alleyCurrentFight - 1, currentQualifiersRoster.length - 1);
        opponent = currentQualifiersRoster[oppIdx] || currentQualifiersRoster[0];
      }
      enterCombat(opponent.id, opponent);
    } else {
      if (p.tournamentRound === 1 && !p.tournamentSavedSnapshot) {
        p.captureTournamentSnapshot(p.activeCampaignIndex);
      }
      const contendersInRound = currentTournamentRoster.filter(
        (c) => c.phaseRound === p.tournamentRound
      );
      const plannedMatch =
        p.pendingTournamentContender &&
        contendersInRound.some((c) => c.id === p.pendingTournamentContender?.id)
          ? p.pendingTournamentContender
          : null;
      const contender =
        plannedMatch ||
        pickTournamentContenderForRound(
          currentTournamentRoster,
          p.tournamentRound,
          p.defeatedTournamentContenders,
          p.nextCampaignRandom,
          p.activeCampaignIndex
        );
      p.setPendingTournamentContender(null);
      p.setActiveTournamentContender(contender);
      enterCombat(contender.id, undefined, contender);
    }
  };

  const startStoryEncounter = (
    storyCtx: StoryEncounterCombatContext,
    fromStoryCity = false
  ) => {
    if (!p.checkDeckComplete('iniciar la batalla de historia')) {
      return;
    }

    resetCombatSessionState();
    p.restoreTutorialEquippedSpells();
    p.setActiveHouseTutorial(null);
    p.isTutorialBattleActiveRef.current = false;
    p.setIsSurvivalMode(false);
    p.setIsGladiatorDuelMode(false);
    p.setGladiatorDuelRival(null);
    p.setActiveTournamentContender(null);
    p.activeAlleyOpponentRef.current = null;
    p.setActiveAlleyOpponent(null);

    p.activeStoryEncounterRef.current = storyCtx;
    p.setActiveStoryEncounter(storyCtx);
    p.combatOriginScreenRef.current = fromStoryCity ? 'CITY_EXPLORATION' : 'STORY_MODE';

    const enc = storyCtx.encounter;
    const isTourneyEnc = enc.phaseType === 'TOURNAMENT';
    const matchedAlley = !isTourneyEnc
      ? ALLEY_OPPONENTS_ROSTER.find((o) => o.id === enc.linkedOpponentId) || {
          id: enc.linkedOpponentId,
          name: enc.name,
          title: enc.roleTitle,
          archetype: enc.archetype,
          description: enc.tacticalGuide,
          avatarColor: enc.accentColor,
          bannerColor: enc.accentColor,
          masterName: enc.name.toUpperCase(),
          masterHp: enc.masterHp,
          masterAtk: enc.masterAtk,
          deckTheme: enc.roleTitle,
          rewards: {
            exp: enc.rewardExp,
            gold: enc.rewardGold,
            diceOptions: [],
            orbsOptions: [],
            statUpgrade: { stat: 'MAX_HP' as const, label: '' },
          },
        }
      : undefined;

    const matchedTourney = isTourneyEnc
      ? TOURNAMENT_CONTENDERS_ROSTER.find((c) => c.id === enc.linkedOpponentId) || {
          id: enc.linkedOpponentId,
          name: enc.name,
          title: enc.roleTitle,
          lore: enc.tacticalGuide,
          quote: enc.dialogueSequence[0]?.text || '',
          difficulty:
            enc.tournamentRound === 3
              ? ('Gran Final' as const)
              : enc.tournamentRound === 2
              ? ('Semifinal' as const)
              : ('Cuartos de Final' as const),
          masterHp: enc.masterHp,
          masterAtk: enc.masterAtk,
          avatarColor: enc.accentColor,
          accentColor: enc.accentColor,
          specialAura: 'Aura del Torneo Oficial',
          dialoguePreCombat: enc.dialogueSequence[0]?.text || '',
          dialogueVictory: '',
          dialogueDefeat: '',
          phaseRound: enc.tournamentRound || 1,
          expReward: enc.rewardExp,
        }
      : undefined;

    const setup = prepareCombatSetup(
      enc.linkedOpponentId,
      matchedAlley,
      matchedTourney,
      undefined,
      {
        playerDeck: p.playerDeckRef.current.length > 0 ? p.playerDeckRef.current : p.playerDeck,
        playerName: p.playerName,
        playerLevel: p.playerLevel,
        maxPlayerHp: p.maxPlayerHp,
        masterAtkBonus: p.masterAtkBonus,
        masterStartingManaBonus: p.masterStartingManaBonus,
        masterShieldChargeLevel: p.masterShieldChargeLevel,
        masterCustomization: p.masterCustomization,
        activeCampaignIndex: 0,
        randomFn: Math.random,
        survivalWave: 1,
        survivalDifficulty: 'NORMAL',
        isSurvivalMode: false,
        isGladiatorDuelMode: false,
        gladiatorDuelRival: null,
        gladiatorDuelHandicap: 'NORMAL',
        generateAiCustomDeckAndProfile,
      }
    );

    p.setCurrentOpponentId(enc.linkedOpponentId);
    p.currentAiTacticRef.current = setup.aiTactics;
    p.currentAiSpellsRef.current = setup.aiSpells;

    p.setDrawPile(setup.shuffledPlayerDeck);
    p.drawPileRef.current = setup.shuffledPlayerDeck;
    p.setUsedPile([]);
    p.usedPileRef.current = [];
    p.setAiDrawPile(setup.shuffledAiDeck);
    p.aiDrawPileRef.current = setup.shuffledAiDeck;
    p.setAiUsedPile([]);
    p.aiUsedPileRef.current = [];

    p.updateManaSync({ J1: setup.playerStartingMana, J2: setup.aiStartingMana });
    p.setSpecialRunes(setup.specialRunes);
    p.setUnits(setup.initialUnits);
    p.unitsRef.current = setup.initialUnits;

    p.setCombatLoadingMeta({
      title: enc.name,
      subtitle: `Modo Historia • Acto ${enc.actNumber} (${enc.stageLabel})`,
      accent: enc.accentColor || setup.battleAccent,
      bgUrl: setup.battleBgUrl,
      bgCandidates: setup.battleBgCandidates,
    });
    p.setIsCombatBoardReady(isCombatEnvironmentLoadSettled());
    p.setIsCombatLoadingActive(true);

    p.victoryHandledRef.current = false;
    p.dispatchCombatPhase?.({ type: 'BEGIN_COMBAT' });
    p.gameStatusRef.current = 'PLAYING';
    p.currentScreenRef.current = 'COMBAT';
    p.setCurrentScreen('COMBAT');
    p.setGameState((prev) => ({ ...prev, status: 'PLAYING' }));
    if (p.sdk) p.sdk.startGame();
    gameAudio.playConfirmSelect();
    p.triggerBattleMessage(
      `📖 MODO HISTORIA (Acto ${enc.actNumber}): ¡${enc.name.toUpperCase()}!`,
      enc.accentColor || '#fbbf24'
    );
  };

  return {
    resetCombatSessionState,
    startHouseTutorialCombat,
    checkTutorialStepProgression,
    enterCombat,
    startCampaignEncounter,
    startStoryEncounter,
  };
}
