import { synchronize } from '@nozbe/watermelondb/sync';
import { database } from './index';
import { supabase } from '../lib/supabase';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';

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
          { data: user_behavior_metrics }
        ] = await Promise.all([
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

        // Tradutor Seguro e OFFLINE-FIRST: Converte datas, empacota e BAIXA IMAGENS
        const format = async (records: any[]) => {
          const formatted = [];
          for (const r of records || []) {
            const cleanRecord = { ...r };
            
            if (cleanRecord.created_at) cleanRecord.created_at = new Date(cleanRecord.created_at).getTime();
            if (cleanRecord.updated_at) cleanRecord.updated_at = new Date(cleanRecord.updated_at).getTime();
            if (cleanRecord.last_review) cleanRecord.last_review = new Date(cleanRecord.last_review).getTime();
            if (cleanRecord.next_review) cleanRecord.next_review = new Date(cleanRecord.next_review).getTime();

            // === SPRINT 3: A MÁGICA DO CACHE OFFLINE ===
            if ('content' in cleanRecord && cleanRecord.content !== null) {
              let contentStr = typeof cleanRecord.content === 'object' ? JSON.stringify(cleanRecord.content) : cleanRecord.content;

              // Só intercepta e faz o download físico se estiver rodando no Android/iOS nativo
              if (Capacitor.isNativePlatform()) {
                // Regex para encontrar os links da Cloudflare R2 dentro do texto da questão
                const r2Regex = /https:\/\/pub-[a-zA-Z0-9-]+\.r2\.dev\/[^\s"'>]+/g;
                const urls = contentStr.match(r2Regex);

                if (urls && urls.length > 0) {
                  for (const url of urls) {
                    try {
                      const filename = url.split('/').pop();
                      const filePath = `reino_cache/${filename}`;
                      let fileUri = '';

                      try {
                        // 1. Tenta ver se a imagem já foi baixada antes (Evita gastar bateria e dados à toa)
                        const stat = await Filesystem.stat({ path: filePath, directory: Directory.Data });
                        fileUri = stat.uri;
                      } catch (e) {
                        // 2. Se não existe, faz o download silencioso em segundo plano para o cofre do celular!
                        const downloadResult = await Filesystem.downloadFile({
                          url: url,
                          path: filePath,
                          directory: Directory.Data,
                        });
                        // Extrai o caminho local (Capacitor 5+ usa apenas 'path' na tipagem oficial)
                        fileUri = downloadResult.path || ''; 
                      }

                      if (fileUri) {
                        // 3. Converte a rota de sistema do Android para uma rota que o HTML nativo consiga ler (capacitor://...)
                        const localWebUrl = Capacitor.convertFileSrc(fileUri);
                        
                        // 4. A GRANDE TROCA: Substitui a URL do Wi-Fi pela URL offline local!
                        contentStr = contentStr.replace(url, localWebUrl);
                      }
                    } catch (err) {
                      console.error('Erro ao interceptar imagem para o modo offline:', url, err);
                      // Fallback super seguro: se der falha de rede ao baixar, o texto mantém o link da internet!
                    }
                  }
                }
              }
              
              cleanRecord.content = contentStr; // Empacota a string de volta
            }

            if ('metadata' in cleanRecord && typeof cleanRecord.metadata === 'object' && cleanRecord.metadata !== null) {
              cleanRecord.metadata = JSON.stringify(cleanRecord.metadata);
            }

            formatted.push(cleanRecord);
          }
          return formatted;
        };

        const categorize = async (records: any[]) => {
          const formatted = await format(records);
          
          // Como usamos 'sendCreatedAsUpdated: true', tudo vai pro updated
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
          // 🛡️ MÁGICA: Escudo de 5 minutos para impedir que itens recém-criados fiquem no ponto cego
          timestamp: Date.now() - 300000, 
        };
      },
      
      // ==========================================
      // 2. UPLOAD (PUSH) - Enviando pro Supabase
      // ==========================================
      pushChanges: async ({ changes }) => {
        console.log("Subindo alterações locais para a nuvem...", changes);

        // FUNÇÃO AUXILIAR DE FILTRAGEM E ENVIO SEGURO
        const processTablePush = async (tableName: string) => {
          if (!(changes as any)[tableName]) return;
          const { created, updated, deleted } = (changes as any)[tableName];

          // 2.1 Envia os Novos (Created)
          if (created && created.length > 0) {
            const cleanCreated = created.map(sanitizeRecord);

            // === MÁGICA: INSERÇÃO EM CAMADAS (LEVEL-BASED) PARA PASTAS ===
            // Garante que o Supabase receba a pasta Pai primeiro, salvando-a, para só depois receber a pasta Filha.
            if (tableName === 'topics' || tableName === 'notebooks') {
               let pending = [...cleanCreated];
               
               while (pending.length > 0) {
                  // 1. Mapeia quem pode subir agora (quem NÃO tem pai na fila de espera atual)
                  const levelChunk = pending.filter(item => {
                     const parentId = item.parent_id || item.parentId;
                     return !parentId || !pending.some(p => p.id === parentId);
                  });
                  
                  if (levelChunk.length > 0) {
                     // 2. Envia apenas a camada atual para a nuvem
                     const { error } = await supabase.from(tableName).insert(levelChunk);
                     if (error) {
                        console.error(`Erro na nuvem ao subir lote de ${tableName}:`, error);
                        break; // Se a camada falhar, aborta para não quebrar os filhos nem as planner_tasks
                     }
                     
                     // 3. Remove SOMENTE os que acabaram de subir com sucesso da fila
                     const chunkIds = levelChunk.map(c => c.id);
                     pending = pending.filter(p => !chunkIds.includes(p.id));
                  } else {
                     // Fuga de segurança: Se sobrar itens com referência fantasma, empurra de uma vez
                     await supabase.from(tableName).insert(pending);
                     break;
                  }
               }
            } else {
               // Para arquivos comuns (questões, notas), envia tudo de uma vez
               const { error } = await supabase.from(tableName).insert(cleanCreated);
               if (error) console.error(`Erro ao enviar novos dados para ${tableName}:`, error);
            }
          }

          // 2.2 Envia os Atualizados (Updated)
          if (updated && updated.length > 0) {
            const cleanUpdated = updated.map(sanitizeRecord);
            const { error } = await supabase.from(tableName).upsert(cleanUpdated);
            if (error) console.error(`Erro ao atualizar dados em ${tableName}:`, error);
          }

          // 2.3 Exclui do Banco na Nuvem (Deleted)
          if (deleted && deleted.length > 0) {
            const { error } = await supabase.from(tableName).delete().in('id', deleted);
            if (error) console.error(`Erro ao deletar dados em ${tableName}:`, error);
          }
        };

        // ====================================================================
        // ORDENAÇÃO DE EXECUÇÃO CRONOLÓGICA (SEQUENCIAL RÍGIDO ANTI-CONFLITO)
        // ====================================================================
        
        // PASSO 1: Estruturas Mestres Fundamentais
        await processTablePush('tracks');
        await processTablePush('notebooks');
        await processTablePush('user_stats');

        // PASSO 2: Pastas Primárias das Trilhas (Dependem de tracks)
        await processTablePush('disciplines');

        // PASSO 3: Pastas de Assuntos/Árvores (Dependem de disciplines e notebooks)
        await processTablePush('topics');

        // PASSO 4: Arquivos de Conteúdo Físico (Dependem de disciplines e topics)
        await processTablePush('questions');
        await processTablePush('flashcards');

        // PASSO 5: Rotinas, Métricas e Ligações Pivot N:N (Dependem de tudo acima existir)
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
    // === DESTRAVA O CADEADO INDEPENDENTE DE SUCESSO OU ERRO ===
    isSyncing = false;
  }
}