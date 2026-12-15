'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ArrowLeft, Database, Code2, Loader2, CheckCircle2, AlertTriangle, Crown, ChevronRight, Folder, FolderOpen, Wand2, X, Copy, FileText, BrainCircuit, BookOpen, Paperclip, Image as ImageIcon, UploadCloud, RotateCcw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import ImageEditorModal from './ImageEditorModal';
import { formatQuestionPrompt } from '../utils/formatQuestionPrompt';

interface ImporterMassProps {
  onExit?: () => void;
}

const convertMindMapJsonToNodes = (tema_central: string, ramos: any[]) => {
  const newNodes: any[] = [];
  const newEdges: any[] = [];
  
  newNodes.push({
    id: 'root',
    type: 'custom',
    position: { x: 400, y: 100 },
    data: { label: tema_central, color: 'yellow', shape: 'circle', fontSize: 18, isBold: true, textAlign: 'center' },
    style: { width: 250, height: 80 }
  });

  let currentY = 250;
  
  ramos.forEach((ramo, index) => {
    const ramoId = `ramo_${index}`;
    
    let textoCompleto = ramo.topico;
    if (ramo.detalhes && ramo.detalhes.length > 0) {
      textoCompleto += '\n' + ramo.detalhes.join('\n');
    }

    newNodes.push({
      id: ramoId,
      type: 'custom',
      position: { x: 100 + (index % 2 === 0 ? 0 : 600), y: currentY }, 
      data: { label: textoCompleto, color: 'blue', shape: 'rectangle', fontSize: 14, isBold: false, textAlign: 'center' },
      style: { width: 300, height: 100 }
    });

    newEdges.push({
      id: `e-root-${ramoId}`,
      source: 'root',
      target: ramoId,
      type: 'smoothstep',
      animated: true,
      style: { stroke: '#8197a4', strokeWidth: 2 }
    });

    if (index % 2 !== 0) currentY += 150; 
  });

  return { nodes: newNodes, edges: newEdges };
};

export default function ImporterMass({ onExit }: ImporterMassProps) {
  // LEITURA DO TEMA
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  const [jsonText, setJsonText] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ tipo: 'idle' | 'success' | 'error', msg: string }>({ tipo: 'idle', msg: '' });

  // === DESFAZER ÚLTIMA IMPORTAÇÃO ===
  const [lastImportBatch, setLastImportBatch] = useState<{
    questionIds: string[];
    notebookItemIds: string[];
    count: number;
    destLabel: string;
    timestamp: number;
  } | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);

  // === CONTROLES DE DESTINO ===
  const [destMode, setDestMode] = useState<'tracks' | 'notebooks'>('tracks'); // MÁGICA: Controla o alvo!
  const [destPath, setDestPath] = useState<any[]>([]); 
  const [destFolders, setDestFolders] = useState<any[]>([]);
  const [destLoading, setDestLoading] = useState(false);

  // === ESTADOS DO PROMPT BUILDER (GERADOR DE IA) ===
  const [isPromptBuilderOpen, setIsPromptBuilderOpen] = useState(false);
  const [pbOrigem, setPbOrigem] = useState('tema_livre'); 
  const [pbTipo, setPbTipo] = useState('certo_errado');
  const [pbAssunto, setPbAssunto] = useState('');
  const [pbFoco, setPbFoco] = useState('Geral'); 
  const [pbQuantidade, setPbQuantidade] = useState(10);
  const [pbExtrairTodas, setPbExtrairTodas] = useState(false); // <--- NOVO ESTADO
  const [pbBanca, setPbBanca] = useState('');
  const [pbDificuldade, setPbDificuldade] = useState('Média');
  const [pbIneditas, setPbIneditas] = useState(true);
  const [pbAnos, setPbAnos] = useState('2022 a 2024');
  const [isCopied, setIsCopied] = useState(false);

  // === ESTADOS DO MOTOR DO NOB INTEGRADO ===
  const [isGeneratingNOB, setIsGeneratingNOB] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'gemini_lite' | 'openai' | 'groq'>('gemini');
  const [attachments, setAttachments] = useState<{name: string, type: string, base64: string}[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // === MÁGICA: INTERCEPTADOR DE IMAGENS PENDENTES ===
  const [editingImage, setEditingImage] = useState<string | null>(null);
  const uploadFileInputRef = useRef<HTMLInputElement>(null);
  const pendingCount = (jsonText.match(/\[IMAGEM_PENDENTE\]/g) || []).length;

  // NOVO: EXTRAÇÃO DO CONTEXTO DA IMAGEM (Teleprompter Avançado)
  let imageContext = "";
  let previewItem: any = null;

  if (pendingCount > 0) {
    try {
      // 1. TENTA LER O JSON E ACHAR A QUESTÃO PERFEITA
      const parsed = JSON.parse(jsonText);
      const arrayDados = Array.isArray(parsed.dados) ? parsed.dados : [parsed.dados];
      
      // Procura exatamente qual objeto de questão contém a tag pendente
      previewItem = arrayDados.find((item: any) => JSON.stringify(item).includes('[IMAGEM_PENDENTE]'));
    } catch(e) {
      // 2. PLANO B: Se o JSON estiver quebrado (ex: apagou aspas sem querer), usa o fallback de texto limpo
      const firstIndex = jsonText.indexOf('[IMAGEM_PENDENTE]');
      if (firstIndex !== -1) {
         const start = Math.max(0, firstIndex - 100);
         const end = Math.min(jsonText.length, firstIndex + '[IMAGEM_PENDENTE]'.length + 100);
         const rawSnippet = jsonText.substring(start, end);
         let cleanText = rawSnippet.replace(/\\[nrt]/g, ' ').replace(/\n/g, ' ');
         cleanText = cleanText.replace(/"[a-zA-Z0-9_]+"\s*:\s*/g, '');
         cleanText = cleanText.replace(/"(multipla_escolha|certo_errado|flashcard|extracao_mista)"/g, '');
         cleanText = cleanText.replace(/["{}\\,\n]/g, ' ');
         imageContext = cleanText.replace(/\s+/g, ' ').trim();
      }
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        setAttachments(prev => [...prev, { name: file.name, type: file.type, base64 }]);
      };
      reader.readAsDataURL(file);
    });
    if (e.target) e.target.value = '';
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  // === MÁGICA: RESGATE DO RASCUNHO + PASTA DESTINO ENVIADOS PELO NOB ===
  useEffect(() => {
    let cancelled = false;

    const draft = localStorage.getItem('reino_import_draft');
    if (draft) {
      setJsonText(draft);
      setStatus({
        tipo: 'success',
        msg: '📸 Imagens detectadas pelo NOB! Cole (Ctrl+V) ou envie cada imagem abaixo e clique em "Concluir e Importar".',
      });
      localStorage.removeItem('reino_import_draft');
    }

    const destRaw = localStorage.getItem('reino_import_draft_dest');
    if (destRaw) {
      (async () => {
        try {
          const ctx = JSON.parse(destRaw);
          if (!ctx?.id || !ctx?.type || ctx.type === 'livre') {
            localStorage.removeItem('reino_import_draft_dest');
            return;
          }

          if (ctx.type === 'notebook') {
            const chain: any[] = [];
            let curId: string | null = ctx.id;
            let guard = 0;
            while (curId && guard < 12) {
              guard++;
              const nb: any = await database.get('notebooks').find(curId).catch(() => null);
              if (!nb) break;
              chain.unshift({ id: nb.id, name: nb.name, type: 'notebook' });
              curId = nb.parentId || null;
            }
            if (!cancelled && chain.length > 0) {
              setDestMode('notebooks');
              setDestPath(chain);
              localStorage.removeItem('reino_import_draft_dest');
            }
            return;
          }

          if (ctx.type === 'discipline' || ctx.type === 'topic') {
            const path: any[] = [];
            let discId: string | null = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);

            const topicChain: any[] = [];
            if (ctx.type === 'topic') {
              let curTopicId: string | null = ctx.id;
              let guard = 0;
              while (curTopicId && guard < 12) {
                guard++;
                const tp: any = await database.get('topics').find(curTopicId).catch(() => null);
                if (!tp) break;
                if (!discId && tp.disciplineId) discId = tp.disciplineId;
                topicChain.unshift({
                  id: tp.id,
                  name: tp.name,
                  type: 'topic',
                  discipline_id: tp.disciplineId || discId,
                });
                curTopicId = tp.parentId || null;
              }
            }

            if (discId) {
              const disc: any = await database.get('disciplines').find(discId).catch(() => null);
              if (disc) {
                if (disc.trackId) {
                  const track: any = await database.get('tracks').find(disc.trackId).catch(() => null);
                  if (track) path.push({ id: track.id, name: track.name, type: 'track' });
                }
                path.push({ id: disc.id, name: disc.name, type: 'discipline', discipline_id: disc.id });
              }
            }

            path.push(...topicChain);

            if (!cancelled && path.length > 0) {
              setDestMode('tracks');
              setDestPath(path);
              localStorage.removeItem('reino_import_draft_dest');
            }
          }
        } catch {
          localStorage.removeItem('reino_import_draft_dest');
        }
      })();
    }

    try {
      const savedBatch = localStorage.getItem('reino_last_import_batch');
      if (savedBatch) setLastImportBatch(JSON.parse(savedBatch));
    } catch {}

    return () => {
      cancelled = true;
    };
  }, []);

  // MÁGICA: FUNÇÃO DE SAÍDA SEGURA E DO ESCUDO PROTETOR
  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    if (onExit) onExit();
  }, [onExit]);

  // MÁGICA: FOTOGRAFIA INSTANTÂNEA DO SUB-MODAL (Estúdio de Prompts)
  const isPromptModalOpenRef = useRef(isPromptBuilderOpen);
  useEffect(() => {
    isPromptModalOpenRef.current = isPromptBuilderOpen;
  }, [isPromptBuilderOpen]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);

  // =========================================================================
  // MÁGICA: INTERCEPTA O GESTO DE VOLTAR DO ANDROID COM SUPORTE A SUBCAMADAS
  // =========================================================================
  useEffect(() => {
    // Ativa o escudo protetor do Dashboard
    document.body.classList.add('global-modal-open');

    const handleBackAction = () => {
      // Se o modal interno de Prompts estiver aberto, fecha apenas ele!
      if (isPromptModalOpenRef.current) {
        setIsPromptBuilderOpen(false);
      } else {
        // Se estiver na raiz do Importador, fecha o Importador e volta pro Dashboard
        handleSafeClose();
      }
    };

    // Ouvinte do Navegador (Web)
    const handlePopState = () => {
      handleBackAction();
    };
    window.addEventListener('popstate', handlePopState);

    // Ouvinte do Capacitor (Hardware Android)
    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
          handleBackAction();
        });
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [handleSafeClose]);

  // Nova função limpa, sem poluir o histórico
  const handleOpenPromptBuilder = () => {
    setIsPromptBuilderOpen(true);
  };

  // === CIRURGIA 1: Carregamento do Destino para Importação (Offline com Alfanumérico) ===
  useEffect(() => {
    async function loadDest() {
      setDestLoading(true);
      try {
        let mappedFolders: any[] = [];

        if (destMode === 'notebooks') {
          if (destPath.length === 0) {
            const data = await database.get('notebooks').query(Q.where('parent_id', null)).fetch();
            mappedFolders = data.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook' }));
          } else {
            const current = destPath[destPath.length - 1];
            const data = await database.get('notebooks').query(Q.where('parent_id', current.id)).fetch();
            mappedFolders = data.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook' }));
          }
        } else {
          if (destPath.length === 0) {
            const data = await database.get('tracks').query().fetch();
            mappedFolders = data.map((t: any) => ({ id: t.id, name: t.name, type: 'track' }));
          } else {
            const current = destPath[destPath.length - 1];
            if (current.type === 'track') {
              const data = await database.get('disciplines').query(Q.where('track_id', current.id)).fetch();
              mappedFolders = data.map((d: any) => ({ id: d.id, name: d.name, type: 'discipline', discipline_id: d.id }));
            } else if (current.type === 'discipline') {
              const data = await database.get('topics').query(Q.where('discipline_id', current.id), Q.where('parent_id', null)).fetch();
              mappedFolders = data.map((t: any) => ({ id: t.id, name: t.name, type: 'topic', discipline_id: current.id }));
            } else if (current.type === 'topic') {
              const data = await database.get('topics').query(Q.where('parent_id', current.id)).fetch();
              mappedFolders = data.map((t: any) => ({ id: t.id, name: t.name, type: 'topic', discipline_id: current.discipline_id }));
            }
          }
        }

        // === MÁGICA: Organização Alfanumérica Natural ===
        mappedFolders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
        
        setDestFolders(mappedFolders);

      } catch(err: any) { setStatus({tipo: 'error', msg: "Erro ao carregar pastas locais: " + err.message}); }
      setDestLoading(false);
    }
    loadDest();
  }, [destPath, destMode]);

  // === MOTOR DE GERAÇÃO DO PROMPT DINÂMICO ===
  const generatePrompt = () => {
    let p = `Atue como um examinador e especialista em concursos públicos e aprendizado de alto nível.\n\n`;

    if (pbOrigem === 'extrair_pdf') {
      p += `Estou enviando em anexo (ou colado na próxima mensagem) um material. Sua tarefa é EXTRAIR as informações deste documento e formatá-las.\n`;
      if (pbExtrairTodas) {
        p += `🚨 REGRAS DE ESCOPO E QUANTIDADE DE BUSCA:
        1. TEMA/ASSUNTO: Se um assunto ou tema específico foi mencionado no meu pedido ("${pbAssunto}"), varra o documento e extraia os itens EXCLUSIVAMENTE a partir (ou dentro) daquela seção correspondente ao tema. Se nenhum tema específico foi exigido, varra o conteúdo todo do documento livremente.
        2. QUANTIDADE ALVO: Extraia TODOS os itens correspondentes que existirem no documento (ou na seção do tema especificado). Não há limite máximo de quantidade, varra até o fim.
        3. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens que não estejam na base textual.\n`;
      } else {
        p += `🚨 REGRAS DE ESCOPO E QUANTIDADE DE BUSCA:
        1. TEMA/ASSUNTO: Se um assunto ou tema específico foi mencionado no meu pedido ("${pbAssunto}"), varra o documento e extraia os itens EXCLUSIVAMENTE a partir (ou dentro) daquela seção correspondente ao tema. Se nenhum tema específico foi exigido, varra o conteúdo todo do documento livremente.
        2. QUANTIDADE ALVO: A quantidade limite solicitada para esta extração é de até ${pbQuantidade} itens. Extraia somente até atingir essa quantidade (começando do início do documento ou da seção do tema especificado). Pare a extração imediatamente ao bater a meta.
        3. LIMITE REAL DO ARQUIVO: Se o documento (ou a seção do tema) tiver menos itens do que a meta solicitada, retorne APENAS os itens que existem na íntegra. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar questões para tentar atingir a meta.\n`;
      }
    } else if (pbOrigem === 'gerar_pdf') {
      p += `Estou enviando em anexo um material de estudo. Leia com máxima atenção. O conteúdo gerado deve ser embasado EXCLUSIVAMENTE neste material anexado, produzindo até ${pbQuantidade} itens.\n`;
    }

    if (pbTipo === 'mapa_mental') {
      p += `Crie ${pbQuantidade} mapa(s) mental(is) aprofundado(s) e muito bem estruturado(s) sobre o tema: ${pbAssunto || '[INSERIR TEMA]'}.\n`;
      if (pbBanca) p += `Foque na abordagem da banca ${pbBanca}.\n`;
    } else if (pbTipo === 'nota_estudo') {
      p += `Crie ${pbQuantidade} resumo(s) teórico(s) elegante(s), aprofundado(s) e estruturado(s) em formato de "Nota de Estudo" sobre o tema: ${pbAssunto || '[INSERIR TEMA]'}.\n`;
      p += `O conteúdo DEVE SER ENVIADO EM HTML limpo (<h2>, <h3>, <ul>, <li>, <strong>, <blockquote>).\n`;
      if (pbBanca) p += `Foque na abordagem da banca ${pbBanca}.\n`;
    } else if (pbTipo === 'qualquer') {
      p += `Extraia ${pbExtrairTodas && pbOrigem === 'extrair_pdf' ? 'TODOS os itens mistos' : `até ${pbQuantidade} itens mistos`} em seus formatos originais (Múltipla Escolha, Certo/Errado ou Flashcards) sobre o tema: ${pbAssunto || '[GERAL]'}.\n`;
      p += `REGRA / OBS VITAL.: APENAS SE O GABARITO FORNECIDO NÃO BATER COM A NUMERAÇÃO DAS QUESTÕES DO ARQUIVO ANALISE MINUCIOSAMENTE PARA VER SE DE REPENTE SÓ A NUMERAÇÃO QUE ESTÁ INCORRETA, E NESSE CASO, APENAS CORRIJA CONFORME O CERTO. EM ÚLTIMO CASO, SE ALÉM DE A NUMERAÇÃO ESTAR EQUIVOCADA, AS RESPOSTAS ESTIVEREM TOTALMENTE ERRADAS, AÍ PODE PESQUISAR EXTERNAMENTE PARA ENCONTRAR A RESPOSTA REAL DA QUESTÃO DADA PELA BANCA (E SEJA EXTREMAMENTE FIEL, SEM INVENTAR NADA E SEM ALUCINAR EM NADA).\n`;
      p += `OBS.: O CAMPO DE JUSTIFICATIVA É APENAS PARA OS COMENTÁRIOS DA QUESTÃO ENCONTRADOS. SE NÃO HOUVER COMENTÁRIO DA QUESTÃO BASTA DEIXAR COMO VAZIO "" ESSE CAMPO.\n`;
      p += `Para questões de Certo/Errado, é OBRIGATÓRIO incluir TODO o texto de comando e contexto que antecede a assertiva, removendo apenas a numeração.\n`;
    } else {
      const qType = pbTipo === 'certo_errado' ? 'do tipo CERTO ou ERRADO' : pbTipo === 'multipla_escolha' ? 'de múltipla escolha (com 5 alternativas: A, B, C, D, E)' : 'flashcards curtos e diretos (pergunta e resposta)';
      
      if (pbOrigem === 'extrair_pdf') {
        p += `Varra o material e extraia rigorosamente APENAS itens que já estejam no formato ${qType}.\n`;
        p += `REGRA / OBS VITAL.: APENAS SE O GABARITO FORNECIDO NÃO BATER COM A NUMERAÇÃO DAS QUESTÕES DO ARQUIVO ANALISE MINUCIOSAMENTE PARA VER SE DE REPENTE SÓ A NUMERAÇÃO QUE ESTÁ INCORRETA, E NESSE CASO, APENAS CORRIJA CONFORME O CERTO. EM ÚLTIMO CASO, SE ALÉM DE A NUMERAÇÃO ESTAR EQUIVOCADA, AS RESPOSTAS ESTIVEREM TOTALMENTE ERRADAS, AÍ PODE PESQUISAR EXTERNAMENTE PARA ENCONTRAR A RESPOSTA REAL DA QUESTÃO DADA PELA BANCA (E SEJA EXTREMAMENTE FIEL, SEM INVENTAR NADA E SEM ALUCINAR EM NADA).\n`;
        p += `OBS.: O CAMPO DE JUSTIFICATIVA É APENAS PARA OS COMENTÁRIOS DA QUESTÃO ENCONTRADOS. SE NÃO HOUVER COMENTÁRIO DA QUESTÃO BASTA DEIXAR COMO VAZIO "" ESSE CAMPO.\n`;
      } else {
        const ineditaText = (pbOrigem === 'tema_livre' && !pbIneditas) ? `reais de provas passadas (focando nos anos de ${pbAnos})` : 'INÉDITAS';
        p += `Crie ${pbQuantidade} ${pbTipo === 'flashcard' ? 'flashcards' : 'questões'} ${ineditaText} ${qType} sobre o tema: ${pbAssunto || '[INSERIR TEMA]'}.\n`;
      }
      
      if (pbBanca && pbTipo !== 'flashcard' && pbOrigem !== 'extrair_pdf') p += `Siga rigorosamente o estilo de cobrança, vocabulário e pegadinhas típicas da banca ${pbBanca}.\n`;
      if (pbDificuldade !== 'Qualquer' && pbOrigem !== 'extrair_pdf') p += `Nível de dificuldade exigido: ${pbDificuldade}.\n`;
      
      if (pbTipo === 'certo_errado') {
        p += `Nas questões de Certo/Errado, é OBRIGATÓRIO incluir TODO o texto de comando e contexto que antecede a assertiva (Ex: "Acerca da lei X, julgue o item. Assertiva..."), removendo apenas a numeração da questão.\n`;
      }
    }

    if (pbOrigem === 'tema_livre' && pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbTipo !== 'qualquer') {
      if (pbFoco === 'Lei Seca') p += `\nFoque na "Letra da Lei" (Lei Seca), explorando prazos, exceções e trocas de palavras clássicas de bancas.\n`;
      if (pbFoco === 'Jurisprudência') p += `\nFoque na jurisprudência predominante e nas súmulas dos tribunais superiores (STF/STJ) sobre o tema.\n`;
      if (pbFoco === 'Casos Práticos') p += `\nCrie as questões utilizando Situações Hipotéticas (Casos Práticos) para que o candidato aplique a teoria no caso concreto.\n`;
    }

    // === MÁGICA: REFORÇO DA REGRA DE IMAGENS PARA O FORMATO JSON ===
    if (pbOrigem === 'extrair_pdf') {
      p += `\nREGRA DE IMAGENS E GRÁFICOS: Se no material original a questão exigir análise de uma imagem, tirinha, tabela ou gráfico que você não consegue ler, NÃO tente adivinhar. Insira EXATAMENTE a tag [IMAGEM_PENDENTE] no meio do texto (enunciado, alternativa ou justificativa) onde a imagem deveria estar, preservando o resto da estrutura JSON intacta.\n`;
    }

    if (pbTipo !== 'flashcard' && pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo') {
      p += `\nREGRA DE FORMATAÇÃO DE ENUNCIADOS COM ITENS: Sempre que uma questão apresentar assertivas ou itens enumerados (ex: I., II., III., IV., V., ou itens de ( ) V/F), insira obrigatoriamente uma quebra de linha (\\n) antes de cada item e outra quebra de linha (\\n\\n) antes da frase de comando final (ex: "Assinale a alternativa correta."). Nunca misture itens romanos no meio de um parágrafo corrido.\n`;
    }

    p += `\nRegra vital: Retorne EXCLUSIVAMENTE um bloco de código em formato JSON, sem nenhum texto antes ou depois, sem introduções ou explicações. O JSON deve seguir estritamente esta estrutura e nomes de chaves:\n\n`;

    if (pbTipo === 'qualquer') {
      p += `\`\`\`json\n{\n  "tipo_importacao": "extracao_mista",\n  "dados": [\n    {\n      "formato": "multipla_escolha",\n      "enunciado": "Texto da questão...",\n      "alternativas": ["A) ...", "B) ...", "C) ...", "D) ...", "E) ..."],\n      "gabarito": "C",\n      "justificativa": "Comentário"\n    },\n    {\n      "formato": "certo_errado",\n      "enunciado": "Comando Completo + Assertiva...",\n      "resposta": "Certo",\n      "justificativa": "Comentário"\n    },\n    {\n      "formato": "flashcard",\n      "frente": "Pergunta",\n      "verso": "Resposta"\n    }\n  ]\n}\n\`\`\``;
    } else if (pbTipo === 'certo_errado') {
      p += `\`\`\`json\n{\n  "tipo_importacao": "certo_errado",\n  "dados": [\n    {\n      "pergunta": "Comando Completo + Texto da afirmativa aqui.",\n      "resposta": "Certo",\n      "justificativa": "Breve comentário com o embasamento legal ou teórico."\n    }\n  ]\n}\n\`\`\``;
    } else if (pbTipo === 'multipla_escolha') {
      p += `\`\`\`json\n{\n  "tipo_importacao": "multipla_escolha",\n  "dados": [\n    {\n      "enunciado": "Texto da questão",\n      "alternativas": ["A) ...", "B) ...", "C) ...", "D) ...", "E) ..."],\n      "gabarito": "C",\n      "justificativa": "Comentário com o embasamento"\n    }\n  ]\n}\n\`\`\``;
    } else if (pbTipo === 'flashcard') {
      p += `\`\`\`json\n{\n  "tipo_importacao": "flashcard",\n  "dados": [\n    {\n      "frente": "Pergunta ou termo central",\n      "verso": "Resposta ou definição concisa"\n    }\n  ]\n}\n\`\`\``;
    } else if (pbTipo === 'mapa_mental') {
      p += `\`\`\`json\n{\n  "tipo_importacao": "mapa_mental",\n  "dados": [\n    {\n      "tema_central": "Nome do Tema Principal",\n      "ramos": [\n        {\n          "topico": "Nome do Subtópico principal",\n          "detalhes": ["Informação 1", "Informação 2", "Informação 3"]\n        }\n      ]\n    }\n  ]\n}\n\`\`\``;
    } else if (pbTipo === 'nota_estudo') {
      p += `\`\`\`json\n{\n  "tipo_importacao": "nota_estudo",\n  "dados": [\n    {\n      "titulo": "Título do Resumo",\n      "html": "<h2>Introdução</h2><p>Texto do resumo aqui...</p><h3>Subtópico</h3><ul><li>Ponto 1</li></ul><blockquote>Citação de lei ou jurisprudência</blockquote>"\n    }\n  ]\n}\n\`\`\``;
    }
    return p;
  };

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(generatePrompt());
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  // =========================================================================
  // MOTOR CENTRAL DE INJEÇÃO (Usado pelo NOB e pela Cola Manual)
  // =========================================================================
  const executeInjection = async (jsonString: string) => {
    let targetDisciplineId = null;
    let targetTopicId = null;
    let targetNotebookId = null;

    if (destMode === 'tracks') {
      const disciplineNode = destPath.find(p => p.type === 'discipline');
      const topicNode = destPath.length > 0 && destPath[destPath.length - 1].type === 'topic' ? destPath[destPath.length - 1] : null;
      targetDisciplineId = disciplineNode ? disciplineNode.id : null;
      targetTopicId = topicNode ? topicNode.id : null;

      if (!targetDisciplineId) throw new Error('Navegue e entre em uma Disciplina na "Base de Destino" antes de gerar ou importar.');
    } else {
      const notebookNode = destPath.length > 0 ? destPath[destPath.length - 1] : null;
      targetNotebookId = notebookNode ? notebookNode.id : null;

      if (!targetNotebookId) throw new Error('Navegue e entre em um Caderno na "Base de Destino" antes de gerar ou importar.');
    }

    let objetoJson;
    try {
      objetoJson = JSON.parse(jsonString);
    } catch (erro) {
      throw new Error('Erro de Sintaxe: O texto colado não é um formato JSON válido. Peça para a IA gerar sem formatação extra.');
    }

    if (!objetoJson.tipo_importacao || !objetoJson.dados) {
      throw new Error('Estrutura Inválida: O JSON precisa ter as chaves "tipo_importacao" e "dados".');
    }

    const tipo = objetoJson.tipo_importacao;
    let arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
    let payloadParaSalvar: any[] = [];

    if (tipo === 'flashcard') {
      payloadParaSalvar = arrayDados.map((item: any) => ({
        discipline_id: targetDisciplineId, topic_id: targetTopicId, type: 'flashcard',
        content: JSON.stringify({ type: 'flashcard', front: item.frente, back: item.verso }),
        metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
      }));
    } else if (tipo === 'certo_errado') {
      payloadParaSalvar = arrayDados.map((item: any) => ({
        discipline_id: targetDisciplineId, topic_id: targetTopicId, type: 'true_false',
        content: JSON.stringify({ prompt: item.pergunta, options: [ { id: 'C', text: 'Certo' }, { id: 'E', text: 'Errado' } ], correct_answer: [item.resposta.toUpperCase().startsWith('C') ? 'C' : 'E'], explanation: item.justificativa || '' }),
        metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
      }));
    } else if (tipo === 'multipla_escolha') {
      payloadParaSalvar = arrayDados.map((item: any) => {
        const opcoesMapeadas = item.alternativas.map((alt: string) => ({ id: alt.charAt(0).toUpperCase(), text: alt.substring(3).trim() }));
        return {
          discipline_id: targetDisciplineId, topic_id: targetTopicId, type: 'multiple_choice',
          content: JSON.stringify({ prompt: item.enunciado, options: opcoesMapeadas, correct_answer: [item.gabarito.toUpperCase()], explanation: item.justificativa || '' }),
          metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
        };
      });
    } else if (tipo === 'mapa_mental') {
      payloadParaSalvar = arrayDados.map((item: any) => {
        const { nodes, edges } = convertMindMapJsonToNodes(item.tema_central, item.ramos);
        return {
          discipline_id: targetDisciplineId, topic_id: targetTopicId, name: item.tema_central, type: 'mindmap',
          content: JSON.stringify({ prompt: item.tema_central, nodes: nodes, edges: edges, edgeStyle: 'smoothstep' }),
          metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
        };
      });
    } else if (tipo === 'nota_estudo') {
      payloadParaSalvar = arrayDados.map((item: any) => {
        return {
          discipline_id: targetDisciplineId, topic_id: targetTopicId, name: item.titulo, type: 'note',
          content: JSON.stringify({ title: item.titulo, rawText: item.html }),
          metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
        };
      });
    } else if (tipo === 'extracao_mista') {
      payloadParaSalvar = arrayDados.map((item: any) => {
         if (item.formato === 'multipla_escolha') {
            const opcoesMapeadas = (item.alternativas || []).map((alt: string) => {
              const match = alt.match(/^([A-Ea-e])[\)\-\.]?\s*(.*)/);
              if (match) return { id: match[1].toUpperCase(), text: match[2].trim() };
              return { id: alt.charAt(0).toUpperCase(), text: alt.substring(3).trim() || alt };
            });
            return {
              discipline_id: targetDisciplineId, topic_id: targetTopicId, type: 'multiple_choice',
              content: JSON.stringify({ prompt: item.enunciado, options: opcoesMapeadas, correct_answer: [(item.gabarito || 'A').toUpperCase().charAt(0)], explanation: item.justificativa || '' }),
              metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
            };
         } else if (item.formato === 'flashcard') {
            return {
              discipline_id: targetDisciplineId, topic_id: targetTopicId, type: 'flashcard',
              content: JSON.stringify({ type: 'flashcard', front: item.frente || item.enunciado, back: item.verso || item.resposta }),
              metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
            };
         } else {
            return {
              discipline_id: targetDisciplineId, topic_id: targetTopicId, type: 'true_false',
              content: JSON.stringify({ prompt: item.enunciado || item.pergunta, options: [ { id: 'C', text: 'Certo' }, { id: 'E', text: 'Errado' } ], correct_answer: [(item.resposta || 'C').toUpperCase().startsWith('C') ? 'C' : 'E'], explanation: item.justificativa || '' }),
              metadata: JSON.stringify({ source: 'Importação IA', imported_at: new Date().toISOString() })
            };
         }
      });  
    } else {
      throw new Error(`Tipo de importação "${tipo}" desconhecido pelo sistema.`);
    }

    const insertedIds: string[] = [];
    const insertedNotebookItemIds: string[] = [];
    await database.write(async () => {
      for (const p of payloadParaSalvar) {
         const record = await database.get('questions').create((q: any) => {
           q.disciplineId = p.discipline_id; q.topicId = p.topic_id; q.type = p.type;
           if (p.name) q.name = p.name;
           q.content = p.content; q.metadata = p.metadata;
         });
         insertedIds.push(record.id);
      }
      if (destMode === 'notebooks' && targetNotebookId && insertedIds.length > 0) {
        for (const id of insertedIds) {
          const niRecord = await database.get('notebook_items').create((ni: any) => {
            ni.notebookId = targetNotebookId; ni.itemId = id;
          });
          insertedNotebookItemIds.push(niRecord.id);
        }
      }
    });

    // Salva o lote para permitir desfazer com 1 clique
    if (insertedIds.length > 0) {
      const destLabel = destPath.length > 0 ? destPath[destPath.length - 1].name : 'Pasta selecionada';
      const batch = {
        questionIds: insertedIds,
        notebookItemIds: insertedNotebookItemIds,
        count: insertedIds.length,
        destLabel,
        timestamp: Date.now()
      };
      setLastImportBatch(batch);
      try { localStorage.setItem('reino_last_import_batch', JSON.stringify(batch)); } catch {}
    }

    return insertedIds.length;
  };

  // === O GATILHO DIRETO DO NOB ===
  const handleGenerateWithNOB = async () => {
    if (destPath.length === 0) {
      alert("Atenção: Selecione a Base de Destino (Disciplina ou Caderno) na tela principal antes de gerar!"); return;
    }
    if ((pbOrigem === 'extrair_pdf' || pbOrigem === 'gerar_pdf') && attachments.length === 0) {
      alert("Atenção: Você selecionou uma opção que requer PDF, mas não anexou nenhum arquivo no clipe."); return;
    }

    setIsGeneratingNOB(true);
    try {
      let finalPrompt = generatePrompt();
      if (attachments.length > 0) {
         const fileNames = attachments.map(a => a.name).join(', ');
         finalPrompt += `\n\n[O usuário anexou os seguintes arquivos para análise: ${fileNames}. Analise-os e extraia/gere o conteúdo solicitado.]`;
      }

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', text: finalPrompt }], contextName: 'Importador em Massa', provider: selectedProvider, files: attachments })
      });

      const rawText = await response.text();
      let data;
      try { data = JSON.parse(rawText); } catch (e) { throw new Error("A IA falhou ao processar a requisição ou o arquivo era muito pesado."); }
      if (!data.success) throw new Error(data.error);

      let jsonExtracted = data.text.replace(/```json/g, '').replace(/```/g, '').trim();

      // === MÁGICA: INTERCEPTADOR LOCAL (Joga pra caixa de texto em vez do banco) ===
      if (jsonExtracted.includes('[IMAGEM_PENDENTE]')) {
         setJsonText(jsonExtracted); // Joga o JSON na caixa
         setIsPromptBuilderOpen(false); // Fecha o Estúdio
         setAttachments([]); // Limpa a memória
         setStatus({ tipo: 'success', msg: `📸 Imagens Detectadas! Insira as imagens no código abaixo antes de concluir.` });
         return; // 🛑 ABORTA a injeção cega no banco de dados!
      }

      const count = await executeInjection(jsonExtracted);

      setStatus({ tipo: 'success', msg: `✅ Fantástico! O NOB fabricou e injetou ${count} itens na sua pasta de destino.` });
      setIsPromptBuilderOpen(false); 
      setAttachments([]); 
      setJsonText("");

    } catch (err: any) { alert(`⚠️ Falha na Geração: ${err.message}`); } 
    finally { setIsGeneratingNOB(false); }
  };

  // === MÁGICA DA IMAGEM: Upload e Substituição no JSON ===
  const handleCropConfirm = async (base64Webp: string) => {
    setEditingImage(null); // Fecha o modal imediatamente
    setStatus({ tipo: 'idle', msg: 'Enviando imagem para a nuvem...' });
    
    try {
      const isNative =
        typeof window !== 'undefined' &&
        Boolean((window as any).Capacitor?.isNativePlatform?.());
      const apiUrl = isNative
        ? (process.env.NEXT_PUBLIC_API_URL || 'https://rei-study-app.vercel.app')
        : '';
      const response = await fetch(`${apiUrl}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Webp })
      });
      const data = await response.json();
      
      if (data.success) {
        // MÁGICA 1: Margens perfeitamente simétricas controladas apenas via CSS (sem <br> duplos)
        const imgHtml = `<img src='${data.url}' alt='Imagem anexada' style='max-width: 100%; border-radius: 8px; margin: 1.5rem auto; display: block;' />`;
        
        // MÁGICA 2: A função () => imgHtml garante que o JavaScript injete o texto exato, sem bugar o resto do arquivo!
        setJsonText(prev => prev.replace(/\[IMAGEM_PENDENTE\]/, () => imgHtml));
        
        setStatus({ tipo: 'success', msg: 'Imagem processada e injetada com sucesso no código JSON!' });
      } else {
        setStatus({ tipo: 'error', msg: 'Erro ao enviar imagem: ' + data.error });
      }
    } catch (error) {
      setStatus({ tipo: 'error', msg: 'Falha na conexão ao enviar a imagem.' });
    }
  };

  const handlePasteImage = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (pendingCount > 0) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          e.preventDefault(); // Bloqueia a colagem bruta do Windows/Mac
          const blob = items[i].getAsFile();
          if (blob) {
            const reader = new FileReader();
            reader.onload = (event) => setEditingImage(event.target?.result as string);
            reader.readAsDataURL(blob);
          }
          return;
        }
      }
    }
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => setEditingImage(event.target?.result as string);
    reader.readAsDataURL(file);
    if (e.target) e.target.value = '';
  };

  // === IMPORTAÇÃO MANUAL CLÁSSICA ===
  const handleImport = async () => {
    if (!jsonText.trim()) { setStatus({ tipo: 'error', msg: 'Cole o código JSON gerado pela IA antes de continuar.' }); return; }
    setLoading(true);
    try {
      const count = await executeInjection(jsonText);
      setStatus({ tipo: 'success', msg: `Sucesso! ${count} itens foram injetados na sua base local.` });
      setJsonText(""); 
    } catch (erro: any) { setStatus({ tipo: 'error', msg: erro.message }); } 
    finally { setLoading(false); }
  };

  // === DESFAZER ÚLTIMA IMPORTAÇÃO (OFFLINE + SYNC) ===
  const handleUndoLastImport = async () => {
    if (!lastImportBatch) return;
    const confirmed = window.confirm(
      `Deseja remover os ${lastImportBatch.count} itens da última importação em "${lastImportBatch.destLabel}"?`
    );
    if (!confirmed) return;

    setIsUndoing(true);
    try {
      let removedCount = 0;
      await database.write(async () => {
        for (const niId of lastImportBatch.notebookItemIds || []) {
          try {
            const ni = await database.get('notebook_items').find(niId);
            await ni.markAsDeleted();
          } catch {}
        }
        for (const qId of lastImportBatch.questionIds || []) {
          try {
            const q = await database.get('questions').find(qId);
            await q.markAsDeleted();
            removedCount++;
          } catch {}
        }
      });

      localStorage.removeItem('reino_last_import_batch');
      setLastImportBatch(null);
      setStatus({
        tipo: 'success',
        msg: `Importação desfeita! ${removedCount} ${removedCount === 1 ? 'item removido' : 'itens removidos'} com sucesso.`
      });
    } catch (err: any) {
      setStatus({ tipo: 'error', msg: 'Erro ao desfazer importação: ' + err.message });
    } finally {
      setIsUndoing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[99999] flex flex-col h-[100dvh] w-screen bg-fundo text-texto font-sans overflow-hidden animate-in fade-in zoom-in-95 duration-200 transition-colors">

      {/* PORTAL DO EDITOR DE IMAGENS */}
      {editingImage && (
        <ImageEditorModal imageUrl={editingImage} theme={theme} onClose={() => setEditingImage(null)} onConfirm={handleCropConfirm} />
      )}

      <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileSelect} accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv" />
      
      {/* HEADER ELEVADO COM DEGRADÊ */}
      <header className={`rk-page-header flex justify-between items-center p-3.5 md:p-5 border-b z-10 shadow-sm shrink-0 relative transition-colors duration-300 ${isLight ? 'bg-gradient-to-r from-sky-100/80 to-transparent border-sky-200/60' : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent border-borda'}`}>
        <div className="flex-1 flex justify-start z-20">
          <button 
            type="button"
            onClick={() => isPromptBuilderOpen ? setIsPromptBuilderOpen(false) : handleSafeClose()} 
            className={`rk-pl-back-btn flex items-center justify-center w-9 h-9 md:w-10 md:h-10 rounded-xl transition-all cursor-pointer border ${isLight ? 'text-opaco hover:text-texto bg-white/80 hover:bg-white border-borda shadow-sm' : 'text-opaco hover:text-texto bg-hover hover:bg-borda border-white/10'}`}
            title="Voltar"
            aria-label="Voltar"
          >
            <ArrowLeft size={19} />
          </button>
        </div>
        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          <div className={`rk-pl-brand-icon w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors ${isLight ? 'bg-white border border-borda shadow-sm text-sky-600' : 'bg-[#00a8e1]/10 text-[#00a8e1]'}`}>
            <Code2 size={18} className="md:w-5 md:h-5" />
          </div>
          <span className="rk-pl-title text-texto font-black text-sm md:text-xl tracking-wider uppercase transition-colors hidden sm:block">IMPORTAÇÃO INTELIGENTE (IA)</span>
          <span className="rk-pl-title text-texto font-black text-sm tracking-wider uppercase transition-colors sm:hidden">IMPORTAR (IA)</span>
        </div>
        <div className="flex-1 flex justify-end z-20">
          <button 
            type="button"
            onClick={() => setIsPromptBuilderOpen(!isPromptBuilderOpen)}
            className={`rk-btn-primary rk-gm-btn-primary flex items-center justify-center md:gap-2 w-9 h-9 md:w-auto md:h-10 md:px-4 rounded-xl transition-all font-bold text-xs md:text-sm cursor-pointer shadow-sm ${
              isPromptBuilderOpen 
                ? (isLight ? 'bg-fundo text-opaco hover:text-texto border border-borda' : 'bg-white/5 text-[#8197a4] hover:text-white border border-white/10')
                : (isLight ? 'bg-sky-600 text-white hover:bg-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1] border border-[#00a8e1]/30 hover:bg-[#00a8e1] hover:text-white shadow-[0_0_15px_rgba(0,168,225,0.2)]')
            }`}
            title={isPromptBuilderOpen ? "Voltar à Importação" : "Estúdio de Prompts"}
          >
            {isPromptBuilderOpen ? (
              <><ArrowLeft size={18} className="md:w-[16px] md:h-[16px]" /> <span className="hidden md:inline">Voltar à Importação</span></>
            ) : (
              <><Wand2 size={18} className="md:w-[16px] md:h-[16px]" /> <span className="hidden md:inline">Estúdio de Prompts</span></>
            )}
          </button>
        </div>
      </header>

      <main className="rk-page rk-gm-scroll flex-1 overflow-y-auto p-4 md:p-10 flex justify-center relative bg-fundo transition-colors">
        <div className="w-full max-w-[900px] flex flex-col gap-6 md:gap-8 pb-20">
          
          {/* BLOCO DE IMPORTAÇÃO (Oculto no Desktop se o Prompt estiver aberto) */}
          <div className={`rk-card bg-superficie p-5 md:p-8 rounded-2xl md:rounded-3xl border border-borda shadow-md flex-col transition-colors ${isPromptBuilderOpen ? 'flex md:hidden' : 'flex'}`}>
            <h2 className="text-xl md:text-2xl font-black mb-4 md:mb-6 flex items-center gap-3 text-texto">
              <Database className={isLight ? 'text-sky-600' : 'text-[#00a8e1]'} /> Base de Destino
            </h2>

            {/* SELETOR DE PASTA E MODO */}
            <div className="rk-im-dest-box mb-6 p-4 md:p-5 rounded-2xl border transition-colors shadow-sm bg-fundo border-borda">
              
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                <label className="rk-st-kicker text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider block">1. Selecione o Destino</label>
                
                {/* TOGGLE MODO: Trilhas ou Cadernos */}
                <div className={`rk-sc-seg-wrap flex p-1 rounded-xl gap-1 border transition-colors ${isLight ? 'bg-superficie border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                   <button 
                     type="button"
                     data-active={destMode === 'tracks' ? 'true' : 'false'}
                     data-tone="sky"
                     onClick={() => { setDestMode('tracks'); setDestPath([]); }} 
                     className={`rk-sc-seg-btn flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${destMode === 'tracks' ? (isLight ? 'bg-sky-600 text-white shadow-sm' : 'bg-[#00a8e1] text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'}`}
                   >
                     <Crown size={14} /> Trilhas
                   </button>
                   <button 
                     type="button"
                     data-active={destMode === 'notebooks' ? 'true' : 'false'}
                     data-tone="purple"
                     onClick={() => { setDestMode('notebooks'); setDestPath([]); }} 
                     className={`rk-sc-seg-btn flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${destMode === 'notebooks' ? (isLight ? 'bg-purple-600 text-white shadow-sm' : 'bg-purple-500 text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'}`}
                   >
                     <BookOpen size={14} /> Cadernos
                   </button>
                </div>
              </div>

              <div className="rk-pl-breadcrumb rk-hide-scroll flex gap-2 bg-superficie border border-borda p-3 rounded-xl overflow-x-auto mb-3 items-center shrink-0 transition-colors">
                 <button type="button" onClick={() => setDestPath([])} className={`p-1 rounded transition text-opaco cursor-pointer ${isLight ? 'hover:bg-sky-100 hover:text-sky-600' : 'hover:bg-white/10 hover:text-[#00a8e1]'}`}>
                   {destMode === 'tracks' ? <Crown size={18}/> : <BookOpen size={18}/>}
                 </button>
                 {destPath.map((p, i) => (
                    <React.Fragment key={p.id}>
                      <ChevronRight size={18} className="text-opaco shrink-0" />
                      <button type="button" onClick={() => setDestPath(destPath.slice(0, i+1))} className={`whitespace-nowrap text-sm font-bold text-texto transition cursor-pointer ${isLight ? 'hover:text-sky-600' : 'hover:text-[#00a8e1]'}`}>{p.name}</button>
                    </React.Fragment>
                 ))}
              </div>

              <div className="rk-im-folder-list rk-gm-scroll h-[140px] md:h-[200px] overflow-y-auto bg-superficie rounded-xl border border-borda p-2 relative transition-colors shadow-inner">
                 {destLoading ? (
                   <div className="absolute inset-0 flex items-center justify-center"><Loader2 className={`animate-spin ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} size={24} /></div>
                 ) : (
                    destFolders.length === 0 ? <p className="text-center mt-10 text-opaco text-xs md:text-sm">Pronto! Os dados serão salvos neste nível.</p> :
                    destFolders.map(f => (
                       <button key={f.id} onClick={() => setDestPath([...destPath, f])} className={`w-full text-left p-2.5 rounded-lg flex items-center justify-between group transition-colors cursor-pointer border-b border-borda last:border-0 ${isLight ? 'hover:bg-sky-50' : 'hover:bg-[#00a8e1]/10'}`}>
                          <div className="flex items-center gap-3">
                            {f.type === 'track' ? <Crown size={16} className={isLight ? 'text-sky-600' : 'text-[#00a8e1]'}/> : f.type === 'notebook' ? <BookOpen size={16} className={isLight ? 'text-purple-500' : 'text-purple-400'}/> : f.type === 'discipline' ? <Folder size={16} className={isLight ? 'text-sky-500' : 'text-[#00a8e1]/80'}/> : <FolderOpen size={16} className="text-opaco"/>}
                            <span className={`font-bold text-xs md:text-sm text-texto transition-colors line-clamp-1 ${isLight ? 'group-hover:text-sky-600' : 'group-hover:text-[#00a8e1]'}`}>{f.name}</span>
                          </div>
                          <ChevronRight size={16} className={`text-opaco transition-colors ${isLight ? 'group-hover:text-sky-600' : 'group-hover:text-[#00a8e1]'}`} />
                       </button>
                    ))
                 )}
              </div>
            </div>

            {/* O RADAR DE IMAGENS PENDENTES */}
            {pendingCount > 0 && (
              <div className={`mb-6 border p-4 md:p-5 rounded-2xl flex flex-col gap-3 shadow-md animate-in zoom-in-95 transition-colors ${isLight ? 'bg-amber-50 border-amber-300' : 'bg-yellow-500/10 border-yellow-500/30'}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isLight ? 'bg-amber-200 text-amber-700' : 'bg-yellow-500/20 text-yellow-500'}`}>
                    <ImageIcon size={20} />
                  </div>
                  <div>
                    <h3 className={`font-black text-sm md:text-base ${isLight ? 'text-amber-700' : 'text-yellow-500'}`}>{pendingCount} {pendingCount === 1 ? 'Imagem Pendente Detectada' : 'Imagens Pendentes Detectadas'}</h3>
                    <p className={`text-xs md:text-sm mt-0.5 ${isLight ? 'text-amber-700/80' : 'text-yellow-500/80'}`}>O NOB deixou espaços para imagens. Dê <strong>CTRL+V</strong> na caixa abaixo para colar a próxima imagem.</p>
                  </div>
                </div>

                {/* NOVO: CAIXA DE CONTEXTO (PRÉVIA DO PLAYER) */}
                {previewItem ? (
                  <div className={`mt-2 p-4 md:p-5 rounded-2xl border shadow-md transition-colors ${isLight ? 'bg-white border-amber-300' : 'bg-superficie border-yellow-500/30'}`}>
                    <div className="flex items-center gap-2 mb-4 border-b pb-3 border-borda/50">
                       <span className={`px-2 py-1 rounded font-bold text-[9px] md:text-[10px] uppercase tracking-wider ${isLight ? 'bg-sky-50 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]'}`}>Prévia da Questão</span>
                       <span className={`text-[10px] md:text-xs font-bold ${isLight ? 'text-amber-700/70' : 'text-yellow-500/70'}`}>Veja onde a imagem se encaixa na prova:</span>
                    </div>

                    <div 
                      className="text-[15px] md:text-[16px] font-normal leading-[1.75] tracking-[0.01em] question-content mb-4" 
                      dangerouslySetInnerHTML={{ 
                        __html: formatQuestionPrompt(
                          (previewItem.enunciado || previewItem.pergunta || previewItem.frente || '')
                            .replace(/\n/g, '<br/>')
                            .replace(/\[IMAGEM_PENDENTE\]/g, `<span style="display:inline-block; padding: 2px 8px; margin: 0 4px; border-radius: 6px; background: rgba(234, 179, 8, 0.15); color: #ca8a04; border: 1px dashed rgba(234, 179, 8, 0.6); font-size: 11px; font-weight: 800; animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;">📸 INSIRA A IMAGEM AQUI</span>`)
                        )
                      }} 
                    />

                    {previewItem.alternativas && (
                      <div className="flex flex-col gap-2">
                        {previewItem.alternativas.map((alt: string, i: number) => (
                          <div 
                            key={i} 
                            className={`p-3 rounded-xl border text-xs md:text-sm font-medium ${isLight ? 'bg-fundo border-borda text-texto' : 'bg-[#0f171e] border-white/5 text-[#8197a4]'}`} 
                            dangerouslySetInnerHTML={{ 
                              __html: alt.replace(/\[IMAGEM_PENDENTE\]/g, `<span style="display:inline-block; padding: 2px 8px; margin: 0 4px; border-radius: 6px; background: rgba(234, 179, 8, 0.15); color: #ca8a04; border: 1px dashed rgba(234, 179, 8, 0.6); font-size: 11px; font-weight: 800; animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;">📸 INSIRA A IMAGEM AQUI</span>`) 
                            }} 
                          />
                        ))}
                      </div>
                    )}

                    {previewItem.formato === 'flashcard' && previewItem.verso && (
                      <div 
                        className={`mt-3 p-4 rounded-xl border text-xs md:text-sm font-bold ${isLight ? 'bg-orange-50 border-orange-200 text-orange-800' : 'bg-orange-500/10 border-orange-500/20 text-orange-200'}`} 
                        dangerouslySetInnerHTML={{ 
                          __html: previewItem.verso.replace(/\[IMAGEM_PENDENTE\]/g, `<span style="display:inline-block; padding: 2px 8px; margin: 0 4px; border-radius: 6px; background: rgba(234, 179, 8, 0.15); color: #ca8a04; border: 1px dashed rgba(234, 179, 8, 0.6); font-size: 11px; font-weight: 800; animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;">📸 INSIRA A IMAGEM AQUI</span>`) 
                        }} 
                      />
                    )}
                  </div>
                ) : (
                  <div className={`mt-1 p-3 rounded-xl border text-xs md:text-sm font-mono shadow-inner transition-colors ${isLight ? 'bg-white/60 border-amber-200 text-amber-900' : 'bg-black/20 border-yellow-500/20 text-yellow-500/90'}`}>
                    <strong className="block mb-1 text-[10px] md:text-xs uppercase tracking-widest opacity-80">Conteúdo da Questão:</strong>
                    "... {imageContext} ..."
                  </div>
                )}

                <div className="flex justify-end mt-2">
                   <button onClick={() => uploadFileInputRef.current?.click()} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm ${isLight ? 'bg-white border border-amber-300 text-amber-700 hover:bg-amber-100' : 'bg-fundo border border-yellow-500/30 text-yellow-500 hover:bg-yellow-500/10'}`}>
                     <UploadCloud size={16} /> Subir Imagem do PC
                   </button>
                   <input type="file" accept="image/*" ref={uploadFileInputRef} className="hidden" onChange={handleUploadImage} />
                </div>
              </div>
            )}

            {/* CAIXA DE CÓDIGO */}
            <div className="flex flex-col flex-1">
              <label className="text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider block mb-2 flex justify-between">
                <span>2. Cole o Código JSON</span>
              </label>
              <textarea 
                value={jsonText} 
                onChange={(e) => setJsonText(e.target.value)} 
                onPaste={handlePasteImage}
                placeholder='Cole o bloco de código [ { ... } ] aqui...'
                className={`rk-im-code-area rk-gm-scroll w-full h-[200px] md:h-[300px] bg-fundo border border-borda rounded-2xl p-4 md:p-5 text-xs md:text-sm font-mono whitespace-pre focus:outline-none shadow-inner transition-colors ${pendingCount > 0 ? (isLight ? 'ring-2 ring-amber-400 border-amber-400' : 'ring-2 ring-yellow-500 border-yellow-500') : (isLight ? 'text-emerald-700 placeholder:text-emerald-700/60 focus:border-sky-500' : 'text-[#a6e22e] placeholder:text-[#a6e22e]/60 focus:border-[#00a8e1]')}`}
              />
            </div>

            {/* MENSAGENS DE STATUS */}
            {status.tipo === 'error' && (
              <div className={`mt-4 border p-4 rounded-xl flex items-center gap-3 text-xs md:text-sm font-medium animate-in fade-in transition-colors ${isLight ? 'bg-red-50 border-red-200 text-red-600' : 'bg-red-500/10 border-red-500/20 text-red-400'}`}>
                <AlertTriangle className="shrink-0" size={20} /> {status.msg}
              </div>
            )}
            {status.tipo === 'success' && (
              <div className={`mt-4 border p-4 rounded-xl flex items-center gap-3 text-xs md:text-sm font-medium animate-in fade-in transition-colors ${isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-green-500/10 border-green-500/20 text-green-400'}`}>
                <CheckCircle2 className="shrink-0" size={20} /> {status.msg}
              </div>
            )}

            {/* BARRA DE DESFAZER ÚLTIMA IMPORTAÇÃO */}
            {lastImportBatch && (
              <div className={`mt-4 border p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in transition-colors ${isLight ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-amber-500/10 border-amber-500/20 text-amber-200'}`}>
                <div className="text-xs md:text-sm">
                  <strong className="block">Última importação: {lastImportBatch.count} {lastImportBatch.count === 1 ? 'item' : 'itens'}</strong>
                  <span className="opacity-80">Destino: {lastImportBatch.destLabel}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={handleUndoLastImport}
                    disabled={isUndoing}
                    className={`rk-st-btn-danger px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${isLight ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500 hover:text-white'}`}
                  >
                    {isUndoing ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                    {isUndoing ? 'Removendo...' : 'Desfazer Importação'}
                  </button>
                  <button
                    onClick={() => {
                      localStorage.removeItem('reino_last_import_batch');
                      setLastImportBatch(null);
                    }}
                    title="Dispensar aviso"
                    className="p-2 rounded-lg opacity-60 hover:opacity-100 transition cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            )}

            {/* BOTÃO DE AÇÃO */}
            <div className="mt-6 md:mt-8 flex justify-end shrink-0 border-t border-borda pt-6 transition-colors">
              <button 
                onClick={handleImport} 
                disabled={loading}
                className={`rk-btn-primary rk-gm-btn-primary w-full md:w-auto justify-center px-6 md:px-8 py-3.5 text-white font-bold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_0_20px_rgba(0,168,225,0.4)]'}`}
              >
                {loading ? <><Loader2 className="animate-spin" size={18} /> Processando Banco...</> : "Concluir e Importar"}
              </button>
            </div>

          </div>

            {/* ============================================================== */}
          {/* PROMPT BUILDER DESKTOP (Aparece exatamente no lugar da base)   */}
          {/* ============================================================== */}
          {isPromptBuilderOpen && (
         <div className="rk-card hidden md:flex bg-superficie p-8 rounded-3xl border border-borda shadow-md flex-col transition-colors animate-in fade-in slide-in-from-bottom-4">
              <h2 className="text-2xl font-black mb-6 flex items-center justify-between text-texto border-b border-borda pb-5">
                <span className="flex items-center gap-3"><Wand2 className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} /> Estúdio de Prompts</span>
                <select value={selectedProvider} onChange={(e) => setSelectedProvider(e.target.value as any)} className="rk-gm-input bg-fundo border border-borda rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none cursor-pointer text-texto">
                   <option value="gemini">Gemini Flash (Padrão)</option>
                   <option value="gemini_lite">Gemini Flash Lite (Rápido)</option>
                   <option value="openai">ChatGPT (OpenAI)</option>
                   <option value="groq">DeepSeek / Llama (Groq)</option>
                </select>
              </h2>

              <div className="grid grid-cols-2 gap-8">
                {/* COLUNA ESQUERDA */}
                <div className="flex flex-col gap-6">
                  <div className="rk-im-pb-box bg-fundo p-5 rounded-2xl border border-borda flex flex-col gap-3 shadow-sm">
                    <label className={`rk-st-kicker text-xs font-bold uppercase tracking-wider flex items-center gap-2 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}><Code2 size={16}/> 1. Base da Inteligência</label>
                    <select value={pbOrigem} onChange={(e) => setPbOrigem(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none cursor-pointer shadow-sm ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                      <option value="tema_livre">Referência Livre</option>
                      <option value="extrair_pdf">Extrair de PDF</option>
                      <option value="gerar_pdf">Usar PDF como Base</option>
                    </select>
                  </div>

                  {/* ZONA DE ANEXO DE ARQUIVOS */}
                    {(pbOrigem === 'extrair_pdf' || pbOrigem === 'gerar_pdf') && (
                      <div className="rk-im-pb-box mt-2 bg-superficie p-3 md:p-4 rounded-xl border border-dashed border-borda flex flex-col gap-2">
                        <div className="flex justify-between items-center">
                          <label className="rk-st-kicker text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider">Material de Base (PDF, DOC)</label>
                          <button type="button" onClick={() => fileInputRef.current?.click()} className={`rk-gm-mini-chip flex items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-colors cursor-pointer ${isLight ? 'bg-sky-100 text-sky-700 hover:bg-sky-200' : 'bg-[#00a8e1]/10 text-[#00a8e1] hover:bg-[#00a8e1]/20'}`}>
                            <Paperclip size={14}/> Anexar
                          </button>
                        </div>
                        {attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 mt-2">
                            {attachments.map((file, idx) => (
                              <div key={idx} className={`flex items-center gap-2 px-2 py-1 rounded-md text-[10px] md:text-xs font-medium border shadow-sm ${isLight ? 'bg-white border-borda text-sky-700' : 'bg-fundo border-white/10 text-[#00a8e1]'}`}>
                                <span className="truncate max-w-[150px]">{file.name}</span>
                                <button type="button" onClick={() => removeAttachment(idx)} className="text-opaco hover:text-red-500 transition-colors cursor-pointer"><X size={12}/></button>
                              </div>
                            ))}
                          </div>
                        )}
                        {attachments.length === 0 && (
                          <p className="text-[10px] md:text-xs text-opaco mt-1">Anexe um arquivo de referência para operar neste modo.</p>
                        )}
                      </div>
                    )}

                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                      <label className="rk-st-kicker text-xs font-bold text-opaco uppercase tracking-wider pl-1">Formato do Conteúdo</label>
                      <select value={pbTipo} onChange={(e) => setPbTipo(e.target.value)} className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none cursor-pointer ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                        <option value="certo_errado">Questão: Certo ou Errado</option>
                        <option value="multipla_escolha">Questão: Múltipla Escolha</option>
                        <option value="flashcard">Flashcards</option>
                        <option value="mapa_mental">Mapa Mental (Tópicos)</option>
                        <option value="nota_estudo">Nota de Estudo (Resumo)</option>
                        <option value="qualquer">Qualquer Formato (Misto)</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="rk-st-kicker text-xs font-bold text-opaco uppercase tracking-wider pl-1">Tema / Assunto Específico</label>
                      <input type="text" value={pbAssunto} onChange={(e) => setPbAssunto(e.target.value)} placeholder="Ex: Atos Administrativos" className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
                    </div>

                    {/* Origem das Questões */}
                    {pbOrigem === 'tema_livre' && pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbTipo !== 'qualquer' && (
                      <div className="rk-im-pb-box flex flex-col gap-3 mt-1 bg-fundo p-4 rounded-2xl border border-borda shadow-sm">
                        <label className="rk-st-kicker text-xs font-bold text-opaco uppercase tracking-wider">Origem das Questões</label>
                        <div className="flex items-center gap-4">
                          <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer text-texto transition">
                            <input type="radio" checked={pbIneditas} onChange={() => setPbIneditas(true)} className={`rk-st-range ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`} /> Inéditas
                          </label>
                          <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer text-texto transition">
                            <input type="radio" checked={!pbIneditas} onChange={() => setPbIneditas(false)} className={`rk-st-range ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`} /> Provas Anteriores
                          </label>
                        </div>
                        {!pbIneditas && (
                          <input type="text" value={pbAnos} onChange={(e) => setPbAnos(e.target.value)} placeholder="Ex: 2022 a 2024" className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none mt-2 shadow-sm ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* COLUNA DIREITA */}
                <div className="flex flex-col gap-6">
                  {pbOrigem !== 'extrair_pdf' && pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && (
                    <div className="rk-im-pb-box bg-fundo p-5 rounded-2xl border border-borda flex flex-col gap-3 shadow-sm">
                      <label className={`rk-st-kicker text-xs font-bold uppercase tracking-wider flex items-center gap-2 ${isLight ? 'text-amber-600' : 'text-yellow-500'}`}><FileText size={16}/> 2. Foco da Cobrança</label>
                      <select value={pbFoco} onChange={(e) => setPbFoco(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none cursor-pointer shadow-sm ${isLight ? 'focus:border-amber-500' : 'focus:border-yellow-500'}`}>
                        <option value="Geral">Modo Geral</option>
                        <option value="Lei Seca">Lei Seca (Prazos e pegadinhas)</option>
                        <option value="Jurisprudência">Jurisprudência (Súmulas STF/STJ)</option>
                        <option value="Casos Práticos">Casos Práticos (Situações Hipotéticas)</option>
                      </select>
                    </div>
                  )}

                  <div className={`grid gap-4 ${pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbOrigem !== 'extrair_pdf' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    <div className="flex flex-col gap-2">
                      <div className="flex justify-between items-center px-1">
                        <label className="rk-st-kicker text-xs font-bold text-opaco uppercase tracking-wider">Quantidade</label>
                        {pbOrigem === 'extrair_pdf' && (
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="checkbox" checked={pbExtrairTodas} onChange={(e) => setPbExtrairTodas(e.target.checked)} className={`rk-st-range ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`} />
                            <span className="text-[10px] font-bold text-opaco uppercase tracking-wider mt-px">Todas</span>
                          </label>
                        )}
                      </div>
                      <input type="number" min="1" max="1000" disabled={pbExtrairTodas && pbOrigem === 'extrair_pdf'} value={pbQuantidade} onChange={(e) => setPbQuantidade(Number(e.target.value))} className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none text-center font-bold disabled:opacity-50 transition-colors ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
                    </div>
                    {pbOrigem === 'tema_livre' && pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbTipo !== 'qualquer' && (
                      <div className="flex flex-col gap-2">
                        <label className="rk-st-kicker text-xs font-bold text-opaco uppercase tracking-wider pl-1">Dificuldade</label>
                        <select value={pbDificuldade} onChange={(e) => setPbDificuldade(e.target.value)} className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none cursor-pointer ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                          <option value="Qualquer">Qualquer</option>
                          <option value="Fácil">Fácil</option>
                          <option value="Média">Média</option>
                          <option value="Alta / Avançada">Alta / Avançada</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    <label className="rk-st-kicker text-xs font-bold text-opaco uppercase tracking-wider pl-1">Banca (Opcional)</label>
                    <input type="text" value={pbBanca} onChange={(e) => setPbBanca(e.target.value)} placeholder="Ex: Cebraspe, FGV..." className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-sm focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
                  </div>
                </div>
              </div>

              {/* PREVIEW DO PROMPT (Desktop) */}
              <div className="mt-8 flex flex-col flex-1">
                <label className={`rk-st-kicker text-xs font-bold uppercase tracking-wider mb-3 block pl-1 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                  Resultado do Prompt (Copie e cole na IA)
                </label>
                <div className={`rk-im-prompt-preview rk-gm-scroll w-full border border-borda rounded-2xl p-5 text-sm font-mono whitespace-pre-wrap overflow-y-auto max-h-[300px] shadow-inner ${isLight ? 'bg-fundo text-opaco' : 'bg-black/40 text-[#8197a4]'}`}>
                  {generatePrompt()}
                </div>
              </div>

              {/* === PAINEL DE BOTÕES DUPLO DO ESTÚDIO (Desktop) === */}
              <div className="mt-8 flex justify-end shrink-0 border-t border-borda pt-6 gap-3">
                <button 
                  type="button"
                  onClick={handleCopyPrompt}
                  className={`rk-gm-btn-ghost px-6 py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${isCopied ? (isLight ? 'bg-emerald-100 text-emerald-700 border-emerald-300' : 'bg-green-500/20 text-green-400 border-green-500/30') : (isLight ? 'bg-white text-opaco hover:text-sky-600 border border-borda shadow-sm' : 'bg-transparent text-opaco border border-borda hover:text-[#00a8e1] hover:border-[#00a8e1]/50')} border`}
                >
                  {isCopied ? <><CheckCircle2 size={18}/> Copiado!</> : <><Copy size={18}/> Copiar Prompt</>}
                </button>

                <button 
                  type="button"
                  onClick={handleGenerateWithNOB}
                  disabled={isGeneratingNOB}
                  className={`rk-btn-primary rk-gm-btn-primary px-8 py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${isLight ? 'bg-purple-600 text-white hover:bg-purple-700 shadow-purple-600/30' : 'bg-[#00a8e1] text-white hover:bg-sky-400 shadow-[#00a8e1]/20'}`}
                >
                  {isGeneratingNOB ? <><Loader2 className="animate-spin" size={18}/> Processando...</> : <><BrainCircuit size={18}/> Gerar Direto com NOB</>}
                </button>
              </div>
            </div>
          )}

        </div>
      </main>

      {/* ============================================================== */}
      {/* DRAWER DO ESTÚDIO DE PROMPTS (Mobile ONLY - Intacto!) */}
      {/* ============================================================== */}
      {isPromptBuilderOpen && (
        <div className="md:hidden absolute inset-0 z-[100000] flex justify-end overflow-hidden max-md:items-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity animate-in fade-in" onClick={() => setIsPromptBuilderOpen(false)} />
          
          <div className="rk-modal-shell rk-gm-shell w-full h-[90dvh] mt-auto bg-superficie border-t border-borda shadow-[0_-10px_50px_rgba(0,0,0,0.5)] relative z-10 flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300 transition-colors rounded-t-[2rem]">

         <div className="rk-modal-header rk-gm-header p-4 border-b border-borda flex justify-between items-center transition-colors shrink-0">
           <div className="flex items-center gap-2.5">
             <div className="rk-gm-header-icon w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
               <Wand2 size={18} />
             </div>
             <h3 className="rk-gm-header-title text-base font-black text-texto">Gerador de Prompts</h3>
           </div>
           <button type="button" onClick={() => setIsPromptBuilderOpen(false)} className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl text-opaco hover:text-texto bg-hover flex items-center justify-center transition-all cursor-pointer shrink-0"><X size={18}/></button>
         </div>

         <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-4 flex flex-col gap-5">
              
              {/* BLOCO 1: O MODO DE AÇÃO (Com Provider e Anexos) */}
              <div className="rk-im-pb-box bg-fundo p-4 rounded-2xl border border-borda flex flex-col gap-3 transition-colors shadow-sm">
                <div className="flex justify-between items-center gap-2">
                   <label className={`rk-st-kicker text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}><Code2 size={15}/> 1. Base da Inteligência</label>
                   <select value={selectedProvider} onChange={(e) => setSelectedProvider(e.target.value as any)} className="rk-gm-input bg-superficie border border-borda rounded-lg px-2.5 py-1 text-[10px] font-bold text-texto focus:outline-none cursor-pointer">
                      <option value="gemini">Gemini Flash</option>
                      <option value="gemini_lite">Gemini Lite</option>
                      <option value="openai">ChatGPT</option>
                   </select>
                </div>
                <select value={pbOrigem} onChange={(e) => setPbOrigem(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none cursor-pointer transition-colors shadow-sm ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                  <option value="tema_livre">Referência Livre</option>
                  <option value="extrair_pdf">Extrair de PDF</option>
                  <option value="gerar_pdf">Usar PDF como Base</option>
                </select>

                {(pbOrigem === 'extrair_pdf' || pbOrigem === 'gerar_pdf') && (
                  <div className="mt-1 bg-superficie p-3 rounded-xl border border-dashed border-borda flex flex-col gap-2">
                    <div className="flex justify-between items-center">
                      <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider">PDF de Referência</label>
                      <button type="button" onClick={() => fileInputRef.current?.click()} className={`rk-gm-mini-chip flex items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${isLight ? 'bg-sky-100 text-sky-700 hover:bg-sky-200' : 'bg-[#00a8e1]/10 text-[#00a8e1] hover:bg-[#00a8e1]/20'}`}>
                        <Paperclip size={14}/> Anexar
                      </button>
                    </div>
                    {attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-1">
                        {attachments.map((file, idx) => (
                          <div key={idx} className={`flex items-center gap-2 px-2 py-1 rounded-md text-[10px] font-medium border shadow-sm ${isLight ? 'bg-white border-borda text-sky-700' : 'bg-fundo border-white/10 text-[#00a8e1]'}`}>
                            <span className="truncate max-w-[120px]">{file.name}</span>
                            <button type="button" onClick={() => removeAttachment(idx)} className="text-opaco hover:text-red-500 transition-colors cursor-pointer"><X size={12}/></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* BLOCO 2: FORMATO E ASSUNTO */}
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Formato do Conteúdo</label>
                  <select value={pbTipo} onChange={(e) => setPbTipo(e.target.value)} className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none cursor-pointer transition-colors ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                    <option value="certo_errado">Questão: Certo ou Errado</option>
                    <option value="multipla_escolha">Questão: Múltipla Escolha</option>
                    <option value="flashcard">Flashcards</option>
                    <option value="mapa_mental">Mapa Mental (Tópicos)</option>
                    <option value="nota_estudo">Nota de Estudo (Resumo)</option>
                    <option value="qualquer">Qualquer Formato (Misto)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-2">
                  <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Tema / Assunto Específico</label>
                  <input type="text" value={pbAssunto} onChange={(e) => setPbAssunto(e.target.value)} placeholder="Ex: Atos Administrativos" className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none transition-colors ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
                </div>
              </div>

              {/* BLOCO 3: FOCO TEÓRICO */}
              {pbOrigem !== 'extrair_pdf' && pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && (
                <div className="rk-im-pb-box bg-fundo p-4 rounded-2xl border border-borda flex flex-col gap-3 transition-colors shadow-sm">
                  <label className={`rk-st-kicker text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${isLight ? 'text-amber-600' : 'text-yellow-500'}`}><FileText size={15}/> 2. Foco da Cobrança</label>
                  <select value={pbFoco} onChange={(e) => setPbFoco(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none cursor-pointer transition-colors shadow-sm ${isLight ? 'focus:border-amber-500' : 'focus:border-yellow-500'}`}>
                    <option value="Geral">Modo Geral</option>
                    <option value="Lei Seca">Lei Seca (Prazos e pegadinhas)</option>
                    <option value="Jurisprudência">Jurisprudência (Súmulas STF/STJ)</option>
                    <option value="Casos Práticos">Casos Práticos (Situações Hipotéticas)</option>
                  </select>
                </div>
              )}

              {/* BLOCO 4: QUANTIDADE E DIFICULDADE */}
              <div className="grid grid-cols-1 gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between items-center px-1">
                    <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider">Quantidade</label>
                    {pbOrigem === 'extrair_pdf' && (
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="checkbox" checked={pbExtrairTodas} onChange={(e) => setPbExtrairTodas(e.target.checked)} className={`rk-st-range ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`} />
                        <span className="text-[9px] font-bold text-opaco uppercase tracking-wider mt-px">Todas</span>
                      </label>
                    )}
                  </div>
                  <input type="number" min="1" max="1000" disabled={pbExtrairTodas && pbOrigem === 'extrair_pdf'} value={pbQuantidade} onChange={(e) => setPbQuantidade(Number(e.target.value))} className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none text-center font-bold disabled:opacity-50 transition-colors ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
                </div>
                {pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbOrigem !== 'extrair_pdf' && (
                  <div className="flex flex-col gap-2">
                    <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Dificuldade</label>
                    <select value={pbDificuldade} onChange={(e) => setPbDificuldade(e.target.value)} className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none cursor-pointer transition-colors ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                      <option value="Qualquer">Qualquer</option>
                      <option value="Fácil">Fácil</option>
                      <option value="Média">Média</option>
                      <option value="Alta / Avançada">Alta / Avançada</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Banca (Opcional)</label>
                <input type="text" value={pbBanca} onChange={(e) => setPbBanca(e.target.value)} placeholder="Ex: Cebraspe, FGV..." className={`rk-gm-input w-full ${isLight ? 'bg-white shadow-sm' : 'bg-fundo'} border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none transition-colors ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
              </div>

              {pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbOrigem !== 'extrair_pdf' && (
                <div className="rk-im-pb-box flex flex-col gap-3 mt-1 bg-fundo p-4 rounded-2xl border border-borda transition-colors shadow-sm">
                  <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider">Origem das Questões</label>
                  <div className="flex items-center gap-4 flex-wrap">
                    <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer text-texto transition">
                      <input type="radio" checked={pbIneditas} onChange={() => setPbIneditas(true)} className={`rk-st-range ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`} /> Inéditas
                    </label>
                    <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer text-texto transition">
                      <input type="radio" checked={!pbIneditas} onChange={() => setPbIneditas(false)} className={`rk-st-range ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`} /> Provas Anteriores
                    </label>
                  </div>
                  {!pbIneditas && (
                    <input type="text" value={pbAnos} onChange={(e) => setPbAnos(e.target.value)} placeholder="Quais anos? (Ex: 2022 a 2024)" className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-xs focus:outline-none mt-1 transition-colors shadow-sm ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
                  )}
                </div>
              )}

              {/* CAIXA DE PREVIEW DO PROMPT */}
              <div className="mt-1 flex flex-col flex-1 min-h-[150px]">
                <label className={`rk-st-kicker text-[10px] font-bold uppercase tracking-wider mb-2 flex justify-between items-center transition-colors pl-1 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                  <span>Resultado do Prompt</span>
                </label>
                <div className={`rk-im-prompt-preview rk-gm-scroll w-full flex-1 border border-borda rounded-2xl p-4 text-[11px] font-mono whitespace-pre-wrap overflow-y-auto transition-colors shadow-inner ${isLight ? 'bg-fundo text-opaco' : 'bg-black/40 text-[#8197a4]'}`}>
                  {generatePrompt()}
                </div>
              </div>

            </div>

            <div className="rk-modal-footer rk-gm-footer p-4 border-t border-borda bg-superficie transition-colors pb-7 shrink-0 flex flex-col gap-2.5">
           <button 
             type="button"
             onClick={handleCopyPrompt}
             className={`rk-gm-btn-ghost w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${isCopied ? (isLight ? 'bg-emerald-100 text-emerald-700 border-emerald-300' : 'bg-green-500/20 text-green-400 border-green-500/30') : (isLight ? 'bg-white text-opaco hover:text-sky-600 border border-borda shadow-sm' : 'bg-transparent text-opaco border border-borda hover:text-[#00a8e1] hover:border-[#00a8e1]/50')} border`}
           >
             {isCopied ? <><CheckCircle2 size={18}/> Copiado!</> : <><Copy size={18}/> Copiar Prompt</>}
           </button>

           <button 
             type="button"
             onClick={handleGenerateWithNOB}
             disabled={isGeneratingNOB}
             className={`rk-btn-primary rk-gm-btn-primary w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${isLight ? 'bg-purple-600 text-white hover:bg-purple-700 shadow-purple-600/30' : 'bg-[#00a8e1] text-white hover:bg-sky-400 shadow-[#00a8e1]/20'}`}
           >
                {isGeneratingNOB ? <><Loader2 className="animate-spin" size={18}/> Processando...</> : <><BrainCircuit size={18}/> Gerar Direto com NOB</>}
              </button>
            </div>

          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{__html: `
        @media (min-width: 768px) {
          .custom-scrollbar::-webkit-scrollbar { width: 6px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--color-superficie); border-radius: 4px; border: 1px solid var(--color-borda); }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--color-opaco); }
        }
        
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        
        input[type="number"]::-webkit-inner-spin-button,
        input[type="number"]::-webkit-outer-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        input[type="number"] {
          -moz-appearance: textfield;
        }
      `}} />
    </div>
  );
}