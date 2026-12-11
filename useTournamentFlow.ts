import { gameAudio, GameState } from './utils';
import { useStableCallback } from './useStableCallback';
import { getHouseSafeExitPos, ResidentialHouseData } from './MedievalHouse';
import { DEFAULT_CITY_HOUSES } from './cityLayoutData';
import type { TutorialCompletionModalData } from './CombatStateContext';
import { HouseTutorialLesson } from './houseTutorialsData';
import {
  computeAlleyClearBannerMessage,
  computeAlleyVictoryRewards,
  computeCampaignUnlockDecision,
  computeSurvivalWaveVictoryOutcome,
  computeTournamentFinalFirstClearOutcome,
  computeTournamentFinalRepeatOutcome,
  rollCampaign4RareMaterialDrop,
} from './campaignMatchRewards';
import {
  BankedCrestItem,
  BattleCombatStats,
  BattleRewardModalData,
  ColiseumDifficulty,
  DieData,
  Orb,
  UnitData,
} from './types';
import {
  TOURNAMENT_CONTENDERS_ROSTER,
  DUNGEON_LORDS_TOURNAMENT_ROSTER,
  RECRUIT_TOURNAMENT_ROSTER,
  SHADOW_THRONE_TOURNAMENT_ROSTER,
  ALLEY_OPPONENTS_ROSTER,
  DUNGEON_LORDS_QUALIFIERS_ROSTER,
  RECRUIT_PRACTICE_ROSTER,
  SHADOW_THRONE_PURGE_ROSTER,
  AlleyOpponent,
  TournamentContender,
  calculateGladiatorDuelRewards,
  calculateTournamentContenderExpReward,
} from './campaignData';
import { Achievement } from './TrophyModal';
import { CampaignProgressData } from './playerPersistenceStore';
import { EmergentGladiatorBark } from './useCombatResolution';
import { StoryEncounterCombatContext } from './storyModeTypes';
import { ClassicAchievementSnapshot, TieredAchievementSnapshot } from './achievementEvaluator';
import { DailyContract } from './TavernInterior';
import { CampaignExecutionStatus, CampaignRngState } from './useCampaignPersistence';
import { AppScreen } from './classicAchievementsData';
import type { SovereignUnlockOverrides } from './CampaignPlayerContext';
import type { CombatPhaseEvent, CombatTurnPhase } from './combatStateMachine';
import type {
  ModalEleccionDobleData,
  ModalEscaleraData,
  ModalLimiteCriaturasData,
  AscendedCutsceneData,
} from './useDiceAndSummoning';

export function getTournamentRosterForCampaign(campaignIdx: number): TournamentContender[] {
  if (campaignIdx === 1) return DUNGEON_LORDS_TOURNAMENT_ROSTER;
  if (campaignIdx === 2) return RECRUIT_TOURNAMENT_ROSTER;
  if (campaignIdx === 3) return SHADOW_THRONE_TOURNAMENT_ROSTER;
  return TOURNAMENT_CONTENDERS_ROSTER;
}

export function pickTournamentContenderForRound(
  roster: TournamentContender[],
  round: 1 | 2 | 3,
  defeatedIds: string[],
  nextCampaignRandom: (idx: number) => number,
  activeCampaignIndex: number
): TournamentContender {
  const contendersInRound = roster.filter((c) => c.phaseRound === round);
  const pool = contendersInRound.length > 0 ? contendersInRound : roster;
  const undefeatedPool = pool.filter((c) => !defeatedIds.includes(c.id));
  const candidates = undefeatedPool.length > 0 ? undefeatedPool : pool;
  return candidates[Math.floor(nextCampaignRandom(activeCampaignIndex) * candidates.length)];
}

export interface UseTournamentFlowParams {
  currentScreenRef: React.MutableRefObject<AppScreen>;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStatusRef: React.MutableRefObject<GameState['status']>;
  victoryHandledRef: React.MutableRefObject<boolean>;
  currentVisitedHouse: ResidentialHouseData | null;
  activeHouseTutorial: HouseTutorialLesson | null;
  setTutorialCompletionModal: React.Dispatch<
    React.SetStateAction<TutorialCompletionModalData | null>
  >;
  units: UnitData[];
  unitsRef: React.MutableRefObject<UnitData[]>;
  playerKingTookDamageRef: React.MutableRefObject<boolean>;
  setFichas: React.Dispatch<
    React.SetStateAction<{ J1: Record<number, number>; J2: Record<number, number> }>
  >;
  dispatchCombatPhase?: (event: CombatPhaseEvent) => CombatTurnPhase;
  setCombatLock: (locked: boolean) => void;
  isSurvivalMode: boolean;
  survivalDifficulty: ColiseumDifficulty;
  lastPlayedSurvivalDifficultyRef: React.MutableRefObject<ColiseumDifficulty>;
  survivalWave: number;
  setSurvivalWave: React.Dispatch<React.SetStateAction<number>>;
  isGladiatorDuelMode: boolean;
  gladiatorDuelRival: TournamentContender | null;
  gladiatorDuelHandicap: 'NORMAL' | 'HARD' | 'TITAN';
  setJustCrownedChampion: React.Dispatch<React.SetStateAction<boolean>>;
  activeTournamentContender: TournamentContender | null;
  setActiveTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  setPendingTournamentContender: React.Dispatch<React.SetStateAction<TournamentContender | null>>;
  activeAlleyOpponentRef: React.MutableRefObject<AlleyOpponent | null>;
  activeStoryEncounterRef: React.MutableRefObject<StoryEncounterCombatContext | null>;
  onRecordStoryVictory?: (storyCtx: StoryEncounterCombatContext) => void;
  currentOpponentId: string;
  playerDeck: DieData[];
  setPlayerDeck: React.Dispatch<React.SetStateAction<DieData[]>>;
  playerDeckRef: React.MutableRefObject<DieData[]>;
  setOrbBank: React.Dispatch<React.SetStateAction<Orb[]>>;
  orbBankRef: React.MutableRefObject<Orb[]>;
  setPlayerGold: React.Dispatch<React.SetStateAction<number>>;
  playerExp: number;
  setPlayerExp: React.Dispatch<React.SetStateAction<number>>;
  playerLevel: number;
  setPlayerLevel: React.Dispatch<React.SetStateAction<number>>;
  setMaxPlayerHp: React.Dispatch<React.SetStateAction<number>>;
  unlockedSpells: string[];
  setUnlockedSpells: React.Dispatch<React.SetStateAction<string[]>>;
  unlockedSpellsRef: React.MutableRefObject<string[]>;
  maxSpellSlots: number;
  setMaxSpellSlots: React.Dispatch<React.SetStateAction<number>>;
  maxSpellSlotsRef: React.MutableRefObject<number>;
  setForgeInventory: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  activeCampaignIndex: number;
  unlockedCampaigns: number[];
  setUnlockedCampaigns: React.Dispatch<React.SetStateAction<number[]>>;
  campaignsProgress: Record<number, CampaignProgressData>;
  setCampaignsProgress: React.Dispatch<React.SetStateAction<Record<number, CampaignProgressData>>>;
  campaignsProgressRef: React.MutableRefObject<Record<number, CampaignProgressData>>;
  campaignRngRef: React.MutableRefObject<Record<number, CampaignRngState>>;
  nextCampaignRandom: (idx: number) => number;
  syncCampaignRngToProgress: (idx: number) => void;
  campaignPhase: 'ALLEY' | 'TOURNAMENT';
  setCampaignPhase: React.Dispatch<React.SetStateAction<'ALLEY' | 'TOURNAMENT'>>;
  alleyCurrentFight: number;
  setAlleyCurrentFight: React.Dispatch<React.SetStateAction<number>>;
  tournamentRound: 1 | 2 | 3;
  setTournamentRound: React.Dispatch<React.SetStateAction<1 | 2 | 3>>;
  defeatedAlleyOpponents: string[];
  setDefeatedAlleyOpponents: React.Dispatch<React.SetStateAction<string[]>>;
  defeatedTournamentContenders: string[];
  setDefeatedTournamentContenders: React.Dispatch<React.SetStateAction<string[]>>;
  campaign1LossCount: number;
  setCampaign1LossCount: React.Dispatch<React.SetStateAction<number>>;
  restoreTournamentSnapshot: (campIdx?: number) => {
    restored: boolean;
    campaign1LossCount: number;
  };
  clearTournamentSnapshot: (campIdx?: number, options?: { resetRound?: boolean }) => void;
  setStatsWon: React.Dispatch<React.SetStateAction<number>>;
  statsWonRef: React.MutableRefObject<number>;
  setStatsCampaignLosses: React.Dispatch<React.SetStateAction<number>>;
  setStatsColiseumLosses: React.Dispatch<React.SetStateAction<number>>;
  survivalHighScore: number;
  setSurvivalHighScore: React.Dispatch<React.SetStateAction<number>>;
  survivalHighScoresByDifficultyRef: React.MutableRefObject<Record<ColiseumDifficulty, number>>;
  setSurvivalHighScoresByDifficulty: React.Dispatch<
    React.SetStateAction<Record<ColiseumDifficulty, number>>
  >;
  completedHouseTutorials: string[];
  setCompletedHouseTutorials: React.Dispatch<React.SetStateAction<string[]>>;
  setDailyContracts: React.Dispatch<React.SetStateAction<DailyContract[]>>;
  setAchievements: React.Dispatch<React.SetStateAction<Achievement[]>>;
  setAchievementsInternal: React.Dispatch<React.SetStateAction<Achievement[]>>;
  applyHeroExpAndComputeLevelUps: (
    exp: number,
    level: number,
    deltaExp: number
  ) => {
    nextExp: number;
    nextLevel: number;
    hasLeveledUp: boolean;
    gainedLevels: number[];
  };
  enqueueLevelUps: (levels: number[]) => void;
  syncSovereignUnlocksNow: (overrides?: SovereignUnlockOverrides) => void;
  syncAchievementsNow: (
    classicOverrides?: Partial<ClassicAchievementSnapshot>,
    tieredOverrides?: Partial<TieredAchievementSnapshot>
  ) => void;
  setVictoryAchievementModal: React.Dispatch<
    React.SetStateAction<{
      campaignIndex: number;
      title: string;
      badge: string;
      goldReward: number;
      specialBonus: string;
    } | null>
  >;
  setPendingRewardModal: React.Dispatch<React.SetStateAction<BattleRewardModalData | null>>;
  setLastVictoryGoldReward: React.Dispatch<React.SetStateAction<number | null>>;
  setLastVictoryExpReward: React.Dispatch<React.SetStateAction<number | null>>;
  setShowColiseumUnlockedHub: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSecretUnlockModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDefeatResultModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDrawResultModal: React.Dispatch<React.SetStateAction<boolean>>;
  setShowRetireConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  setHechizoEnEspera: React.Dispatch<React.SetStateAction<string | null>>;
  battleCombatStatsRef: React.MutableRefObject<BattleCombatStats>;
  setBattleCombatStats: React.Dispatch<React.SetStateAction<BattleCombatStats>>;
  setEmergentGladiatorBark: React.Dispatch<React.SetStateAction<EmergentGladiatorBark | null>>;
  hasTriggeredGladiatorBarkRef: React.MutableRefObject<boolean>;
  clearAiTimeouts: () => void;
  clearCombatFxTimeouts: () => void;
  scheduleCombatFxTimeout: (fn: () => void, delayMs: number) => void;
  triggerBattleMessage: (text: string, color?: string) => void;
  clearTransientFx?: () => void;
  setModalEleccionDoble: (val: ModalEleccionDobleData | null) => void;
  setModalEscalera: (val: ModalEscaleraData | null) => void;
  setModalLimiteCriaturas: (val: ModalLimiteCriaturasData | null) => void;
  setAscendedCutscene: React.Dispatch<React.SetStateAction<AscendedCutsceneData | null>>;
  registerAscendedCutsceneCloseCallback: (cb: (() => void) | null) => void;
  setSelectBankedCrestModal: React.Dispatch<
    React.SetStateAction<{ level: number; crests: BankedCrestItem[] } | null>
  >;
  clearRollDiceTimeout: () => void;
  cancelInvocation: () => void;
  clearSelection: () => void;
  clearResolutionRef: React.MutableRefObject<() => void>;
  resetSpellToConfirmRef: React.MutableRefObject<() => void>;
}

const EMPTY_FICHAS = {
  J1: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
  J2: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
};

export function useTournamentFlow(p: UseTournamentFlowParams) {
  const clearAllFichas = () => {
    p.setFichas({
      J1: { ...EMPTY_FICHAS.J1 },
      J2: { ...EMPTY_FICHAS.J2 },
    });
  };

  const handleStoryVictory = (
    storyCtx: StoryEncounterCombatContext,
    isUntouchableKing: boolean
  ) => {
    p.statsWonRef.current = p.statsWonRef.current + 1;
    p.setStatsWon((prev) => prev + 1);

    if (isUntouchableKing) {
      p.setAchievements((prev) =>
        prev.map((a) =>
          a.id === 'ach_untouchable_king' ? { ...a, progress: 1, isUnlocked: true } : a
        )
      );
      p.syncSovereignUnlocksNow({ hasUntouchableKingWin: true });
    }

    const rewardGold = storyCtx.encounter.rewardGold || 100;
    const rewardExp = storyCtx.encounter.rewardExp || 120;
    p.setPlayerGold((g) => g + rewardGold);
    p.setLastVictoryGoldReward(rewardGold);
    p.setLastVictoryExpReward(rewardExp);

    const { nextExp, nextLevel, hasLeveledUp, gainedLevels } =
      p.applyHeroExpAndComputeLevelUps(p.playerExp, p.playerLevel, rewardExp);
    p.setPlayerExp(nextExp);
    if (hasLeveledUp) {
      p.setPlayerLevel(nextLevel);
      p.enqueueLevelUps(gainedLevels);
      gameAudio.playLevelUpStinger();
    }

    p.onRecordStoryVictory?.(storyCtx);
    clearAllFichas();
    p.syncAchievementsNow();
    p.gameStatusRef.current = 'VICTORY';
    p.setGameState((prev) => ({
      ...prev,
      status: 'VICTORY',
      score: prev.score + 800,
    }));
    p.triggerBattleMessage(
      `📖 ¡CAPÍTULO SUPERADO: ${storyCtx.encounter.name.toUpperCase()}! (+${rewardGold} Oro • +${rewardExp} EXP)`,
      storyCtx.encounter.accentColor || '#fbbf24'
    );
  };

  const handleTutorialVictory = () => {
    const completedLesson = p.activeHouseTutorial!;
    const houseId = completedLesson.houseId;
    const resolvedHouse =
      p.currentVisitedHouse || DEFAULT_CITY_HOUSES.find((h) => h.id === houseId) || null;
    let updatedCount = p.completedHouseTutorials.length;
    let unlockedAllNow = false;

    if (!p.completedHouseTutorials.includes(houseId)) {
      const updated = [...p.completedHouseTutorials, houseId];
      p.setCompletedHouseTutorials(updated);
      updatedCount = updated.length;
      p.setAchievements((prev) =>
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
    const exitPosCoord = resolvedHouse ? getHouseSafeExitPos(resolvedHouse) : null;
    const congratulationText =
      completedLesson.completionQuote ||
      `¡Felicidades, Soberano! Has completado con éxito la lección «${completedLesson.title}».`;

    p.setCombatLock(true);
    p.triggerBattleMessage(
      `🎓 ¡Objetivo cumplido! ${residentName} se acerca para felicitarte...`,
      '#34d399'
    );
    p.scheduleCombatFxTimeout(() => {
      if (p.currentScreenRef.current !== 'COMBAT') return;
      p.setCombatLock(false);
      p.gameStatusRef.current = 'START';
      p.setGameState((prev) => (prev.status === 'START' ? prev : { ...prev, status: 'START' }));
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
        residentTitle: resolvedHouse?.resident.title || completedLesson.topic,
        residentTopic: resolvedHouse?.resident.topic || completedLesson.topic,
        residentColor: resolvedHouse?.resident.color || '#38bdf8',
        residentIcon: resolvedHouse?.resident.icon || '🎓',
        residentAvatarUrl: resolvedHouse?.resident.avatarUrl,
        congratulationText,
        unlockedAllTutorials: unlockedAllNow,
        totalCompleted: Math.min(12, updatedCount),
        exitPos: exitPosCoord as [number, number, number] | null,
      });
    }, 900);
  };

  const handleGladiatorDuelVictory = (isUntouchableKing: boolean) => {
    const rival = p.gladiatorDuelRival!;
    const {
      gold: rewardGold,
      exp: rewardExp,
      score: rewardScore,
    } = calculateGladiatorDuelRewards(p.gladiatorDuelHandicap);
    p.setPlayerGold((g) => g + rewardGold);
    p.setLastVictoryGoldReward(rewardGold);
    p.setLastVictoryExpReward(rewardExp);

    const { nextExp, nextLevel, hasLeveledUp, gainedLevels } =
      p.applyHeroExpAndComputeLevelUps(p.playerExp, p.playerLevel, rewardExp);
    p.setPlayerExp(nextExp);
    if (hasLeveledUp) {
      p.setPlayerLevel(nextLevel);
      p.enqueueLevelUps(gainedLevels);
      gameAudio.playLevelUpStinger();
      p.triggerBattleMessage(
        `🎉 ¡SUBIDA DE NIVEL EN EL COLISEO: RANGO ${nextLevel}${
          gainedLevels.length > 1 ? ` (+${gainedLevels.length} MEJORAS)` : ''
        }!`,
        '#10b981'
      );
    }

    p.setDefeatedTournamentContenders((prev) => Array.from(new Set([...prev, rival.id])));
    clearAllFichas();
    p.syncAchievementsNow();
    p.syncSovereignUnlocksNow({
      hasGladiatorDuelWin: true,
      hasUntouchableKingWin: isUntouchableKing,
    });
    p.gameStatusRef.current = 'VICTORY';
    p.setGameState((prev) => ({
      ...prev,
      status: 'VICTORY',
      score: prev.score + rewardScore,
    }));
    p.triggerBattleMessage(
      `⚔️ ¡HAS VENCIDO A ${rival.name.toUpperCase()}! (+${rewardGold} Oro • +${rewardExp} EXP)`,
      '#fbbf24'
    );
  };

  const handleSurvivalWaveVictory = (isUntouchableKing: boolean) => {
    const outcome = computeSurvivalWaveVictoryOutcome({
      survivalWave: p.survivalWave,
      survivalDifficulty: p.survivalDifficulty,
      currentHighScore: p.survivalHighScore,
      currentHighScoresByDiff: p.survivalHighScoresByDifficultyRef.current,
    });

    p.survivalHighScoresByDifficultyRef.current = outcome.nextHighScoresByDiff;
    p.setSurvivalHighScoresByDifficulty(outcome.nextHighScoresByDiff);
    p.setSurvivalWave(outcome.nextWave);
    p.setSurvivalHighScore(outcome.nextHighScore);
    p.lastPlayedSurvivalDifficultyRef.current = p.survivalDifficulty;
    p.setPlayerGold((g) => g + outcome.rewardWaveGold);
    p.setLastVictoryGoldReward(outcome.rewardWaveGold);

    if (outcome.grantsObsidian) {
      p.setForgeInventory((prev) => ({
        ...prev,
        obsidiana_sombras: (prev.obsidiana_sombras || 0) + 1,
      }));
      p.triggerBattleMessage('🎁 ¡BOTÍN DEL COLISEO: +1 Obsidiana de las Sombras!', '#c084fc');
    }

    p.setDailyContracts((prev) =>
      prev.map((c) =>
        c.id === 'contract_coliseum_gladiator'
          ? {
              ...c,
              currentCount: Math.min(c.targetCount, c.currentCount + 1),
              isCompleted: c.currentCount + 1 >= c.targetCount,
            }
          : c
      )
    );

    p.syncAchievementsNow(
      {
        survivalHighScore: outcome.nextHighScore,
        survivalWave: outcome.nextWave,
        isSurvivalMode: true,
      },
      {
        statsWon: p.statsWonRef.current,
        survivalHighScore: outcome.nextHighScore,
        survivalHighScoresByDifficulty: outcome.nextHighScoresByDiff,
        survivalWave: outcome.nextWave,
        isSurvivalMode: true,
        survivalDifficulty: p.survivalDifficulty,
      }
    );
    p.syncSovereignUnlocksNow({
      survivalHighScore: outcome.nextHighScore,
      survivalHighScoresByDifficulty: outcome.nextHighScoresByDiff,
      hasUntouchableKingWin: isUntouchableKing,
    });

    clearAllFichas();
    p.gameStatusRef.current = 'VICTORY';
    p.setGameState((prev) => ({
      ...prev,
      status: 'VICTORY',
      score: prev.score + outcome.scoreDelta,
    }));
    p.triggerBattleMessage(
      `🔥 ¡OLEADA ${p.survivalWave} SUPERADA [${p.survivalDifficulty}]! (+${outcome.rewardWaveGold} Oro)`,
      '#fbbf24'
    );
  };

  const handleAlleyVictory = (isUntouchableKing: boolean) => {
    let currentQualifiersRoster = ALLEY_OPPONENTS_ROSTER;
    if (p.activeCampaignIndex === 1) currentQualifiersRoster = DUNGEON_LORDS_QUALIFIERS_ROSTER;
    else if (p.activeCampaignIndex === 2) currentQualifiersRoster = RECRUIT_PRACTICE_ROSTER;
    else if (p.activeCampaignIndex === 3) currentQualifiersRoster = SHADOW_THRONE_PURGE_ROSTER;

    const oppIdx = Math.min(p.alleyCurrentFight - 1, currentQualifiersRoster.length - 1);
    const currentOpp =
      p.activeAlleyOpponentRef.current ||
      currentQualifiersRoster.find((o) => o.id === p.currentOpponentId) ||
      currentQualifiersRoster[oppIdx];
    const isCampCompleted = Boolean(p.campaignsProgress[p.activeCampaignIndex]?.completed);

    const rewards = computeAlleyVictoryRewards({
      activeCampaignIndex: p.activeCampaignIndex,
      alleyCurrentFight: p.alleyCurrentFight,
      playerLevel: p.playerLevel,
      currentOpp,
      isCampCompleted,
      randomFn: () => p.nextCampaignRandom(p.activeCampaignIndex),
    });

    p.setPlayerGold((g) => g + rewards.rewardGold);
    p.setLastVictoryGoldReward(rewards.rewardGold);
    if (currentOpp?.id) {
      p.setDefeatedAlleyOpponents((prev) =>
        prev.includes(currentOpp.id) ? prev : [...prev, currentOpp.id]
      );
    }

    if (rewards.forgeMaterialDrop) {
      const { matId, amount, name } = rewards.forgeMaterialDrop;
      p.setForgeInventory((prev) => ({
        ...prev,
        [matId]: (prev[matId] || 0) + amount,
      }));
      if (name) {
        p.triggerBattleMessage(`⚒️ ¡Material de Forja obtenido: +${amount} ${name}!`, '#c084fc');
      }
    }

    const { nextExp, nextLevel, hasLeveledUp, gainedLevels } =
      p.applyHeroExpAndComputeLevelUps(p.playerExp, p.playerLevel, rewards.rewardExp);
    p.setPlayerExp(nextExp);
    if (hasLeveledUp) {
      p.setPlayerLevel(nextLevel);
      gameAudio.playLevelUpStinger();
    }

    p.setPendingRewardModal({
      exp: rewards.rewardExp,
      gold: rewards.rewardGold,
      leveledUp: hasLeveledUp,
      newLevel: nextLevel,
      gainedLevels,
      randomDie: rewards.randomDie,
      randomOrb: rewards.randomOrb,
    });

    const isNewAlleyDefeat = Boolean(
      currentOpp?.id && !p.defeatedAlleyOpponents.includes(currentOpp.id)
    );
    const nextDefeatedList = isNewAlleyDefeat
      ? [...p.defeatedAlleyOpponents, currentOpp.id]
      : p.defeatedAlleyOpponents;

    if (p.campaignPhase === 'ALLEY') {
      if (nextDefeatedList.length >= 12) {
        p.setCampaignPhase('TOURNAMENT');
        p.setTournamentRound(1);
        const nextAlleyClearedProgress = {
          ...p.campaignsProgress,
          [p.activeCampaignIndex]: {
            ...p.campaignsProgress[p.activeCampaignIndex],
            status: (p.campaignsProgress[p.activeCampaignIndex]?.completed
              ? 'FINALIZADA'
              : 'EN_PROGRESO') as CampaignExecutionStatus,
            phase: 'TOURNAMENT' as const,
            fight: 12,
            defeated: nextDefeatedList,
            round: 1 as const,
          },
        };
        p.campaignsProgressRef.current = nextAlleyClearedProgress;
        p.setCampaignsProgress(nextAlleyClearedProgress);
        p.syncSovereignUnlocksNow({
          campaignsProgress: nextAlleyClearedProgress,
          hasUntouchableKingWin: isUntouchableKing,
        });
        if (!isCampCompleted) {
          p.setShowColiseumUnlockedHub(true);
          gameAudio.playLevelUpStinger();
        }
        p.triggerBattleMessage(
          computeAlleyClearBannerMessage(p.activeCampaignIndex, isCampCompleted),
          '#fbbf24'
        );
      } else {
        const nextFight = isNewAlleyDefeat
          ? Math.min(12, p.alleyCurrentFight + 1)
          : p.alleyCurrentFight;
        if (isNewAlleyDefeat) {
          p.setAlleyCurrentFight(nextFight);
        }
        p.setCampaignsProgress((prev) => ({
          ...prev,
          [p.activeCampaignIndex]: {
            ...prev[p.activeCampaignIndex],
            status: prev[p.activeCampaignIndex]?.completed ? 'FINALIZADA' : 'EN_PROGRESO',
            phase: 'ALLEY',
            fight: nextFight,
            defeated: nextDefeatedList,
            round: 1,
          },
        }));
      }
    } else {
      p.triggerBattleMessage(
        `⚔️ ¡Duelo de exhibición contra ${currentOpp?.name || 'el retador'} superado!`,
        '#fbbf24'
      );
    }
  };

  const handleTournamentVictory = (isUntouchableKing: boolean) => {
    const isCampAlreadyCompleted = Boolean(p.campaignsProgress[p.activeCampaignIndex]?.completed);
    const tourneyWinCount = p.campaignsProgress[p.activeCampaignIndex]?.completionsCount || 0;

    if (p.activeTournamentContender) {
      const contenderId = p.activeTournamentContender.id;
      p.setDefeatedTournamentContenders((prev) => Array.from(new Set([...prev, contenderId])));
    }
    const updatedDefeatedContenders = p.activeTournamentContender
      ? Array.from(new Set([...p.defeatedTournamentContenders, p.activeTournamentContender.id]))
      : p.defeatedTournamentContenders;

    if (!isCampAlreadyCompleted || tourneyWinCount === 0) {
      p.setPlayerGold((g) => g + 400);
      p.setLastVictoryGoldReward(400);
    } else {
      p.setLastVictoryGoldReward(0);
    }

    const isRepeatedTourney = isCampAlreadyCompleted && tourneyWinCount >= 1;
    const tourneyExpReward = calculateTournamentContenderExpReward(
      p.activeTournamentContender,
      p.activeCampaignIndex,
      isRepeatedTourney,
      p.tournamentRound
    );
    p.setLastVictoryExpReward(tourneyExpReward);
    const {
      nextExp: nextTourneyExp,
      nextLevel: nextTourneyLevel,
      hasLeveledUp: tourneyLeveledUp,
      gainedLevels: tourneyGainedLevels,
    } = p.applyHeroExpAndComputeLevelUps(p.playerExp, p.playerLevel, tourneyExpReward);
    p.setPlayerExp(nextTourneyExp);
    if (tourneyLeveledUp) {
      p.setPlayerLevel(nextTourneyLevel);
      p.enqueueLevelUps(tourneyGainedLevels);
      gameAudio.playLevelUpStinger();
      p.triggerBattleMessage(
        `🎉 ¡SUBIDA DE NIVEL EN EL TORNEO: RANGO ${nextTourneyLevel}${
          tourneyGainedLevels.length > 1 ? ` (+${tourneyGainedLevels.length} MEJORAS)` : ''
        }!`,
        '#10b981'
      );
    } else if (isRepeatedTourney && p.tournamentRound < 3) {
      p.triggerBattleMessage(
        `⚔️ ¡Victoria en la ronda del Torneo! (+${tourneyExpReward} EXP • El oro se entrega al ganar la Gran Final)`,
        '#38bdf8'
      );
    }

    if (p.tournamentRound === 1 || p.tournamentRound === 2) {
      const nextRound = (p.tournamentRound + 1) as 2 | 3;
      p.setTournamentRound(nextRound);
      p.campaignsProgressRef.current = {
        ...p.campaignsProgressRef.current,
        [p.activeCampaignIndex]: {
          ...p.campaignsProgressRef.current[p.activeCampaignIndex],
          phase: 'TOURNAMENT',
          round: nextRound,
        },
      };
      p.setCampaignsProgress((prev) => ({
        ...prev,
        [p.activeCampaignIndex]: {
          ...prev[p.activeCampaignIndex],
          phase: 'TOURNAMENT',
          round: nextRound,
        },
      }));
      p.setPendingTournamentContender(
        pickTournamentContenderForRound(
          getTournamentRosterForCampaign(p.activeCampaignIndex),
          nextRound,
          updatedDefeatedContenders,
          p.nextCampaignRandom,
          p.activeCampaignIndex
        )
      );
      return;
    }

    // Gran Final (Ronda 3) conquistada
    p.setPendingTournamentContender(null);
    p.clearTournamentSnapshot(p.activeCampaignIndex, { resetRound: true });
    p.setJustCrownedChampion(true);

    const completions = tourneyWinCount + 1;
    const finalizedCampaignEntry: CampaignProgressData = {
      status: 'FINALIZADA',
      phase: 'TOURNAMENT',
      fight: 12,
      defeated: p.defeatedAlleyOpponents,
      round: 1,
      completed: true,
      completionsCount: completions,
      claimedReward: true,
      campaignLosses: p.campaignsProgressRef.current[p.activeCampaignIndex]?.campaignLosses || 0,
      tournamentSavedSnapshot: null,
      rngState: p.campaignRngRef.current[p.activeCampaignIndex]
        ? { ...p.campaignRngRef.current[p.activeCampaignIndex] }
        : p.campaignsProgressRef.current[p.activeCampaignIndex]?.rngState || {
            seed: 849201,
            rollCount: 0,
            luckModifier: 1.0,
          },
    };
    const nextCampaignsProgress: Record<number, CampaignProgressData> = {
      ...p.campaignsProgressRef.current,
      [p.activeCampaignIndex]: finalizedCampaignEntry,
    };
    p.campaignsProgressRef.current = nextCampaignsProgress;
    p.setCampaignsProgress((prev) => ({
      ...prev,
      [p.activeCampaignIndex]: {
        ...finalizedCampaignEntry,
        campaignLosses:
          prev[p.activeCampaignIndex]?.campaignLosses || finalizedCampaignEntry.campaignLosses,
      },
    }));

    if (isRepeatedTourney) {
      const repeatOutcome = computeTournamentFinalRepeatOutcome({
        activeCampaignIndex: p.activeCampaignIndex,
        completions,
        randomFn: () => p.nextCampaignRandom(p.activeCampaignIndex),
      });
      p.setPlayerGold((g) => g + repeatOutcome.goldReward);
      p.setLastVictoryGoldReward(repeatOutcome.goldReward);
      if (repeatOutcome.grantedDie) {
        p.setPlayerDeck((prev) => [...prev, repeatOutcome.grantedDie!]);
      }
      if (repeatOutcome.grantedOrb) {
        p.setOrbBank((prev) => [...prev, repeatOutcome.grantedOrb!]);
      }
      p.setVictoryAchievementModal(repeatOutcome.modalData);
      p.triggerBattleMessage(
        `🏆 ¡Torneo conquistado nuevamente! +${repeatOutcome.goldReward} Oro y ${repeatOutcome.mediumBonusText}`,
        '#fbbf24'
      );
      return;
    }

    const firstClear = computeTournamentFinalFirstClearOutcome({
      activeCampaignIndex: p.activeCampaignIndex,
      currentMaxSpellSlots: p.maxSpellSlots,
      currentUnlockedSpells: p.unlockedSpells,
    });
    p.setPlayerGold((g) => g + firstClear.achGold);
    p.setLastVictoryGoldReward(400 + firstClear.achGold);
    p.setMaxPlayerHp((h) => h + firstClear.achHpBonus);
    if (firstClear.nextMaxSlots !== p.maxSpellSlots) {
      p.setMaxSpellSlots(firstClear.nextMaxSlots);
    }
    if (firstClear.nextUnlockedSpells !== p.unlockedSpells) {
      p.setUnlockedSpells(firstClear.nextUnlockedSpells);
    }

    const liveDeckNow = p.playerDeckRef.current.length > 0 ? p.playerDeckRef.current : p.playerDeck;
    const liveOrbBankNow = p.orbBankRef.current;
    const nextDeck = firstClear.grantedDie ? [...liveDeckNow, firstClear.grantedDie] : liveDeckNow;
    const nextOrbBank = firstClear.grantedOrb
      ? [...liveOrbBankNow, firstClear.grantedOrb]
      : liveOrbBankNow;
    if (firstClear.grantedDie) p.setPlayerDeck(nextDeck);
    if (firstClear.grantedOrb) p.setOrbBank(nextOrbBank);

    p.maxSpellSlotsRef.current = firstClear.nextMaxSlots;
    p.unlockedSpellsRef.current = firstClear.nextUnlockedSpells;

    p.syncAchievementsNow(
      {
        campaignsProgress: nextCampaignsProgress,
        playerDeck: nextDeck,
        orbBank: nextOrbBank,
        maxSpellSlots: firstClear.nextMaxSlots,
        unlockedSpells: firstClear.nextUnlockedSpells,
      },
      {
        statsWon: p.statsWonRef.current,
        campaignsProgress: nextCampaignsProgress,
        playerDeck: nextDeck,
        maxSpellSlots: firstClear.nextMaxSlots,
        unlockedSpells: firstClear.nextUnlockedSpells,
      }
    );
    p.syncSovereignUnlocksNow({
      campaignsProgress: nextCampaignsProgress,
      unlockedSpellsCount: firstClear.nextUnlockedSpells.length,
      hasUntouchableKingWin: isUntouchableKing,
    });
    p.setVictoryAchievementModal(firstClear.modalData);

    const unlockDecision = computeCampaignUnlockDecision(
      p.activeCampaignIndex,
      nextCampaignsProgress
    );
    if (unlockDecision.campaignsToUnlock.length > 0) {
      p.setUnlockedCampaigns((prev) =>
        Array.from(new Set([...prev, ...unlockDecision.campaignsToUnlock]))
      );
    }
    if (unlockDecision.message) {
      p.triggerBattleMessage(unlockDecision.message, unlockDecision.color);
    }
  };

  const handleDrawOutcome = () => {
    gameAudio.playConfirmSelect();
    if (p.activeStoryEncounterRef.current) {
      clearAllFichas();
      p.setShowDrawResultModal(true);
      p.gameStatusRef.current = 'START';
      p.setGameState((prev) => ({ ...prev, status: 'START' }));
      return;
    }

    if (
      !p.activeHouseTutorial &&
      !p.activeAlleyOpponentRef.current &&
      !p.isSurvivalMode &&
      !p.isGladiatorDuelMode &&
      p.campaignPhase === 'TOURNAMENT'
    ) {
      if (p.tournamentRound === 1) {
        p.clearTournamentSnapshot(p.activeCampaignIndex);
        p.setPendingTournamentContender(null);
        p.setActiveTournamentContender(null);
      } else if (p.activeTournamentContender) {
        p.setPendingTournamentContender(p.activeTournamentContender);
        p.setActiveTournamentContender(null);
      }
    }

    clearAllFichas();
    p.setShowDrawResultModal(true);
    p.gameStatusRef.current = 'START';
    p.setGameState((prev) => ({ ...prev, status: 'START' }));
  };

  const handleDefeatOutcome = () => {
    if (p.activeStoryEncounterRef.current) {
      gameAudio.playDefeatMotif();
      clearAllFichas();
      p.setShowDefeatResultModal(true);
      p.gameStatusRef.current = 'GAME_OVER';
      p.setGameState((prev) => ({ ...prev, status: 'GAME_OVER' }));
      return;
    }

    if (p.activeHouseTutorial) {
      // Las batallas tutoriales no computan como derrota militar
    } else if (p.isSurvivalMode || p.isGladiatorDuelMode) {
      p.setStatsColiseumLosses((prev) => prev + 1);
    } else {
      p.setStatsCampaignLosses((prev) => prev + 1);
      const currentCampEntry = p.campaignsProgressRef.current[p.activeCampaignIndex];
      const nextRngState = p.campaignRngRef.current[p.activeCampaignIndex]
        ? { ...p.campaignRngRef.current[p.activeCampaignIndex] }
        : currentCampEntry?.rngState || {
            seed: 849201,
            rollCount: 0,
            luckModifier: 1.0,
          };
      const nextCampEntry: CampaignProgressData = {
        ...currentCampEntry,
        campaignLosses: (currentCampEntry?.campaignLosses || 0) + 1,
        rngState: nextRngState,
      };
      p.campaignsProgressRef.current = {
        ...p.campaignsProgressRef.current,
        [p.activeCampaignIndex]: nextCampEntry,
      };
      p.setCampaignsProgress((prev) => ({
        ...prev,
        [p.activeCampaignIndex]: {
          ...prev[p.activeCampaignIndex],
          campaignLosses: (prev[p.activeCampaignIndex]?.campaignLosses || 0) + 1,
          rngState: nextRngState,
        },
      }));
    }

    let baseCampaign1LossCount = p.campaign1LossCount;
    if (
      !p.activeHouseTutorial &&
      !p.activeAlleyOpponentRef.current &&
      !p.isSurvivalMode &&
      !p.isGladiatorDuelMode &&
      p.campaignPhase === 'TOURNAMENT'
    ) {
      const rollbackResult = p.restoreTournamentSnapshot(p.activeCampaignIndex);
      if (rollbackResult.restored) {
        baseCampaign1LossCount = rollbackResult.campaign1LossCount;
      }
      p.setActiveTournamentContender(null);
      p.setPendingTournamentContender(null);
      p.setTournamentRound(1);
    }

    if (
      !p.activeHouseTutorial &&
      !p.isSurvivalMode &&
      !p.isGladiatorDuelMode &&
      p.activeCampaignIndex === 0
    ) {
      const nextCount = baseCampaign1LossCount + 1;
      p.setCampaign1LossCount(nextCount);
      if (nextCount >= 20 && !p.unlockedCampaigns.includes(2)) {
        p.setUnlockedCampaigns((prevUnlocked) => Array.from(new Set([...prevUnlocked, 2])));
        gameAudio.playVictoryFanfare();
        p.setShowSecretUnlockModal(true);
      }
    }

    gameAudio.playDefeatMotif();
    clearAllFichas();
    p.setShowDefeatResultModal(true);
    const nextLossStatus = p.activeHouseTutorial ? 'START' : 'GAME_OVER';
    p.gameStatusRef.current = nextLossStatus;
    p.setGameState((prev) => ({ ...prev, status: nextLossStatus }));
  };

  const handleMasterDefeated = useStableCallback((winner: 1 | 2 | 'DRAW') => {
    if (
      p.victoryHandledRef.current ||
      p.currentScreenRef.current !== 'COMBAT' ||
      p.gameStatusRef.current !== 'PLAYING'
    ) {
      return;
    }
    p.victoryHandledRef.current = true;
    p.dispatchCombatPhase?.({ type: 'RESOLVE_MATCH' });
    p.registerAscendedCutsceneCloseCallback(null);

    const isTutorialVictory = winner === 1 && Boolean(p.activeHouseTutorial);
    p.clearAiTimeouts();
    p.clearRollDiceTimeout();
    if (!isTutorialVictory) {
      p.clearCombatFxTimeouts();
      p.clearTransientFx?.();
    }
    p.clearResolutionRef.current();
    p.setBattleCombatStats({ ...p.battleCombatStatsRef.current });
    p.setEmergentGladiatorBark(null);
    p.hasTriggeredGladiatorBarkRef.current = false;
    p.setAscendedCutscene(null);
    p.setHechizoEnEspera(null);
    p.resetSpellToConfirmRef.current();
    p.setShowRetireConfirm(false);
    p.setSelectBankedCrestModal(null);
    p.setModalLimiteCriaturas(null);
    p.setModalEleccionDoble(null);
    p.setModalEscalera(null);
    p.clearSelection();
    p.cancelInvocation();
    p.setCombatLock(false);
    if (!p.activeStoryEncounterRef.current) {
      p.syncCampaignRngToProgress(p.activeCampaignIndex);
    }

    if (winner === 'DRAW') {
      handleDrawOutcome();
      return;
    }
    if (winner === 2) {
      handleDefeatOutcome();
      return;
    }

    gameAudio.playVictoryFanfare();
    const currentUnitsSnapshot = p.unitsRef.current.length > 0 ? p.unitsRef.current : p.units;
    const pKing = currentUnitsSnapshot.find((u) => u.dueño === 1 && u.esMaestra);
    const isUntouchableKing = Boolean(
      pKing && !p.playerKingTookDamageRef.current && pKing.hpActual >= pKing.hpMax
    );

    if (p.activeStoryEncounterRef.current) {
      handleStoryVictory(p.activeStoryEncounterRef.current, isUntouchableKing);
      return;
    }
    if (p.activeHouseTutorial) {
      handleTutorialVictory();
      return;
    }

    if (p.activeCampaignIndex === 3) {
      const rareDrop = rollCampaign4RareMaterialDrop(() =>
        p.nextCampaignRandom(p.activeCampaignIndex)
      );
      if (rareDrop) {
        p.setForgeInventory((inv) => ({
          ...inv,
          [rareDrop.matId]: (inv[rareDrop.matId] || 0) + 1,
        }));
        p.scheduleCombatFxTimeout(() => {
          gameAudio.playPowerupChime();
          p.triggerBattleMessage(
            `🎁 ¡BOTÍN RARO DE CAMPAÑA 4! Obtuviste: ${rareDrop.icon} ${rareDrop.name}`,
            rareDrop.color
          );
        }, 1500);
      }
    }

    p.statsWonRef.current = p.statsWonRef.current + 1;
    p.setStatsWon((prev) => prev + 1);

    if (isUntouchableKing) {
      p.setAchievements((prev) =>
        prev.map((a) =>
          a.id === 'ach_untouchable_king' ? { ...a, progress: 1, isUnlocked: true } : a
        )
      );
      p.syncSovereignUnlocksNow({ hasUntouchableKingWin: true });
    }

    if (p.isGladiatorDuelMode && p.gladiatorDuelRival) {
      handleGladiatorDuelVictory(isUntouchableKing);
      return;
    }

    if (p.isSurvivalMode) {
      handleSurvivalWaveVictory(isUntouchableKing);
      return;
    }

    if (isUntouchableKing) {
      p.setDailyContracts((prev) =>
        prev.map((c) =>
          c.id === 'contract_untouchable' ? { ...c, currentCount: 1, isCompleted: true } : c
        )
      );
    }

    if (p.activeCampaignIndex === 1) {
      p.setDailyContracts((prev) =>
        prev.map((c) =>
          c.id === 'contract_camp2_abyss'
            ? {
                ...c,
                currentCount: Math.min(c.targetCount, c.currentCount + 1),
                isCompleted: c.currentCount + 1 >= c.targetCount,
              }
            : c
        )
      );
    } else if (p.activeCampaignIndex === 3) {
      p.setDailyContracts((prev) =>
        prev.map((c) =>
          c.id === 'contract_camp4_shadow'
            ? {
                ...c,
                currentCount: Math.min(c.targetCount, c.currentCount + 1),
                isCompleted: c.currentCount + 1 >= c.targetCount,
              }
            : c
        )
      );
    }

    if (p.campaignPhase === 'ALLEY' || Boolean(p.activeAlleyOpponentRef.current)) {
      handleAlleyVictory(isUntouchableKing);
    } else {
      handleTournamentVictory(isUntouchableKing);
    }

    p.gameStatusRef.current = 'VICTORY';
    p.setGameState((prev) => ({
      ...prev,
      status: 'VICTORY',
      score: prev.score + 1000,
    }));
    clearAllFichas();
    p.syncCampaignRngToProgress(p.activeCampaignIndex);
  });

  return {
    handleMasterDefeated,
  };
}
