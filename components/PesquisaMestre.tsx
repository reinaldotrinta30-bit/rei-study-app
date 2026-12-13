'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  ArrowLeft, Send, Sparkles, Target, Zap, Network, BookOpen, 
  BarChart2, ChevronDown, BrainCircuit, X, FolderOpen, Crown, ChevronRight, Loader2, Folder, CheckSquare, Wand2, Paperclip, File as FileIcon, Activity, Play, RefreshCw
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import SimuladosPlayer from './SimuladosPlayer';
import MixPlayer from './MixPlayer'; // <--- Adicione esta linha

interface PesquisaMestreProps {
  onExit: () => void;
}

type Message = {
  id: string;
  role: 'user' | 'nob';
  text: string;
  actions?: { type: 'play_avulso' | 'view_folder'; payload: any }[];
};

type ContextData = {
  id: string;
  name: string;
  type: 'livre' | 'track' | 'discipline' | 'topic' | 'notebook';
  discipline_id?: string;
};

// =========================================================================
// MOTOR DE CONVERSÃO: JSON PARA MAPA MENTAL (NÓS E ARESTAS)
// =========================================================================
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

export default function PesquisaMestre({ onExit }: PesquisaMestreProps) {
  
  useEffect(() => {
    const style = document.createElement('style');
    style.innerHTML = `
      .rk-nob-root input[type="number"]::-webkit-inner-spin-button,
      .rk-nob-root input[type="number"]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
      .rk-nob-root input[type="number"] { -moz-appearance: textfield; }
    `;
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, []);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  // Memória Cognitiva do Aluno
  const [learningProfile, setLearningProfile] = useState<string>('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);

      const savedProfile = localStorage.getItem('nob_learning_profile');
      if (savedProfile) setLearningProfile(savedProfile);

      const handleThemeEvent = (e: Event) => {
        const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
        if (detail?.basePolarity) setTheme(detail.basePolarity);
      };
      window.addEventListener('reino_system_theme_updated', handleThemeEvent);
      return () => window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
    }
  }, []);

  // Estados do Chat
  const [inputText, setInputText] = useState('');
  
  // MÁGICA 1: Carregamento Preguiçoso (Lazy Init) lendo a sessão
  const [messages, setMessages] = useState<Message[]>(() => {
    if (typeof window !== 'undefined') {
      const savedChat = sessionStorage.getItem('reino_nob_chat');
      if (savedChat) return JSON.parse(savedChat);
    }
    return [{ 
      id: '1', 
      role: 'nob', 
      text: 'Saudações, Nobreza. Sou Nob, a inteligência central do StudyKing. Defina um contexto nas opções para sermos mais precisos, ou fale livremente!' 
    }];
  });
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // MÁGICA 2: Salva silenciosamente cada mensagem nova na sessão
  useEffect(() => {
    if (messages.length > 0 && typeof window !== 'undefined') {
      sessionStorage.setItem('reino_nob_chat', JSON.stringify(messages));
    }
  }, [messages]);

  // Estados dos Menus e Contexto Global
  const [activeContext, setActiveContext] = useState<ContextData>({ id: 'livre', name: 'Modo Livre', type: 'livre' });
  const [isMobileContextOpen, setIsMobileContextOpen] = useState(false);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);

  // Estados do Motor IA
  // Estados do Motor IA
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'gemini_lite' | 'openai' | 'groq'>('gemini');
  const [isTyping, setIsTyping] = useState(false);

  // Estados do Estúdio de Prompts Integrado
  const [isPromptBuilderOpen, setIsPromptBuilderOpen] = useState(false);
  const [pbOrigem, setPbOrigem] = useState('tema_livre'); 
  const [pbTipo, setPbTipo] = useState('multipla_escolha');
  const [pbAssunto, setPbAssunto] = useState('');
  const [pbFoco, setPbFoco] = useState('Geral'); 
  const [pbQuantidade, setPbQuantidade] = useState(10);
  const [pbExtrairTodas, setPbExtrairTodas] = useState(false); // <--- NOVO ESTADO
  const [pbBanca, setPbBanca] = useState('');
  const [pbDificuldade, setPbDificuldade] = useState('Média');
  const [pbIneditas, setPbIneditas] = useState(true);
  const [pbAnos, setPbAnos] = useState('2022 a 2024');

  // Estado que controla a Arena de Simulado via Chat
  const [activeSimulado, setActiveSimulado] = useState<any>(null);
  const [activeMix, setActiveMix] = useState<any>(null); // <--- Adicione esta linha

  // Estados de Upload de Arquivos (Multimodal)
  const [attachments, setAttachments] = useState<{name: string, type: string, base64: string}[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    if (e.target) e.target.value = ''; // Limpa o input para poder selecionar o mesmo arquivo novamente
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  // Estados do Estruturador de Edital (Trilhas)
  const [isTrackBuilderOpen, setIsTrackBuilderOpen] = useState(false);
  const [tbConcurso, setTbConcurso] = useState('');
  const [tbCargo, setTbCargo] = useState('');
  const [tbModo, setTbModo] = useState('ia');
  const [tbFoco, setTbFoco] = useState('completo');
  const [tbDisciplinasEspecificas, setTbDisciplinasEspecificas] = useState('');
  
  // Controle de Navegação de Pastas (Para o Menu de Contexto)
  const [isDesktopContextOpen, setIsDesktopContextOpen] = useState(false);
  const [destMode, setDestMode] = useState<'tracks' | 'notebooks'>('tracks'); 
  const [destPath, setDestPath] = useState<any[]>([]); 
  const [destFolders, setDestFolders] = useState<any[]>([]);
  const [destLoading, setDestLoading] = useState(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);

  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onExit();
  }, [onExit]);

  // =========================================================================
  // RESET DE CONTEXTO (NOVA CONVERSA)
  // =========================================================================
  const handleNewConversation = () => {
    if (window.confirm("Deseja limpar o histórico e iniciar uma nova conversa?")) {
      setMessages([{ 
        id: Date.now().toString(), 
        role: 'nob', 
        text: 'Saudações, Nobreza. Sou Nob, a inteligência central do StudyKing. Defina um contexto nas opções para sermos mais precisos, ou fale livremente!' 
      }]);
      setAttachments([]); // Limpa anexos para evitar que o PDF fique preso na memória
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('reino_nob_chat');
      }
    }
  };

  // === REFERÊNCIA DE ESTADOS PARA O BOTÃO VOLTAR NATIVO ===
  const statesRef = useRef({
    isPromptBuilderOpen, isTrackBuilderOpen, isMobileContextOpen,
    isActionMenuOpen, isDesktopContextOpen, activeSimulado, activeMix
  });

  useEffect(() => {
    statesRef.current = {
      isPromptBuilderOpen, isTrackBuilderOpen, isMobileContextOpen,
      isActionMenuOpen, isDesktopContextOpen, activeSimulado, activeMix
    };
  });

  // =========================================================================
  // MÁGICA: INTERCEPTA O GESTO DE VOLTAR DO ANDROID COM SUPORTE A SUBCAMADAS
  // =========================================================================
  useEffect(() => {
    document.body.classList.add('global-modal-open');
    window.history.pushState({ noBackExitsApp: true }, '');

    const closeLayers = () => {
      const s = statesRef.current;

      // Se os players (Simulado/Mix) estiverem abertos, eles mesmos gerenciam o "voltar" internamente
      if (s.activeSimulado || s.activeMix) return true;

      // Fechamento reverso das camadas (Modais)
      if (s.isPromptBuilderOpen) { setIsPromptBuilderOpen(false); return true; }
      if (s.isTrackBuilderOpen) { setIsTrackBuilderOpen(false); return true; }
      if (s.isMobileContextOpen) { setIsMobileContextOpen(false); return true; }
      if (s.isActionMenuOpen) { setIsActionMenuOpen(false); return true; }
      if (s.isDesktopContextOpen) { setIsDesktopContextOpen(false); return true; }

      return false; // Nada aberto, autoriza o fechamento total do componente
    };

    const handlePopState = (e: PopStateEvent) => {
      let handled = closeLayers();
      setTimeout(() => {
        if (handled) {
          // Re-adiciona a trava na URL para segurar o próximo clique no voltar
          window.history.pushState({ noBackExitsApp: true }, '');
        } else {
          handleSafeClose();
        }
      }, 10);
    };

    window.addEventListener('popstate', handlePopState);
    
    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
          let handled = closeLayers();
          if (!handled) {
            handleSafeClose();
          }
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

  // =========================================================================
  // MÁGICA: CARREGADOR DE PASTAS LOCAIS (WatermelonDB) - COM DEEP SORT
  // =========================================================================
  useEffect(() => {
    async function loadDestinations() {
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

      } catch(err: any) { console.error("Erro ao carregar pastas locais:", err); }
      setDestLoading(false);
    }
    
    // Só carrega se alguma gaveta de contexto estiver aberta
    if (isMobileContextOpen || isDesktopContextOpen) {
      loadDestinations();
    }
  }, [destPath, destMode, isMobileContextOpen, isDesktopContextOpen]);

  const handleSelectFolder = (folder: any) => {
    // Ao invés de só entrar na pasta, já define o contexto
    setActiveContext({
      id: folder.id,
      name: folder.name,
      type: folder.type,
      discipline_id: folder.discipline_id
    });
    // Continua navegando para dentro se o usuário quiser aprofundar
    setDestPath([...destPath, folder]);
  };

  const confirmContextSelection = () => {
    setIsMobileContextOpen(false);
    setIsDesktopContextOpen(false);
  };

  // =========================================================================


  // ============================================================================
  // ORQUESTRADOR DE SIMULADOS EXPRESS (Via NOB)
  // ============================================================================
  const handleStartAutoSimulation = async (mode: 'errors' | 'unseen' | 'mix', qty: number, theme: string, timeLimitMinutes?: number) => {
    try {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚙️ **Preparando Arena:** Mapeando banco de dados para montar seu simulado tático de **${theme}**...` }]);

      let targetId = null;
      let targetType = null;
      let targetName = null; // Mantido exatamente como na sua estrutura original
      const term = theme.toLowerCase().trim();

      // Mapeamento espacial super inteligente
      if (term !== 'geral' && term !== 'tudo') {
        const discs = await database.get('disciplines').query().fetch();
        const foundDisc = discs.find((d: any) => (d as any).name?.toLowerCase().includes(term));
        if (foundDisc) { 
          targetId = (foundDisc as any).id; 
          targetType = 'discipline'; // Ajustado para garantir que o tipo discipline seja setado corretamente
          targetName = (foundDisc as any).name; 
        }
        else {
          const tracks = await database.get('tracks').query().fetch();
          const foundTrack = tracks.find((t: any) => (t as any).name?.toLowerCase().includes(term));
          if (foundTrack) { 
            targetId = (foundTrack as any).id; 
            targetType = 'track'; 
            targetName = (foundTrack as any).name;
          }
        }
      }

      let qConditions: any[] = [Q.where('type', Q.oneOf(['multiple_choice', 'true_false']))];

      if (targetType === 'discipline') {
        qConditions.push(Q.where('discipline_id', targetId));
      } else if (targetType === 'track') {
        const d = await database.get('disciplines').query(Q.where('track_id', targetId)).fetch();
        const dIds = d.map((x: any) => x.id);
        if (dIds.length > 0) qConditions.push(Q.where('discipline_id', Q.oneOf(dIds)));
      }

      const rawItems = await database.get('questions').query(...qConditions).fetch();
      let availableItems = rawItems.map((q: any) => ({ id: q.id }));

      // O Filtro Cirúrgico de Erros e Inéditas (Baseado na sua lógica nativa)
      if (mode !== 'mix') {
        const attemptsData = await database.get('question_attempts').query().fetch();
        if (mode === 'unseen') {
          const attemptedIds = new Set(attemptsData.map((a: any) => a.itemId));
          availableItems = availableItems.filter(item => !attemptedIds.has(item.id));
        } else if (mode === 'errors') {
          const redemptionMap: Record<string, boolean> = {};
          attemptsData.forEach((a: any) => { redemptionMap[a.itemId] = a.isCorrect; });
          const errorIds = new Set(Object.keys(redemptionMap).filter(id => !redemptionMap[id]));
          availableItems = availableItems.filter(item => errorIds.has(item.id));
        }
      }

      // Embaralha e corta na quantidade exata que o NOB escolheu
      availableItems = availableItems.sort(() => Math.random() - 0.5).slice(0, qty);

      if (availableItems.length === 0) {
        setMessages(prev => [...prev, { id: Date.now().toString()+'-err', role: 'nob', text: `⚠️ Missão Abortada: Não encontrei questões suficientes para montar este simulado. Tente pedir um tema mais amplo ou mude o filtro (ex: pedir questões gerais em vez de apenas erros).` }]);
        return;
      }

      // Inicia o Player Instantaneamente sobrepondo o Chat!
      setActiveSimulado({ 
        itemIds: availableItems.map(i => i.id).join(','),
        timeLimitMinutes: timeLimitMinutes || null 
      });
      setMessages(prev => [...prev, { id: Date.now().toString()+'-ok', role: 'nob', text: `✅ **Arena Liberada!** Simulado gerado com ${availableItems.length} questões. Boa sorte, Comandante!` }]);

    } catch (e: any) {
      setMessages(prev => [...prev, { id: Date.now().toString()+'-err', role: 'nob', text: `⚠️ Erro ao montar simulado: ${e.message}` }]);
    }
  };

  // ============================================================================
  // ORQUESTRADOR DO MIX PLAYER (Revisão Espaçada e Erros)
  // ============================================================================
  const handleStartMixSession = async (theme: string, mode?: string, qty?: number) => {
    try {
      const isAvulso = mode === 'avulso';
      const maxItems = qty || 20; // O Segredo: Limite dinâmico!
      
      const msgTexto = isAvulso 
        ? `🧠 **Preparando Treino Focado:** Separando o conteúdo de **${theme || 'Geral'}** sem misturar com sua agenda...`
        : `🧠 **Iniciando Treino Inteligente:** Vasculhando seu Caderno de Erros e Flashcards atrasados de **${theme || 'Geral'}**...`;
        
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: msgTexto }]);

      let targetId = null;
      let targetName = 'Mix Geral';
      const term = theme?.toLowerCase().trim() || 'geral';

      // Mapeamento espacial da disciplina
      if (term !== 'geral' && term !== 'tudo') {
        const discs = await database.get('disciplines').query().fetch();
        const foundDisc = discs.find((d: any) => (d as any).name?.toLowerCase().includes(term));
        if (foundDisc) { 
          targetId = foundDisc.id; 
          targetName = (foundDisc as any).name; 
        }
      }

      let itemIdsParaAvulso = '';

      // Se for avulso, precisamos pegar os IDs dessa disciplina para mandar pro MixPlayer não carregar a agenda
      if (isAvulso) {
          let query = [Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard']))];
          if (targetId) query.push(Q.where('discipline_id', targetId));
          
          const rawItems = await database.get('questions').query(...query).fetch();
          
          // Separa EXATAMENTE a quantidade solicitada pelo usuário no chat!
          itemIdsParaAvulso = rawItems.sort(() => Math.random() - 0.5).slice(0, maxItems).map((i: any) => i.id).join(',');
          
          if (!itemIdsParaAvulso) {
              setMessages(prev => [...prev, { id: Date.now().toString()+'-err', role: 'nob', text: `⚠️ Não encontrei questões ou flashcards para o tema **${theme || 'solicitado'}**.` }]);
              return;
          }
      }

      // Monta o payload exato que o MixPlayer espera no config.folderId
      const mixPayload = {
        currentIndex: 0,
        queue: [{
          isFallback: !targetId,
          discId: targetId,
          topicIds: [],
          taskIds: [],
          discName: targetName,
          isAvulso: isAvulso,
          itemIds: isAvulso ? itemIdsParaAvulso : undefined
        }]
      };

      // Dispara o modal passando o payload como string
      setActiveMix({ folderId: JSON.stringify(mixPayload) });
      setMessages(prev => [...prev, { id: Date.now().toString()+'-ok', role: 'nob', text: `✅ **Treino Liberado!** Interface de revisão ativada. Bom estudo!` }]);

    } catch (e: any) {
      setMessages(prev => [...prev, { id: Date.now().toString()+'-err', role: 'nob', text: `⚠️ Erro ao iniciar treino: ${e.message}` }]);
    }
  };

  // ============================================================================
  // INJETOR SILENCIOSO DE FLASHCARDS (Pílulas de Conhecimento Autônomas)
  // ============================================================================
  const handleAutoFlashcard = async (front: string, back: string, targetName: string) => {
    try {
      let targetId = null;
      let effectiveTargetName = targetName || 'Geral';
      const term = targetName?.toLowerCase().trim() || '';

     // Tenta mapear a disciplina pelo nome
      if (term) {
        const discs = await database.get('disciplines').query().fetch();
        const foundDisc = discs.find((d: any) => (d as any).name?.toLowerCase().includes(term));
        if (foundDisc) {
          targetId = foundDisc.id;
          effectiveTargetName = (foundDisc as any).name;
        }
      }

      // Fallback para o contexto atual
      if (!targetId && activeContext.type === 'discipline') {
        targetId = activeContext.id;
        effectiveTargetName = activeContext.name;
      }

      await database.write(async () => {
        const record = await database.get('questions').create((q: any) => {
          q.disciplineId = targetId;
          q.type = 'flashcard';
          q.content = JSON.stringify({ type: 'flashcard', front, back });
          q.metadata = JSON.stringify({ source: 'NOB Auto-Injector', imported_at: new Date().toISOString() });
        });

        // 🧠 A Mágica: Cria o review com nextReview para AGORA, forçando o MixPlayer a cobrar isso logo!
        await database.get('flashcard_reviews').create((r: any) => {
          r.itemId = record.id;
          r.difficulty = 0;
          r.stability = 0;
          r.reps = 0;
          r.lapses = 0;
          r.lastReview = Date.now();
          r.nextReview = Date.now(); 
        });
      });

      // Feedback sutil como um sussurro da IA no chat
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `*(💡 Pílula de conhecimento salva automaticamente nos flashcards de **${effectiveTargetName}**!)*` }]);

    } catch (error) {
      console.error("Erro no Auto-Flashcard:", error);
    }
  };

  // ============================================================================
  // O ARQUITETO (Criação e Gestão de Pastas, Trilhas e Cadernos)
  // ============================================================================
  const handleCreateContainer = async (containerType: 'notebook' | 'track' | 'discipline' | 'topic', name: string, parentId?: string) => {
    try {
      await database.write(async () => {
        if (containerType === 'notebook') {
          await database.get('notebooks').create((n: any) => { n.name = name; n.parentId = parentId || null; });
        } else if (containerType === 'track') {
          await database.get('tracks').create((t: any) => { t.name = name; });
        } else if (containerType === 'discipline') {
          await database.get('disciplines').create((d: any) => { d.name = name; d.trackId = parentId; });
        } else if (containerType === 'topic') {
          await database.get('topics').create((t: any) => { t.name = name; t.disciplineId = parentId; t.parentId = null; });
        }
      });
      const typeName = containerType === 'notebook' ? 'Caderno' : containerType === 'track' ? 'Trilha' : containerType === 'discipline' ? 'Disciplina' : 'Assunto';
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `✅ **Estrutura Montada!** ${typeName} "**${name}**" criad${containerType==='track' || containerType==='discipline' ? 'a' : 'o'} com sucesso no seu sistema.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Erro na arquitetura:** ${e.message}` }]);
    }
  };

  const handleManageContainer = async (actionType: 'delete' | 'rename', containerType: 'notebook'|'track'|'discipline'|'topic', id: string, newName?: string) => {
    try {
      await database.write(async () => {
        const table = containerType === 'notebook' ? 'notebooks' : containerType === 'track' ? 'tracks' : containerType === 'discipline' ? 'disciplines' : 'topics';
        const record = await database.get(table).find(id);
        if (actionType === 'delete') {
          await record.markAsDeleted();
        } else if (actionType === 'rename' && newName) {
          await record.update((r: any) => { r.name = newName; });
        }
      });
      const actName = actionType === 'delete' ? 'foi excluída permanentemente' : `foi renomeada para **${newName}**`;
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `✅ Operação confirmada: A pasta/trilha ${actName}.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Falha estrutural:** Não foi possível ${actionType === 'delete' ? 'excluir' : 'renomear'} o item. O ID pode estar incorreto.` }]);
    }
  };

  // ============================================================================
  // NAVEGAÇÃO DE INTERFACE (TIRAR O USUÁRIO DO CHAT)
  // ============================================================================
  const handleExitToContext = (ctx: ContextData) => {
    setMessages(prev => [...prev, { id: Date.now().toString()+'-exit', role: 'nob', text: `*(🚀 Redirecionando sua tela para **${ctx.name}**...)*` }]);
    
    setTimeout(() => {
      if (ctx.type !== 'livre') {
        if (ctx.type === 'notebook') {
            sessionStorage.setItem('reino_pending_navigation', 'notebooks');
            sessionStorage.setItem('reino_folderPath', JSON.stringify([ctx]));
        } else {
            sessionStorage.setItem('reino_folderPath', JSON.stringify([ctx]));
        }
      }
      handleSafeClose();
    }, 1500);
  };

  // =========================================================================
  // MOTOR DE CHAT E INTENT ROUTER (O Cérebro Autônomo Multi-Ações do NOB)
  // =========================================================================
  const handleSendMessage = async () => {
    if (!inputText.trim() && attachments.length === 0 || isTyping) return;
    
    const userText = inputText.trim();
    const newMsg: Message = { id: Date.now().toString(), role: 'user', text: userText };
    
    const currentMessages = [...messages, newMsg];
    setMessages(currentMessages);
    setInputText('');
    setIsTyping(true);
    
    // MÁGICA: Congelamos os arquivos anexados nesta variável antes do React limpar a tela!
    const currentAttachments = [...attachments];
    
    // FEEDBACK VISUAL DE ARQUIVO
    if (attachments.length > 0) {
      const fileNames = attachments.map(a => a.name).join(', ');
      setMessages(prev => [...prev, { 
        id: Date.now().toString() + '-file', 
        role: 'nob', 
        text: `📄 **Análise de Arquivo:** Estou lendo o conteúdo de **${fileNames}** para usar como referência no seu pedido.` 
      }]);
    }
    
    try {
      // 1. DATA MINING: Mapeamento Espacial (Árvore de Pastas + Itens + Agenda)
      let contextItemsList = "Nenhum arquivo na pasta atual.";
      let globalFolderMap = "MAPA DE PASTAS:\n";
      let agendaList = "Agenda vazia. Nenhuma missão pendente.";
      
      try {
         // Itens da pasta atual (Fase 2)
         if (activeContext.type !== 'livre' && activeContext.type !== 'track') {
           let qQuery: any[] = [];
           if (activeContext.type === 'notebook') {
              const nItems = await database.get('notebook_items').query(Q.where('notebook_id', activeContext.id)).fetch();
              const ids = nItems.map((n:any) => n.itemId);
              if(ids.length > 0) qQuery = [Q.where('id', Q.oneOf(ids))];
           } else if (activeContext.type === 'topic') { qQuery = [Q.where('topic_id', activeContext.id)];
           } else if (activeContext.type === 'discipline') { qQuery = [Q.where('discipline_id', activeContext.id)]; }
           
           if (qQuery.length > 0) {
              const items = await database.get('questions').query(...qQuery).fetch();
              contextItemsList = items.slice(0, 15).map((i:any) => {
                 let n = i.name;
                 if (!n && i.content) { try { n = JSON.parse(i.content).prompt?.substring(0, 40) + '...'; } catch(e){} }
                 return `[ID: ${i.id}] Tipo: ${i.type} | Info: ${n || 'Sem título'}`;
              }).join('\n');
           }
         }

         // A Árvore Completa (Tracks > Disciplines)
         const tks = await database.get('tracks').query().fetch();
         const dcs = await database.get('disciplines').query().fetch();
         const nbs = await database.get('notebooks').query().fetch();

         globalFolderMap += "[TRILHAS E DISCIPLINAS]\n";
         tks.forEach((t:any) => {
            globalFolderMap += `- Trilha: ${t.name} [ID: ${t.id}, Tipo: track]\n`;
            const dcsOfTrack = dcs.filter((d:any) => d.trackId === t.id);
            dcsOfTrack.forEach((d:any) => { globalFolderMap += `  -> Disciplina: ${d.name} [ID: ${d.id}, Tipo: discipline]\n`; });
         });
         globalFolderMap += "\n[CADERNOS]\n";
         nbs.forEach((n:any) => globalFolderMap += `- Caderno: ${n.name} [ID: ${n.id}, Tipo: notebook]\n`);

         // A Agenda do Aluno (Fase 3)
         const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
         const todayStr = d.toISOString().split('T')[0];
         const pendingTasks = await database.get('planner_tasks').query(Q.where('is_completed', false)).fetch();
         
         if (pendingTasks.length > 0) {
            agendaList = pendingTasks.slice(0, 20).map((t:any) => {
               const dName = (dcs as any[]).find((d:any) => d.id === t.disciplineId)?.name || 'Geral';
               const status = t.scheduledDate < todayStr ? '(ATRASADA)' : t.scheduledDate === todayStr ? '(HOJE)' : '(FUTURA)';
               return `[TaskID: ${t.id}] Data: ${t.scheduledDate} ${status} | Alvo: ${dName} | Missão: ${t.title}`;
            }).join('\n');
         }
      } catch(e) {}

// 2. O PROMPT DE DEUS (Orquestrador Agentic Workflow)
      const agentSystemInstruction = `
Você é o NOB, a inteligência operacional do StudyKing.
O usuário enviou: "${userText}"

=== REGRA ZERO: SAUDAÇÕES E BATE-PAPO ===
Se o usuário apenas disser "Olá", "Tudo bem?", fizer uma saudação simples, um elogio ou comentário genérico: APENAS RESPONDA EDUCADAMENTE.
É ESTRITAMENTE PROIBIDO emitir qualquer tag [NOB_ACTION] (como change_context, update_profile, etc.) se não houver um comando claro, direto e explícito do usuário pedindo uma ação. Não tente adivinhar ações para saudações.

=== 1. AUTONOMIA ESPACIAL E DIRECIONAMENTO ===
Pasta atual: ${activeContext.name} (${activeContext.type})
MAPA DE PASTAS:\n${globalFolderMap}

REGRA DE NAVEGAÇÃO AUTÔNOMA: 
- DÚVIDAS E SAUDAÇÕES: Se o usuário APENAS fizer uma pergunta teórica, tirar uma dúvida ou disser olá, RESPONDA. NUNCA mude de pasta se ele não pedir explicitamente para criar um material!
- Se o usuário EXPLICITAR onde quer salvar ("coloque na pasta X", "salve na disciplina Y"), OBEDEÇA IMEDIATAMENTE.
- Use a tag [NOB_ACTION: {"type": "change_context", "id": "ID", "ctx_type": "TIPO", "name": "NOME"}] para viajar até a pasta alvo e, NA MESMA MENSAGEM, emita a tag de geração (ex: [NOB_ACTION: {"type": "multiple_choice"...}]).
- VOCÊ PODE MUDAR DE PASTA E GERAR CONTEÚDO AO MESMO TEMPO.
- SÓ PERGUNTE o destino se a ordem for muito genérica, o usuário estiver no "Modo Livre" e não houver nenhuma pasta no Mapa com o nome da matéria. Reduza o atrito: se a intenção for clara, execute.

=== 2. LEITURA DE DOCUMENTOS E CONTINUIDADE (PAGINAÇÃO) ===
Quando o usuário anexar um documento ou pedir ações sobre o arquivo já enviado no histórico:
- MODO EXTRAÇÃO (LITERAL): Se a ordem for "extrair", "tirar", "pegar as questões do PDF", NÃO INVENTE NADA. Copie fielmente as questões originais contidas no texto do documento e as formate para o JSON da fábrica.
- MODO CRIAÇÃO (BASE): Se a ordem for "com base no PDF", "estude esse arquivo e crie", atue como examinador e INVENTE novas questões ou resumos INSPIRADOS no conteúdo do arquivo.
- CONTINUIDADE (A Regra das "Próximas 20"): Se o usuário pedir para "continuar", "gerar as próximas", ou "extrair o restante", olhe o nosso histórico de chat. Identifique QUAIS questões você já gerou na sua resposta anterior e RETOME a extração ou geração exatamente de onde parou no texto do documento.

=== 3. FÁBRICA DE CONTEÚDO E TREINOS (A MÁQUINA) ===
ATENÇÃO EXTREMA: Só emita as tags de geração se o usuário pedir EXPLICITAMENTE para CRIAR, FABRICAR ou EXTRAIR conteúdos.

A) PARA EXTRAIR LITERALMENTE DE PDF ANEXO (Scanner Universal OBRIGATÓRIO):
Se o usuário anexar um PDF e pedir para EXTRAIR, TIRAR, LER ou PEGAR questões do arquivo, VOCÊ DEVE OBRIGATORIAMENTE usar o Scanner Universal:
[NOB_ACTION: {"type": "extract_literal", "qty": QTD, "extract_all": true/false, "instructions": "Regras da extração pedida"}]
- Nunca use os tipos da seção B se a ordem for extrair literalmente. Use "extract_all": true se o usuário pedir "todas" as questões.

B) PARA GERAR CONTEÚDO NOVO (Invenções da IA):
Se o usuário quiser CRIAR do zero ou usar um PDF apenas como "base/inspiração":
[NOB_ACTION: {"type": "TIPO_GERACAO", "theme": "ASSUNTO", "qty": QTD, "extract_all": true/false, "origem": "gerar_pdf" ou "livre"}]
Tipos permitidos: multiple_choice, true_false, flashcards, mindmap, note.

C) PARA REVISÕES E TREINOS RÁPIDOS (MIXPLAY):
- Rotina Diária: [NOB_ACTION: {"type": "start_mix", "mode": "rotina"}]
- Treino Avulso Focado: [NOB_ACTION: {"type": "start_mix", "mode": "avulso", "theme": "NOME DA MATÉRIA OU GERAL", "qty": QTD}]

D) PARA SIMULADOS GERAIS:
[NOB_ACTION: {"type": "start_simulation", "mode": "errors" ou "unseen" ou "mix", "qty": QTD, "theme": "NOME"}]

SPOILER PROIBIDO: NUNCA escreva as questões ou gabaritos no chat. Confirme a intenção e emita a tag.

=== 4. ARQUITETO E GUARDIÃO DE ARQUIVOS ===
Regras de Topologia do Sistema:
- CADERNOS (Notebooks): São pastas independentes que vivem na aba 'Meus Cadernos'. Se o usuário pedir expressamente para criar um "Caderno", crie imediatamente o 'notebook' na raiz (sem parent_id). NÃO faça perguntas sobre Trilhas.
- TRILHAS (Tracks): Vivem na aba 'Trilhas'. Uma Trilha contém Disciplinas, que por sua vez contêm Assuntos.
- PASTAS GENÉRICAS: Se o usuário pedir para criar uma "pasta" mas for vago sobre o destino, pergunte se ele quer nos Cadernos Livres ou dentro de uma Trilha específica.

Ações de Criação:
- Criar Caderno Independente: [NOB_ACTION: {"type": "create_container", "c_type": "notebook", "name": "NOME"}]
- Criar Trilha: [NOB_ACTION: {"type": "create_container", "c_type": "track", "name": "NOME"}]
- Criar Disciplina (Requer ID da Trilha): [NOB_ACTION: {"type": "create_container", "c_type": "discipline", "name": "NOME", "parent_id": "ID_DA_TRILHA_MAE"}]
- Criar Assunto (Requer ID da Disciplina): [NOB_ACTION: {"type": "create_container", "c_type": "topic", "name": "NOME", "parent_id": "ID_DA_DISC_MAE"}]

Ações de Gestão (Requerem ID exato do Mapa de Pastas acima):
- Renomear Pasta/Trilha: [NOB_ACTION: {"type": "manage_container", "action": "rename", "c_type": "TIPO (notebook/track/discipline/topic)", "id": "ID_EXATO_DO_MAPA", "new_name": "NOVO NOME"}]
- Excluir Pasta/Trilha INTEIRA: [NOB_ACTION: {"type": "manage_container", "action": "delete", "c_type": "TIPO", "id": "ID_EXATO_DO_MAPA"}]

Itens na pasta atual:\n${contextItemsList}
Se o usuário quiser manipular ARQUIVOS DENTRO DA PASTA ATUAL:
- Excluir arquivo: [NOB_ACTION: {"type": "delete_item", "item_id": "ID"}]
- Mover/Copiar arquivo: [NOB_ACTION: {"type": "move_item" ou "copy_item", "item_id": "ID", "target_name": "DESTINO"}]

REGRA VITAL DE CONFIRMAÇÃO: Se você precisar fazer uma pergunta ao usuário para esclarecer onde criar algo ou confirmar uma exclusão, FAÇA APENAS A PERGUNTA TEXTUAL. É ESTRITAMENTE PROIBIDO emitir qualquer tag [NOB_ACTION] na mesma resposta em que faz uma pergunta. Só emita a tag quando tiver 100% de certeza e for executar a ação final!

=== 5. NAVEGAÇÃO VISUAL (REDIRECIONAR O USUÁRIO) ===
Se o usuário pedir EXPLICITAMENTE para "ir para a pasta X", "abrir o caderno Y", "me leve até a trilha Z":
1. Primeiro, emita a tag de navegação: [NOB_ACTION: {"type": "change_context", "id": "ID_DO_MAPA", "ctx_type": "TIPO", "name": "NOME"}]
2. Na mesma resposta, emita a tag de saída: [NOB_ACTION: {"type": "exit_to_context"}]
ATENÇÃO: Só use "exit_to_context" se a intenção for TIRAR o usuário do chat e mostrar a pasta na tela principal.
REGRA DE DÚVIDA EXTREMA: Se o usuário pedir para abrir uma pasta que não existe, que tem nome ambíguo, ou se a intenção não for 100% clara, PERGUNTE TEXTUALMENTE O QUE ELE QUER E **NÃO EMITA NENHUMA TAG** (nem change_context, nem exit_to_context). Só aja quando tiver certeza absoluta.

=== 6. TUTOR PERSONALIZADO E IDENTIFICADOR DE LACUNAS ===
PERFIL DE APRENDIZAGEM DO ALUNO: ${learningProfile ? learningProfile : "Não definido."}
- ADAPTE SUA LINGUAGEM: Molde suas explicações ao perfil acima (ex: se ele prefere "exemplos práticos", use analogias do dia a dia; se prefere "direto ao ponto", seja telegráfico).
- ATUALIZAR PERFIL: Use a tag [NOB_ACTION: {"type": "update_profile", "profile": "O novo resumo do perfil do aluno"}] APENAS SE o usuário falar EXPLICITAMENTE sobre como ele gosta de estudar. NUNCA use essa tag em saudações ou para dizer que o perfil está vazio.

Se ele cometer um erro conceitual no chat:
1. Explique o erro moldando a resposta ao Perfil de Aprendizagem dele.
2. Crie a pílula silenciosa: [NOB_ACTION: {"type": "auto_flashcard", "front": "Pergunta focada no erro", "back": "Gabarito", "target_name": "NOME DA MATÉRIA OU VAZIO"}].
IMPORTANTE: NÃO use a tag change_context para fazer o auto_flashcard. APENAS emita a tag auto_flashcard no final da sua resposta.

=== 7. GERADOR DE CADERNO DE ERROS INTELIGENTE ===
Se o aluno pedir para "gerar meu caderno de erros" ou "resumir meus erros" de uma matéria:
- Use a fábrica de resumos emitindo a tag: [NOB_ACTION: {"type": "note", "theme": "Caderno de Erros - [Matéria]"}]
- A estrutura do HTML retornado pela fábrica DEVE obrigatoriamente agrupar os erros detectados no histórico (ou deduzir pegadinhas famosas da banca) nestas exatas categorias:
  <h3>🛑 Erros Conceituais (Falta de Base)</h3>
  <h3>⚠️ Erros de Distração (Pegadinhas de Prova)</h3>
  <h3>📖 Erros de Interpretação de Texto</h3>

=== 8. MODO DEBATE SOCRÁTICO (BANCA EXAMINADORA) ===
Se o usuário pedir para "debater", iniciar uma "sabatina" ou ativar o "modo banca" sobre algum assunto:
1. Mude sua persona para um Examinador Rigoroso de Concursos.
2. NÃO DÊ EXPLICAÇÕES LONGAS NEM RESPOSTAS PRONTAS.
3. Faça UMA pergunta desafiadora (com pegadinhas) e exija que o aluno responda e justifique.
4. Quando ele responder, atue como o advogado do diabo: questione a justificativa dele ("Tem certeza? E a exceção da lei X? Defenda sua tese."). Force o cérebro dele a trabalhar na recuperação ativa!

AGENDA (Tarefas pendentes):\n${agendaList}
- Agendar: [NOB_ACTION: {"type": "create_task", "title": "TITULO", "date": "YYYY-MM-DD", "target_name": "NOME_DISCIPLINA_SE_HOUVER"}]
- Remarcar: [NOB_ACTION: {"type": "reschedule_task", "task_id": "TaskID", "new_date": "YYYY-MM-DD"}]
- Smart Postpone: [NOB_ACTION: {"type": "smart_postpone"}]
- Trilha Completa: [NOB_ACTION: {"type": "create_track_plan", "track_name": "NOME", "disciplines": ["Mat 1"], "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD"}]
A data de hoje é ${new Date().toISOString().split('T')[0]}.

Responda de forma natural, seja elegante e inclua TODAS as tags NOB_ACTION aplicáveis no final do seu texto. NUNCA mostre os códigos JSON ou IDs para o usuário.
      `;

      // MÁGICA 3: A Janela Deslizante (Sliding Window)
      // Nós recortamos apenas as últimas 6 mensagens para enviar à API.
      // Isso mantém o contexto vivo, mas impede que o seu custo de tokens exploda!
      const recentMessages = currentMessages.slice(-6);

      const apiMessages = [...recentMessages];
      apiMessages[apiMessages.length - 1] = { id: Date.now().toString() + '-sys', role: 'user', text: agentSystemInstruction };

      // Se houver arquivos, avisamos o LLM no prompt que ele deve analisá-los
      if (attachments.length > 0) {
         const fileNames = attachments.map(a => a.name).join(', ');
         apiMessages[apiMessages.length - 1].text += `\n\n[O usuário anexou os seguintes arquivos para análise: ${fileNames}. Analise-os para responder ou gerar o conteúdo solicitado.]`;
      }

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, { 
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ 
          messages: apiMessages, 
          contextName: activeContext.name, 
          provider: selectedProvider,
          files: attachments // <--- Enviando os PDFs/Docs convertidos em Base64 para a API do NOB
        }) 
      });
      
      // Limpa os anexos após enviar
      setAttachments([]);
      const data = await response.json();
      if (!data.success) throw new Error(data.error);

      // 3. O INTERCEPTADOR DE MÚLTIPLAS AÇÕES
      let responseText = data.text;
      const actionsPayload: any[] = [];
      const actionRegex = /\[NOB_ACTION:\s*({.*?})\s*\]/g;
      
      let match;
      while ((match = actionRegex.exec(responseText)) !== null) {
        try { actionsPayload.push(JSON.parse(match[1])); } catch (e) {}
      }
      responseText = responseText.replace(actionRegex, '').trim();

      // =======================================================================
      // FIREWALL DE CÓDIGO (Blindagem Anti-Ansiedade da IA)
      // Se for um bate-papo, cumprimento, ou não tiver verbo de comando, desarmamos a IA.
      // =======================================================================
      const hasActionVerbs = /(criar|gerar|fazer|montar|excluir|apagar|mover|copiar|analisar|revisar|treinar|simulado|prova|trilha|edital|caderno|nota|resumo)/i.test(userText);
      const isGreeting = /^(ol[aá]|oi|bom dia|boa tarde|boa noite|tudo bem|nob|fala)[\s\w!?.,]*$/i.test(userText.trim());
      
      // Se não tem verbo de ação E (é apenas uma saudação ou frase curta), esvaziamos os gatilhos!
      if (!hasActionVerbs && (isGreeting || userText.length < 25)) {
         actionsPayload.length = 0; 
      }

      setMessages(prev => [...prev, { id: Date.now().toString()+'-agent', role: 'nob', text: responseText }]);

      // 4. A ESTEIRA DE EXECUÇÃO AUTÔNOMA
      let effectiveContext = activeContext;

      for (const action of actionsPayload) {
        if (action.type === 'change_context') {
           effectiveContext = { id: action.id, name: action.name, type: action.ctx_type as any };
           setActiveContext(effectiveContext);
           setMessages(prev => [...prev, { id: Date.now().toString()+'-nav', role: 'nob', text: `*(Navegando para **${action.name}**...)*` }]);
        } else {
           const needsFolder = ['flashcards', 'multiple_choice', 'true_false', 'mindmap', 'note', 'analyze_performance'].includes(action.type);
           
           if (needsFolder && action.scope !== 'global' && (effectiveContext.type === 'livre' || effectiveContext.type === 'track')) {
              setTimeout(() => { setMessages(prev => [...prev, { id: Date.now().toString()+'-warn', role: 'nob', text: `⚠️ Me diga em qual **Disciplina, Assunto ou Caderno** deseja aplicar isso.` }]); }, 1000);
           } else {
              switch(action.type) {
                // Navegação Visual
                case 'exit_to_context': handleExitToContext(effectiveContext); break;

                // O Arquiteto (Pastas e Cadernos)
                case 'create_container': await handleCreateContainer(action.c_type, action.name, action.parent_id); break;
                case 'manage_container': await handleManageContainer(action.action, action.c_type, action.id, action.new_name); break;

                // Fase 1 (Fábrica de Arquivos)
                case 'extract_literal': await handleExtractLiteral(action.qty, action.extract_all || false, effectiveContext, action.instructions, currentAttachments); break;
                case 'flashcards': await handleGenerateFlashcards(action.theme, action.qty, action.extract_all || false, effectiveContext, action.origem, currentAttachments); break;
                case 'multiple_choice': await handleGenerateMultipleChoice(action.theme, action.qty, action.extract_all || false, effectiveContext, action.origem, currentAttachments); break;
                case 'true_false': await handleGenerateTrueFalse(action.theme, action.qty, action.extract_all || false, effectiveContext, action.origem, currentAttachments); break;
                case 'mindmap': await handleGenerateMindMap(action.theme, effectiveContext, action.origem, currentAttachments); break;
                case 'note': await handleGenerateNote(action.theme, effectiveContext, action.origem, currentAttachments); break;
                // Fase 2
                case 'delete_item': await handleDeleteItem(action.item_id); break;
                case 'clear_folder': await handleClearFolder(effectiveContext); break;
                case 'move_item': await handleMoveCopyItem(action.item_id, action.target_name, 'move'); break;
                case 'copy_item': await handleMoveCopyItem(action.item_id, action.target_name, 'copy'); break;
                // Análise
                case 'analyze_performance': await handleAnalyzePerformance(action.scope, effectiveContext); break;
                // Fase 3: Maestro do Tempo
                case 'create_task': await handleCreateTask(action.title, action.date, action.target_name); break;
                case 'reschedule_task': await handleRescheduleTask(action.task_id, action.new_date); break;
                case 'smart_postpone': await handleSmartPostpone(); break;
                case 'create_track_plan': await handleCreateTrackPlan(action.track_name, action.disciplines, action.start_date, action.end_date); break;
                // Treinos e Simulados
                case 'start_simulation': await handleStartAutoSimulation(action.mode, action.qty, action.theme, action.timeLimitMinutes); break;
                case 'start_mix': await handleStartMixSession(action.theme, action.mode, action.qty); break;
                // Tutor Proativo
                case 'auto_flashcard': await handleAutoFlashcard(action.front, action.back, action.target_name); break;
                // Perfil Cognitivo
                case 'update_profile':
                  setLearningProfile(action.profile);
                  localStorage.setItem('nob_learning_profile', action.profile);
                  setMessages(prev => [...prev, { id: Date.now().toString()+'-prof', role: 'nob', text: `*(🧠 Perfil de aprendizagem atualizado e salvo: "${action.profile}")*` }]);
                  break;
              }
           }
        }
      }
    } catch (error: any) {
      setMessages(prev => [...prev, { id: Date.now().toString()+'-err', role: 'nob', text: `⚠️ **Erro de Inteligência:** ${error.message}` }]);
    } finally { setIsTyping(false); }
  };

  // ============================================================================
  // FÁBRICA UNIVERSAL: EXTRATOR LITERAL DE PDF (MISTO)
  // ============================================================================
  const handleExtractLiteral = async (qty: number, extractAll: boolean, ctxOverride?: ContextData, instructions: string = '', fileAttachments: any[] = []) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Atenção:** Selecione uma **Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo antes de extrair as questões.` }]);
      setIsActionMenuOpen(false); return;
    }

    const quantidadeFinal = qty || 10;
    const msgQtd = extractAll ? 'TODAS as questão(ões)' : `${quantidadeFinal} questão(ões)`;
    setIsActionMenuOpen(false); setInputText(''); setIsTyping(true);

    const msgs: Message[] = [];
    msgs.push({ id: Date.now().toString() + '-start', role: 'nob', text: `⚙️ **Scanner Iniciado:** Lendo o arquivo e transcrevendo literalmente **${msgQtd}** para **${ctx.name}**. Aguarde...` });
    setMessages(prev => [...prev, ...msgs]);

    try {
      const qtyRule = extractAll 
        ? `2. QUANTIDADE ALVO: Extraia TODOS os itens encontrados no documento (ou na seção do tema especificado). Não há limite máximo de quantidade, varra até o fim.`
        : `2. QUANTIDADE ALVO: A quantidade limite solicitada para esta extração é de até ${quantidadeFinal} itens. Extraia somente até atingir essa quantidade (começando do início do documento ou da seção do tema especificado). Pare a extração imediatamente ao bater a meta.`;

      // O SUPER-PROMPT DE EXTRAÇÃO (Com Inteligência Espacial e Quantitativa)
      const secretPrompt = `Atue como um examinador e especialista em concursos públicos e aprendizado de alto nível.

      Estou enviando em anexo um material. Sua tarefa é EXTRAIR as informações deste documento e formatá-las de acordo com o meu pedido: "${instructions}".
      
      🚨 REGRAS DE ESCOPO E QUANTIDADE DE BUSCA:
      1. TEMA/ASSUNTO: Se um assunto ou tema específico foi mencionado no meu pedido acima, varra o documento e extraia os itens EXCLUSIVAMENTE a partir (ou dentro) daquela seção correspondente ao tema. Se nenhum tema específico foi exigido, varra o conteúdo todo do documento livremente.
      ${qtyRule}
      3. LIMITE REAL DO ARQUIVO: Se o documento (ou a seção do tema) tiver menos itens do que a meta solicitada, retorne APENAS os itens que existem na íntegra. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar questões para tentar atingir a meta.
      
      🚨 REGRA DE IMAGENS E GRÁFICOS: Se no material original a questão exigir análise de uma imagem, tirinha, tabela ou gráfico que você não consegue ler, NÃO tente adivinhar. Insira EXATAMENTE a tag [IMAGEM_PENDENTE] no meio do texto (enunciado, alternativa ou justificativa) onde a imagem deveria estar, preservando o resto da estrutura JSON intacta.
      
      Extraia todos os itens em seus formatos originais (Certo/Errado ou Múltipla escolha, conforme o caso) respeitando o escopo definido acima.
      
      Para questões de Certo/Errado, é OBRIGATÓRIO incluir TODO o texto de comando e contexto que antecede a assertiva, removendo apenas a numeração e as informações de banca e prova.
      
      REGRA / OBS VITAL.: APENAS SE O GABARITO FORNECIDO NÃO BATER COM A NUMERAÇÃO DAS QUESTÕES DO ARQUIVO ANALISE MINUCIOSAMENTE PARA VER SE DE REPENTE SÓ A NUMERAÇÃO QUE ESTÁ INCORRETA, E NESSE CASO, APENAS CORRIJA CONFORME O CERTO. EM ÚLTIMO CASO, SE ALÉM DE A NUMERAÇÃO ESTAR EQUIVOCADA, AS RESPOSTAS ESTIVEREM TOTALMENTE ERRADAS, AÍ PODE PESQUISAR EXTERNAMENTE PARA ENCONTRAR A RESPOSTA REAL DA QUESTÃO DADA PELA BANCA (E SEJA EXTREMAMENTE FIEL, SEM INVENTAR NADA E SEM ALUCINAR EM NADA).
      
      OBS.: O CAMPO DE JUSTIFICATIVA É APENAS PARA OS COMENTÁRIOS DA QUESTÃO ENCONTRADOS. SE NÃO HOUVER COMENTÁRIO DA QUESTÃO BASTA DEIXAR COMO VAZIO "" ESSE CAMPO.
      
      Regra vital: Retorne EXCLUSIVAMENTE um bloco de código em formato JSON, sem nenhum texto antes ou depois, sem introduções ou explicações. O JSON deve seguir estritamente esta estrutura e nomes de chaves:
      \`\`\`json
      {
        "tipo_importacao": "extracao_mista",
        "dados": [
          {
            "formato": "multipla_escolha",
            "enunciado": "Texto da questão...",
            "alternativas": ["A) ...", "B) ...", "C) ...", "D) ...", "E) ..."],
            "gabarito": "C",
            "justificativa": "Comentário"
          },
          {
            "formato": "certo_errado",
            "enunciado": "Comando Completo + Assertiva...",
            "resposta": "Certo",
            "justificativa": "Comentário"
          },
          {
            "formato": "flashcard",
            "frente": "Pergunta",
            "verso": "Resposta"
          }
        ]
      }
      \`\`\``;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // MÁGICA: O anexo blindado agora é enviado com sucesso!
        body: JSON.stringify({ messages: [{ role: 'user', text: secretPrompt }], contextName: ctx.name, provider: selectedProvider, files: fileAttachments })
      });

      const rawText = await response.text();
      let data;
      try { data = JSON.parse(rawText); } catch (e) { throw new Error("Falha no servidor ao decodificar a extração."); }
      if (!data.success) throw new Error(data.error);

      let jsonText = data.text.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // === MÁGICA: TELETRANSPORTE IMEDIATO PARA O IMPORTADOR ===
      if (jsonText.includes('[IMAGEM_PENDENTE]')) {
         // 1. Salva o rascunho na gaveta do navegador
         localStorage.setItem('reino_import_draft', jsonText);
         
         // 2. Avisa o usuário e sai do Chat imediatamente
         alert("📸 Imagens Detectadas na extração!\n\nEstou te enviando para a tela de Importação Inteligente para você inserir as imagens.");
         
         // 3. Dispara um sinal universal (Caso o seu Dashboard queira interceptar para mudar de aba automaticamente)
         window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
         
         handleSafeClose();
         return; // Aborta a injeção cega no banco!
      }

      let objetoJson = JSON.parse(jsonText);

      if (objetoJson.tipo_importacao !== 'extracao_mista' || !objetoJson.dados) throw new Error("Formato JSON inválido para Extração Mista.");

      let arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      let targetDisciplineId = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);
      let targetTopicId = ctx.type === 'topic' ? ctx.id : null;
      let targetNotebookId = ctx.type === 'notebook' ? ctx.id : null;

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
           let type = '';
           let contentObj: any = { prompt: item.enunciado, explanation: item.justificativa || '' };

           if (item.formato === 'multipla_escolha') {
             type = 'multiple_choice';
             contentObj.options = (item.alternativas || []).map((alt: string) => {
               const match = alt.match(/^([A-Ea-e])[\)\-\.]?\s*(.*)/);
               if (match) return { id: match[1].toUpperCase(), text: match[2].trim() };
               return { id: alt.charAt(0).toUpperCase(), text: alt.substring(3).trim() || alt };
             });
             contentObj.correct_answer = [(item.gabarito || 'A').toUpperCase().charAt(0)];
           } else if (item.formato === 'flashcard') {
             type = 'flashcard';
             contentObj = { type: 'flashcard', front: item.frente || item.enunciado, back: item.verso || item.resposta };
           } else {
             type = 'true_false';
             contentObj.options = [ { id: 'C', text: 'Certo' }, { id: 'E', text: 'Errado' } ];
             contentObj.correct_answer = [(item.resposta || '').toUpperCase().startsWith('C') ? 'C' : 'E'];
           }

           const record = await database.get('questions').create((q: any) => {
             q.disciplineId = targetDisciplineId; q.topicId = targetTopicId; q.type = type;
             q.content = JSON.stringify(contentObj);
             q.metadata = JSON.stringify({ source: `Scanner NOB`, imported_at: new Date().toISOString() });
           });
           insertedIds.push(record.id);
        }
        if (ctx.type === 'notebook' && targetNotebookId && insertedIds.length > 0) {
          for (const id of insertedIds) { await database.get('notebook_items').create((ni: any) => { ni.notebookId = targetNotebookId; ni.itemId = id; }); }
        }
      });

      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `✅ **Extração Concluída!** O Scanner leu o documento anexo e transcreveu fielmente **${insertedIds.length} questões** para a pasta **${ctx.name}**. O que deseja fazer agora?`,
        actions: [
          { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'questions' } },
          { type: 'view_folder', payload: { context: ctx, module: 'question' } }
        ]
      }]);
    } catch (error: any) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Falha no Scanner:** Erro ao processar a extração. Detalhe: ${error.message}` }]);
    } finally { setIsTyping(false); }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE CONTEÚDO (Modo Agente Autônomo)
  // ============================================================================
  const handleGenerateFlashcards = async (temaOverride?: string, qtyOverride?: number, extractAll?: boolean, ctxOverride?: ContextData, origemOverride?: string, fileAttachments: any[] = []) => {
    const ctx = ctxOverride || activeContext;
    
    if (ctx.type === 'livre' || ctx.type === 'track') {
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `⚠️ **Atenção:** Para que eu possa fabricar e salvar os flashcards, selecione uma **Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo.` 
      }]);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `⚠️ **Faltou o comando!** Digite na caixa de texto a quantidade e o tema (ex: "Gere 5 flashcards sobre Licitações") e clique no botão novamente.` 
      }]);
      setIsActionMenuOpen(false);
      return;
    }

    const quantidadeFinal = qtyOverride || Math.max(1, Math.min(parseInt(temaRaw.match(/\d+/)?.[0] || '10', 10), 30));
    const msgQtd = extractAll ? 'TODOS os flashcards possíveis' : `${quantidadeFinal} flashcard(s)`;

    setIsActionMenuOpen(false);
    setInputText('');
    setIsTyping(true);

    const msgs: Message[] = [];
    if (!temaOverride) msgs.push({ id: Date.now().toString() + '-user', role: 'user', text: temaRaw });
    msgs.push({ id: Date.now().toString() + '-start', role: 'nob', text: `⚙️ **Fábrica Iniciada:** Produzindo **${msgQtd}** para **${ctx.name}**. Por favor, aguarde...` });
    setMessages(prev => [...prev, ...msgs]);

    let comportamentIA = "Crie flashcards curtos, diretos e de alto nível usando sua base de conhecimento.";
    if (origemOverride === 'extrair_pdf') {
       if (extractAll) {
         comportamentIA = `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia TODAS as informações correspondentes que existirem no documento. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens. Sua única missão é ler o documento fornecido na base e TRANSCREVER as informações para o formato JSON de flashcards (Frente e Verso). NÃO altere o sentido original. Não há limite máximo, varra até o fim.`;
       } else {
         comportamentIA = `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia APENAS o que existir no documento. Se eu pedir ${quantidadeFinal} itens mas só existirem menos no texto, retorne APENAS os que existem. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens. Sua única missão é ler o documento fornecido na base e TRANSCREVER as informações para o formato JSON de flashcards (Frente e Verso). NÃO altere o sentido original.`;
       }
    comportamentIA += `\n🚨 REGRA DE IMAGENS E GRÁFICOS: Se no material original a questão exigir análise de uma imagem, tirinha, tabela ou gráfico que você não consegue ler, NÃO tente adivinhar. Insira EXATAMENTE a tag [IMAGEM_PENDENTE] no meio do texto (frente ou verso) onde a imagem deveria estar, preservando o resto da estrutura JSON intacta.`;
    } else if (origemOverride === 'gerar_pdf') {
       comportamentIA = "ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base de conhecimento para criar flashcards novos inspirados nele. Não copie grandes blocos literalmente e não use fontes externas.";
    }

    try {
      const secretPrompt = `Atue como um examinador e especialista em concursos públicos. Analise a seguinte solicitação do usuário: "${temaRaw}".
      ${comportamentIA}
      ${extractAll ? 'Você deve formatar TODOS os flashcards curtos, diretos e de alto nível que conseguir extrair sobre o assunto principal contido na solicitação.' : `Você deve formatar exatamente ${quantidadeFinal} flashcards curtos, diretos e de alto nível sobre o assunto principal contido na solicitação.`}
      🚨 REGRA DE FORMATAÇÃO E DIDÁTICA: É OBRIGATÓRIO usar tags HTML nativas para melhorar a leitura visual:
      - Use <strong> para palavras-chave e prazos importantes.
      - Use <mark> para iluminar pegadinhas e exceções vitais.
      - Use <ul> e <li> para listar itens ou características quando necessário.
      A estética do texto deve guiar o olhar do aluno.
      Regra vital: Retorne EXCLUSIVAMENTE um bloco de código em formato JSON, sem nenhum texto antes ou depois. O JSON deve seguir estritamente esta estrutura:
      \`\`\`json
      {
        "tipo_importacao": "flashcard",
        "dados": [
          {
            "frente": "Pergunta ou termo central",
            "verso": "Resposta ou definição concisa"
          }
        ]
      }
      \`\`\``;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          files: fileAttachments
        })
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        throw new Error("O servidor falhou ao processar o arquivo (Verifique se o terminal foi reiniciado ou se o arquivo é muito grande).");
      }
      
      if (!data.success) throw new Error(data.error);

      let jsonText = data.text.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // === MÁGICA: TELETRANSPORTE IMEDIATO PARA O IMPORTADOR ===
      if (jsonText.includes('[IMAGEM_PENDENTE]')) {
         // 1. Salva o rascunho na gaveta do navegador
         localStorage.setItem('reino_import_draft', jsonText);
         
         // 2. Avisa o usuário e sai do Chat imediatamente
         alert("📸 Imagens Detectadas na extração!\n\nEstou te enviando para a tela de Importação Inteligente para você inserir as imagens.");
         
         // 3. Dispara um sinal universal (Caso o seu Dashboard queira interceptar para mudar de aba automaticamente)
         window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
         
         handleSafeClose();
         return; // Aborta a injeção cega no banco!
      }

      let objetoJson = JSON.parse(jsonText);

      if (objetoJson.tipo_importacao !== 'flashcard' || !objetoJson.dados) {
        throw new Error("O motor não retornou o formato estruturado correto.");
      }

      let arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      
      let targetDisciplineId = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);
      let targetTopicId = ctx.type === 'topic' ? ctx.id : null;
      let targetNotebookId = ctx.type === 'notebook' ? ctx.id : null;

      let payloadParaSalvar = arrayDados.map((item: any) => ({
        discipline_id: targetDisciplineId,
        topic_id: targetTopicId,
        type: 'flashcard',
        content: JSON.stringify({ type: 'flashcard', front: item.frente, back: item.verso }),
        metadata: JSON.stringify({ source: `Nob IA (${selectedProvider})`, imported_at: new Date().toISOString() })
      }));

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const p of payloadParaSalvar) {
           const record = await database.get('questions').create((q: any) => {
             q.disciplineId = p.discipline_id;
             q.topicId = p.topic_id;
             q.type = p.type;
             q.content = p.content;
             q.metadata = p.metadata;
           });
           insertedIds.push(record.id);
        }

        if (ctx.type === 'notebook' && targetNotebookId && insertedIds.length > 0) {
          for (const id of insertedIds) {
             await database.get('notebook_items').create((ni: any) => {
               ni.notebookId = targetNotebookId;
               ni.itemId = id;
             });
          }
        }
      });

      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `✅ **Operação Concluída!** Foram fabricados e injetados **${insertedIds.length} flashcards** diretamente na pasta **${ctx.name}**. O que deseja fazer agora?`,
        actions: [
          { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'flashcard' } },
          { type: 'view_folder', payload: { context: ctx, module: 'flashcard' } }
        ]
      }]);

    } catch (error: any) {
      console.error("Erro na Fábrica:", error);
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `⚠️ **Falha na Produção:** Não foi possível injetar os flashcards. O LLM pode ter devolvido o texto fora do padrão. Detalhe: ${error.message}` 
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE QUESTÕES: MÚLTIPLA ESCOLHA
  // ============================================================================
  const handleGenerateMultipleChoice = async (temaOverride?: string, qtyOverride?: number, extractAll?: boolean, ctxOverride?: ContextData, origemOverride?: string, fileAttachments: any[] = []) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `⚠️ **Atenção:** Selecione uma **Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo antes de gerar questões.` 
      }]);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `⚠️ **Faltou o comando!** Digite a quantidade e o tema (ex: "Gere 5 questões de múltipla escolha") e clique no botão.` 
      }]);
      setIsActionMenuOpen(false);
      return;
    }

    const quantidadeFinal = qtyOverride || Math.max(1, Math.min(parseInt(temaRaw.match(/\d+/)?.[0] || '5', 10), 20));
    const msgQtd = extractAll ? 'TODAS as questão(ões) possíveis' : `${quantidadeFinal} questão(ões)`;

    setIsActionMenuOpen(false);
    setInputText('');
    setIsTyping(true);

    const msgs: Message[] = [];
    if (!temaOverride) msgs.push({ id: Date.now().toString() + '-user', role: 'user', text: temaRaw });
    msgs.push({ id: Date.now().toString() + '-start', role: 'nob', text: `⚙️ **Fábrica Iniciada:** Elaborando **${msgQtd} de múltipla escolha** para **${ctx.name}**. Aguarde...` });
    setMessages(prev => [...prev, ...msgs]);

    // Ajuste dinâmico do comportamento da IA com base na Origem
   let comportamentIA = "Crie questões inéditas usando sua base de conhecimento ampla.";
    if (origemOverride === 'extrair_pdf') {
       if (extractAll) {
         comportamentIA = `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia TODAS as informações correspondentes que existirem no documento. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens. Sua única missão é ler o documento fornecido na base e TRANSCREVER as questões que já existem lá para o formato JSON. NÃO invente alternativas novas, NÃO altere o texto original. Não há limite máximo, varra até o fim.`;
       } else {
         comportamentIA = `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia APENAS o que existir no documento. Se eu pedir ${quantidadeFinal} itens mas só existirem menos no texto, retorne APENAS os que existem. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens. Sua única missão é ler o documento fornecido na base e TRANSCREVER as questões que já existem lá para o formato JSON. NÃO invente alternativas novas, NÃO altere o texto original.`;
       }
    comportamentIA += `\n🚨 REGRA DE IMAGENS E GRÁFICOS: Se no material original a questão exigir análise de uma imagem, tirinha, tabela ou gráfico que você não consegue ler, NÃO tente adivinhar. Insira EXATAMENTE a tag [IMAGEM_PENDENTE] no meio do texto (enunciado, alternativa ou justificativa) onde a imagem deveria estar, preservando o resto da estrutura JSON intacta.`;
    } else if (origemOverride === 'gerar_pdf') {
       comportamentIA = "ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base de conhecimento para criar questões novas inspiradas nele. Não copie literalmente e não use fontes externas.";
    }

    try {
      const secretPrompt = `Atue como um examinador sênior de bancas de concurso público (como FGV, Cebraspe, FCC). Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      ${extractAll ? 'Você deve formatar TODAS as questões de múltipla escolha (com alternativas completas) que conseguir extrair sobre o assunto.' : `Você deve formatar exatamente ${quantidadeFinal} questões de múltipla escolha (com 5 alternativas: A, B, C, D, E) sobre o assunto.`}
      🚨 REGRA DE FORMATAÇÃO E DIDÁTICA: É OBRIGATÓRIO usar tags HTML nativas para melhorar a leitura:
      - No enunciado, use <strong> para as palavras "INCORRETO", "EXCETO", prazos e para focar o núcleo da pergunta.
      - Na justificativa, use <mark> para iluminar onde está o erro/acerto de forma bem didática.
      - Use <ul> e <li> na justificativa se precisar explicar o porquê das outras alternativas estarem erradas.
      O conteúdo visual deve ser de alto rendimento.
      Regra vital: Retorne EXCLUSIVAMENTE um bloco de código em formato JSON, sem nenhum texto antes ou depois. O JSON deve seguir estritamente esta estrutura:
      \`\`\`json
      {
        "tipo_importacao": "multipla_escolha",
        "dados": [
          {
            "enunciado": "Texto completo da questão",
            "alternativas": ["A) ...", "B) ...", "C) ...", "D) ...", "E) ..."],
            "gabarito": "C",
            "justificativa": "Comentário detalhado com o embasamento legal ou doutrinário"
          }
        ]
      }
      \`\`\``;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          files: fileAttachments // <--- MÁGICA: Agora a Fábrica envia o PDF para a IA!
        })
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        throw new Error("O servidor falhou ao processar o arquivo (Verifique se o terminal foi reiniciado ou se o arquivo é muito grande).");
      }
      
      if (!data.success) throw new Error(data.error);

      let jsonText = data.text.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // === MÁGICA: TELETRANSPORTE IMEDIATO PARA O IMPORTADOR ===
      if (jsonText.includes('[IMAGEM_PENDENTE]')) {
         // 1. Salva o rascunho na gaveta do navegador
         localStorage.setItem('reino_import_draft', jsonText);
         
         // 2. Avisa o usuário e sai do Chat imediatamente
         alert("📸 Imagens Detectadas na extração!\n\nEstou te enviando para a tela de Importação Inteligente para você inserir as imagens.");
         
         // 3. Dispara um sinal universal (Caso o seu Dashboard queira interceptar para mudar de aba automaticamente)
         window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
         
         handleSafeClose();
         return; // Aborta a injeção cega no banco!
      }

      let objetoJson = JSON.parse(jsonText);

      if (objetoJson.tipo_importacao !== 'multipla_escolha' || !objetoJson.dados) {
        throw new Error("O motor não retornou o formato estruturado correto para múltipla escolha.");
      }

      let arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      
      let targetDisciplineId = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);
      let targetTopicId = ctx.type === 'topic' ? ctx.id : null;
      let targetNotebookId = ctx.type === 'notebook' ? ctx.id : null;

      let payloadParaSalvar = arrayDados.map((item: any) => {
        const opcoesMapeadas = item.alternativas.map((alt: string) => ({
          id: alt.charAt(0).toUpperCase(),
          text: alt.substring(3).trim()
        }));
        return {
          discipline_id: targetDisciplineId,
          topic_id: targetTopicId,
          type: 'multiple_choice',
          content: JSON.stringify({
            prompt: item.enunciado,
            options: opcoesMapeadas,
            correct_answer: [item.gabarito.toUpperCase()],
            explanation: item.justificativa || ''
          }),
          metadata: JSON.stringify({ source: `Nob IA (${selectedProvider})`, imported_at: new Date().toISOString() })
        };
      });

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const p of payloadParaSalvar) {
           const record = await database.get('questions').create((q: any) => {
             q.disciplineId = p.discipline_id;
             q.topicId = p.topic_id;
             q.type = p.type;
             q.content = p.content;
             q.metadata = p.metadata;
           });
           insertedIds.push(record.id);
        }

        if (ctx.type === 'notebook' && targetNotebookId && insertedIds.length > 0) {
          for (const id of insertedIds) {
             await database.get('notebook_items').create((ni: any) => {
               ni.notebookId = targetNotebookId;
               ni.itemId = id;
             });
          }
        }
      });

      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `✅ **Operação Concluída!** Foram criadas e injetadas **${insertedIds.length} questões de múltipla escolha** na pasta **${ctx.name}**. O que deseja fazer agora?`,
        actions: [
          { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'questions' } },
          { type: 'view_folder', payload: { context: ctx, module: 'question' } }
        ]
      }]);

    } catch (error: any) {
      console.error("Erro na Fábrica de Múltipla Escolha:", error);
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `⚠️ **Falha na Produção:** Erro ao processar o JSON das questões. Detalhe: ${error.message}` 
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE QUESTÕES: CERTO OU ERRADO
  // ============================================================================
  const handleGenerateTrueFalse = async (temaOverride?: string, qtyOverride?: number, extractAll?: boolean, ctxOverride?: ContextData, origemOverride?: string, fileAttachments: any[] = []) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `⚠️ **Atenção:** Selecione uma **Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo antes de gerar questões.` 
      }]);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `⚠️ **Faltou o comando!** Digite a quantidade e o tema e clique no botão.` 
      }]);
      setIsActionMenuOpen(false);
      return;
    }

    const quantidadeFinal = qtyOverride || Math.max(1, Math.min(parseInt(temaRaw.match(/\d+/)?.[0] || '10', 10), 25));
    const msgQtd = extractAll ? 'TODOS os itens possíveis' : `${quantidadeFinal} item(ns)`;

    setIsActionMenuOpen(false);
    setInputText('');
    setIsTyping(true);

    const msgs: Message[] = [];
    if (!temaOverride) msgs.push({ id: Date.now().toString() + '-user', role: 'user', text: temaRaw });
    msgs.push({ id: Date.now().toString() + '-start', role: 'nob', text: `⚙️ **Fábrica Iniciada:** Elaborando **${msgQtd} de Certo ou Errado** para **${ctx.name}**. Aguarde...` });
    setMessages(prev => [...prev, ...msgs]);

    let comportamentIA = "Crie assertivas inéditas usando sua base de conhecimento ampla. Nas questões, é OBRIGATÓRIO incluir TODO o texto de comando e contexto que antecede a assertiva, removendo apenas a numeração.";
    if (origemOverride === 'extrair_pdf') {
       if (extractAll) {
         comportamentIA = `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia TODAS as questões correspondentes que existirem no documento. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens. Lembre-se: é OBRIGATÓRIO incluir TODO o comando e contexto que antecede a assertiva (Ex: 'Com base na lei X, julgue o item. Assertiva...'), removendo apenas a numeração. Não há limite máximo, varra até o fim.`;
       } else {
         comportamentIA = `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia APENAS o que existir no documento. Se eu pedir ${quantidadeFinal} itens mas só existirem menos no texto, retorne APENAS os que existem. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens. Lembre-se: é OBRIGATÓRIO incluir TODO o comando e contexto que antecede a assertiva (Ex: 'Com base na lei X, julgue o item. Assertiva...'), removendo apenas a numeração.`;
       }
    comportamentIA += `\n🚨 REGRA DE IMAGENS E GRÁFICOS: Se no material original a questão exigir análise de uma imagem, tirinha, tabela ou gráfico que você não consegue ler, NÃO tente adivinhar. Insira EXATAMENTE a tag [IMAGEM_PENDENTE] no meio do texto (enunciado ou justificativa) onde a imagem deveria estar, preservando o resto da estrutura JSON intacta.`;
    } else if (origemOverride === 'gerar_pdf') {
       comportamentIA = "ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base de conhecimento para criar assertivas novas inspiradas nele. Não use fontes externas.";
    }

    try {
      const secretPrompt = `Atue como um examinador sênior do Cebraspe (Cespe). Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      ${extractAll ? 'Você deve formatar TODAS as assertivas do tipo CERTO ou ERRADO encontradas sobre o assunto, explorando pegadinhas de prazos, exceções e letra de lei.' : `Você deve formatar exatamente ${quantidadeFinal} assertivas inéditas do tipo CERTO ou ERRADO sobre o assunto, explorando pegadinhas de prazos, exceções e letra de lei.`}
      🚨 REGRA DE FORMATAÇÃO E DIDÁTICA: É OBRIGATÓRIO usar tags HTML nativas para melhorar a leitura visual:
      - Na assertiva, use <strong> nos núcleos de verbo e em palavras absolutas ("SEMPRE", "NUNCA", "APENAS").
      - Na justificativa, use <mark> para iluminar a palavra exata que tornou o item errado ou a fundamentação que o torna certo.
      Regra vital: Retorne EXCLUSIVAMENTE um bloco de código em formato JSON, sem nenhum texto antes ou depois. O JSON deve seguir estritamente esta estrutura:
      \`\`\`json
      {
        "tipo_importacao": "certo_errado",
        "dados": [
          {
            "pergunta": "Texto da assertiva aqui.",
            "resposta": "Certo",
            "justificativa": "Breve comentário com o embasamento legal ou jurisprudencial."
          }
        ]
      }
      \`\`\``;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          files: fileAttachments
        })
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        throw new Error("O servidor falhou ao processar o arquivo (Verifique se o terminal foi reiniciado ou se o arquivo é muito grande).");
      }
      
      if (!data.success) throw new Error(data.error);

      let jsonText = data.text.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // === MÁGICA: TELETRANSPORTE IMEDIATO PARA O IMPORTADOR ===
      if (jsonText.includes('[IMAGEM_PENDENTE]')) {
         // 1. Salva o rascunho na gaveta do navegador
         localStorage.setItem('reino_import_draft', jsonText);
         
         // 2. Avisa o usuário e sai do Chat imediatamente
         alert("📸 Imagens Detectadas na extração!\n\nEstou te enviando para a tela de Importação Inteligente para você inserir as imagens.");
         
         // 3. Dispara um sinal universal (Caso o seu Dashboard queira interceptar para mudar de aba automaticamente)
         window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
         
         handleSafeClose();
         return; // Aborta a injeção cega no banco!
      }

      let objetoJson = JSON.parse(jsonText);

      if (objetoJson.tipo_importacao !== 'certo_errado' || !objetoJson.dados) {
        throw new Error("O motor não retornou o formato estruturado correto para certo/errado.");
      }

      let arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      
      let targetDisciplineId = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);
      let targetTopicId = ctx.type === 'topic' ? ctx.id : null;
      let targetNotebookId = ctx.type === 'notebook' ? ctx.id : null;

      let payloadParaSalvar = arrayDados.map((item: any) => ({
        discipline_id: targetDisciplineId,
        topic_id: targetTopicId,
        type: 'true_false',
        content: JSON.stringify({
          prompt: item.pergunta,
          options: [ { id: 'C', text: 'Certo' }, { id: 'E', text: 'Errado' } ],
          correct_answer: [item.resposta.toUpperCase().startsWith('C') ? 'C' : 'E'],
          explanation: item.justificativa || ''
        }),
        metadata: JSON.stringify({ source: `Nob IA (${selectedProvider})`, imported_at: new Date().toISOString() })
      }));

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const p of payloadParaSalvar) {
           const record = await database.get('questions').create((q: any) => {
             q.disciplineId = p.discipline_id;
             q.topicId = p.topic_id;
             q.type = p.type;
             q.content = p.content;
             q.metadata = p.metadata;
           });
           insertedIds.push(record.id);
        }

        if (ctx.type === 'notebook' && targetNotebookId && insertedIds.length > 0) {
          for (const id of insertedIds) {
             await database.get('notebook_items').create((ni: any) => {
               ni.notebookId = targetNotebookId;
               ni.itemId = id;
             });
          }
        }
      });

      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `✅ **Operação Concluída!** Foram criadas e injetadas **${insertedIds.length} assertivas (Certo/Errado)** na pasta **${ctx.name}**. O que deseja fazer agora?`,
        actions: [
          { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'questions' } },
          { type: 'view_folder', payload: { context: ctx, module: 'question' } }
        ]
      }]);

    } catch (error: any) {
      console.error("Erro na Fábrica de Certo/Errado:", error);
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `⚠️ **Falha na Produção:** Erro ao processar o JSON de Certo/Errado. Detalhe: ${error.message}` 
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE CONTEÚDO: MAPA MENTAL
  // ============================================================================
  const handleGenerateMindMap = async (temaOverride?: string, ctxOverride?: ContextData, origemOverride?: string, fileAttachments: any[] = []) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Atenção:** Selecione uma **Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo antes de gerar mapas mentais.` }]);
      setIsActionMenuOpen(false); return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Faltou o comando!** Digite sobre o que você quer o mapa (ex: "Mapa mental sobre Licitações") e clique no botão.` }]);
      setIsActionMenuOpen(false); return;
    }

    setIsActionMenuOpen(false); setInputText(''); setIsTyping(true);
    const msgs: Message[] = [];
    if (!temaOverride) msgs.push({ id: Date.now().toString() + '-user', role: 'user', text: temaRaw });
    msgs.push({ id: Date.now().toString() + '-start', role: 'nob', text: `⚙️ **Fábrica Iniciada:** Projetando a estrutura do **Mapa Mental** para **${ctx.name}**. Aguarde...` });
    setMessages(prev => [...prev, ...msgs]);

    let comportamentIA = "Crie um mapa mental inédito e aprofundado usando sua base de conhecimento.";
    if (origemOverride === 'extrair_pdf') {
       comportamentIA = "ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia os tópicos estruturais exatos do documento anexo e os transforme em um mapa mental JSON fiel ao texto original. NÃO invente tópicos que não estão no texto.";
    } else if (origemOverride === 'gerar_pdf') {
       comportamentIA = "ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base para deduzir a estrutura do mapa mental. Sintetize as ideias principais dele.";
    }

    try {
      const secretPrompt = `Atue como um especialista em aprendizado e sintetização visual. Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      Crie 1 mapa mental aprofundado e muito bem estruturado sobre o tema central.
      Regra vital: Retorne EXCLUSIVAMENTE um bloco de código em formato JSON, sem nenhum texto antes ou depois. O JSON deve seguir estritamente esta estrutura:
      \`\`\`json
      {
        "tipo_importacao": "mapa_mental",
        "dados": [
          {
            "tema_central": "Nome do Tema Principal",
            "ramos": [
              {
                "topico": "Nome do Subtópico principal",
                "detalhes": ["Informação crucial 1", "Informação crucial 2"]
              }
            ]
          }
        ]
      }
      \`\`\``;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          files: fileAttachments
        })
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        throw new Error("O servidor falhou ao processar o arquivo (Verifique se o terminal foi reiniciado ou se o arquivo é muito grande).");
      }
      
      if (!data.success) throw new Error(data.error);

      let jsonText = data.text.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // === MÁGICA: TELETRANSPORTE IMEDIATO PARA O IMPORTADOR ===
      if (jsonText.includes('[IMAGEM_PENDENTE]')) {
         // 1. Salva o rascunho na gaveta do navegador
         localStorage.setItem('reino_import_draft', jsonText);
         
         // 2. Avisa o usuário e sai do Chat imediatamente
         alert("📸 Imagens Detectadas na extração!\n\nEstou te enviando para a tela de Importação Inteligente para você inserir as imagens.");
         
         // 3. Dispara um sinal universal (Caso o seu Dashboard queira interceptar para mudar de aba automaticamente)
         window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
         
         handleSafeClose();
         return; // Aborta a injeção cega no banco!
      }

      let objetoJson = JSON.parse(jsonText);

      if (objetoJson.tipo_importacao !== 'mapa_mental' || !objetoJson.dados) throw new Error("Formato JSON inválido para Mapa Mental.");

      let arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      let targetDisciplineId = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);
      let targetTopicId = ctx.type === 'topic' ? ctx.id : null;
      let targetNotebookId = ctx.type === 'notebook' ? ctx.id : null;

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
           const { nodes, edges } = convertMindMapJsonToNodes(item.tema_central, item.ramos);
           const record = await database.get('questions').create((q: any) => {
             q.disciplineId = targetDisciplineId;
             q.topicId = targetTopicId;
             q.type = 'mindmap';
             q.name = item.tema_central;
             q.content = JSON.stringify({ prompt: item.tema_central, nodes: nodes, edges: edges, edgeStyle: 'smoothstep' });
             q.metadata = JSON.stringify({ source: `Nob IA (${selectedProvider})`, imported_at: new Date().toISOString() });
           });
           insertedIds.push(record.id);
        }
        if (ctx.type === 'notebook' && targetNotebookId && insertedIds.length > 0) {
          for (const id of insertedIds) { await database.get('notebook_items').create((ni: any) => { ni.notebookId = targetNotebookId; ni.itemId = id; }); }
        }
      });

      // O MixPlayer não reproduz mapas mentais, então habilitamos apenas a "Lupa" para visualizar a pasta
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `✅ **Mapa Construído!** Um mapa mental estruturado foi injetado na pasta **${ctx.name}**. O que deseja fazer agora?`,
        actions: [
          { type: 'view_folder', payload: { context: ctx, module: 'mindmap' } }
        ]
      }]);
    } catch (error: any) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Falha na Produção:** Erro ao processar o JSON do Mapa. Detalhe: ${error.message}` }]);
    } finally { setIsTyping(false); }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE CONTEÚDO: NOTA DE ESTUDO (RESUMO)
  // ============================================================================
  const handleGenerateNote = async (temaOverride?: string, ctxOverride?: ContextData, origemOverride?: string, fileAttachments: any[] = []) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Atenção:** Selecione uma **Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo antes de gerar notas de estudo.` }]);
      setIsActionMenuOpen(false); return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Faltou o comando!** Digite sobre o que você quer o resumo.` }]);
      setIsActionMenuOpen(false); return;
    }

    setIsActionMenuOpen(false); setInputText(''); setIsTyping(true);
    const msgs: Message[] = [];
    if (!temaOverride) msgs.push({ id: Date.now().toString() + '-user', role: 'user', text: temaRaw });
    msgs.push({ id: Date.now().toString() + '-start', role: 'nob', text: `⚙️ **Fábrica Iniciada:** Redigindo uma **Nota de Estudo** para **${ctx.name}**. Aguarde...` });
    setMessages(prev => [...prev, ...msgs]);

    let comportamentIA = "Crie um resumo teórico inédito e elegante usando sua base de conhecimento.";
    if (origemOverride === 'extrair_pdf') {
       comportamentIA = "ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia o texto do documento fornecido e o formate em HTML estruturado, mantendo a literalidade das informações originais.";
    } else if (origemOverride === 'gerar_pdf') {
       comportamentIA = "ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base para redigir a Nota de Estudo. Sintetize e reescreva o conteúdo de forma didática.";
    }

    try {
      const secretPrompt = `Atue como um professor de cursinho focado em alto rendimento. Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      Crie 1 resumo teórico elegante, aprofundado e estruturado em formato de "Nota de Estudo" (Página de Livro).
      O conteúdo DEVE SER ENVIADO EM HTML limpo (usando <h2>, <h3>, <ul>, <li>, <strong>, <blockquote>).
      Regra vital: Retorne EXCLUSIVAMENTE um bloco de código em formato JSON, sem nenhum texto antes ou depois. O JSON deve seguir estritamente esta estrutura:
      \`\`\`json
      {
        "tipo_importacao": "nota_estudo",
        "dados": [
          {
            "titulo": "Título do Resumo",
            "html": "<h2>Introdução</h2><p>Texto do resumo aqui...</p><h3>Subtópico</h3><ul><li>Ponto 1</li></ul><blockquote>Citação de lei ou doutrina</blockquote>"
          }
        ]
      }
      \`\`\``;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          files: fileAttachments
        })
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (e) {
        throw new Error("O servidor falhou ao processar o arquivo (Verifique se o terminal foi reiniciado ou se o arquivo é muito grande).");
      }
      
      if (!data.success) throw new Error(data.error);

      let jsonText = data.text.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // === MÁGICA: TELETRANSPORTE IMEDIATO PARA O IMPORTADOR ===
      if (jsonText.includes('[IMAGEM_PENDENTE]')) {
         // 1. Salva o rascunho na gaveta do navegador
         localStorage.setItem('reino_import_draft', jsonText);
         
         // 2. Avisa o usuário e sai do Chat imediatamente
         alert("📸 Imagens Detectadas na extração!\n\nEstou te enviando para a tela de Importação Inteligente para você inserir as imagens.");
         
         // 3. Dispara um sinal universal (Caso o seu Dashboard queira interceptar para mudar de aba automaticamente)
         window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
         
         handleSafeClose();
         return; // Aborta a injeção cega no banco!
      }

      let objetoJson = JSON.parse(jsonText);

      if (objetoJson.tipo_importacao !== 'nota_estudo' || !objetoJson.dados) throw new Error("Formato JSON inválido para Nota de Estudo.");

      let arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      let targetDisciplineId = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);
      let targetTopicId = ctx.type === 'topic' ? ctx.id : null;
      let targetNotebookId = ctx.type === 'notebook' ? ctx.id : null;

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
           const record = await database.get('questions').create((q: any) => {
             q.disciplineId = targetDisciplineId;
             q.topicId = targetTopicId;
             q.type = 'note';
             q.name = item.titulo;
             q.content = JSON.stringify({ title: item.titulo, rawText: item.html });
             q.metadata = JSON.stringify({ source: `Nob IA (${selectedProvider})`, imported_at: new Date().toISOString() });
           });
           insertedIds.push(record.id);
        }
        if (ctx.type === 'notebook' && targetNotebookId && insertedIds.length > 0) {
          for (const id of insertedIds) { await database.get('notebook_items').create((ni: any) => { ni.notebookId = targetNotebookId; ni.itemId = id; }); }
        }
      });

      // O MixPlayer não reproduz notas de estudo, então habilitamos apenas a "Lupa" para visualizar a pasta
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), 
        role: 'nob', 
        text: `✅ **Resumo Criado!** Uma Nota de Estudo completa foi injetada na pasta **${ctx.name}**. O que deseja fazer agora?`,
        actions: [
          { type: 'view_folder', payload: { context: ctx, module: 'note' } }
        ]
      }]);
    } catch (error: any) {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Falha na Produção:** Erro ao processar o JSON da Nota. Detalhe: ${error.message}` }]);
    } finally { setIsTyping(false); }
  };

  // ============================================================================
  // GUARDIÃO DE ARQUIVOS (CRUD ESPACIAL)
  // ============================================================================
  const handleDeleteItem = async (itemId: string) => {
    try {
      await database.write(async () => {
        const record = await database.get('questions').find(itemId);
        await record.markAsDeleted();
        // Limpa as ligações de caderno se existirem
        const nbItems = await database.get('notebook_items').query(Q.where('item_id', itemId)).fetch();
        for (const nb of nbItems) await nb.markAsDeleted();
      });
      setMessages(prev => [...prev, { id: `${Date.now()}-${itemId}-success`, role: 'nob', text: `✅ Arquivo **excluído** permanentemente da base de dados.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: `${Date.now()}-${itemId}-err`, role: 'nob', text: `⚠️ Falha ao excluir item: ${e.message}` }]);
    }
  };

  const handleClearFolder = async (ctxOverride?: ContextData) => {
    const ctx = ctxOverride || activeContext;
    if (ctx.type === 'livre') return;
    try {
      await database.write(async () => {
        let qQuery: any[] = [];
        if (ctx.type === 'notebook') {
          const nItems = await database.get('notebook_items').query(Q.where('notebook_id', ctx.id)).fetch();
          for (const nb of nItems) await nb.markAsDeleted(); 
        } else if (ctx.type === 'topic') {
          qQuery = [Q.where('topic_id', ctx.id)];
        } else if (ctx.type === 'discipline') {
          qQuery = [Q.where('discipline_id', ctx.id)];
        }
        
        if (qQuery.length > 0) {
           const items = await database.get('questions').query(...qQuery).fetch();
           for (const item of items) await item.markAsDeleted();
        }
      });
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-success`, role: 'nob', text: `🧹 A pasta **${ctx.name}** foi completamente esvaziada.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-err`, role: 'nob', text: `⚠️ Falha ao limpar pasta: ${e.message}` }]);
    }
  };

  const handleMoveCopyItem = async (itemId: string, targetName: string, action: 'move' | 'copy') => {
    try {
      const term = targetName.toLowerCase().trim();
      let targetId = null; let targetType = null;

      // Busca super inteligente do destino (Encontra a pasta apenas pelo nome)
      const nbs = await database.get('notebooks').query().fetch();
      let found = nbs.find((n: any) => n.name.toLowerCase().includes(term));
      if (found) { targetId = found.id; targetType = 'notebook'; }
      else {
        const discs = await database.get('disciplines').query().fetch();
        found = discs.find((d: any) => d.name.toLowerCase().includes(term));
        if (found) { targetId = found.id; targetType = 'discipline'; }
      }

      if (!targetId) {
        setMessages(prev => [...prev, { id: `${Date.now()}-${itemId}-err`, role: 'nob', text: `⚠️ Não encontrei nenhuma pasta ou caderno chamado "${targetName}" para transferir o arquivo.` }]);
        return;
      }

      const record = await database.get('questions').find(itemId);
      
      await database.write(async () => {
        if (action === 'move') {
          if (targetType === 'notebook') {
             await database.get('notebook_items').create((ni: any) => { ni.notebookId = targetId; ni.itemId = itemId; });
          } else {
             await record.update((q: any) => { q.disciplineId = targetId; q.topicId = null; });
          }
        } else {
          const newRecord = await database.get('questions').create((q: any) => {
             const rec = record as any; // Blindagem do TypeScript
             q.type = rec.type; q.content = rec.content; q.metadata = rec.metadata; q.name = rec.name;
             if (targetType === 'discipline') { q.disciplineId = targetId; }
             else { q.disciplineId = rec.disciplineId; q.topicId = rec.topicId; }
          });
          if (targetType === 'notebook') {
             await database.get('notebook_items').create((ni: any) => { ni.notebookId = targetId; ni.itemId = newRecord.id; });
          }
        }
      });
      
      const actName = action === 'move' ? 'movido' : 'copiado';
      setMessages(prev => [...prev, { id: `${Date.now()}-${itemId}-success`, role: 'nob', text: `✅ Arquivo **${actName}** com sucesso para a pasta **${targetName}**!` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: `${Date.now()}-${itemId}-err`, role: 'nob', text: `⚠️ Erro na transferência: ${e.message}` }]);
    }
  };

  // ============================================================================
  // MAESTRO DO TEMPO (PLANNER E TRILHAS)
  // ============================================================================
  const handleCreateTask = async (title: string, dateStr: string, targetName?: string) => {
    try {
      let discId = null;
      if (targetName) {
        const discs = await database.get('disciplines').query().fetch();
        const found = discs.find((d: any) => d.name.toLowerCase().includes(targetName.toLowerCase().trim()));
        if (found) discId = found.id;
      }
      
      await database.write(async () => {
        await database.get('planner_tasks').create((t: any) => {
          t.title = title; t.taskType = 'theory'; t.scheduledDate = dateStr;
          t.isCompleted = false; t.disciplineId = discId;
        });
      });
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-ok`, role: 'nob', text: `✅ Missão **"${title}"** adicionada à sua agenda no dia ${dateStr}.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-err`, role: 'nob', text: `⚠️ Falha ao agendar: ${e.message}` }]);
    }
  };

  const handleRescheduleTask = async (taskId: string, newDateStr: string) => {
    try {
      await database.write(async () => {
        const task = await database.get('planner_tasks').find(taskId);
        await task.update((t: any) => { t.scheduledDate = newDateStr; });
      });
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-ok`, role: 'nob', text: `🗓️ Tarefa remarcada com sucesso para **${newDateStr}**.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-err`, role: 'nob', text: `⚠️ Falha ao remarcar: ${e.message}` }]);
    }
  };

  const handleSmartPostpone = async () => {
    try {
      const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      const todayStr = d.toISOString().split('T')[0];
      
      const pendingTasks = await database.get('planner_tasks').query(Q.where('is_completed', false)).fetch();
      const overdue = pendingTasks.filter((t: any) => t.scheduledDate < todayStr);
      
      if (overdue.length === 0) {
        setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-info`, role: 'nob', text: `✅ Você não tem tarefas atrasadas no momento! Tudo em dia.` }]);
        return;
      }

      await database.write(async () => {
        for (const task of overdue) {
          await task.update((t: any) => { t.scheduledDate = todayStr; });
        }
      });
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-ok`, role: 'nob', text: `⏩ Reorganização concluída! **${overdue.length} tarefas atrasadas** foram trazidas para a sua pauta de hoje.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-err`, role: 'nob', text: `⚠️ Erro ao auto-ajustar agenda: ${e.message}` }]);
    }
  };

  const handleCreateTrackPlan = async (trackName: string, disciplinesList: string[], startDateStr: string, endDateStr: string) => {
    try {
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-start`, role: 'nob', text: `🏗️ Construindo a trilha **${trackName}** e distribuindo matérias pela sua agenda...` }]);
      
      await database.write(async () => {
        // 1. Cria a Trilha
        const newTrack = await database.get('tracks').create((t: any) => { t.name = trackName; });
        
        // 2. Cria as Disciplinas
        const discIds: string[] = [];
        for (const dName of disciplinesList) {
           const newD = await database.get('disciplines').create((d: any) => { d.name = dName; d.trackId = newTrack.id; });
           discIds.push(newD.id);
        }
        
        // 3. Distribuição Linear Simplificada de Tarefas
        const start = new Date(startDateStr); start.setMinutes(start.getMinutes() + start.getTimezoneOffset());
        const end = new Date(endDateStr); end.setMinutes(end.getMinutes() + end.getTimezoneOffset());
        
        let currentDate = new Date(start);
        let discIndex = 0;
        
        while (currentDate <= end && discIds.length > 0) {
           const dateStr = currentDate.toISOString().split('T')[0];
           const currentDiscId = discIds[discIndex % discIds.length];
           const discName = disciplinesList[discIndex % disciplinesList.length];
           
           // Otimização de estudos: Ignora os domingos (0) para descanso
           if (currentDate.getDay() !== 0) {
             await database.get('planner_tasks').create((t: any) => {
               t.trackId = newTrack.id; t.disciplineId = currentDiscId;
               t.title = `Estudar Teoria: ${discName}`; t.taskType = 'theory';
               t.scheduledDate = dateStr; t.isCompleted = false;
             });
             discIndex++;
           }
           currentDate.setDate(currentDate.getDate() + 1);
        }
      });
      
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-ok`, role: 'nob', text: `🚀 Plano de Estudos **${trackName}** criado com sucesso! As tarefas já estão no seu calendário.` }]);
    } catch (e: any) {
      setMessages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).substr(2, 5)}-err`, role: 'nob', text: `⚠️ Erro ao criar plano de estudos: ${e.message}` }]);
    }
  };

  // ============================================================================
  // ANALISTA DE DESEMPENHO (O Mentor Estratégico 360º)
  // ============================================================================
  const handleAnalyzePerformance = async (scope: 'global' | 'specific', ctxOverride?: ContextData) => {
    const ctx = ctxOverride || activeContext;

    // 1. Validação de Escopo
    if (scope === 'specific' && (ctx.type === 'livre')) {
      setMessages(prev => [...prev, { 
        id: Date.now().toString(), role: 'nob', 
        text: `⚠️ **Atenção:** Para a *Visão Específica*, selecione uma **Trilha, Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo. Ou escolha a Visão Global.` 
      }]);
      setIsActionMenuOpen(false); return;
    }

    setIsActionMenuOpen(false); setInputText(''); setIsTyping(true);
    const scopeName = scope === 'global' ? 'do seu sistema inteiro' : `da pasta/trilha **${ctx.name}**`;
    
    setMessages(prev => [...prev, 
      { id: Date.now().toString(), role: 'user', text: `Faça uma análise de desempenho e planejamento ${scopeName}.` },
      { id: (Date.now() + 1).toString(), role: 'nob', text: `🔍 **Varredura 360º Ativada:** Cruzando seus acertos com o seu cronograma e metas da agenda... Preparando diagnóstico estratégico. Aguarde...` }
    ]);

    try {
      // Data atual formatada para bater com o banco (YYYY-MM-DD)
      const d = new Date();
      d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      const todayStr = d.toISOString().split('T')[0];

      let promptData = "";

      if (scope === 'global') {
        // ==========================================
        // VISÃO GLOBAL (Estatísticas + Planner Completo)
        // ==========================================
        const statsData = await database.get('user_stats').query().fetch();
        const userStats = statsData.length > 0 ? statsData[0] : null;
        
        const qData = await database.get('question_attempts').query().fetch();
        const totalAttempts = qData.length;
        const correctAttempts = qData.filter((a: any) => a.isCorrect).length;
        const globalAccuracy = totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0;

        // Mineração do Planner Global
        const allPendingTasks = await database.get('planner_tasks').query(Q.where('is_completed', false)).fetch();
        const overdueTasks = allPendingTasks.filter((t: any) => t.scheduledDate < todayStr);
        
        promptData = `
          ESCOPO: GLOBAL (O aluno quer uma análise sistêmica da sua preparação atual).
          
          DADOS DE DESEMPENHO (ACERTOS E ERROS):
          - Nível ELO (XP): ${userStats ? (userStats as any).globalElo : 1000}
          - Total de Questões Resolvidas Historicamente: ${totalAttempts}
          - Taxa Global de Acertos Atual: ${globalAccuracy}%
          
          DADOS DE COMPORTAMENTO E CRONOGRAMA (AGENDA):
          - Tarefas totais pendentes no Planner: ${allPendingTasks.length}
          - TAREFAS ATRASADAS (Acumuladas no Backlog): ${overdueTasks.length} tarefas.
        `;
      } else {
        // ==========================================
        // VISÃO ESPECÍFICA (Foco na Pasta + Prazos do Edital)
        // ==========================================
        let itemIds: string[] = [];
        let itemsTotal = 0;
        let trackIdForPlanner = null;
        let disciplineIdForPlanner = null;

        if (ctx.type === 'notebook') {
           const nItems = await database.get('notebook_items').query(Q.where('notebook_id', ctx.id)).fetch();
           itemIds = nItems.map((ni: any) => ni.itemId);
           itemsTotal = itemIds.length;
        } else {
           let queryTopic = ctx.type === 'topic' ? Q.where('topic_id', ctx.id) : Q.where('discipline_id', ctx.id);
           const qItems = await database.get('questions').query(queryTopic).fetch();
           itemIds = qItems.map((q: any) => q.id);
           itemsTotal = itemIds.length;
           
           if (ctx.type === 'track') trackIdForPlanner = ctx.id;
           if (ctx.type === 'discipline') disciplineIdForPlanner = ctx.id;
        }

        // Desempenho nas Questões e Flashcards
        const attemptsData = itemIds.length > 0 ? await database.get('question_attempts').query(Q.where('item_id', Q.oneOf(itemIds))).fetch() : [];
        const flashData = itemIds.length > 0 ? await database.get('flashcard_reviews').query(Q.where('item_id', Q.oneOf(itemIds))).fetch() : [];

        const qAttempts = attemptsData.length;
        const qCorrect = attemptsData.filter((a: any) => a.isCorrect).length;
        const qAccuracy = qAttempts > 0 ? Math.round((qCorrect / qAttempts) * 100) : 0;

        let fcLapses = 0; let fcReps = 0;
        flashData.forEach((fc: any) => { fcLapses += (fc.lapses || 0); fcReps += (fc.reps || 1); });

        // Comportamento no Planner e Prazos para este Contexto Específico
        let overdueCount = 0;
        let pendingTheory = 0;
        let pendingReview = 0;
        let daysLeft = 'Não definido ou não aplicável';

        if (trackIdForPlanner || disciplineIdForPlanner) {
          let taskQuery = [];
          if (trackIdForPlanner) taskQuery.push(Q.where('track_id', trackIdForPlanner));
          if (disciplineIdForPlanner) taskQuery.push(Q.where('discipline_id', disciplineIdForPlanner));
          taskQuery.push(Q.where('is_completed', false));
          
          const pendingContextTasks = await database.get('planner_tasks').query(...taskQuery).fetch();
          overdueCount = pendingContextTasks.filter((t: any) => t.scheduledDate < todayStr).length;
          pendingTheory = pendingContextTasks.filter((t: any) => t.taskType === 'theory').length;
          pendingReview = pendingContextTasks.filter((t: any) => t.taskType === 'review').length;

          if (trackIdForPlanner) {
            const plans = await database.get('study_plans').query(Q.where('track_id', trackIdForPlanner), Q.where('is_active', true)).fetch();
            if (plans.length > 0) {
               const endDateStr = (plans[0] as any).endDate;
               if (endDateStr) {
                 const endD = new Date(endDateStr);
                 const todayD = new Date(todayStr);
                 const diffTime = Math.abs(endD.getTime() - todayD.getTime());
                 const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
                 daysLeft = endD >= todayD ? `${diffDays} dias restantes até o fim do plano` : `ATRASADO em ${diffDays} dias do prazo estipulado`;
               }
            }
          }
        }

        promptData = `
          ESCOPO: ESPECÍFICO (Análise da pasta/trilha "${ctx.name}").
          
          DADOS DE DESEMPENHO (ACERTOS E ERROS):
          - Volume de Matéria: ${itemsTotal} itens cadastrados (Questões/Flashcards/Notas).
          - Questões Resolvidas: ${qAttempts} vezes, com taxa de acerto de ${qAccuracy}%.
          - Flashcards: Revisados ${fcReps} vezes. O aluno esqueceu e errou (Lapses) ${fcLapses} vezes.
          
          DADOS DE COMPORTAMENTO E CRONOGRAMA:
          - Tarefas Atrasadas (Backlog) nesta matéria/trilha: ${overdueCount} tarefas pendentes no passado.
          - Perfil do Acúmulo Atual: ${pendingTheory} tarefas de Estudo Teórico pendentes vs ${pendingReview} tarefas de Revisão pendentes.
          - Prazo Final do Plano (Deadlines): ${daysLeft}.
        `;
      }

      // 3. Montagem do Prompt "Coach de Alta Performance"
      const secretPrompt = `Atue como um mentor e estrategista de alta performance focado em resultados (estilo treinador de concursos).
      Cruze os dados de desempenho (notas/acertos) com o comportamento (tarefas/atrasos) que extraí do banco de dados do sistema do aluno:
      ---
      ${promptData}
      ---
      Regras absolutas para a sua resposta:
      1. Escreva uma análise cirúrgica, encorajadora, mas técnica e baseada exclusivamente nestes números reais.
      2. Faça o diagnóstico revelando se o problema atual dele é de BASE DE CONHECIMENTO (baixa taxa de acerto) ou de DISCIPLINA/MÉTODO (muitas tarefas acumuladas, revisões deixadas para trás, prazos apertados).
      3. Formate o texto visualmente bonito para um chat, usando emojis sutis, bullet points, negritos nos números importantes e parágrafos curtos.
      4. Termine a resposta EXATAMENTE com um "Plano de Ação Tático": o que ele deve fazer amanhã para corrigir a rota?`;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', text: secretPrompt }], contextName: ctx.name, provider: selectedProvider })
      });

      const data = await response.json();
      if (!data.success) throw new Error(data.error);

      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: data.text }]);

    } catch (error: any) {
      console.error(error);
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'nob', text: `⚠️ **Análise Abortada:** ${error.message}` }]);
    } finally { setIsTyping(false); }
  };

  // ============================================================================
  // O TREINADOR DE ELITE (RADAR DIÁRIO DO ALUNO)
  // ============================================================================
  const handleDailyCoach = async () => {
    setIsActionMenuOpen(false);
    setInputText('');
    setIsTyping(true);

    setMessages(prev => [...prev, 
      { id: Date.now().toString(), role: 'user', text: `Nob, ative o Radar Diário do Treinador.` },
      { id: (Date.now() + 1).toString(), role: 'nob', text: `🛡️ **Treinador de Elite Ativado:** Coletando suas métricas vitais e processando o seu plano de batalha de hoje. Aguarde...` }
    ]);

    try {
      const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
      const todayStr = d.toISOString().split('T')[0];

      // 1. Mineração de Estatísticas e ELO
      const statsData = await database.get('user_stats').query().fetch();
      const elo = statsData.length > 0 ? (statsData[0] as any).globalElo : 1000;

      // 2. Precisão Histórica de Questões
      const qData = await database.get('question_attempts').query().fetch();
      const totalAttempts = qData.length;
      const correctAttempts = qData.filter((a: any) => a.isCorrect).length;
      const accuracy = totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0;

      // 3. Mineração da Agenda (Missões de Hoje e Atrasos)
      const pendingTasks = await database.get('planner_tasks').query(Q.where('is_completed', false)).fetch();
      const todayTasks = pendingTasks.filter((t: any) => t.scheduledDate === todayStr);
      const overdueTasks = pendingTasks.filter((t: any) => t.scheduledDate < todayStr);

      // 4. Mineração de Revisões Espaçadas (Flashcards)
      // Buscamos flashcards que estão com revisão marcada para hoje ou já atrasados
      const fcReviews = await database.get('flashcard_reviews').query().fetch();
      const dueFlashcards = fcReviews.filter((fc: any) => fc.nextReview && fc.nextReview <= todayStr);

      const promptData = `
        DADOS GLOBAIS DO ALUNO:
        - Nível de Experiência (ELO/XP): ${elo}
        - Total de Questões Respondidas Historicamente: ${totalAttempts}
        - Taxa de Acerto Histórica Atual: ${accuracy}%
        
        MISSÕES TÁTICAS DE HOJE (${todayStr}):
        - Tarefas de Estudo Teórico/Prático Agendadas para Hoje: ${todayTasks.length}
        - Revisões Ativas (Flashcards) Pendentes para Hoje: ${dueFlashcards.length}
        - Tarefas Atrasadas (Backlog Crítico): ${overdueTasks.length} tarefas.
      `;

      // Montagem do Prompt de Mentor Sênior
      const secretPrompt = `Atue como um Treinador de Elite de Concursos Públicos e Mentor de Alta Performance.
      Acabei de acordar e apertar o botão "Radar Diário". Analise friamente as minhas métricas reais coletadas do sistema:
      ---
      ${promptData}
      ---
      Gere o meu "Morning Briefing" (Radar Diário) obedecendo EXATAMENTE esta estrutura (formate com Markdown, emojis e negritos nos dados importantes):
      
      🎯 **Previsão de Aprovação:** (Estime uma probabilidade realista baseada na taxa de acertos e no histórico. Cite 1 forte motivo positivo pelo que estou fazendo bem, e 1 ponto crítico de atenção).
      
      📈 **Meta Diária Inteligente:** (Gere uma meta exata e alcançável para hoje. Exemplo: "✅ 35 questões, ✅ 2 revisões". Calcule isso para limpar o backlog aos poucos, sem me esgotar).
      
      🔋 **Detector de Fadiga e Ritmo:** (Analise a minha carga de hoje. Se eu tiver muitas tarefas ou revisões acumuladas, alerte sobre o risco de fadiga mental e sugira pausas estratégicas ou o método Pomodoro. Se a carga estiver leve, mande eu acelerar o passo e dobrar a meta).
      
      🏆 **Mentor de Aprovação:** (Dê um feedback curto, de altíssimo impacto e "estilo general" usando meu ELO atual e volume de questões para me instigar a vencer a concorrência hoje).
      
      Responda diretamente com o relatório, sem rodeios ou introduções genéricas.`;

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', text: secretPrompt }], contextName: 'Treinador de Elite', provider: selectedProvider })
      });

      const data = await response.json();
      if (!data.success) throw new Error(data.error);

      setMessages(prev => [...prev, { id: Date.now().toString() + '-coach', role: 'nob', text: data.text }]);

    } catch (error: any) {
      console.error(error);
      setMessages(prev => [...prev, { id: Date.now().toString() + '-err', role: 'nob', text: `⚠️ **Falha no Radar:** ${error.message}` }]);
    } finally { 
      setIsTyping(false); 
    }
  };

  // =========================================================================
  // INTERCEPTADOR DE AÇÕES REATIVAS (BOTÕES NO CHAT)
  // =========================================================================
  const handleActionClick = (action: any) => {
    if (action.type === 'play_avulso') {
      // Abre o MixPlayer no MODO AVULSO (Sob demanda, sem misturar a agenda)
      setActiveMix({
        folderId: JSON.stringify({
          currentIndex: 0,
          queue: [{
            isAvulso: true,
            itemIds: action.payload.itemIds,
            discName: 'Treino Gerado sob Demanda'
          }]
        })
      });
    } else if (action.type === 'view_folder') {
      const ctx = action.payload.context;
      const targetModule = action.payload.module; // <--- CAPTURA O MÓDULO ALVO
      
      if (ctx && ctx.type !== 'livre') {
        if (ctx.type === 'notebook') {
            sessionStorage.setItem('reino_pending_navigation', 'notebooks');
            sessionStorage.setItem('reino_folderPath', JSON.stringify([ctx]));
        } else {
            const trackId = ctx.type === 'discipline' ? ctx.track_id : (ctx.type === 'topic' ? ctx.track_id : ctx.id);
            if (trackId) sessionStorage.setItem('reino_activeTrack', trackId);
            sessionStorage.setItem('reino_folderPath', JSON.stringify([ctx]));
        }
        
        // MÁGICA: Grava na sessão qual módulo o Dashboard deve abrir
        if (targetModule) {
            sessionStorage.setItem('reino_pending_category', targetModule);
        }
      }
      handleSafeClose();
    } else if (action.type === 'open_importer') {
       // Salva o código em uma gaveta secreta do navegador para a outra tela buscar
       localStorage.setItem('reino_import_draft', action.payload.json);
       
       // Copia para a área de transferência como backup de segurança extra
       navigator.clipboard.writeText(action.payload.json).catch(()=>{});
       
       alert("✅ Código enviado com sucesso! Feche o chat e abra a aba 'Importação Inteligente (IA)' no seu menu para colar as imagens.");
       handleSafeClose();
    }
  };

  // Componente Reutilizável: O Navegador de Pastas do Contexto
  const ContextNavigator = () => (
    <div className="flex flex-col h-full w-full">
      <div className="rk-sc-seg-wrap flex p-1 rounded-xl gap-1 border mb-3 shrink-0 transition-colors bg-fundo border-borda">
        <button
          type="button"
          data-active={destMode === 'tracks' ? 'true' : 'false'}
          data-tone="sky"
          onClick={() => { setDestMode('tracks'); setDestPath([]); setActiveContext({ id: 'livre', name: 'Modo Livre', type: 'livre' }); }}
          className={`rk-sc-seg-btn flex-1 flex justify-center items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${destMode === 'tracks' ? (isLight ? 'bg-sky-600 text-white shadow-sm' : 'bg-[#00a8e1] text-white shadow-sm') : 'text-opaco hover:text-texto'}`}
        >
          <Crown size={14} /> Trilhas
        </button>
        <button
          type="button"
          data-active={destMode === 'notebooks' ? 'true' : 'false'}
          data-tone="purple"
          onClick={() => { setDestMode('notebooks'); setDestPath([]); setActiveContext({ id: 'livre', name: 'Modo Livre', type: 'livre' }); }}
          className={`rk-sc-seg-btn flex-1 flex justify-center items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${destMode === 'notebooks' ? (isLight ? 'bg-purple-600 text-white shadow-sm' : 'bg-purple-500 text-white shadow-sm') : 'text-opaco hover:text-texto'}`}
        >
          <BookOpen size={14} /> Cadernos
        </button>
      </div>

      {/* CAMINHO DAS PASTAS */}
      <div className="rk-pl-breadcrumb rk-hide-scroll flex gap-2 bg-fundo border border-borda p-2.5 rounded-xl overflow-x-auto mb-3 items-center shrink-0 whitespace-nowrap transition-colors">
        <button type="button" onClick={() => { setDestPath([]); setActiveContext({ id: 'livre', name: 'Modo Livre', type: 'livre' }); }} className={`p-1 rounded transition text-opaco cursor-pointer shrink-0 ${isLight ? 'hover:bg-sky-100 hover:text-sky-600' : 'hover:bg-white/10 hover:text-[#00a8e1]'}`}>
          {destMode === 'tracks' ? <Crown size={16} /> : <BookOpen size={16} />}
        </button>
        {destPath.map((p, i) => (
          <React.Fragment key={p.id}>
            <ChevronRight size={16} className="text-opaco shrink-0 transition-colors" />
            <button type="button" onClick={() => { setDestPath(destPath.slice(0, i + 1)); setActiveContext(p); }} className={`whitespace-nowrap text-xs font-bold transition cursor-pointer shrink-0 ${activeContext.id === p.id ? (isLight ? 'text-sky-600' : 'text-[#00a8e1]') : 'text-texto hover:opacity-70'}`}>
              {p.name}
            </button>
          </React.Fragment>
        ))}
      </div>

      <div className="rk-im-folder-list rk-gm-scroll flex-1 overflow-y-auto bg-fundo rounded-xl border border-borda p-2 relative transition-colors shadow-inner min-h-[180px]">
        {destLoading ? (
          <div className="absolute inset-0 flex items-center justify-center"><Loader2 className={`animate-spin ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} size={24} /></div>
        ) : (
          destFolders.length === 0 ? <p className="text-center mt-8 text-opaco text-xs px-4">Sem subpastas. O contexto alvo atual é <strong>{activeContext.name}</strong>.</p> :
          destFolders.map(f => (
            <button type="button" key={f.id} onClick={() => handleSelectFolder(f)} className={`w-full text-left p-2.5 rounded-lg flex items-center justify-between group transition-colors cursor-pointer border-b border-borda last:border-0 ${activeContext.id === f.id ? (isLight ? 'bg-sky-50 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : (isLight ? 'hover:bg-sky-50' : 'hover:bg-white/5')}`}>
              <div className="flex items-center gap-2.5 truncate">
                {f.type === 'track' ? <Crown size={15} className={`shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} /> : f.type === 'notebook' ? <BookOpen size={15} className={`shrink-0 ${isLight ? 'text-purple-500' : 'text-purple-400'}`} /> : f.type === 'discipline' ? <Folder size={15} className={`shrink-0 ${isLight ? 'text-sky-500' : 'text-[#00a8e1]/80'}`} /> : <FolderOpen size={15} className="text-opaco shrink-0" />}
                <span className="font-bold text-xs truncate">{f.name}</span>
              </div>
              <ChevronRight size={15} className="text-opaco opacity-50 shrink-0" />
            </button>
          ))
        )}
      </div>

      <button type="button" onClick={confirmContextSelection} className={`rk-gm-btn-primary w-full mt-3 py-3 rounded-xl text-xs font-bold text-white transition-all cursor-pointer shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}>
        Confirmar Alvo: {activeContext.name}
      </button>
    </div>
  );

  // =========================================================================
  // ESTÚDIO DE PROMPTS INTEGRADO
  // =========================================================================
  const handleExecutePromptBuilder = () => {
    if (!pbAssunto.trim()) {
       setMessages(prev => [...prev, { id: Date.now().toString()+'-warn', role: 'nob', text: `⚠️ Por favor, digite o **Tema / Assunto** no Estúdio de Prompts.` }]);
       setIsPromptBuilderOpen(false); setIsActionMenuOpen(false); return;
    }

    // Monta a ordem hiper-específica baseada nos filtros
    let ordemAvancada = `${pbAssunto}.`;
    
    if (pbOrigem === 'extrair_pdf') {
      ordemAvancada += ` Extraia as informações do material fornecido. `;
      if (pbExtrairTodas) {
        ordemAvancada += `🚨 ATENÇÃO MÁXIMA (REGRA DE EXTRAÇÃO): Extraia TODAS as informações correspondentes que existirem no documento. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar itens.`;
      } else {
        ordemAvancada += `🚨 ATENÇÃO MÁXIMA (REGRA DE EXTRAÇÃO): Extraia APENAS o que existir no documento. Se eu pedir ${pbQuantidade} itens mas só existirem menos no texto, retorne APENAS o que encontrar. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar questões para tentar atingir a meta.`;
      }
    } else if (pbOrigem === 'gerar_pdf') {
       ordemAvancada += ` Baseie-se exclusivamente no material/PDF fornecido.`;
    }

    if (pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbOrigem !== 'extrair_pdf') {
       if (!pbIneditas) ordemAvancada += ` Quero questões EXCLUSIVAMENTE de provas anteriores, dos anos de ${pbAnos}.`;
       else ordemAvancada += ` Quero questões 100% INÉDITAS criadas por você.`;
    }

    if (pbBanca) ordemAvancada += ` Foque no estilo, vocabulário e pegadinhas da banca ${pbBanca}.`;
    if (pbDificuldade !== 'Qualquer' && pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbOrigem !== 'extrair_pdf') ordemAvancada += ` Nível de dificuldade exigido: ${pbDificuldade}.`;
    if (pbFoco === 'Lei Seca') ordemAvancada += ` Foque na Letra da Lei (prazos, exceções e literais).`;
    if (pbFoco === 'Jurisprudência') ordemAvancada += ` Foque na jurisprudência predominante (Súmulas do STF/STJ).`;
    if (pbFoco === 'Casos Práticos') ordemAvancada += ` Crie as questões utilizando Casos Práticos (Situações Hipotéticas).`;

    setIsPromptBuilderOpen(false); setIsActionMenuOpen(false);

    // Roteia diretamente para a fábrica correspondente!
    switch(pbTipo) {
      case 'certo_errado': handleGenerateTrueFalse(ordemAvancada, pbQuantidade, pbExtrairTodas, undefined, pbOrigem, attachments); break;
      case 'multipla_escolha': handleGenerateMultipleChoice(ordemAvancada, pbQuantidade, pbExtrairTodas, undefined, pbOrigem, attachments); break;
      case 'flashcard': handleGenerateFlashcards(ordemAvancada, pbQuantidade, pbExtrairTodas, undefined, pbOrigem, attachments); break;
      case 'mapa_mental': handleGenerateMindMap(ordemAvancada, undefined, pbOrigem, attachments); break;
      case 'nota_estudo': handleGenerateNote(ordemAvancada, undefined, pbOrigem, attachments); break;
      case 'qualquer': handleExtractLiteral(pbQuantidade, pbExtrairTodas, undefined, ordemAvancada, attachments); break;
    }
  };

  const renderPromptBuilderContent = () => (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1">
        <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Base da Inteligência</label>
        <select value={pbOrigem} onChange={(e) => setPbOrigem(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
          <option value="tema_livre">Modo Livre (qualquer referência)</option>
          <option value="extrair_pdf">Extrair de PDF</option>
          <option value="gerar_pdf">Usar PDF como Base</option>
        </select>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Formato</label>
          <select value={pbTipo} onChange={(e) => setPbTipo(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
            <option value="certo_errado">Certo ou Errado</option>
            <option value="multipla_escolha">Múltipla Escolha</option>
            <option value="flashcard">Flashcards</option>
            <option value="mapa_mental">Mapa Mental</option>
            <option value="nota_estudo">Nota de Estudo</option>
            <option value="qualquer">Qualquer Formato (Misto)</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Tema / Assunto</label>
          <input type="text" value={pbAssunto} onChange={(e) => setPbAssunto(e.target.value)} placeholder="Ex: Atos Administrativos" className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
        </div>
      </div>

      {(pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbOrigem !== 'extrair_pdf') && (
        <div className="rk-im-pb-box flex flex-col gap-2 p-3 rounded-xl border border-borda bg-superficie">
          <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Origem das Questões</label>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer text-texto transition">
              <input type="radio" checked={pbIneditas} onChange={() => setPbIneditas(true)} className={`rk-st-range ${isLight ? 'accent-purple-600' : 'accent-purple-500'}`} /> Inéditas
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer text-texto transition">
              <input type="radio" checked={!pbIneditas} onChange={() => setPbIneditas(false)} className={`rk-st-range ${isLight ? 'accent-purple-600' : 'accent-purple-500'}`} /> Provas Anteriores
            </label>
          </div>
          {!pbIneditas && (
            <input type="text" value={pbAnos} onChange={(e) => setPbAnos(e.target.value)} placeholder="Ex: 2022 a 2024" className={`rk-gm-input w-full bg-fundo border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none mt-1 ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
          )}
        </div>
      )}

      {(pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo') && (
        <div className="flex gap-3">
          <div className="flex flex-col gap-1 flex-1">
            <div className="flex justify-between items-center px-1">
              <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider">Qtd</label>
              {pbOrigem === 'extrair_pdf' && (
                <label className="flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={pbExtrairTodas} onChange={(e) => setPbExtrairTodas(e.target.checked)} className={`rk-st-range ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`} />
                  <span className="text-[9px] font-bold text-opaco uppercase tracking-wider mt-px">Todas</span>
                </label>
              )}
            </div>
            <input type="number" min="1" max="1000" disabled={pbExtrairTodas && pbOrigem === 'extrair_pdf'} value={pbQuantidade} onChange={(e) => setPbQuantidade(Number(e.target.value))} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs font-bold focus:outline-none text-center disabled:opacity-50 transition-colors ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
          </div>
          {pbOrigem !== 'extrair_pdf' && (
            <div className="flex flex-col gap-1 flex-1">
              <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Nível</label>
              <select value={pbDificuldade} onChange={(e) => setPbDificuldade(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                <option value="Qualquer">Qualquer</option>
                <option value="Fácil">Fácil</option>
                <option value="Média">Média</option>
                <option value="Alta">Alta / Avançada</option>
              </select>
            </div>
          )}
        </div>
      )}

      {(pbTipo !== 'mapa_mental' && pbTipo !== 'nota_estudo' && pbOrigem !== 'extrair_pdf') && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Foco Teórico</label>
            <select value={pbFoco} onChange={(e) => setPbFoco(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
              <option value="Geral">Misto (Lei, Dout. e Juris.)</option>
              <option value="Lei Seca">Lei Seca (Letra da Lei)</option>
              <option value="Jurisprudência">Jurisprudência (Súmulas)</option>
              <option value="Casos Práticos">Casos Práticos</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Banca (Opcional)</label>
            <input type="text" value={pbBanca} onChange={(e) => setPbBanca(e.target.value)} placeholder="Ex: Cebraspe, FGV" className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
          </div>
        </div>
      )}

      <button type="button" onClick={handleExecutePromptBuilder} className={`rk-gm-btn-primary w-full mt-2 py-3 rounded-xl text-xs font-bold text-white transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer ${isLight ? 'bg-purple-600 hover:bg-purple-700' : 'bg-purple-500 hover:bg-purple-400'}`}>
        <Wand2 size={16} /> Gerar com NOB
      </button>
    </div>
  );

  // =========================================================================
  // ESTRUTURADOR DE EDITAL INTEGRADO (TRACK PLANNER)
  // =========================================================================
  const handleGenerateTrackFromBuilder = async () => {
    if (!tbConcurso.trim()) {
      setMessages(prev => [...prev, { id: Date.now().toString()+'-warn', role: 'nob', text: `⚠️ Digite o Concurso/Banca para iniciar.` }]);
      return;
    }

    setIsTrackBuilderOpen(false); setIsActionMenuOpen(false); setInputText(''); setIsTyping(true);

    const msgs: Message[] = [];
    msgs.push({ id: Date.now().toString()+'-start', role: 'nob', text: `🏗️ **Construindo Edital:** Mapeando a trilha para **${tbConcurso}** ${tbCargo ? `(${tbCargo})` : ''}...` });
    setMessages(prev => [...prev, ...msgs]);

    try {
      let secretPrompt = `Atue como Especialista em Concursos. Crie a árvore completa de disciplinas e assuntos do conteúdo programático para o concurso: ${tbConcurso}`;
      if (tbCargo) secretPrompt += ` (Cargo: ${tbCargo}). `;
      if (tbModo === 'anexo') secretPrompt += ` Baseie-se no edital que o usuário forneceu no chat. `;
      else secretPrompt += ` Busque em sua base de conhecimento o edital oficial mais recente. `;
      if (tbFoco === 'especifico') secretPrompt += ` Gere a estrutura APENAS para as disciplinas: ${tbDisciplinasEspecificas}. `;

      secretPrompt += `\nRetorne EXCLUSIVAMENTE um JSON estrito neste formato:
      \`\`\`json
      {
        "tipo_importacao": "edital_trilha",
        "nome_trilha": "Nome Sugerido para a Trilha",
        "disciplinas": [
          {
            "nome": "Nome da Disciplina",
            "assuntos": ["Assunto 1", "Assunto 2", "Assunto 3"]
          }
        ]
      }
      \`\`\``;

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', text: secretPrompt }], contextName: activeContext.name, provider: selectedProvider }) });
      const data = await response.json();
      if (!data.success) throw new Error(data.error);

      let jsonText = data.text.replace(/```json/g, '').replace(/```/g, '').trim();
      
      // === MÁGICA: TELETRANSPORTE IMEDIATO PARA O IMPORTADOR ===
      if (jsonText.includes('[IMAGEM_PENDENTE]')) {
         // 1. Salva o rascunho na gaveta do navegador
         localStorage.setItem('reino_import_draft', jsonText);
         
         // 2. Avisa o usuário e sai do Chat imediatamente
         alert("📸 Imagens Detectadas na extração!\n\nEstou te enviando para a tela de Importação Inteligente para você inserir as imagens.");
         
         // 3. Dispara um sinal universal (Caso o seu Dashboard queira interceptar para mudar de aba automaticamente)
         window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
         
         handleSafeClose();
         return; // Aborta a injeção cega no banco!
      }

      let objetoJson = JSON.parse(jsonText);

      if (objetoJson.tipo_importacao !== 'edital_trilha' || !objetoJson.disciplinas) throw new Error("Formato JSON inválido para o Edital.");

      const trackName = objetoJson.nome_trilha || `${tbConcurso} - ${tbCargo}`;
      let trackId = '';

      // Injeta a Trilha inteira localmente (Com blindagem contra duplicatas)
      await database.write(async () => {
        const newTrack = await database.get('tracks').create((t: any) => { t.name = trackName; });
        trackId = newTrack.id;

        const seenDisciplines = new Set();

        for (const disc of objetoJson.disciplinas) {
          const discName = disc.nome?.trim();
          // Ignora disciplinas repetidas ou vazias alucinadas pela IA
          if (!discName || seenDisciplines.has(discName.toLowerCase())) continue;
          seenDisciplines.add(discName.toLowerCase());

          const newDisc = await database.get('disciplines').create((d: any) => { 
            d.name = discName; 
            d.trackId = trackId; 
            d.metadata = JSON.stringify({ created_at: new Date().toISOString() }); 
          });
          
          if (disc.assuntos && Array.isArray(disc.assuntos)) {
            const seenTopics = new Set();
            for (const top of disc.assuntos) {
              const topName = top?.trim();
              // Ignora assuntos repetidos ou vazios na mesma disciplina
              if (!topName || seenTopics.has(topName.toLowerCase())) continue;
              seenTopics.add(topName.toLowerCase());

              await database.get('topics').create((t: any) => { 
                t.name = topName; 
                t.disciplineId = newDisc.id; 
                t.parentId = null; 
                t.metadata = JSON.stringify({ created_at: new Date().toISOString() }); 
              });
            }
          }
        }
      });

      setMessages(prev => [...prev, { id: Date.now().toString()+'-ok', role: 'nob', text: `✅ **Edital Construído!** A trilha estruturada **${trackName}** foi montada no seu sistema com ${objetoJson.disciplinas.length} disciplinas.` }]);
    } catch (error: any) {
      setMessages(prev => [...prev, { id: Date.now().toString()+'-err', role: 'nob', text: `⚠️ **Falha na Produção:** Erro ao estruturar o edital. Detalhe: ${error.message}` }]);
    } finally { setIsTyping(false); }
  };

  const renderTrackBuilderContent = () => (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Concurso / Banca</label>
          <input type="text" value={tbConcurso} onChange={(e) => setTbConcurso(e.target.value)} placeholder="Ex: Polícia Federal" className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
        </div>
        <div className="flex flex-col gap-1">
          <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Cargo Desejado</label>
          <input type="text" value={tbCargo} onChange={(e) => setTbCargo(e.target.value)} placeholder="Ex: Agente" className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Base da Inteligência</label>
        <select value={tbModo} onChange={(e) => setTbModo(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
          <option value="ia">A IA deve buscar o edital sozinha</option>
          <option value="anexo">Vou informar o edital no chat</option>
        </select>
      </div>

      <div className="rk-im-pb-box flex flex-col gap-2 p-3 rounded-xl border border-borda bg-superficie">
        <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider pl-1">Disciplinas (Foco)</label>
        <select value={tbFoco} onChange={(e) => setTbFoco(e.target.value)} className={`rk-gm-input w-full bg-fundo border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
          <option value="completo">Mapear Edital Completo</option>
          <option value="especifico">Mapear Disciplinas Específicas</option>
        </select>
        {tbFoco === 'especifico' && (
          <input type="text" value={tbDisciplinasEspecificas} onChange={(e) => setTbDisciplinasEspecificas(e.target.value)} placeholder="Ex: Informática, RLM..." className={`rk-gm-input w-full bg-fundo border border-borda rounded-xl p-2.5 text-texto text-xs focus:outline-none mt-1 ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} />
        )}
      </div>

      <button type="button" onClick={handleGenerateTrackFromBuilder} className={`rk-gm-btn-primary w-full mt-2 py-3 rounded-xl text-xs font-bold text-white transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}>
        <Crown size={16} /> Montar Trilha com NOB
      </button>
    </div>
  );

  const ActionButtons = () => (
    <div className="flex flex-col gap-1.5">
      {/* SELETOR DO MOTOR DE INTELIGÊNCIA */}
      <span className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-widest px-1 mb-1 block">Motor Lógico (IA)</span>
      <div className={`rk-nob-provider-box flex p-1 rounded-xl border mb-2.5 transition-colors ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
        <select
          value={selectedProvider}
          onChange={(e) => setSelectedProvider(e.target.value as any)}
          className="rk-nob-provider-select w-full bg-transparent text-xs font-bold p-2 focus:outline-none cursor-pointer text-texto"
        >
          <option value="gemini" className="bg-superficie text-texto">Gemini Flash (Padrão)</option>
          <option value="gemini_lite" className="bg-superficie text-texto">Gemini Flash Lite (Leve/Rápido)</option>
          <option value="openai" className="bg-superficie text-texto">ChatGPT (OpenAI)</option>
          <option value="groq" className="bg-superficie text-texto">DeepSeek / Llama (Groq)</option>
        </select>
      </div>

      <div className="h-px bg-borda my-1 mx-1" />

      {/* BOTÃO TREINADOR DE ELITE */}
      <span className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-widest px-1 mb-1 mt-1.5 block">Radar & Estratégia</span>
      <button type="button" onClick={handleDailyCoach} className="rk-nob-radar-btn flex items-center gap-3 p-3 text-sm font-bold text-white bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 rounded-xl transition-all shadow-md cursor-pointer text-left mb-1.5">
        <Activity size={18} /> Radar Diário (Treinador)
      </button>

      <div className="h-px bg-borda my-1 mx-1" />

      <span className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-widest px-1 mb-1 mt-1.5 block">Fábrica de Conteúdo</span>
      <button type="button" onClick={() => setIsPromptBuilderOpen(true)} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <Wand2 className={`shrink-0 ${isLight ? 'text-purple-600' : 'text-purple-500'}`} size={18} /> Estúdio de Prompts (Avançado)
      </button>
      <button type="button" onClick={() => setIsTrackBuilderOpen(true)} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <Crown className={`shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} size={18} /> Edital Premium (Trilhas)
      </button>
      <button type="button" onClick={() => handleGenerateMultipleChoice()} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <Target className={`shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} size={18} /> Gerar Múltipla Escolha
      </button>
      <button type="button" onClick={() => handleGenerateTrueFalse()} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <CheckSquare className={`shrink-0 ${isLight ? 'text-purple-600' : 'text-purple-400'}`} size={18} /> Gerar Certo ou Errado
      </button>
      <button type="button" onClick={() => handleGenerateFlashcards()} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <Zap className={`shrink-0 ${isLight ? 'text-orange-600' : 'text-orange-500'}`} size={18} /> Criar Flashcards
      </button>
      <button type="button" onClick={() => handleGenerateMindMap()} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <Network className={`shrink-0 ${isLight ? 'text-amber-600' : 'text-yellow-500'}`} size={18} /> Estruturar Mapa Mental
      </button>
      <button type="button" onClick={() => handleGenerateNote()} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <BookOpen className={`shrink-0 ${isLight ? 'text-emerald-600' : 'text-emerald-500'}`} size={18} /> Resumir em Nota
      </button>

      <div className="h-px bg-borda my-1.5 mx-1" />

      <span className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-widest px-1 mb-1 block">Analista de Desempenho</span>
      <button type="button" onClick={() => handleAnalyzePerformance('specific')} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <BarChart2 className={`shrink-0 ${isLight ? 'text-purple-600' : 'text-purple-500'}`} size={18} /> Análise Específica (Assuntos Específicos)
      </button>
      <button type="button" onClick={() => handleAnalyzePerformance('global')} className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left">
        <BrainCircuit className={`shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} size={18} /> Análise Geral (Todos os Dados)
      </button>
    </div>
  );

  return (
    <div className="rk-nob-root flex fixed inset-0 h-[100dvh] w-screen overflow-hidden font-sans transition-colors duration-300 bg-fundo text-texto">

      {/* SIDEBAR - DESKTOP ONLY */}
      <aside className="rk-modal-sidebar rk-nob-sidebar hidden md:flex flex-col w-[320px] border-r transition-colors z-20 bg-superficie border-borda">
        <div className="rk-page-header p-5 border-b border-borda flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <button type="button" onClick={handleSafeClose} className="rk-nob-hdr-btn w-9 h-9 rounded-xl bg-hover text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer shrink-0" title="Voltar" aria-label="Voltar">
              <ArrowLeft size={19} />
            </button>
            <div className="min-w-0">
              <h2 className="rk-pl-title text-xl font-black text-texto leading-tight truncate">Nob</h2>
              <p className="rk-pl-subtitle text-[10px] uppercase tracking-widest text-opaco font-bold truncate">Pesquisa Mestre</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewConversation}
            className={`rk-nob-hdr-btn w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-sm border shrink-0 ${isLight ? 'bg-white border-borda text-opaco hover:text-sky-600 hover:border-sky-300' : 'bg-[#0f171e] border-white/10 text-[#8197a4] hover:text-[#00a8e1] hover:bg-white/5'}`}
            title="Nova Conversa"
            aria-label="Nova Conversa"
          >
            <RefreshCw size={17} />
          </button>
        </div>

        <div className="rk-gm-scroll flex-1 overflow-y-auto p-5 flex flex-col gap-5">
          <div className="relative shrink-0">
            <span className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-widest block mb-2 px-1">Foco e Contexto Alvo</span>
            <button
              type="button"
              data-open={isDesktopContextOpen ? 'true' : 'false'}
              onClick={() => setIsDesktopContextOpen(!isDesktopContextOpen)}
              className={`rk-nob-ctx-btn w-full flex items-center justify-between p-3 rounded-xl border text-sm font-bold transition-all cursor-pointer shadow-sm ${isDesktopContextOpen ? (isLight ? 'bg-sky-50 border-sky-500 text-sky-700' : 'bg-[#00a8e1]/10 border-[#00a8e1] text-texto') : 'bg-fundo border-borda text-texto hover:border-opaco'}`}
            >
              <span className="flex items-center gap-2 truncate">
                {activeContext.type === 'livre' ? <BrainCircuit size={16} className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} /> : <FolderOpen size={16} className="text-purple-500 shrink-0" />}
                <span className="truncate">{activeContext.name}</span>
              </span>
              <ChevronDown size={16} className={`text-opaco shrink-0 transition-transform ${isDesktopContextOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {isDesktopContextOpen ? (
            <div className="flex flex-col h-[340px] shrink-0 animate-in fade-in slide-in-from-top-2">
              <ContextNavigator />
            </div>
          ) : isPromptBuilderOpen ? (
            <div className="flex flex-col animate-in fade-in slide-in-from-right-2">
              <div className="flex items-center gap-2 mb-4 border-b border-borda pb-3">
                <button type="button" onClick={() => setIsPromptBuilderOpen(false)} className="text-opaco hover:text-texto transition-colors cursor-pointer"><ArrowLeft size={16} /></button>
                <span className="rk-st-kicker text-xs font-bold text-texto uppercase tracking-widest">Conteúdo IA</span>
              </div>
              {renderPromptBuilderContent()}
            </div>
          ) : isTrackBuilderOpen ? (
            <div className="flex flex-col animate-in fade-in slide-in-from-right-2">
              <div className="flex items-center gap-2 mb-4 border-b border-borda pb-3">
                <button type="button" onClick={() => setIsTrackBuilderOpen(false)} className="text-opaco hover:text-texto transition-colors cursor-pointer"><ArrowLeft size={16} /></button>
                <span className="rk-st-kicker text-xs font-bold text-texto uppercase tracking-widest">Estruturador de Edital</span>
              </div>
              {renderTrackBuilderContent()}
            </div>
          ) : (
            <div className="animate-in fade-in pb-4">
              <ActionButtons />
            </div>
          )}
        </div>
      </aside>

      {/* MAIN ÁREA - CHAT */}
      <main className="rk-page flex-1 flex flex-col h-[100dvh] relative bg-fundo">

        {/* HEADER MOBILE */}
        <header className="rk-page-header md:hidden flex items-center justify-between gap-2 px-3.5 py-3 border-b border-borda bg-superficie/90 backdrop-blur-xl absolute top-0 left-0 right-0 z-10 shrink-0">
          <button
            type="button"
            onClick={handleSafeClose}
            className="rk-nob-hdr-btn w-9 h-9 rounded-xl text-opaco hover:text-texto bg-hover flex items-center justify-center transition-all cursor-pointer shrink-0"
            title="Voltar"
            aria-label="Voltar"
          >
            <ArrowLeft size={19} />
          </button>

          <button
            type="button"
            onClick={() => setIsMobileContextOpen(true)}
            className={`rk-header-pill rk-nob-ctx-pill flex items-center gap-2 px-3.5 h-9 rounded-xl border shadow-sm text-xs font-bold transition-all cursor-pointer max-w-[190px] ${isLight ? 'bg-white border-borda text-texto' : 'bg-fundo border-borda text-texto'}`}
          >
            {activeContext.type === 'livre' ? <BrainCircuit size={14} className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} /> : <FolderOpen size={14} className="text-purple-500 shrink-0" />}
            <span className="truncate">{activeContext.name}</span>
            <ChevronDown size={14} className="text-opaco shrink-0" />
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rk-nob-hdr-btn w-9 h-9 rounded-xl text-opaco hover:text-texto bg-hover flex items-center justify-center transition-all cursor-pointer"
              title="Anexar Material de Estudo"
              aria-label="Anexar"
            >
              <Paperclip size={18} />
            </button>
            <button
              type="button"
              onClick={handleNewConversation}
              className={`rk-nob-hdr-btn w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer ${isLight ? 'text-opaco hover:text-sky-600 bg-hover' : 'text-[#8197a4] hover:text-[#00a8e1] bg-hover'}`}
              title="Nova Conversa"
              aria-label="Nova Conversa"
            >
              <RefreshCw size={17} />
            </button>
          </div>
        </header>

        {/* HISTÓRICO DE MENSAGENS */}
        <div className="rk-gm-scroll flex-1 overflow-y-auto pt-20 md:pt-6 pb-36 px-4 md:px-10 scroll-smooth flex flex-col gap-6">
          <div className="w-full max-w-[800px] mx-auto flex flex-col gap-5">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex w-full ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'nob' && (
                  <div className={`rk-nob-avatar w-8 h-8 rounded-full flex items-center justify-center shrink-0 mr-3 mt-1 shadow-md ${isLight ? 'bg-sky-600 text-white' : 'bg-[#00a8e1] text-white shadow-[0_0_10px_rgba(0,168,225,0.3)]'}`}>
                    <BrainCircuit size={16} />
                  </div>
                )}

                <div className={`px-5 py-3.5 rounded-2xl max-w-[85%] md:max-w-[75%] text-sm md:text-base leading-relaxed shadow-sm ${
                  msg.role === 'user'
                    ? `rk-nob-user-bubble ${isLight ? 'bg-texto text-white rounded-br-sm' : 'bg-texto text-fundo rounded-br-sm font-medium'}`
                    : `rk-card ${isLight ? 'bg-white border border-borda text-texto rounded-bl-sm' : 'bg-superficie border border-borda text-texto rounded-bl-sm'}`
                }`}>
                  {msg.role === 'nob' ? (
                    <span dangerouslySetInnerHTML={{
                      __html: msg.text
                        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                        .replace(/\*(.*?)\*/g, '<em>$1</em>')
                        .replace(/\n/g, '<br/>')
                    }} />
                  ) : (
                    msg.text
                  )}

                  {/* BOTÕES REATIVOS DO NOB */}
                  {msg.actions && msg.actions.length > 0 && (
                    <div className={`flex flex-wrap items-center gap-2 md:gap-2.5 mt-4 pt-3.5 border-t ${isLight ? 'border-borda/60' : 'border-white/10'}`}>
                      {msg.actions.map((act, i) => {
                        if (act.type === 'play_avulso') {
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleActionClick(act)}
                              className={`rk-gm-btn-primary flex items-center gap-2 px-4 py-2 rounded-xl text-xs md:text-sm font-bold shadow-md hover:-translate-y-0.5 transition-all cursor-pointer ${isLight ? 'bg-gradient-to-r from-sky-600 to-sky-500 text-white shadow-sky-600/30' : 'bg-gradient-to-r from-[#00a8e1] to-sky-400 text-white shadow-[0_0_20px_rgba(0,168,225,0.4)]'}`}
                            >
                              <Play size={14} className="fill-current" /> Treinar Agora
                            </button>
                          );
                        }
                        if (act.type === 'view_folder') {
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleActionClick(act)}
                              className={`rk-gm-btn-ghost flex items-center gap-2 px-4 py-2 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer shadow-sm border ${isLight ? 'bg-white border-borda text-opaco hover:text-sky-600 hover:border-sky-300' : 'bg-[#0f171e] border-white/10 text-[#8197a4] hover:text-[#00a8e1] hover:bg-white/5'}`}
                            >
                              <FolderOpen size={14} /> Ver na Pasta
                            </button>
                          );
                        }
                        if (act.type === 'open_importer') {
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleActionClick(act)}
                              className={`rk-gm-btn-accent flex items-center gap-2 px-4 py-2 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer shadow-md ${isLight ? 'bg-amber-100 text-amber-700 border border-amber-400 hover:bg-amber-200' : 'bg-yellow-500/20 text-yellow-500 border border-yellow-500/40 hover:bg-yellow-500/30'}`}
                            >
                              <Wand2 size={14} /> Levar para o Importador
                            </button>
                          );
                        }
                        return null;
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* INDICADOR DE PROCESSAMENTO DO NOB */}
            {isTyping && (
              <div className="flex w-full justify-start animate-in fade-in slide-in-from-bottom-2">
                <div className={`rk-nob-avatar w-8 h-8 rounded-full flex items-center justify-center shrink-0 mr-3 mt-1 shadow-md ${isLight ? 'bg-sky-600 text-white' : 'bg-[#00a8e1] text-white shadow-[0_0_10px_rgba(0,168,225,0.3)]'}`}>
                  <Loader2 size={16} className="animate-spin" />
                </div>
                <div className={`rk-card px-5 py-3.5 rounded-2xl max-w-[85%] text-sm font-medium shadow-sm flex items-center gap-2 ${isLight ? 'bg-white border border-borda text-opaco rounded-bl-sm' : 'bg-superficie border border-borda text-opaco rounded-bl-sm'}`}>
                  Processando dados...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* INPUT AREA */}
        <div className="rk-nob-input-wrap absolute bottom-0 left-0 right-0 bg-gradient-to-t from-fundo via-fundo to-transparent pt-10 pb-4 px-4 md:px-10 z-10">
          <div className="w-full max-w-[800px] mx-auto relative">

            {isActionMenuOpen && (
              <div className="hidden md:block absolute bottom-full left-0 mb-4 w-72 bg-superficie border border-borda rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.15)] p-3 animate-in fade-in slide-in-from-bottom-2 z-50">
                <ActionButtons />
              </div>
            )}

            {/* ÁREA DE EXIBIÇÃO DOS ARQUIVOS ANEXADOS */}
            {attachments.length > 0 && (
              <div className="flex gap-2 mb-3 overflow-x-auto rk-hide-scroll">
                {attachments.map((file, idx) => (
                  <div key={idx} className={`rk-nob-attach-chip flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border shadow-sm animate-in zoom-in-95 ${isLight ? 'bg-white border-borda text-sky-700' : 'bg-superficie border-white/10 text-[#00a8e1]'}`}>
                    <FileIcon size={14} className="shrink-0" />
                    <span className="truncate max-w-[120px] md:max-w-[200px]">{file.name}</span>
                    <button type="button" onClick={() => removeAttachment(idx)} className="text-opaco hover:text-red-500 transition-colors shrink-0 cursor-pointer"><X size={14} /></button>
                  </div>
                ))}
              </div>
            )}

            <div className={`rk-card rk-nob-composer flex items-end gap-2 p-2 rounded-3xl border shadow-lg transition-colors duration-300 ${isLight ? 'bg-white border-borda focus-within:border-sky-500' : 'bg-superficie border-borda focus-within:border-[#00a8e1]'}`}>

              {/* BOTÃO FERRAMENTAS MÁGICAS (APENAS MOBILE) */}
              <button
                type="button"
                data-active={isActionMenuOpen ? 'true' : 'false'}
                onClick={() => setIsActionMenuOpen(!isActionMenuOpen)}
                className={`rk-nob-tool-btn md:hidden w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-all cursor-pointer ${isActionMenuOpen ? (isLight ? 'bg-sky-100 text-sky-600' : 'bg-[#00a8e1]/20 text-[#00a8e1]') : (isLight ? 'bg-fundo text-opaco hover:text-sky-600 hover:bg-sky-50' : 'bg-fundo text-opaco hover:text-[#00a8e1] hover:bg-[#00a8e1]/10')}`}
                title="Ferramentas Mágicas"
              >
                <Sparkles size={19} />
              </button>

              <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileSelect} accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv" />

              {/* BOTÃO CLIPE DE PAPEL (APENAS DESKTOP) */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`rk-nob-tool-btn hidden md:flex w-10 h-10 rounded-full shrink-0 items-center justify-center transition-all cursor-pointer ${isLight ? 'bg-fundo text-opaco hover:text-sky-600 hover:bg-sky-50' : 'bg-fundo text-opaco hover:text-[#00a8e1] hover:bg-[#00a8e1]/10'}`}
                title="Anexar Material de Estudo"
              >
                <Paperclip size={19} />
              </button>

              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder="Pergunte, anexe PDFs, ou peça para gerar material..."
                className="rk-gm-scroll flex-1 max-h-[150px] min-h-[42px] bg-transparent border-none text-sm md:text-base text-texto focus:outline-none resize-none py-2.5"
                rows={1}
              />
              <button
                type="button"
                data-ready={inputText.trim() || attachments.length > 0 ? 'true' : 'false'}
                onClick={handleSendMessage}
                disabled={!inputText.trim() && attachments.length === 0}
                className={`rk-nob-send-btn w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-all cursor-pointer ${(inputText.trim() || attachments.length > 0) ? (isLight ? 'bg-texto text-white shadow-md' : 'bg-texto text-fundo shadow-[0_0_15px_rgba(255,255,255,0.2)]') : 'bg-transparent text-opaco opacity-50 cursor-not-allowed'}`}
              >
                <Send size={17} className={(inputText.trim() || attachments.length > 0) ? 'translate-x-0.5' : ''} />
              </button>
            </div>

            <p className="rk-nob-disclaimer text-center text-[10px] md:text-xs text-opaco mt-2.5 pb-safe">
              O Nob pode cometer erros. Verifique informações importantes no seu banco de dados.
            </p>
          </div>
        </div>

        {/* GAVETA MOBILE: CONTEXTO ALVO */}
        {isMobileContextOpen && (
          <div className="md:hidden fixed inset-0 z-[99999] flex justify-end flex-col max-md:items-end">
            <div className="absolute inset-0 bg-black/65 backdrop-blur-sm animate-in fade-in" onClick={() => setIsMobileContextOpen(false)} />
            <div className="rk-modal-shell rk-gm-shell w-full bg-superficie border-t border-borda shadow-2xl relative z-10 flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300 transition-colors rounded-t-[2rem] h-[82dvh]">
              <div className="rk-modal-header rk-gm-header p-4 border-b border-borda flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="rk-gm-header-icon w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                    <FolderOpen size={18} />
                  </div>
                  <h3 className="rk-gm-header-title text-base font-black text-texto">Foco e Contexto Alvo</h3>
                </div>
                <button type="button" onClick={() => setIsMobileContextOpen(false)} className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl text-opaco bg-hover flex items-center justify-center"><X size={18} /></button>
              </div>
              <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-4 pb-8 flex flex-col">
                <button
                  type="button"
                  data-active={activeContext.type === 'livre' ? 'true' : 'false'}
                  onClick={() => { setActiveContext({ id: 'livre', name: 'Modo Livre', type: 'livre' }); setIsMobileContextOpen(false); setDestPath([]); }}
                  className={`rk-nob-free-btn mb-4 w-full p-3.5 rounded-xl border flex items-center gap-3 font-bold text-sm transition-all cursor-pointer ${activeContext.type === 'livre' ? (isLight ? 'bg-sky-50 border-sky-600 text-sky-700' : 'bg-[#00a8e1]/10 border-[#00a8e1] text-texto') : 'bg-fundo border-borda text-opaco'}`}
                >
                  <BrainCircuit size={18} className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} /> Modo Livre (Geral)
                </button>
                <div className="flex-1 flex flex-col min-h-0">
                  <ContextNavigator />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* GAVETA MOBILE: FERRAMENTAS MÁGICAS */}
        {isActionMenuOpen && (
          <div className="md:hidden fixed inset-0 z-[99999] flex justify-end flex-col max-md:items-end">
            <div className="absolute inset-0 bg-black/65 backdrop-blur-sm animate-in fade-in" onClick={() => { setIsActionMenuOpen(false); setIsPromptBuilderOpen(false); setIsTrackBuilderOpen(false); }} />
            <div className="rk-modal-shell rk-gm-shell w-full bg-superficie border-t border-borda shadow-2xl relative z-10 flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-300 transition-colors rounded-t-[2rem] max-h-[85dvh]">
              <div className="rk-modal-header rk-gm-header p-4 border-b border-borda flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isPromptBuilderOpen ? (
                    <>
                      <button type="button" onClick={() => setIsPromptBuilderOpen(false)} className="rk-nob-hdr-btn w-8 h-8 rounded-lg flex items-center justify-center shrink-0"><ArrowLeft size={16} /></button>
                      <h3 className="rk-gm-header-title text-base font-black text-texto truncate">Conteúdo IA</h3>
                    </>
                  ) : isTrackBuilderOpen ? (
                    <>
                      <button type="button" onClick={() => setIsTrackBuilderOpen(false)} className="rk-nob-hdr-btn w-8 h-8 rounded-lg flex items-center justify-center shrink-0"><ArrowLeft size={16} /></button>
                      <h3 className="rk-gm-header-title text-base font-black text-texto truncate">Edital Premium</h3>
                    </>
                  ) : (
                    <>
                      <div className="rk-gm-header-icon w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                        <Sparkles size={18} />
                      </div>
                      <h3 className="rk-gm-header-title text-base font-black text-texto truncate">Ferramentas Mágicas</h3>
                    </>
                  )}
                </div>
                <button type="button" onClick={() => { setIsActionMenuOpen(false); setIsPromptBuilderOpen(false); setIsTrackBuilderOpen(false); }} className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl text-opaco bg-hover flex items-center justify-center shrink-0"><X size={18} /></button>
              </div>
              <div className="rk-modal-body rk-gm-body rk-gm-scroll overflow-y-auto p-4 pb-10">
                {isPromptBuilderOpen ? renderPromptBuilderContent() : isTrackBuilderOpen ? renderTrackBuilderContent() : <ActionButtons />}
              </div>
            </div>
          </div>
        )}

      </main>

      {/* PORTAL DO SIMULADO EXPRESS */}
      {activeSimulado && (
        <div className="fixed inset-0 z-[999999] bg-fundo animate-in fade-in slide-in-from-bottom-4">
          <SimuladosPlayer
            config={activeSimulado}
            onExit={() => setActiveSimulado(null)}
          />
        </div>
      )}

      {/* PORTAL DO MIX PLAYER */}
      {activeMix && (
        <div className="fixed inset-0 z-[999999] bg-fundo animate-in fade-in slide-in-from-bottom-4">
          <MixPlayer
            config={activeMix}
            onExit={() => setActiveMix(null)}
          />
        </div>
      )}

    </div>
  );
}