import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import {
  SYSTEM_THEMES,
  SystemThemeId,
  getSystemThemeMeta,
  loadMapBgFollowTheme,
  loadSystemTheme,
  saveAndApplySystemTheme,
  saveMapBgFollowTheme,
} from './systemThemes';
import {
  PLAYER_SKINS,
  PlayerSkinId,
  loadPlayerSkinPreferences,
  saveAndApplyPlayerSkinPreferences,
} from './playerSkins';
import {
  DEFAULT_READING_PREFS,
  FontFamilyKey,
  ItemsBoxStyle,
  READING_PRESETS,
  ReadingPreferences,
  TextAlignOption,
  loadReadingPreferences,
  saveAndApplyReadingPreferences,
} from './readingPreferences';
import {
  DEFAULT_NOB_VOICE_PREFS,
  NEURAL_PT_BR_VOICES,
  NobVoiceEngineKind,
  loadNobVoicePreferences,
  saveNobVoicePreferences,
} from './nobVoiceEngine';
import { NobProvider } from './nobQuestionTutor';
import {
  AutoBackupFrequency,
  exportLocalBackup,
  loadAutoBackupConfig,
  saveAutoBackupConfig,
} from './localBackup';

// ============================================================================
// 1. TIPOS CANÔNICOS DO WORKSPACE E AÇÕES DO AGENTE NOB
// ============================================================================

export type NobContextType = 'livre' | 'track' | 'discipline' | 'topic' | 'notebook';

export interface NobContextData {
  id: string;
  name: string;
  type: NobContextType;
  discipline_id?: string | null;
  track_id?: string | null;
}

export interface WorkspaceContainerNode {
  id: string;
  name: string;
  type: Exclude<NobContextType, 'livre'>;
  parentId?: string | null;
  trackId?: string | null;
  disciplineId?: string | null;
}

export interface NobWorkspaceSnapshot {
  todayStr: string;
  globalFolderMap: string;
  contextItemsList: string;
  agendaList: string;
  systemStateSummary: string;
  tracksById: Map<string, WorkspaceContainerNode>;
  disciplinesById: Map<string, WorkspaceContainerNode>;
  topicsById: Map<string, WorkspaceContainerNode>;
  notebooksById: Map<string, WorkspaceContainerNode>;
  allContainers: WorkspaceContainerNode[];
}

export interface NobAgentAction {
  type: string;
  [key: string]: any;
}

export interface SystemActionExecutionResult {
  handled: boolean;
  ok: boolean;
  summary: string;
}

// ============================================================================
// 2. NORMALIZAÇÃO E UTILITÁRIOS DETERMINÍSTICOS
// ============================================================================

export function normalizeSearchKey(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getLocalTodayIso(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split('T')[0];
}

/**
 * Parser robusto de alternativas de Múltipla Escolha.
 * Aceita "A) Texto", "A. Texto", "A - Texto", "(A) Texto" sem cortar a primeira letra.
 */
export function parseMultipleChoiceOptions(
  alternativas: unknown[]
): Array<{ id: string; text: string }> {
  if (!Array.isArray(alternativas)) return [];
  const letters = ['A', 'B', 'C', 'D', 'E'];

  return alternativas.map((raw, idx) => {
    const str = String(raw || '').trim();
    const match = str.match(/^\(?([A-Ea-e])\)?[\)\.\-\:\s]+\s*([\s\S]*)$/);
    if (match) {
      return {
        id: match[1].toUpperCase(),
        text: match[2].trim() || str,
      };
    }
    return {
      id: letters[idx] || String.fromCharCode(65 + idx),
      text: str,
    };
  });
}

// ============================================================================
// 3. DATA MINING COMPLETO DO WORKSPACE (TRILHAS > DISCIPLINAS > ASSUNTOS + CONFIG)
// ============================================================================

export async function buildWorkspaceSnapshot(
  activeContext: NobContextData
): Promise<NobWorkspaceSnapshot> {
  const todayStr = getLocalTodayIso();
  const tracksById = new Map<string, WorkspaceContainerNode>();
  const disciplinesById = new Map<string, WorkspaceContainerNode>();
  const topicsById = new Map<string, WorkspaceContainerNode>();
  const notebooksById = new Map<string, WorkspaceContainerNode>();
  const allContainers: WorkspaceContainerNode[] = [];

  let globalFolderMap = '';
  let contextItemsList = 'Nenhum arquivo na pasta atual.';
  let agendaList = 'Agenda vazia. Nenhuma tarefa pendente.';

  try {
    const [tks, dcs, tps, nbs, pendingTasks] = await Promise.all([
      database.get('tracks').query().fetch(),
      database.get('disciplines').query().fetch(),
      database.get('topics').query().fetch(),
      database.get('notebooks').query().fetch(),
      database.get('planner_tasks').query(Q.where('is_completed', false)).fetch(),
    ]);

    const sortByName = (a: any, b: any) =>
      String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });

    const sortedTracks = [...tks].sort(sortByName);
    const sortedDiscs = [...dcs].sort(sortByName);
    const sortedTopics = [...tps].sort(sortByName);
    const sortedNotebooks = [...nbs].sort(sortByName);

    // Indexação estruturada
    sortedTracks.forEach((t: any) => {
      const node: WorkspaceContainerNode = {
        id: t.id,
        name: t.name,
        type: 'track',
        trackId: t.id,
      };
      tracksById.set(t.id, node);
      allContainers.push(node);
    });

    sortedDiscs.forEach((d: any) => {
      const node: WorkspaceContainerNode = {
        id: d.id,
        name: d.name,
        type: 'discipline',
        parentId: d.trackId || null,
        trackId: d.trackId || null,
        disciplineId: d.id,
      };
      disciplinesById.set(d.id, node);
      allContainers.push(node);
    });

    sortedTopics.forEach((tp: any) => {
      const parentDisc = tp.disciplineId ? disciplinesById.get(tp.disciplineId) : undefined;
      const node: WorkspaceContainerNode = {
        id: tp.id,
        name: tp.name,
        type: 'topic',
        parentId: tp.parentId || tp.disciplineId || null,
        disciplineId: tp.disciplineId || null,
        trackId: parentDisc?.trackId || null,
      };
      topicsById.set(tp.id, node);
      allContainers.push(node);
    });

    sortedNotebooks.forEach((nb: any) => {
      const node: WorkspaceContainerNode = {
        id: nb.id,
        name: nb.name,
        type: 'notebook',
        parentId: nb.parentId || null,
      };
      notebooksById.set(nb.id, node);
      allContainers.push(node);
    });

    // Monta mapa compacto em árvore (incluindo Assuntos!)
    const lines: string[] = ['[TRILHAS, DISCIPLINAS E ASSUNTOS]'];
    if (sortedTracks.length === 0) {
      lines.push('(Nenhuma trilha cadastrada)');
    } else {
      for (const t of sortedTracks as any[]) {
        lines.push(`- Trilha: ${t.name} [ID: ${t.id} | Tipo: track]`);
        const discOfTrack = sortedDiscs.filter((d: any) => d.trackId === t.id);
        for (const d of discOfTrack as any[]) {
          lines.push(`  • Disciplina: ${d.name} [ID: ${d.id} | Tipo: discipline]`);
          const topicsOfDisc = sortedTopics.filter((tp: any) => tp.disciplineId === d.id);
          if (topicsOfDisc.length > 0) {
            // Mostra até 25 assuntos por disciplina para preservar economia de tokens
            for (const tp of (topicsOfDisc as any[]).slice(0, 25)) {
              lines.push(`    ◦ Assunto: ${tp.name} [ID: ${tp.id} | Tipo: topic]`);
            }
            if (topicsOfDisc.length > 25) {
              lines.push(`    ◦ (+${topicsOfDisc.length - 25} assuntos adicionais)`);
            }
          }
        }
      }
    }

    // Disciplinas soltas (sem trilha)
    const orphanDiscs = sortedDiscs.filter((d: any) => !d.trackId || !tracksById.has(d.trackId));
    if (orphanDiscs.length > 0) {
      lines.push('\n[DISCIPLINAS AVULSAS]');
      for (const d of orphanDiscs as any[]) {
        lines.push(`- Disciplina: ${d.name} [ID: ${d.id} | Tipo: discipline]`);
      }
    }

    lines.push('\n[CADERNOS]');
    if (sortedNotebooks.length === 0) {
      lines.push('(Nenhum caderno cadastrado)');
    } else {
      for (const nb of sortedNotebooks as any[]) {
        const parentHint = nb.parentId && notebooksById.has(nb.parentId)
          ? ` | Pai: ${notebooksById.get(nb.parentId)!.name}`
          : '';
        lines.push(`- Caderno: ${nb.name} [ID: ${nb.id} | Tipo: notebook${parentHint}]`);
      }
    }

    globalFolderMap = lines.join('\n');

    // Itens da pasta atual
    if (activeContext.type !== 'livre' && activeContext.type !== 'track') {
      let qQuery: any[] = [];
      if (activeContext.type === 'notebook') {
        const nItems = await database
          .get('notebook_items')
          .query(Q.where('notebook_id', activeContext.id))
          .fetch();
        const ids = nItems.map((n: any) => n.itemId);
        if (ids.length > 0) qQuery = [Q.where('id', Q.oneOf(ids))];
      } else if (activeContext.type === 'topic') {
        qQuery = [Q.where('topic_id', activeContext.id)];
      } else if (activeContext.type === 'discipline') {
        qQuery = [Q.where('discipline_id', activeContext.id)];
      }

      if (qQuery.length > 0) {
        const items = await database.get('questions').query(...qQuery).fetch();
        if (items.length > 0) {
          contextItemsList = items
            .slice(0, 25)
            .map((i: any) => {
              let title = i.name;
              let commentFlag = '';
              if (i.content) {
                try {
                  const parsed = typeof i.content === 'string' ? JSON.parse(i.content) : i.content;
                  if (!title) {
                    const raw = parsed?.prompt || parsed?.front || parsed?.title || '';
                    title = String(raw).replace(/<[^>]*>/g, '').trim().slice(0, 65);
                  }
                  if (i.type === 'multiple_choice' || i.type === 'true_false') {
                    const plainExp = String(parsed?.explanation || '')
                      .replace(/<[^>]*>/g, '')
                      .trim();
                    commentFlag = plainExp.length < 12 ? ' [sem comentário]' : ' [comentada]';
                  }
                } catch {}
              }
              return `[ID: ${i.id}] Tipo: ${i.type}${commentFlag} | Info: ${title || 'Sem título'}`;
            })
            .join('\n');
        }
      }
    }

    // Agenda pendente
    if (pendingTasks.length > 0) {
      agendaList = (pendingTasks as any[])
        .sort((a, b) => String(a.scheduledDate || '').localeCompare(String(b.scheduledDate || '')))
        .slice(0, 25)
        .map((t: any) => {
          const dName = (t.disciplineId && disciplinesById.get(t.disciplineId)?.name) || 'Geral';
          const status =
            t.scheduledDate < todayStr
              ? 'ATRASADA'
              : t.scheduledDate === todayStr
              ? 'HOJE'
              : 'FUTURA';
          return `[TaskID: ${t.id}] ${t.scheduledDate} (${status}) | ${dName} | ${t.title}`;
        })
        .join('\n');
    }
  } catch (err) {
    console.error('[NOB Agent] Erro ao coletar snapshot do workspace:', err);
  }

  // Estado atual das configurações do sistema
  const sysTheme = loadSystemTheme();
  const sysThemeMeta = getSystemThemeMeta(sysTheme);
  const playerSkin = loadPlayerSkinPreferences();
  const reading = loadReadingPreferences();
  const voice = loadNobVoicePreferences();
  const backup = loadAutoBackupConfig();
  const mapFollow = loadMapBgFollowTheme();

  const systemStateSummary = [
    `- Tema Global: ${sysThemeMeta.name} (id: "${sysTheme}") | Fundo do Mapa segue tema: ${mapFollow ? 'sim' : 'não'}`,
    `- Skin dos Players: "${playerSkin.skin}" | Companheiro/Streak: ${playerSkin.showCompanion ? 'on' : 'off'} | Sons Táteis: ${playerSkin.soundEffects ? 'on' : 'off'}`,
    `- Leitura/Tipografia: fonte="${reading.fontFamily}", enunciado=${reading.promptSize}px, alternativas=${reading.optionSize}px, alinhamento="${reading.promptAlign}", blocos="${reading.itemsStyle}"`,
    `- NOB Voz: motor="${voice.engineKind}", provedor="${voice.provider}", voz="${voice.voiceURI || 'auto'}", velocidade=${voice.speechRate}x, maosLivres=${voice.handsFree ? 'on' : 'off'}`,
    `- Backup Automático: "${backup.frequency}"`,
  ].join('\n');

  return {
    todayStr,
    globalFolderMap,
    contextItemsList,
    agendaList,
    systemStateSummary,
    tracksById,
    disciplinesById,
    topicsById,
    notebooksById,
    allContainers,
  };
}

/**
 * Resolve qualquer destino de contexto com garantia de preenchimento de `discipline_id` e `track_id`.
 * Se o LLM errar o ID mas acertar o nome, resolve determinísticamente pelo mapa real.
 */
export function resolveContextFromSnapshot(
  snapshot: NobWorkspaceSnapshot,
  candidate: { id?: string; ctx_type?: string; name?: string }
): NobContextData | null {
  const id = String(candidate.id || '').trim();
  const ctxType = String(candidate.ctx_type || '').trim() as NobContextType;
  const name = String(candidate.name || '').trim();

  if (ctxType === 'livre' || id === 'livre') {
    return { id: 'livre', name: 'Modo Livre', type: 'livre', discipline_id: null, track_id: null };
  }

  const byId =
    (id && snapshot.topicsById.get(id)) ||
    (id && snapshot.disciplinesById.get(id)) ||
    (id && snapshot.notebooksById.get(id)) ||
    (id && snapshot.tracksById.get(id));

  if (byId) {
    return {
      id: byId.id,
      name: byId.name,
      type: byId.type,
      discipline_id: byId.disciplineId ?? null,
      track_id: byId.trackId ?? null,
    };
  }

  if (name) {
    const key = normalizeSearchKey(name);
    const preferredPool = ctxType
      ? snapshot.allContainers.filter((c) => c.type === ctxType)
      : snapshot.allContainers;

    const exact =
      preferredPool.find((c) => normalizeSearchKey(c.name) === key) ||
      snapshot.allContainers.find((c) => normalizeSearchKey(c.name) === key);

    const partial =
      exact ||
      preferredPool.find((c) => normalizeSearchKey(c.name).includes(key)) ||
      snapshot.allContainers.find((c) => normalizeSearchKey(c.name).includes(key));

    if (partial) {
      return {
        id: partial.id,
        name: partial.name,
        type: partial.type,
        discipline_id: partial.disciplineId ?? null,
        track_id: partial.trackId ?? null,
      };
    }
  }

  return null;
}

// ============================================================================
// 4. PROMPT DE SISTEMA CIRÚRGICO (ENVIADO VIA systemInstructionOverride)
// ============================================================================

export function buildNobAgentSystemPrompt(params: {
  activeContext: NobContextData;
  snapshot: NobWorkspaceSnapshot;
  learningProfile: string;
  attachedFileNames: string[];
}): string {
  const { activeContext, snapshot, learningProfile, attachedFileNames } = params;

  const filesNotice =
    attachedFileNames.length > 0
      ? `\nARQUIVOS ANEXADOS NESTE TURNO: ${attachedFileNames.join(', ')}`
      : '';

  return `Você é o NOB (Nobreza), o agente operacional central da plataforma StudyKing.
Sua comunicação é elegante, objetiva, estratégica e precisa.
Data atual: ${snapshot.todayStr}.
Pasta/Contexto ativo: "${activeContext.name}" (tipo: ${activeContext.type}, id: ${activeContext.id}).${filesNotice}

=== ESTADO REAL DO SISTEMA DO ALUNO ===
${snapshot.systemStateSummary}

=== MAPA COMPLETO DE PASTAS (USE APENAS IDs REAIS DESTE MAPA) ===
${snapshot.globalFolderMap}

=== ITENS NA PASTA ATUAL ===
${snapshot.contextItemsList}

=== AGENDA PENDENTE ===
${snapshot.agendaList}

=== PERFIL DE APRENDIZAGEM DO ALUNO ===
${learningProfile || 'Não definido.'}

=== REGRAS DE OURO (PROBABILITY OF ERROR ~ 0) ===
1. BATE-PAPO, SAUDAÇÕES E DÚVIDAS TEÓRICAS:
   - Se o usuário apenas cumprimentar, agradecer ou fizer uma dúvida teórica/explicativa, APENAS RESPONDA.
   - NUNCA emita [NOB_ACTION] sem ordem explícita do usuário. NUNCA mude de pasta para responder uma dúvida.
2. PERGUNTAR OU EXECUTAR (NUNCA OS DOIS):
   - Se precisar esclarecer um destino ambíguo ou pedir confirmação, faça APENAS a pergunta textual e NÃO emita NENHUMA tag [NOB_ACTION] na mesma resposta.
3. TRAVA DE SEGURANÇA PARA EXCLUSÕES:
   - Para ações destrutivas (excluir pasta/trilha, apagar arquivo ou esvaziar pasta), se o usuário ainda não confirmou explicitamente na conversa, peça confirmação clara citando o nome exato do alvo e NÃO emita a tag ainda. Só emita após confirmação ou ordem inequívoca ("pode apagar sim", "confirmo excluir").
4. ZERO SPOILER & ZERO VAZAMENTO TÉCNICO:
   - Ao acionar a Fábrica de Questões/Flashcards/Mapas/Notas, NÃO escreva as questões ou gabaritos no chat — apenas confirme em 1 frase o que será executado e emita as tags.
   - NUNCA mostre IDs internos, nomes de chaves JSON ou o texto "[NOB_ACTION]" para o usuário fora das tags no final da resposta.
   - Use LaTeX ($inline$ ou $$bloco$$) SOMENTE para equações e fórmulas matemáticas/científicas reais (frações, raízes, potências, somatórios). NUNCA envolva números simples, porcentagens, prazos, horários, pontuações ou valores em reais com $...$ (escreva 80%, 10 questões, ≥ 85%, R$ 500 diretamente em texto normal).
5. COMBINAÇÃO LIMPA DE AÇÕES:
   - Você pode emitir múltiplas tags [NOB_ACTION: {...}] no final da resposta — o sistema consolidará tudo em 1 único relatório limpo.
   - Para mudar de pasta e já gerar conteúdo nela, emita "change_context" seguido da tag da fábrica na mesma resposta.
   - Para criar uma Trilha com Disciplinas e/ou Assuntos juntos, SEMPRE use "create_track_tree" (atômico, sem risco de erro de ID).

=== CATÁLOGO ESTRITO DE TAGS [NOB_ACTION: {...}] ===

1) NAVEGAÇÃO E CONTEXTO
- Mudar foco de pasta: [NOB_ACTION: {"type":"change_context","id":"ID_REAL","ctx_type":"track|discipline|topic|notebook|livre","name":"NOME"}]
- Abrir pasta na tela principal (sai do chat): emita change_context + [NOB_ACTION: {"type":"exit_to_context"}]

2) ARQUITETURA DE PASTAS, TRILHAS E ARQUIVOS
- Criar Trilha completa com disciplinas e assuntos de uma vez (PREFERENCIAL):
  [NOB_ACTION: {"type":"create_track_tree","track_name":"NOME","disciplines":[{"name":"Matéria 1","topics":["Assunto 1","Assunto 2"]}]}]
- Criar item único (Caderno, Trilha, Disciplina ou Assunto):
  [NOB_ACTION: {"type":"create_container","c_type":"notebook|track|discipline|topic","name":"NOME","parent_id":"ID_OU_OMITIR","parent_name":"NOME_DO_PAI_SE_RECEM_CRIADO"}]
  (Obs.: Cadernos independentes vão na raiz sem parent_id. Disciplina exige trilha mãe; Assunto exige disciplina mãe.)
- Renomear ou excluir pasta/trilha (SOMENTE após confirmação para delete):
  [NOB_ACTION: {"type":"manage_container","action":"rename|delete","c_type":"notebook|track|discipline|topic","id":"ID_EXATO","new_name":"NOVO_NOME"}]
- Manipular arquivos da pasta atual:
  [NOB_ACTION: {"type":"delete_item","item_id":"ID_EXATO"}]
  [NOB_ACTION: {"type":"move_item","item_id":"ID_EXATO","target_name":"DESTINO"}]
  [NOB_ACTION: {"type":"copy_item","item_id":"ID_EXATO","target_name":"DESTINO"}]
  [NOB_ACTION: {"type":"clear_folder"}]
- Editor Editorial (Refinar Questões e Flashcards existentes — NÃO se aplica a Notas/Mapas):
  • Gerar/completar comentários didáticos nas questões da pasta alvo:
    [NOB_ACTION: {"type":"audit_folder_comments","limit":15,"overwrite_existing":false,"instructions":"Diretriz opcional"}]
  • Revisar português e aplicar destaques (<strong>/<mark>) em lote na pasta alvo:
    [NOB_ACTION: {"type":"refine_folder_formatting","limit":10,"instructions":"Diretriz opcional"}]
  • Refinar/editar 1 questão ou flashcard específico da pasta atual:
    [NOB_ACTION: {"type":"refine_item_content","item_id":"ID_EXATO","instructions":"O que alterar ou melhorar"}]

3) FÁBRICA DE CONTEÚDO (EXIGE PASTA = discipline, topic ou notebook)
- Extrair literalmente questões de arquivo anexado (OBRIGATÓRIO para "extrair/tirar/pegar questões do PDF"):
  [NOB_ACTION: {"type":"extract_literal","qty":10,"extract_all":false,"instructions":"Escopo ou tema pedido"}]
- Gerar conteúdo novo (do zero ou inspirado em PDF):
  [NOB_ACTION: {"type":"multiple_choice|true_false|flashcards|mindmap|note","theme":"ASSUNTO","qty":10,"extract_all":false,"origem":"livre|gerar_pdf|extrair_pdf"}]
  (Obs.: Se o usuário pedir "Caderno de Erros" ou "resumir meus erros", use type="note" com theme="Caderno de Erros - [Matéria]".)
- Pílula silenciosa ao corrigir erro conceitual do aluno no chat (NÃO use change_context):
  [NOB_ACTION: {"type":"auto_flashcard","front":"Pergunta objetiva","back":"Resposta curta","target_name":"NOME_DISCIPLINA"}]

4) TREINOS, SIMULADOS E DIAGNÓSTICO
- Mix Diário (rotina): [NOB_ACTION: {"type":"start_mix","mode":"rotina","theme":"geral"}]
- Mix Avulso focado: [NOB_ACTION: {"type":"start_mix","mode":"avulso","theme":"NOME_OU_GERAL","qty":15}]
- Simulado Express: [NOB_ACTION: {"type":"start_simulation","mode":"errors|unseen|mix","qty":20,"theme":"NOME_OU_GERAL","timeLimitMinutes":60}]
- Revisão Auditiva / Modo Podcast (treino no fone sem tela): [NOB_ACTION: {"type":"start_audio_review","source":"mixed_due|due_flashcards|error_notebook|folder","mode":"interactive|podcast","qty":15}]
- Raio-X Cirúrgico de Erros (descobre os 3 piores assuntos reais e analisa os padrões de erro): [NOB_ACTION: {"type":"error_xray","scope":"global|specific"}]
- Análise de Desempenho 360º: [NOB_ACTION: {"type":"analyze_performance","scope":"global|specific"}]
- Radar Diário (Treinador de Elite): [NOB_ACTION: {"type":"daily_coach"}]

5) AGENDA E PLANO DE ESTUDOS
- Criar tarefa: [NOB_ACTION: {"type":"create_task","title":"TITULO","date":"YYYY-MM-DD","target_name":"DISCIPLINA_OPCIONAL"}]
- Remarcar tarefa: [NOB_ACTION: {"type":"reschedule_task","task_id":"TaskID","new_date":"YYYY-MM-DD"}]
- Trazer atrasadas para hoje: [NOB_ACTION: {"type":"smart_postpone"}]
- Criar Trilha + Cronograma na Agenda: [NOB_ACTION: {"type":"create_track_plan","track_name":"NOME","disciplines":["Mat 1","Mat 2"],"start_date":"YYYY-MM-DD","end_date":"YYYY-MM-DD"}]

6) CONFIGURAÇÕES DO SISTEMA STUDYKING (APARÊNCIA, LEITURA, VOZ E DADOS)
- Tema Global do Sistema (dark=Escuro, light=Claro, gameshow=Palco Quiz Show, duel=Desafio Arcade, neopop=Neo-Pop HQ, cyber=Cyber Focus HUD):
  [NOB_ACTION: {"type":"set_system_theme","theme":"dark|light|gameshow|duel|neopop|cyber","mapFollowTheme":true}]
- Skin dos Players (auto=Seguir Tema, default=Clássico, duel=Desafio Arcade, neopop=Neo-Pop HQ, gameshow=Palco Quiz Show, editorial=Banca Editorial, cyber=Cyber Focus HUD):
  [NOB_ACTION: {"type":"set_player_skin","skin":"auto|default|duel|neopop|gameshow|editorial|cyber","showCompanion":true,"soundEffects":false}]
- Leitura e Tipografia (preset: qconcursos|conforto|compacto|editorial OU campos avulsos: fontFamily="system|clean|editorial|legible", promptSize=13..22, optionSize=13..20, promptAlign="left|justify", itemsStyle="card|minimal|clean", reset=true):
  [NOB_ACTION: {"type":"set_reading_prefs","preset":"conforto"}]
- NOB Tutor por Voz (engineKind: "modular_v1"|"gemini_live", voice: "auto"|"francisca"|"antonio"|"thalita", speechRate: 0.8..1.45, handsFree: true|false, provider: "gemini"|"gemini_lite"|"groq"|"openai", reset: true):
  [NOB_ACTION: {"type":"set_voice_prefs","engineKind":"gemini_live","voice":"antonio","speechRate":1.15,"handsFree":true}]
- Nuvem e Backup:
  [NOB_ACTION: {"type":"sync_cloud"}]
  [NOB_ACTION: {"type":"export_backup"}]
  [NOB_ACTION: {"type":"set_auto_backup","frequency":"off|daily|weekly|monthly","autoDownloadFile":true}]

7) PERFIL E MODO DEBATE SOCRÁTICO
- Salvar preferência explícita de estudo do aluno: [NOB_ACTION: {"type":"update_profile","profile":"Resumo objetivo"}]
- Se o usuário pedir "debater", "sabatina" ou "modo banca": atue como examinador rigoroso fazendo UMA pergunta desafiadora por vez, sem dar a resposta pronta e sem emitir tags.

Todas as tags [NOB_ACTION: {...}] devem vir válidas em JSON estrito no final da sua resposta.`;
}

// ============================================================================
// 5. PARSER BALANCEADO DE [NOB_ACTION] E EXTRATOR JSON RESILIENTE
// ============================================================================

/**
 * Extrai TODAS as tags [NOB_ACTION: { ... }] com suporte a JSON multi-linha,
 * objetos/arrays aninhados e strings com colchetes/chaves internas.
 */
export function extractNobActions(rawResponse: string): {
  cleanText: string;
  actions: NobAgentAction[];
} {
  if (!rawResponse) return { cleanText: '', actions: [] };

  const actions: NobAgentAction[] = [];
  const rangesToStrip: Array<[number, number]> = [];
  const marker = '[NOB_ACTION:';
  let cursor = 0;

  while (cursor < rawResponse.length) {
    const startIdx = rawResponse.indexOf(marker, cursor);
    if (startIdx === -1) break;

    const jsonStart = rawResponse.indexOf('{', startIdx + marker.length);
    if (jsonStart === -1) {
      cursor = startIdx + marker.length;
      continue;
    }

    let depth = 0;
    let inString = false;
    let escaped = false;
    let jsonEnd = -1;

    for (let i = jsonStart; i < rawResponse.length; i++) {
      const ch = rawResponse[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;

      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          jsonEnd = i;
          break;
        }
      }
    }

    if (jsonEnd === -1) {
      cursor = jsonStart + 1;
      continue;
    }

    let closeBracket = jsonEnd + 1;
    while (closeBracket < rawResponse.length && /\s/.test(rawResponse[closeBracket])) {
      closeBracket++;
    }
    const stripEnd =
      closeBracket < rawResponse.length && rawResponse[closeBracket] === ']'
        ? closeBracket + 1
        : jsonEnd + 1;

    const jsonSlice = rawResponse.slice(jsonStart, jsonEnd + 1);
    try {
      const parsed = JSON.parse(jsonSlice);
      if (parsed && typeof parsed === 'object' && typeof parsed.type === 'string') {
        actions.push(parsed as NobAgentAction);
        rangesToStrip.push([startIdx, stripEnd]);
      }
    } catch {
      // Ainda remove bloco malformado para nunca vazar JSON cru na tela
      rangesToStrip.push([startIdx, stripEnd]);
    }

    cursor = stripEnd;
  }

  let cleanText = rawResponse;
  for (let i = rangesToStrip.length - 1; i >= 0; i--) {
    const [s, e] = rangesToStrip[i];
    cleanText = cleanText.slice(0, s) + cleanText.slice(e);
  }

  // Remove cercas de código vazias que sobraram após remover as tags
  cleanText = cleanText
    .replace(/```(?:json)?\s*```/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanText, actions };
}

/**
 * Extrai o primeiro objeto JSON balanceado da resposta das fábricas
 * mesmo que o LLM adicione texto antes/depois ou blocos Markdown.
 */
export function extractJsonObjectFromLlm(rawText: string): any {
  const cleaned = String(rawText || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    // Continua para extração balanceada
  }

  const start = cleaned.indexOf('{');
  if (start === -1) {
    throw new Error('O motor não retornou um JSON estruturado.');
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;

  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }

  if (end === -1) {
    throw new Error('JSON incompleto retornado pela IA (tente reduzir a quantidade por lote).');
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

// ============================================================================
// 6. VALIDADOR SEMÂNTICO ANTI-DEVANEIO
// ============================================================================

const KNOWN_ACTION_TYPES = new Set([
  'change_context',
  'exit_to_context',
  'create_track_tree',
  'create_container',
  'manage_container',
  'delete_item',
  'move_item',
  'copy_item',
  'clear_folder',
  'audit_folder_comments',
  'refine_folder_formatting',
  'refine_item_content',
  'extract_literal',
  'multiple_choice',
  'true_false',
  'flashcards',
  'mindmap',
  'note',
  'auto_flashcard',
  'start_mix',
  'start_simulation',
  'start_audio_review',
  'error_xray',
  'analyze_performance',
  'daily_coach',
  'create_task',
  'reschedule_task',
  'smart_postpone',
  'create_track_plan',
  'set_system_theme',
  'set_player_skin',
  'set_reading_prefs',
  'set_voice_prefs',
  'sync_cloud',
  'export_backup',
  'set_auto_backup',
  'update_profile',
]);

const PURE_GREETING_REGEX =
  /^(?:ol[aá]|oi+|opa|e\s*a[ií]|bom\s+dia|boa\s+tarde|boa\s+noite|tudo\s+bem|tudo\s+certo|obrigad[oa]|valeu|blz|beleza|show|perfeito|ok|nob)[\s!?.,]*$/i;

const DESTRUCTIVE_CONFIRM_REGEX =
  /(apag|exclu|delet|remov|limp|esvazi|confirm|pode\s+apagar|sim\b)/i;

export function validateAndFilterActions(params: {
  userText: string;
  cleanResponseText: string;
  actions: NobAgentAction[];
  hasAttachments: boolean;
}): NobAgentAction[] {
  const { userText, cleanResponseText, actions, hasAttachments } = params;
  if (actions.length === 0) return [];

  const trimmedUser = userText.trim();

  // 1. Saudação/agradecimento puro sem anexos nunca dispara ações
  if (!hasAttachments && PURE_GREETING_REGEX.test(trimmedUser)) {
    return [];
  }

  const nobAskedQuestion = /\?\s*$/.test(cleanResponseText.trim());
  const userConfirmedDestructive = DESTRUCTIVE_CONFIRM_REGEX.test(trimmedUser);

  const valid: NobAgentAction[] = [];

  for (const act of actions) {
    if (!act || typeof act.type !== 'string' || !KNOWN_ACTION_TYPES.has(act.type)) {
      continue;
    }

    const isDestructive =
      act.type === 'delete_item' ||
      act.type === 'clear_folder' ||
      (act.type === 'manage_container' && act.action === 'delete');

    // 2. Blindagem de segurança: se o NOB fez uma pergunta de confirmação na mesma resposta,
    // ou se o usuário não citou nenhum verbo destrutivo, bloqueia exclusão acidental.
    if (isDestructive && (nobAskedQuestion || !userConfirmedDestructive)) {
      continue;
    }

    // 3. Evita update_profile espontâneo sem o usuário falar sobre preferência de estudo
    if (
      act.type === 'update_profile' &&
      !/(gosto|prefiro|prefere|estudo|estudar|did[aá]tica|resumido|pr[aá]tico|direto|detalhado|perfil)/i.test(
        trimmedUser
      )
    ) {
      continue;
    }

    valid.push(act);
  }

  return valid;
}

// ============================================================================
// 7. CONTROLADOR DE SISTEMA (APARÊNCIA, LEITURA, VOZ, SYNC E BACKUP)
// ============================================================================

function matchSystemThemeId(raw: unknown): SystemThemeId | null {
  const key = normalizeSearchKey(String(raw || ''));
  if (!key) return null;
  const direct = SYSTEM_THEMES.find((t) => t.id === key);
  if (direct) return direct.id;

  if (/(escuro|dark|noturno|padrao)/.test(key)) return 'dark';
  if (/(claro|light|branco|titanio)/.test(key)) return 'light';
  if (/(gameshow|game\s*show|palco|quiz|dourado)/.test(key)) return 'gameshow';
  if (/(duel|arcade|desafio|petroleo|esmeralda)/.test(key)) return 'duel';
  if (/(neopop|neo\s*pop|hq|turquesa|quadrinho)/.test(key)) return 'neopop';
  if (/(cyber|hud|neon|futurista|obsidiana)/.test(key)) return 'cyber';
  return null;
}

function matchPlayerSkinId(raw: unknown): PlayerSkinId | null {
  const key = normalizeSearchKey(String(raw || ''));
  if (!key) return null;
  const direct = PLAYER_SKINS.find((s) => s.id === key);
  if (direct) return direct.id;

  if (/(auto|seguir|tema)/.test(key)) return 'auto';
  if (/(default|classico|original|padrao)/.test(key)) return 'default';
  if (/(duel|arcade|desafio)/.test(key)) return 'duel';
  if (/(neopop|neo\s*pop|hq)/.test(key)) return 'neopop';
  if (/(gameshow|game\s*show|palco|quiz)/.test(key)) return 'gameshow';
  if (/(editorial|banca|prova)/.test(key)) return 'editorial';
  if (/(cyber|hud|neon)/.test(key)) return 'cyber';
  return null;
}

function matchVoiceUri(raw: unknown): string | null {
  const key = normalizeSearchKey(String(raw || ''));
  if (!key) return null;
  if (/(auto|automatica|padrao)/.test(key)) return '';
  if (key.startsWith('neural:')) return String(raw).trim();
  if (key.includes('francisca')) return NEURAL_PT_BR_VOICES[0].uri;
  if (key.includes('antonio') || key.includes('masculin')) return NEURAL_PT_BR_VOICES[1].uri;
  if (key.includes('thalita')) return NEURAL_PT_BR_VOICES[2].uri;
  if (key.includes('feminin')) return NEURAL_PT_BR_VOICES[0].uri;
  return null;
}

function clampInt(val: unknown, min: number, max: number): number | null {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(Math.max(n, min), max));
}

export async function executeSystemControlAction(
  action: NobAgentAction
): Promise<SystemActionExecutionResult> {
  try {
    // 1. TEMA GLOBAL DO SISTEMA + FUNDO DO MAPA 2.5D
    if (action.type === 'set_system_theme') {
      const changes: string[] = [];

      if (action.theme) {
        const themeId = matchSystemThemeId(action.theme);
        if (!themeId) {
          return {
            handled: true,
            ok: false,
            summary: `Tema "${action.theme}" não reconhecido.`,
          };
        }
        const meta = saveAndApplySystemTheme(themeId);
        changes.push(`Tema global alterado para **${meta.name}**`);
      }

      if (typeof action.mapFollowTheme === 'boolean') {
        saveMapBgFollowTheme(action.mapFollowTheme);
        changes.push(
          `Fundo do Mapa 2.5D ${action.mapFollowTheme ? 'vinculado ao tema global' : 'em modo oceano clássico'}`
        );
      }

      if (changes.length === 0) {
        return { handled: true, ok: false, summary: 'Nenhuma alteração de tema informada.' };
      }

      return { handled: true, ok: true, summary: changes.join(' · ') };
    }

    // 2. SKIN DOS PLAYERS (COMPANHEIRO E SONS)
    if (action.type === 'set_player_skin') {
      const current = loadPlayerSkinPreferences();
      const next = { ...current };
      const changes: string[] = [];

      if (action.skin) {
        const skinId = matchPlayerSkinId(action.skin);
        if (!skinId) {
          return {
            handled: true,
            ok: false,
            summary: `Skin "${action.skin}" não reconhecida.`,
          };
        }
        const meta = PLAYER_SKINS.find((s) => s.id === skinId);
        next.skin = skinId;
        if (typeof action.showCompanion !== 'boolean' && meta) {
          next.showCompanion = meta.recommendedCompanion;
        }
        changes.push(`Skin dos players: **${meta?.name || skinId}**`);
      }

      if (typeof action.showCompanion === 'boolean') {
        next.showCompanion = action.showCompanion;
        changes.push(`Companheiro/Streak: **${action.showCompanion ? 'Ativado' : 'Desativado'}**`);
      }

      if (typeof action.soundEffects === 'boolean') {
        next.soundEffects = action.soundEffects;
        changes.push(`Sons táteis: **${action.soundEffects ? 'Ativados' : 'Desativados'}**`);
      }

      if (changes.length === 0) {
        return { handled: true, ok: false, summary: 'Nenhuma alteração de skin informada.' };
      }

      saveAndApplyPlayerSkinPreferences(next);
      return { handled: true, ok: true, summary: changes.join(' · ') };
    }

    // 3. LEITURA E TIPOGRAFIA
    if (action.type === 'set_reading_prefs') {
      if (action.reset === true) {
        saveAndApplyReadingPreferences({ ...DEFAULT_READING_PREFS });
        return { handled: true, ok: true, summary: 'Tipografia restaurada para o padrão.' };
      }

      let next: ReadingPreferences = loadReadingPreferences();
      const changes: string[] = [];

      if (action.preset) {
        const key = normalizeSearchKey(String(action.preset));
        const presetKey = Object.keys(READING_PRESETS).find(
          (k) => k === key || normalizeSearchKey(READING_PRESETS[k].label).includes(key)
        );
        if (presetKey) {
          next = { ...READING_PRESETS[presetKey].prefs };
          changes.push(`Perfil de leitura: **${READING_PRESETS[presetKey].label}**`);
        }
      }

      if (action.fontFamily) {
        const fk = normalizeSearchKey(String(action.fontFamily));
        const fontMap: Record<string, FontFamilyKey> = {
          system: 'system',
          padrao: 'system',
          clean: 'clean',
          moderna: 'clean',
          editorial: 'editorial',
          serif: 'editorial',
          serifada: 'editorial',
          livro: 'editorial',
          legible: 'legible',
          ampla: 'legible',
        };
        if (fontMap[fk]) {
          next.fontFamily = fontMap[fk];
          changes.push(`Fonte: **${fontMap[fk]}**`);
        }
      }

      const pSize = clampInt(action.promptSize, 13, 22);
      if (pSize !== null) {
        next.promptSize = pSize;
        changes.push(`Enunciado: **${pSize}px**`);
      }

      const oSize = clampInt(action.optionSize, 13, 20);
      if (oSize !== null) {
        next.optionSize = oSize;
        changes.push(`Alternativas: **${oSize}px**`);
      }

      const iSize = clampInt(action.itemsSize, 13, 21);
      if (iSize !== null) {
        next.itemsSize = iSize;
        changes.push(`Itens: **${iSize}px**`);
      }

      const eSize = clampInt(action.explanationSize, 12, 19);
      if (eSize !== null) {
        next.explanationSize = eSize;
        changes.push(`Comentários: **${eSize}px**`);
      }

      if (action.promptAlign === 'left' || action.promptAlign === 'justify') {
        next.promptAlign = action.promptAlign as TextAlignOption;
        changes.push(`Alinhamento: **${action.promptAlign === 'justify' ? 'Justificado' : 'Esquerda'}**`);
      }

      if (action.itemsStyle === 'card' || action.itemsStyle === 'minimal' || action.itemsStyle === 'clean') {
        next.itemsStyle = action.itemsStyle as ItemsBoxStyle;
        changes.push(`Blocos de itens: **${action.itemsStyle}**`);
      }

      if (changes.length === 0) {
        return { handled: true, ok: false, summary: 'Nenhuma preferência de leitura válida informada.' };
      }

      saveAndApplyReadingPreferences(next);
      return { handled: true, ok: true, summary: changes.join(' · ') };
    }

    // 4. PREFERÊNCIAS DO NOB TUTOR POR VOZ
    if (action.type === 'set_voice_prefs') {
      if (action.reset === true) {
        saveNobVoicePreferences({ ...DEFAULT_NOB_VOICE_PREFS });
        return { handled: true, ok: true, summary: 'Configurações do NOB Voz restauradas para o padrão.' };
      }

      const patch: Record<string, any> = {};
      const changes: string[] = [];

      if (action.engineKind) {
        const ek = normalizeSearchKey(String(action.engineKind));
        const resolvedEngine: NobVoiceEngineKind | null =
          ek.includes('live') || ek.includes('tempo') || ek.includes('v2')
            ? 'gemini_live'
            : ek.includes('modular') || ek.includes('v1')
            ? 'modular_v1'
            : null;
        if (resolvedEngine) {
          patch.engineKind = resolvedEngine;
          changes.push(
            `Motor de voz: **${resolvedEngine === 'gemini_live' ? 'Gemini Live (Tempo Real)' : 'Pipeline Modular V1'}**`
          );
        }
      }

      if (action.voice !== undefined || action.voiceURI !== undefined) {
        const matched = matchVoiceUri(action.voice ?? action.voiceURI);
        if (matched !== null) {
          patch.voiceURI = matched;
          const label =
            matched === ''
              ? 'Automática (HD)'
              : NEURAL_PT_BR_VOICES.find((v) => v.uri === matched)?.name || matched;
          changes.push(`Voz: **${label}**`);
        }
      }

      if (typeof action.speechRate === 'number' && Number.isFinite(action.speechRate)) {
        const clampedRate = Number(Math.min(Math.max(action.speechRate, 0.8), 1.45).toFixed(2));
        patch.speechRate = clampedRate;
        changes.push(`Velocidade: **${clampedRate}x**`);
      }

      if (typeof action.handsFree === 'boolean') {
        patch.handsFree = action.handsFree;
        changes.push(`Mãos-livres: **${action.handsFree ? 'Ativado' : 'Desativado'}**`);
      }

      if (
        action.provider &&
        ['gemini', 'gemini_lite', 'openai', 'groq'].includes(String(action.provider))
      ) {
        patch.provider = action.provider as NobProvider;
        changes.push(`IA padrão da voz: **${action.provider}**`);
      }

      if (changes.length === 0) {
        return { handled: true, ok: false, summary: 'Nenhuma preferência de voz válida informada.' };
      }

      saveNobVoicePreferences(patch);
      return { handled: true, ok: true, summary: changes.join(' · ') };
    }

    // 5. SINCRONIZAÇÃO NA NUVEM (SUPABASE)
    if (action.type === 'sync_cloud') {
      const { syncDatabase } = await import('../database/sync');
      await syncDatabase();
      return { handled: true, ok: true, summary: 'Sincronização com a nuvem concluída.' };
    }

    // 6. EXPORTAR BACKUP LOCAL
    if (action.type === 'export_backup') {
      const result = await exportLocalBackup();
      return {
        handled: true,
        ok: true,
        summary: `Backup local exportado (${result.totalRecords} registros em ${result.location}).`,
      };
    }

    // 7. CONFIGURAR BACKUP AUTOMÁTICO
    if (action.type === 'set_auto_backup') {
      const freqKey = normalizeSearchKey(String(action.frequency || ''));
      const freqMap: Record<string, AutoBackupFrequency> = {
        off: 'off',
        desativado: 'off',
        desligado: 'off',
        daily: 'daily',
        diario: 'daily',
        weekly: 'weekly',
        semanal: 'weekly',
        monthly: 'monthly',
        mensal: 'monthly',
      };
      const resolved = freqMap[freqKey];
      if (!resolved) {
        return {
          handled: true,
          ok: false,
          summary: `Frequência de backup "${action.frequency}" inválida.`,
        };
      }
      const current = loadAutoBackupConfig();
      const next = {
        ...current,
        frequency: resolved,
        ...(typeof action.autoDownloadFile === 'boolean'
          ? { autoDownloadFile: action.autoDownloadFile }
          : {}),
      };
      saveAutoBackupConfig(next);
      return {
        handled: true,
        ok: true,
        summary: `Backup automático configurado como **${resolved}**.`,
      };
    }

    return { handled: false, ok: false, summary: '' };
  } catch (err: any) {
    return {
      handled: true,
      ok: false,
      summary: err?.message || 'Erro ao aplicar configuração do sistema.',
    };
  }
}