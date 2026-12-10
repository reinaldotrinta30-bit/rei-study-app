import { synchronize } from '@nozbe/watermelondb/sync';
import { database } from './index';
import { supabase } from '../lib/supabase';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';

// === O CADEADO DE SEGURANÇA GLOBAL ===
let isSyncing = false;

const R2_PUBLIC_URL =
  process.env.NEXT_PUBLIC_R2_PUBLIC_URL ||
  'https://pub-4cd589c61505404389499a94f2745719.r2.dev';

// Restaura URLs de imagens cacheadas localmente no Android de volta para a URL pública da Cloudflare R2
const restoreR2Urls = (str: string) => {
  return str.replace(
    /(?:https?:\/\/localhost|capacitor:\/\/localhost)[^\s"'>\\]*\/reino_cache\/([^\s"'>\\]+)/g,
    `${R2_PUBLIC_URL}/$1`
  );
};

// Limpa os campos internos e traduz as datas do formato Celular para o formato Nuvem
const sanitizeRecord = (record: any) => {
  const clean = { ...record };
  delete clean._status;
  delete clean._changed;

  // Conversão de Timestamps (Número) para ISO 8601 (String do Supabase)
  if (clean.created_at) clean.created_at = new Date(clean.created_at).toISOString();
  if (clean.updated_at) clean.updated_at = new Date(clean.updated_at).toISOString();
  if (clean.last_review) clean.last_review = new Date(clean.last_review).toISOString();
  if (clean.next_review) clean.next_review = new Date(clean.next_review).toISOString();
  if (typeof clean.last_active === 'number') {
    clean.last_active = new Date(clean.last_active).toISOString();
  }

  // Garante que URLs offline do Android voltem a ser links R2 antes de subir para a nuvem
  if (typeof clean.content === 'string') {
    const restoredContent = restoreR2Urls(clean.content);
    try {
      clean.content = JSON.parse(restoredContent);
    } catch (e) {
      clean.content = restoredContent;
    }
  }

  if (typeof clean.metadata === 'string') {
    try { clean.metadata = JSON.parse(clean.metadata); } catch (e) {}
  }

  if (typeof clean.weekly_plan === 'string') {
    try { clean.weekly_plan = JSON.parse(clean.weekly_plan); } catch (e) {}
  }

  return clean;
};

// Envia registros em lotes pequenos para evitar estourar limite de payload no Supabase
async function upsertInChunks(tableName: string, rows: any[], chunkSize: number = 150) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(tableName).upsert(chunk);
    if (error) {
      throw new Error(`Falha ao enviar lote para ${tableName}: ${error.message}`);
    }
  }
}

// Envia tabelas hierárquicas (topics / notebooks) em camadas: Pai primeiro, Filho depois
async function upsertHierarchical(tableName: string, rows: any[]) {
  let pending = [...rows];
  while (pending.length > 0) {
    const levelChunk = pending.filter((item) => {
      const parentId = item.parent_id || item.parentId;
      return !parentId || !pending.some((p) => p.id === parentId);
    });

    if (levelChunk.length > 0) {
      await upsertInChunks(tableName, levelChunk);
      const chunkIds = new Set(levelChunk.map((c) => c.id));
      pending = pending.filter((p) => !chunkIds.has(p.id));
    } else {
      // Fuga de segurança para referências órfãs
      await upsertInChunks(tableName, pending);
      break;
    }
  }
}

export async function syncDatabase() {
  if (isSyncing) {
    console.log("Sincronização já em andamento. Ignorando chamada duplicada.");
    return;
  }

  isSyncing = true;
  console.log("Iniciando Sincronização...");

  try {
    await synchronize({
      database,

      // ==========================================
      // 1. DOWNLOAD (PULL) - Puxando da Nuvem
      // ==========================================
      pullChanges: async ({ lastPulledAt }) => {
        const lastPulledISO = lastPulledAt ? new Date(lastPulledAt).toISOString() : '1970-01-01T00:00:00Z';

        const responses = await Promise.all([
          supabase.from('tracks').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('disciplines').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('topics').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('questions').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('flashcards').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('notebooks').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('notebook_items').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('planner_tasks').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('study_plans').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('flashcard_reviews').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('question_attempts').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('user_stats').select('*').gt('updated_at', lastPulledISO).limit(100000),
          supabase.from('user_behavior_metrics').select('*').gt('updated_at', lastPulledISO).limit(100000)
        ]);

        // BLINDAGEM: Se qualquer tabela falhar na rede/Supabase, ABORTA o sync para não avançar o ponteiro!
        const firstError = responses.find((r) => r.error)?.error;
        if (firstError) {
          throw new Error(`Falha ao baixar dados da nuvem: ${firstError.message}`);
        }

        const [
          { data: tracks }, { data: disciplines }, { data: topics },
          { data: questions }, { data: flashcards }, { data: notebooks },
          { data: notebook_items }, { data: planner_tasks }, { data: study_plans },
          { data: flashcard_reviews }, { data: question_attempts }, { data: user_stats },
          { data: user_behavior_metrics }
        ] = responses;

        const format = async (records: any[]) => {
          const formatted = [];
          for (const r of records || []) {
            const cleanRecord = { ...r };

            if (cleanRecord.created_at) cleanRecord.created_at = new Date(cleanRecord.created_at).getTime();
            if (cleanRecord.updated_at) cleanRecord.updated_at = new Date(cleanRecord.updated_at).getTime();
            if (cleanRecord.last_review) cleanRecord.last_review = new Date(cleanRecord.last_review).getTime();
            if (cleanRecord.next_review) cleanRecord.next_review = new Date(cleanRecord.next_review).getTime();

            if ('content' in cleanRecord && cleanRecord.content !== null) {
              let contentStr = typeof cleanRecord.content === 'object' ? JSON.stringify(cleanRecord.content) : cleanRecord.content;

              if (Capacitor.isNativePlatform()) {
                const r2Regex = /https:\/\/pub-[a-zA-Z0-9-]+\.r2\.dev\/[^\s"'>]+/g;
                const urls = contentStr.match(r2Regex);

                if (urls && urls.length > 0) {
                  for (const url of urls) {
                    try {
                      const filename = url.split('/').pop();
                      const filePath = `reino_cache/${filename}`;
                      let fileUri = '';

                      try {
                        const stat = await Filesystem.stat({ path: filePath, directory: Directory.Data });
                        fileUri = stat.uri;
                      } catch (e) {
                        const downloadResult = await Filesystem.downloadFile({
                          url: url,
                          path: filePath,
                          directory: Directory.Data,
                        });
                        fileUri = downloadResult.path || '';
                      }

                      if (fileUri) {
                        const localWebUrl = Capacitor.convertFileSrc(fileUri);
                        contentStr = contentStr.replace(url, localWebUrl);
                      }
                    } catch (err) {
                      console.error('Erro ao interceptar imagem para o modo offline:', url, err);
                    }
                  }
                }
              }

              cleanRecord.content = contentStr;
            }

            if ('metadata' in cleanRecord && typeof cleanRecord.metadata === 'object' && cleanRecord.metadata !== null) {
              cleanRecord.metadata = JSON.stringify(cleanRecord.metadata);
            }

            if ('weekly_plan' in cleanRecord && typeof cleanRecord.weekly_plan === 'object' && cleanRecord.weekly_plan !== null) {
              cleanRecord.weekly_plan = JSON.stringify(cleanRecord.weekly_plan);
            }

            formatted.push(cleanRecord);
          }
          return formatted;
        };

        const categorize = async (records: any[]) => {
          const formatted = await format(records);
          return { created: [], updated: formatted, deleted: [] };
        };

        return {
          changes: {
            tracks: await categorize(tracks || []),
            disciplines: await categorize(disciplines || []),
            topics: await categorize(topics || []),
            questions: await categorize(questions || []),
            flashcards: await categorize(flashcards || []),
            notebooks: await categorize(notebooks || []),
            notebook_items: await categorize(notebook_items || []),
            planner_tasks: await categorize(planner_tasks || []),
            study_plans: await categorize(study_plans || []),
            flashcard_reviews: await categorize(flashcard_reviews || []),
            question_attempts: await categorize(question_attempts || []),
            user_stats: await categorize(user_stats || []),
            user_behavior_metrics: await categorize(user_behavior_metrics || [])
          },
          timestamp: Date.now() - 300000,
        };
      },

      // ==========================================
      // 2. UPLOAD (PUSH) - Enviando pro Supabase
      // ==========================================
      pushChanges: async ({ changes }) => {
        console.log("Subindo alterações locais para a nuvem...", changes);

        const processTablePush = async (tableName: string) => {
          if (!(changes as any)[tableName]) return;
          const { created, updated, deleted } = (changes as any)[tableName];

          // 2.1 Envia os Novos (Created)
          if (created && created.length > 0) {
            const cleanCreated = created.map(sanitizeRecord);
            if (tableName === 'topics' || tableName === 'notebooks') {
              await upsertHierarchical(tableName, cleanCreated);
            } else {
              await upsertInChunks(tableName, cleanCreated);
            }
          }

          // 2.2 Envia os Atualizados (Updated)
          if (updated && updated.length > 0) {
            const cleanUpdated = updated.map(sanitizeRecord);
            if (tableName === 'topics' || tableName === 'notebooks') {
              await upsertHierarchical(tableName, cleanUpdated);
            } else {
              await upsertInChunks(tableName, cleanUpdated);
            }
          }

          // 2.3 Exclui do Banco na Nuvem (Deleted)
          if (deleted && deleted.length > 0) {
            const { error } = await supabase.from(tableName).delete().in('id', deleted);
            if (error) {
              throw new Error(`Erro ao deletar dados em ${tableName}: ${error.message}`);
            }
          }
        };

        await processTablePush('tracks');
        await processTablePush('notebooks');
        await processTablePush('user_stats');
        await processTablePush('disciplines');
        await processTablePush('topics');
        await processTablePush('questions');
        await processTablePush('flashcards');
        await processTablePush('notebook_items');
        await processTablePush('planner_tasks');
        await processTablePush('study_plans');
        await processTablePush('flashcard_reviews');
        await processTablePush('question_attempts');
        await processTablePush('user_behavior_metrics');

        console.log("Upload concluído com sucesso!");
      },
      sendCreatedAsUpdated: true,
    });

  } catch (error) {
    console.error("Erro interno no processo de Sincronização:", error);
    throw error;
  } finally {
    isSyncing = false;
  }
}

/**
 * MODO RESGATE: Lê 100% dos registros ativos no banco local (SQLite / IndexedDB)
 * e força o envio (upsert) para o Supabase, ignorando o status interno do WatermelonDB.
 */
export async function forcePushAllLocalToCloud() {
  if (isSyncing) {
    throw new Error("Aguarde a sincronização atual terminar e tente novamente.");
  }

  isSyncing = true;
  console.log("Iniciando RESGATE TOTAL: Local -> Nuvem...");

  const orderedTables = [
    'tracks',
    'notebooks',
    'user_stats',
    'disciplines',
    'topics',
    'questions',
    'flashcards',
    'notebook_items',
    'planner_tasks',
    'study_plans',
    'flashcard_reviews',
    'question_attempts',
    'user_behavior_metrics',
  ];

  let totalUploaded = 0;

  try {
    for (const tableName of orderedTables) {
      const records = await database.get(tableName).query().fetch();
      if (!records || records.length === 0) continue;

      const sanitized = records.map((r: any) => sanitizeRecord(r._raw));

      if (tableName === 'topics' || tableName === 'notebooks') {
        await upsertHierarchical(tableName, sanitized);
      } else {
        await upsertInChunks(tableName, sanitized);
      }

      totalUploaded += sanitized.length;
      console.log(`[RESGATE] ${tableName}: ${sanitized.length} registros enviados.`);
    }

    return totalUploaded;
  } finally {
    isSyncing = false;
  }
}