import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import { NobContextData } from './nobAgentCore';
import { stripHtmlForPrompt } from './nobQuestionTutor';

export interface WeakSpotStat {
  key: string;
  disciplineId: string | null;
  disciplineName: string;
  topicId: string | null;
  topicName: string | null;
  label: string;
  totalAttempts: number;
  wrongAttempts: number;
  accuracyPct: number;
  flashcardLapses: number;
  severityScore: number;
  itemIds: string[];
}

export interface MissedQuestionSample {
  id: string;
  label: string;
  wrongCount: number;
  promptSnippet: string;
}

export interface ErrorXrayData {
  scopeLabel: string;
  totalAttemptsAnalyzed: number;
  totalWrongAttempts: number;
  globalAccuracyPct: number;
  topWeakSpots: WeakSpotStat[];
  topMissedQuestions: MissedQuestionSample[];
  recommendedItemIds: string[];
  promptBlock: string;
}

function safeParseContent(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const first = JSON.parse(raw);
    return typeof first === 'string' ? JSON.parse(first) : first || {};
  } catch {
    return {};
  }
}

export async function buildErrorXrayData(
  scope: 'global' | 'specific',
  context?: NobContextData
): Promise<ErrorXrayData> {
  const [allDisciplines, allTopics, allAttempts, allReviews] = await Promise.all([
    database.get('disciplines').query().fetch(),
    database.get('topics').query().fetch(),
    database.get('question_attempts').query().fetch(),
    database.get('flashcard_reviews').query().fetch(),
  ]);

  const discNameById = new Map<string, string>();
  allDisciplines.forEach((d: any) => discNameById.set(d.id, d.name || 'Disciplina'));

  const topicNameById = new Map<string, string>();
  allTopics.forEach((t: any) => topicNameById.set(t.id, t.name || 'Assunto'));

  // 1. Filtra o universo de itens conforme o escopo (Global ou Pasta/Trilha atual)
  let scopedQuestions: any[] = [];
  let scopeLabel = 'Sistema Completo';

  if (scope === 'specific' && context && context.type !== 'livre') {
    scopeLabel = context.name;
    if (context.type === 'notebook') {
      const links = await database
        .get('notebook_items')
        .query(Q.where('notebook_id', context.id))
        .fetch();
      const ids = links.map((l: any) => l.itemId || l._raw?.item_id).filter(Boolean);
      if (ids.length > 0) {
        scopedQuestions = await database
          .get('questions')
          .query(Q.where('id', Q.oneOf(ids)))
          .fetch();
      }
    } else if (context.type === 'track') {
      const trackDiscs = allDisciplines.filter((d: any) => d.trackId === context.id);
      const dIds = trackDiscs.map((d: any) => d.id);
      if (dIds.length > 0) {
        scopedQuestions = await database
          .get('questions')
          .query(Q.where('discipline_id', Q.oneOf(dIds)))
          .fetch();
      }
    } else if (context.type === 'discipline') {
      scopedQuestions = await database
        .get('questions')
        .query(Q.where('discipline_id', context.id))
        .fetch();
    } else if (context.type === 'topic') {
      scopedQuestions = await database
        .get('questions')
        .query(Q.where('topic_id', context.id))
        .fetch();
    }
  } else {
    scopedQuestions = await database
      .get('questions')
      .query(Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard'])))
      .fetch();
  }

  const questionById = new Map<string, any>();
  scopedQuestions.forEach((q: any) => questionById.set(q.id, q));

  // 2. Agrega tentativas e lapsos por Disciplina > Assunto
  const groupMap = new Map<
    string,
    {
      disciplineId: string | null;
      disciplineName: string;
      topicId: string | null;
      topicName: string | null;
      totalAttempts: number;
      wrongAttempts: number;
      flashcardLapses: number;
      wrongItemIds: Set<string>;
      allItemIds: Set<string>;
    }
  >();

  const ensureGroup = (q: any) => {
    const discId: string | null = q.disciplineId || q._raw?.discipline_id || null;
    const topicId: string | null = q.topicId || q._raw?.topic_id || null;
    const key = `${discId || 'geral'}::${topicId || 'root'}`;

    let entry = groupMap.get(key);
    if (!entry) {
      entry = {
        disciplineId: discId,
        disciplineName: (discId && discNameById.get(discId)) || 'Geral / Cadernos',
        topicId,
        topicName: (topicId && topicNameById.get(topicId)) || null,
        totalAttempts: 0,
        wrongAttempts: 0,
        flashcardLapses: 0,
        wrongItemIds: new Set<string>(),
        allItemIds: new Set<string>(),
      };
      groupMap.set(key, entry);
    }
    entry.allItemIds.add(q.id);
    return entry;
  };

  let totalAttemptsAnalyzed = 0;
  let totalWrongAttempts = 0;
  const wrongCountByItem = new Map<string, number>();

  for (const att of allAttempts as any[]) {
    const itemId = att.itemId || att._raw?.item_id;
    const q = itemId ? questionById.get(itemId) : null;
    if (!q) continue;

    const grp = ensureGroup(q);
    grp.totalAttempts += 1;
    totalAttemptsAnalyzed += 1;

    if (!att.isCorrect) {
      grp.wrongAttempts += 1;
      totalWrongAttempts += 1;
      grp.wrongItemIds.add(q.id);
      wrongCountByItem.set(q.id, (wrongCountByItem.get(q.id) || 0) + 1);
    }
  }

  for (const rev of allReviews as any[]) {
    const itemId = rev.itemId || rev._raw?.item_id;
    const q = itemId ? questionById.get(itemId) : null;
    if (!q) continue;

    const lapses = Number(rev.lapses || 0);
    if (lapses > 0) {
      const grp = ensureGroup(q);
      grp.flashcardLapses += lapses;
      grp.wrongItemIds.add(q.id);
    }
  }

  // 3. Ranqueia os 3 piores pontos fracos por severidade
  const weakSpots: WeakSpotStat[] = [];
  for (const [key, g] of groupMap.entries()) {
    if (g.wrongAttempts === 0 && g.flashcardLapses === 0) continue;

    const accuracyPct =
      g.totalAttempts > 0
        ? Math.round(((g.totalAttempts - g.wrongAttempts) / g.totalAttempts) * 100)
        : 0;
    const errorRate = g.totalAttempts > 0 ? g.wrongAttempts / g.totalAttempts : 0.6;
    const severityScore = g.wrongAttempts * (1 + errorRate) + g.flashcardLapses * 1.4;
    const label = g.topicName ? `${g.disciplineName} › ${g.topicName}` : g.disciplineName;

    // Prioriza os itens errados e completa com outros itens do mesmo assunto se necessário
    const prioritizedIds = Array.from(g.wrongItemIds);
    for (const id of g.allItemIds) {
      if (prioritizedIds.length >= 12) break;
      if (!g.wrongItemIds.has(id)) prioritizedIds.push(id);
    }

    weakSpots.push({
      key,
      disciplineId: g.disciplineId,
      disciplineName: g.disciplineName,
      topicId: g.topicId,
      topicName: g.topicName,
      label,
      totalAttempts: g.totalAttempts,
      wrongAttempts: g.wrongAttempts,
      accuracyPct,
      flashcardLapses: g.flashcardLapses,
      severityScore,
      itemIds: prioritizedIds,
    });
  }

  weakSpots.sort((a, b) => b.severityScore - a.severityScore);
  const topWeakSpots = weakSpots.slice(0, 3);

  // 4. Seleciona até 10 questões mais erradas com trecho real do enunciado
  const topMissedQuestions: MissedQuestionSample[] = Array.from(wrongCountByItem.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, wrongCount]) => {
      const q = questionById.get(id);
      const c = safeParseContent(q?.content ?? q?._raw?.content);
      const discId = q?.disciplineId || q?._raw?.discipline_id;
      const topicId = q?.topicId || q?._raw?.topic_id;
      const dName = (discId && discNameById.get(discId)) || 'Geral';
      const tName = topicId ? topicNameById.get(topicId) : null;
      const rawText = stripHtmlForPrompt(c.prompt || c.front || q?.name || '');

      return {
        id,
        label: tName ? `${dName} › ${tName}` : dName,
        wrongCount,
        promptSnippet: rawText.slice(0, 180) + (rawText.length > 180 ? '...' : ''),
      };
    });

  // 5. Monta a fila tática dos 3 pontos fracos (até 25 itens únicos)
  const recommendedSet = new Set<string>();
  for (const spot of topWeakSpots) {
    for (const id of spot.itemIds) {
      if (recommendedSet.size >= 25) break;
      recommendedSet.add(id);
    }
  }
  const recommendedItemIds = Array.from(recommendedSet);

  const globalAccuracyPct =
    totalAttemptsAnalyzed > 0
      ? Math.round(((totalAttemptsAnalyzed - totalWrongAttempts) / totalAttemptsAnalyzed) * 100)
      : 0;

  const weakSpotsText =
    topWeakSpots.length > 0
      ? topWeakSpots
          .map(
            (s, i) =>
              `${i + 1}. ${s.label} — ${s.wrongAttempts} erro(s) em ${s.totalAttempts} tentativa(s) (acerto: ${s.accuracyPct}%) | ${s.flashcardLapses} lapso(s) em flashcards`
          )
          .join('\n')
      : 'Nenhum erro registrado neste escopo.';

  const missedSamplesText =
    topMissedQuestions.length > 0
      ? topMissedQuestions
          .map((m, i) => `${i + 1}. [${m.label} | ${m.wrongCount}x errada] "${m.promptSnippet}"`)
          .join('\n')
      : 'Sem amostras de questões erradas.';

  const promptBlock = `ESCOPO DO RAIO-X: ${scopeLabel}
RESUMO GERAL: ${totalAttemptsAnalyzed} tentativas analisadas | ${totalWrongAttempts} erros | Taxa de acerto: ${globalAccuracyPct}%

TOP 3 PONTOS FRACOS REAIS (POR DISCIPLINA/ASSUNTO):
${weakSpotsText}

AMOSTRA DAS QUESTÕES MAIS ERRADAS PELO ALUNO:
${missedSamplesText}`;

  return {
    scopeLabel,
    totalAttemptsAnalyzed,
    totalWrongAttempts,
    globalAccuracyPct,
    topWeakSpots,
    topMissedQuestions,
    recommendedItemIds,
    promptBlock,
  };
}