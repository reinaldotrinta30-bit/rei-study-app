import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import {
  detectIslandTheme,
  type IslandArchetype,
  type IslandThemeId,
} from './islandThemes';

export type GamificationPreset = 'flexible' | 'balanced' | 'challenging' | 'custom';
export type BatchMode = 'single' | 'progressive' | 'fixed';
export type StageStatus = 'locked' | 'available' | 'in_progress' | 'completed' | 'specialist';
export type MasteryTier = 'none' | 'bronze' | 'silver' | 'gold' | 'specialist';
export type UnlockMode = 'sequential' | 'topics_free' | 'all_free';

export interface GamificationRules {
  batchMode: BatchMode;
  progressiveSizes: number[]; // Ex: [20, 35, 50]
  fixedBatchSize: number;     // Ex: 25
  shuffleFirstRun: boolean;
  adaptiveRebalanceOnRepeat: boolean;
  completionMode: 'all_items' | 'min_threshold';
  minQuestions: number;
  minAccuracy: number;        // 0 - 100
  minFlashcards: number;
  requireSequential: boolean;
  unlockMode?: UnlockMode;
  specialistRunsRequired: number; // Quantas rodadas com 100% para virar Especialista
  starThresholds: {
    one: number;
    two: number;
    three: number;
  };
  countHistoricalAttempts: boolean;
}

export interface CustomStageConfig {
  id: string;
  disciplineId: string;
  topicId?: string | null;
  customTitle?: string;
  batchModeOverride?: BatchMode;
  batchSizesOverride?: number[];
  minAccuracyOverride?: number;
}

export interface CustomJourneyStructure {
  disciplineOrder?: string[];
  stages?: CustomStageConfig[];
  topicOverrides?: Record<
    string,
    {
      batchMode?: BatchMode;
      progressiveSizes?: number[];
      fixedBatchSize?: number;
    }
  >;
  disciplineThemes?: Record<string, IslandThemeId>;
}

export interface StageCheckpoint {
  queueQuestionIds: string[];
  queueFlashcardIds: string[];
  answeredQuestionIds: string[];
  correctQuestionIds: string[];
  wrongQuestionIds: string[];
  reviewedFlashcardIds: string[];
  masteredFlashcardIds: string[];
  doubtFlashcardIds: string[];
  wrongFlashcardIds: string[];
  startedAt?: number;
  lastActivityAt?: number;
  rebalancedCount?: number;
}

export interface BiomeMeta {
  id: string;
  label: string;
  badge: string;
  primary: string;
  secondary: string;
  glow: string;
  pathActive: string;
  pathLocked: string;
  bgGradient: string;
  iconKey: 'finance' | 'social' | 'law' | 'language' | 'math' | 'tech' | 'world' | 'crown';
  themeId?: IslandThemeId;
  archetype?: IslandArchetype;
}

export interface ComputedStage {
  stageKey: string;
  disciplineId: string;
  topicId: string | null;
  title: string;
  subtitle: string;
  levelIndex: number;
  totalLevelsInGroup: number;
  isBoss: boolean;
  status: StageStatus;
  stars: number;
  masteryTier: MasteryTier;
  runsCompleted: number;
  perfectRuns: number;
  specialistRunsRequired: number;
  bestAccuracy: number;
  totalQuestions: number;
  totalFlashcards: number;
  answeredQuestions: number;
  correctQuestions: number;
  reviewedFlashcards: number;
  remainingQuestionIds: string[];
  remainingFlashcardIds: string[];
  allQuestionIds: string[];
  allFlashcardIds: string[];
  avgDifficulty: number;
  progressPercent: number;
  progressRecordId?: string;
}

export interface ComputedWorld {
  disciplineId: string;
  name: string;
  biome: BiomeMeta;
  customThemeId?: IslandThemeId | null;
  stages: ComputedStage[];
  bossStage: ComputedStage | null;
  completedStages: number;
  specialistStages: number;
  totalStages: number;
  earnedStars: number;
  maxStars: number;
  progressPercent: number;
  isWorldSpecialist: boolean;
  isUnlocked: boolean;
}

export interface GamifiedMapData {
  journey: {
    id: string;
    trackId: string;
    name: string;
    mode: 'original' | 'custom';
    preset: GamificationPreset;
    rules: GamificationRules;
    structure: CustomJourneyStructure;
  };
  allJourneys: Array<{
    id: string;
    name: string;
    mode: 'original' | 'custom';
    preset: GamificationPreset;
    isActive: boolean;
  }>;
  trackBiome: BiomeMeta;
  worlds: ComputedWorld[];
  medals: GamificationMedal[];
  reviewMissions: ReviewMission[];
  summary: {
    totalStars: number;
    maxStars: number;
    completedStages: number;
    specialistStages: number;
    totalStages: number;
    completedWorlds: number;
    totalWorlds: number;
    overallPercent: number;
    userElo: number;
    totalQuestionsAnswered: number;
    totalFlashcardsReviewed: number;
    studyStreakDays: number;
    unlockedMedalsCount: number;
  };
}

export interface GamificationMedal {
  id: string;
  title: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold' | 'legendary';
  iconKey: 'rocket' | 'star' | 'target' | 'crown' | 'trophy' | 'flame' | 'brain' | 'swords' | 'shield' | 'award';
  current: number;
  target: number;
  unlocked: boolean;
}

export interface ReviewMission {
  id: 'error_rescue' | 'fsrs_due' | 'attention_focus';
  title: string;
  subtitle: string;
  badge: string;
  launchType: 'questions' | 'flashcards' | 'mix';
  itemIds: string[];
  questionIds: string[];
  flashcardIds: string[];
  urgency: 'high' | 'medium' | 'normal';
}

export interface PendingCelebration {
  journeyId: string;
  stageKey: string;
  stageTitle: string;
  isBoss: boolean;
  starsEarned: number;
  accuracy: number;
  becameSpecialist: boolean;
  timestamp: number;
}

// =========================================================
// PRESETS DE DIFICULDADE
// =========================================================
export const GAMIFICATION_PRESETS: Record<
  Exclude<GamificationPreset, 'custom'>,
  { label: string; description: string; rules: GamificationRules }
> = {
  flexible: {
    label: 'Flexível',
    description: 'Lotes menores, exploração livre entre fases e 2 rodadas perfeitas para Especialista.',
    rules: {
      batchMode: 'progressive',
      progressiveSizes: [15, 25, 40],
      fixedBatchSize: 20,
      shuffleFirstRun: false,
      adaptiveRebalanceOnRepeat: true,
      completionMode: 'all_items',
      minQuestions: 10,
      minAccuracy: 60,
      minFlashcards: 5,
      requireSequential: false,
      specialistRunsRequired: 2,
      starThresholds: { one: 60, two: 78, three: 90 },
      countHistoricalAttempts: false,
    },
  },
  balanced: {
    label: 'Equilibrada',
    description: 'Níveis progressivos (20 → 35 → 50), avanço sequencial e 3 rodadas perfeitas para Especialista.',
    rules: {
      batchMode: 'progressive',
      progressiveSizes: [20, 35, 50],
      fixedBatchSize: 25,
      shuffleFirstRun: true,
      adaptiveRebalanceOnRepeat: true,
      completionMode: 'all_items',
      minQuestions: 20,
      minAccuracy: 75,
      minFlashcards: 10,
      requireSequential: true,
      specialistRunsRequired: 3,
      starThresholds: { one: 70, two: 82, three: 92 },
      countHistoricalAttempts: false,
    },
  },
  challenging: {
    label: 'Desafiadora',
    description: 'Lotes maiores, exigência alta (85%+) e 4 rodadas com 100% para título de Especialista.',
    rules: {
      batchMode: 'progressive',
      progressiveSizes: [25, 45, 70],
      fixedBatchSize: 35,
      shuffleFirstRun: true,
      adaptiveRebalanceOnRepeat: true,
      completionMode: 'all_items',
      minQuestions: 25,
      minAccuracy: 85,
      minFlashcards: 12,
      requireSequential: true,
      specialistRunsRequired: 4,
      starThresholds: { one: 80, two: 90, three: 96 },
      countHistoricalAttempts: false,
    },
  },
};

export const ROMAN_LEVELS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function toRomanLevel(n: number): string {
  return ROMAN_LEVELS[n - 1] || `${n}`;
}

function safeJsonParse<T>(val: any, fallback: T): T {
  if (!val) return fallback;
  if (typeof val === 'object') return val as T;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

export function normalizeRules(raw: any, preset: GamificationPreset = 'balanced'): GamificationRules {
  const basePreset = preset === 'custom' ? 'balanced' : preset;
  const defaults = GAMIFICATION_PRESETS[basePreset].rules;
  const parsed = safeJsonParse<Partial<GamificationRules>>(raw, {});
  return {
    ...defaults,
    ...parsed,
    progressiveSizes:
      Array.isArray(parsed.progressiveSizes) && parsed.progressiveSizes.length > 0
        ? parsed.progressiveSizes.map((n) => Math.max(5, Number(n) || 20))
        : defaults.progressiveSizes,
    starThresholds: {
      ...defaults.starThresholds,
      ...(parsed.starThresholds || {}),
    },
  };
}

// =========================================================
// DETECÇÃO INTELIGENTE DE BIOMAS (TRILHA & DISCIPLINA)
// =========================================================
export function detectBiome(
  name: string,
  fallbackSeed = 0,
  explicitThemeId?: IslandThemeId | null
): BiomeMeta {
  const theme = detectIslandTheme(name, fallbackSeed, explicitThemeId);
  return {
    id: theme.legacyBiomeId,
    label: theme.label,
    badge: theme.badge,
    primary: theme.palette.primary,
    secondary: theme.palette.secondary,
    glow: theme.palette.glow,
    pathActive: theme.palette.pathActive,
    pathLocked: theme.palette.pathLocked,
    bgGradient: theme.palette.bgGradient,
    iconKey: theme.iconKey,
    themeId: theme.id,
    archetype: theme.archetype,
  };
}

// =========================================================
// DIFICULDADE REAL UNIFICADA (MODO NORMAL + GAMIFICADO)
// =========================================================
interface ItemDifficultyInfo {
  score: number; // maior = mais difícil
  hasHistory: boolean;
  attempts: number;
  wrongCount: number;
  accuracy: number;
}

function buildDifficultyMap(
  allQuestions: any[],
  allAttempts: any[],
  allReviews: any[]
): Map<string, ItemDifficultyInfo> {
  const attemptsByItem = new Map<string, { total: number; wrong: number; recentWrong: number }>();

  // Ordena tentativas da mais recente para mais antiga para dar peso extra a erros recentes
  const sortedAttempts = [...allAttempts].sort(
    (a, b) => (b.createdAt || b._raw?.created_at || 0) - (a.createdAt || a._raw?.created_at || 0)
  );

  for (const att of sortedAttempts) {
    const itemId = att.itemId || att._raw?.item_id || att.questionId || att._raw?.question_id;
    if (!itemId) continue;
    const prev = attemptsByItem.get(itemId) || { total: 0, wrong: 0, recentWrong: 0 };
    const isCorrect = Boolean(att.isCorrect ?? att._raw?.is_correct);
    prev.total += 1;
    if (!isCorrect) {
      prev.wrong += 1;
      if (prev.total <= 3) prev.recentWrong += 1;
    }
    attemptsByItem.set(itemId, prev);
  }

  const reviewsByItem = new Map<string, any>();
  for (const r of allReviews) {
    const itemId = r.itemId || r._raw?.item_id;
    if (itemId) reviewsByItem.set(itemId, r);
  }

  const map = new Map<string, ItemDifficultyInfo>();

  for (const q of allQuestions) {
    const baseElo = Number(q.eloRating ?? q._raw?.elo_rating ?? 1000);
    if (q.type === 'flashcard') {
      const rev = reviewsByItem.get(q.id);
      if (rev) {
        const lapses = Number(rev.lapses ?? rev._raw?.lapses ?? 0);
        const diff = Number(rev.difficulty ?? rev._raw?.difficulty ?? 5);
        const reps = Number(rev.reps ?? rev._raw?.reps ?? 0);
        const score = 1000 + lapses * 140 + diff * 35 - Math.min(reps * 20, 120);
        map.set(q.id, {
          score,
          hasHistory: reps > 0,
          attempts: reps,
          wrongCount: lapses,
          accuracy: reps > 0 ? Math.round(((reps - Math.min(reps, lapses)) / reps) * 100) : 100,
        });
      } else {
        map.set(q.id, { score: 1000, hasHistory: false, attempts: 0, wrongCount: 0, accuracy: 0 });
      }
    } else {
      const att = attemptsByItem.get(q.id);
      if (att && att.total > 0) {
        const errorRate = att.wrong / att.total;
        const score = baseElo + errorRate * 420 - (1 - errorRate) * 160 + att.recentWrong * 65;
        map.set(q.id, {
          score,
          hasHistory: true,
          attempts: att.total,
          wrongCount: att.wrong,
          accuracy: Math.round(((att.total - att.wrong) / att.total) * 100),
        });
      } else {
        map.set(q.id, { score: baseElo, hasHistory: false, attempts: 0, wrongCount: 0, accuracy: 0 });
      }
    }
  }

  return map;
}

// =========================================================
// DIVISÃO EM LOTES (NÍVEL I, NÍVEL II, NÍVEL III...)
// =========================================================
function deterministicShuffle<T>(arr: T[], seedStr: string): T[] {
  const copy = [...arr];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function partitionIdsIntoLevels(
  questionIds: string[],
  flashcardIds: string[],
  rules: GamificationRules,
  difficultyMap: Map<string, ItemDifficultyInfo>,
  seedKey: string,
  useAdaptiveSort: boolean
): Array<{ questionIds: string[]; flashcardIds: string[] }> {
  const sortByDifficulty = (ids: string[]) => {
    const withHistory = ids.some((id) => difficultyMap.get(id)?.hasHistory);
    if (useAdaptiveSort && withHistory) {
      return [...ids].sort((a, b) => {
        const da = difficultyMap.get(a)?.score ?? 1000;
        const db = difficultyMap.get(b)?.score ?? 1000;
        return da - db; // Mais fáceis no Nível I -> mais difíceis nos níveis superiores
      });
    }
    if (rules.shuffleFirstRun) {
      return deterministicShuffle(ids, seedKey);
    }
    return [...ids];
  };

  const orderedQ = sortByDifficulty(questionIds);
  const orderedF = sortByDifficulty(flashcardIds);

  if (orderedQ.length === 0 && orderedF.length === 0) return [];

  if (rules.batchMode === 'single') {
    return [{ questionIds: orderedQ, flashcardIds: orderedF }];
  }

  // Define tamanhos de lote para a lista principal (questões, ou flashcards se não houver questões)
  const primaryList = orderedQ.length > 0 ? orderedQ : orderedF;
  const sizes: number[] = [];
  let remaining = primaryList.length;
  let stepIdx = 0;

  while (remaining > 0) {
    const targetSize =
      rules.batchMode === 'fixed'
        ? Math.max(5, rules.fixedBatchSize || 25)
        : rules.progressiveSizes[Math.min(stepIdx, rules.progressiveSizes.length - 1)] || 35;

    // Evita criar um último lote minúsculo (ex: 3 questões sobrando após 50)
    if (remaining > targetSize && remaining - targetSize < Math.min(5, Math.floor(targetSize * 0.25))) {
      sizes.push(remaining);
      remaining = 0;
    } else {
      const take = Math.min(remaining, targetSize);
      sizes.push(take);
      remaining -= take;
    }
    stepIdx += 1;
  }

  const levels: Array<{ questionIds: string[]; flashcardIds: string[] }> = [];
  let qCursor = 0;
  let fCursor = 0;
  const totalLevels = sizes.length;

  for (let i = 0; i < totalLevels; i++) {
    if (orderedQ.length > 0) {
      const qSlice = orderedQ.slice(qCursor, qCursor + sizes[i]);
      qCursor += sizes[i];
      const fShare =
        i === totalLevels - 1
          ? orderedF.slice(fCursor)
          : orderedF.slice(fCursor, fCursor + Math.ceil(orderedF.length / totalLevels));
      fCursor += fShare.length;
      levels.push({ questionIds: qSlice, flashcardIds: fShare });
    } else {
      const fSlice = orderedF.slice(fCursor, fCursor + sizes[i]);
      fCursor += sizes[i];
      levels.push({ questionIds: [], flashcardIds: fSlice });
    }
  }

  return levels;
}

// =========================================================
// GESTÃO DE JORNADAS NO BANCO LOCAL (WATERMELONDB -> SUPABASE)
// =========================================================
const ensureJourneyInFlight = new Map<string, Promise<{ active: any; all: any[] }>>();

export async function ensureActiveJourney(trackId: string, trackName?: string) {
  const pending = ensureJourneyInFlight.get(trackId);
  if (pending) return pending;

  const task = (async () => {
    const existing = await database
      .get('gamification_journeys')
      .query(Q.where('track_id', trackId))
      .fetch();

    if (existing.length > 0) {
      const originals = existing.filter(
        (j: any) => (j.mode || j._raw?.mode || 'original') === 'original'
      );

      // Faxina automática: consolida cópias duplicadas de jornada ORIGINAL
      if (originals.length > 1) {
        const origIds = originals.map((j) => j.id);
        const origProgress = await database
          .get('gamification_progress')
          .query(Q.where('journey_id', Q.oneOf(origIds)))
          .fetch();

        const progressCountByJourney = new Map<string, number>();
        for (const p of origProgress as any[]) {
          const jId = p.journeyId || p._raw?.journey_id;
          if (jId) progressCountByJourney.set(jId, (progressCountByJourney.get(jId) || 0) + 1);
        }

        // Mantém a ORIGINAL mais relevante (com progresso > com temas/regras editados > ativa > mais antiga)
        const rankedOriginals = [...originals].sort((a: any, b: any) => {
          const progDiff =
            (progressCountByJourney.get(b.id) || 0) - (progressCountByJourney.get(a.id) || 0);
          if (progDiff !== 0) return progDiff;

          const aStruct = String(a.structureJson ?? a._raw?.structure_json ?? '{}').length;
          const bStruct = String(b.structureJson ?? b._raw?.structure_json ?? '{}').length;
          if (bStruct !== aStruct) return bStruct - aStruct;

          const aAct = Number(Boolean(a.isActive ?? a._raw?.is_active));
          const bAct = Number(Boolean(b.isActive ?? b._raw?.is_active));
          if (bAct !== aAct) return bAct - aAct;

          return (
            Number(a.createdAt ?? a._raw?.created_at ?? 0) -
            Number(b.createdAt ?? b._raw?.created_at ?? 0)
          );
        });

        const keeper = rankedOriginals[0];
        const duplicates = rankedOriginals.slice(1);
        const duplicateIds = new Set(duplicates.map((d) => d.id));
        const keeperStageKeys = new Set(
          (origProgress as any[])
            .filter((p) => (p.journeyId || p._raw?.journey_id) === keeper.id)
            .map((p) => p.stageKey || p._raw?.stage_key)
        );

        await database.write(async () => {
          // Migra eventual progresso único das duplicatas para a principal e remove sobras
          for (const p of origProgress as any[]) {
            const pJourneyId = p.journeyId || p._raw?.journey_id;
            if (!duplicateIds.has(pJourneyId)) continue;
            const stageKey = p.stageKey || p._raw?.stage_key;
            if (stageKey && !keeperStageKeys.has(stageKey)) {
              keeperStageKeys.add(stageKey);
              await p.update((rec: any) => {
                rec.journeyId = keeper.id;
                rec.updatedAt = Date.now();
              });
            } else {
              await p.markAsDeleted();
            }
          }

          for (const dup of duplicates) {
            await dup.markAsDeleted();
          }

          // Garante exatamente uma jornada ativa na trilha
          const remaining = existing.filter((j) => !duplicateIds.has(j.id));
          const hasActive = remaining.some((j: any) => Boolean(j.isActive ?? j._raw?.is_active));
          if (!hasActive) {
            await keeper.update((rec: any) => {
              rec.isActive = true;
              rec.updatedAt = Date.now();
            });
          }
        });

        const cleanedAll = existing.filter((j) => !duplicateIds.has(j.id));
        const active =
          cleanedAll.find((j: any) => Boolean(j.isActive ?? j._raw?.is_active)) || keeper;
        return { active, all: cleanedAll };
      }

      const active =
        existing.find((j: any) => Boolean(j.isActive ?? j._raw?.is_active)) || existing[0];
      return { active, all: existing };
    }

    let created: any = null;
    await database.write(async () => {
      // Reconfere dentro da escrita para blindar contra race condition com sync
      const recheck = await database
        .get('gamification_journeys')
        .query(Q.where('track_id', trackId))
        .fetch();
      if (recheck.length > 0) {
        created =
          recheck.find((j: any) => Boolean(j.isActive ?? j._raw?.is_active)) || recheck[0];
        return;
      }

      created = await database.get('gamification_journeys').create((j: any) => {
        j.trackId = trackId;
        j.name = trackName ? `Jornada ${trackName}` : 'Jornada Original';
        j.mode = 'original';
        j.isActive = true;
        j.preset = 'balanced';
        j.rulesJson = JSON.stringify(GAMIFICATION_PRESETS.balanced.rules);
        j.structureJson = JSON.stringify({});
        j.createdAt = Date.now();
        j.updatedAt = Date.now();
      });
    });

    const finalAll = await database
      .get('gamification_journeys')
      .query(Q.where('track_id', trackId))
      .fetch();
    const active =
      finalAll.find((j: any) => Boolean(j.isActive ?? j._raw?.is_active)) || created;
    return { active, all: finalAll.length > 0 ? finalAll : [created] };
  })();

  ensureJourneyInFlight.set(trackId, task);
  try {
    return await task;
  } finally {
    ensureJourneyInFlight.delete(trackId);
  }
}

export async function switchActiveJourney(trackId: string, journeyId: string) {
  const all = await database
    .get('gamification_journeys')
    .query(Q.where('track_id', trackId))
    .fetch();

  await database.write(async () => {
    for (const j of all) {
      const shouldBeActive = j.id === journeyId;
      if (Boolean((j as any).isActive) !== shouldBeActive) {
        await j.update((rec: any) => {
          rec.isActive = shouldBeActive;
          rec.updatedAt = Date.now();
        });
      }
    }
  });
}

export async function createCustomJourney(params: {
  trackId: string;
  name: string;
  preset: GamificationPreset;
  rules: GamificationRules;
  structure: CustomJourneyStructure;
}) {
  const existing = await database
    .get('gamification_journeys')
    .query(Q.where('track_id', params.trackId))
    .fetch();

  let createdId = '';
  await database.write(async () => {
    for (const j of existing) {
      if ((j as any).isActive) {
        await j.update((rec: any) => {
          rec.isActive = false;
          rec.updatedAt = Date.now();
        });
      }
    }
    const created = await database.get('gamification_journeys').create((j: any) => {
      j.trackId = params.trackId;
      j.name = params.name.trim() || 'Jornada Personalizada';
      j.mode = 'custom';
      j.isActive = true;
      j.preset = params.preset;
      j.rulesJson = JSON.stringify(params.rules);
      j.structureJson = JSON.stringify(params.structure);
      j.createdAt = Date.now();
      j.updatedAt = Date.now();
    });
    createdId = created.id;
  });

  return createdId;
}

export async function updateJourneyConfig(
  journeyId: string,
  updates: {
    name?: string;
    preset?: GamificationPreset;
    rules?: GamificationRules;
    structure?: CustomJourneyStructure;
  }
) {
  await database.write(async () => {
    const rec = await database.get('gamification_journeys').find(journeyId);
    await rec.update((j: any) => {
      if (updates.name !== undefined) j.name = updates.name.trim() || j.name;
      if (updates.preset !== undefined) j.preset = updates.preset;
      if (updates.rules !== undefined) j.rulesJson = JSON.stringify(updates.rules);
      if (updates.structure !== undefined) j.structureJson = JSON.stringify(updates.structure);
      j.updatedAt = Date.now();
    });
  });
}

export async function setDisciplineThemeOverride(
  journeyId: string,
  disciplineId: string,
  themeId: IslandThemeId | null
) {
  await database.write(async () => {
    const rec = await database.get('gamification_journeys').find(journeyId);
    const currentStructure = safeJsonParse<CustomJourneyStructure>(
      (rec as any).structureJson ?? (rec as any)._raw?.structure_json,
      {}
    );
    const nextThemes: Record<string, IslandThemeId> = {
      ...(currentStructure.disciplineThemes || {}),
    };

    if (themeId) {
      nextThemes[disciplineId] = themeId;
    } else {
      delete nextThemes[disciplineId];
    }

    await rec.update((j: any) => {
      j.structureJson = JSON.stringify({
        ...currentStructure,
        disciplineThemes: nextThemes,
      });
      j.updatedAt = Date.now();
    });
  });
}

export async function deleteCustomJourney(trackId: string, journeyId: string) {
  const all = await database
    .get('gamification_journeys')
    .query(Q.where('track_id', trackId))
    .fetch();
  if (all.length <= 1) return;

  const progressRows = await database
    .get('gamification_progress')
    .query(Q.where('journey_id', journeyId))
    .fetch();

  await database.write(async () => {
    for (const p of progressRows) await p.markAsDeleted();
    const target = all.find((j) => j.id === journeyId);
    if (target) await target.markAsDeleted();

    const fallback = all.find((j) => j.id !== journeyId);
    if (fallback) {
      await fallback.update((j: any) => {
        j.isActive = true;
        j.updatedAt = Date.now();
      });
    }
  });
}

function toLocalDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeStudyStreakDays(allAttempts: any[], allReviews: any[]): number {
  const activeDays = new Set<string>();

  for (const att of allAttempts) {
    const ts = Number(att.createdAt ?? att._raw?.created_at ?? 0);
    if (ts > 0) activeDays.add(toLocalDateKey(ts));
  }
  for (const rev of allReviews) {
    const ts = Number(rev.lastReview ?? rev._raw?.last_review ?? 0);
    if (ts > 0) activeDays.add(toLocalDateKey(ts));
  }

  if (activeDays.size === 0) return 0;

  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);

  // Se ainda não estudou hoje, permite manter a sequência contando a partir de ontem
  if (!activeDays.has(toLocalDateKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDays.has(toLocalDateKey(cursor.getTime()))) {
      return 0;
    }
  }

  let streak = 0;
  while (activeDays.has(toLocalDateKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function computeTrackReviewMissions(
  trackQuestions: any[],
  allAttempts: any[],
  allReviews: any[]
): ReviewMission[] {
  const missions: ReviewMission[] = [];
  const trackQMap = new Map<string, any>(trackQuestions.map((q) => [q.id, q]));

  // 1. Operação Resgate: questões da trilha cuja última tentativa foi ERRO (ordenadas por reincidência)
  const latestByQ = new Map<string, { ts: number; isCorrect: boolean; wrongTotal: number }>();
  for (const att of allAttempts) {
    const itemId = att.itemId || att._raw?.item_id || att.questionId || att._raw?.question_id;
    if (!itemId || !trackQMap.has(itemId)) continue;
    const item = trackQMap.get(itemId);
    if (item.type === 'flashcard') continue;

    const ts = Number(att.createdAt ?? att._raw?.created_at ?? 0);
    const isCorrect = Boolean(att.isCorrect ?? att._raw?.is_correct);
    const prev = latestByQ.get(itemId);

    if (!prev) {
      latestByQ.set(itemId, { ts, isCorrect, wrongTotal: isCorrect ? 0 : 1 });
    } else {
      const nextWrongTotal = prev.wrongTotal + (isCorrect ? 0 : 1);
      if (ts >= prev.ts) {
        latestByQ.set(itemId, { ts, isCorrect, wrongTotal: nextWrongTotal });
      } else {
        latestByQ.set(itemId, { ...prev, wrongTotal: nextWrongTotal });
      }
    }
  }

  const unresolvedErrorIds = Array.from(latestByQ.entries())
    .filter(([, info]) => !info.isCorrect)
    .sort((a, b) => b[1].wrongTotal - a[1].wrongTotal || a[1].ts - b[1].ts)
    .slice(0, 20)
    .map(([id]) => id);

  if (unresolvedErrorIds.length > 0) {
    missions.push({
      id: 'error_rescue',
      title: 'Operação Resgate (Erros)',
      subtitle: `${unresolvedErrorIds.length} ${
        unresolvedErrorIds.length === 1 ? 'questão pendente' : 'questões pendentes'
      } de reforço nesta trilha`,
      badge: 'Caderno de Erros',
      launchType: 'questions',
      itemIds: unresolvedErrorIds,
      questionIds: unresolvedErrorIds,
      flashcardIds: [],
      urgency: unresolvedErrorIds.length >= 8 ? 'high' : 'medium',
    });
  }

  // 2. Guardião da Memória: flashcards FSRS vencidos nesta trilha
  const now = Date.now();
  const dueFlashcardIds = allReviews
    .filter((r) => {
      const itemId = r.itemId || r._raw?.item_id;
      if (!itemId || !trackQMap.has(itemId)) return false;
      const item = trackQMap.get(itemId);
      if (item.type !== 'flashcard') return false;
      const nextRev = Number(r.nextReview ?? r._raw?.next_review ?? 0);
      return nextRev > 0 && nextRev <= now;
    })
    .sort(
      (a, b) =>
        Number(a.nextReview ?? a._raw?.next_review ?? 0) -
        Number(b.nextReview ?? b._raw?.next_review ?? 0)
    )
    .slice(0, 25)
    .map((r) => r.itemId || r._raw?.item_id);

  if (dueFlashcardIds.length > 0) {
    missions.push({
      id: 'fsrs_due',
      title: 'Missão FSRS (Memória)',
      subtitle: `${dueFlashcardIds.length} ${
        dueFlashcardIds.length === 1 ? 'flashcard vencido' : 'flashcards vencidos'
      } aguardando revisão`,
      badge: 'Revisão Espaçada',
      launchType: 'flashcards',
      itemIds: dueFlashcardIds,
      questionIds: [],
      flashcardIds: dueFlashcardIds,
      urgency: dueFlashcardIds.length >= 10 ? 'high' : 'medium',
    });
  }

  // 3. Alvo Prioritário: itens marcados na Central de Atenção dentro da trilha
  const attentionItems = trackQuestions
    .filter((q) => Boolean(q.isAttention ?? q._raw?.is_attention))
    .slice(0, 20);

  if (attentionItems.length > 0) {
    const attQ = attentionItems.filter((q) => q.type !== 'flashcard').map((q) => q.id);
    const attF = attentionItems.filter((q) => q.type === 'flashcard').map((q) => q.id);
    missions.push({
      id: 'attention_focus',
      title: 'Desafio de Atenção',
      subtitle: `${attentionItems.length} ${
        attentionItems.length === 1 ? 'item marcado' : 'itens marcados'
      } como prioridade nesta trilha`,
      badge: 'Central de Atenção',
      launchType: attQ.length > 0 && attF.length > 0 ? 'mix' : attQ.length > 0 ? 'questions' : 'flashcards',
      itemIds: [...attQ, ...attF],
      questionIds: attQ,
      flashcardIds: attF,
      urgency: 'normal',
    });
  }

  return missions;
}

function computeGamificationMedals(params: {
  worlds: ComputedWorld[];
  totalStars: number;
  completedStages: number;
  specialistStages: number;
  completedWorlds: number;
  studyStreakDays: number;
  userElo: number;
}): GamificationMedal[] {
  const {
    worlds,
    totalStars,
    completedStages,
    specialistStages,
    completedWorlds,
    studyStreakDays,
    userElo,
  } = params;

  const allStages = worlds.flatMap((w) => (w.bossStage ? [...w.stages, w.bossStage] : w.stages));
  const bossVictories = worlds.filter(
    (w) =>
      w.bossStage &&
      (w.bossStage.status === 'completed' || w.bossStage.status === 'specialist')
  ).length;
  const perfectRunsTotal = allStages.reduce((sum, s) => sum + s.perfectRuns, 0);
  const specialistWorlds = worlds.filter((w) => w.isWorldSpecialist).length;

  return [
    {
      id: 'first_victory',
      title: 'Primeiro Marco',
      description: 'Conclua sua primeira fase na jornada gamificada.',
      tier: 'bronze',
      iconKey: 'rocket',
      current: Math.min(completedStages, 1),
      target: 1,
      unlocked: completedStages >= 1,
    },
    {
      id: 'precision_100',
      title: 'Precisão Cirúrgica',
      description: 'Feche uma fase completa com 100% de aproveitamento.',
      tier: 'bronze',
      iconKey: 'target',
      current: Math.min(perfectRunsTotal, 1),
      target: 1,
      unlocked: perfectRunsTotal >= 1,
    },
    {
      id: 'streak_3',
      title: 'Ritmo Constante',
      description: 'Estude por 3 dias seguidos mantendo a chama acesa.',
      tier: 'bronze',
      iconKey: 'flame',
      current: Math.min(studyStreakDays, 3),
      target: 3,
      unlocked: studyStreakDays >= 3,
    },
    {
      id: 'stars_15',
      title: 'Colecionador de Estrelas',
      description: 'Acumule 15 estrelas de desempenho nas fases desta trilha.',
      tier: 'silver',
      iconKey: 'star',
      current: Math.min(totalStars, 15),
      target: 15,
      unlocked: totalStars >= 15,
    },
    {
      id: 'boss_slayer',
      title: 'Desafiante do Castelo',
      description: 'Vença seu primeiro Desafio Final (Boss) de uma disciplina.',
      tier: 'silver',
      iconKey: 'swords',
      current: Math.min(bossVictories, 1),
      target: 1,
      unlocked: bossVictories >= 1,
    },
    {
      id: 'streak_7',
      title: 'Disciplina de Ferro',
      description: 'Mantenha 7 dias consecutivos de treino ativo.',
      tier: 'silver',
      iconKey: 'shield',
      current: Math.min(studyStreakDays, 7),
      target: 7,
      unlocked: studyStreakDays >= 7,
    },
    {
      id: 'first_specialist',
      title: 'Selo Especialista',
      description: 'Atinja 100% repetidas vezes até conquistar seu 1º lote Especialista.',
      tier: 'gold',
      iconKey: 'crown',
      current: Math.min(specialistStages, 1),
      target: 1,
      unlocked: specialistStages >= 1,
    },
    {
      id: 'world_conqueror',
      title: 'Conquistador de Mundo',
      description: 'Complete 100% das fases e o Boss de uma disciplina inteira.',
      tier: 'gold',
      iconKey: 'trophy',
      current: Math.min(completedWorlds, 1),
      target: 1,
      unlocked: completedWorlds >= 1,
    },
    {
      id: 'elo_master',
      title: 'Mente de Elite',
      description: 'Alcance 1.150 pontos de ELO/XP no motor adaptativo.',
      tier: 'gold',
      iconKey: 'brain',
      current: Math.min(userElo, 1150),
      target: 1150,
      unlocked: userElo >= 1150,
    },
    {
      id: 'specialist_world',
      title: 'Lenda da Trilha',
      description: 'Torne-se Especialista em um Mundo inteiro ou em 5 lotes diferentes.',
      tier: 'legendary',
      iconKey: 'award',
      current: specialistWorlds > 0 ? 5 : Math.min(specialistStages, 5),
      target: 5,
      unlocked: specialistWorlds >= 1 || specialistStages >= 5,
    },
  ];
}

// =========================================================
// MOTOR PRINCIPAL: CONSTRÓI O MAPA COMPLETO DA TRILHA
// =========================================================
export async function buildGamifiedMap(trackId: string): Promise<GamifiedMapData> {
  const trackRec = await database.get('tracks').find(trackId).catch(() => null);
  const trackName = (trackRec as any)?.name || 'Trilha';

  const { active: journeyRec, all: allJourneysRaw } = await ensureActiveJourney(trackId, trackName);
  const preset = ((journeyRec as any).preset || 'balanced') as GamificationPreset;
  const rules = normalizeRules((journeyRec as any).rulesJson, preset);
  const structure = safeJsonParse<CustomJourneyStructure>((journeyRec as any).structureJson, {});
  const mode = ((journeyRec as any).mode || 'original') as 'original' | 'custom';

  const [disciplinesRaw, allTopicsRaw, allQuestionsRaw, allAttemptsRaw, allReviewsRaw, progressRaw, userStatsRaw] =
    await Promise.all([
      database.get('disciplines').query(Q.where('track_id', trackId)).fetch(),
      database.get('topics').query().fetch(),
      database.get('questions').query(Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard']))).fetch(),
      database.get('question_attempts').query().fetch(),
      database.get('flashcard_reviews').query().fetch(),
      database.get('gamification_progress').query(Q.where('journey_id', journeyRec.id)).fetch(),
      database.get('user_stats').query().fetch(),
    ]);

  // Deduplica progresso por stage_key mantendo o mais recente (segurança offline-first)
  const progressByStage = new Map<string, any>();
  for (const p of progressRaw as any[]) {
    const key = p.stageKey || p._raw?.stage_key;
    const prev = progressByStage.get(key);
    const curUpdated = p.updatedAt || p._raw?.updated_at || 0;
    const prevUpdated = prev ? prev.updatedAt || prev._raw?.updated_at || 0 : -1;
    if (!prev || curUpdated >= prevUpdated) {
      progressByStage.set(key, p);
    }
  }

  const discIds = new Set(disciplinesRaw.map((d) => d.id));
  const trackTopics = (allTopicsRaw as any[]).filter((t) => discIds.has(t.disciplineId || t._raw?.discipline_id));
  const trackQuestions = (allQuestionsRaw as any[]).filter((q) =>
    discIds.has(q.disciplineId || q._raw?.discipline_id)
  );

  const difficultyMap = buildDifficultyMap(trackQuestions, allAttemptsRaw, allReviewsRaw);

  // Ordenação alfanumérica natural
  const naturalSort = (a: any, b: any) =>
    String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' });

  let orderedDisciplines = [...disciplinesRaw].sort(naturalSort);
  if (mode === 'custom' && structure.disciplineOrder && structure.disciplineOrder.length > 0) {
    const allowed = new Set(structure.disciplineOrder);
    orderedDisciplines = orderedDisciplines
      .filter((d) => allowed.has(d.id))
      .sort((a, b) => structure.disciplineOrder!.indexOf(a.id) - structure.disciplineOrder!.indexOf(b.id));
  }

  // Helper para coletar subtópicos descendentes de um tópico
  const getDescendantTopicIds = (rootTopicId: string): string[] => {
    const children = trackTopics
      .filter((t) => (t.parentId || t._raw?.parent_id) === rootTopicId)
      .map((t) => t.id);
    const acc = [...children];
    for (const c of children) acc.push(...getDescendantTopicIds(c));
    return acc;
  };

  const worlds: ComputedWorld[] = [];

  for (let wIdx = 0; wIdx < orderedDisciplines.length; wIdx++) {
    const disc: any = orderedDisciplines[wIdx];
    const discName = disc.name || 'Disciplina';
    const customThemeId = structure.disciplineThemes?.[disc.id] || null;
    const biome = detectBiome(discName, wIdx, customThemeId);

    const discTopics = trackTopics
      .filter((t) => (t.disciplineId || t._raw?.discipline_id) === disc.id)
      .sort(naturalSort);

    const discItems = trackQuestions.filter((q) => (q.disciplineId || q._raw?.discipline_id) === disc.id);

    // Monta os grupos (pastas/fases base) da disciplina
    type FolderGroup = {
      groupKey: string;
      topicId: string | null;
      title: string;
      questionIds: string[];
      flashcardIds: string[];
      rulesOverride?: Partial<GamificationRules>;
    };

    const groups: FolderGroup[] = [];

    if (mode === 'custom' && structure.stages && structure.stages.length > 0) {
      const customForDisc = structure.stages.filter((s) => s.disciplineId === disc.id);
      for (const cs of customForDisc) {
        let matchedItems = discItems;
        let title = cs.customTitle || discName;
        if (cs.topicId) {
          const tObj = discTopics.find((t) => t.id === cs.topicId);
          title = cs.customTitle || tObj?.name || 'Tópico';
          const treeIds = new Set([cs.topicId, ...getDescendantTopicIds(cs.topicId)]);
          matchedItems = discItems.filter((q) => treeIds.has(q.topicId || q._raw?.topic_id));
        }
        const qIds = matchedItems.filter((q) => q.type !== 'flashcard').map((q) => q.id);
        const fIds = matchedItems.filter((q) => q.type === 'flashcard').map((q) => q.id);
        if (qIds.length > 0 || fIds.length > 0) {
          groups.push({
            groupKey: cs.topicId ? `topic:${cs.topicId}` : `disc:${disc.id}`,
            topicId: cs.topicId || null,
            title,
            questionIds: qIds,
            flashcardIds: fIds,
            rulesOverride: {
              ...(cs.batchModeOverride ? { batchMode: cs.batchModeOverride } : {}),
              ...(cs.batchSizesOverride ? { progressiveSizes: cs.batchSizesOverride } : {}),
              ...(cs.minAccuracyOverride !== undefined ? { minAccuracy: cs.minAccuracyOverride } : {}),
            },
          });
        }
      }
    } else {
      // Modo Original: itens soltos na disciplina + tópicos (e subtópicos)
      const rootLooseItems = discItems.filter((q) => !(q.topicId || q._raw?.topic_id));
      if (rootLooseItems.length > 0) {
        groups.push({
          groupKey: `disc:${disc.id}:root`,
          topicId: null,
          title: `${discName} (Base)`,
          questionIds: rootLooseItems.filter((q) => q.type !== 'flashcard').map((q) => q.id),
          flashcardIds: rootLooseItems.filter((q) => q.type === 'flashcard').map((q) => q.id),
        });
      }

      // Percorre árvore de tópicos preservando hierarquia (Pai -> Filhos)
      const topLevelTopics = discTopics.filter((t) => !(t.parentId || t._raw?.parent_id));
      const visitTopic = (topic: any, prefix = '') => {
        const directItems = discItems.filter((q) => (q.topicId || q._raw?.topic_id) === topic.id);
        const children = discTopics.filter((t) => (t.parentId || t._raw?.parent_id) === topic.id);

        const qIds = directItems.filter((q) => q.type !== 'flashcard').map((q) => q.id);
        const fIds = directItems.filter((q) => q.type === 'flashcard').map((q) => q.id);

        if (qIds.length > 0 || fIds.length > 0) {
          const override = structure.topicOverrides?.[topic.id];
          groups.push({
            groupKey: `topic:${topic.id}`,
            topicId: topic.id,
            title: prefix ? `${prefix} › ${topic.name}` : topic.name,
            questionIds: qIds,
            flashcardIds: fIds,
            rulesOverride: override,
          });
        }

        for (const child of children) {
          visitTopic(child, prefix ? `${prefix} › ${topic.name}` : topic.name);
        }
      };

      for (const top of topLevelTopics) visitTopic(top);
    }

    // Transforma cada grupo em 1 ou mais Níveis (lotes)
    const stages: ComputedStage[] = [];
    let previousStageDone = true;

    for (const grp of groups) {
      const effectiveRules: GamificationRules = { ...rules, ...(grp.rulesOverride || {}) };

      // Verifica se já existe histórico de rodadas concluídas nesse grupo (para ativar rebalanceamento por dificuldade)
      const firstKey = `${grp.groupKey}:lvl:1`;
      const firstProg = progressByStage.get(firstKey);
      const groupHasCompletedRuns = Number(firstProg?.runsCompleted ?? firstProg?._raw?.runs_completed ?? 0) > 0;

      const levels = partitionIdsIntoLevels(
        grp.questionIds,
        grp.flashcardIds,
        effectiveRules,
        difficultyMap,
        `${journeyRec.id}:${grp.groupKey}`,
        effectiveRules.adaptiveRebalanceOnRepeat && groupHasCompletedRuns
      );

      for (let lvlIdx = 0; lvlIdx < levels.length; lvlIdx++) {
        const levelNumber = lvlIdx + 1;
        const stageKey = `${grp.groupKey}:lvl:${levelNumber}`;
        const progRec = progressByStage.get(stageKey);
        const checkpoint = safeJsonParse<StageCheckpoint>(
          progRec?.checkpointJson ?? progRec?._raw?.checkpoint_json,
          {
            queueQuestionIds: [],
            queueFlashcardIds: [],
            answeredQuestionIds: [],
            correctQuestionIds: [],
            wrongQuestionIds: [],
            reviewedFlashcardIds: [],
            masteredFlashcardIds: [],
            doubtFlashcardIds: [],
            wrongFlashcardIds: [],
          }
        );

        // Se já existe uma rodada em andamento com fila salva, preserva a fila (filtrando IDs que ainda existem)
        const existingItemSet = new Set([...grp.questionIds, ...grp.flashcardIds]);
        const savedQQueue = (checkpoint.queueQuestionIds || []).filter((id) => existingItemSet.has(id));
        const savedFQueue = (checkpoint.queueFlashcardIds || []).filter((id) => existingItemSet.has(id));

        const stageQIds = savedQQueue.length > 0 ? savedQQueue : levels[lvlIdx].questionIds;
        const stageFIds = savedFQueue.length > 0 ? savedFQueue : levels[lvlIdx].flashcardIds;

        const answeredQSet = new Set((checkpoint.answeredQuestionIds || []).filter((id) => stageQIds.includes(id)));
        const correctQSet = new Set((checkpoint.correctQuestionIds || []).filter((id) => stageQIds.includes(id)));
        const reviewedFSet = new Set((checkpoint.reviewedFlashcardIds || []).filter((id) => stageFIds.includes(id)));

        const remainingQ = stageQIds.filter((id) => !answeredQSet.has(id));
        const remainingF = stageFIds.filter((id) => !reviewedFSet.has(id));

        const runsCompleted = Number(progRec?.runsCompleted ?? progRec?._raw?.runs_completed ?? 0);
        const perfectRuns = Number(progRec?.perfectRuns ?? progRec?._raw?.perfect_runs ?? 0);
        const bestAccuracy = Number(progRec?.bestAccuracy ?? progRec?._raw?.best_accuracy ?? 0);
        const stars = Number(progRec?.stars ?? progRec?._raw?.stars ?? 0);

        const totalUnits = stageQIds.length + stageFIds.length;
        const doneUnits = answeredQSet.size + reviewedFSet.size;
        const hasPartialProgress = doneUnits > 0 && doneUnits < totalUnits;

        let status: StageStatus = 'available';
        if (perfectRuns >= effectiveRules.specialistRunsRequired && runsCompleted > 0) {
          status = 'specialist';
        } else if (runsCompleted > 0 && !hasPartialProgress) {
          status = 'completed';
        } else if (hasPartialProgress) {
          status = 'in_progress';
        } else if (
          (() => {
            const mode: UnlockMode =
              effectiveRules.unlockMode ||
              (effectiveRules.requireSequential ? 'sequential' : 'all_free');
            if (mode === 'all_free') return false;
            if (mode === 'topics_free') {
              // 1º nível de cada assunto fica livre; Nível II, III... exigem o nível anterior do mesmo assunto
              return levelNumber > 1 && !previousStageDone;
            }
            return !previousStageDone;
          })()
        ) {
          status = 'locked';
        } else {
          status = 'available';
        }

        const isDoneForUnlock = status === 'completed' || status === 'specialist';
        previousStageDone = isDoneForUnlock;

        let masteryTier: MasteryTier = 'none';
        if (status === 'specialist') masteryTier = 'specialist';
        else if (stars >= 3) masteryTier = 'gold';
        else if (stars === 2) masteryTier = 'silver';
        else if (stars === 1 || runsCompleted > 0) masteryTier = 'bronze';

        const allStageIds = [...stageQIds, ...stageFIds];
        const avgDiff =
          allStageIds.length > 0
            ? Math.round(
                allStageIds.reduce((sum, id) => sum + (difficultyMap.get(id)?.score ?? 1000), 0) /
                  allStageIds.length
              )
            : 1000;

        const progressPercent =
          status === 'completed' || status === 'specialist'
            ? 100
            : totalUnits > 0
            ? Math.round((doneUnits / totalUnits) * 100)
            : 0;

        stages.push({
          stageKey,
          disciplineId: disc.id,
          topicId: grp.topicId,
          title: levels.length > 1 ? `${grp.title} — Nível ${toRomanLevel(levelNumber)}` : grp.title,
          subtitle:
            levels.length > 1
              ? `Lote ${levelNumber} de ${levels.length}`
              : grp.topicId
              ? 'Fase Completa'
              : 'Base da Disciplina',
          levelIndex: levelNumber,
          totalLevelsInGroup: levels.length,
          isBoss: false,
          status,
          stars,
          masteryTier,
          runsCompleted,
          perfectRuns,
          specialistRunsRequired: effectiveRules.specialistRunsRequired,
          bestAccuracy,
          totalQuestions: stageQIds.length,
          totalFlashcards: stageFIds.length,
          answeredQuestions: answeredQSet.size,
          correctQuestions: correctQSet.size,
          reviewedFlashcards: reviewedFSet.size,
          remainingQuestionIds: remainingQ.length > 0 ? remainingQ : stageQIds,
          remainingFlashcardIds: remainingF.length > 0 ? remainingF : stageFIds,
          allQuestionIds: stageQIds,
          allFlashcardIds: stageFIds,
          avgDifficulty: avgDiff,
          progressPercent,
          progressRecordId: progRec?.id,
        });
      }
    }

    // Desafio Especial (Boss do Mundo): reúne as 15 questões mais difíceis + até 10 flashcards difíceis da disciplina
    let bossStage: ComputedStage | null = null;
    if (stages.length > 0) {
      const sortedHardQ = discItems
        .filter((q) => q.type !== 'flashcard')
        .sort((a, b) => (difficultyMap.get(b.id)?.score ?? 1000) - (difficultyMap.get(a.id)?.score ?? 1000))
        .slice(0, 15)
        .map((q) => q.id);

      const sortedHardF = discItems
        .filter((q) => q.type === 'flashcard')
        .sort((a, b) => (difficultyMap.get(b.id)?.score ?? 1000) - (difficultyMap.get(a.id)?.score ?? 1000))
        .slice(0, 10)
        .map((q) => q.id);

      if (sortedHardQ.length > 0 || sortedHardF.length > 0) {
        const bossKey = `boss:${disc.id}`;
        const bossProg = progressByStage.get(bossKey);
        const bossRuns = Number(bossProg?.runsCompleted ?? bossProg?._raw?.runs_completed ?? 0);
        const bossPerfect = Number(bossProg?.perfectRuns ?? bossProg?._raw?.perfect_runs ?? 0);
        const bossStars = Number(bossProg?.stars ?? bossProg?._raw?.stars ?? 0);
        const bossBest = Number(bossProg?.bestAccuracy ?? bossProg?._raw?.best_accuracy ?? 0);
        const allRegularDone = stages.every((s) => s.status === 'completed' || s.status === 'specialist');

        const bossStatus: StageStatus =
          bossPerfect >= rules.specialistRunsRequired && bossRuns > 0
            ? 'specialist'
            : bossRuns > 0
            ? 'completed'
            : rules.requireSequential && !allRegularDone
            ? 'locked'
            : 'available';

        bossStage = {
          stageKey: bossKey,
          disciplineId: disc.id,
          topicId: null,
          title: `Desafio Final: ${discName}`,
          subtitle: 'Castelo dos Erros & Alta Dificuldade',
          levelIndex: stages.length + 1,
          totalLevelsInGroup: 1,
          isBoss: true,
          status: bossStatus,
          stars: bossStars,
          masteryTier:
            bossStatus === 'specialist'
              ? 'specialist'
              : bossStars >= 3
              ? 'gold'
              : bossStars === 2
              ? 'silver'
              : bossStars === 1
              ? 'bronze'
              : 'none',
          runsCompleted: bossRuns,
          perfectRuns: bossPerfect,
          specialistRunsRequired: rules.specialistRunsRequired,
          bestAccuracy: bossBest,
          totalQuestions: sortedHardQ.length,
          totalFlashcards: sortedHardF.length,
          answeredQuestions: 0,
          correctQuestions: 0,
          reviewedFlashcards: 0,
          remainingQuestionIds: sortedHardQ,
          remainingFlashcardIds: sortedHardF,
          allQuestionIds: sortedHardQ,
          allFlashcardIds: sortedHardF,
          avgDifficulty: 1250,
          progressPercent: bossStatus === 'completed' || bossStatus === 'specialist' ? 100 : 0,
          progressRecordId: bossProg?.id,
        };
      }
    }

    const allWorldStages = bossStage ? [...stages, bossStage] : stages;
    const completedStages = allWorldStages.filter(
      (s) => s.status === 'completed' || s.status === 'specialist'
    ).length;
    const specialistStages = allWorldStages.filter((s) => s.status === 'specialist').length;
    const earnedStars = allWorldStages.reduce((sum, s) => sum + s.stars, 0);
    const maxStars = allWorldStages.length * 3;
    const progressPercent =
      allWorldStages.length > 0
        ? Math.round(
            allWorldStages.reduce((sum, s) => sum + s.progressPercent, 0) / allWorldStages.length
          )
        : 0;

    worlds.push({
      disciplineId: disc.id,
      name: discName,
      biome,
      customThemeId,
      stages,
      bossStage,
      completedStages,
      specialistStages,
      totalStages: allWorldStages.length,
      earnedStars,
      maxStars,
      progressPercent,
      isWorldSpecialist: allWorldStages.length > 0 && specialistStages === allWorldStages.length,
      isUnlocked: true, // Mundos ficam acessíveis para escolha livre; as fases internas seguem a regra sequencial
    });
  }

  const uStat: any = userStatsRaw[0];
  const totalStars = worlds.reduce((s, w) => s + w.earnedStars, 0);
  const maxStars = worlds.reduce((s, w) => s + w.maxStars, 0);
  const completedStages = worlds.reduce((s, w) => s + w.completedStages, 0);
  const specialistStages = worlds.reduce((s, w) => s + w.specialistStages, 0);
  const totalStages = worlds.reduce((s, w) => s + w.totalStages, 0);
  const completedWorlds = worlds.filter((w) => w.totalStages > 0 && w.completedStages === w.totalStages).length;
  const overallPercent =
    totalStages > 0
      ? Math.round(
          worlds.reduce((s, w) => s + w.progressPercent * w.totalStages, 0) / totalStages
        )
      : 0;

  const userElo = Number(uStat?.globalElo ?? uStat?._raw?.global_elo ?? 1000);
  const studyStreakDays = computeStudyStreakDays(allAttemptsRaw, allReviewsRaw);
  const reviewMissions = computeTrackReviewMissions(trackQuestions, allAttemptsRaw, allReviewsRaw);
  const medals = computeGamificationMedals({
    worlds,
    totalStars,
    completedStages,
    specialistStages,
    completedWorlds,
    studyStreakDays,
    userElo,
  });

  return {
    journey: {
      id: journeyRec.id,
      trackId,
      name: (journeyRec as any).name,
      mode,
      preset,
      rules,
      structure,
    },
    allJourneys: allJourneysRaw.map((j: any) => ({
      id: j.id,
      name: j.name,
      mode: (j.mode || 'original') as 'original' | 'custom',
      preset: (j.preset || 'balanced') as GamificationPreset,
      isActive: Boolean(j.isActive ?? j._raw?.is_active),
    })),
    trackBiome: detectBiome(trackName, 0),
    worlds,
    medals,
    reviewMissions,
    summary: {
      totalStars,
      maxStars,
      completedStages,
      specialistStages,
      totalStages,
      completedWorlds,
      totalWorlds: worlds.length,
      overallPercent,
      userElo,
      totalQuestionsAnswered: Number(uStat?.totalQuestionsAnswered ?? uStat?._raw?.total_questions_answered ?? 0),
      totalFlashcardsReviewed: Number(uStat?.totalFlashcardsReviewed ?? uStat?._raw?.total_flashcards_reviewed ?? 0),
      studyStreakDays,
      unlockedMedalsCount: medals.filter((m) => m.unlocked).length,
    },
  };
}

// =========================================================
// CHECKPOINT EM TEMPO REAL & CONCLUSÃO DE FASE (CHAMADO PELOS PLAYERS)
// =========================================================
export interface GamifiedRunContext {
  journeyId: string;
  stageKey: string;
  stageTitle?: string;
  isBoss?: boolean;
  disciplineId: string;
  topicId: string | null;
  levelIndex: number;
  queueQuestionIds: string[];
  queueFlashcardIds: string[];
  rules: GamificationRules;
}

export async function recordGamifiedProgressStep(
  ctx: GamifiedRunContext,
  event: {
    itemId: string;
    itemType: 'question' | 'flashcard';
    isCorrect?: boolean;
    flashcardStatus?: 'acertou' | 'duvida' | 'errou';
  }
): Promise<{
  completedNow: boolean;
  starsEarned: number;
  becameSpecialist: boolean;
  accuracy: number;
}> {
  let completedNow = false;
  let starsEarned = 0;
  let becameSpecialist = false;
  let accuracy = 0;

  try {
    const existingRows = await database
      .get('gamification_progress')
      .query(Q.where('journey_id', ctx.journeyId), Q.where('stage_key', ctx.stageKey))
      .fetch();

    const existing = existingRows[0] as any;
    const prevCheckpoint = safeJsonParse<StageCheckpoint>(
      existing?.checkpointJson ?? existing?._raw?.checkpoint_json,
      {
        queueQuestionIds: ctx.queueQuestionIds,
        queueFlashcardIds: ctx.queueFlashcardIds,
        answeredQuestionIds: [],
        correctQuestionIds: [],
        wrongQuestionIds: [],
        reviewedFlashcardIds: [],
        masteredFlashcardIds: [],
        doubtFlashcardIds: [],
        wrongFlashcardIds: [],
        startedAt: Date.now(),
      }
    );

    // Garante que a fila da rodada está travada no checkpoint
    const qQueue =
      prevCheckpoint.queueQuestionIds && prevCheckpoint.queueQuestionIds.length > 0
        ? prevCheckpoint.queueQuestionIds
        : ctx.queueQuestionIds;
    const fQueue =
      prevCheckpoint.queueFlashcardIds && prevCheckpoint.queueFlashcardIds.length > 0
        ? prevCheckpoint.queueFlashcardIds
        : ctx.queueFlashcardIds;

    const answeredQ = new Set(prevCheckpoint.answeredQuestionIds || []);
    const correctQ = new Set(prevCheckpoint.correctQuestionIds || []);
    const wrongQ = new Set(prevCheckpoint.wrongQuestionIds || []);

    const reviewedF = new Set(prevCheckpoint.reviewedFlashcardIds || []);
    const masteredF = new Set(prevCheckpoint.masteredFlashcardIds || []);
    const doubtF = new Set(prevCheckpoint.doubtFlashcardIds || []);
    const wrongF = new Set(prevCheckpoint.wrongFlashcardIds || []);

    if (event.itemType === 'question') {
      answeredQ.add(event.itemId);
      if (event.isCorrect) {
        correctQ.add(event.itemId);
        wrongQ.delete(event.itemId);
      } else {
        wrongQ.add(event.itemId);
        correctQ.delete(event.itemId);
      }
    } else {
      reviewedF.add(event.itemId);
      masteredF.delete(event.itemId);
      doubtF.delete(event.itemId);
      wrongF.delete(event.itemId);
      if (event.flashcardStatus === 'acertou') masteredF.add(event.itemId);
      else if (event.flashcardStatus === 'duvida') doubtF.add(event.itemId);
      else wrongF.add(event.itemId);
    }

    const totalQ = qQueue.length;
    const totalF = fQueue.length;
    const qDone = totalQ === 0 || answeredQ.size >= totalQ;
    const fDone = totalF === 0 || reviewedF.size >= totalF;

    const totalGraded = answeredQ.size + reviewedF.size;
    const totalHits = correctQ.size + masteredF.size;
    accuracy = totalGraded > 0 ? Math.round((totalHits / totalGraded) * 100) : 0;

    const thresholdMet =
      ctx.rules.completionMode === 'min_threshold'
        ? (totalQ === 0 || answeredQ.size >= Math.min(totalQ, ctx.rules.minQuestions)) &&
          (totalF === 0 || reviewedF.size >= Math.min(totalF, ctx.rules.minFlashcards))
        : qDone && fDone;

    let nextRuns = Number(existing?.runsCompleted ?? existing?._raw?.runs_completed ?? 0);
    let nextPerfect = Number(existing?.perfectRuns ?? existing?._raw?.perfect_runs ?? 0);
    let nextBestAcc = Number(existing?.bestAccuracy ?? existing?._raw?.best_accuracy ?? 0);
    let nextStars = Number(existing?.stars ?? existing?._raw?.stars ?? 0);
    let nextStatus: StageStatus = 'in_progress';

    let nextCheckpoint: StageCheckpoint = {
      queueQuestionIds: qQueue,
      queueFlashcardIds: fQueue,
      answeredQuestionIds: Array.from(answeredQ),
      correctQuestionIds: Array.from(correctQ),
      wrongQuestionIds: Array.from(wrongQ),
      reviewedFlashcardIds: Array.from(reviewedF),
      masteredFlashcardIds: Array.from(masteredF),
      doubtFlashcardIds: Array.from(doubtF),
      wrongFlashcardIds: Array.from(wrongF),
      startedAt: prevCheckpoint.startedAt || Date.now(),
      lastActivityAt: Date.now(),
      rebalancedCount: prevCheckpoint.rebalancedCount || 0,
    };

    if (thresholdMet) {
      const passedAccuracy = accuracy >= ctx.rules.minAccuracy;
      if (passedAccuracy) {
        completedNow = true;
        nextRuns += 1;
        if (accuracy === 100) nextPerfect += 1;
        if (accuracy > nextBestAcc) nextBestAcc = accuracy;

        const runStars =
          accuracy >= ctx.rules.starThresholds.three
            ? 3
            : accuracy >= ctx.rules.starThresholds.two
            ? 2
            : 1;
        starsEarned = runStars;
        if (runStars > nextStars) nextStars = runStars;

        const wasSpecialist = (existing?.status ?? existing?._raw?.status) === 'specialist';
        if (nextPerfect >= ctx.rules.specialistRunsRequired) {
          nextStatus = 'specialist';
          if (!wasSpecialist) becameSpecialist = true;
        } else {
          nextStatus = 'completed';
        }
      } else {
        // Terminou o lote sem atingir a nota mínima: salva melhor marca, mas reinicia checkpoint para nova tentativa
        if (accuracy > nextBestAcc) nextBestAcc = accuracy;
        nextStatus = nextRuns > 0 ? (nextPerfect >= ctx.rules.specialistRunsRequired ? 'specialist' : 'completed') : 'available';
      }

      // Limpa o checkpoint da rodada concluída para a próxima repetição já nascer limpa (e rebalanceada por dificuldade)
      nextCheckpoint = {
        queueQuestionIds: [],
        queueFlashcardIds: [],
        answeredQuestionIds: [],
        correctQuestionIds: [],
        wrongQuestionIds: [],
        reviewedFlashcardIds: [],
        masteredFlashcardIds: [],
        doubtFlashcardIds: [],
        wrongFlashcardIds: [],
        lastActivityAt: Date.now(),
        rebalancedCount: (prevCheckpoint.rebalancedCount || 0) + 1,
      };
    }

    await database.write(async () => {
      if (existing) {
        await existing.update((rec: any) => {
          rec.status = nextStatus;
          rec.stars = nextStars;
          rec.runsCompleted = nextRuns;
          rec.perfectRuns = nextPerfect;
          rec.bestAccuracy = nextBestAcc;
          rec.checkpointJson = JSON.stringify(nextCheckpoint);
          rec.updatedAt = Date.now();
        });
      } else {
        await database.get('gamification_progress').create((rec: any) => {
          rec.journeyId = ctx.journeyId;
          rec.stageKey = ctx.stageKey;
          rec.disciplineId = ctx.disciplineId;
          rec.topicId = ctx.topicId;
          rec.levelIndex = ctx.levelIndex;
          rec.status = nextStatus;
          rec.stars = nextStars;
          rec.runsCompleted = nextRuns;
          rec.perfectRuns = nextPerfect;
          rec.bestAccuracy = nextBestAcc;
          rec.checkpointJson = JSON.stringify(nextCheckpoint);
          rec.createdAt = Date.now();
          rec.updatedAt = Date.now();
        });
      }
    });

    if (typeof window !== 'undefined') {
      if (completedNow) {
        const celebration: PendingCelebration = {
          journeyId: ctx.journeyId,
          stageKey: ctx.stageKey,
          stageTitle: ctx.stageTitle || 'Fase Concluída',
          isBoss: Boolean(ctx.isBoss),
          starsEarned,
          accuracy,
          becameSpecialist,
          timestamp: Date.now(),
        };
        try {
          sessionStorage.setItem('reino_gamified_pending_celebration', JSON.stringify(celebration));
        } catch {}
      }

      window.dispatchEvent(
        new CustomEvent('reino_gamification_updated', {
          detail: {
            journeyId: ctx.journeyId,
            stageKey: ctx.stageKey,
            completedNow,
            starsEarned,
            becameSpecialist,
            accuracy,
          },
        })
      );
    }
  } catch (err) {
    console.error('Erro ao gravar checkpoint gamificado:', err);
  }

  return { completedNow, starsEarned, becameSpecialist, accuracy };
}

/**
 * Reinicia manualmente o checkpoint parcial de uma fase (sem apagar estrelas ou histórico de Especialista)
 */
export async function resetStageCheckpoint(journeyId: string, stageKey: string) {
  const rows = await database
    .get('gamification_progress')
    .query(Q.where('journey_id', journeyId), Q.where('stage_key', stageKey))
    .fetch();
  if (rows.length === 0) return;

  await database.write(async () => {
    for (const row of rows as any[]) {
      const prevRuns = Number(row.runsCompleted ?? row._raw?.runs_completed ?? 0);
      const prevPerfect = Number(row.perfectRuns ?? row._raw?.perfect_runs ?? 0);
      await row.update((rec: any) => {
        rec.status = prevRuns > 0 ? (prevPerfect >= 3 ? 'specialist' : 'completed') : 'available';
        rec.checkpointJson = JSON.stringify({
          queueQuestionIds: [],
          queueFlashcardIds: [],
          answeredQuestionIds: [],
          correctQuestionIds: [],
          wrongQuestionIds: [],
          reviewedFlashcardIds: [],
          masteredFlashcardIds: [],
          doubtFlashcardIds: [],
          wrongFlashcardIds: [],
          lastActivityAt: Date.now(),
        });
        rec.updatedAt = Date.now();
      });
    }
  });
}