import { synchronize } from '@nozbe/watermelondb/sync';
import { database } from './index';
import { supabase } from '../lib/supabase';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { syncCloudPreferences } from '../utils/cloudPreferences';

// === O CADEADO DE SEGURANÇA GLOBAL ===
let isSyncing = false;

const R2_PUBLIC_URL =
  process.env.NEXT_PUBLIC_R2_PUBLIC_URL ||
  'https://pub-4cd589c61505404389499a94f2745719.r2.dev';

// Ordem hierárquica Pais -> Filhos (para INSERT/UPSERT)
const ORDERED_TABLES = [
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
  'gamification_journeys',
  'gamification_progress',
  'flashcard_reviews',
  'question_attempts',
  'user_behavior_metrics',
] as const;

type SyncTableName = (typeof ORDERED_TABLES)[number];

const PAGE_SIZE = 1000;
const DELETE_CHUNK_SIZE = 80;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Restaura URLs de imagens cacheadas localmente no Android de volta para a URL pública da Cloudflare R2
const restoreR2Urls = (str: string) => {
  return str.replace(
    /(?:https?:\/\/localhost|capacitor:\/\/localhost)[^\s"'>\\]*\/reino_cache\/([^\s"'>\\]+)/g,
    `${R2_PUBLIC_URL}/$1`
  );
};

// Limpa campos internos e normaliza datas/JSON para o Supabase
const sanitizeRecord = (record: any, bumpUpdatedAt: boolean = true) => {
  const clean = { ...record };
  delete clean._status;
  delete clean._changed;

  // Datas numéricas -> ISO 8601
  if (typeof clean.created_at === 'number') {
    if (clean.created_at > 0) clean.created_at = new Date(clean.created_at).toISOString();
    else delete clean.created_at;
  }

  if (bumpUpdatedAt) {
    // Garante que qualquer edição (ex: pausar plano) sempre tenha timestamp novo para propagar aos outros aparelhos
    clean.updated_at = new Date().toISOString();
  } else if (typeof clean.updated_at === 'number') {
    if (clean.updated_at > 0) clean.updated_at = new Date(clean.updated_at).toISOString();
    else clean.updated_at = new Date().toISOString();
  }

  for (const dateField of ['last_review', 'next_review', 'last_active']) {
    if (typeof clean[dateField] === 'number') {
      clean[dateField] = clean[dateField] > 0 ? new Date(clean[dateField]).toISOString() : null;
    }
  }

  // Restaura links R2 antes de subir para a nuvem
  if (typeof clean.content === 'string') {
    const restoredContent = restoreR2Urls(clean.content);
    try {
      clean.content = JSON.parse(restoredContent);
    } catch {
      clean.content = restoredContent;
    }
  }

  if (typeof clean.metadata === 'string') {
    try {
      clean.metadata = JSON.parse(clean.metadata);
    } catch {}
  }

  if (typeof clean.weekly_plan === 'string') {
    try {
      clean.weekly_plan = JSON.parse(clean.weekly_plan);
    } catch {}
  }

  for (const jsonField of ['rules_json', 'structure_json', 'checkpoint_json']) {
    if (typeof clean[jsonField] === 'string') {
      try {
        clean[jsonField] = JSON.parse(clean[jsonField]);
      } catch {}
    }
  }

  return clean;
};

// Garante que todos os objetos do lote possuam o mesmo conjunto de chaves (exigência do PostgREST)
const normalizeChunkKeys = (rows: any[]) => {
  const allKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  return rows.map((r) => {
    const normalized: Record<string, any> = {};
    for (const k of allKeys) normalized[k] = k in r ? r[k] : null;
    return normalized;
  });
};

// Busca paginada (supera o teto de 1.000 linhas do PostgREST)
async function fetchTablePaginated(tableName: SyncTableName, lastPulledISO: string | null) {
  const allRows: any[] = [];
  let from = 0;

  while (true) {
    let query = supabase
      .from(tableName)
      .select('*')
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (lastPulledISO) {
      query = query.gt('updated_at', lastPulledISO);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Falha ao baixar ${tableName}: ${error.message}`);
    }

    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

// Busca apenas os IDs ativos na nuvem (ultraleve) para reconciliar exclusões feitas em outros aparelhos
async function fetchCloudIds(tableName: SyncTableName): Promise<Set<string>> {
  const ids = new Set<string>();
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from(tableName)
      .select('id')
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Falha ao verificar IDs de ${tableName}: ${error.message}`);
    }

    if (!data || data.length === 0) break;
    for (const row of data) {
      if (row.id) ids.add(row.id);
    }
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return ids;
}

// Envia registros em lotes com retry automático e fallback seguro caso 1 registro órfão falhe
async function upsertInChunks(
  tableName: string,
  rows: any[],
  chunkSize?: number,
  skipInvalidOnConflict: boolean = false
) {
  const effectiveChunkSize = chunkSize ?? (tableName === 'questions' ? 30 : 120);

  for (let i = 0; i < rows.length; i += effectiveChunkSize) {
    const chunk = normalizeChunkKeys(rows.slice(i, i + effectiveChunkSize));
    let chunkSucceeded = false;
    let lastError: any = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      const { error } = await supabase.from(tableName).upsert(chunk, { onConflict: 'id' });
      if (!error) {
        chunkSucceeded = true;
        break;
      }
      lastError = error;
      // Erros 23xxx (FK/Unique) não resolvem com retry de rede
      if (error.code && error.code.startsWith('23')) break;
      if (attempt < 3) await sleep(800 * attempt);
    }

    if (!chunkSucceeded) {
      if (!skipInvalidOnConflict) {
        throw new Error(`Falha ao enviar lote para ${tableName}: ${lastError?.message || 'Erro desconhecido'}`);
      }
      // Modo tolerante a órfãos: tenta 1 por 1 e pula apenas registros corrompidos
      for (const item of chunk) {
        const { error: singleErr } = await supabase.from(tableName).upsert([item], { onConflict: 'id' });
        if (singleErr) {
          console.warn(`[SYNC] Registro ignorado em ${tableName} (${item.id}): ${singleErr.message}`);
        }
      }
    }
  }
}

// Envia tabelas hierárquicas (topics / notebooks) em camadas: Pai primeiro, Filho depois
async function upsertHierarchical(tableName: string, rows: any[], skipInvalidOnConflict: boolean = false) {
  let pending = [...rows];
  while (pending.length > 0) {
    const levelChunk = pending.filter((item) => {
      const parentId = item.parent_id || item.parentId;
      return !parentId || !pending.some((p) => p.id === parentId);
    });

    if (levelChunk.length > 0) {
      await upsertInChunks(tableName, levelChunk, 80, skipInvalidOnConflict);
      const chunkIds = new Set(levelChunk.map((c) => c.id));
      pending = pending.filter((p) => !chunkIds.has(p.id));
    } else {
      await upsertInChunks(tableName, pending, 80, skipInvalidOnConflict);
      break;
    }
  }
}

// Deleta em lotes de 80 IDs para nunca estourar o limite de tamanho da URL (HTTP 414)
async function deleteInChunks(tableName: string, ids: string[]) {
  for (let i = 0; i < ids.length; i += DELETE_CHUNK_SIZE) {
    const chunk = ids.slice(i, i + DELETE_CHUNK_SIZE);
    const { error } = await supabase.from(tableName).delete().in('id', chunk);
    if (error) {
      throw new Error(`Erro ao deletar dados em ${tableName}: ${error.message}`);
    }
  }
}

async function formatDownloadedRecords(records: any[]) {
  const formatted = [];
  for (const r of records || []) {
    const cleanRecord = { ...r };

    if (cleanRecord.created_at) cleanRecord.created_at = new Date(cleanRecord.created_at).getTime();
    if (cleanRecord.updated_at) cleanRecord.updated_at = new Date(cleanRecord.updated_at).getTime();
    if (cleanRecord.last_review) cleanRecord.last_review = new Date(cleanRecord.last_review).getTime();
    if (cleanRecord.next_review) cleanRecord.next_review = new Date(cleanRecord.next_review).getTime();

    if ('content' in cleanRecord && cleanRecord.content !== null) {
      let contentStr =
        typeof cleanRecord.content === 'object' ? JSON.stringify(cleanRecord.content) : cleanRecord.content;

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
              } catch {
                const downloadResult = await Filesystem.downloadFile({
                  url,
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

    for (const jsonField of ['rules_json', 'structure_json', 'checkpoint_json']) {
      if (jsonField in cleanRecord && typeof cleanRecord[jsonField] === 'object' && cleanRecord[jsonField] !== null) {
        cleanRecord[jsonField] = JSON.stringify(cleanRecord[jsonField]);
      }
    }

    formatted.push(cleanRecord);
  }
  return formatted;
}

async function runSynchronize(options?: { forceFullPull?: boolean }) {
  const forceFullPull = Boolean(options?.forceFullPull);

  await synchronize({
    database,

    // ==========================================
    // 1. DOWNLOAD (PULL) - Paginado + Reconciliação de Exclusões
    // ==========================================
    pullChanges: async ({ lastPulledAt }) => {
      // Na primeira sincronização ou em Ressincronização Completa, baixa 100% sem filtro de data
      const isFullPull = forceFullPull || !lastPulledAt;
      const lastPulledISO = isFullPull ? null : new Date(lastPulledAt!).toISOString();

      // 1.1 Baixa alterações paginadas de todas as tabelas em paralelo
      const downloadedEntries = await Promise.all(
        ORDERED_TABLES.map(async (tableName) => {
          const rows = await fetchTablePaginated(tableName, lastPulledISO);
          return [tableName, rows] as const;
        })
      );

      // 1.2 Reconciliação de exclusões: verifica se algum registro já 'synced' sumiu da nuvem
      // (Preserva 100% dos registros 'created' e 'updated' offline)
      const deletedByTable: Record<string, string[]> = {};
      await Promise.all(
        ORDERED_TABLES.map(async (tableName) => {
          const localRecords = await database.get(tableName).query().fetch();
          const syncedLocalIds = localRecords
            .filter((r: any) => r._raw?._status === 'synced')
            .map((r: any) => r.id);

          if (syncedLocalIds.length === 0) {
            deletedByTable[tableName] = [];
            return;
          }

          const cloudIds = await fetchCloudIds(tableName);
          deletedByTable[tableName] = syncedLocalIds.filter((id) => !cloudIds.has(id));
        })
      );

      // 1.3 Monta o pacote de mudanças para o WatermelonDB
      const changes: Record<string, { created: any[]; updated: any[]; deleted: string[] }> = {};
      for (const [tableName, rows] of downloadedEntries) {
        const formatted = await formatDownloadedRecords(rows);
        const updatedIds = new Set(formatted.map((r: any) => r.id));
        const deleted = (deletedByTable[tableName] || []).filter((id) => !updatedIds.has(id));
        changes[tableName] = { created: [], updated: formatted, deleted };
      }

      return {
        changes,
        // Margem de 2 minutos para absorver pequenas diferenças de relógio entre dispositivos
        timestamp: Date.now() - 120000,
      };
    },

    // ==========================================
    // 2. UPLOAD (PUSH) - Pais -> Filhos (Upsert) e Filhos -> Pais (Delete)
    // ==========================================
    pushChanges: async ({ changes }) => {
      console.log('Subindo alterações locais para a nuvem...', changes);

      // 2.1 Primeiro executa todas as CRIAÇÕES e ATUALIZAÇÕES na ordem Pais -> Filhos
      for (const tableName of ORDERED_TABLES) {
        const tableChanges = (changes as any)[tableName];
        if (!tableChanges) continue;

        const { created, updated } = tableChanges;
        const toUpsert = [...(created || []), ...(updated || [])].map((rec) => sanitizeRecord(rec, true));

        if (toUpsert.length > 0) {
          if (tableName === 'topics' || tableName === 'notebooks') {
            await upsertHierarchical(tableName, toUpsert, true);
          } else {
            await upsertInChunks(tableName, toUpsert, undefined, true);
          }
        }
      }

      // 2.2 Depois executa todas as EXCLUSÕES na ordem reversa (Filhos -> Pais) em lotes seguros
      for (const tableName of [...ORDERED_TABLES].reverse()) {
        const tableChanges = (changes as any)[tableName];
        if (!tableChanges?.deleted || tableChanges.deleted.length === 0) continue;
        await deleteInChunks(tableName, tableChanges.deleted);
      }

      console.log('Upload concluído com sucesso!');
    },

    sendCreatedAsUpdated: true,
  });
}

export async function syncDatabase() {
  if (isSyncing) {
    console.log('Sincronização já em andamento. Ignorando chamada duplicada.');
    return;
  }

  isSyncing = true;
  console.log('Iniciando Sincronização...');

  try {
    await runSynchronize({ forceFullPull: false });
    await syncCloudPreferences();
  } catch (error) {
    console.error('Erro interno no processo de Sincronização:', error);
    throw error;
  } finally {
    isSyncing = false;
  }
}

/**
 * RESSINCRONIZAÇÃO COMPLETA (Nuvem -> Local):
 * Ignora o ponteiro de última data e baixa 100% de todas as tabelas paginadas,
 * recuperando itens faltantes e removendo itens já deletados na nuvem sem apagar trabalho offline.
 */
export async function forceFullPullFromCloud() {
  if (isSyncing) {
    throw new Error('Aguarde a sincronização atual terminar e tente novamente.');
  }

  isSyncing = true;
  console.log('Iniciando RESSINCRONIZAÇÃO COMPLETA: Nuvem -> Local...');

  try {
    await runSynchronize({ forceFullPull: true });
    await syncCloudPreferences({ forcePull: true });
    console.log('Ressincronização completa concluída!');
  } catch (error) {
    console.error('Erro na Ressincronização Completa:', error);
    throw error;
  } finally {
    isSyncing = false;
  }
}

/**
 * MODO RESGATE ANTI-ÓRFÃOS (Local -> Nuvem):
 * Lê 100% dos registros ativos no banco local, limpa referências quebradas de trilhas já excluídas
 * e força o envio (upsert) para o Supabase em lotes seguros.
 */
export async function forcePushAllLocalToCloud() {
  if (isSyncing) {
    throw new Error('Aguarde a sincronização atual terminar e tente novamente.');
  }

  isSyncing = true;
  console.log('Iniciando RESGATE TOTAL (Anti-Órfãos): Local -> Nuvem...');

  let totalUploaded = 0;

  try {
    // 1. Carrega todos os registros locais ativos
    const localMap = new Map<SyncTableName, any[]>();
    for (const tableName of ORDERED_TABLES) {
      const records = await database.get(tableName).query().fetch();
      localMap.set(
        tableName,
        records.map((r: any) => sanitizeRecord(r._raw, true))
      );
    }

    // 2. Envia tabelas-raiz primeiro
    for (const rootTable of ['tracks', 'notebooks', 'user_stats'] as SyncTableName[]) {
      const rows = localMap.get(rootTable) || [];
      if (rows.length === 0) continue;
      if (rootTable === 'notebooks') await upsertHierarchical(rootTable, rows, true);
      else await upsertInChunks(rootTable, rows, 80, true);
       totalUploaded += rows.length;
       console.log(`[RESGATE] ${rootTable}: ${rows.length} registros enviados.`);
    }

    // 3. Carrega IDs válidos de tracks e notebooks na nuvem (para filtrar órfãos com precisão)
    const [validTrackIds, validNotebookIds] = await Promise.all([
      fetchCloudIds('tracks'),
      fetchCloudIds('notebooks'),
    ]);

    // 4. Disciplines (ignora disciplinas órfãs de trilhas excluídas)
    const validDisciplines = (localMap.get('disciplines') || []).filter(
      (d) => !d.track_id || validTrackIds.has(d.track_id)
    );
    if (validDisciplines.length > 0) {
      await upsertInChunks('disciplines', validDisciplines, 80, true);
      totalUploaded += validDisciplines.length;
      console.log(`[RESGATE] disciplines: ${validDisciplines.length} registros enviados.`);
    }
    const validDiscIds = await fetchCloudIds('disciplines');

    // 5. Topics (ignora tópicos órfãos e corrige parent_id quebrado)
    const validTopics = (localMap.get('topics') || [])
      .filter((t) => !t.discipline_id || validDiscIds.has(t.discipline_id))
      .map((t) => ({ ...t }));
    const candidateTopicIds = new Set([...(await fetchCloudIds('topics')), ...validTopics.map((t) => t.id)]);
    for (const t of validTopics) {
      if (t.parent_id && !candidateTopicIds.has(t.parent_id)) t.parent_id = null;
    }
    if (validTopics.length > 0) {
      await upsertHierarchical('topics', validTopics, true);
      totalUploaded += validTopics.length;
      console.log(`[RESGATE] topics: ${validTopics.length} registros enviados.`);
    }
    const validTopicIds = await fetchCloudIds('topics');

    // 6. Questions e Flashcards (zera FK quebrada sem descartar nenhuma questão)
    for (const contentTable of ['questions', 'flashcards'] as SyncTableName[]) {
      const cleaned = (localMap.get(contentTable) || []).map((q) => {
        const copy = { ...q };
        if (copy.track_id && !validTrackIds.has(copy.track_id)) copy.track_id = null;
        if (copy.discipline_id && !validDiscIds.has(copy.discipline_id)) copy.discipline_id = null;
        if (copy.topic_id && !validTopicIds.has(copy.topic_id)) copy.topic_id = null;
        return copy;
      });
      if (cleaned.length > 0) {
        await upsertInChunks(contentTable, cleaned, 25, true);
        totalUploaded += cleaned.length;
        console.log(`[RESGATE] ${contentTable}: ${cleaned.length} registros enviados.`);
      }
    }

    // 7. Vínculos de cadernos (filtra cadernos excluídos)
    const validNotebookItems = (localMap.get('notebook_items') || []).filter(
      (ni) => !ni.notebook_id || validNotebookIds.has(ni.notebook_id)
    );
    if (validNotebookItems.length > 0) {
      await upsertInChunks('notebook_items', validNotebookItems, 100, true);
      totalUploaded += validNotebookItems.length;
      console.log(`[RESGATE] notebook_items: ${validNotebookItems.length} registros enviados.`);
    }

    // 8. Agenda e Planos de estudo (filtra trilhas excluídas)
    const validPlannerTasks = (localMap.get('planner_tasks') || [])
      .filter((t) => !t.track_id || validTrackIds.has(t.track_id))
      .map((t) => ({
        ...t,
        discipline_id: t.discipline_id && validDiscIds.has(t.discipline_id) ? t.discipline_id : null,
        topic_id: t.topic_id && validTopicIds.has(t.topic_id) ? t.topic_id : null,
      }));
    if (validPlannerTasks.length > 0) {
      await upsertInChunks('planner_tasks', validPlannerTasks, 80, true);
      totalUploaded += validPlannerTasks.length;
      console.log(`[RESGATE] planner_tasks: ${validPlannerTasks.length} registros enviados.`);
    }

    const validStudyPlans = (localMap.get('study_plans') || []).filter(
      (p) => !p.track_id || validTrackIds.has(p.track_id)
    );
    if (validStudyPlans.length > 0) {
      await upsertInChunks('study_plans', validStudyPlans, 20, true);
      totalUploaded += validStudyPlans.length;
      console.log(`[RESGATE] study_plans: ${validStudyPlans.length} registros enviados.`);
    }

    const validJourneys = (localMap.get('gamification_journeys') || []).filter(
      (j) => !j.track_id || validTrackIds.has(j.track_id)
    );
    if (validJourneys.length > 0) {
      await upsertInChunks('gamification_journeys', validJourneys, 40, true);
      totalUploaded += validJourneys.length;
      console.log(`[RESGATE] gamification_journeys: ${validJourneys.length} registros enviados.`);
    }
    const validJourneyIds = await fetchCloudIds('gamification_journeys');

    const validGamProgress = (localMap.get('gamification_progress') || [])
      .filter((p) => p.journey_id && validJourneyIds.has(p.journey_id))
      .map((p) => ({
        ...p,
        discipline_id: p.discipline_id && validDiscIds.has(p.discipline_id) ? p.discipline_id : null,
        topic_id: p.topic_id && validTopicIds.has(p.topic_id) ? p.topic_id : null,
      }));
    if (validGamProgress.length > 0) {
      await upsertInChunks('gamification_progress', validGamProgress, 80, true);
      totalUploaded += validGamProgress.length;
      console.log(`[RESGATE] gamification_progress: ${validGamProgress.length} registros enviados.`);
    }

    // 9. Histórico de estudos e métricas
    for (const histTable of ['flashcard_reviews', 'question_attempts', 'user_behavior_metrics'] as SyncTableName[]) {
      const rows = localMap.get(histTable) || [];
      if (rows.length === 0) continue;
      await upsertInChunks(histTable, rows, 100, true);
      totalUploaded += rows.length;
      console.log(`[RESGATE] ${histTable}: ${rows.length} registros enviados.`);
    }

    await syncCloudPreferences({ forcePush: true });

    console.log(`🎉 [RESGATE] Concluído! Total enviado: ${totalUploaded} registros.`);
    return totalUploaded;
  } finally {
    isSyncing = false;
  }
}