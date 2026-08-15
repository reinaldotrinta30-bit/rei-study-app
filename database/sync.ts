import { synchronize } from '@nozbe/watermelondb/sync';
import { database } from './index';
import { supabase } from '../lib/supabase';

// === O CADEADO DE SEGURANÇA GLOBAL ===
let isSyncing = false;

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

  // Garante que o metadata e content continuem sendo enviados corretamente
  if (typeof clean.metadata === 'string') {
    try { clean.metadata = JSON.parse(clean.metadata); } catch(e) {}
  }
  if (typeof clean.content === 'string') {
    try { clean.content = JSON.parse(clean.content); } catch(e) {}
  }

  return clean;
};

export async function syncDatabase() {
  // Se já estiver sincronizando, barra a entrada silenciosamente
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

      const [
        { data: tracks }, { data: disciplines }, { data: topics },
        { data: questions }, { data: flashcards }, { data: notebooks },
        { data: notebook_items }, { data: planner_tasks }, { data: study_plans },
        { data: flashcard_reviews }, { data: question_attempts }, { data: user_stats },
        { data: user_behavior_metrics } // <--- AGORA A VARIÁVEL ESTÁ DECLARADA AQUI EM CIMA!
      ] = await Promise.all([
        supabase.from('tracks').select('*').gt('updated_at', lastPulledISO),
        supabase.from('disciplines').select('*').gt('updated_at', lastPulledISO),
        supabase.from('topics').select('*').gt('updated_at', lastPulledISO),
        supabase.from('questions').select('*').gt('updated_at', lastPulledISO),
        supabase.from('flashcards').select('*').gt('updated_at', lastPulledISO),
        supabase.from('notebooks').select('*').gt('updated_at', lastPulledISO),
        supabase.from('notebook_items').select('*').gt('updated_at', lastPulledISO),
        supabase.from('planner_tasks').select('*').gt('updated_at', lastPulledISO),
        supabase.from('study_plans').select('*').gt('updated_at', lastPulledISO),
        supabase.from('flashcard_reviews').select('*').gt('updated_at', lastPulledISO), 
        supabase.from('question_attempts').select('*').gt('updated_at', lastPulledISO),
        supabase.from('user_stats').select('*').gt('updated_at', lastPulledISO),
        supabase.from('user_behavior_metrics').select('*').gt('updated_at', lastPulledISO)
      ]);

      // Tradutor Seguro: Converte datas e empacota objetos apenas se a coluna existir!
      const format = (records: any[]) => (records || []).map(r => {
        const cleanRecord = { ...r };
        
        if (cleanRecord.created_at) cleanRecord.created_at = new Date(cleanRecord.created_at).getTime();
        if (cleanRecord.updated_at) cleanRecord.updated_at = new Date(cleanRecord.updated_at).getTime();
        if (cleanRecord.last_review) cleanRecord.last_review = new Date(cleanRecord.last_review).getTime();
        if (cleanRecord.next_review) cleanRecord.next_review = new Date(cleanRecord.next_review).getTime();

        // MÁGICA: Só aplica o empacotamento JSON nas tabelas que possuem essa coluna
        if ('content' in cleanRecord && typeof cleanRecord.content === 'object' && cleanRecord.content !== null) {
          cleanRecord.content = JSON.stringify(cleanRecord.content);
        }
        if ('metadata' in cleanRecord && typeof cleanRecord.metadata === 'object' && cleanRecord.metadata !== null) {
          cleanRecord.metadata = JSON.stringify(cleanRecord.metadata);
        }

        return cleanRecord;
      });

      const categorize = (records: any[]) => {
        const formatted = format(records);
        if (!lastPulledAt) return { created: formatted, updated: [], deleted: [] };
        // Como o sendCreatedAsUpdated está ativo, podemos mandar tudo como 'updated' 
        // para o WatermelonDB decidir o que inserir ou atualizar localmente sem reclamar.
        return {
          created: [],
          updated: formatted,
          deleted: []
        };
      };

      return {
        changes: {
          tracks: categorize(tracks || []),
          disciplines: categorize(disciplines || []),
          topics: categorize(topics || []),
          questions: categorize(questions || []),
          flashcards: categorize(flashcards || []),
          notebooks: categorize(notebooks || []),
          notebook_items: categorize(notebook_items || []),
          planner_tasks: categorize(planner_tasks || []),
          study_plans: categorize(study_plans || []),
          flashcard_reviews: categorize(flashcard_reviews || []),
          question_attempts: categorize(question_attempts || []),
          user_stats: categorize(user_stats || []),
          user_behavior_metrics: categorize(user_behavior_metrics || []) // <--- AQUI TAMBÉM
        },
        timestamp: Date.now(),
      };
    },
    
    // ==========================================
    // 2. UPLOAD (PUSH) - Enviando pro Supabase
    // ==========================================
    pushChanges: async ({ changes, lastPulledAt }) => {
      console.log("Subindo alterações locais para a nuvem...", changes);

      // Percorre cada tabela que teve alguma modificação no celular/navegador
      for (const tableName of Object.keys(changes)) {
        const { created, updated, deleted } = (changes as any)[tableName];

        // 2.1 Envia os Novos (Created)
        if (created.length > 0) {
          const cleanCreated = created.map(sanitizeRecord);
          const { error } = await supabase.from(tableName).insert(cleanCreated);
          if (error) console.error(`Erro ao enviar novos dados para ${tableName}:`, error);
        }

        // 2.2 Envia os Atualizados (Updated)
        if (updated.length > 0) {
          const cleanUpdated = updated.map(sanitizeRecord);
          const { error } = await supabase.from(tableName).upsert(cleanUpdated);
          if (error) console.error(`Erro ao atualizar dados em ${tableName}:`, error);
        }

        // 2.3 Exclui do Banco na Nuvem (Deleted)
      // O WatermelonDB envia o array 'deleted' contendo apenas as strings dos IDs
      if (deleted.length > 0) {
        const { error } = await supabase.from(tableName).delete().in('id', deleted);
        if (error) console.error(`Erro ao deletar dados em ${tableName}:`, error);
      }
    }
    
    console.log("Upload concluído com sucesso!");
  },
  sendCreatedAsUpdated: true, // <--- A MÁGICA: Pede ao WatermelonDB para criar os registros faltantes silenciosamente
  }); // Fim do bloco synchronize

  } catch (error) {
    console.error("Erro interno no processo de Sincronização:", error);
    throw error;
  } finally {
    // === DESTRAVA O CADEADO INDEPENDENTE DE SUCESSO OU ERRO ===
    isSyncing = false;
  }
} // Fim da função syncDatabase