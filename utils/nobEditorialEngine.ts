import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import { NobProvider } from './nobQuestionTutor';
import { NobContextData, extractJsonObjectFromLlm } from './nobAgentCore';

const DEFAULT_API_BASE = 'https://rei-study-app.vercel.app';
const CHUNK_SIZE = 5;
const DEFAULT_BATCH_LIMIT = 15;
const MAX_BATCH_LIMIT = 30;

function getApiBase(): string {
  return (
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) ||
    DEFAULT_API_BASE
  );
}

function safeParseJson(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  let parsed: any = raw;
  try {
    parsed = JSON.parse(parsed);
  } catch {
    return {};
  }
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return {};
    }
  }
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function stripHtmlText(html: unknown): string {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countImageTags(html: unknown): number {
  const matches = String(html || '').match(/<img\b/gi);
  return matches ? matches.length : 0;
}

/**
 * Garante que nenhuma imagem <img> original seja perdida durante um refinamento editorial.
 */
function guardImagesPreserved(originalHtml: unknown, refinedHtml: unknown): string {
  const orig = String(originalHtml || '');
  const next = String(refinedHtml || '').trim();
  if (!next) return orig;
  const origImgCount = countImageTags(orig);
  if (origImgCount > 0 && countImageTags(next) < origImgCount) {
    return orig;
  }
  return next;
}

function clampLimit(raw: unknown, fallback = DEFAULT_BATCH_LIMIT): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(1, Math.min(Math.round(n), MAX_BATCH_LIMIT));
}

async function fetchFolderRecords(
  context: NobContextData,
  allowedTypes: Array<'multiple_choice' | 'true_false' | 'flashcard'>
): Promise<any[]> {
  if (context.type === 'notebook') {
    const links = await database
      .get('notebook_items')
      .query(Q.where('notebook_id', context.id))
      .fetch();
    const ids = links.map((l: any) => l.itemId || l._raw?.item_id).filter(Boolean);
    if (ids.length === 0) return [];
    return database
      .get('questions')
      .query(Q.where('id', Q.oneOf(ids)), Q.where('type', Q.oneOf(allowedTypes)))
      .fetch();
  }

  if (context.type === 'topic') {
    return database
      .get('questions')
      .query(Q.where('topic_id', context.id), Q.where('type', Q.oneOf(allowedTypes)))
      .fetch();
  }

  if (context.type === 'discipline') {
    return database
      .get('questions')
      .query(Q.where('discipline_id', context.id), Q.where('type', Q.oneOf(allowedTypes)))
      .fetch();
  }

  return [];
}

async function callEditorialLlm(params: {
  prompt: string;
  provider: NobProvider;
  contextName: string;
  maxOutputTokens?: number;
}): Promise<any> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Você está offline. Conecte-se à internet para rodar o Editor Editorial do NOB.');
  }

  const response = await fetch(`${getApiBase()}/api/nob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', text: params.prompt }],
      contextName: params.contextName || 'Editor Editorial NOB',
      provider: params.provider,
      systemInstructionOverride:
        'Você é o Editor Editorial Sênior do StudyKing. Retorne EXCLUSIVAMENTE um JSON válido, sem texto fora do JSON. Preserve rigorosamente tags <img> e fórmulas LaTeX ($...$ / $$...$$). Nunca use LaTeX em números simples ou porcentagens comuns.',
      skipRag: true,
      temperature: 0.3,
      maxOutputTokens: params.maxOutputTokens ?? 3200,
      stream: false,
    }),
  });

  const rawText = await response.text();
  let data: any;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('O servidor retornou uma resposta inválida no modo editorial.');
  }
  if (!response.ok || !data.success) {
    throw new Error(data?.error || `Erro HTTP ${response.status} no Editor Editorial.`);
  }

  return extractJsonObjectFromLlm(data.text);
}

// ============================================================================
// 1. AUDITORIA E GERAÇÃO EM LOTE DE COMENTÁRIOS (audit_folder_comments)
// ============================================================================

export interface AuditFolderCommentsResult {
  totalEligible: number;
  updatedCount: number;
  remainingCount: number;
  updatedIds: string[];
}

export async function auditFolderComments(params: {
  context: NobContextData;
  provider: NobProvider;
  limit?: number;
  overwriteExisting?: boolean;
  instructions?: string;
  onProgress?: (msg: string) => void;
}): Promise<AuditFolderCommentsResult> {
  const { context, provider, overwriteExisting = false, instructions = '', onProgress } = params;
  const maxToProcess = clampLimit(params.limit, DEFAULT_BATCH_LIMIT);

  onProgress?.(`Analisando questões em ${context.name}...`);
  const allQuestions = await fetchFolderRecords(context, ['multiple_choice', 'true_false']);

  const eligible = allQuestions.filter((record: any) => {
    if (overwriteExisting) return true;
    const content = safeParseJson(record.content ?? record._raw?.content);
    const plainExp = stripHtmlText(content.explanation);
    return plainExp.length < 12;
  });

  if (eligible.length === 0) {
    return { totalEligible: 0, updatedCount: 0, remainingCount: 0, updatedIds: [] };
  }

  const batchRecords = eligible.slice(0, maxToProcess);
  const remainingCount = Math.max(0, eligible.length - batchRecords.length);
  const updatedIds: string[] = [];
  const totalChunks = Math.ceil(batchRecords.length / CHUNK_SIZE);

  for (let c = 0; c < totalChunks; c++) {
    const chunk = batchRecords.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
    onProgress?.(
      `Gerando comentários didáticos (lote ${c + 1}/${totalChunks} · ${Math.min((c + 1) * CHUNK_SIZE, batchRecords.length)}/${batchRecords.length})...`
    );

    const payloadItems = chunk.map((rec: any) => {
      const content = safeParseJson(rec.content ?? rec._raw?.content);
      return {
        id: rec.id,
        tipo: rec.type === 'true_false' ? 'certo_errado' : 'multipla_escolha',
        enunciado: stripHtmlText(content.prompt),
        alternativas: Array.isArray(content.options)
          ? content.options.map((o: any) => `${o.id}) ${stripHtmlText(o.text)}`)
          : [],
        gabarito_oficial: content.correct_answer?.[0] || '',
        comentario_atual: overwriteExisting ? stripHtmlText(content.explanation) : '',
      };
    });

    const extraRule = instructions.trim()
      ? `\nDiretriz adicional do aluno: "${instructions.trim()}".`
      : '';

    const prompt = `Gere comentários didáticos, objetivos e tecnicamente precisos (nível concurso público de alto rendimento) para cada questão abaixo, respeitando RIGOROSAMENTE o gabarito_oficial fornecido.${extraRule}

Regras obrigatórias:
1. Explique claramente por que o gabarito está correto (e, em múltipla escolha, cite brevemente o erro central das principais incorretas com <ul><li> quando útil).
2. Use HTML limpo (<p>, <strong>, <mark>, <ul>, <li>) para guiar a leitura visual.
3. NÃO use LaTeX ($...$) para números simples ou porcentagens comuns (use 80%, art. 37, § 6º, etc.).
4. Retorne EXCLUSIVAMENTE JSON válido no formato:
\`\`\`json
{
  "items": [
    {
      "id": "ID_EXATO_DA_QUESTAO",
      "explanation": "<p><strong>Gabarito: C.</strong> Comentário didático com <mark>destaque</mark>...</p>"
    }
  ]
}
\`\`\`

Questões:
${JSON.stringify(payloadItems)}`;

    const parsed = await callEditorialLlm({
      prompt,
      provider,
      contextName: context.name,
    });

    const returnedItems: Array<{ id: string; explanation: string }> = Array.isArray(parsed?.items)
      ? parsed.items
      : [];
    const byId = new Map(returnedItems.map((it) => [String(it.id), String(it.explanation || '').trim()]));

    await database.write(async () => {
      for (const rec of chunk) {
        const newExp = byId.get(rec.id);
        if (!newExp || stripHtmlText(newExp).length < 10) continue;

        const currentContent = safeParseJson(rec.content ?? rec._raw?.content);
        const safeExp = overwriteExisting
          ? guardImagesPreserved(currentContent.explanation, newExp)
          : newExp;

        const currentMeta = safeParseJson(rec.metadata ?? rec._raw?.metadata);
        const updatedContent = { ...currentContent, explanation: safeExp };
        const updatedMeta = {
          ...currentMeta,
          editorial_comment_by: `NOB (${provider})`,
          editorial_updated_at: new Date().toISOString(),
        };

        await rec.update((q: any) => {
          q.content = JSON.stringify(updatedContent);
          q.metadata = JSON.stringify(updatedMeta);
        });
        updatedIds.push(rec.id);
      }
    });
  }

  return {
    totalEligible: eligible.length,
    updatedCount: updatedIds.length,
    remainingCount,
    updatedIds,
  };
}

// ============================================================================
// 2. REFINAMENTO EM LOTE DE FORMATAÇÃO E PORTUGUÊS (refine_folder_formatting)
// ============================================================================

export interface RefineFolderResult {
  totalFound: number;
  updatedCount: number;
  remainingCount: number;
  updatedIds: string[];
}

export async function refineFolderFormatting(params: {
  context: NobContextData;
  provider: NobProvider;
  limit?: number;
  instructions?: string;
  onProgress?: (msg: string) => void;
}): Promise<RefineFolderResult> {
  const { context, provider, instructions = '', onProgress } = params;
  const maxToProcess = clampLimit(params.limit, 10);

  onProgress?.(`Carregando questões e flashcards em ${context.name}...`);
  const records = await fetchFolderRecords(context, ['multiple_choice', 'true_false', 'flashcard']);

  if (records.length === 0) {
    return { totalFound: 0, updatedCount: 0, remainingCount: 0, updatedIds: [] };
  }

  const batchRecords = records.slice(0, maxToProcess);
  const remainingCount = Math.max(0, records.length - batchRecords.length);
  const updatedIds: string[] = [];
  const totalChunks = Math.ceil(batchRecords.length / CHUNK_SIZE);

  for (let c = 0; c < totalChunks; c++) {
    const chunk = batchRecords.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
    onProgress?.(
      `Revisando e formatando itens (lote ${c + 1}/${totalChunks} · ${Math.min((c + 1) * CHUNK_SIZE, batchRecords.length)}/${batchRecords.length})...`
    );

    const payloadItems = chunk.map((rec: any) => {
      const content = safeParseJson(rec.content ?? rec._raw?.content);
      if (rec.type === 'flashcard') {
        return {
          id: rec.id,
          type: 'flashcard',
          front: content.front || '',
          back: content.back || '',
        };
      }
      return {
        id: rec.id,
        type: rec.type,
        prompt: content.prompt || '',
        options: Array.isArray(content.options) ? content.options : [],
        explanation: content.explanation || '',
      };
    });

    const extraRule = instructions.trim()
      ? `\nPedido específico do aluno: "${instructions.trim()}".`
      : '';

    const prompt = `Revise a ortografia, clareza e formatação visual dos itens abaixo sem alterar o sentido jurídico/técnico nem o gabarito.${extraRule}

Regras invioláveis:
1. PRESERVE 100% de qualquer tag <img ...> existente exatamente onde está.
2. PRESERVE fórmulas LaTeX ($...$ / $$...$$), mas NÃO adicione LaTeX em números comuns.
3. Em questões: use <strong> em termos-chave ("INCORRETO", "EXCETO", prazos, palavras absolutas), quebre itens romanos (I., II., III.) em linhas separadas com <br/> e use <mark> no ponto decisivo do comentário (se houver comentário; se estiver vazio, mantenha "").
4. Em múltipla escolha: mantenha EXATAMENTE os mesmos IDs e quantidade de alternativas.
5. Em flashcards: use <strong> e <mark> de forma limpa para destaque visual.
6. Retorne EXCLUSIVAMENTE JSON válido no formato:
\`\`\`json
{
  "items": [
    {
      "id": "ID_EXATO",
      "prompt": "...",
      "options": [{"id": "A", "text": "..."}],
      "explanation": "..."
    },
    {
      "id": "ID_EXATO_FLASHCARD",
      "front": "...",
      "back": "..."
    }
  ]
}
\`\`\`

Itens:
${JSON.stringify(payloadItems)}`;

    const parsed = await callEditorialLlm({
      prompt,
      provider,
      contextName: context.name,
      maxOutputTokens: 3800,
    });

    const returnedItems: any[] = Array.isArray(parsed?.items) ? parsed.items : [];
    const byId = new Map(returnedItems.map((it) => [String(it.id), it]));

    await database.write(async () => {
      for (const rec of chunk) {
        const refined = byId.get(rec.id);
        if (!refined) continue;

        const currentContent = safeParseJson(rec.content ?? rec._raw?.content);
        const currentMeta = safeParseJson(rec.metadata ?? rec._raw?.metadata);
        let updatedContent = { ...currentContent };

        if (rec.type === 'flashcard') {
          updatedContent.front = guardImagesPreserved(currentContent.front, refined.front);
          updatedContent.back = guardImagesPreserved(currentContent.back, refined.back);
        } else {
          updatedContent.prompt = guardImagesPreserved(currentContent.prompt, refined.prompt);
          if (typeof refined.explanation === 'string' && stripHtmlText(currentContent.explanation).length > 0) {
            updatedContent.explanation = guardImagesPreserved(
              currentContent.explanation,
              refined.explanation
            );
          }
          if (
            rec.type === 'multiple_choice' &&
            Array.isArray(currentContent.options) &&
            Array.isArray(refined.options) &&
            refined.options.length === currentContent.options.length
          ) {
            updatedContent.options = currentContent.options.map((origOpt: any, idx: number) => {
              const matched =
                refined.options.find(
                  (ro: any) => String(ro?.id || '').toUpperCase() === String(origOpt.id).toUpperCase()
                ) || refined.options[idx];
              return {
                id: origOpt.id,
                text: guardImagesPreserved(origOpt.text, matched?.text),
              };
            });
          }
        }

        const updatedMeta = {
          ...currentMeta,
          editorial_refined_by: `NOB (${provider})`,
          editorial_updated_at: new Date().toISOString(),
        };

        await rec.update((q: any) => {
          q.content = JSON.stringify(updatedContent);
          q.metadata = JSON.stringify(updatedMeta);
        });
        updatedIds.push(rec.id);
      }
    });
  }

  return {
    totalFound: records.length,
    updatedCount: updatedIds.length,
    remainingCount,
    updatedIds,
  };
}

// ============================================================================
// 3. REFINAMENTO CIRÚRGICO DE UM ÚNICO ITEM (refine_item_content)
// ============================================================================

export interface RefineSingleItemResult {
  ok: boolean;
  summary: string;
  itemType?: string;
}

export async function refineSingleItem(params: {
  itemId: string;
  provider: NobProvider;
  instructions: string;
  onProgress?: (msg: string) => void;
}): Promise<RefineSingleItemResult> {
  const { itemId, provider, instructions, onProgress } = params;

  let record: any;
  try {
    record = await database.get('questions').find(itemId);
  } catch {
    return { ok: false, summary: `Item "${itemId}" não encontrado na base local.` };
  }

  if (record.type === 'note' || record.type === 'mindmap') {
    return {
      ok: false,
      summary:
        'A edição editorial automática está ativa apenas para Questões e Flashcards (Notas e Mapas estão preservados).',
      itemType: record.type,
    };
  }

  onProgress?.('Refinando conteúdo do item selecionado...');
  const currentContent = safeParseJson(record.content ?? record._raw?.content);
  const currentMeta = safeParseJson(record.metadata ?? record._raw?.metadata);

  const isFlashcard = record.type === 'flashcard';
  const itemSnapshot = isFlashcard
    ? {
        type: 'flashcard',
        front: currentContent.front || '',
        back: currentContent.back || '',
      }
    : {
        type: record.type,
        prompt: currentContent.prompt || '',
        options: Array.isArray(currentContent.options) ? currentContent.options : [],
        correct_answer: currentContent.correct_answer || [],
        explanation: currentContent.explanation || '',
      };

  const prompt = `Aplique o seguinte pedido editorial do aluno sobre este item do StudyKing:
"${instructions || 'Revise o português, melhore a didática e destaque os termos-chave com HTML limpo.'}"

Regras invioláveis:
1. PRESERVE 100% de qualquer tag <img ...> original.
2. NÃO altere o gabarito (correct_answer) nem os IDs das alternativas, a menos que o pedido cite correção de gabarito explicitamente.
3. Use HTML limpo (<strong>, <mark>, <ul>, <li>, <p>) e nunca use LaTeX para números simples.
4. Retorne EXCLUSIVAMENTE um JSON válido com os campos atualizados:
${
  isFlashcard
    ? '{"front": "...", "back": "..."}'
    : '{"prompt": "...", "options": [{"id": "A", "text": "..."}], "explanation": "..."}'
}

Item atual:
${JSON.stringify(itemSnapshot)}`;

  const refined = await callEditorialLlm({
    prompt,
    provider,
    contextName: 'Refinamento Editorial',
    maxOutputTokens: 2000,
  });

  const updatedContent = { ...currentContent };

  if (isFlashcard) {
    updatedContent.front = guardImagesPreserved(currentContent.front, refined.front);
    updatedContent.back = guardImagesPreserved(currentContent.back, refined.back);
  } else {
    if (typeof refined.prompt === 'string') {
      updatedContent.prompt = guardImagesPreserved(currentContent.prompt, refined.prompt);
    }
    if (typeof refined.explanation === 'string') {
      updatedContent.explanation = guardImagesPreserved(
        currentContent.explanation,
        refined.explanation
      );
    }
    if (
      record.type === 'multiple_choice' &&
      Array.isArray(currentContent.options) &&
      Array.isArray(refined.options) &&
      refined.options.length === currentContent.options.length
    ) {
      updatedContent.options = currentContent.options.map((origOpt: any, idx: number) => {
        const matched =
          refined.options.find(
            (ro: any) => String(ro?.id || '').toUpperCase() === String(origOpt.id).toUpperCase()
          ) || refined.options[idx];
        return {
          id: origOpt.id,
          text: guardImagesPreserved(origOpt.text, matched?.text),
        };
      });
    }
  }

  const updatedMeta = {
    ...currentMeta,
    editorial_refined_by: `NOB (${provider})`,
    editorial_updated_at: new Date().toISOString(),
  };

  await database.write(async () => {
    await record.update((q: any) => {
      q.content = JSON.stringify(updatedContent);
      q.metadata = JSON.stringify(updatedMeta);
    });
  });

  return {
    ok: true,
    summary: isFlashcard
      ? 'Flashcard refinado e atualizado na base local.'
      : 'Questão refinada e atualizada na base local.',
    itemType: record.type,
  };
}