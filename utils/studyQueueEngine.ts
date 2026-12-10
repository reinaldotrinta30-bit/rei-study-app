// utils/studyQueueEngine.ts
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

export const DAILY_FLASHCARD_LIMIT = 30;
export const DAILY_ERROR_LIMIT = 20;

interface QueueOptions {
  limit?: number;
  disciplineId?: string | null;
  trackId?: string | null;
}

const toTimestamp = (val: any): number => {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const t = new Date(val).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
};

/**
 * Resolve os IDs de disciplinas quando o filtro é por Trilha (trackId).
 */
async function resolveDisciplineIds(options?: QueueOptions): Promise<string[] | null> {
  if (options?.disciplineId) {
    return [options.disciplineId];
  }
  if (options?.trackId) {
    const discs = await database
      .get('disciplines')
      .query(Q.where('track_id', options.trackId))
      .fetch();
    return discs.map((d: any) => d.id);
  }
  return null;
}

/**
 * MOTOR OFICIAL DA REVISÃO ESPAÇADA (FSRS)
 * - Retorna APENAS flashcards existentes que já entraram na curva e estão vencidos (next_review <= agora).
 * - Deduplica revisões por item_id mantendo a mais recente.
 * - Ordena por prioridade: mais atrasado -> mais lapsos (erros) -> menor estabilidade.
 */
export async function getDueFlashcardsQueue(options?: QueueOptions) {
  const nowTime = Date.now();
  const discIds = await resolveDisciplineIds(options);

  if (discIds !== null && discIds.length === 0) {
    return { totalDue: 0, items: [] as any[], orderedIds: [] as string[] };
  }

  const cardConditions: any[] = [Q.where('type', 'flashcard')];
  if (discIds !== null) {
    cardConditions.push(Q.where('discipline_id', Q.oneOf(discIds)));
  }

  const [validCards, allReviews] = await Promise.all([
    database.get('questions').query(...cardConditions).fetch(),
    database.get('flashcard_reviews').query().fetch(),
  ]);

  if (validCards.length === 0 || allReviews.length === 0) {
    return { totalDue: 0, items: [] as any[], orderedIds: [] as string[] };
  }

  const cardMap = new Map<string, any>();
  validCards.forEach((c: any) => cardMap.set(c.id, c));

  // Deduplica revisões caso existam registros duplicados para o mesmo flashcard
  const latestReviewByItem = new Map<string, any>();
  for (const rev of allReviews as any[]) {
    const itemId = rev.itemId || rev._raw?.item_id;
    if (!itemId || !cardMap.has(itemId)) continue;

    const existing = latestReviewByItem.get(itemId);
    if (!existing) {
      latestReviewByItem.set(itemId, rev);
    } else {
      const revLast = toTimestamp(rev.lastReview ?? rev._raw?.last_review);
      const existingLast = toTimestamp(existing.lastReview ?? existing._raw?.last_review);
      if (revLast >= existingLast) {
        latestReviewByItem.set(itemId, rev);
      }
    }
  }

  // Filtra apenas os vencidos e prepara metadados para ordenação por urgência
  const dueEntries: Array<{
    card: any;
    nextReviewTs: number;
    lapses: number;
    stability: number;
  }> = [];

  latestReviewByItem.forEach((rev, itemId) => {
    const nextReviewTs = toTimestamp(rev.nextReview ?? rev._raw?.next_review);
    if (nextReviewTs > 0 && nextReviewTs <= nowTime) {
      dueEntries.push({
        card: cardMap.get(itemId),
        nextReviewTs,
        lapses: Number(rev.lapses ?? rev._raw?.lapses ?? 0),
        stability: Number(rev.stability ?? rev._raw?.stability ?? 0),
      });
    }
  });

  // Ordenação estratégica FSRS:
  // 1. Mais atrasado primeiro (menor nextReviewTs)
  // 2. Mais difícil/reincidente primeiro (maior lapses)
  // 3. Memória mais frágil primeiro (menor stability)
  dueEntries.sort((a, b) => {
    if (a.nextReviewTs !== b.nextReviewTs) return a.nextReviewTs - b.nextReviewTs;
    if (b.lapses !== a.lapses) return b.lapses - a.lapses;
    return a.stability - b.stability;
  });

  const totalDue = dueEntries.length;
  const limit = options?.limit;
  const sliced = limit && limit > 0 ? dueEntries.slice(0, limit) : dueEntries;
  const items = sliced.map((entry) => entry.card);

  return {
    totalDue,
    items,
    orderedIds: items.map((c: any) => c.id),
  };
}

/**
 * MOTOR OFICIAL DO CADERNO DE ERROS
 * - Considera apenas questões existentes cuja ÚLTIMA tentativa registrada tenha sido is_correct === false.
 * - Quitação automática: acertou na tentativa mais recente, sai imediatamente da fila.
 * - Ordena por prioridade: maior reincidência de erros -> erro mais antigo primeiro.
 */
export async function getErrorNotebookQueue(options?: QueueOptions) {
  const discIds = await resolveDisciplineIds(options);

  if (discIds !== null && discIds.length === 0) {
    return { totalErrors: 0, items: [] as any[], orderedIds: [] as string[] };
  }

  const allAttempts = await database.get('question_attempts').query().fetch();
  if (allAttempts.length === 0) {
    return { totalErrors: 0, items: [] as any[], orderedIds: [] as string[] };
  }

  // Garante ordenação cronológica exata (mais antiga -> mais recente)
  const sortedAttempts = [...(allAttempts as any[])].sort((a, b) => {
    const tA = toTimestamp(a.createdAt ?? a._raw?.created_at);
    const tB = toTimestamp(b.createdAt ?? b._raw?.created_at);
    return tA - tB;
  });

  const statsByQuestion = new Map<
    string,
    { lastIsCorrect: boolean; wrongCount: number; lastWrongAt: number }
  >();

  for (const attempt of sortedAttempts) {
    const qId =
      attempt.itemId ||
      attempt._raw?.item_id ||
      attempt.questionId ||
      attempt._raw?.question_id;

    if (!qId) continue;

    const isCorrect = Boolean(attempt.isCorrect ?? attempt._raw?.is_correct);
    const createdAtTs = toTimestamp(attempt.createdAt ?? attempt._raw?.created_at);

    const prev = statsByQuestion.get(qId) || {
      lastIsCorrect: true,
      wrongCount: 0,
      lastWrongAt: 0,
    };

    statsByQuestion.set(qId, {
      lastIsCorrect: isCorrect,
      wrongCount: isCorrect ? prev.wrongCount : prev.wrongCount + 1,
      lastWrongAt: isCorrect ? prev.lastWrongAt : createdAtTs,
    });
  }

  const pendingErrorIds: string[] = [];
  statsByQuestion.forEach((stat, qId) => {
    if (!stat.lastIsCorrect) {
      pendingErrorIds.push(qId);
    }
  });

  if (pendingErrorIds.length === 0) {
    return { totalErrors: 0, items: [] as any[], orderedIds: [] as string[] };
  }

  const qConditions: any[] = [
    Q.where('id', Q.oneOf(pendingErrorIds)),
    Q.where('type', Q.oneOf(['multiple_choice', 'true_false'])),
  ];

  if (discIds !== null) {
    qConditions.push(Q.where('discipline_id', Q.oneOf(discIds)));
  }

  const validErrorQuestions = await database
    .get('questions')
    .query(...qConditions)
    .fetch();

  // Ordenação estratégica do Caderno de Erros:
  // 1. Maior número de erros históricos primeiro
  // 2. Erro mais antigo primeiro
  const sortedQuestions = [...(validErrorQuestions as any[])].sort((a, b) => {
    const sA = statsByQuestion.get(a.id)!;
    const sB = statsByQuestion.get(b.id)!;
    if (sB.wrongCount !== sA.wrongCount) return sB.wrongCount - sA.wrongCount;
    return sA.lastWrongAt - sB.lastWrongAt;
  });

  const totalErrors = sortedQuestions.length;
  const limit = options?.limit;
  const items = limit && limit > 0 ? sortedQuestions.slice(0, limit) : sortedQuestions;

  return {
    totalErrors,
    items,
    orderedIds: items.map((q: any) => q.id),
  };
}