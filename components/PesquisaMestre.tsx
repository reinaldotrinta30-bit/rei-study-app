'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  ArrowLeft, Send, Sparkles, Target, Zap, Network, BookOpen, 
  BarChart2, ChevronDown, BrainCircuit, X, FolderOpen, Crown, ChevronRight, Loader2, Folder, CheckSquare, Wand2, Paperclip, File as FileIcon, Activity, Play, RefreshCw,
  Mic, Square, Volume2, VolumeX, Headphones, Radio
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import { getDueFlashcardsQueue } from '../utils/studyQueueEngine';
import { markPreferenceDirty } from '../utils/cloudPreferences';
import {
  NobContextData,
  NobWorkspaceSnapshot,
  buildNobAgentSystemPrompt,
  buildWorkspaceSnapshot,
  executeSystemControlAction,
  extractJsonObjectFromLlm,
  extractNobActions,
  getLocalTodayIso,
  normalizeSearchKey,
  parseMultipleChoiceOptions,
  resolveContextFromSnapshot,
  validateAndFilterActions,
} from '../utils/nobAgentCore';
import {
  auditFolderComments,
  refineFolderFormatting,
  refineSingleItem,
} from '../utils/nobEditorialEngine';
import { buildErrorXrayData } from '../utils/nobErrorXray';
import {
  NobMicListener,
  NobSpeechSpeaker,
  NobVoiceEngineKind,
  NobVoicePreferences,
  NobVoiceState,
  createNobMicListener,
  createNobSpeechSpeaker,
  loadNobVoicePreferences,
  saveNobVoicePreferences,
  unlockNobAudioPlayback,
} from '../utils/nobVoiceEngine';
import { GeminiLiveNobVoiceEngine } from '../utils/nobGeminiLiveEngine';
import {
  abandonNativeAudioFocus,
  requestNativeMediaFocus,
  startNativeBackgroundSession,
  stopNativeBackgroundSession,
} from '../utils/nobNativeAudioBridge';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import SimuladosPlayer from './SimuladosPlayer';
import MixPlayer from './MixPlayer';
import NobAudioReviewModal, { AudioReviewConfig } from './NobAudioReviewModal';

const NOB_CHAT_STORAGE_KEY = 'reino_nob_chat_v2';
const NOB_PROVIDER_STORAGE_KEY = 'reino_nob_provider_v1';
const MAX_PERSISTED_MESSAGES = 40;

const getNobApiUrl = () =>
  (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) ||
  'https://rei-study-app.vercel.app';

/**
 * Remove blocos completos e prefixos parciais de [NOB_ACTION:...] durante o streaming
 * para que nenhum JSON ou colchete de comando pisque na tela.
 */
const maskStreamingNobActions = (raw: string): string => {
  if (!raw) return '';
  let visible = extractNobActions(raw).cleanText;
  const openTagIdx = visible.indexOf('[NOB_ACTION');
  if (openTagIdx !== -1) {
    visible = visible.slice(0, openTagIdx);
  } else {
    visible = visible.replace(/\[(?:N(?:O(?:B(?:_(?:A(?:C(?:T(?:I(?:O(?:N)?)?)?)?)?)?)?)?)?)?$/, '');
  }
  return visible.replace(/```(?:json)?\s*$/i, '').trimEnd();
};

/**
 * Cliente SSE unificado do Pesquisa Mestre com fallback transparente para JSON clássico.
 */
const streamNobSseRequest = async (
  bodyPayload: Record<string, any>,
  onDelta?: (accumulatedText: string) => void
): Promise<string> => {
  const response = await fetch(`${getNobApiUrl()}/api/nob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...bodyPayload, stream: true }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    try {
      const parsed = JSON.parse(errText);
      throw new Error(parsed.error || `Erro HTTP ${response.status}`);
    } catch {
      throw new Error(errText || `Erro HTTP ${response.status}`);
    }
  }

  const contentType = response.headers.get('content-type') || '';

  if (contentType.includes('text/event-stream') && response.body) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let sseBuffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const events = sseBuffer.split('\n\n');
      sseBuffer = events.pop() || '';

      for (const rawEvent of events) {
        const dataLines = rawEvent
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim());

        if (dataLines.length === 0) continue;
        const payloadStr = dataLines.join('\n');
        if (payloadStr === '[DONE]') continue;

        let evt: any;
        try {
          evt = JSON.parse(payloadStr);
        } catch {
          continue;
        }
        if (evt.error) throw new Error(evt.error);
        if (typeof evt.delta === 'string' && evt.delta.length > 0) {
          fullText += evt.delta;
          onDelta?.(fullText);
        }
      }
    }

    return fullText;
  }

  const data = await response.json();
  if (!data.success) throw new Error(data.error || 'Falha na resposta do NOB.');
  const text = String(data.text || '');
  if (text) onDelta?.(text);
  return text;
};

interface PesquisaMestreProps {
  onExit: () => void;
}

type ExecutionLogItem = {
  ok: boolean;
  text: string;
};

type MessageAction = {
  type: 'play_avulso' | 'view_folder' | 'open_importer';
  payload: any;
};

type Message = {
  id: string;
  role: 'user' | 'nob';
  text: string;
  progressText?: string | null;
  logs?: ExecutionLogItem[];
  actions?: MessageAction[];
};

type ContextData = NobContextData;

type BatchReporter = {
  setProgress: (text: string | null) => void;
  addLog: (ok: boolean, text: string) => void;
  addActions: (actions: MessageAction[]) => void;
  setMainText: (text: string) => void;
};

// =========================================================================
// RENDERIZADOR BLINDADO DE CHAT (MARKDOWN + KATEX + PROTEÇÃO CONTRA R$)
// =========================================================================
const renderNobChatHtml = (raw: string): string => {
  if (!raw) return '';

  // 1. Protege valores em Reais ("R$") para não disparar o parser de $...$
  let working = raw.replace(/\r\n/g, '\n').replace(/R\$/g, '%%BRL%%');

  // 2. Renderiza blocos e expressões LaTeX reais via KaTeX antes de escapar HTML
  const mathTokens: string[] = [];
  const pushMath = (formula: string, displayMode: boolean, fallback: string) => {
    try {
      const rendered = katex.renderToString(formula.trim(), {
        displayMode,
        throwOnError: false,
      });
      const wrapped = displayMode
        ? `<div class="overflow-x-auto py-1.5 my-1">${rendered}</div>`
        : rendered;
      const idx = mathTokens.push(wrapped) - 1;
      return `%%MATH_${idx}%%`;
    } catch {
      return fallback;
    }
  };

  working = working.replace(/\$\$\s*([\s\S]+?)\s*\$\$/g, (m, f) => pushMath(f, true, m));
  working = working.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (m, f) =>
    pushMath(f, false, m)
  );

  // 3. Escapa HTML bruto para evitar quebra de layout
  working = working
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const formatInline = (line: string) =>
    line
      .replace(
        /`([^`]+)`/g,
        '<code class="px-1.5 py-0.5 rounded bg-fundo border border-borda font-mono text-[0.88em]">$1</code>'
      )
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(?<!\*)\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, '<em>$1</em>');

  // 4. Monta blocos (títulos, listas com *, - ou números e parágrafos)
  const lines = working.split('\n');
  const htmlParts: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const closeList = () => {
    if (listType) {
      htmlParts.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      closeList();
      if (htmlParts.length > 0 && htmlParts[htmlParts.length - 1] !== '<div class="h-2"></div>') {
        htmlParts.push('<div class="h-2"></div>');
      }
      continue;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      closeList();
      htmlParts.push(`<div class="font-black text-[1.03em] mt-2 mb-1">${formatInline(headingMatch[1])}</div>`);
      continue;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        closeList();
        listType = 'ul';
        htmlParts.push('<ul class="list-disc pl-5 my-1.5 space-y-1">');
      }
      htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        closeList();
        listType = 'ol';
        htmlParts.push('<ol class="list-decimal pl-5 my-1.5 space-y-1">');
      }
      htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    htmlParts.push(`<p class="my-0.5">${formatInline(line)}</p>`);
  }

  closeList();

  return htmlParts
    .join('')
    .replace(/%%MATH_(\d+)%%/g, (_, i) => mathTokens[Number(i)] || '')
    .replace(/%%BRL%%/g, 'R$');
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

  // Estados do Motor IA (sincronizado na nuvem entre dispositivos)
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'gemini_lite' | 'openai' | 'groq'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(NOB_PROVIDER_STORAGE_KEY);
      if (saved && ['gemini', 'gemini_lite', 'openai', 'groq'].includes(saved)) {
        return saved as 'gemini' | 'gemini_lite' | 'openai' | 'groq';
      }
    }
    return 'gemini';
  });
  const [isTyping, setIsTyping] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);

  const handleSelectProvider = useCallback((next: 'gemini' | 'gemini_lite' | 'openai' | 'groq') => {
    setSelectedProvider(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(NOB_PROVIDER_STORAGE_KEY, next);
        markPreferenceDirty('nobProvider');
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
    if (savedTheme) setTheme(savedTheme);

    const savedProfile = localStorage.getItem('nob_learning_profile');
    if (savedProfile) setLearningProfile(savedProfile);

    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    const handleProfileSync = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail === 'string') setLearningProfile(detail);
    };
    const handleProviderSync = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail && ['gemini', 'gemini_lite', 'openai', 'groq'].includes(detail)) {
        setSelectedProvider(detail as 'gemini' | 'gemini_lite' | 'openai' | 'groq');
      }
    };

    window.addEventListener('reino_system_theme_updated', handleThemeEvent);
    window.addEventListener('reino_nob_profile_updated', handleProfileSync);
    window.addEventListener('reino_nob_provider_updated', handleProviderSync);
    return () => {
      window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
      window.removeEventListener('reino_nob_profile_updated', handleProfileSync);
      window.removeEventListener('reino_nob_provider_updated', handleProviderSync);
    };
  }, []);

  // Estados do Chat
  const [inputText, setInputText] = useState('');

  // Persistência inteligente em localStorage (sobrevive ao segundo plano no Android com teto de 40 mensagens)
  const [messages, setMessages] = useState<Message[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedChat =
          localStorage.getItem(NOB_CHAT_STORAGE_KEY) ||
          sessionStorage.getItem('reino_nob_chat');
        if (savedChat) {
          const parsed = JSON.parse(savedChat);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed
              .slice(-MAX_PERSISTED_MESSAGES)
              .map((m: Message) => ({ ...m, progressText: null }));
          }
        }
      } catch {}
    }
    return [{
      id: '1',
      role: 'nob',
      text: 'Saudações, Nobreza. Sou Nob, a inteligência central do StudyKing. Defina um contexto nas opções para sermos mais precisos, ou fale livremente!'
    }];
  });
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length > 0 && typeof window !== 'undefined') {
      try {
        const compact = messages
          .slice(-MAX_PERSISTED_MESSAGES)
          .map((m) => ({ ...m, progressText: null }));
        localStorage.setItem(NOB_CHAT_STORAGE_KEY, JSON.stringify(compact));
      } catch {}
    }
  }, [messages]);

  // Estados dos Menus e Contexto Global
  const [activeContext, setActiveContext] = useState<ContextData>({ id: 'livre', name: 'Modo Livre', type: 'livre' });
  const [isMobileContextOpen, setIsMobileContextOpen] = useState(false);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);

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

  // Estados das Arenas e Revisão Auditiva via Chat
  const [activeSimulado, setActiveSimulado] = useState<any>(null);
  const [activeMix, setActiveMix] = useState<any>(null);
  const [activeAudioReview, setActiveAudioReview] = useState<AudioReviewConfig | null>(null);

  // === ASSISTENTE DE VOZ INTEGRADO AO PESQUISA MESTRE (V1 HD + GEMINI LIVE) ===
  const [voicePrefs, setVoicePrefs] = useState<NobVoicePreferences>(() => loadNobVoicePreferences());
  const [isVoiceBarOpen, setIsVoiceBarOpen] = useState(false);
  const [voiceAutoSpeak, setVoiceAutoSpeak] = useState(true);
  const [voiceUiState, setVoiceUiState] = useState<NobVoiceState>('idle');
  const [voicePartial, setVoicePartial] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const speakerRef = useRef<NobSpeechSpeaker | null>(null);
  const micListenerRef = useRef<NobMicListener | null>(null);
  const liveEngineRef = useRef<GeminiLiveNobVoiceEngine | null>(null);
  const voicePrefsRef = useRef<NobVoicePreferences>(voicePrefs);
  const voiceAutoSpeakRef = useRef(voiceAutoSpeak);
  const isVoiceBarOpenRef = useRef(isVoiceBarOpen);
  const activeContextRef = useRef<ContextData>(activeContext);
  const learningProfileRef = useRef(learningProfile);
  const hasOverlayOpenRef = useRef(false);
  const sendMessageRef = useRef<
    ((text?: string, opts?: { skipAutoSpeak?: boolean; skipUserBubble?: boolean }) => Promise<{
      text: string;
      logs: ExecutionLogItem[];
      openedOverlay: boolean;
    } | null>) | null
  >(null);

  useEffect(() => { voicePrefsRef.current = voicePrefs; }, [voicePrefs]);
  useEffect(() => { voiceAutoSpeakRef.current = voiceAutoSpeak; }, [voiceAutoSpeak]);
  useEffect(() => { isVoiceBarOpenRef.current = isVoiceBarOpen; }, [isVoiceBarOpen]);
  useEffect(() => {
    activeContextRef.current = activeContext;
    if (liveEngineRef.current) {
      liveEngineRef.current.sendContextNotice(
        `[ATUALIZAÇÃO DE CONTEXTO DO SISTEMA]: O aluno mudou a pasta/contexto ativo no Pesquisa Mestre para "${activeContext.name}" (tipo: ${activeContext.type}). Considere esta nova pasta nos próximos pedidos.`
      );
    }
  }, [activeContext]);
  useEffect(() => { learningProfileRef.current = learningProfile; }, [learningProfile]);
  useEffect(() => {
    hasOverlayOpenRef.current = Boolean(activeSimulado || activeMix || activeAudioReview);
  }, [activeSimulado, activeMix, activeAudioReview]);

  // Sincroniza preferências de voz alteradas nas Configurações
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPrefsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<NobVoicePreferences>).detail;
      if (!detail) return;
      setVoicePrefs(detail);
      speakerRef.current?.updatePreferences(detail);
      liveEngineRef.current?.updatePreferences(detail);
    };
    window.addEventListener('reino_nob_voice_prefs_updated', onPrefsUpdated);
    return () => window.removeEventListener('reino_nob_voice_prefs_updated', onPrefsUpdated);
  }, []);

  const stopAllVoiceActivity = useCallback(async (closeLiveSocket = false) => {
    setVoicePartial('');
    setSpeakingMessageId(null);
    if (micListenerRef.current) {
      await micListenerRef.current.stop();
    }
    if (speakerRef.current) {
      await speakerRef.current.stop();
    }
    if (liveEngineRef.current) {
      if (closeLiveSocket) {
        await liveEngineRef.current.dispose();
        liveEngineRef.current = null;
      } else {
        await liveEngineRef.current.interrupt({ resumeListening: false });
      }
    }
    setVoiceUiState('idle');
  }, []);

  // Pausa voz automaticamente ao abrir Simulado, MixPlayer ou Revisão Auditiva
  useEffect(() => {
    if (activeSimulado || activeMix || activeAudioReview) {
      void stopAllVoiceActivity(true);
    }
  }, [activeSimulado, activeMix, activeAudioReview, stopAllVoiceActivity]);

  // Inicializa adaptadores leves V1 (TTS HD + STT) e limpa tudo ao desmontar
  useEffect(() => {
    const speaker = createNobSpeechSpeaker({
      onSpeakingChange: (speaking) => {
        if (liveEngineRef.current) return;
        setVoiceUiState((prev) => {
          if (speaking) return 'speaking';
          return prev === 'speaking' ? 'idle' : prev;
        });
        if (!speaking) setSpeakingMessageId(null);
      },
      onComplete: () => {
        if (liveEngineRef.current) return;
        setSpeakingMessageId(null);
        setVoiceUiState('idle');
        if (
          isVoiceBarOpenRef.current &&
          voicePrefsRef.current.engineKind === 'modular_v1' &&
          voicePrefsRef.current.handsFree &&
          !hasOverlayOpenRef.current
        ) {
          setTimeout(() => {
            if (
              isVoiceBarOpenRef.current &&
              voicePrefsRef.current.engineKind === 'modular_v1' &&
              voicePrefsRef.current.handsFree &&
              !hasOverlayOpenRef.current &&
              !speaker.isSpeaking()
            ) {
              void micListenerRef.current?.start();
            }
          }, 360);
        }
      },
    });

    const mic = createNobMicListener({
      onListeningChange: (listening) => {
        if (liveEngineRef.current) return;
        setVoiceUiState((prev) => {
          if (listening) return 'listening';
          return prev === 'listening' ? 'idle' : prev;
        });
      },
      onPartial: (partial) => {
        setVoicePartial(partial);
      },
      onFinal: (spoken) => {
        setVoicePartial('');
        setVoiceError(null);
        if (!spoken.trim()) return;
        void sendMessageRef.current?.(spoken.trim());
      },
      onError: (msg) => {
        setVoiceError(msg);
        setVoiceUiState('error');
      },
    });

    speakerRef.current = speaker;
    micListenerRef.current = mic;

    return () => {
      void mic.dispose();
      void speaker.stop();
      if (liveEngineRef.current) {
        void liveEngineRef.current.dispose();
        liveEngineRef.current = null;
      }
      speakerRef.current = null;
      micListenerRef.current = null;
    };
  }, []);

  const ensurePesquisaLiveEngine = useCallback(async (): Promise<GeminiLiveNobVoiceEngine> => {
    if (liveEngineRef.current) return liveEngineRef.current;

    const ctx = activeContextRef.current;
    const snapshot = await buildWorkspaceSnapshot(ctx);

    const liveSystemInstruction = `Você é o NOB (Nobreza), o mentor e agente operacional por voz do StudyKing dentro da central Pesquisa Mestre.
Fale sempre em português do Brasil de forma natural, elegante, objetiva e sem rodeios (estilo conversa oral).
Data atual: ${snapshot.todayStr}.
Pasta ativa: "${ctx.name}" (${ctx.type}).

=== ESTADO DO SISTEMA ===
${snapshot.systemStateSummary}

=== MAPA DE PASTAS DO ALUNO ===
${snapshot.globalFolderMap}

=== PERFIL DO ALUNO ===
${learningProfileRef.current || 'Não definido.'}

=== REGRAS DE AÇÃO NO STUDYKING ===
- Para dúvidas teóricas, explicações, revisões orais, brainstorming ou debate socrático: responda diretamente em voz alta, sem chamar ferramentas.
- Sempre que o aluno pedir explicitamente uma ação no sistema (criar/renomear/excluir pastas, trilhas ou cadernos; gerar questões, flashcards, mapas mentais ou notas; gerar comentários em lote ou revisar/formatar questões e flashcards da pasta; mudar tema global, skin, leitura, voz ou backup; sincronizar nuvem; agendar tarefas; rodar Radar Diário ou Análise 360º; iniciar Mix, Simulado ou Revisão Auditiva / Modo Podcast), acione IMEDIATAMENTE a ferramenta execute_workspace_command com o comando claro em português.
- Para ações destrutivas (excluir pasta/arquivo ou esvaziar pasta), peça confirmação em voz alta citando o nome do alvo antes de chamar a ferramenta.
- Assim que execute_workspace_command retornar o resumo, confirme brevemente em voz alta o que foi feito.`;

    const liveTools = [
      {
        name: 'execute_workspace_command',
        description:
          'Executa qualquer ação operacional no StudyKing: criar/renomear/excluir trilhas, disciplinas, assuntos ou cadernos; gerar questões, flashcards, mapas mentais ou notas; mudar tema global, skin, fonte/leitura, configurações de voz ou backup; sincronizar nuvem; gerenciar agenda; rodar Radar Diário/Análise 360º ou iniciar Mix/Simulado.',
        parameters: {
          type: 'OBJECT',
          properties: {
            command: {
              type: 'STRING',
              description:
                'Instrução completa e fiel ao que o aluno pediu (ex.: "Crie o caderno Direito Penal e gere 5 questões de múltipla escolha sobre crimes contra a vida").',
            },
          },
          required: ['command'],
        },
      },
    ];

    const liveContextPlaceholder = {
      itemId: `pesquisa_mestre_${Date.now()}`,
      itemKind: 'multiple_choice' as const,
      sourcePlayer: 'study' as const,
      disciplineName: ctx.name,
      isAnswered: true,
    };

    const liveMsgIdPrefix = `live_${Date.now()}_`;

    const engine = new GeminiLiveNobVoiceEngine(
      liveContextPlaceholder,
      {
        onStateChange: (nextState) => {
          setVoiceUiState(nextState);
          if (nextState !== 'error') setVoiceError(null);
        },
        onPartialTranscript: (partial) => {
          setVoicePartial(partial);
        },
        onMessagesChange: (liveMsgs) => {
          // Espelha a transcrição do Gemini Live no histórico do Pesquisa Mestre (upsert por ID)
          setMessages((prev) => {
            const next = [...prev];
            for (const lm of liveMsgs) {
              const mappedId = `${liveMsgIdPrefix}${lm.id}`;
              const cleanText = lm.text.trim();
              if (!cleanText) continue;
              const existingIdx = next.findIndex((m) => m.id === mappedId);
              if (existingIdx >= 0) {
                next[existingIdx] = { ...next[existingIdx], text: cleanText };
              } else {
                next.push({ id: mappedId, role: lm.role, text: cleanText });
              }
            }
            return next;
          });
        },
        onLiveToolCall: async (name, args) => {
          if (name !== 'execute_workspace_command') {
            return { ok: false, error: `Ferramenta desconhecida: ${name}` };
          }
          const cmd = String(args?.command || '').trim();
          if (!cmd) return { ok: false, error: 'Comando vazio.' };

          const result = await sendMessageRef.current?.(cmd, {
            skipAutoSpeak: true,
            skipUserBubble: true,
          });

          if (!result) {
            return { ok: false, error: 'Não foi possível processar o comando agora.' };
          }
          return {
            ok: true,
            summary: result.text || 'Ação concluída.',
            executedSteps: result.logs.map((l) => l.text.replace(/\*\*/g, '')),
            openedOverlay: result.openedOverlay,
          };
        },
        onError: (err) => {
          setVoiceError(err.message);
          setVoiceUiState('error');
        },
      },
      voicePrefsRef.current,
      {
        systemInstruction: liveSystemInstruction,
        toolDeclarations: liveTools,
      }
    );

    liveEngineRef.current = engine;
    return engine;
  }, []);

  const handleVoiceOrbToggle = useCallback(async () => {
    unlockNobAudioPlayback();
    setIsVoiceBarOpen(true);
    setVoiceError(null);

    const engineKind = voicePrefsRef.current.engineKind;

    if (engineKind === 'gemini_live') {
      await micListenerRef.current?.stop();
      await speakerRef.current?.stop();

      if (liveEngineRef.current) {
        const st = liveEngineRef.current.getState();
        if (st === 'listening') {
          await liveEngineRef.current.stopListening();
          return;
        }
        if (st === 'speaking' || st === 'thinking') {
          await liveEngineRef.current.interrupt({ resumeListening: false });
          return;
        }
      }

      const engine = await ensurePesquisaLiveEngine();
      await engine.startListening();
      return;
    }

    // Pipeline Modular V1 HD
    if (liveEngineRef.current) {
      await liveEngineRef.current.dispose();
      liveEngineRef.current = null;
    }

    if (speakerRef.current?.isSpeaking()) {
      await speakerRef.current.stop();
      setSpeakingMessageId(null);
      setVoiceUiState('idle');
      return;
    }

    if (micListenerRef.current?.isListening()) {
      await micListenerRef.current.stop();
      return;
    }

    await micListenerRef.current?.start();
  }, [ensurePesquisaLiveEngine]);

  const handleSwitchPesquisaVoiceEngine = useCallback(
    async (nextKind: NobVoiceEngineKind) => {
      await stopAllVoiceActivity(true);
      const updated = saveNobVoicePreferences({ engineKind: nextKind });
      setVoicePrefs(updated);
      setVoiceError(null);
    },
    [stopAllVoiceActivity]
  );

  const handleTogglePesquisaHandsFree = useCallback(() => {
    const updated = saveNobVoicePreferences({ handsFree: !voicePrefs.handsFree });
    setVoicePrefs(updated);
    liveEngineRef.current?.updatePreferences(updated);
  }, [voicePrefs.handsFree]);

  const handleVoiceOrbToggleRef = useRef(handleVoiceOrbToggle);
  useEffect(() => {
    handleVoiceOrbToggleRef.current = handleVoiceOrbToggle;
  }, [handleVoiceOrbToggle]);

  // Mantém Foreground Service + MediaSession ativos enquanto a faixa de voz do Pesquisa Mestre estiver aberta
  // (e sem nenhum overlay de Simulado/Mix/Podcast assumindo o controle de áudio)
  const isPesquisaVoiceActive = isVoiceBarOpen && !activeSimulado && !activeMix && !activeAudioReview;
  useEffect(() => {
    if (!isPesquisaVoiceActive || typeof window === 'undefined') return;

    void requestNativeMediaFocus();
    void startNativeBackgroundSession(
      'NOB Pesquisa Mestre',
      'Voz ativa • Toque no fone para falar ou interromper'
    );

    const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
    const setHandler = (act: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      if (!ms) return;
      try {
        ms.setActionHandler(act, fn);
      } catch {}
    };

    const onPlayPause = () => {
      void handleVoiceOrbToggleRef.current();
    };
    setHandler('play', onPlayPause);
    setHandler('pause', onPlayPause);
    setHandler('stop', () => {
      void stopAllVoiceActivity(false);
    });

    try {
      if (ms && typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: 'NOB · Pesquisa Mestre',
          artist: 'Conversa e comandos por voz',
          album: activeContextRef.current.name || 'StudyKing',
        });
        ms.playbackState = 'playing';
      }
    } catch {}

    return () => {
      (['play', 'pause', 'stop'] as MediaSessionAction[]).forEach((act) => setHandler(act, null));
      // Só encerra o serviço nativo se não estiver abrindo outro player de áudio/voz por cima
      if (!hasOverlayOpenRef.current) {
        void abandonNativeAudioFocus();
        void stopNativeBackgroundSession();
      }
    };
  }, [isPesquisaVoiceActive, stopAllVoiceActivity]);

  const handleSpeakMessageBubble = useCallback(
    async (msg: Message) => {
      unlockNobAudioPlayback();
      if (speakingMessageId === msg.id && speakerRef.current?.isSpeaking()) {
        await speakerRef.current.stop();
        setSpeakingMessageId(null);
        return;
      }

      if (liveEngineRef.current) {
        await liveEngineRef.current.interrupt({ resumeListening: false });
      }
      await micListenerRef.current?.stop();

      const parts: string[] = [];
      if (msg.text?.trim()) parts.push(msg.text.trim());
      if (msg.logs && msg.logs.length > 0) {
        parts.push(msg.logs.map((l) => l.text).join('. '));
      }
      const fullSpeech = parts.join('. ').trim();
      if (!fullSpeech) return;

      setSpeakingMessageId(msg.id);
      speakerRef.current?.speakText(fullSpeech);
    },
    [speakingMessageId]
  );

  // Estados de Upload de Arquivos (Fixados na sessão até desafixar ou iniciar Nova Conversa)
  const [attachments, setAttachments] = useState<{name: string, type: string, base64: string}[]>([]);
  const announcedAttachmentKeysRef = useRef<Set<string>>(new Set());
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
    if (e.target) e.target.value = '';
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => {
      const target = prev[index];
      if (target) {
        announcedAttachmentKeysRef.current.delete(`${target.name}:${target.base64.length}`);
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const clearAllAttachments = () => {
    setAttachments([]);
    announcedAttachmentKeysRef.current.clear();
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
    void stopAllVoiceActivity(true);
    document.body.classList.remove('global-modal-open');
    onExit();
  }, [onExit, stopAllVoiceActivity]);

  // =========================================================================
  // RESET DE CONTEXTO (NOVA CONVERSA)
  // =========================================================================
  const handleNewConversation = () => {
    if (window.confirm("Deseja limpar o histórico e iniciar uma nova conversa?")) {
      void stopAllVoiceActivity(true);
      setMessages([{
        id: Date.now().toString(),
        role: 'nob',
        text: 'Saudações, Nobreza. Sou Nob, a inteligência central do StudyKing. Defina um contexto nas opções para sermos mais precisos, ou fale livremente!'
      }]);
      clearAllAttachments();
      if (typeof window !== 'undefined') {
        localStorage.removeItem(NOB_CHAT_STORAGE_KEY);
        sessionStorage.removeItem('reino_nob_chat');
      }
    }
  };

  // === REFERÊNCIA DE ESTADOS PARA O BOTÃO VOLTAR NATIVO ===
  const statesRef = useRef({
    isPromptBuilderOpen, isTrackBuilderOpen, isMobileContextOpen,
    isActionMenuOpen, isDesktopContextOpen, activeSimulado, activeMix, activeAudioReview
  });

  useEffect(() => {
    statesRef.current = {
      isPromptBuilderOpen, isTrackBuilderOpen, isMobileContextOpen,
      isActionMenuOpen, isDesktopContextOpen, activeSimulado, activeMix, activeAudioReview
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

      // Se os players (Simulado/Mix/Revisão Auditiva) estiverem abertos, eles gerenciam o "voltar" internamente
      if (s.activeSimulado || s.activeMix || s.activeAudioReview) return true;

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
              mappedFolders = data.map((d: any) => ({
                id: d.id,
                name: d.name,
                type: 'discipline',
                discipline_id: d.id,
                track_id: current.id,
              }));
            } else if (current.type === 'discipline') {
              const data = await database.get('topics').query(Q.where('discipline_id', current.id), Q.where('parent_id', null)).fetch();
              mappedFolders = data.map((t: any) => ({
                id: t.id,
                name: t.name,
                type: 'topic',
                discipline_id: current.id,
                track_id: current.track_id || null,
              }));
            } else if (current.type === 'topic') {
              const data = await database.get('topics').query(Q.where('parent_id', current.id)).fetch();
              mappedFolders = data.map((t: any) => ({
                id: t.id,
                name: t.name,
                type: 'topic',
                discipline_id: current.discipline_id,
                track_id: current.track_id || null,
              }));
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
    setActiveContext({
      id: folder.id,
      name: folder.name,
      type: folder.type,
      discipline_id: folder.discipline_id ?? (folder.type === 'discipline' ? folder.id : null),
      track_id: folder.track_id ?? (folder.type === 'track' ? folder.id : null),
    });
    setDestPath([...destPath, folder]);
  };

  const confirmContextSelection = () => {
    setIsMobileContextOpen(false);
    setIsDesktopContextOpen(false);
  };

  // =========================================================================
  // REPORTER DE MENSAGEM ÚNICA CONSOLIDADA (ELIMINA SPAM DE MÚLTIPLOS BALÕES)
  // =========================================================================
  const createMessageReporter = useCallback(
    (
      initialText: string,
      initialProgress: string | null = null,
      existingMsgId?: string
    ): BatchReporter => {
      const msgId = existingMsgId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      if (existingMsgId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: initialText,
                  progressText: initialProgress,
                  logs: m.logs || [],
                  actions: m.actions || [],
                }
              : m
          )
        );
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'nob',
            text: initialText,
            progressText: initialProgress,
            logs: [],
            actions: [],
          },
        ]);
      }

      return {
        setProgress: (progressText) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, progressText } : m))
          );
        },
        addLog: (ok, text) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId ? { ...m, logs: [...(m.logs || []), { ok, text }] } : m
            )
          );
        },
        addActions: (newActions) => {
          if (!newActions.length) return;
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== msgId) return m;
              const merged = [...(m.actions || [])];
              for (const act of newActions) {
                if (act.type === 'play_avulso') {
                  const prevPlayIdx = merged.findIndex((x) => x.type === 'play_avulso');
                  if (prevPlayIdx >= 0) {
                    const combinedIds = [
                      merged[prevPlayIdx].payload?.itemIds,
                      act.payload?.itemIds,
                    ]
                      .filter(Boolean)
                      .join(',');
                    merged[prevPlayIdx] = {
                      ...merged[prevPlayIdx],
                      payload: { ...merged[prevPlayIdx].payload, itemIds: combinedIds },
                    };
                    continue;
                  }
                }
                if (act.type === 'view_folder') {
                  const dup = merged.some(
                    (x) =>
                      x.type === 'view_folder' &&
                      x.payload?.context?.id === act.payload?.context?.id &&
                      x.payload?.module === act.payload?.module
                  );
                  if (dup) continue;
                }
                merged.push(act);
              }
              return { ...m, actions: merged };
            })
          );
        },
        setMainText: (text) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, text } : m))
          );
        },
      };
    },
    []
  );

  const resolveDestinationIds = async (ctx: ContextData) => {
    let targetDisciplineId = ctx.type === 'discipline' ? ctx.id : (ctx.discipline_id || null);
    const targetTopicId = ctx.type === 'topic' ? ctx.id : null;
    const targetNotebookId = ctx.type === 'notebook' ? ctx.id : null;

    if (ctx.type === 'topic' && !targetDisciplineId) {
      try {
        const tp: any = await database.get('topics').find(ctx.id);
        targetDisciplineId = tp?.disciplineId || null;
      } catch {}
    }

    return { targetDisciplineId, targetTopicId, targetNotebookId };
  };

  const redirectToImporterWithPendingImages = useCallback(
    (rawLlmText: string, ctx: ContextData, reporter?: BatchReporter) => {
      let cleanJson = String(rawLlmText || '').replace(/```json/gi, '').replace(/```/g, '').trim();
      try {
        const parsed = extractJsonObjectFromLlm(rawLlmText);
        cleanJson = JSON.stringify(parsed, null, 2);
      } catch {
        // Mantém o texto limpo se o JSON estiver parcialmente estruturado
      }

      const pendingMatches = cleanJson.match(/\[IMAGEM_PENDENTE\]/g) || [];
      const qty = pendingMatches.length;

      try {
        localStorage.setItem('reino_import_draft', cleanJson);
        if (ctx && ctx.type !== 'livre') {
          localStorage.setItem('reino_import_draft_dest', JSON.stringify(ctx));
        }
      } catch {}

      reporter?.addLog(
        false,
        `Detectada${qty > 1 ? `s **${qty} imagens pendentes**` : ' **1 imagem pendente**'} — abrindo o Importador com destino **${ctx.name}** já selecionado.`
      );
      reporter?.addActions([
        { type: 'open_importer', payload: { json: cleanJson, context: ctx } },
      ]);
      reporter?.setProgress(null);

      // Troca direto para a tela do Importador (sem chamar handleSafeClose, que voltaria ao Dashboard)
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
      }, 150);
    },
    []
  );

  // =========================================================================


  // ============================================================================
  // ORQUESTRADOR DE SIMULADOS EXPRESS (Via NOB)
  // ============================================================================
  const handleStartAutoSimulation = async (
    mode: 'errors' | 'unseen' | 'mix',
    qty: number,
    theme: string,
    timeLimitMinutes?: number,
    batchReporter?: BatchReporter
  ) => {
    const reporter =
      batchReporter ||
      createMessageReporter('', `Montando simulado tático de ${theme || 'Geral'}...`);
    try {
      reporter.setProgress(`Mapeando banco para simulado de ${theme || 'Geral'}...`);

      let targetId: string | null = null;
      let targetType: 'discipline' | 'track' | null = null;
      const term = normalizeSearchKey(theme || 'geral');

      if (term !== 'geral' && term !== 'tudo') {
        const discs = await database.get('disciplines').query().fetch();
        const foundDisc = discs.find((d: any) => normalizeSearchKey(d.name).includes(term));
        if (foundDisc) {
          targetId = foundDisc.id;
          targetType = 'discipline';
        } else {
          const tracks = await database.get('tracks').query().fetch();
          const foundTrack = tracks.find((t: any) => normalizeSearchKey(t.name).includes(term));
          if (foundTrack) {
            targetId = foundTrack.id;
            targetType = 'track';
          }
        }
      }

      const qConditions: any[] = [Q.where('type', Q.oneOf(['multiple_choice', 'true_false']))];
      if (targetType === 'discipline' && targetId) {
        qConditions.push(Q.where('discipline_id', targetId));
      } else if (targetType === 'track' && targetId) {
        const d = await database.get('disciplines').query(Q.where('track_id', targetId)).fetch();
        const dIds = d.map((x: any) => x.id);
        if (dIds.length > 0) qConditions.push(Q.where('discipline_id', Q.oneOf(dIds)));
      }

      const rawItems = await database.get('questions').query(...qConditions).fetch();
      let availableItems = rawItems.map((q: any) => ({ id: q.id }));

      if (mode !== 'mix') {
        const attemptsData = await database.get('question_attempts').query().fetch();
        if (mode === 'unseen') {
          const attemptedIds = new Set(attemptsData.map((a: any) => a.itemId));
          availableItems = availableItems.filter((item) => !attemptedIds.has(item.id));
        } else if (mode === 'errors') {
          const redemptionMap: Record<string, boolean> = {};
          attemptsData.forEach((a: any) => {
            redemptionMap[a.itemId] = a.isCorrect;
          });
          const errorIds = new Set(Object.keys(redemptionMap).filter((id) => !redemptionMap[id]));
          availableItems = availableItems.filter((item) => errorIds.has(item.id));
        }
      }

      const limit = Math.max(1, Math.min(Number(qty) || 20, 120));
      availableItems = availableItems.sort(() => Math.random() - 0.5).slice(0, limit);

      if (availableItems.length === 0) {
        reporter.addLog(
          false,
          `Simulado abortado: sem questões suficientes para **${theme || 'Geral'}** no filtro escolhido.`
        );
        return;
      }

      setActiveSimulado({
        itemIds: availableItems.map((i) => i.id).join(','),
        timeLimitMinutes: timeLimitMinutes || null,
      });
      reporter.addLog(true, `Arena de Simulado aberta com **${availableItems.length} questões**.`);
    } catch (e: any) {
      reporter.addLog(false, `Erro ao montar simulado: ${e.message}`);
    } finally {
      if (!batchReporter) reporter.setProgress(null);
    }
  };

  // ============================================================================
  // ORQUESTRADOR DO MIX PLAYER (Revisão Espaçada e Erros)
  // ============================================================================
  const handleStartMixSession = async (
    theme: string,
    mode?: string,
    qty?: number,
    batchReporter?: BatchReporter
  ) => {
    const isAvulso = mode === 'avulso';
    const maxItems = Math.max(1, Math.min(Number(qty) || 20, 100));
    const reporter =
      batchReporter ||
      createMessageReporter(
        '',
        isAvulso
          ? `Separando treino focado de ${theme || 'Geral'}...`
          : `Preparando rotina inteligente de ${theme || 'Geral'}...`
      );

    try {
      reporter.setProgress(`Preparando Mix de ${theme || 'Geral'}...`);
      let targetId: string | null = null;
      let targetName = 'Mix Geral';
      const term = normalizeSearchKey(theme || 'geral');

      if (term !== 'geral' && term !== 'tudo') {
        const discs = await database.get('disciplines').query().fetch();
        const foundDisc = discs.find((d: any) => normalizeSearchKey(d.name).includes(term));
        if (foundDisc) {
          targetId = foundDisc.id;
          targetName = (foundDisc as any).name;
        }
      }

      let itemIdsParaAvulso = '';
      if (isAvulso) {
        const query: any[] = [Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard']))];
        if (targetId) query.push(Q.where('discipline_id', targetId));
        const rawItems = await database.get('questions').query(...query).fetch();
        itemIdsParaAvulso = rawItems
          .sort(() => Math.random() - 0.5)
          .slice(0, maxItems)
          .map((i: any) => i.id)
          .join(',');

        if (!itemIdsParaAvulso) {
          reporter.addLog(
            false,
            `Nenhum item encontrado para montar treino avulso de **${theme || 'Geral'}**.`
          );
          return;
        }
      }

      const mixPayload = {
        currentIndex: 0,
        queue: [
          {
            isFallback: !targetId,
            discId: targetId,
            topicIds: [],
            taskIds: [],
            discName: targetName,
            isAvulso,
            itemIds: isAvulso ? itemIdsParaAvulso : undefined,
          },
        ],
      };

      setActiveMix({ folderId: JSON.stringify(mixPayload) });
      reporter.addLog(true, `Treino Mix (**${targetName}**) iniciado.`);
    } catch (e: any) {
      reporter.addLog(false, `Erro ao iniciar Mix: ${e.message}`);
    } finally {
      if (!batchReporter) reporter.setProgress(null);
    }
  };

  // ============================================================================
  // INJETOR SILENCIOSO DE FLASHCARDS (Pílulas de Conhecimento Autônomas)
  // ============================================================================
  const handleAutoFlashcard = async (
    front: string,
    back: string,
    targetName: string,
    batchReporter?: BatchReporter
  ) => {
    try {
      let targetId: string | null = null;
      let effectiveTargetName = targetName || 'Geral';
      const term = normalizeSearchKey(targetName || '');

      if (term) {
        const discs = await database.get('disciplines').query().fetch();
        const foundDisc = discs.find((d: any) => normalizeSearchKey(d.name).includes(term));
        if (foundDisc) {
          targetId = foundDisc.id;
          effectiveTargetName = (foundDisc as any).name;
        }
      }

      if (!targetId && activeContext.type === 'discipline') {
        targetId = activeContext.id;
        effectiveTargetName = activeContext.name;
      }

      await database.write(async () => {
        const record = await database.get('questions').create((q: any) => {
          q.disciplineId = targetId;
          q.type = 'flashcard';
          q.content = JSON.stringify({ type: 'flashcard', front, back });
          q.metadata = JSON.stringify({
            source: 'NOB Auto-Injector',
            imported_at: new Date().toISOString(),
          });
        });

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

      const msg = `Pílula de conhecimento salva nos flashcards de **${effectiveTargetName}**.`;
      if (batchReporter) batchReporter.addLog(true, msg);
      else createMessageReporter(`*(💡 ${msg})*`);
    } catch (error) {
      console.error('Erro no Auto-Flashcard:', error);
    }
  };

  // ============================================================================
  // O ARQUITETO (Criação Atômica de Árvore + Gestão de Pastas, Trilhas e Cadernos)
  // ============================================================================
  const handleCreateTrackTree = async (
    trackName: string,
    disciplinesInput: Array<{ name?: string; nome?: string; topics?: string[]; assuntos?: string[] }>,
    batchReporter?: BatchReporter
  ): Promise<{ track: ContextData; createdNodes: ContextData[] } | null> => {
    const cleanTrackName = String(trackName || '').trim();
    if (!cleanTrackName) {
      batchReporter?.addLog(false, 'Nome da trilha ausente na criação da árvore.');
      return null;
    }

    const createdNodes: ContextData[] = [];
    let trackCtx: ContextData | null = null;
    let discCount = 0;
    let topicCount = 0;

    try {
      await database.write(async () => {
        const newTrack = await database.get('tracks').create((t: any) => {
          t.name = cleanTrackName;
        });
        trackCtx = {
          id: newTrack.id,
          name: cleanTrackName,
          type: 'track',
          track_id: newTrack.id,
          discipline_id: null,
        };
        createdNodes.push(trackCtx);

        const seenDiscs = new Set<string>();
        const list = Array.isArray(disciplinesInput) ? disciplinesInput : [];

        for (const rawDisc of list) {
          const dName = String(rawDisc?.name || rawDisc?.nome || (typeof rawDisc === 'string' ? rawDisc : '')).trim();
          const dKey = normalizeSearchKey(dName);
          if (!dName || seenDiscs.has(dKey)) continue;
          seenDiscs.add(dKey);

          const newDisc = await database.get('disciplines').create((d: any) => {
            d.name = dName;
            d.trackId = newTrack.id;
            d.metadata = JSON.stringify({ created_at: new Date().toISOString() });
          });
          discCount++;
          createdNodes.push({
            id: newDisc.id,
            name: dName,
            type: 'discipline',
            discipline_id: newDisc.id,
            track_id: newTrack.id,
          });

          const rawTopics = Array.isArray(rawDisc?.topics)
            ? rawDisc.topics
            : Array.isArray(rawDisc?.assuntos)
            ? rawDisc.assuntos
            : [];
          const seenTopics = new Set<string>();

          for (const rawTopic of rawTopics) {
            const tName = String(rawTopic || '').trim();
            const tKey = normalizeSearchKey(tName);
            if (!tName || seenTopics.has(tKey)) continue;
            seenTopics.add(tKey);

            const newTopic = await database.get('topics').create((tp: any) => {
              tp.name = tName;
              tp.disciplineId = newDisc.id;
              tp.parentId = null;
              tp.metadata = JSON.stringify({ created_at: new Date().toISOString() });
            });
            topicCount++;
            createdNodes.push({
              id: newTopic.id,
              name: tName,
              type: 'topic',
              discipline_id: newDisc.id,
              track_id: newTrack.id,
            });
          }
        }
      });

      if (trackCtx) {
        const detail =
          discCount > 0
            ? ` (${discCount} disciplina${discCount > 1 ? 's' : ''}${topicCount > 0 ? `, ${topicCount} assunto${topicCount > 1 ? 's' : ''}` : ''})`
            : '';
        batchReporter?.addLog(true, `Trilha **${cleanTrackName}** criada${detail}.`);
        batchReporter?.addActions([{ type: 'view_folder', payload: { context: trackCtx } }]);
        return { track: trackCtx, createdNodes };
      }
      return null;
    } catch (e: any) {
      batchReporter?.addLog(false, `Erro ao montar trilha "${cleanTrackName}": ${e.message}`);
      return null;
    }
  };

  const handleCreateContainer = async (
    containerType: 'notebook' | 'track' | 'discipline' | 'topic',
    name: string,
    parentId?: string,
    parentName?: string,
    snapshot?: NobWorkspaceSnapshot,
    createdNodes?: ContextData[],
    batchReporter?: BatchReporter
  ): Promise<ContextData | null> => {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      batchReporter?.addLog(false, 'Nome da pasta/trilha ausente.');
      return null;
    }

    // Resolve o pai real tanto por parent_id quanto por parent_name (incluindo itens recém-criados no lote)
    let resolvedParentId = parentId || undefined;
    let resolvedTrackId: string | null = null;
    let resolvedDiscId: string | null = null;

    const findParentNode = (idOrName: string, expectedType?: 'track' | 'discipline' | 'notebook' | 'topic') => {
      const key = normalizeSearchKey(idOrName);
      const fromCreated = (createdNodes || []).find(
        (n) =>
          (!expectedType || n.type === expectedType) &&
          (n.id === idOrName || normalizeSearchKey(n.name) === key || normalizeSearchKey(n.name).includes(key))
      );
      if (fromCreated) return fromCreated;

      if (snapshot) {
        const resolved = resolveContextFromSnapshot(snapshot, {
          id: idOrName,
          name: idOrName,
          ctx_type: expectedType,
        });
        if (resolved) return resolved;
      }
      return null;
    };

    if (containerType === 'discipline') {
      const parent =
        (resolvedParentId ? findParentNode(resolvedParentId, 'track') : null) ||
        (parentName ? findParentNode(parentName, 'track') : null) ||
        (activeContext.type === 'track' ? activeContext : null);
      if (!parent) {
        batchReporter?.addLog(
          false,
          `Não foi possível criar a disciplina **${cleanName}**: trilha mãe não identificada.`
        );
        return null;
      }
      resolvedParentId = parent.id;
      resolvedTrackId = parent.id;
    } else if (containerType === 'topic') {
      const parent =
        (resolvedParentId ? findParentNode(resolvedParentId, 'discipline') : null) ||
        (parentName ? findParentNode(parentName, 'discipline') : null) ||
        (activeContext.type === 'discipline' ? activeContext : null);
      if (!parent) {
        batchReporter?.addLog(
          false,
          `Não foi possível criar o assunto **${cleanName}**: disciplina mãe não identificada.`
        );
        return null;
      }
      resolvedParentId = parent.id;
      resolvedDiscId = parent.id;
      resolvedTrackId = parent.track_id || null;
    } else if (containerType === 'notebook' && (resolvedParentId || parentName)) {
      const parent =
        (resolvedParentId ? findParentNode(resolvedParentId, 'notebook') : null) ||
        (parentName ? findParentNode(parentName, 'notebook') : null);
      resolvedParentId = parent ? parent.id : undefined;
    }

    try {
      let created: ContextData | null = null;
      await database.write(async () => {
        if (containerType === 'notebook') {
          const rec = await database.get('notebooks').create((n: any) => {
            n.name = cleanName;
            n.parentId = resolvedParentId || null;
          });
          created = { id: rec.id, name: cleanName, type: 'notebook', discipline_id: null, track_id: null };
        } else if (containerType === 'track') {
          const rec = await database.get('tracks').create((t: any) => {
            t.name = cleanName;
          });
          created = { id: rec.id, name: cleanName, type: 'track', discipline_id: null, track_id: rec.id };
        } else if (containerType === 'discipline') {
          const rec = await database.get('disciplines').create((d: any) => {
            d.name = cleanName;
            d.trackId = resolvedParentId;
          });
          created = {
            id: rec.id,
            name: cleanName,
            type: 'discipline',
            discipline_id: rec.id,
            track_id: resolvedTrackId,
          };
        } else if (containerType === 'topic') {
          const rec = await database.get('topics').create((t: any) => {
            t.name = cleanName;
            t.disciplineId = resolvedParentId;
            t.parentId = null;
          });
          created = {
            id: rec.id,
            name: cleanName,
            type: 'topic',
            discipline_id: resolvedDiscId,
            track_id: resolvedTrackId,
          };
        }
      });

      const typeName =
        containerType === 'notebook'
          ? 'Caderno'
          : containerType === 'track'
          ? 'Trilha'
          : containerType === 'discipline'
          ? 'Disciplina'
          : 'Assunto';
      batchReporter?.addLog(true, `${typeName} **${cleanName}** criad${containerType === 'track' || containerType === 'discipline' ? 'a' : 'o'}.`);
      return created;
    } catch (e: any) {
      batchReporter?.addLog(false, `Erro ao criar "${cleanName}": ${e.message}`);
      return null;
    }
  };

  const handleManageContainer = async (
    actionType: 'delete' | 'rename',
    containerType: 'notebook' | 'track' | 'discipline' | 'topic',
    id: string,
    newName?: string,
    batchReporter?: BatchReporter
  ) => {
    try {
      let oldName = '';
      await database.write(async () => {
        const table =
          containerType === 'notebook'
            ? 'notebooks'
            : containerType === 'track'
            ? 'tracks'
            : containerType === 'discipline'
            ? 'disciplines'
            : 'topics';
        const record: any = await database.get(table).find(id);
        oldName = record?.name || 'Item';
        if (actionType === 'delete') {
          await record.markAsDeleted();
        } else if (actionType === 'rename' && newName) {
          await record.update((r: any) => {
            r.name = newName.trim();
          });
        }
      });
      const summary =
        actionType === 'delete'
          ? `**${oldName}** excluído(a) permanentemente.`
          : `**${oldName}** renomeado(a) para **${newName}**.`;
      batchReporter?.addLog(true, summary);
    } catch {
      batchReporter?.addLog(
        false,
        `Não foi possível ${actionType === 'delete' ? 'excluir' : 'renomear'} o item (ID não encontrado).`
      );
    }
  };

  // ============================================================================
  // NAVEGAÇÃO DE INTERFACE (TIRAR O USUÁRIO DO CHAT)
  // ============================================================================
  const handleExitToContext = (ctx: ContextData, batchReporter?: BatchReporter) => {
    batchReporter?.addLog(true, `Abrindo **${ctx.name}** na tela principal...`);

    setTimeout(() => {
      if (ctx.type !== 'livre') {
        if (ctx.type === 'notebook') {
          sessionStorage.setItem('reino_pending_navigation', 'notebooks');
          sessionStorage.setItem('reino_folderPath', JSON.stringify([ctx]));
        } else {
          const trackId = ctx.track_id || (ctx.type === 'track' ? ctx.id : null);
          if (trackId) sessionStorage.setItem('reino_activeTrack', trackId);
          sessionStorage.setItem('reino_folderPath', JSON.stringify([ctx]));
        }
      }
      handleSafeClose();
    }, 1100);
  };

  // =========================================================================
  // MOTOR DE CHAT E INTENT ROUTER (Cérebro Blindado + Resposta Única Consolidada)
  // =========================================================================
  const handleSendMessage = async (
    textOverride?: string,
    options?: { skipAutoSpeak?: boolean; skipUserBubble?: boolean }
  ): Promise<{ text: string; logs: ExecutionLogItem[]; openedOverlay: boolean } | null> => {
    const rawUserText = typeof textOverride === 'string' ? textOverride : inputText;
    const userText = rawUserText.trim();
    if ((!userText && attachments.length === 0) || isTyping) return null;

    const currentAttachments = [...attachments];
    const attachedNames = currentAttachments.map((a) => a.name);

    // Exibe o selo 📎 na bolha apenas na 1ª vez em que o documento entra na conversa
    const newlyAttachedNames: string[] = [];
    for (const f of currentAttachments) {
      const key = `${f.name}:${f.base64.length}`;
      if (!announcedAttachmentKeysRef.current.has(key)) {
        announcedAttachmentKeysRef.current.add(key);
        newlyAttachedNames.push(f.name);
      }
    }

    const displayUserText =
      newlyAttachedNames.length > 0
        ? `${userText || 'Analise o(s) arquivo(s) em anexo.'}\n\n📎 ${newlyAttachedNames.join(' · ')}`
        : userText || `Analise o documento fixado (${attachedNames.join(' · ')}).`;

    const newMsg: Message = { id: Date.now().toString(), role: 'user', text: displayUserText };
    const currentMessages = options?.skipUserBubble ? [...messages] : [...messages, newMsg];
    if (!options?.skipUserBubble) {
      setMessages(currentMessages);
    }
    if (typeof textOverride !== 'string') setInputText('');
    setIsTyping(true);

    const apiHistoryMessages = options?.skipUserBubble ? [...messages, newMsg] : currentMessages;
    let liveStreamMsgId: string | null = null;

    try {
      // 1. Snapshot completo do workspace (Trilhas > Disciplinas > Assuntos + Cadernos + Configs)
      const snapshot = await buildWorkspaceSnapshot(activeContext);

      // 2. Prompt de sistema cirúrgico enviado via systemInstructionOverride
      const systemPrompt = buildNobAgentSystemPrompt({
        activeContext,
        snapshot,
        learningProfile,
        attachedFileNames: attachedNames,
      });

      // Janela deslizante dos últimos 8 turnos (somente texto limpo, sem JSONs internos)
      const apiMessages = apiHistoryMessages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      // Streaming SSE palavra por palavra com máscara automática de [NOB_ACTION:...]
      const fullResponseText = await streamNobSseRequest(
        {
          messages: apiMessages,
          contextName: activeContext.name,
          provider: selectedProvider,
          systemInstructionOverride: systemPrompt,
          files: currentAttachments,
        },
        (accumulated) => {
          const masked = maskStreamingNobActions(accumulated);
          if (!masked) return;
          if (!liveStreamMsgId) {
            const newId = `${Date.now()}-agent`;
            liveStreamMsgId = newId;
            setStreamingMsgId(newId);
            setMessages((prev) => [...prev, { id: newId, role: 'nob', text: masked }]);
          } else {
            const targetId = liveStreamMsgId;
            setMessages((prev) =>
              prev.map((m) => (m.id === targetId ? { ...m, text: masked } : m))
            );
          }
        }
      );

      setStreamingMsgId(null);

      // 3. Parser balanceado + Validador Semântico Anti-Devaneio
      const { cleanText, actions: rawActions } = extractNobActions(fullResponseText || '');
      const actionsPayload = validateAndFilterActions({
        userText,
        cleanResponseText: cleanText,
        actions: rawActions,
        hasAttachments: currentAttachments.length > 0,
      });

      // Conversa pura / explicação teórica -> 1 balão simples (reaproveita o balão do stream)
      if (actionsPayload.length === 0) {
        const replyText = cleanText || fullResponseText;
        const replyId = liveStreamMsgId || `${Date.now()}-agent`;

        if (liveStreamMsgId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === replyId ? { ...m, text: replyText } : m))
          );
        } else {
          setMessages((prev) => [...prev, { id: replyId, role: 'nob', text: replyText }]);
        }

        if (
          isVoiceBarOpenRef.current &&
          voiceAutoSpeakRef.current &&
          voicePrefsRef.current.engineKind === 'modular_v1' &&
          !options?.skipAutoSpeak
        ) {
          setSpeakingMessageId(replyId);
          speakerRef.current?.speakText(replyText);
        }

        return { text: replyText, logs: [], openedOverlay: false };
      }

      // 4. ESTEIRA CONSOLIDADA NO MESMO BALÃO DO STREAM (sem duplicar balões)
      const baseReporter = createMessageReporter(
        cleanText || 'Executando suas solicitações...',
        `Executando ${actionsPayload.length > 1 ? `lote de ${actionsPayload.length} ações` : 'ação'}...`,
        liveStreamMsgId || undefined
      );
      const turnLogs: ExecutionLogItem[] = [];
      let turnFinalText = cleanText || '';
      const reporter: BatchReporter = {
        setProgress: baseReporter.setProgress,
        addActions: baseReporter.addActions,
        addLog: (ok, text) => {
          turnLogs.push({ ok, text });
          baseReporter.addLog(ok, text);
        },
        setMainText: (text) => {
          turnFinalText = text;
          baseReporter.setMainText(text);
        },
      };

      let effectiveContext: ContextData = activeContext;
      const createdInTurn: ContextData[] = [];

      for (let idx = 0; idx < actionsPayload.length; idx++) {
        const action = actionsPayload[idx];
        const stepTag = actionsPayload.length > 1 ? `(${idx + 1}/${actionsPayload.length}) ` : '';

        // 4A. Mudança de contexto com resolução segura de IDs e itens recém-criados
        if (action.type === 'change_context') {
          const fromCreated = createdInTurn.find(
            (n) =>
              n.id === action.id ||
              (action.name && normalizeSearchKey(n.name) === normalizeSearchKey(action.name))
          );
          const resolved =
            fromCreated ||
            resolveContextFromSnapshot(snapshot, {
              id: action.id,
              ctx_type: action.ctx_type,
              name: action.name,
            });
          if (resolved) {
            effectiveContext = resolved;
            setActiveContext(resolved);
            reporter.addLog(true, `Contexto ajustado para **${resolved.name}**.`);
          } else {
            reporter.addLog(
              false,
              `Não encontrei a pasta **${action.name || action.id || 'informada'}** no mapa.`
            );
          }
          continue;
        }

        // 4B. Controle de Configurações do Sistema (Tema, Skin, Leitura, Voz, Sync, Backup)
        const sysResult = await executeSystemControlAction(action);
        if (sysResult.handled) {
          reporter.setProgress(`${stepTag}Aplicando configuração do sistema...`);
          reporter.addLog(sysResult.ok, sysResult.summary);
          continue;
        }

        // 4C. Verificação de pasta alvo para ações de fábrica/editor editorial em lote
        const needsFolder = [
          'extract_literal',
          'flashcards',
          'multiple_choice',
          'true_false',
          'mindmap',
          'note',
          'audit_folder_comments',
          'refine_folder_formatting',
        ].includes(action.type);

        if (needsFolder && (effectiveContext.type === 'livre' || effectiveContext.type === 'track')) {
          reporter.addLog(
            false,
            `Selecione uma **Disciplina, Assunto ou Caderno** para salvar o conteúdo solicitado.`
          );
          continue;
        }

        // 4D. Despacho das demais ações da esteira
        switch (action.type) {
          case 'exit_to_context':
            handleExitToContext(effectiveContext, reporter);
            break;

          case 'create_track_tree': {
            reporter.setProgress(`${stepTag}Estruturando trilha ${action.track_name || ''}...`);
            const res = await handleCreateTrackTree(
              action.track_name,
              action.disciplines || [],
              reporter
            );
            if (res) {
              createdInTurn.push(...res.createdNodes);
              effectiveContext = res.track;
              setActiveContext(res.track);
            }
            break;
          }

          case 'create_container': {
            reporter.setProgress(`${stepTag}Criando ${action.name || 'pasta'}...`);
            const created = await handleCreateContainer(
              action.c_type,
              action.name,
              action.parent_id,
              action.parent_name,
              snapshot,
              createdInTurn,
              reporter
            );
            if (created) {
              createdInTurn.push(created);
              if (created.type !== 'track') {
                effectiveContext = created;
                setActiveContext(created);
              }
            }
            break;
          }

          case 'manage_container':
            reporter.setProgress(`${stepTag}Atualizando estrutura...`);
            await handleManageContainer(
              action.action,
              action.c_type,
              action.id,
              action.new_name,
              reporter
            );
            break;

          case 'extract_literal':
            reporter.setProgress(`${stepTag}Extraindo itens literais do arquivo...`);
            await handleExtractLiteral(
              action.qty,
              Boolean(action.extract_all),
              effectiveContext,
              action.instructions || '',
              currentAttachments,
              reporter
            );
            break;

          case 'flashcards':
            reporter.setProgress(`${stepTag}Fabricando flashcards...`);
            await handleGenerateFlashcards(
              action.theme,
              action.qty,
              Boolean(action.extract_all),
              effectiveContext,
              action.origem,
              currentAttachments,
              reporter
            );
            break;

          case 'multiple_choice':
            reporter.setProgress(`${stepTag}Elaborando questões de múltipla escolha...`);
            await handleGenerateMultipleChoice(
              action.theme,
              action.qty,
              Boolean(action.extract_all),
              effectiveContext,
              action.origem,
              currentAttachments,
              reporter
            );
            break;

          case 'true_false':
            reporter.setProgress(`${stepTag}Elaborando assertivas Certo/Errado...`);
            await handleGenerateTrueFalse(
              action.theme,
              action.qty,
              Boolean(action.extract_all),
              effectiveContext,
              action.origem,
              currentAttachments,
              reporter
            );
            break;

          case 'mindmap':
            reporter.setProgress(`${stepTag}Projetando Mapa Mental...`);
            await handleGenerateMindMap(
              action.theme,
              effectiveContext,
              action.origem,
              currentAttachments,
              reporter
            );
            break;

          case 'note':
            reporter.setProgress(`${stepTag}Redigindo Nota de Estudo...`);
            await handleGenerateNote(
              action.theme,
              effectiveContext,
              action.origem,
              currentAttachments,
              reporter
            );
            break;

          case 'delete_item':
            reporter.setProgress(`${stepTag}Excluindo arquivo...`);
            await handleDeleteItem(action.item_id, reporter);
            break;

          case 'clear_folder':
            reporter.setProgress(`${stepTag}Esvaziando pasta...`);
            await handleClearFolder(effectiveContext, reporter);
            break;

          case 'move_item':
            reporter.setProgress(`${stepTag}Movendo arquivo...`);
            await handleMoveCopyItem(action.item_id, action.target_name, 'move', reporter);
            break;

          case 'copy_item':
            reporter.setProgress(`${stepTag}Copiando arquivo...`);
            await handleMoveCopyItem(action.item_id, action.target_name, 'copy', reporter);
            break;

          case 'audit_folder_comments': {
            try {
              const res = await auditFolderComments({
                context: effectiveContext,
                provider: selectedProvider,
                limit: action.limit,
                overwriteExisting: Boolean(action.overwrite_existing),
                instructions: action.instructions || '',
                onProgress: (msg) => reporter.setProgress(`${stepTag}${msg}`),
              });
              if (res.totalEligible === 0) {
                reporter.addLog(
                  true,
                  `Todas as questões de **${effectiveContext.name}** já possuem comentário.`
                );
              } else {
                const restMsg =
                  res.remainingCount > 0
                    ? ` (restam **${res.remainingCount}** — peça "continue" para o próximo lote)`
                    : '';
                reporter.addLog(
                  true,
                  `Comentários didáticos gerados em **${res.updatedCount} questões** de **${effectiveContext.name}**${restMsg}.`
                );
                if (res.updatedIds.length > 0) {
                  reporter.addActions([
                    {
                      type: 'play_avulso',
                      payload: { itemIds: res.updatedIds.join(','), category: 'questions' },
                    },
                    { type: 'view_folder', payload: { context: effectiveContext, module: 'question' } },
                  ]);
                }
              }
            } catch (err: any) {
              reporter.addLog(false, `Falha ao auditar comentários: ${err.message}`);
            }
            break;
          }

          case 'refine_folder_formatting': {
            try {
              const res = await refineFolderFormatting({
                context: effectiveContext,
                provider: selectedProvider,
                limit: action.limit,
                instructions: action.instructions || '',
                onProgress: (msg) => reporter.setProgress(`${stepTag}${msg}`),
              });
              if (res.totalFound === 0) {
                reporter.addLog(
                  false,
                  `Nenhuma questão ou flashcard encontrado em **${effectiveContext.name}** para refinar.`
                );
              } else {
                const restMsg =
                  res.remainingCount > 0
                    ? ` (restam **${res.remainingCount}** — peça "continue" para o próximo lote)`
                    : '';
                reporter.addLog(
                  true,
                  `**${res.updatedCount} itens** revisados e formatados em **${effectiveContext.name}**${restMsg}.`
                );
                if (res.updatedIds.length > 0) {
                  reporter.addActions([
                    {
                      type: 'play_avulso',
                      payload: { itemIds: res.updatedIds.join(','), category: 'questions' },
                    },
                    { type: 'view_folder', payload: { context: effectiveContext } },
                  ]);
                }
              }
            } catch (err: any) {
              reporter.addLog(false, `Falha ao refinar formatação da pasta: ${err.message}`);
            }
            break;
          }

          case 'refine_item_content': {
            try {
              const res = await refineSingleItem({
                itemId: action.item_id,
                provider: selectedProvider,
                instructions: action.instructions || '',
                onProgress: (msg) => reporter.setProgress(`${stepTag}${msg}`),
              });
              reporter.addLog(res.ok, res.summary);
            } catch (err: any) {
              reporter.addLog(false, `Falha ao refinar item: ${err.message}`);
            }
            break;
          }

          case 'analyze_performance':
            reporter.setProgress(`${stepTag}Gerando diagnóstico 360º...`);
            await handleAnalyzePerformance(
              action.scope === 'specific' ? 'specific' : 'global',
              effectiveContext,
              reporter
            );
            break;

          case 'daily_coach':
            reporter.setProgress(`${stepTag}Ativando Radar Diário...`);
            await handleDailyCoach(reporter);
            break;

          case 'error_xray':
            reporter.setProgress(`${stepTag}Mapeando seus 3 piores assuntos...`);
            await handleErrorXray(
              action.scope === 'specific' && effectiveContext.type !== 'livre'
                ? 'specific'
                : 'global',
              effectiveContext,
              reporter
            );
            break;

          case 'create_task':
            reporter.setProgress(`${stepTag}Agendando missão...`);
            await handleCreateTask(action.title, action.date, action.target_name, reporter);
            break;

          case 'reschedule_task':
            reporter.setProgress(`${stepTag}Remarcando tarefa...`);
            await handleRescheduleTask(action.task_id, action.new_date, reporter);
            break;

          case 'smart_postpone':
            reporter.setProgress(`${stepTag}Reorganizando atrasos...`);
            await handleSmartPostpone(reporter);
            break;

          case 'create_track_plan':
            reporter.setProgress(`${stepTag}Montando plano de estudos...`);
            await handleCreateTrackPlan(
              action.track_name,
              action.disciplines,
              action.start_date,
              action.end_date,
              reporter
            );
            break;

          case 'start_simulation':
            await handleStartAutoSimulation(
              action.mode || 'mix',
              action.qty || 20,
              action.theme || 'Geral',
              action.timeLimitMinutes,
              reporter
            );
            break;

          case 'start_mix':
            await handleStartMixSession(
              action.theme || 'Geral',
              action.mode,
              action.qty,
              reporter
            );
            break;

          case 'start_audio_review': {
            const requestedSource =
              action.source === 'due_flashcards' ||
              action.source === 'error_notebook' ||
              action.source === 'folder' ||
              action.source === 'mixed_due'
                ? action.source
                : effectiveContext.type !== 'livre'
                ? 'folder'
                : 'mixed_due';
            const resolvedSource =
              requestedSource === 'folder' && effectiveContext.type === 'livre'
                ? 'mixed_due'
                : requestedSource;
            const resolvedMode = action.mode === 'podcast' ? 'podcast' : 'interactive';

            setActiveAudioReview({
              source: resolvedSource,
              mode: resolvedMode,
              qty: Number(action.qty) || 15,
              context: effectiveContext,
              provider: selectedProvider,
            });
            reporter.addLog(
              true,
              `Modo **${resolvedMode === 'podcast' ? 'Podcast (Só Ouvir)' : 'Revisão Auditiva Interativa'}** aberto.`
            );
            break;
          }

          case 'auto_flashcard':
            await handleAutoFlashcard(action.front, action.back, action.target_name, reporter);
            break;

          case 'update_profile':
            if (action.profile) {
              setLearningProfile(action.profile);
              localStorage.setItem('nob_learning_profile', action.profile);
              markPreferenceDirty('nobProfile');
              reporter.addLog(true, `Perfil de aprendizagem salvo e sincronizado: "${action.profile}".`);
            }
            break;
        }
      }

      reporter.setProgress(null);

      const openedOverlay = actionsPayload.some((a) =>
        ['start_simulation', 'start_mix', 'start_audio_review', 'exit_to_context'].includes(a.type)
      );

      if (
        isVoiceBarOpenRef.current &&
        voiceAutoSpeakRef.current &&
        voicePrefsRef.current.engineKind === 'modular_v1' &&
        !options?.skipAutoSpeak &&
        !openedOverlay
      ) {
        const spokenParts: string[] = [];
        if (turnFinalText.trim()) spokenParts.push(turnFinalText.trim());
        if (turnLogs.length > 0) {
          spokenParts.push(turnLogs.map((l) => l.text).join('. '));
        }
        const toSpeak = spokenParts.join('. ').trim();
        if (toSpeak) {
          speakerRef.current?.speakText(toSpeak);
        }
      }

      return { text: turnFinalText, logs: turnLogs, openedOverlay };
    } catch (error: any) {
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-err`, role: 'nob', text: `⚠️ **Erro de Inteligência:** ${error.message}` },
      ]);
      return null;
    } finally {
      setStreamingMsgId(null);
      setIsTyping(false);
    }
  };

  sendMessageRef.current = handleSendMessage;
    

  // ============================================================================
  // FÁBRICA UNIVERSAL: EXTRATOR LITERAL DE PDF (MISTO)
  // ============================================================================
  const handleExtractLiteral = async (
    qty: number,
    extractAll: boolean,
    ctxOverride?: ContextData,
    instructions: string = '',
    fileAttachments: any[] = [],
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      const warn = 'Selecione uma **Disciplina, Assunto ou Caderno** antes de extrair as questões.';
      if (batchReporter) batchReporter.addLog(false, warn);
      else createMessageReporter(`⚠️ **Atenção:** ${warn}`);
      setIsActionMenuOpen(false);
      return;
    }

    const quantidadeFinal = qty || 10;
    const msgQtd = extractAll ? 'TODAS as questões' : `${quantidadeFinal} questão(ões)`;
    setIsActionMenuOpen(false);
    if (!batchReporter) {
      setInputText('');
      setIsTyping(true);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        `Transcrevendo literalmente **${msgQtd}** para **${ctx.name}**.`,
        'Lendo o arquivo e estruturando questões...'
      );

    try {
      const qtyRule = extractAll
        ? `2. QUANTIDADE ALVO: Extraia TODOS os itens encontrados no documento (ou na seção do tema especificado). Não há limite máximo de quantidade, varra até o fim.`
        : `2. QUANTIDADE ALVO: A quantidade limite solicitada para esta extração é de até ${quantidadeFinal} itens. Extraia somente até atingir essa quantidade (começando do início do documento ou da seção do tema especificado). Pare a extração imediatamente ao bater a meta.`;

      const secretPrompt = `Atue como um examinador e especialista em concursos públicos e aprendizado de alto nível.

      Estou enviando em anexo um material. Sua tarefa é EXTRAIR as informações deste documento e formatá-las de acordo com o meu pedido: "${instructions}".
      
      🚨 REGRAS DE ESCOPO E QUANTIDADE DE BUSCA:
1. TEMA/ASSUNTO: Se um assunto ou tema específico foi mencionado no meu pedido acima, varra o documento e extraia os itens EXCLUSIVAMENTE a partir (ou dentro) daquela seção correspondente ao tema. Se nenhum tema específico foi exigido, varra o conteúdo todo do documento livremente.
      ${qtyRule}
3. LIMITE REAL DO ARQUIVO: Se o documento (ou a seção do tema) tiver menos itens do que a meta solicitada, retorne APENAS os itens que existem na íntegra. É ESTRITAMENTE PROIBIDO inventar, criar ou adaptar questões para tentar atingir a meta.
      
      🚨 REGRA DE IMAGENS E GRÁFICOS: Se no material original a questão exigir análise de uma imagem, tirinha, tabela ou gráfico que você não consegue ler, NÃO tente adivinhar. Insira EXATAMENTE a tag [IMAGEM_PENDENTE] no meio do texto (enunciado, alternativa ou justificativa) onde a imagem deveria estar, preservando o resto da estrutura JSON intacta.
      
      Extraia todos os itens em seus formatos originais (Certo/Errado ou Múltipla escolha, conforme o caso) respeitando o escopo definido acima.
      Para questões de Certo/Errado, é OBRIGATÓRIO incluir TODO o texto de comando e contexto que antecede a assertiva, removendo apenas a numeração e as informações de banca e prova.
      OBS.: O campo "justificativa" é apenas para os comentários encontrados; se não houver comentário, deixe "".
      
      Regra vital: Retorne EXCLUSIVAMENTE um JSON válido com esta estrutura:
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

      const response = await fetch(`${getNobApiUrl()}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          skipRag: true,
          files: fileAttachments,
        }),
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('Falha no servidor ao decodificar a extração.');
      }
      if (!data.success) throw new Error(data.error);

      if (String(data.text || '').includes('[IMAGEM_PENDENTE]')) {
        redirectToImporterWithPendingImages(data.text, ctx, reporter);
        return;
      }

      const objetoJson = extractJsonObjectFromLlm(data.text);
      if (objetoJson.tipo_importacao !== 'extracao_mista' || !objetoJson.dados) {
        throw new Error('Formato JSON inválido para Extração Mista.');
      }

      const arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      const { targetDisciplineId, targetTopicId, targetNotebookId } = await resolveDestinationIds(ctx);

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
          let type = '';
          let contentObj: any = { prompt: item.enunciado, explanation: item.justificativa || '' };

          if (item.formato === 'multipla_escolha') {
            type = 'multiple_choice';
            contentObj.options = parseMultipleChoiceOptions(item.alternativas || []);
            contentObj.correct_answer = [(item.gabarito || 'A').toUpperCase().charAt(0)];
          } else if (item.formato === 'flashcard') {
            type = 'flashcard';
            contentObj = {
              type: 'flashcard',
              front: item.frente || item.enunciado,
              back: item.verso || item.resposta,
            };
          } else {
            type = 'true_false';
            contentObj.options = [
              { id: 'C', text: 'Certo' },
              { id: 'E', text: 'Errado' },
            ];
            contentObj.correct_answer = [(item.resposta || '').toUpperCase().startsWith('C') ? 'C' : 'E'];
          }

          const record = await database.get('questions').create((q: any) => {
            q.disciplineId = targetDisciplineId;
            q.topicId = targetTopicId;
            q.type = type;
            q.content = JSON.stringify(contentObj);
            q.metadata = JSON.stringify({
              source: 'Scanner NOB',
              imported_at: new Date().toISOString(),
            });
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

      reporter.addLog(
        true,
        `**${insertedIds.length} itens** extraídos literalmente para **${ctx.name}**.`
      );
      reporter.addActions([
        { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'questions' } },
        { type: 'view_folder', payload: { context: ctx, module: 'question' } },
      ]);
    } catch (error: any) {
      reporter.addLog(false, `Falha no Scanner: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE CONTEÚDO: FLASHCARDS
  // ============================================================================
  const handleGenerateFlashcards = async (
    temaOverride?: string,
    qtyOverride?: number,
    extractAll?: boolean,
    ctxOverride?: ContextData,
    origemOverride?: string,
    fileAttachments: any[] = [],
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      const warn = 'Selecione uma **Disciplina, Assunto ou Caderno** antes de gerar flashcards.';
      if (batchReporter) batchReporter.addLog(false, warn);
      else createMessageReporter(`⚠️ **Atenção:** ${warn}`);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      createMessageReporter(
        '⚠️ **Faltou o comando!** Digite a quantidade e o tema (ex: "Gere 5 flashcards sobre Licitações") e clique novamente.'
      );
      setIsActionMenuOpen(false);
      return;
    }

    const quantidadeFinal =
      qtyOverride || Math.max(1, Math.min(parseInt(temaRaw.match(/\d+/)?.[0] || '10', 10), 30));
    const msgQtd = extractAll ? 'TODOS os flashcards possíveis' : `${quantidadeFinal} flashcard(s)`;

    setIsActionMenuOpen(false);
    if (!batchReporter) {
      if (!temaOverride) {
        setMessages((prev) => [...prev, { id: `${Date.now()}-user`, role: 'user', text: temaRaw }]);
      }
      setInputText('');
      setIsTyping(true);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        `Produzindo **${msgQtd}** para **${ctx.name}**.`,
        'Gerando flashcards estruturados...'
      );

    let comportamentIA = 'Crie flashcards curtos, diretos e de alto nível usando sua base de conhecimento.';
    if (origemOverride === 'extrair_pdf') {
      comportamentIA = extractAll
        ? 'ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia TODAS as informações correspondentes do documento sem inventar itens.'
        : `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia até ${quantidadeFinal} itens existentes no documento sem inventar nada.`;
      comportamentIA +=
        '\n🚨 REGRA DE IMAGENS: Se exigir análise de imagem/gráfico ausente, insira [IMAGEM_PENDENTE] no local.';
    } else if (origemOverride === 'gerar_pdf') {
      comportamentIA =
        'ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base para criar flashcards novos inspirados nele.';
    }

    try {
      const secretPrompt = `Atue como um examinador e especialista em concursos públicos. Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      ${extractAll ? 'Formate TODOS os flashcards que conseguir extrair sobre o assunto.' : `Formate exatamente ${quantidadeFinal} flashcards curtos, diretos e de alto nível.`}
      Use tags HTML limpas (<strong>, <mark>, <ul>, <li>) para facilitar a leitura.
      Retorne EXCLUSIVAMENTE um JSON válido neste formato:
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

      const response = await fetch(`${getNobApiUrl()}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          skipRag: true,
          files: fileAttachments,
        }),
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('O servidor falhou ao processar a resposta.');
      }
      if (!data.success) throw new Error(data.error);

      if (String(data.text || '').includes('[IMAGEM_PENDENTE]')) {
        redirectToImporterWithPendingImages(data.text, ctx, reporter);
        return;
      }

      const objetoJson = extractJsonObjectFromLlm(data.text);
      if (objetoJson.tipo_importacao !== 'flashcard' || !objetoJson.dados) {
        throw new Error('O motor não retornou o formato estruturado de flashcard.');
      }

      const arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      const { targetDisciplineId, targetTopicId, targetNotebookId } = await resolveDestinationIds(ctx);

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
          const record = await database.get('questions').create((q: any) => {
            q.disciplineId = targetDisciplineId;
            q.topicId = targetTopicId;
            q.type = 'flashcard';
            q.content = JSON.stringify({ type: 'flashcard', front: item.frente, back: item.verso });
            q.metadata = JSON.stringify({
              source: `Nob IA (${selectedProvider})`,
              imported_at: new Date().toISOString(),
            });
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

      reporter.addLog(true, `**${insertedIds.length} flashcards** salvos em **${ctx.name}**.`);
      reporter.addActions([
        { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'flashcard' } },
        { type: 'view_folder', payload: { context: ctx, module: 'flashcard' } },
      ]);
    } catch (error: any) {
      reporter.addLog(false, `Falha ao gerar flashcards: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE QUESTÕES: MÚLTIPLA ESCOLHA
  // ============================================================================
  const handleGenerateMultipleChoice = async (
    temaOverride?: string,
    qtyOverride?: number,
    extractAll?: boolean,
    ctxOverride?: ContextData,
    origemOverride?: string,
    fileAttachments: any[] = [],
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      const warn = 'Selecione uma **Disciplina, Assunto ou Caderno** antes de gerar questões.';
      if (batchReporter) batchReporter.addLog(false, warn);
      else createMessageReporter(`⚠️ **Atenção:** ${warn}`);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      createMessageReporter(
        '⚠️ **Faltou o comando!** Digite a quantidade e o tema (ex: "Gere 5 questões de múltipla escolha") e clique novamente.'
      );
      setIsActionMenuOpen(false);
      return;
    }

    const quantidadeFinal =
      qtyOverride || Math.max(1, Math.min(parseInt(temaRaw.match(/\d+/)?.[0] || '5', 10), 20));
    const msgQtd = extractAll ? 'TODAS as questões possíveis' : `${quantidadeFinal} questão(ões)`;

    setIsActionMenuOpen(false);
    if (!batchReporter) {
      if (!temaOverride) {
        setMessages((prev) => [...prev, { id: `${Date.now()}-user`, role: 'user', text: temaRaw }]);
      }
      setInputText('');
      setIsTyping(true);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        `Elaborando **${msgQtd} de múltipla escolha** para **${ctx.name}**.`,
        'Redigindo enunciados, alternativas e comentários...'
      );

    let comportamentIA = 'Crie questões inéditas usando sua base de conhecimento ampla.';
    if (origemOverride === 'extrair_pdf') {
      comportamentIA = extractAll
        ? 'ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia TODAS as questões existentes no documento sem inventar nada.'
        : `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia até ${quantidadeFinal} questões existentes no documento sem inventar nada.`;
      comportamentIA +=
        '\n🚨 REGRA DE IMAGENS: Se exigir análise de imagem/gráfico ausente, insira [IMAGEM_PENDENTE] no local.';
    } else if (origemOverride === 'gerar_pdf') {
      comportamentIA =
        'ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base para criar questões inéditas inspiradas nele.';
    }

    try {
      const secretPrompt = `Atue como um examinador sênior de bancas de concurso público (FGV, Cebraspe, FCC). Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      ${extractAll ? 'Formate TODAS as questões de múltipla escolha que conseguir extrair.' : `Formate exatamente ${quantidadeFinal} questões de múltipla escolha (5 alternativas: A, B, C, D, E).`}
      Use <strong> nos termos-chave do enunciado e <mark> / <ul> / <li> na justificativa.
      Retorne EXCLUSIVAMENTE um JSON válido neste formato:
      \`\`\`json
      {
        "tipo_importacao": "multipla_escolha",
        "dados": [
          {
            "enunciado": "Texto completo da questão",
            "alternativas": ["A) ...", "B) ...", "C) ...", "D) ...", "E) ..."],
            "gabarito": "C",
            "justificativa": "Comentário detalhado com embasamento"
          }
        ]
      }
      \`\`\``;

      const response = await fetch(`${getNobApiUrl()}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          skipRag: true,
          files: fileAttachments,
        }),
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('O servidor falhou ao processar a resposta.');
      }
      if (!data.success) throw new Error(data.error);

      if (String(data.text || '').includes('[IMAGEM_PENDENTE]')) {
        redirectToImporterWithPendingImages(data.text, ctx, reporter);
        return;
      }

      const objetoJson = extractJsonObjectFromLlm(data.text);
      if (objetoJson.tipo_importacao !== 'multipla_escolha' || !objetoJson.dados) {
        throw new Error('O motor não retornou o formato estruturado de múltipla escolha.');
      }

      const arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      const { targetDisciplineId, targetTopicId, targetNotebookId } = await resolveDestinationIds(ctx);

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
          const opcoesMapeadas = parseMultipleChoiceOptions(item.alternativas || []);
          const gabaritoChar = String(item.gabarito || 'A').trim().toUpperCase().charAt(0);
          const record = await database.get('questions').create((q: any) => {
            q.disciplineId = targetDisciplineId;
            q.topicId = targetTopicId;
            q.type = 'multiple_choice';
            q.content = JSON.stringify({
              prompt: item.enunciado,
              options: opcoesMapeadas,
              correct_answer: [gabaritoChar],
              explanation: item.justificativa || '',
            });
            q.metadata = JSON.stringify({
              source: `Nob IA (${selectedProvider})`,
              imported_at: new Date().toISOString(),
            });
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

      reporter.addLog(
        true,
        `**${insertedIds.length} questões de múltipla escolha** salvas em **${ctx.name}**.`
      );
      reporter.addActions([
        { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'questions' } },
        { type: 'view_folder', payload: { context: ctx, module: 'question' } },
      ]);
    } catch (error: any) {
      reporter.addLog(false, `Falha ao gerar múltipla escolha: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE QUESTÕES: CERTO OU ERRADO
  // ============================================================================
  const handleGenerateTrueFalse = async (
    temaOverride?: string,
    qtyOverride?: number,
    extractAll?: boolean,
    ctxOverride?: ContextData,
    origemOverride?: string,
    fileAttachments: any[] = [],
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      const warn = 'Selecione uma **Disciplina, Assunto ou Caderno** antes de gerar questões.';
      if (batchReporter) batchReporter.addLog(false, warn);
      else createMessageReporter(`⚠️ **Atenção:** ${warn}`);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      createMessageReporter('⚠️ **Faltou o comando!** Digite a quantidade e o tema e clique novamente.');
      setIsActionMenuOpen(false);
      return;
    }

    const quantidadeFinal =
      qtyOverride || Math.max(1, Math.min(parseInt(temaRaw.match(/\d+/)?.[0] || '10', 10), 25));
    const msgQtd = extractAll ? 'TODOS os itens possíveis' : `${quantidadeFinal} item(ns)`;

    setIsActionMenuOpen(false);
    if (!batchReporter) {
      if (!temaOverride) {
        setMessages((prev) => [...prev, { id: `${Date.now()}-user`, role: 'user', text: temaRaw }]);
      }
      setInputText('');
      setIsTyping(true);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        `Elaborando **${msgQtd} de Certo ou Errado** para **${ctx.name}**.`,
        'Estruturando assertivas e comentários...'
      );

    let comportamentIA =
      'Crie assertivas inéditas usando sua base de conhecimento ampla, incluindo o contexto/comando antes da assertiva.';
    if (origemOverride === 'extrair_pdf') {
      comportamentIA = extractAll
        ? 'ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia TODAS as questões Certo/Errado do documento sem inventar nada, preservando o comando completo.'
        : `ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia até ${quantidadeFinal} questões Certo/Errado do documento sem inventar nada, preservando o comando completo.`;
      comportamentIA +=
        '\n🚨 REGRA DE IMAGENS: Se exigir análise de imagem/gráfico ausente, insira [IMAGEM_PENDENTE] no local.';
    } else if (origemOverride === 'gerar_pdf') {
      comportamentIA =
        'ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base para criar assertivas inéditas inspiradas nele.';
    }

    try {
      const secretPrompt = `Atue como um examinador sênior do Cebraspe. Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      ${extractAll ? 'Formate TODAS as assertivas Certo/Errado encontradas.' : `Formate exatamente ${quantidadeFinal} assertivas inéditas do tipo CERTO ou ERRADO.`}
      Use <strong> nos verbos/termos críticos da assertiva e <mark> na justificativa.
      Retorne EXCLUSIVAMENTE um JSON válido neste formato:
      \`\`\`json
      {
        "tipo_importacao": "certo_errado",
        "dados": [
          {
            "pergunta": "Texto da assertiva aqui.",
            "resposta": "Certo",
            "justificativa": "Breve comentário com embasamento."
          }
        ]
      }
      \`\`\``;

      const response = await fetch(`${getNobApiUrl()}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          skipRag: true,
          files: fileAttachments,
        }),
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('O servidor falhou ao processar a resposta.');
      }
      if (!data.success) throw new Error(data.error);

      if (String(data.text || '').includes('[IMAGEM_PENDENTE]')) {
        redirectToImporterWithPendingImages(data.text, ctx, reporter);
        return;
      }

      const objetoJson = extractJsonObjectFromLlm(data.text);
      if (objetoJson.tipo_importacao !== 'certo_errado' || !objetoJson.dados) {
        throw new Error('O motor não retornou o formato estruturado de Certo/Errado.');
      }

      const arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      const { targetDisciplineId, targetTopicId, targetNotebookId } = await resolveDestinationIds(ctx);

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
          const record = await database.get('questions').create((q: any) => {
            q.disciplineId = targetDisciplineId;
            q.topicId = targetTopicId;
            q.type = 'true_false';
            q.content = JSON.stringify({
              prompt: item.pergunta || item.enunciado,
              options: [
                { id: 'C', text: 'Certo' },
                { id: 'E', text: 'Errado' },
              ],
              correct_answer: [String(item.resposta || '').toUpperCase().startsWith('C') ? 'C' : 'E'],
              explanation: item.justificativa || '',
            });
            q.metadata = JSON.stringify({
              source: `Nob IA (${selectedProvider})`,
              imported_at: new Date().toISOString(),
            });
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

      reporter.addLog(
        true,
        `**${insertedIds.length} assertivas (Certo/Errado)** salvas em **${ctx.name}**.`
      );
      reporter.addActions([
        { type: 'play_avulso', payload: { itemIds: insertedIds.join(','), category: 'questions' } },
        { type: 'view_folder', payload: { context: ctx, module: 'question' } },
      ]);
    } catch (error: any) {
      reporter.addLog(false, `Falha ao gerar Certo/Errado: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE CONTEÚDO: MAPA MENTAL
  // ============================================================================
  const handleGenerateMindMap = async (
    temaOverride?: string,
    ctxOverride?: ContextData,
    origemOverride?: string,
    fileAttachments: any[] = [],
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      const warn = 'Selecione uma **Disciplina, Assunto ou Caderno** antes de gerar mapas mentais.';
      if (batchReporter) batchReporter.addLog(false, warn);
      else createMessageReporter(`⚠️ **Atenção:** ${warn}`);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      createMessageReporter(
        '⚠️ **Faltou o comando!** Digite sobre o que você quer o mapa (ex: "Mapa mental sobre Licitações").'
      );
      setIsActionMenuOpen(false);
      return;
    }

    setIsActionMenuOpen(false);
    if (!batchReporter) {
      if (!temaOverride) {
        setMessages((prev) => [...prev, { id: `${Date.now()}-user`, role: 'user', text: temaRaw }]);
      }
      setInputText('');
      setIsTyping(true);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        `Projetando **Mapa Mental** para **${ctx.name}**.`,
        'Estruturando nós e conexões...'
      );

    let comportamentIA = 'Crie um mapa mental inédito e aprofundado usando sua base de conhecimento.';
    if (origemOverride === 'extrair_pdf') {
      comportamentIA =
        'ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia os tópicos estruturais do documento anexo sem inventar tópicos externos.';
    } else if (origemOverride === 'gerar_pdf') {
      comportamentIA =
        'ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base para sintetizar o mapa mental.';
    }

    try {
      const secretPrompt = `Atue como um especialista em sintetização visual. Analise a solicitação: "${temaRaw}".
      ${comportamentIA}
      Crie 1 mapa mental aprofundado e bem estruturado.
      Retorne EXCLUSIVAMENTE um JSON válido neste formato:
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

      const response = await fetch(`${getNobApiUrl()}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          skipRag: true,
          files: fileAttachments,
        }),
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('O servidor falhou ao processar a resposta.');
      }
      if (!data.success) throw new Error(data.error);

      const objetoJson = extractJsonObjectFromLlm(data.text);
      if (objetoJson.tipo_importacao !== 'mapa_mental' || !objetoJson.dados) {
        throw new Error('Formato JSON inválido para Mapa Mental.');
      }

      const arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      const { targetDisciplineId, targetTopicId, targetNotebookId } = await resolveDestinationIds(ctx);

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
          const { nodes, edges } = convertMindMapJsonToNodes(item.tema_central, item.ramos || []);
          const record = await database.get('questions').create((q: any) => {
            q.disciplineId = targetDisciplineId;
            q.topicId = targetTopicId;
            q.type = 'mindmap';
            q.name = item.tema_central;
            q.content = JSON.stringify({
              prompt: item.tema_central,
              nodes,
              edges,
              edgeStyle: 'smoothstep',
            });
            q.metadata = JSON.stringify({
              source: `Nob IA (${selectedProvider})`,
              imported_at: new Date().toISOString(),
            });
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

      reporter.addLog(true, `Mapa Mental salvo em **${ctx.name}**.`);
      reporter.addActions([{ type: 'view_folder', payload: { context: ctx, module: 'mindmap' } }]);
    } catch (error: any) {
      reporter.addLog(false, `Falha ao gerar Mapa Mental: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // FÁBRICA AUTOMÁTICA DE CONTEÚDO: NOTA DE ESTUDO (RESUMO)
  // ============================================================================
  const handleGenerateNote = async (
    temaOverride?: string,
    ctxOverride?: ContextData,
    origemOverride?: string,
    fileAttachments: any[] = [],
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;

    if (ctx.type === 'livre' || ctx.type === 'track') {
      const warn = 'Selecione uma **Disciplina, Assunto ou Caderno** antes de gerar notas de estudo.';
      if (batchReporter) batchReporter.addLog(false, warn);
      else createMessageReporter(`⚠️ **Atenção:** ${warn}`);
      setIsActionMenuOpen(false);
      return;
    }

    const temaRaw = (temaOverride || inputText).trim();
    if (!temaRaw) {
      createMessageReporter('⚠️ **Faltou o comando!** Digite sobre o que você quer o resumo.');
      setIsActionMenuOpen(false);
      return;
    }

    setIsActionMenuOpen(false);
    if (!batchReporter) {
      if (!temaOverride) {
        setMessages((prev) => [...prev, { id: `${Date.now()}-user`, role: 'user', text: temaRaw }]);
      }
      setInputText('');
      setIsTyping(true);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        `Redigindo **Nota de Estudo** para **${ctx.name}**.`,
        'Estruturando resumo teórico...'
      );

    let comportamentIA = 'Crie um resumo teórico inédito e elegante usando sua base de conhecimento.';
    if (origemOverride === 'extrair_pdf') {
      comportamentIA =
        'ATENÇÃO: AJA COMO UM SCANNER LITERÁRIO. Extraia o texto do documento fornecido em HTML estruturado fiel ao original.';
    } else if (origemOverride === 'gerar_pdf') {
      comportamentIA =
        'ATENÇÃO: Use o documento anexo EXCLUSIVAMENTE como base para redigir a Nota de Estudo didática.';
    }

    const isErrorNotebookNote = /caderno de erros/i.test(temaRaw);
    const errorNotebookRule = isErrorNotebookNote
      ? `\nAgrupe obrigatoriamente o HTML nestas 3 seções:
      <h3>🛑 Erros Conceituais (Falta de Base)</h3>
      <h3>⚠️ Erros de Distração (Pegadinhas de Prova)</h3>
      <h3>📖 Erros de Interpretação de Texto</h3>`
      : '';

    try {
      const secretPrompt = `Atue como um professor de cursinho focado em alto rendimento. Analise a solicitação: "${temaRaw}".
      ${comportamentIA}${errorNotebookRule}
      Crie 1 resumo teórico elegante e estruturado em HTML limpo (<h2>, <h3>, <ul>, <li>, <strong>, <blockquote>).
      Retorne EXCLUSIVAMENTE um JSON válido neste formato:
      \`\`\`json
      {
        "tipo_importacao": "nota_estudo",
        "dados": [
          {
            "titulo": "Título do Resumo",
            "html": "<h2>Introdução</h2><p>Texto do resumo aqui...</p>"
          }
        ]
      }
      \`\`\``;

      const response = await fetch(`${getNobApiUrl()}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          skipRag: true,
          files: fileAttachments,
        }),
      });

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('O servidor falhou ao processar a resposta.');
      }
      if (!data.success) throw new Error(data.error);

      const objetoJson = extractJsonObjectFromLlm(data.text);
      if (objetoJson.tipo_importacao !== 'nota_estudo' || !objetoJson.dados) {
        throw new Error('Formato JSON inválido para Nota de Estudo.');
      }

      const arrayDados = Array.isArray(objetoJson.dados) ? objetoJson.dados : [objetoJson.dados];
      const { targetDisciplineId, targetTopicId, targetNotebookId } = await resolveDestinationIds(ctx);

      const insertedIds: string[] = [];
      await database.write(async () => {
        for (const item of arrayDados) {
          const record = await database.get('questions').create((q: any) => {
            q.disciplineId = targetDisciplineId;
            q.topicId = targetTopicId;
            q.type = 'note';
            q.name = item.titulo;
            q.content = JSON.stringify({ title: item.titulo, rawText: item.html });
            q.metadata = JSON.stringify({
              source: `Nob IA (${selectedProvider})`,
              imported_at: new Date().toISOString(),
            });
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

      reporter.addLog(true, `Nota de Estudo salva em **${ctx.name}**.`);
      reporter.addActions([{ type: 'view_folder', payload: { context: ctx, module: 'note' } }]);
    } catch (error: any) {
      reporter.addLog(false, `Falha ao gerar Nota de Estudo: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // GUARDIÃO DE ARQUIVOS (CRUD ESPACIAL)
  // ============================================================================
  const handleDeleteItem = async (itemId: string, batchReporter?: BatchReporter) => {
    try {
      await database.write(async () => {
        const record = await database.get('questions').find(itemId);
        await record.markAsDeleted();
        const nbItems = await database.get('notebook_items').query(Q.where('item_id', itemId)).fetch();
        for (const nb of nbItems) await nb.markAsDeleted();
      });
      batchReporter?.addLog(true, 'Arquivo excluído permanentemente da base.');
    } catch (e: any) {
      batchReporter?.addLog(false, `Falha ao excluir item: ${e.message}`);
    }
  };

  const handleClearFolder = async (ctxOverride?: ContextData, batchReporter?: BatchReporter) => {
    const ctx = ctxOverride || activeContext;
    if (ctx.type === 'livre') return;
    try {
      let removedCount = 0;
      await database.write(async () => {
        let qQuery: any[] = [];
        if (ctx.type === 'notebook') {
          const nItems = await database.get('notebook_items').query(Q.where('notebook_id', ctx.id)).fetch();
          removedCount = nItems.length;
          for (const nb of nItems) await nb.markAsDeleted();
        } else if (ctx.type === 'topic') {
          qQuery = [Q.where('topic_id', ctx.id)];
        } else if (ctx.type === 'discipline') {
          qQuery = [Q.where('discipline_id', ctx.id)];
        }

        if (qQuery.length > 0) {
          const items = await database.get('questions').query(...qQuery).fetch();
          removedCount = items.length;
          for (const item of items) await item.markAsDeleted();
        }
      });
      batchReporter?.addLog(true, `Pasta **${ctx.name}** esvaziada (${removedCount} itens removidos).`);
    } catch (e: any) {
      batchReporter?.addLog(false, `Falha ao limpar pasta: ${e.message}`);
    }
  };

  const handleMoveCopyItem = async (
    itemId: string,
    targetName: string,
    action: 'move' | 'copy',
    batchReporter?: BatchReporter
  ) => {
    try {
      const term = normalizeSearchKey(targetName);
      let targetId: string | null = null;
      let targetType: 'notebook' | 'discipline' | 'topic' | null = null;
      let targetTopicDiscId: string | null = null;

      const nbs = await database.get('notebooks').query().fetch();
      let found: any = nbs.find((n: any) => normalizeSearchKey(n.name).includes(term));
      if (found) {
        targetId = found.id;
        targetType = 'notebook';
      } else {
        const tps = await database.get('topics').query().fetch();
        found = tps.find((t: any) => normalizeSearchKey(t.name).includes(term));
        if (found) {
          targetId = found.id;
          targetType = 'topic';
          targetTopicDiscId = found.disciplineId || null;
        } else {
          const discs = await database.get('disciplines').query().fetch();
          found = discs.find((d: any) => normalizeSearchKey(d.name).includes(term));
          if (found) {
            targetId = found.id;
            targetType = 'discipline';
          }
        }
      }

      if (!targetId || !targetType) {
        batchReporter?.addLog(
          false,
          `Destino "${targetName}" não encontrado para transferir o arquivo.`
        );
        return;
      }

      const record: any = await database.get('questions').find(itemId);
      await database.write(async () => {
        if (action === 'move') {
          if (targetType === 'notebook') {
            await database.get('notebook_items').create((ni: any) => {
              ni.notebookId = targetId;
              ni.itemId = itemId;
            });
          } else if (targetType === 'topic') {
            await record.update((q: any) => {
              q.topicId = targetId;
              if (targetTopicDiscId) q.disciplineId = targetTopicDiscId;
            });
          } else {
            await record.update((q: any) => {
              q.disciplineId = targetId;
              q.topicId = null;
            });
          }
        } else {
          const newRecord = await database.get('questions').create((q: any) => {
            q.type = record.type;
            q.content = record.content;
            q.metadata = record.metadata;
            q.name = record.name;
            if (targetType === 'discipline') {
              q.disciplineId = targetId;
              q.topicId = null;
            } else if (targetType === 'topic') {
              q.disciplineId = targetTopicDiscId || record.disciplineId;
              q.topicId = targetId;
            } else {
              q.disciplineId = record.disciplineId;
              q.topicId = record.topicId;
            }
          });
          if (targetType === 'notebook') {
            await database.get('notebook_items').create((ni: any) => {
              ni.notebookId = targetId;
              ni.itemId = newRecord.id;
            });
          }
        }
      });

      const actName = action === 'move' ? 'movido' : 'copiado';
      batchReporter?.addLog(true, `Arquivo **${actName}** para **${found.name || targetName}**.`);
    } catch (e: any) {
      batchReporter?.addLog(false, `Erro na transferência: ${e.message}`);
    }
  };

  // ============================================================================
  // MAESTRO DO TEMPO (PLANNER E TRILHAS)
  // ============================================================================
  const handleCreateTask = async (
    title: string,
    dateStr: string,
    targetName?: string,
    batchReporter?: BatchReporter
  ) => {
    try {
      let discId: string | null = null;
      if (targetName) {
        const discs = await database.get('disciplines').query().fetch();
        const found = discs.find((d: any) =>
          normalizeSearchKey(d.name).includes(normalizeSearchKey(targetName))
        );
        if (found) discId = found.id;
      }

      await database.write(async () => {
        await database.get('planner_tasks').create((t: any) => {
          t.title = title;
          t.taskType = 'theory';
          t.scheduledDate = dateStr || getLocalTodayIso();
          t.isCompleted = false;
          t.disciplineId = discId;
        });
      });
      batchReporter?.addLog(
        true,
        `Missão **${title}** agendada para **${dateStr || getLocalTodayIso()}**.`
      );
    } catch (e: any) {
      batchReporter?.addLog(false, `Falha ao agendar: ${e.message}`);
    }
  };

  const handleRescheduleTask = async (
    taskId: string,
    newDateStr: string,
    batchReporter?: BatchReporter
  ) => {
    try {
      await database.write(async () => {
        const task = await database.get('planner_tasks').find(taskId);
        await task.update((t: any) => {
          t.scheduledDate = newDateStr;
        });
      });
      batchReporter?.addLog(true, `Tarefa remarcada para **${newDateStr}**.`);
    } catch (e: any) {
      batchReporter?.addLog(false, `Falha ao remarcar tarefa: ${e.message}`);
    }
  };

  const handleSmartPostpone = async (batchReporter?: BatchReporter) => {
    try {
      const todayStr = getLocalTodayIso();
      const pendingTasks = await database
        .get('planner_tasks')
        .query(Q.where('is_completed', false))
        .fetch();
      const overdue = pendingTasks.filter((t: any) => t.scheduledDate < todayStr);

      if (overdue.length === 0) {
        batchReporter?.addLog(true, 'Nenhuma tarefa atrasada no momento — agenda em dia.');
        return;
      }

      await database.write(async () => {
        for (const task of overdue) {
          await task.update((t: any) => {
            t.scheduledDate = todayStr;
          });
        }
      });
      batchReporter?.addLog(
        true,
        `**${overdue.length} tarefa(s) atrasada(s)** trazidas para hoje (${todayStr}).`
      );
    } catch (e: any) {
      batchReporter?.addLog(false, `Erro ao reorganizar agenda: ${e.message}`);
    }
  };

  const handleCreateTrackPlan = async (
    trackName: string,
    disciplinesList: string[],
    startDateStr: string,
    endDateStr: string,
    batchReporter?: BatchReporter
  ) => {
    try {
      let createdTasks = 0;
      let trackCtx: ContextData | null = null;
      await database.write(async () => {
        const newTrack = await database.get('tracks').create((t: any) => {
          t.name = trackName;
        });
        trackCtx = {
          id: newTrack.id,
          name: trackName,
          type: 'track',
          track_id: newTrack.id,
          discipline_id: null,
        };

        const discIds: string[] = [];
        const cleanDiscs = (disciplinesList || []).map((d) => String(d).trim()).filter(Boolean);
        for (const dName of cleanDiscs) {
          const newD = await database.get('disciplines').create((d: any) => {
            d.name = dName;
            d.trackId = newTrack.id;
          });
          discIds.push(newD.id);
        }

        const start = new Date(startDateStr);
        start.setMinutes(start.getMinutes() + start.getTimezoneOffset());
        const end = new Date(endDateStr);
        end.setMinutes(end.getMinutes() + end.getTimezoneOffset());

        const currentDate = new Date(start);
        let discIndex = 0;

        while (currentDate <= end && discIds.length > 0 && createdTasks < 365) {
          const dateStr = currentDate.toISOString().split('T')[0];
          const currentDiscId = discIds[discIndex % discIds.length];
          const discName = cleanDiscs[discIndex % cleanDiscs.length];

          if (currentDate.getDay() !== 0) {
            await database.get('planner_tasks').create((t: any) => {
              t.trackId = newTrack.id;
              t.disciplineId = currentDiscId;
              t.title = `Estudar Teoria: ${discName}`;
              t.taskType = 'theory';
              t.scheduledDate = dateStr;
              t.isCompleted = false;
            });
            discIndex++;
            createdTasks++;
          }
          currentDate.setDate(currentDate.getDate() + 1);
        }
      });

      batchReporter?.addLog(
        true,
        `Plano **${trackName}** criado com **${createdTasks} sessões** no calendário.`
      );
      if (trackCtx) {
        batchReporter?.addActions([{ type: 'view_folder', payload: { context: trackCtx } }]);
      }
    } catch (e: any) {
      batchReporter?.addLog(false, `Erro ao criar plano de estudos: ${e.message}`);
    }
  };

  // ============================================================================
  // ANALISTA DE DESEMPENHO (O Mentor Estratégico 360º — Corrigido para Trilhas)
  // ============================================================================
  const handleAnalyzePerformance = async (
    scope: 'global' | 'specific',
    ctxOverride?: ContextData,
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;

    if (scope === 'specific' && ctx.type === 'livre') {
      const warn =
        'Para a *Visão Específica*, selecione uma **Trilha, Disciplina, Assunto ou Caderno** no Foco e Contexto Alvo.';
      if (batchReporter) batchReporter.addLog(false, warn);
      else createMessageReporter(`⚠️ **Atenção:** ${warn}`);
      setIsActionMenuOpen(false);
      return;
    }

    setIsActionMenuOpen(false);
    const scopeName = scope === 'global' ? 'do seu sistema inteiro' : `de **${ctx.name}**`;

    if (!batchReporter) {
      setInputText('');
      setIsTyping(true);
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          role: 'user',
          text: `Faça uma análise de desempenho e planejamento ${scopeName}.`,
        },
      ]);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        '',
        'Varredura 360º: cruzando acertos, revisões FSRS e metas da agenda...'
      );

    try {
      const todayStr = getLocalTodayIso();
      let promptData = '';

      if (scope === 'global') {
        const statsData = await database.get('user_stats').query().fetch();
        const userStats = statsData.length > 0 ? statsData[0] : null;
        const qData = await database.get('question_attempts').query().fetch();
        const totalAttempts = qData.length;
        const correctAttempts = qData.filter((a: any) => a.isCorrect).length;
        const globalAccuracy =
          totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0;

        const allPendingTasks = await database
          .get('planner_tasks')
          .query(Q.where('is_completed', false))
          .fetch();
        const overdueTasks = allPendingTasks.filter((t: any) => t.scheduledDate < todayStr);
        const { items: dueCards } = await getDueFlashcardsQueue({ limit: 500 });

        promptData = `
          ESCOPO: GLOBAL (Análise sistêmica da preparação atual).
          DADOS DE DESEMPENHO:
          - Nível ELO (XP): ${userStats ? (userStats as any).globalElo : 1000}
          - Total de Questões Resolvidas: ${totalAttempts}
          - Taxa Global de Acertos: ${globalAccuracy}%
          - Flashcards vencidos para revisão: ${dueCards.length}
          DADOS DE CRONOGRAMA (AGENDA):
          - Tarefas pendentes: ${allPendingTasks.length}
          - Tarefas atrasadas (Backlog): ${overdueTasks.length}
        `;
      } else {
        let itemIds: string[] = [];
        let itemsTotal = 0;
        let trackIdForPlanner: string | null = null;
        let disciplineIdForPlanner: string | null = null;

        if (ctx.type === 'notebook') {
          const nItems = await database
            .get('notebook_items')
            .query(Q.where('notebook_id', ctx.id))
            .fetch();
          itemIds = nItems.map((ni: any) => ni.itemId);
          itemsTotal = itemIds.length;
        } else if (ctx.type === 'track') {
          trackIdForPlanner = ctx.id;
          const trackDiscs = await database
            .get('disciplines')
            .query(Q.where('track_id', ctx.id))
            .fetch();
          const discIds = trackDiscs.map((d: any) => d.id);
          if (discIds.length > 0) {
            const qItems = await database
              .get('questions')
              .query(Q.where('discipline_id', Q.oneOf(discIds)))
              .fetch();
            itemIds = qItems.map((q: any) => q.id);
            itemsTotal = itemIds.length;
          }
        } else {
          const queryFilter =
            ctx.type === 'topic' ? Q.where('topic_id', ctx.id) : Q.where('discipline_id', ctx.id);
          const qItems = await database.get('questions').query(queryFilter).fetch();
          itemIds = qItems.map((q: any) => q.id);
          itemsTotal = itemIds.length;
          if (ctx.type === 'discipline') disciplineIdForPlanner = ctx.id;
          else if (ctx.discipline_id) disciplineIdForPlanner = ctx.discipline_id;
        }

        const attemptsData =
          itemIds.length > 0
            ? await database.get('question_attempts').query(Q.where('item_id', Q.oneOf(itemIds))).fetch()
            : [];
        const flashData =
          itemIds.length > 0
            ? await database.get('flashcard_reviews').query(Q.where('item_id', Q.oneOf(itemIds))).fetch()
            : [];

        const qAttempts = attemptsData.length;
        const qCorrect = attemptsData.filter((a: any) => a.isCorrect).length;
        const qAccuracy = qAttempts > 0 ? Math.round((qCorrect / qAttempts) * 100) : 0;

        let fcLapses = 0;
        let fcReps = 0;
        flashData.forEach((fc: any) => {
          fcLapses += fc.lapses || 0;
          fcReps += fc.reps || 1;
        });

        let overdueCount = 0;
        let pendingTheory = 0;
        let pendingReview = 0;
        let daysLeft = 'Não definido ou não aplicável';

        if (trackIdForPlanner || disciplineIdForPlanner) {
          const taskQuery: any[] = [Q.where('is_completed', false)];
          if (trackIdForPlanner) taskQuery.push(Q.where('track_id', trackIdForPlanner));
          else if (disciplineIdForPlanner) taskQuery.push(Q.where('discipline_id', disciplineIdForPlanner));

          const pendingContextTasks = await database.get('planner_tasks').query(...taskQuery).fetch();
          overdueCount = pendingContextTasks.filter((t: any) => t.scheduledDate < todayStr).length;
          pendingTheory = pendingContextTasks.filter((t: any) => t.taskType === 'theory').length;
          pendingReview = pendingContextTasks.filter((t: any) => t.taskType === 'review').length;

          if (trackIdForPlanner) {
            const plans = await database
              .get('study_plans')
              .query(Q.where('track_id', trackIdForPlanner), Q.where('is_active', true))
              .fetch();
            if (plans.length > 0) {
              const endDateStr = (plans[0] as any).endDate;
              if (endDateStr) {
                const endD = new Date(endDateStr);
                const todayD = new Date(todayStr);
                const diffDays = Math.ceil(
                  Math.abs(endD.getTime() - todayD.getTime()) / (1000 * 60 * 60 * 24)
                );
                daysLeft =
                  endD >= todayD
                    ? `${diffDays} dias restantes até o fim do plano`
                    : `ATRASADO em ${diffDays} dias do prazo estipulado`;
              }
            }
          }
        }

        promptData = `
          ESCOPO: ESPECÍFICO ("${ctx.name}").
          DADOS DE DESEMPENHO:
          - Volume cadastrado: ${itemsTotal} itens.
          - Questões resolvidas: ${qAttempts} tentativas, taxa de acerto: ${qAccuracy}%.
          - Flashcards: ${fcReps} revisões, ${fcLapses} lapsos/esquecimentos.
          DADOS DE CRONOGRAMA:
          - Tarefas atrasadas: ${overdueCount}.
          - Pendentes: ${pendingTheory} teoria vs ${pendingReview} revisão.
          - Prazo do plano: ${daysLeft}.
        `;
      }

      const secretPrompt = `Atue como um mentor e estrategista de alta performance para concursos públicos.
      Cruze os números reais abaixo extraídos do StudyKing:
      ---
      ${promptData}
      ---
      Regras:
      1. Análise cirúrgica, técnica e encorajadora baseada exclusivamente nestes números reais.
      2. Aponte se o gargalo principal é BASE DE CONHECIMENTO (taxa de acerto / lapsos) ou RITMO/DISCIPLINA (atrasos / revisões).
      3. Use formatação limpa com negritos nos números e parágrafos curtos.
      4. Finalize com um **Plano de Ação Tático** claro para as próximas 24h.
5. NUNCA use LaTeX ($...$) para números, porcentagens ou pontuações (escreva 80%, 50 questões, ≥ 85% em texto normal).`;

      let clearedProgress = false;
      const streamedAnalysis = await streamNobSseRequest(
        {
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: ctx.name,
          provider: selectedProvider,
          skipRag: true,
        },
        (acc) => {
          if (!clearedProgress) {
            clearedProgress = true;
            reporter.setProgress(null);
          }
          reporter.setMainText(acc);
        }
      );

      reporter.setMainText(streamedAnalysis);
    } catch (error: any) {
      reporter.addLog(false, `Análise abortada: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // O TREINADOR DE ELITE (RADAR DIÁRIO DO ALUNO — FSRS CORRIGIDO)
  // ============================================================================
  const handleDailyCoach = async (batchReporter?: BatchReporter) => {
    setIsActionMenuOpen(false);
    if (!batchReporter) {
      setInputText('');
      setIsTyping(true);
      setMessages((prev) => [
        ...prev,
        { id: Date.now().toString(), role: 'user', text: 'Nob, ative o Radar Diário do Treinador.' },
      ]);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        '',
        'Treinador de Elite: coletando ELO, precisão, agenda e revisões FSRS...'
      );

    try {
      const todayStr = getLocalTodayIso();

      const [statsData, qData, pendingTasks, dueRes] = await Promise.all([
        database.get('user_stats').query().fetch(),
        database.get('question_attempts').query().fetch(),
        database.get('planner_tasks').query(Q.where('is_completed', false)).fetch(),
        getDueFlashcardsQueue({ limit: 500 }),
      ]);

      const elo = statsData.length > 0 ? Math.round(Number((statsData[0] as any).globalElo) || 1000) : 1000;
      const totalAttempts = qData.length;
      const correctAttempts = qData.filter((a: any) => a.isCorrect).length;
      const accuracy = totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0;

      const todayTasks = pendingTasks.filter((t: any) => t.scheduledDate === todayStr);
      const overdueTasks = pendingTasks.filter((t: any) => t.scheduledDate < todayStr);
      const dueFlashcardsCount = dueRes.items.length;

      const promptData = `
        DADOS GLOBAIS DO ALUNO:
        - Nível de Experiência (ELO/XP): ${elo}
        - Total de Questões Respondidas: ${totalAttempts}
        - Taxa de Acerto Histórica: ${accuracy}%
        MISSÕES TÁTICAS DE HOJE (${todayStr}):
        - Tarefas agendadas para hoje: ${todayTasks.length}
        - Flashcards vencidos para revisão hoje (FSRS): ${dueFlashcardsCount}
        - Tarefas atrasadas (Backlog): ${overdueTasks.length}
      `;

      const secretPrompt = `Atue como um Treinador de Elite de Concursos Públicos.
      Analise friamente as métricas reais coletadas hoje:
      ---
      ${promptData}
      ---
      Gere o "Radar Diário" exatamente nesta estrutura (Markdown limpo e objetivo):

      🎯 **Previsão de Aprovação:** (Avaliação realista baseada na precisão e volume + 1 ponto forte e 1 ponto crítico).

      📈 **Meta Diária Inteligente:** (Meta concreta e alcançável para hoje considerando as tarefas e os ${dueFlashcardsCount} flashcards vencidos).

      🔋 **Detector de Fadiga e Ritmo:** (Ajuste de carga e pausas estratégicas conforme o backlog de hoje).

      🏆 **Mentor de Aprovação:** (Diretriz curta de alto impacto usando o ELO ${elo}).

      Regras de formatação: NUNCA use LaTeX ($...$) para números, porcentagens, minutos ou ELO (escreva 80%, 50 questões, ≥ 85%, 90 minutos em texto simples). Responda diretamente com o relatório, sem introduções genéricas.`;

      let clearedProgress = false;
      const streamedCoach = await streamNobSseRequest(
        {
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: 'Treinador de Elite',
          provider: selectedProvider,
          skipRag: true,
        },
        (acc) => {
          if (!clearedProgress) {
            clearedProgress = true;
            reporter.setProgress(null);
          }
          reporter.setMainText(acc);
        }
      );

      reporter.setMainText(streamedCoach);
    } catch (error: any) {
      reporter.addLog(false, `Falha no Radar Diário: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
    }
  };

  // ============================================================================
  // RAIO-X CIRÚRGICO DE ERROS REAIS (TOP 3 PONTOS FRACOS + TREINO IMEDIATO)
  // ============================================================================
  const handleErrorXray = async (
    scope: 'global' | 'specific' = 'global',
    ctxOverride?: ContextData,
    batchReporter?: BatchReporter
  ) => {
    const ctx = ctxOverride || activeContext;
    const effectiveScope = scope === 'specific' && ctx.type !== 'livre' ? 'specific' : 'global';

    setIsActionMenuOpen(false);
    if (!batchReporter) {
      setInputText('');
      setIsTyping(true);
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          role: 'user',
          text:
            effectiveScope === 'specific'
              ? `Faça um Raio-X cirúrgico dos meus erros em ${ctx.name}.`
              : 'Faça um Raio-X cirúrgico dos meus piores assuntos e padrões de erro.',
        },
      ]);
    }

    const reporter =
      batchReporter ||
      createMessageReporter(
        '',
        'Raio-X de Erros: agrupando tentativas e lapsos por Disciplina e Assunto...'
      );

    try {
      const xray = await buildErrorXrayData(effectiveScope, ctx);

      if (xray.topWeakSpots.length === 0) {
        reporter.setMainText(
          `✅ **Raio-X Limpo (${xray.scopeLabel}):** ainda não há erros registrados neste escopo para mapear pontos fracos. Resolva algumas questões ou flashcards e volte aqui para o diagnóstico cirúrgico!`
        );
        return;
      }

      const secretPrompt = `Atue como um Analista de Performance Sênior para Concursos Públicos.
Analise os dados REAIS abaixo do aluno e gere um **Raio-X Cirúrgico de Erros**:
---
${xray.promptBlock}
---
Estruture a resposta exatamente nestes 3 blocos (Markdown limpo, negritos nos nomes dos assuntos e números, sem LaTeX em números/porcentagens):

🔬 **Top 3 Pontos Fracos Críticos:** (Liste os assuntos reais com taxa de acerto e quantidade de erros/lapsos, explicando qual deve ser atacado primeiro).

🧠 **Padrão Real dos Seus Erros:** (Analisando a amostra das questões mais erradas, identifique o padrão dominante: falta de base teórica, pegadinha de prazo/exceção de lei ou interpretação de enunciado).

🎯 **Protocolo de Correção Imediata:** (Dê 2 a 3 ações práticas curtas e diretas para zerar esses pontos fracos hoje).

Responda diretamente com o relatório, sem introduções genéricas.`;

      let clearedProgress = false;
      const streamedReport = await streamNobSseRequest(
        {
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: xray.scopeLabel,
          provider: selectedProvider,
          skipRag: true,
        },
        (acc) => {
          if (!clearedProgress) {
            clearedProgress = true;
            reporter.setProgress(null);
          }
          reporter.setMainText(acc);
        }
      );

      reporter.setMainText(streamedReport);

      if (xray.recommendedItemIds.length > 0) {
        reporter.addActions([
          {
            type: 'play_avulso',
            payload: {
              itemIds: xray.recommendedItemIds.join(','),
              category: 'questions',
              label: `Treinar ${xray.topWeakSpots.length} Pontos Fracos (${xray.recommendedItemIds.length})`,
            },
          },
        ]);
      }
    } catch (error: any) {
      reporter.addLog(false, `Falha no Raio-X de Erros: ${error.message}`);
    } finally {
      if (!batchReporter) {
        reporter.setProgress(null);
        setIsTyping(false);
      }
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
      try {
        localStorage.setItem('reino_import_draft', action.payload.json);
        if (action.payload.context && action.payload.context.type !== 'livre') {
          localStorage.setItem(
            'reino_import_draft_dest',
            JSON.stringify(action.payload.context)
          );
        }
      } catch {}
      window.dispatchEvent(new CustomEvent('reino_force_open_importer'));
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
      createMessageReporter('⚠️ Digite o **Concurso / Banca** para iniciar o Estruturador de Edital.');
      return;
    }

    const currentAttachments = [...attachments];
    setIsTrackBuilderOpen(false);
    setIsActionMenuOpen(false);
    setInputText('');
    setAttachments([]);
    setIsTyping(true);

    const reporter = createMessageReporter(
      `Estruturando a trilha do edital **${tbConcurso}**${tbCargo ? ` (${tbCargo})` : ''}.`,
      'Mapeando disciplinas e conteúdo programático...'
    );

    try {
      let secretPrompt = `Atue como Especialista em Concursos. Crie a árvore completa de disciplinas e assuntos do conteúdo programático para o concurso: ${tbConcurso}`;
      if (tbCargo) secretPrompt += ` (Cargo: ${tbCargo}). `;
      if (tbModo === 'anexo') {
        const recentChatRef = messages
          .filter((m) => m.role === 'user')
          .slice(-3)
          .map((m) => m.text)
          .join('\n\n');
        secretPrompt += ` Baseie-se fielmente no edital anexado ou enviado no chat. `;
        if (recentChatRef) {
          secretPrompt += `\nTexto recente do aluno no chat:\n${recentChatRef.slice(0, 6000)}\n`;
        }
      } else {
        secretPrompt += ` Busque em sua base de conhecimento o edital oficial mais recente. `;
      }
      if (tbFoco === 'especifico') {
        secretPrompt += ` Gere a estrutura APENAS para as disciplinas: ${tbDisciplinasEspecificas}. `;
      }

      secretPrompt += `\nRetorne EXCLUSIVAMENTE um JSON válido neste formato:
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

      const response = await fetch(`${getNobApiUrl()}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', text: secretPrompt }],
          contextName: activeContext.name,
          provider: selectedProvider,
          skipRag: true,
          files: currentAttachments,
        }),
      });
      const data = await response.json();
      if (!data.success) throw new Error(data.error);

      const objetoJson = extractJsonObjectFromLlm(data.text);
      if (objetoJson.tipo_importacao !== 'edital_trilha' || !objetoJson.disciplinas) {
        throw new Error('Formato JSON inválido para o Edital.');
      }

      const trackName =
        objetoJson.nome_trilha || `${tbConcurso}${tbCargo ? ` - ${tbCargo}` : ''}`;

      const res = await handleCreateTrackTree(trackName, objetoJson.disciplinas, reporter);
      if (res) {
        setActiveContext(res.track);
      }
    } catch (error: any) {
      reporter.addLog(false, `Falha ao estruturar edital: ${error.message}`);
    } finally {
      reporter.setProgress(null);
      setIsTyping(false);
    }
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
          onChange={(e) => handleSelectProvider(e.target.value as any)}
          className="rk-nob-provider-select w-full bg-transparent text-xs font-bold p-2 focus:outline-none cursor-pointer text-texto"
        >
          <option value="gemini" className="bg-superficie text-texto">Gemini Flash (Padrão)</option>
          <option value="gemini_lite" className="bg-superficie text-texto">Gemini Flash Lite (Leve/Rápido)</option>
          <option value="openai" className="bg-superficie text-texto">ChatGPT (OpenAI)</option>
          <option value="groq" className="bg-superficie text-texto">DeepSeek / Llama (Groq)</option>
        </select>
      </div>

      <div className="h-px bg-borda my-1 mx-1" />

      {/* BOTÃO TREINADOR DE ELITE + REVISÃO AUDITIVA */}
      <span className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-widest px-1 mb-1 mt-1.5 block">Radar & Estratégia</span>
      <button type="button" onClick={() => void handleDailyCoach()} className="rk-nob-radar-btn flex items-center gap-3 p-3 text-sm font-bold text-white bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 rounded-xl transition-all shadow-md cursor-pointer text-left mb-1.5">
        <Activity size={18} /> Radar Diário (Treinador)
      </button>
      <button
        type="button"
        onClick={() => {
          setIsActionMenuOpen(false);
          setActiveAudioReview({
            source: activeContext.type !== 'livre' ? 'folder' : 'mixed_due',
            mode: 'interactive',
            qty: 15,
            context: activeContext,
            provider: selectedProvider,
          });
        }}
        className={`rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left mb-1 ${
          isLight ? 'border border-sky-200/70 bg-sky-50/50' : 'border border-[#00a8e1]/25 bg-[#00a8e1]/10'
        }`}
      >
        <Headphones className={`shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} size={18} /> Revisão Auditiva (Podcast)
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
      <button
        type="button"
        onClick={() => void handleErrorXray(activeContext.type !== 'livre' ? 'specific' : 'global')}
        className="rk-nob-action-btn flex items-center gap-3 p-2.5 text-sm font-bold text-texto hover:bg-hover rounded-xl transition-all cursor-pointer text-left"
      >
        <Target className={`shrink-0 ${isLight ? 'text-red-600' : 'text-red-400'}`} size={18} /> Raio-X de Erros (Top 3)
      </button>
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
                    <>
                      {msg.text && (
                        <div
                          className="rk-nob-markdown"
                          dangerouslySetInnerHTML={{
                            __html: renderNobChatHtml(msg.text),
                          }}
                        />
                      )}

                      {/* CHECKLIST CONSOLIDADO DE AÇÕES EXECUTADAS NO TURNO */}
                      {msg.logs && msg.logs.length > 0 && (
                        <div
                          className={`flex flex-col gap-1.5 text-xs ${
                            msg.text
                              ? `mt-3 pt-3 border-t ${isLight ? 'border-borda/70' : 'border-white/10'}`
                              : ''
                          }`}
                        >
                          {msg.logs.map((log, logIdx) => (
                            <div key={logIdx} className="flex items-start gap-2 leading-snug">
                              <span
                                className={`mt-0.5 font-black shrink-0 ${
                                  log.ok ? 'text-emerald-500' : 'text-amber-500'
                                }`}
                              >
                                {log.ok ? '✓' : '⚠'}
                              </span>
                              <span
                                className={log.ok ? 'text-texto' : 'text-opaco'}
                                dangerouslySetInnerHTML={{
                                  __html: log.text
                                    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                                    .replace(/\*(.*?)\*/g, '<em>$1</em>'),
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {/* PROGRESSO AO VIVO INLINE NO MESMO BALÃO */}
                      {msg.progressText && (
                        <div
                          className={`flex items-center gap-2 text-xs font-semibold text-opaco ${
                            msg.text || (msg.logs && msg.logs.length > 0) ? 'mt-3 pt-2.5 border-t border-borda/50' : ''
                          }`}
                        >
                          <Loader2 size={13} className="animate-spin shrink-0" />
                          <span>{msg.progressText}</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="whitespace-pre-wrap break-words">{msg.text}</span>
                  )}

                  {/* BOTÃO DISCRETO PARA OUVIR / PARAR LEITURA DO BALÃO EM VOZ NEURAL HD */}
                  {msg.role === 'nob' && !msg.progressText && (msg.text || (msg.logs && msg.logs.length > 0)) && (
                    <div className="flex justify-end mt-2">
                      <button
                        type="button"
                        onClick={() => void handleSpeakMessageBubble(msg)}
                        title={speakingMessageId === msg.id ? 'Parar leitura' : 'Ouvir resposta'}
                        aria-label={speakingMessageId === msg.id ? 'Parar leitura' : 'Ouvir resposta'}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                          speakingMessageId === msg.id
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'text-opaco/70 hover:text-texto hover:bg-hover'
                        }`}
                      >
                        {speakingMessageId === msg.id ? (
                          <>
                            <Square size={10} className="fill-current" /> Parar
                          </>
                        ) : (
                          <>
                            <Volume2 size={12} /> Ouvir
                          </>
                        )}
                      </button>
                    </div>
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
                              <Play size={14} className="fill-current" /> {act.payload?.label || 'Treinar Agora'}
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

            {/* INDICADOR DE PROCESSAMENTO DO NOB (só aparece enquanto aguarda o 1º token) */}
            {isTyping && !streamingMsgId && !messages.some((m) => Boolean(m.progressText)) && (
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

            {/* FAIXA COMPACTA DE VOZ INTEGRADA (aparece somente quando o modo de voz está ativo) */}
            {isVoiceBarOpen && (
              <div className="rk-card mb-2.5 px-3 py-2 rounded-2xl border border-borda bg-superficie/95 backdrop-blur-md shadow-md flex flex-wrap items-center justify-between gap-2 animate-in fade-in slide-in-from-bottom-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      voiceUiState === 'listening'
                        ? 'bg-red-500 animate-pulse'
                        : voiceUiState === 'speaking'
                        ? 'bg-emerald-500 animate-pulse'
                        : voiceUiState === 'thinking'
                        ? 'bg-purple-500 animate-pulse'
                        : voiceUiState === 'error'
                        ? 'bg-amber-500'
                        : 'bg-[#00a8e1]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-black text-texto truncate">
                        {voiceUiState === 'listening'
                          ? 'Ouvindo...'
                          : voiceUiState === 'speaking'
                          ? 'NOB falando...'
                          : voiceUiState === 'thinking'
                          ? 'Conectando / pensando...'
                          : voiceUiState === 'error'
                          ? 'Atenção'
                          : voicePrefs.engineKind === 'gemini_live'
                          ? 'Gemini Live pronto'
                          : 'Voz NOB pronta'}
                      </span>
                    </div>
                    <p className="text-[10px] text-opaco truncate leading-tight">
                      {voiceError
                        ? voiceError
                        : voicePartial
                        ? `"${voicePartial}"`
                        : voicePrefs.engineKind === 'gemini_live'
                        ? 'Conversa ao vivo + comandos no StudyKing (clique no microfone para falar ou interromper)'
                        : 'Fale qualquer dúvida ou comando (pastas, questões, temas, agenda)'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {/* Seletor rápido de motor: V1 HD vs Gemini Live */}
                  <div className="flex items-center p-0.5 rounded-xl bg-fundo border border-borda">
                    <button
                      type="button"
                      onClick={() => void handleSwitchPesquisaVoiceEngine('modular_v1')}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                        voicePrefs.engineKind === 'modular_v1'
                          ? isLight
                            ? 'bg-sky-600 text-white'
                            : 'bg-[#00a8e1] text-white'
                          : 'text-opaco hover:text-texto'
                      }`}
                    >
                      V1 HD
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSwitchPesquisaVoiceEngine('gemini_live')}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                        voicePrefs.engineKind === 'gemini_live'
                          ? 'bg-purple-600 text-white'
                          : 'text-opaco hover:text-texto'
                      }`}
                    >
                      <Radio size={10} /> Live
                    </button>
                  </div>

                  {/* Ler respostas automaticamente (V1 HD) */}
                  {voicePrefs.engineKind === 'modular_v1' && (
                    <button
                      type="button"
                      onClick={() => setVoiceAutoSpeak((prev) => !prev)}
                      title={voiceAutoSpeak ? 'Leitura automática de respostas ativada' : 'Leitura automática desativada'}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer border ${
                        voiceAutoSpeak
                          ? 'bg-[#00a8e1]/15 text-[#00a8e1] border-[#00a8e1]/40'
                          : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
                      }`}
                    >
                      {voiceAutoSpeak ? <Volume2 size={13} /> : <VolumeX size={13} />}
                    </button>
                  )}

                  {/* Modo Contínuo / Mãos-livres */}
                  <button
                    type="button"
                    onClick={handleTogglePesquisaHandsFree}
                    title={voicePrefs.handsFree ? 'Mãos-livres ativado' : 'Ativar mãos-livres'}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer border ${
                      voicePrefs.handsFree
                        ? 'bg-[#00a8e1]/15 text-[#00a8e1] border-[#00a8e1]/40'
                        : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
                    }`}
                  >
                    <Headphones size={13} />
                  </button>

                  {/* Fechar faixa e encerrar áudio */}
                  <button
                    type="button"
                    onClick={() => {
                      void stopAllVoiceActivity(true);
                      setIsVoiceBarOpen(false);
                      setVoiceError(null);
                    }}
                    title="Fechar modo voz"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-opaco hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}

            {/* DOCUMENTO(S) FIXADO(S) NA CONVERSA (mantidos para paginação / comandos em sequência) */}
            {attachments.length > 0 && (
              <div className="flex items-center gap-2 mb-2.5 overflow-x-auto rk-hide-scroll">
                <span className="text-[10px] font-black uppercase tracking-wider text-opaco shrink-0">
                  Doc ativo:
                </span>
                {attachments.map((file, idx) => (
                  <div key={idx} className={`rk-nob-attach-chip flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border shadow-sm animate-in zoom-in-95 shrink-0 ${isLight ? 'bg-white border-borda text-sky-700' : 'bg-superficie border-white/10 text-[#00a8e1]'}`}>
                    <FileIcon className="shrink-0" size={14} />
                    <span className="truncate max-w-[140px] md:max-w-[220px]">{file.name}</span>
                    <button type="button" onClick={() => removeAttachment(idx)} title="Desafixar arquivo" className="text-opaco hover:text-red-500 transition-colors shrink-0 cursor-pointer"><X size={14} /></button>
                  </div>
                ))}
                {attachments.length > 1 && (
                  <button
                    type="button"
                    onClick={clearAllAttachments}
                    className="text-[10px] font-bold text-opaco hover:text-red-500 transition-colors shrink-0 cursor-pointer px-1.5"
                  >
                    Limpar
                  </button>
                )}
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
              {/* BOTÃO DE VOZ / ORBE INTERATIVO DO PESQUISA MESTRE */}
              <button
                type="button"
                onClick={() => void handleVoiceOrbToggle()}
                title={
                  voiceUiState === 'listening'
                    ? 'Parar de ouvir'
                    : voiceUiState === 'speaking' || voiceUiState === 'thinking'
                    ? 'Interromper fala do NOB'
                    : voicePrefs.engineKind === 'gemini_live'
                    ? 'Conversar ao vivo (Gemini Live)'
                    : 'Falar com o NOB (Voz HD)'
                }
                aria-label="Assistente de Voz NOB"
                className={`rk-vt-orb relative w-10 h-10 rounded-full shrink-0 flex items-center justify-center transition-all cursor-pointer ${
                  voiceUiState === 'listening'
                    ? 'bg-red-500 text-white shadow-[0_0_18px_rgba(239,68,68,0.5)]'
                    : voiceUiState === 'speaking'
                    ? 'bg-emerald-500 text-white shadow-[0_0_18px_rgba(16,185,129,0.45)]'
                    : voiceUiState === 'thinking'
                    ? 'bg-purple-600 text-white'
                    : isVoiceBarOpen
                    ? isLight
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-[#00a8e1] text-white shadow-sm'
                    : isLight
                    ? 'bg-fundo text-opaco hover:text-sky-600 hover:bg-sky-50'
                    : 'bg-fundo text-opaco hover:text-[#00a8e1] hover:bg-[#00a8e1]/10'
                }`}
              >
                {voiceUiState === 'listening' && (
                  <span className="rk-vt-orb-ring absolute inset-0 rounded-full pointer-events-none" />
                )}
                {voiceUiState === 'listening' ? (
                  <Square size={14} className="fill-current" />
                ) : voiceUiState === 'thinking' ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : voiceUiState === 'speaking' ? (
                  <span className="rk-vt-wave flex items-center gap-[2.5px] h-3.5" aria-hidden="true">
                    <span className="rk-vt-wave-bar" />
                    <span className="rk-vt-wave-bar" />
                    <span className="rk-vt-wave-bar" />
                    <span className="rk-vt-wave-bar" />
                  </span>
                ) : (
                  <Mic size={18} />
                )}
              </button>

              <button
                type="button"
                data-ready={inputText.trim() || attachments.length > 0 ? 'true' : 'false'}
                onClick={() => void handleSendMessage()}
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

      {/* PORTAL DE REVISÃO AUDITIVA / MODO PODCAST SEM TELA */}
      {activeAudioReview && (
        <NobAudioReviewModal
          config={activeAudioReview}
          theme={theme}
          onExit={() => setActiveAudioReview(null)}
        />
      )}

    </div>
  );
}