import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import {
  NobProvider,
  NobTutorContext,
  NobTutorMessage,
  buildCommentSummaryPrompt,
  buildDoubtFlashcardPrompt,
  parseDoubtFlashcardResponse,
} from './nobQuestionTutor';
import { requestNobTextCompletion } from './nobVoiceEngine';

// ============================================================================
// 1. HELPERS DE CONTEXTO NO WATERMELONDB (Histórico de Erros + Nomes)
// ============================================================================

const nameCache = new Map<string, string>();

/**
 * Busca os nomes de Disciplina e Tópico no WatermelonDB (com cache leve em memória).
 */
export async function resolveContextHierarchyNames(params: {
  disciplineId?: string | null;
  topicId?: string | null;
}): Promise<{ disciplineName: string | null; topicName: string | null }> {
  let disciplineName: string | null = null;
  let topicName: string | null = null;

  if (params.disciplineId) {
    const key = `d:${params.disciplineId}`;
    if (nameCache.has(key)) {
      disciplineName = nameCache.get(key) || null;
    } else {
      try {
        const rec: any = await database.get('disciplines').find(params.disciplineId);
        disciplineName = rec?.name || null;
        if (disciplineName) nameCache.set(key, disciplineName);
      } catch {}
    }
  }

  if (params.topicId) {
    const key = `t:${params.topicId}`;
    if (nameCache.has(key)) {
      topicName = nameCache.get(key) || null;
    } else {
      try {
        const rec: any = await database.get('topics').find(params.topicId);
        topicName = rec?.name || null;
        if (topicName) nameCache.set(key, topicName);
      } catch {}
    }
  }

  return { disciplineName, topicName };
}

/**
 * Consulta no WatermelonDB quantas vezes o aluno já tentou e errou este item anteriormente.
 */
export async function fetchQuestionAttemptStats(
  itemId: string
): Promise<{ previousAttemptsCount: number; previousErrorsCount: number }> {
  if (!itemId) return { previousAttemptsCount: 0, previousErrorsCount: 0 };

  try {
    const attempts = await database
      .get('question_attempts')
      .query(Q.or(Q.where('item_id', itemId), Q.where('question_id', itemId)))
      .fetch();

    const previousAttemptsCount = attempts.length;
    const previousErrorsCount = attempts.filter((a: any) => a.isCorrect === false).length;
    return { previousAttemptsCount, previousErrorsCount };
  } catch {
    return { previousAttemptsCount: 0, previousErrorsCount: 0 };
  }
}

// ============================================================================
// 2. AÇÃO 1: ANEXAR RESUMO DO NOB AO COMENTÁRIO DA QUESTÃO ATUAL
// ============================================================================

function parseRawContentSafe(raw: any): { obj: Record<string, any>; wasString: boolean } {
  const wasString = typeof raw === 'string';
  let parsed = raw;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {}
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch {}
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { obj: {}, wasString };
  }
  return { obj: { ...parsed }, wasString };
}

function sanitizeSummaryHtml(raw: string): string {
  let clean = raw
    .replace(/```html/gi, '')
    .replace(/```/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .trim();

  // Converte eventual markdown residual para HTML limpo
  clean = clean
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>');

  if (!/<(p|ul|ol|div|blockquote)\b/i.test(clean)) {
    const paragraphs = clean
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`);
    clean = paragraphs.join('');
  }

  return clean;
}

export interface AppendCommentResult {
  itemId: string;
  addedHtml: string;
  updatedExplanation: string;
}

/**
 * Gera um resumo limpo da explicação do NOB e anexa diretamente ao campo `explanation`
 * da questão atual no WatermelonDB, sem apagar o comentário pré-existente.
 */
export async function appendNobSummaryToQuestionComment(params: {
  context: NobTutorContext;
  messages: NobTutorMessage[];
  provider: NobProvider;
}): Promise<AppendCommentResult> {
  const { context, messages, provider } = params;

  if (!context.itemId || context.itemKind === 'flashcard') {
    throw new Error('Esta ação está disponível apenas para questões.');
  }

  const prompt = buildCommentSummaryPrompt(context, messages);
  const rawSummary = await requestNobTextCompletion({
    prompt,
    provider,
    contextName: context.disciplineName || 'Resumo para Comentário',
    temperature: 0.3,
    maxOutputTokens: 380,
  });

  const cleanSummaryHtml = sanitizeSummaryHtml(rawSummary);
  if (!cleanSummaryHtml) {
    throw new Error('O NOB não gerou conteúdo suficiente para anexar.');
  }

  const nobNoteBlock = `<div class="rk-nob-comment-note"><p><strong>Nota do Tutor NOB</strong></p>${cleanSummaryHtml}</div>`;

  const record: any = await database.get('questions').find(context.itemId);
  const { obj: currentContent, wasString } = parseRawContentSafe(record.content);

  const existingExplanation =
    typeof currentContent.explanation === 'string' ? currentContent.explanation.trim() : '';

  const updatedExplanation = existingExplanation
    ? `${existingExplanation}\n${nobNoteBlock}`
    : nobNoteBlock;

  const updatedContentObj = {
    ...currentContent,
    explanation: updatedExplanation,
  };

  await database.write(async () => {
    await record.update((q: any) => {
      q.content = wasString ? JSON.stringify(updatedContentObj) : updatedContentObj;
    });
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('reino_question_explanation_updated', {
        detail: {
          itemId: context.itemId,
          explanation: updatedExplanation,
        },
      })
    );
  }

  return {
    itemId: context.itemId,
    addedHtml: nobNoteBlock,
    updatedExplanation,
  };
}

// ============================================================================
// 3. AÇÃO 2: VIRAR FLASHCARD DA DÚVIDA (Sugestão + Gravação no WatermelonDB)
// ============================================================================

export interface DoubtFlashcardDraft {
  front: string;
  back: string;
}

/**
 * Solicita ao NOB uma sugestão enxuta de Frente/Verso focada na dúvida discutida.
 */
export async function generateDoubtFlashcardSuggestion(params: {
  context: NobTutorContext;
  messages: NobTutorMessage[];
  provider: NobProvider;
}): Promise<DoubtFlashcardDraft> {
  const prompt = buildDoubtFlashcardPrompt(params.context, params.messages);
  const raw = await requestNobTextCompletion({
    prompt,
    provider: params.provider,
    contextName: params.context.disciplineName || 'Flashcard da Dúvida',
    temperature: 0.35,
    maxOutputTokens: 360,
  });

  return parseDoubtFlashcardResponse(raw);
}

export interface SaveDoubtFlashcardResult {
  id: string;
  disciplineId: string | null;
  topicId: string | null;
}

/**
 * Salva o novo Flashcard confirmado/editado pelo usuário na mesma Disciplina e Tópico
 * do item atual, já registrando o review inicial para o FSRS/MixPlayer.
 */
export async function saveDoubtFlashcardToDb(params: {
  front: string;
  back: string;
  context: NobTutorContext;
  provider: NobProvider;
}): Promise<SaveDoubtFlashcardResult> {
  const cleanFront = params.front.trim();
  const cleanBack = params.back.trim();

  if (!cleanFront || !cleanBack) {
    throw new Error('Preencha a Frente e o Verso antes de salvar o flashcard.');
  }

  // Herda disciplina/tópico/trilha do contexto e faz fallback direto no registro original do banco
  let disciplineId: string | null = params.context.disciplineId ?? null;
  let topicId: string | null = params.context.topicId ?? null;
  let trackId: string | null = null;

  if (params.context.itemId) {
    try {
      const origin: any = await database.get('questions').find(params.context.itemId);
      if (!disciplineId && origin?.disciplineId) disciplineId = origin.disciplineId;
      if (!topicId && origin?.topicId) topicId = origin.topicId;
      if (origin?.trackId) trackId = origin.trackId;
    } catch {}
  }

  const now = Date.now();
  let createdId = '';

  await database.write(async () => {
    const newCard = await database.get('questions').create((q: any) => {
      q.disciplineId = disciplineId;
      q.topicId = topicId;
      if (trackId) q.trackId = trackId;
      q.type = 'flashcard';
      q.content = {
        type: 'flashcard',
        front: cleanFront,
        back: cleanBack,
      };
      q.metadata = {
        source: `NOB Tutor Voz (${params.provider})`,
        from_question_id: params.context.itemId || null,
        imported_at: new Date(now).toISOString(),
      };
    });

    createdId = newCard.id;

    // Review inicial pronto para repetição espaçada (compatível com FlashcardReview.ts e MixPlayer)
    await database.get('flashcard_reviews').create((r: any) => {
      r.itemId = newCard.id;
      r.state = 0;
      r.difficulty = 0;
      r.stability = 0;
      r.reps = 0;
      r.lapses = 0;
      r.lastReview = now;
      r.nextReview = now;
    });
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('reino_flashcard_created', {
        detail: {
          id: createdId,
          disciplineId,
          topicId,
          sourceItemId: params.context.itemId,
        },
      })
    );
  }

  return { id: createdId, disciplineId, topicId };
}