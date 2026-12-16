'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle, Loader2, ArrowRight, SkipForward, Clock, BarChart, Target, Zap, RotateCcw, HelpCircle, Bookmark, BookmarkPlus, Scissors, FolderOpen, FastForward, SkipBack, FileSearch, ChevronLeft, ChevronRight, X, Pencil } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { calculateElo, calculateNextReview } from '../utils/algorithms';
import { getDueFlashcardsQueue, getErrorNotebookQueue } from '../utils/studyQueueEngine';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import { useTelemetry } from '../hooks/useTelemetry';
import { usePlayerShortcuts } from '../hooks/usePlayerShortcuts';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { formatQuestionPrompt } from '../utils/formatQuestionPrompt';
import PlayerCompanionBanner from './PlayerCompanionBanner';
import { playPlayerSound } from '../utils/playerSkins';
import PlayerJumpBar from './PlayerJumpBar';
import PlayerThemePickerButton from './PlayerThemePickerButton';
import StudioCreator from './StudioCreator';
import { parsePlayerContent } from '../utils/parsePlayerContent';
import { recordGamifiedProgressStep } from '../utils/gamificationEngine';
import NobVoiceTutor, { NobVoiceTriggerButton, consumeNobVoiceBack } from './NobVoiceTutor';
import { NobTutorContext } from '../utils/nobQuestionTutor';
import { fetchQuestionAttemptStats, resolveContextHierarchyNames } from '../utils/nobTutorActions';

interface MixPlayerProps {
  onExit: () => void;
  config?: any; 
}

export default function MixPlayer({ onExit, config }: MixPlayerProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  // === ESTADOS DO ORQUESTRADOR (SMART MIX) ===
  const [smartMixPayload, setSmartMixPayload] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isFinished, setIsFinished] = useState(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [questionStartTime, setQuestionStartTime] = useState<number>(0);
  
  // === ESTADOS COMPARTILHADOS ===
  const [responses, setResponses] = useState<Record<number, any>>({});
  const [isSavingStats, setIsSavingStats] = useState(false);
  const [streak, setStreak] = useState(0);
  
  // === ESTADOS DE QUESTÕES ===
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [forceShowExp, setForceShowExp] = useState(false);
  const [crossedOut, setCrossedOut] = useState<Record<string, boolean>>({});
  const [swipeOffsets, setSwipeOffsets] = useState<Record<string, number>>({});
  const [draggingOpt, setDraggingOpt] = useState<string | null>(null);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });

  // === ESTADOS DE FLASHCARDS ===
  const [isFlipped, setIsFlipped] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDraggingCard, setIsDraggingCard] = useState(false);
  const [mouseCardPos, setMouseCardPos] = useState({ x: 0, y: 0 });

  // === ESTADOS DE POLINIZAÇÃO ===
  const [isNotebookModalOpen, setIsNotebookModalOpen] = useState(false);
  const [availableNotebooks, setAvailableNotebooks] = useState<any[]>([]);
  const [activeItemNotebooks, setActiveItemNotebooks] = useState<string[]>([]);
  const [isLinkingNotebook, setIsLinkingNotebook] = useState(false);

  // === ESTADOS DA ANÁLISE DETALHADA ===
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisPage, setAnalysisPage] = useState(1);
  const ITEMS_PER_PAGE = 10;
  const isAnalyzingRef = useRef(isAnalyzing);

  const { trackResponse, resetTimer } = useTelemetry('mix');

  // === SALTO RÁPIDO & EDIÇÃO INSTANTÂNEA ===
  const [isJumpBarOpen, setIsJumpBarOpen] = useState(false);
  const lastHeaderTapRef = useRef<number>(0);
  const [editingContext, setEditingContext] = useState<any>(null);
  const isEditingRef = useRef(false);

  // === NOB TUTOR POR VOZ ===
  const [isNobVoiceOpen, setIsNobVoiceOpen] = useState(false);
  const [nobAnalysisEntry, setNobAnalysisEntry] = useState<{ item: any; response: any } | null>(null);
  const [nobMeta, setNobMeta] = useState<{
    disciplineName: string | null;
    topicName: string | null;
    previousAttemptsCount: number;
    previousErrorsCount: number;
  }>({
    disciplineName: null,
    topicName: null,
    previousAttemptsCount: 0,
    previousErrorsCount: 0,
  });

  useEffect(() => {
    isEditingRef.current = !!editingContext;
  }, [editingContext]);

  const handleCounterTap = () => {
    const now = Date.now();
    if (now - lastHeaderTapRef.current < 350) {
      setIsJumpBarOpen(prev => !prev);
      lastHeaderTapRef.current = 0;
    } else {
      lastHeaderTapRef.current = now;
    }
  };

  const handleJumpTo = (targetIndex: number) => {
    if (targetIndex < 0 || targetIndex >= items.length) return;
    setForceShowExp(false);
    setCrossedOut({});
    setIsFlipped(false);
    setDragOffset({ x: 0, y: 0 });
    setSelectedOption(responses[targetIndex]?.option || null);
    setIsAnswered(!!responses[targetIndex]);
    setCurrentIndex(targetIndex);
    setQuestionStartTime(Date.now());
    resetTimer();
  };

  const handleOpenQuickEdit = async () => {
    if (!currentItem) return;
    try {
      const record = await database.get('questions').find(currentItem.id);
      let rawContent = (record as any).content ?? (record as any)._raw?.content;
      if (typeof rawContent === 'string') {
        try { rawContent = JSON.parse(rawContent); } catch {}
        try { if (typeof rawContent === 'string') rawContent = JSON.parse(rawContent); } catch {}
      }
      setEditingContext({
        mode: 'edit',
        fileId: currentItem.id,
        type: currentItem.type,
        fileData: {
          id: currentItem.id,
          type: currentItem.type,
          content: rawContent || currentItem.content,
        },
      });
    } catch (err) {
      console.error('Erro ao abrir edição rápida:', err);
    }
  };

  const handleQuickEditSaved = (updatedRawContent: any) => {
    const parsed = parsePlayerContent(updatedRawContent, true);
    setItems(prev =>
      prev.map((item, idx) => (idx === currentIndex ? { ...item, content: parsed } : item))
    );
    setEditingContext(null);
  };
  
  useEffect(() => { isAnalyzingRef.current = isAnalyzing; }, [isAnalyzing]);

  useEffect(() => { isAnalyzingRef.current = isAnalyzing; }, [isAnalyzing]);

  // NOVO: FORMATADOR DE TEMPO IDÊNTICO AO DO SIMULADO
  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    if (onExit) onExit();
  }, [onExit]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
    if (savedTheme) setTheme(savedTheme);

    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    window.addEventListener('reino_system_theme_updated', handleThemeEvent);
    return () => window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
  }, []);

  useEffect(() => {
    document.body.classList.add('global-modal-open');
    const handleBackAction = () => {
      if (consumeNobVoiceBack()) return;
      if (isEditingRef.current) return;
      if (isAnalyzingRef.current) {
        setNobAnalysisEntry(null);
        setIsAnalyzing(false);
      } else {
        handleSafeClose();
      }
    };
    const handlePopState = () => handleBackAction();
    window.addEventListener('popstate', handlePopState);
    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => handleBackAction());
      } catch (err) { }
    };
    setupNativeBack();
    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [handleSafeClose]);

  // ==============================================================
  // MOTOR DE BUSCA
  // ==============================================================
  // === CIRURGIA 1: Carregamento do Smart Mix (Offline) + Tradutor ===
  useEffect(() => {
    async function loadPhaseContent() {
      setIsLoading(true);
      
      // MÁGICA: O Tradutor Universal Blindado (Com Suporte a LaTeX Matemático)
      const applyMarkdown = (text: string) => {
        if (!text || typeof text !== 'string') return text;
        
        let p = text;
        
        p = p.replace(/(?<!\\)\b(R|US|U)\$(?=(?:\s|&nbsp;)*\d)/g, '%%CURR_$1%%');

    p = p.replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (match, formula) => {
      try {
        return `<div class="math-display">${katex.renderToString(formula, {
          displayMode: true,
          throwOnError: false,
        })}</div>`;
      } catch {
        return match;
      }
    });

    p = p.replace(/(?<!\\)(?<!\$)\$(?!\s|&nbsp;)([^$\n]+?)(?<!\s)\$(?!\$)(?!\d)/g, (match, formula) => {
      try {
        return katex.renderToString(formula, {
          displayMode: false,
          throwOnError: false,
        });
      } catch {
        return match;
      }
    });

    p = p.replace(/%%CURR_(R|US|U)%%/g, '$1$');

        // 2. Processa o restante do Markdown normalmente
        p = p
          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.*?)\*/g, '<em>$1</em>')
          .replace(/==(.*?)==/g, '<mark class="bg-yellow-200/50 text-inherit px-1 rounded">$1</mark>')
          .replace(/__(.*?)__/g, '<u>$1</u>');
          
        if (!p.includes('<p>')) p = p.replace(/\n/g, '<br/>');
        return p;
      };

      const parseContent = (c: any) => {
        let parsed = c;
        if (typeof parsed === 'string') {
          try { parsed = JSON.parse(parsed); } catch(e) {}
          try { if (typeof parsed === 'string') parsed = JSON.parse(parsed); } catch(e) {}
        }
        
        // Aplica o conversor de Markdown no exato milissegundo em que os dados são abertos no Player!
        if (parsed && typeof parsed === 'object') {
           if (parsed.front) parsed.front = applyMarkdown(parsed.front);
           if (parsed.back) parsed.back = applyMarkdown(parsed.back);
           if (parsed.prompt) parsed.prompt = formatQuestionPrompt(applyMarkdown(parsed.prompt));
           if (parsed.explanation) parsed.explanation = applyMarkdown(parsed.explanation);
           if (parsed.options && Array.isArray(parsed.options)) {
              parsed.options = parsed.options.map((opt: any) => ({ ...opt, text: applyMarkdown(opt.text) }));
           }
        }
        return parsed || {};
      };

      try {
        let payload = smartMixPayload;
        if (!payload && config?.folderId) {
            payload = JSON.parse(config.folderId);
            setSmartMixPayload(payload);
        }

        if (payload && payload.queue && payload.queue.length > 0) {
            const mission = payload.queue[payload.currentIndex];

            // =======================================================================
            // 🧠 MÁGICA: BYPASS DO MODO AVULSO (Treino sob demanda do NOB)
            // =======================================================================
            if (mission.isAvulso && mission.itemIds) {
                const idArray = typeof mission.itemIds === 'string' ? mission.itemIds.split(',') : mission.itemIds;
                
                // Busca EXCLUSIVAMENTE os IDs solicitados pelo NOB, ignorando a rotina
                const requestedItems = await database.get('questions').query(Q.where('id', Q.oneOf(idArray))).fetch();
                
                // Aplica o tradutor e embaralha os itens
                const orderedItems = mission.preserveOrder
                  ? [...requestedItems].sort((a: any, b: any) => idArray.indexOf(a.id) - idArray.indexOf(b.id))
                  : requestedItems.sort(() => Math.random() - 0.5);

                const parsedMix = orderedItems.map((q: any) => ({
                    id: q.id, type: q.type, content: parseContent(q.content), is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId
                }));

                setItems(parsedMix);
                setStartTime(Date.now());
                setQuestionStartTime(Date.now());
                setIsLoading(false);
                return; // 🛑 SAI DA FUNÇÃO AQUI: Impede o carregamento de flashcards atrasados e agenda!
            }
            // =======================================================================

            const scopeOpt = mission.isFallback ? {} : { disciplineId: mission.discId };

            // Busca filas calibradas com teto estratégico por disciplina (15 flashcards + 10 erros)
            const [dueRes, errRes] = await Promise.all([
              getDueFlashcardsQueue({ ...scopeOpt, limit: 15 }),
              getErrorNotebookQueue({ ...scopeOpt, limit: 10 }),
            ]);

            const dueFlashcards = dueRes.items;
            const errorQuestions = errRes.items;

            let topicItems: any[] = [];
            if (!mission.isFallback && mission.topicIds && mission.topicIds.length > 0) {
              const discItems = await database.get('questions').query(
                Q.where('discipline_id', mission.discId),
                Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard']))
              ).fetch();
              topicItems = (discItems || []).filter((i: any) => mission.topicIds.includes(i.topicId));
            }

            const finalMix: any[] = [];
            const addedIds = new Set();
            const addItems = (arr: any[], shouldShuffle: boolean = false) => {
                const list = shouldShuffle ? [...arr].sort(() => Math.random() - 0.5) : arr;
                list.forEach(item => {
                    if (!addedIds.has(item.id)) { finalMix.push(item); addedIds.add(item.id); }
                });
            };

            // Prioridade: revisões vencidas e erros mantêm ordem de urgência; tópicos novos são embaralhados
            addItems(dueFlashcards, false);
            addItems(errorQuestions, false);
            addItems(topicItems, true);

            const parsedMix = finalMix.map((q: any) => ({
              id: q.id, type: q.type, content: parseContent(q.content), is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId
            }));

            setItems(parsedMix);
            setStartTime(Date.now());
            setQuestionStartTime(Date.now());
        }
      } catch (err) { console.error(err); }
      setIsLoading(false);
    }
    loadPhaseContent();
  }, [smartMixPayload?.currentIndex, config]);

  const currentItem = items[currentIndex];
  const progress = items.length > 0 ? ((currentIndex + 1) / items.length) * 100 : 0;
  const isQuestion = currentItem?.type === 'multiple_choice' || currentItem?.type === 'true_false';

  const mixCorrectCount = Object.values(responses).filter(r => (r.type === 'question' && r.isCorrect) || (r.type === 'flashcard' && r.status === 'acertou')).length;
  const mixWrongCount = Object.values(responses).filter(r => (r.type === 'question' && r.isCorrect === false && !r.skipped) || (r.type === 'flashcard' && r.status === 'errou')).length;
  const mixDoubtCount = Object.values(responses).filter(r => r.type === 'flashcard' && r.status === 'duvida').length;

  // Item alvo ativo para carregar disciplina/tópico/histórico de erros sob demanda
  const activeNobTargetItem = isAnalyzing ? nobAnalysisEntry?.item : (isNobVoiceOpen ? currentItem : null);

  useEffect(() => {
    if (!activeNobTargetItem?.id) return;
    let cancelled = false;

    const isQ = activeNobTargetItem.type !== 'flashcard';
    Promise.all([
      resolveContextHierarchyNames({
        disciplineId: activeNobTargetItem.discipline_id,
        topicId: activeNobTargetItem.topic_id,
      }),
      isQ ? fetchQuestionAttemptStats(activeNobTargetItem.id) : Promise.resolve({ previousAttemptsCount: 0, previousErrorsCount: 0 }),
    ]).then(([names, stats]) => {
      if (cancelled) return;
      setNobMeta({
        disciplineName: names.disciplineName,
        topicName: names.topicName,
        previousAttemptsCount: stats.previousAttemptsCount,
        previousErrorsCount: stats.previousErrorsCount,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeNobTargetItem?.id, activeNobTargetItem?.discipline_id, activeNobTargetItem?.topic_id, activeNobTargetItem?.type]);

  // Fecha o tutor de estudo ao finalizar fase ou abrir análise
  useEffect(() => {
    if (isFinished) setIsNobVoiceOpen(false);
    if (!isAnalyzing) setNobAnalysisEntry(null);
  }, [isFinished, isAnalyzing]);

  // Fecha o tutor da análise ao mudar de página
  useEffect(() => {
    setNobAnalysisEntry(null);
  }, [analysisPage]);

  const nobLiveContext = useMemo<NobTutorContext | null>(() => {
    if (!currentItem) return null;
    const isFlash = currentItem.type === 'flashcard';
    const currentResp = responses[currentIndex];
    const fallbackMissionName = smartMixPayload?.queue?.[smartMixPayload?.currentIndex]?.discName || null;

    if (isFlash) {
      return {
        itemId: currentItem.id,
        itemKind: 'flashcard',
        sourcePlayer: 'mix',
        disciplineId: currentItem.discipline_id ?? null,
        disciplineName: nobMeta.disciplineName || fallbackMissionName,
        topicId: currentItem.topic_id ?? null,
        topicName: nobMeta.topicName,
        front: currentItem.content?.front || '',
        back: currentItem.content?.back || '',
        isAnswered: isFlipped,
        isCardFlipped: isFlipped,
      };
    }

    return {
      itemId: currentItem.id,
      itemKind: currentItem.type === 'true_false' ? 'true_false' : 'multiple_choice',
      sourcePlayer: 'mix',
      disciplineId: currentItem.discipline_id ?? null,
      disciplineName: nobMeta.disciplineName || fallbackMissionName,
      topicId: currentItem.topic_id ?? null,
      topicName: nobMeta.topicName,
      prompt: currentItem.content?.prompt || '',
      options: currentItem.content?.options || [],
      correctAnswer: currentItem.content?.correct_answer || [],
      explanation: currentItem.content?.explanation || '',
      isAnswered,
      selectedAnswer: isAnswered ? (currentResp?.option ?? selectedOption) : selectedOption,
      wasCorrect: isAnswered ? Boolean(currentResp?.isCorrect) : null,
      crossedOutOptions: Object.keys(crossedOut).filter((k) => crossedOut[k]),
      previousAttemptsCount: nobMeta.previousAttemptsCount,
      previousErrorsCount: nobMeta.previousErrorsCount,
    };
  }, [currentItem, responses, currentIndex, isFlipped, isAnswered, selectedOption, nobMeta, smartMixPayload, crossedOut]);

  const nobAnalysisContext = useMemo<NobTutorContext | null>(() => {
    if (!nobAnalysisEntry?.item) return null;
    const item = nobAnalysisEntry.item;
    const resp = nobAnalysisEntry.response;
    const isFlash = item.type === 'flashcard';
    const fallbackMissionName = smartMixPayload?.queue?.[smartMixPayload?.currentIndex]?.discName || null;

    if (isFlash) {
      return {
        itemId: item.id,
        itemKind: 'flashcard',
        sourcePlayer: 'mix',
        disciplineId: item.discipline_id ?? null,
        disciplineName: nobMeta.disciplineName || fallbackMissionName,
        topicId: item.topic_id ?? null,
        topicName: nobMeta.topicName,
        front: item.content?.front || '',
        back: item.content?.back || '',
        isAnswered: true,
        isCardFlipped: true,
      };
    }

    return {
      itemId: item.id,
      itemKind: item.type === 'true_false' ? 'true_false' : 'multiple_choice',
      sourcePlayer: 'mix',
      disciplineId: item.discipline_id ?? null,
      disciplineName: nobMeta.disciplineName || fallbackMissionName,
      topicId: item.topic_id ?? null,
      topicName: nobMeta.topicName,
      prompt: item.content?.prompt || '',
      options: item.content?.options || [],
      correctAnswer: item.content?.correct_answer || [],
      explanation: item.content?.explanation || '',
      isAnswered: true,
      selectedAnswer: resp?.option ?? null,
      wasCorrect: typeof resp?.isCorrect === 'boolean' ? resp.isCorrect : null,
      previousAttemptsCount: nobMeta.previousAttemptsCount,
      previousErrorsCount: nobMeta.previousErrorsCount,
    };
  }, [nobAnalysisEntry, nobMeta, smartMixPayload]);

  const handleNobExplanationUpdated = useCallback((updatedExplanationHtml: string, itemId: string) => {
    const formatted = parsePlayerContent({ explanation: updatedExplanationHtml }, false).explanation || updatedExplanationHtml;
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, content: { ...item.content, explanation: formatted } }
          : item
      )
    );
    setNobAnalysisEntry((prev) =>
      prev && prev.item.id === itemId
        ? { ...prev, item: { ...prev.item, content: { ...prev.item.content, explanation: formatted } } }
        : prev
    );
    setForceShowExp(true);
  }, []);

  // === CIRURGIA 2: Alternar Status de Atenção (Offline) ===
  const toggleAttention = async () => {
    if (!currentItem) return;
    const newStatus = !currentItem.is_attention;
    setItems(prev => prev.map((item, idx) => idx === currentIndex ? { ...item, is_attention: newStatus } : item));
    try {
      await database.write(async () => {
        const q = await database.get('questions').find(currentItem.id);
        await q.update((record: any) => { record.isAttention = newStatus; });
      });
    } catch (err) { console.error(err); }
  };

  // ==============================================================
  // AÇÕES: QUESTÕES E FLASHCARDS
  // ==============================================================
  const toggleCrossOut = (optId: string, e?: React.MouseEvent, forceState?: boolean) => {
    if (e) e.stopPropagation();
    if (isAnswered) return;
    const willCrossOut = typeof forceState === 'boolean' ? forceState : !crossedOut[optId];
    setCrossedOut(prev => ({ ...prev, [optId]: willCrossOut }));
    if (willCrossOut && selectedOption === optId) {
      setSelectedOption(null);
    }
  };

  const handleTouchStart = (e: React.TouchEvent, optId: string) => {
    if (isAnswered) return;
    setDraggingOpt(optId); setStartPos({ x: e.touches[0].clientX, y: e.touches[0].clientY });
  };
  
  const handleTouchMove = (e: React.TouchEvent, optId: string) => {
    if (draggingOpt !== optId || isAnswered) return;
    const dx = e.touches[0].clientX - startPos.x; const dy = e.touches[0].clientY - startPos.y;
    if (Math.abs(dy) > Math.abs(dx) && (swipeOffsets[optId] || 0) < 10) { setDraggingOpt(null); return; }
    if (dx > 0) setSwipeOffsets(prev => ({ ...prev, [optId]: Math.min(dx, 80) }));
  };
  
  const handleTouchEnd = (optId: string) => {
    if (draggingOpt !== optId) return;
    if ((swipeOffsets[optId] || 0) > 50) toggleCrossOut(optId);
    setSwipeOffsets(prev => ({ ...prev, [optId]: 0 }));
    setDraggingOpt(null);
  };

  const handleSelectOption = (optId: string, allowUncross = false) => {
    if (isAnswered) return;
    if (crossedOut[optId]) {
      if (!allowUncross) return;
      setCrossedOut(prev => ({ ...prev, [optId]: false }));
    }
    setSelectedOption(optId);
    playPlayerSound('select');
  };

  // === CIRURGIA 3: Salvar Estatísticas de Questões (Offline) ===
  const handleSubmitQuestion = async (overrideOptId?: string | React.MouseEvent): Promise<boolean> => {
    if (isAnswered) return true;
    const chosen = typeof overrideOptId === 'string' ? overrideOptId : selectedOption;
    if (!chosen || !currentItem) return false;
    if (chosen !== selectedOption) setSelectedOption(chosen);
    setIsSavingStats(true);
    const isCorrect = chosen === currentItem?.content?.correct_answer?.[0];
    const timeSpent = Date.now() - questionStartTime;
    
    setResponses(prev => ({ ...prev, [currentIndex]: { type: 'question', option: chosen, isCorrect } }));
    setIsAnswered(true);
    setStreak(prev => (isCorrect ? prev + 1 : 0));
    playPlayerSound(isCorrect ? 'correct' : 'wrong');
    
    // Dispara a telemetria silenciosa
    trackResponse('geral', 'geral', isCorrect);

    if (config?.gamifiedRun && currentItem?.id) {
      recordGamifiedProgressStep(config.gamifiedRun, {
        itemId: currentItem.id,
        itemType: 'question',
        isCorrect,
      });
    }

    try {
      await database.write(async () => {
        const qRecord = await database.get('questions').find(currentItem.id);
        const qElo = (qRecord as any).eloRating || 1000;

        const uDataArray = await database.get('user_stats').query().fetch();
        let uRecord = uDataArray.length > 0 ? uDataArray[0] : null;
        if (!uRecord) { 
          uRecord = await database.get('user_stats').create((u: any) => { 
            u._raw.id = 'bc881719-36c0-461a-ba94-111ae3a8b43a';
            u.globalElo = 1000; 
            u.totalQuestionsAnswered = 0; 
          }); 
        }

        const uElo = (uRecord as any).globalElo || 1000;
        const { newUserElo, newQuestionElo } = calculateElo(uElo, qElo, isCorrect);

        await qRecord.update((record: any) => { record.eloRating = newQuestionElo; });
        await uRecord.update((record: any) => { 
          record.globalElo = newUserElo; 
          record.totalQuestionsAnswered = (record.totalQuestionsAnswered || 0) + 1; 
        });

        await database.get('question_attempts').create((a: any) => {
          a.itemId = currentItem.id; a.isCorrect = isCorrect; a.timeSpentMs = timeSpent;
        });
      });
      return true;
    } catch (error) {
      console.error(error);
      return true;
    } finally {
      setIsSavingStats(false);
    }
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setMouseCardPos({ x: e.clientX, y: e.clientY }); setIsDraggingCard(true); setDragOffset({ x: 0, y: 0 });
  };
  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCard) return;
    setDragOffset({ x: e.clientX - mouseCardPos.x, y: e.clientY - mouseCardPos.y });
  };
  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCard) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setIsDraggingCard(false);

    const dx = dragOffset.x;
    const dy = dragOffset.y;

    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      setDragOffset({ x: 0, y: 0 });
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left; const clickY = e.clientY - rect.top;
      if (clickX > rect.width * 0.2 && clickX < rect.width * 0.8 && clickY > rect.height * 0.2 && clickY < rect.height * 0.8) {
         setIsFlipped(prev => !prev);
         playPlayerSound('flip');
      }
      return;
    }

    const THRESHOLD = 100;
    const isVertical = Math.abs(dy) > Math.abs(dx);
    
    if (isVertical) {
       if (Math.abs(dy) > THRESHOLD) handleSubmitFlashcard('duvida'); 
       else setDragOffset({ x: 0, y: 0 });
    } else {
       if (dx > THRESHOLD) handleSubmitFlashcard('acertou');
       else if (dx < -THRESHOLD) handleSubmitFlashcard('errou');
       else setDragOffset({ x: 0, y: 0 });
    }
  };

  const rightOpacity = Math.min(Math.max(dragOffset.x / 100, 0), 1);
  const leftOpacity = Math.min(Math.max(-dragOffset.x / 100, 0), 1);
  const downOpacity = Math.min(Math.max(Math.abs(dragOffset.y) / 100, 0), 1);
  const cardTransform = `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotateZ(${dragOffset.x * 0.05}deg)`;
  const containerTransition = isDraggingCard ? '' : 'transition-transform duration-300 ease-out';

  // === CIRURGIA 4: Salvar Revisão FSRS (Offline) ===
  const saveFlashcardReview = async (cardId: string, status: 'acertou' | 'errou' | 'duvida') => {
    setIsSavingStats(true);
    try {
      await database.write(async () => {
        const reviewsArray = await database.get('flashcard_reviews').query(Q.where('item_id', cardId)).fetch();
        let reviewRecord = reviewsArray.length > 0 ? reviewsArray[0] : null;

        const currentStability = (reviewRecord as any)?.stability || 0;
        const currentDifficulty = (reviewRecord as any)?.difficulty || 0;
        const currentReps = (reviewRecord as any)?.reps || 0;
        const currentLapses = (reviewRecord as any)?.lapses || 0;

        const { newStability, newDifficulty, nextReview } = calculateNextReview(status, currentStability, currentDifficulty, currentReps);

        const newReps = currentReps + 1;
        const newLapses = status === 'errou' ? currentLapses + 1 : currentLapses;
        const nextReviewTime = new Date(nextReview).getTime();

        if (reviewRecord) {
          await reviewRecord.update((r: any) => {
            r.difficulty = newDifficulty; r.stability = newStability;
            r.reps = newReps; r.lapses = newLapses;
            r.lastReview = Date.now(); r.nextReview = nextReviewTime;
          });
        } else {
          await database.get('flashcard_reviews').create((r: any) => {
            r.itemId = cardId; r.difficulty = newDifficulty; r.stability = newStability;
            r.reps = newReps; r.lapses = newLapses;
            r.lastReview = Date.now(); r.nextReview = nextReviewTime;
          });
        }

        const uDataArray = await database.get('user_stats').query().fetch();
        let uRecord = uDataArray.length > 0 ? uDataArray[0] : null;
        if (!uRecord) { 
          uRecord = await database.get('user_stats').create((u: any) => { 
            u._raw.id = 'bc881719-36c0-461a-ba94-111ae3a8b43a';
            u.globalElo = 1000; 
            u.totalFlashcardsReviewed = 0; 
          }); 
        }

        await uRecord.update((u: any) => { u.totalFlashcardsReviewed = (u.totalFlashcardsReviewed || 0) + 1; });
      });
    } catch (error) { console.error("Erro ao salvar revisão FSRS local:", error); } 
    finally { setIsSavingStats(false); }
  };

  const handleSubmitFlashcard = (status: 'acertou' | 'errou' | 'duvida') => {
    setResponses(prev => ({ ...prev, [currentIndex]: { type: 'flashcard', status } }));
    setIsAnswered(true);
    setStreak(prev => (status === 'acertou' ? prev + 1 : 0));
    playPlayerSound(status === 'acertou' ? 'correct' : status === 'errou' ? 'wrong' : 'select');
    saveFlashcardReview(currentItem.id, status);
    
    // Dispara a telemetria silenciosa
    const isCorrect = status === 'acertou';
    trackResponse('geral', 'geral', isCorrect);

    if (config?.gamifiedRun && currentItem?.id) {
      recordGamifiedProgressStep(config.gamifiedRun, {
        itemId: currentItem.id,
        itemType: 'flashcard',
        flashcardStatus: status,
      });
    }
    
    handleNext();
  };

  const handleNext = () => {
    setForceShowExp(false); setCrossedOut({}); setIsFlipped(false); setDragOffset({ x: 0, y: 0 });
    setSelectedOption(null); setIsAnswered(false);
    
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
      setQuestionStartTime(Date.now()); 
      resetTimer(); // Prepara cronômetro para a nova questão
    } else {
      finishPhase();
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setForceShowExp(false); setCrossedOut({}); setIsFlipped(false); setDragOffset({ x: 0, y: 0 });
      setSelectedOption(null); setIsAnswered(!!responses[currentIndex - 1]);
      setCurrentIndex(prev => prev - 1);
      setQuestionStartTime(Date.now());
      resetTimer(); // Prepara cronômetro para a questão anterior
    }
  };

  const handleSkip = () => {
    // Avança sem gravar dados. Ao voltar, o sistema verá que não há resposta e manterá o botão "Pular" e a questão virgem!
    handleNext();
  };

  const finishPhase = async () => {
     setIsFinished(true);
     if (smartMixPayload) {
         const currentMission = smartMixPayload.queue[smartMixPayload.currentIndex];
         // MÁGICA: Adicionada a blindagem "currentMission.taskIds &&" para evitar crash em treinos avulsos
         if (currentMission && currentMission.taskIds && currentMission.taskIds.length > 0) {
             try { 
               await database.write(async () => {
                 const tasksToComplete = await database.get('planner_tasks').query(
                   Q.where('id', Q.oneOf(currentMission.taskIds))
                 ).fetch();
                 for (const task of tasksToComplete) {
                   await task.update((t: any) => { t.isCompleted = true; });
                 }
               });
             } catch (err) {}
         }
     }
  };

  const proceedToNextPhase = () => {
    setCurrentIndex(0); setStreak(0); setResponses({}); setCrossedOut({}); setIsFinished(false); setIsAnalyzing(false); setAnalysisPage(1);
    setSelectedOption(null); setIsAnswered(false); setIsFlipped(false); setDragOffset({ x:0, y:0 });
    setSmartMixPayload((prev: any) => ({ ...prev, currentIndex: prev.currentIndex + 1 }));
  };

  // ==============================================================
  // POLINIZAÇÃO CRUZADA (CADERNOS)
  // ==============================================================
  const handleOpenNotebookModal = async () => {
    if (!currentItem) return;
    setIsNotebookModalOpen(true);
    try {
      const nData = await database.get('notebooks').query(Q.where('parent_id', null), Q.sortBy('name', Q.asc)).fetch();
      const linksData = await database.get('notebook_items').query(Q.where('item_id', currentItem.id)).fetch();
      
      setAvailableNotebooks(nData.map((n: any) => ({ id: n.id, name: n.name })));
      setActiveItemNotebooks(linksData.map((l: any) => l.notebookId));
    } catch (err) { console.error(err); }
  };

  const toggleNotebookLink = async (notebookId: string) => {
    setIsLinkingNotebook(true);
    try {
      const isLinked = activeItemNotebooks.includes(notebookId);
      await database.write(async () => {
        if (isLinked) {
          const links = await database.get('notebook_items').query(
            Q.where('notebook_id', notebookId), 
            Q.where('item_id', currentItem.id)
          ).fetch();
          // MÁGICA: Usando o comando seguro de deleção que você acabou de aprender!
          for (const link of links) await link.markAsDeleted();
        } else {
          await database.get('notebook_items').create((n: any) => {
            n.notebookId = notebookId;
            n.itemId = currentItem.id;
          });
        }
      });
      setActiveItemNotebooks(prev => isLinked ? prev.filter(id => id !== notebookId) : [...prev, notebookId]);
    } catch (err) { console.error(err); }
    setIsLinkingNotebook(false);
  };

  usePlayerShortcuts({
    enabled: !isLoading && !isFinished && !isAnalyzing && !editingContext && !!currentItem,
    mode: isQuestion ? 'question' : 'flashcard',
    isJumpBarOpen,
    isNotebookModalOpen,
    onPrevious: handlePrevious,
    onNext: () => (isAnswered ? handleNext() : handleSkip()),
    onJumpPrevious: () => handleJumpTo(currentIndex - 1),
    onJumpNext: () => handleJumpTo(currentIndex + 1),
    onToggleNotebook: handleOpenNotebookModal,
    onCloseNotebook: () => setIsNotebookModalOpen(false),
    onToggleAttention: toggleAttention,
    onQuickEdit: handleOpenQuickEdit,
    availableOptionIds: (currentItem?.content?.options || []).map((o: any) => o.id),
    selectedOption,
    isAnswered,
    onSelectOption: (optId) => handleSelectOption(optId, true),
    onConfirmAnswer: handleSubmitQuestion,
    onCrossOutSelected: () => {
      if (selectedOption) toggleCrossOut(selectedOption);
    },
    onFlipCard: () => {
      setIsFlipped(prev => !prev);
      playPlayerSound('flip');
    },
    onReviewFlashcard: handleSubmitFlashcard,
  });

  // ==============================================================
  // RENDERIZAÇÕES PRINCIPAIS
  // ==============================================================
  if (isLoading) return <div className={`h-screen w-screen flex items-center justify-center transition-colors ${isLight ? 'bg-fundo text-sky-600' : 'bg-[#0f171e] text-[#00a8e1]'}`}><Loader2 size={48} className="animate-spin" /></div>;

  const currentMissionName = smartMixPayload?.queue[smartMixPayload?.currentIndex]?.discName || 'Mix';
  const hasNextPhase = smartMixPayload && smartMixPayload.currentIndex < smartMixPayload.queue.length - 1;

  if (items.length === 0) {
    return (
      <div className={`h-screen w-screen flex flex-col items-center justify-center p-6 text-center transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 transition-colors ${isLight ? 'bg-white border border-borda shadow-sm' : 'bg-[#19222c]'}`}><AlertCircle size={40} className="text-opaco" /></div>
        <h2 className="text-2xl font-bold mb-2">Treino de {currentMissionName} Finalizado!</h2>
        <p className="text-opaco mb-8 max-w-md">Você não possui pendências ou tópicos programados para esta matéria hoje.</p>
        {hasNextPhase ? (
           <button onClick={proceedToNextPhase} className={`px-6 py-3 font-bold rounded-xl flex items-center gap-2 shadow-sm transition-colors text-white ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}>
             Ir para: {smartMixPayload.queue[smartMixPayload.currentIndex + 1].discName} <ArrowRight size={16} />
           </button>
        ) : (
           <button onClick={handleSafeClose} className={`px-6 py-3 font-bold rounded-xl shadow-sm transition-colors text-white ${isLight ? 'bg-purple-600 hover:bg-purple-700' : 'bg-[#19222c] border border-white/10 hover:bg-white/5'}`}>Voltar ao Painel</button>
        )}
      </div>
    );
  }

  // ==========================================================================
  // TELA DE ANÁLISE PÓS-TREINO (IDÊNTICA AO SIMULADO)
  // ==========================================================================
  if (isAnalyzing) {
    const allReviewItems = items.map((item, index) => ({ item, index, response: responses[index] }))
      .filter(x => 
        !x.response || 
        (x.item.type !== 'flashcard' && !x.response.isCorrect) || 
        (x.item.type === 'flashcard' && x.response.status !== 'acertou')
      );

    const totalPages = Math.ceil(allReviewItems.length / ITEMS_PER_PAGE) || 1;
    const currentReviewItems = allReviewItems.slice((analysisPage - 1) * ITEMS_PER_PAGE, analysisPage * ITEMS_PER_PAGE);

    // MÁGICA 1: Componente Reutilizável de Paginação com Salto para o Topo
    const renderPagination = () => {
      if (totalPages <= 1) return null;
      return (
        <div className={`rk-an-pagination flex flex-wrap items-center justify-between border p-3 md:p-4 rounded-2xl gap-3 md:gap-4 shrink-0 shadow-sm transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
           <button type="button" onClick={() => { setAnalysisPage(p => Math.max(1, p - 1)); document.getElementById('analysis-scroll-area')?.scrollTo({ top: 0, behavior: 'smooth' }); }} disabled={analysisPage === 1} className={`rk-an-page-nav p-2.5 md:p-3 rounded-xl disabled:opacity-30 cursor-pointer transition-all ${isLight ? 'bg-fundo hover:bg-hover text-texto' : 'bg-white/5 hover:bg-white/10 text-white'}`}><ChevronLeft size={18}/></button>
           <div className="flex items-center gap-1.5 md:gap-2 flex-1 justify-center overflow-x-auto rk-hide-scroll">
              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  data-active={analysisPage === i + 1 ? 'true' : 'false'}
                  onClick={() => { setAnalysisPage(i + 1); document.getElementById('analysis-scroll-area')?.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className={`rk-an-page-btn w-8 h-8 md:w-10 md:h-10 rounded-lg md:rounded-xl font-bold text-xs md:text-sm flex items-center justify-center shrink-0 cursor-pointer transition-all ${analysisPage === i + 1 ? (isLight ? 'bg-purple-600 text-white shadow-md' : 'bg-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.4)]') : (isLight ? 'bg-fundo text-opaco hover:bg-hover hover:text-texto' : 'bg-white/5 text-[#8197a4] hover:bg-white/10 hover:text-white')}`}
                >
                  {i + 1}
                </button>
              ))}
           </div>
           <button type="button" onClick={() => { setAnalysisPage(p => Math.min(totalPages, p + 1)); document.getElementById('analysis-scroll-area')?.scrollTo({ top: 0, behavior: 'smooth' }); }} disabled={analysisPage === totalPages} className={`rk-an-page-nav p-2.5 md:p-3 rounded-xl disabled:opacity-30 cursor-pointer transition-all ${isLight ? 'bg-fundo hover:bg-hover text-texto' : 'bg-white/5 hover:bg-white/10 text-white'}`}><ChevronRight size={18}/></button>
        </div>
      );
    };

    return (
      <div className={`rk-player-root h-[100dvh] w-screen flex flex-col font-sans overflow-hidden relative transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <style dangerouslySetInnerHTML={{__html: `
          .hide-scrollbar::-webkit-scrollbar { display: none; }
          .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
          main img { max-width: 100%; height: auto; border-radius: 8px; margin: 0.5rem auto; display: block; border: 1px solid rgba(150, 150, 150, 0.2); box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
          .math-display { overflow-x: auto; overflow-y: hidden; padding-block: 0.5rem; max-width: 100%; }
          .question-content ul, .question-explanation ul { list-style-type: disc !important; padding-left: 1.5rem !important; } 
          .question-content ol, .question-explanation ol { list-style-type: decimal !important; padding-left: 1.5rem !important; } 
          .question-content p, .question-explanation p, .flashcard-content p { margin-bottom: 0.75rem; }
          .question-content p:last-child, .question-explanation p:last-child, .flashcard-content p:last-child { margin-bottom: 0; }
          .question-content img, .question-explanation img, .flashcard-content img { margin: 1.5rem auto !important; }
        `}} />
        <header className={`rk-player-header grid grid-cols-3 items-center p-4 md:p-6 border-b z-20 shrink-0 transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
          <div className="flex justify-start"><button type="button" onClick={() => setIsAnalyzing(false)} className="rk-res-back-btn flex items-center gap-2 text-opaco hover:text-texto font-bold cursor-pointer"><ArrowLeft size={20} /> <span className="hidden md:inline">Voltar ao Resumo</span></button></div>
          <div className="flex justify-center"><span className="rk-res-header-title font-black tracking-wider flex items-center gap-2 text-sm md:text-base whitespace-nowrap"><FileSearch className={isLight ? 'text-purple-600' : 'text-purple-500'} size={20} /> <span className="hidden md:inline">ANÁLISE DE ERROS E DÚVIDAS</span><span className="md:hidden">ANÁLISE</span></span></div>
          <div className="flex justify-end"></div>
        </header>

        <main id="analysis-scroll-area" className="flex-1 overflow-y-auto p-4 md:p-10 rk-hide-scroll flex flex-col items-center scroll-smooth">
          <div className="w-full max-w-[800px] flex flex-col gap-6 md:gap-8 pb-20 animate-in fade-in slide-in-from-bottom-4 my-auto">
            
            <div className={`rk-an-banner p-5 md:p-6 rounded-2xl flex items-start gap-3 md:gap-4 transition-colors border ${isLight ? 'bg-purple-50 border-purple-200' : 'bg-purple-500/10 border-purple-500/30'}`}>
               <FileSearch size={30} className={`rk-an-banner-icon shrink-0 transition-colors hidden md:block ${isLight ? 'text-purple-600' : 'text-purple-400'}`} />
               <div>
                 <h2 className={`rk-an-banner-title text-lg md:text-xl font-black mb-1 ${isLight ? 'text-purple-900' : 'text-white'}`}>Gabarito e Comentários</h2>
                 <p className={`rk-an-banner-sub text-xs md:text-sm ${isLight ? 'text-purple-700' : 'text-purple-300/80'}`}>Mostrando os itens que requerem atenção ({allReviewItems.length} no total).</p>
               </div>
            </div>

            {renderPagination()}

            {allReviewItems.length === 0 ? (
              <div className={`rk-card rk-res-card rounded-[2rem] border p-12 text-center font-black text-lg md:text-xl text-texto ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
                Nenhum erro registrado. Parabéns!
              </div>
            ) : (
              currentReviewItems.map(({ item, index, response }) => {
                const isQ = item.type !== 'flashcard';
                const statusKey = !response || response.skipped || response.status === 'pulou' ? 'skipped' : response.status === 'duvida' ? 'doubt' : 'wrong';
                return (
                  <div key={item.id} className={`rk-card rk-an-item-card rounded-[2rem] border overflow-hidden transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5 shadow-lg'}`}>
                    <div className={`rk-an-item-head p-4 md:p-6 border-b flex justify-between items-center gap-2 ${isLight ? 'bg-fundo/50 border-borda' : 'bg-[#0f171e]/50 border-white/5'}`}>
                       <span className={`rk-an-item-tag px-2.5 md:px-3 py-1 rounded-lg font-bold text-[10px] md:text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-sm ${isQ ? (isLight ? 'bg-sky-50 text-sky-700 border border-sky-100' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : (isLight ? 'bg-orange-50 text-orange-700 border border-orange-100' : 'bg-orange-500/10 text-orange-500')}`}>
                         {isQ ? <Target size={12} className="md:w-[14px] md:h-[14px]"/> : <Zap size={12} className="md:w-[14px] md:h-[14px]"/>} <span className="hidden md:inline">Item Original</span> {index + 1}
                       </span>
                       <div className="flex items-center gap-2">
                         <NobVoiceTriggerButton
                           compact
                           active={nobAnalysisEntry?.item?.id === item.id}
                           onClick={() =>
                             setNobAnalysisEntry((prev) =>
                               prev?.item?.id === item.id ? null : { item, response }
                             )
                           }
                         />
                         <span data-status={statusKey} className={`rk-an-status-pill font-bold text-[10px] md:text-xs uppercase px-2.5 md:px-3 py-1 rounded-full border shadow-sm ${statusKey === 'skipped' ? (isLight ? 'bg-fundo text-opaco border-borda' : 'bg-white/5 text-[#8197a4] border-white/10') : statusKey === 'doubt' ? (isLight ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20') : (isLight ? 'bg-red-50 text-red-600 border-red-200' : 'bg-red-500/10 text-red-500 border-red-500/20')}`}>
                           {statusKey === 'skipped' ? 'Não Respondida' : statusKey === 'doubt' ? 'Dúvida' : 'Errou'}
                         </span>
                       </div>
                    </div>

                    <div className="p-5 md:p-8">
                       {isQ ? (
                         <div className="flex flex-col gap-5 md:gap-6">
                            <div className="text-[15px] md:text-[17px] font-normal leading-[1.75] tracking-[0.01em] break-words question-content" dangerouslySetInnerHTML={{ __html: item.content.prompt }} />
                            <div className="flex flex-col gap-2 md:gap-3">
                               {(item?.content?.options || []).map((opt: any) => {
                                 const isCorrect = item?.content?.correct_answer?.[0] === opt.id;
                                 const isSelected = response?.option === opt.id;
                                 const optState = isCorrect ? 'correct' : (isSelected && !isCorrect) ? 'wrong' : 'neutral';
                                 let bgClass = isLight ? "bg-fundo border-borda opacity-60" : "bg-[#0f171e] border-white/5 opacity-50";
                                 if (isCorrect) bgClass = isLight ? "bg-emerald-50 border-emerald-500 opacity-100 shadow-md" : "bg-green-500/10 border-green-500 opacity-100 shadow-[0_0_15px_rgba(34,197,94,0.1)]";
                                 else if (isSelected && !isCorrect) bgClass = isLight ? "bg-red-50 border-red-500 opacity-100 shadow-sm" : "bg-red-500/10 border-red-500 opacity-100";
                                 return (
                                   <div key={opt.id} data-state={optState} className={`rk-an-opt p-3 md:p-4 border rounded-2xl flex items-start gap-3 md:gap-4 transition-colors ${bgClass}`}>
                                      <div data-state={optState} className={`rk-an-opt-badge w-6 h-6 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs md:text-sm border mt-0.5 md:mt-0 ${isCorrect ? (isLight ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-green-500 text-white border-green-500') : isSelected && !isCorrect ? (isLight ? 'bg-red-500 text-white border-red-500' : 'bg-red-500 text-white border-red-500') : (isLight ? 'bg-white text-opaco border-borda shadow-sm' : 'border-white/10 text-[#8197a4]')}`}>{isCorrect ? <CheckCircle2 size={14} className="md:w-4 md:h-4"/> : isSelected && !isCorrect ? <XCircle size={14} className="md:w-4 md:h-4"/> : opt.id}</div>
                                      <div className="flex-1 min-w-0 flex items-center min-h-[24px] md:min-h-[32px]"><span className={`question-option-text text-sm md:text-base leading-relaxed block break-words ${isCorrect ? (isLight ? 'text-emerald-700 font-bold' : 'text-green-400 font-medium') : isSelected && !isCorrect ? (isLight ? 'text-red-700' : 'text-red-400') : (isLight ? 'text-texto' : 'text-[#8197a4]')}`} dangerouslySetInnerHTML={{ __html: opt.text }} /></div>
                                   </div>
                                 );
                               })}
                            </div>
                            {item.content.explanation && (
                              <div className={`rk-an-exp-box mt-2 md:mt-4 p-5 md:p-6 rounded-2xl border shadow-inner ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                                <h4 className={`rk-st-kicker text-[11px] md:text-sm font-bold uppercase tracking-wider mb-3 md:mb-4 flex items-center gap-1.5 md:gap-2 ${isLight ? 'text-purple-600' : 'text-[#8197a4]'}`}><Target size={14} className="md:w-4 md:h-4"/> Comentário da Questão</h4>
                                <div className="text-xs md:text-sm leading-relaxed break-words question-explanation" dangerouslySetInnerHTML={{ __html: item.content.explanation }} />
                              </div>
                            )}
                         </div>
                       ) : (
                         <div className="flex flex-col gap-4 md:gap-6">
                            <div className={`rk-an-fc-front p-5 md:p-6 rounded-2xl border text-center shadow-sm ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                              <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-2 block">Frente (Pergunta)</span>
                              <div className="text-base md:text-lg font-bold leading-relaxed break-words flashcard-content" dangerouslySetInnerHTML={{ __html: item.content.front }} />
                            </div>
                            <div className={`rk-an-fc-back p-5 md:p-6 rounded-2xl border text-center shadow-sm ${isLight ? 'bg-orange-50 border-orange-200' : 'bg-orange-500/5 border-orange-500/20'}`}>
                              <span className={`text-[10px] font-bold uppercase tracking-widest mb-2 block ${isLight ? 'text-orange-700' : 'text-orange-500'}`}>Verso (Resposta Oculta)</span>
                              <div className="text-base md:text-lg font-medium leading-relaxed break-words flashcard-content" dangerouslySetInnerHTML={{ __html: item.content.back }} />
                            </div>
                         </div>
                       )}
                    </div>
                  </div>
                );
              })
            )}

            {renderPagination()}

          </div>
        </main>

        {nobAnalysisContext && (
          <NobVoiceTutor
            key={nobAnalysisContext.itemId}
            isOpen={true}
            onClose={() => setNobAnalysisEntry(null)}
            context={nobAnalysisContext}
            onExplanationUpdated={handleNobExplanationUpdated}
          />
        )}
      </div>
    );
  }

  // ================== TELA DE ESTATÍSTICAS (FIM DA FASE - IDÊNTICA AO SIMULADO) ==================
  if (isFinished && !isAnalyzing) {
    const timeSpent = Date.now() - startTime;

    // Filtros por Tipo
    const qItems = items.filter(i => i.type !== 'flashcard');
    const fItems = items.filter(i => i.type === 'flashcard');
    
    // Contagem Questões
    const qRes = Object.values(responses).filter(r => r.type === 'question');
    const qCor = qRes.filter(r => r.isCorrect).length;
    const qWr = qRes.filter(r => r.isCorrect === false && !r.skipped).length;
    const qSkip = qItems.length - (qCor + qWr); // Puladas ou não respondidas
    const qAcc = (qCor + qWr) > 0 ? Math.round((qCor / (qCor + qWr)) * 100) : 0;
    
    // Contagem Flashcards
    const fRes = Object.values(responses).filter(r => r.type === 'flashcard');
    const fAc = fRes.filter(r => r.status === 'acertou').length;
    const fDu = fRes.filter(r => r.status === 'duvida').length;
    const fEr = fRes.filter(r => r.status === 'errou').length;
    const fSkip = fItems.length - (fAc + fDu + fEr); // Puladas ou não respondidas

    return (
      <div className={`rk-player-root h-[100dvh] w-screen flex flex-col font-sans overflow-hidden relative transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <style dangerouslySetInnerHTML={{__html: `.hide-scrollbar::-webkit-scrollbar { display: none; } .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }`}} />
        
        <header className={`rk-player-header grid grid-cols-3 items-center p-4 md:p-6 border-b z-20 shrink-0 transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
          <div className="flex justify-start">
            <button type="button" onClick={handleSafeClose} className="rk-res-back-btn flex items-center gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold">
              <ArrowLeft size={20} /> <span className="hidden md:inline">Abandonar Treino</span>
            </button>
          </div>
          <div className="flex justify-center">
            <span className="rk-res-header-title font-black tracking-wider flex items-center gap-2 transition-colors text-texto text-sm md:text-base whitespace-nowrap">
              <BarChart className={isLight ? 'text-purple-600' : 'text-purple-500'} size={20} /> 
              RESULTADO
            </span>
          </div>
          <div className="flex justify-end"></div>
        </header>

        <main className="flex-1 overflow-y-auto flex flex-col items-center p-4 md:p-10 rk-hide-scroll">
          <div className="w-full max-w-[900px] flex flex-col gap-4 md:gap-6 animate-in zoom-in-95 pb-10 my-auto">
             
             <div className={`rk-card rk-res-card rounded-[2rem] border p-6 md:p-8 flex flex-col md:flex-row items-center justify-between shadow-xl gap-4 md:gap-6 transition-colors ${isLight ? 'bg-superficie border-borda shadow-[0_20px_60px_rgba(0,0,0,0.05)]' : 'bg-[#19222c] border-white/5'}`}>
                <div className="text-center md:text-left">
                  <h2 className="text-2xl md:text-3xl font-black mb-1 md:mb-2 transition-colors text-texto">Sessão Concluída</h2>
                  <p className="text-opaco text-xs md:text-sm transition-colors">Resumo do seu desempenho na extração mista de {currentMissionName}.</p>
                  <p className={`rk-res-status-badge font-bold text-[10px] md:text-xs mt-2.5 uppercase tracking-widest inline-block px-3 py-1 rounded-lg transition-colors ${isLight ? 'text-emerald-700 bg-emerald-100' : 'text-green-500 bg-green-500/10'}`}>Desempenho Salvo!</p>
                </div>
                <div className={`rk-sim-result-time rk-res-time-box w-full md:w-auto flex justify-center items-center gap-2 md:gap-3 py-3 px-5 rounded-2xl border font-semibold text-xs md:text-sm shadow-inner transition-colors ${isLight ? 'bg-white border-borda text-texto' : 'bg-[#0f171e] border-white/5 text-[#8197a4]'}`}>
                  <Clock size={16} className="rk-sim-result-time-icon text-opaco md:w-[18px] md:h-[18px] shrink-0"/> Tempo Total: <strong className="rk-sim-result-time-val text-sm md:text-base font-black tabular-nums transition-colors text-texto">{formatTime(timeSpent)}</strong>
                </div>
             </div>

             <div className="flex flex-col md:flex-row gap-4 md:gap-6">
                
                {qItems.length > 0 && (
                  <div className={`rk-card rk-res-card flex-1 rounded-[2rem] border p-6 md:p-8 relative overflow-hidden shadow-xl flex flex-col transition-colors ${isLight ? 'bg-superficie border-borda' : 'bg-[#19222c] border-white/5'}`}>
                     <div className={`absolute top-0 left-0 w-full h-1.5 transition-colors ${isLight ? 'bg-sky-600' : 'bg-[#00a8e1]'}`}></div>
                     <div className="flex items-center gap-3 mb-6 md:mb-8">
                       <div className={`rk-res-section-icon w-9 h-9 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors ${isLight ? 'bg-sky-100 text-sky-600' : 'bg-[#00a8e1]/10 text-[#00a8e1]'}`}><Target size={17} className="md:w-5 md:h-5"/></div>
                       <div>
                         <h3 className="font-black uppercase tracking-widest text-[10px] md:text-xs transition-colors text-texto">Questões</h3>
                         <span className="text-opaco text-[10px] md:text-xs transition-colors">{qItems.length} itens extraídos</span>
                       </div>
                     </div>

                     <div className="flex items-end gap-3 md:gap-4 mb-6 md:mb-8">
                        <span className="text-4xl md:text-5xl font-black tabular-nums transition-colors text-texto">{qAcc}%</span>
                        <span className="text-opaco text-[10px] md:text-sm font-bold uppercase tracking-wider mb-1 transition-colors">Aproveitamento</span>
                     </div>

                     <div className="flex gap-2 md:gap-3 mt-auto">
                        <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                           <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-emerald-600' : 'text-green-500'}`}>{qCor}</span>
                           <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Acertos</span>
                        </div>
                        <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                           <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-red-600' : 'text-red-500'}`}>{qWr}</span>
                           <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Erros</span>
                        </div>
                        <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                           <span className="text-xl md:text-2xl font-black tabular-nums text-opaco transition-colors">{qSkip}</span>
                           <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 text-center transition-colors">Branco</span>
                        </div>
                     </div>
                  </div>
                )}

                {fItems.length > 0 && (
                  <div className={`rk-card rk-res-card flex-1 rounded-[2rem] border p-6 md:p-8 relative overflow-hidden shadow-xl flex flex-col transition-colors ${isLight ? 'bg-superficie border-borda' : 'bg-[#19222c] border-white/5'}`}>
                     <div className={`absolute top-0 left-0 w-full h-1.5 transition-colors ${isLight ? 'bg-orange-600' : 'bg-orange-500'}`}></div>
                     <div className="flex items-center gap-3 mb-6 md:mb-8">
                       <div className={`rk-res-section-icon w-9 h-9 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors ${isLight ? 'bg-orange-100 text-orange-600' : 'bg-orange-500/10 text-orange-500'}`}><Zap size={17} className="md:w-5 md:h-5"/></div>
                       <div>
                         <h3 className="font-black uppercase tracking-widest text-[10px] md:text-xs transition-colors text-texto">Flashcards</h3>
                         <span className="text-opaco text-[10px] md:text-xs transition-colors">{fItems.length} itens extraídos</span>
                       </div>
                     </div>

                     <div className="flex flex-col gap-2 md:gap-3 mt-auto">
                       <div className="flex gap-2 md:gap-3">
                          <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                             <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-emerald-600' : 'text-green-500'}`}>{fAc}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Acertei</span>
                          </div>
                          <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                             <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-amber-500' : 'text-yellow-500'}`}>{fDu}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Dúvida</span>
                          </div>
                       </div>
                       <div className="flex gap-2 md:gap-3">
                          <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                             <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-red-600' : 'text-red-500'}`}>{fEr}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Errei</span>
                          </div>
                          <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                             <span className="text-xl md:text-2xl font-black tabular-nums text-opaco transition-colors">{fSkip}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Branco</span>
                          </div>
                       </div>
                     </div>
                  </div>
                )}
             </div>

             <div className={`rk-card rk-res-card rounded-[2rem] border p-4 md:p-6 flex flex-col md:flex-row items-center gap-3 md:gap-4 shadow-xl mt-2 transition-colors ${isLight ? 'bg-superficie border-borda' : 'bg-[#19222c] border-white/5'}`}>
                
                <button type="button" onClick={() => setIsAnalyzing(true)} className={`rk-res-btn-sec flex-1 w-full py-3.5 md:py-3.5 border font-bold rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer text-sm shadow-sm ${isLight ? 'bg-white text-texto border-borda hover:border-purple-300 hover:text-purple-600' : 'bg-[#0f171e] border-white/10 text-white hover:text-purple-400 hover:border-purple-500/30 hover:bg-purple-500/5'}`}>
                  <FileSearch size={16} className={isLight ? 'text-purple-600' : 'text-purple-400'}/> Análise Detalhada
                </button>

                {hasNextPhase ? (
                  <button type="button" onClick={proceedToNextPhase} className={`rk-res-btn-primary w-full md:w-auto py-3.5 md:py-3.5 px-8 text-white font-black rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer text-sm shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400'}`}>
                    Próxima Matéria: {smartMixPayload.queue[smartMixPayload.currentIndex + 1].discName} <ArrowRight size={16} />
                  </button>
                ) : (
                  <button type="button" onClick={handleSafeClose} className={`rk-res-btn-primary w-full md:w-auto py-3.5 md:py-3.5 px-10 text-white font-black rounded-xl transition-all cursor-pointer text-sm shadow-md ${isLight ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-600/30' : 'bg-purple-500 hover:bg-purple-400 shadow-[0_4px_15px_rgba(168,85,247,0.3)]'}`}>
                    Finalizar Treinos
                  </button>
                )}
             </div>

          </div>
        </main>
      </div>
    );
  }

  const isCompactOptions =
    isQuestion &&
    (currentItem?.content?.options || []).length >= 2 &&
    (currentItem?.content?.options || []).every(
      (o: any) => String(o.text || '').replace(/<[^>]*>/g, '').trim().length <= 55
    );
  const companionStatus: 'idle' | 'correct' | 'wrong' = !isAnswered
    ? 'idle'
    : responses[currentIndex]?.isCorrect
    ? 'correct'
    : 'wrong';

  // ================== RENDERIZADOR HÍBRIDO (TELA DE ESTUDO) ==================
  return (
    <div className={`rk-player-root flex flex-col h-[100dvh] w-screen font-sans overflow-hidden relative transition-colors ${isLight ? (isQuestion ? 'bg-white md:bg-fundo text-texto' : 'bg-fundo text-texto') : (isQuestion ? 'bg-[#19222c] md:bg-[#0f171e] text-white' : 'bg-[#0f171e] text-white')}`}>
      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        
        /* BLINDAGEM DE IMAGENS E MATEMÁTICA (ANTI-QUEBRA DE TELA) */
        main img {
          max-width: 100%;
          height: auto;
          border-radius: 8px;
          margin: 0.25rem auto;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
        }
        .math-display {
          overflow-x: auto;
          overflow-y: hidden;
          padding-block: 0.5rem;
          max-width: 100%;
        }

        .perspective-1000 { perspective: 1000px; }
        .transform-style-3d { transform-style: preserve-3d; }
        .backface-hidden { backface-visibility: hidden; }
        .rotate-y-180 { transform: rotateY(180deg); }
        .question-content ul, .question-explanation ul { list-style-type: disc !important; padding-left: 1.5rem !important; }
        .question-content ol, .question-explanation ol { list-style-type: decimal !important; padding-left: 1.5rem !important; }
        .flashcard-content ul { list-style-type: disc !important; padding-left: 1.5rem !important; text-align: left; }
        .flashcard-content ol { list-style-type: decimal !important; padding-left: 1.5rem !important; text-align: left; }

        /* MÁGICA: Controle exato de parágrafos para matar os espaços fantasmas */
        .question-content p, .question-explanation p, .flashcard-content p { margin-bottom: 0.75rem; }
        .question-content p:last-child, .question-explanation p:last-child, .flashcard-content p:last-child { margin-bottom: 0; }
        .question-content img, .question-explanation img, .flashcard-content img { margin: 1.5rem auto !important; }
      `}} />
      
      {/* CABEÇALHO HÍBRIDO ESTRATÉGICO */}
      <header className={`rk-player-header relative flex justify-between items-center p-3 md:p-6 pb-4 md:pb-6 z-30 shrink-0 transition-colors ${isLight ? 'bg-white shadow-sm' : 'bg-[#19222c] shadow-md'}`}>
        
        <div className={`absolute bottom-0 left-0 right-0 h-1 md:h-1.5 w-full ${isLight ? 'bg-superficie' : 'bg-[#0f171e]'}`}>
           <div className={`h-full transition-all duration-300 ${isLight ? (isQuestion ? 'bg-sky-600' : 'bg-orange-600') : (isQuestion ? 'bg-[#00a8e1]' : 'bg-orange-500')}`} style={{ width: `${progress}%` }} />
        </div>

        {/* Lado Esquerdo: Botão Sair */}
        <div className="flex shrink-0 justify-start md:flex-1 min-w-0">
          <button onClick={handleSafeClose} className="flex items-center gap-1.5 md:gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold pr-2 md:pr-0">
            <ArrowLeft size={20} /> <span className="hidden md:inline">Sair</span>
          </button>
        </div>
        
        {/* Centro: Contagem (Duplo toque abre/fecha Ir para item) */}
        <div className="flex-1 flex flex-col justify-start md:justify-center items-start md:items-center shrink-0 pl-2 md:pl-2 overflow-hidden">
           <button
             type="button"
             onClick={handleCounterTap}
             title="Clique duas vezes para ir direto a um item"
             className={`flex flex-col items-start md:items-center px-2 py-0.5 rounded-lg transition-all max-w-full select-none touch-manipulation cursor-pointer ${
               isJumpBarOpen
                 ? isLight
                   ? 'bg-sky-100 ring-1 ring-sky-400'
                   : 'bg-white/15 ring-1 ring-white/30'
                 : ''
             }`}
           >
             <span className="text-[10px] md:text-xs font-bold text-opaco uppercase tracking-widest truncate w-full md:w-auto text-left md:text-center transition-colors">
               {currentMissionName}
             </span>
             <span className="text-[9px] md:text-[10px] font-bold text-texto uppercase tracking-widest text-left md:text-center transition-colors">
               {currentIndex + 1}/{items.length}
             </span>
           </button>
        </div>

        {/* Lado Direito: Ações e Contadores */}
        <div className="flex shrink-0 md:flex-1 justify-end items-center gap-1.5 md:gap-3 text-opaco font-bold text-xs md:text-sm transition-colors min-w-0">
           {isSavingStats && <Loader2 size={14} className="animate-spin text-opaco mr-1" />}
           
           <div className="flex items-center gap-1">
             <CheckCircle2 size={14} className={`md:w-4 md:h-4 ${isLight ? 'text-emerald-600' : 'text-green-500'}`} /> <span className="text-texto">{mixCorrectCount}</span>
           </div>
           <div className="flex items-center gap-1 ml-0.5 md:ml-1">
             <XCircle size={14} className={`md:w-4 md:h-4 ${isLight ? 'text-red-600' : 'text-red-500'}`} /> <span className="text-texto">{mixWrongCount}</span>
           </div>
           <div className="flex items-center gap-1 ml-0.5 md:ml-1">
             <HelpCircle size={14} className={`md:w-4 md:h-4 ${isLight ? 'text-amber-500' : 'text-yellow-500'}`} /> <span className="text-texto">{mixDoubtCount}</span>
           </div>
           
           <div className="w-px h-4 md:h-5 bg-borda mx-1 md:mx-2 transition-colors"></div>
           
           <div className="flex items-center gap-1 md:gap-2">
             <PlayerThemePickerButton isLight={isLight} />
             <button onClick={handleOpenNotebookModal} className={`p-1.5 md:p-2 rounded-lg border shadow-sm ${activeItemNotebooks.length > 0 ? (isLight ? 'text-purple-600 bg-purple-50 border-purple-200' : 'text-purple-400 bg-purple-500/10 border-purple-500/30') : (isLight ? 'text-opaco hover:text-purple-600 border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-purple-400 border-transparent')}`}><BookmarkPlus size={18}/></button>
             <button onClick={toggleAttention} className={`p-1.5 md:p-2 rounded-lg border shadow-sm ${currentItem.is_attention ? (isLight ? 'text-red-600 bg-red-50 border-red-200' : 'text-red-500 bg-red-500/10 border-red-500/30') : (isLight ? 'text-opaco hover:text-red-600 border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-red-400 border-transparent')}`}><AlertCircle size={18}/></button>
             <button onClick={handleOpenQuickEdit} className={`p-1.5 md:p-2 rounded-lg border shadow-sm cursor-pointer ${isLight ? 'text-opaco hover:text-sky-600 border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-[#00a8e1] border-transparent'}`} title="Editar item"><Pencil size={18}/></button>
           </div>
        </div>
      </header>

      {/* ========================================================= */}
      {/* BIFURCAÇÃO DE TELAS (100% FIEL AOS PLAYERS ORIGINAIS)     */}
      {/* ========================================================= */}
      {isQuestion ? (
        <main className="flex-1 flex flex-col overflow-hidden relative z-10">
          <div className="flex-1 overflow-y-auto rk-hide-scroll flex flex-col items-center p-0 md:p-8">
            <div className={`rk-player-shell w-full max-w-[800px] flex flex-col flex-1 md:flex-none transition-colors border-x-0 border-y-0 rounded-none min-h-full md:min-h-0 md:border md:rounded-3xl md:h-fit ${isLight ? 'bg-white md:border-borda md:shadow-[0_10px_40px_rgba(0,0,0,0.05)]' : 'bg-[#19222c] md:border-white/5 md:shadow-2xl'}`}>
              
              <PlayerCompanionBanner
                status={companionStatus}
                streak={streak}
                questionIndex={currentIndex}
                disciplineName={currentMissionName}
              />

              <div className="rk-question-card">
                <div className="rk-card-meta flex items-center justify-between shrink-0 p-5 md:p-8 pb-4">
                  <span className={`px-2 md:px-3 py-1 rounded font-bold text-[10px] md:text-xs uppercase tracking-wider transition-colors shadow-sm ${isLight ? 'bg-sky-50 text-sky-700 border border-sky-100' : 'bg-[#00a8e1]/10 text-[#00a8e1]'}`}>
                    {currentItem.type === 'multiple_choice' ? 'Múltipla Escolha' : 'Certo / Errado'}
                  </span>
                  
                  <div className="flex items-center gap-3 md:gap-5">
                    <NobVoiceTriggerButton
                      active={isNobVoiceOpen}
                      onClick={() => setIsNobVoiceOpen((prev) => !prev)}
                    />
                    {currentIndex > 0 && (
                      <button onClick={handlePrevious} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                        <SkipBack size={14}/> <span className="hidden md:inline">Anterior</span>
                      </button>
                    )}
                    {!isAnswered && (
                      <button onClick={handleSkip} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                        Pular <SkipForward size={14}/>
                      </button>
                    )}
                  </div>
                </div>
                
                <div className="px-5 md:px-8 pt-0 pb-6 md:pb-8 w-full">
                   <div className="text-[15px] md:text-[17px] font-normal leading-[1.75] tracking-[0.01em] break-words question-content transition-colors" dangerouslySetInnerHTML={{ __html: currentItem.content.prompt }} />
                </div>
              </div>
              

              <div className="rk-options-wrapper px-5 md:px-8 pt-0 pb-6 flex flex-col gap-6 md:gap-8 w-full">
                 <div className={`rk-options-grid ${isCompactOptions ? 'rk-options-compact' : ''} flex flex-col gap-2 md:gap-3 w-full`}>
                    {(currentItem?.content?.options || []).map((opt: any) => {
                      const isOptSelected = selectedOption === opt.id || responses[currentIndex]?.option === opt.id;
                      const isOptCorrect = currentItem.content.correct_answer[0] === opt.id;
                      const isCrossedOut = crossedOut[opt.id];
                      const skinStateClass = !isAnswered
                        ? (isOptSelected ? 'rk-option-selected' : '')
                        : isOptCorrect
                        ? 'rk-option-correct'
                        : isOptSelected
                        ? 'rk-option-wrong'
                        : '';
                      let optClasses = `rk-option-btn ${skinStateClass} p-3 md:p-4 border rounded-2xl flex items-start gap-3 md:gap-4 transition-all w-full min-w-0 shadow-sm ${isCrossedOut ? 'opacity-40' : ''} `;
                      if (!isAnswered) {
                         if (isLight) optClasses += isOptSelected ? "bg-sky-50 border-sky-500 cursor-pointer scale-[1.01]" : `bg-superficie border-borda ${!isCrossedOut ? 'hover:border-borda-forte cursor-pointer active:scale-[0.98] hover:bg-hover hover:shadow-md' : 'cursor-default'}`;
                         else optClasses += isOptSelected ? "bg-[#00a8e1]/10 border-[#00a8e1] cursor-pointer shadow-sm" : `bg-[#0f171e] border-white/5 ${!isCrossedOut ? 'hover:border-white/20 cursor-pointer active:scale-[0.98] hover:bg-white/5' : 'cursor-default'}`;
                      } else {
                        if (isOptCorrect) optClasses += isLight ? "bg-emerald-50 border-emerald-500 shadow-md" : "bg-green-500/10 border-green-500 shadow-[0_0_20px_rgba(34,197,94,0.15)]";
                        else if (isOptSelected && !isOptCorrect) optClasses += isLight ? "bg-red-50 border-red-500 opacity-90" : "bg-red-500/10 border-red-500 opacity-80";
                        else optClasses += isLight ? "bg-superficie border-borda opacity-50" : "bg-[#0f171e] border-white/5 opacity-40";
                      }
                      
                      return (
                        <div key={opt.id} className="relative w-full group flex items-center">
                          {!isAnswered && (
                             <button onClick={(e) => toggleCrossOut(opt.id, e)} className={`hidden md:flex absolute -left-8 w-8 h-8 items-center justify-center rounded-full transition-all duration-300 opacity-0 group-hover:opacity-100 cursor-pointer shadow-sm border ${isLight ? 'bg-white text-opaco hover:text-red-500 hover:border-red-200' : 'bg-superficie text-opaco hover:text-red-400 hover:border-red-500/30'}`}><Scissors size={14} /></button>
                          )}
                          {!isAnswered && (
                             <div className={`md:hidden absolute inset-0 rounded-2xl flex items-center px-4 transition-opacity ${swipeOffsets[opt.id] ? 'opacity-100' : 'opacity-0'} ${isLight ? 'bg-red-50' : 'bg-red-500/10'}`}><Scissors size={20} className={isLight ? 'text-red-500' : 'text-red-400'} /></div>
                          )}
                          <div onTouchStart={(e) => handleTouchStart(e, opt.id)} onTouchMove={(e) => handleTouchMove(e, opt.id)} onTouchEnd={() => handleTouchEnd(opt.id)} onTouchCancel={() => handleTouchEnd(opt.id)} onClick={() => handleSelectOption(opt.id)} style={{ transform: `translateX(${swipeOffsets[opt.id] || 0}px)`, touchAction: 'pan-y' }} className={`${optClasses} ${draggingOpt === opt.id ? '' : 'transition-all duration-300'}`}>
                            <div className={`rk-option-badge w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs md:text-sm border mt-0.5 md:mt-0.5 transition-colors ${!isAnswered && isOptSelected ? (isLight ? 'bg-sky-600 text-white border-sky-600' : 'bg-[#00a8e1] text-white border-[#00a8e1]') : isAnswered && isOptCorrect ? (isLight ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-green-500 text-white border-green-500') : isAnswered && isOptSelected && !isOptCorrect ? (isLight ? 'bg-red-500 text-white border-red-500' : 'bg-red-500 text-white border-red-500') : (isLight ? 'bg-white text-opaco border-borda shadow-sm' : 'bg-transparent text-[#8197a4] border-white/10')}`}>
                              {isAnswered && isOptCorrect ? <CheckCircle2 size={14} className="md:w-4 md:h-4"/> : isAnswered && isOptSelected && !isOptCorrect ? <XCircle size={14} className="md:w-4 md:h-4"/> : opt.id}
                            </div>
                            <div className="flex-1 min-w-0 flex items-center min-h-[28px] md:min-h-[32px]">
                               <span className={`question-option-text text-sm md:text-base leading-relaxed block break-words   transition-colors w-full ${!isAnswered && isOptSelected ? (isLight ? 'text-sky-900 font-bold' : 'text-white') : (isLight ? 'text-texto' : 'text-[#8197a4]')} ${isCrossedOut ? 'line-through' : ''}`} dangerouslySetInnerHTML={{ __html: opt.text }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                 </div>
                 {isAnswered && currentItem.content.explanation && (
                    <div className="animate-in fade-in slide-in-from-top-4 w-full mt-6">
                       <div className={`rk-feedback-panel p-5 md:p-6 rounded-2xl border shadow-inner w-full min-w-0 transition-colors ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                         <div className="flex items-center justify-between">
                           <h4 className={`text-xs md:text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 md:gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-[#8197a4]'}`}><Target size={14} className="md:w-4 md:h-4"/> Comentário da Questão</h4>
                           {responses[currentIndex]?.isCorrect && !forceShowExp && <button onClick={() => setForceShowExp(true)} className="font-bold text-[10px] md:text-xs px-3 py-1.5 md:px-4 md:py-2 rounded-lg transition-colors cursor-pointer shadow-sm border text-sky-600 border-sky-100 hover:border-sky-300">Revelar</button>}
                         </div>
                         {(!responses[currentIndex]?.isCorrect || forceShowExp) && <div className={`text-xs md:text-sm leading-relaxed break-words   question-explanation mt-3 md:mt-4 pt-3 md:pt-4 border-t transition-colors ${isLight ? 'border-borda text-texto' : 'text-white/90 border-white/5'}`} dangerouslySetInnerHTML={{ __html: currentItem.content.explanation }} />}
                       </div>
                    </div>
                 )}
                 <div className="hidden md:flex justify-end pt-6 w-full">
                   {isJumpBarOpen ? (
                     <PlayerJumpBar
                       currentIndex={currentIndex}
                       totalItems={items.length}
                       itemLabel="item"
                       isLight={isLight}
                       accent="sky"
                       onJump={handleJumpTo}
                       onPrevious={handlePrevious}
                       onNext={() => handleJumpTo(currentIndex + 1)}
                       onClose={() => setIsJumpBarOpen(false)}
                     />
                   ) : isAnswered ? (
                     <button onClick={handleNext} className={`py-2.5 px-8 text-white font-bold rounded-full transition-all flex justify-center items-center gap-2 cursor-pointer text-sm shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>
                       {currentIndex < items.length - 1 ? 'Próxima Questão' : 'Finalizar Fase'} <ArrowRight size={16}/>
                     </button>
                   ) : (
                     <button onClick={handleSubmitQuestion} disabled={!selectedOption} className={`py-2.5 px-8 text-white font-bold rounded-full transition-all disabled:opacity-30 disabled:shadow-none cursor-pointer flex justify-center items-center text-sm shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>Confirmar Resposta</button>
                   )}
                 </div>
                 <div className="h-28 w-full shrink-0 md:hidden" />
              </div>
            </div>
          </div>
        </main>
      ) : (
        <main className={`flex-1 flex justify-center p-4 md:p-10 relative z-10 rk-hide-scroll overscroll-none ${isDraggingCard ? 'overflow-hidden touch-none' : 'overflow-y-auto'}`}>
          <div className="w-full max-w-[800px] flex flex-col items-center justify-center min-h-full pb-12 md:pb-10 pt-12 md:pt-0">
            <div className="w-full max-w-[600px] md:max-w-[660px] flex flex-col items-center animate-in fade-in zoom-in-95">
              
              <div className="rk-flashcard-nav w-full flex items-center justify-between mb-4 px-2">
                <div className="flex-1 flex justify-start">
                  {currentIndex > 0 && (
                     <button onClick={handlePrevious} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                        <ArrowLeft size={14}/> <span className="hidden md:inline">Anterior</span>
                     </button>
                  )}
                </div>

                <div className="flex justify-center">
                  <NobVoiceTriggerButton
                    active={isNobVoiceOpen}
                    onClick={() => setIsNobVoiceOpen((prev) => !prev)}
                  />
                </div>
                
                <div className="flex-1 flex justify-end">
                  {(!isAnswered && currentIndex < items.length - 1) ? (
                     <button onClick={handleSkip} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                        <span className="hidden md:inline">Pular / Próxima</span><span className="md:hidden">Pular</span> <SkipForward size={14} className="md:hidden" />
                     </button>
                  ) : isAnswered ? (
                     <button onClick={handleNext} className={`text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${isLight ? 'text-orange-600 hover:text-orange-700' : 'text-orange-400 hover:text-orange-300'}`}>
                        {currentIndex < items.length - 1 ? 'Próxima' : 'Finalizar'} <ArrowRight size={14} />
                     </button>
                  ) : (
                     <button onClick={finishPhase} className={`text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${isLight ? 'text-orange-600 hover:text-orange-700' : 'text-orange-400 hover:text-orange-300'}`}>
                        Finalizar <CheckCircle2 size={14}/>
                     </button>
                  )}
                </div>
              </div>

              <div className="relative w-full h-[65vh] md:h-[600px] perspective-1000 mb-8 md:mb-10 touch-none select-none" style={{ touchAction: 'none' }}>
                 <div className={`w-full h-full relative cursor-pointer ${containerTransition} ${isDraggingCard ? 'z-50' : 'z-10'}`} style={{ transform: cardTransform, touchAction: 'none' }} onPointerDown={handleCardPointerDown} onPointerMove={handleCardPointerMove} onPointerUp={handleCardPointerUp} onPointerCancel={handleCardPointerUp}>
                    
                    <div className="absolute inset-0 z-50 pointer-events-none rounded-[2rem] overflow-hidden">
                       <div style={{ opacity: rightOpacity }} className="absolute top-8 left-8 border-4 border-green-500 text-green-500 font-black text-2xl md:text-3xl uppercase tracking-widest px-4 py-2 rounded-xl transform -rotate-12 bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(34,197,94,0.3)]">ACERTEI</div>
                       <div style={{ opacity: leftOpacity }} className="absolute top-8 right-8 border-4 border-red-500 text-red-500 font-black text-2xl md:text-3xl uppercase tracking-widest px-4 py-2 rounded-xl transform rotate-12 bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(239,68,68,0.3)]">ERREI</div>
                       <div style={{ opacity: (downOpacity > rightOpacity && downOpacity > leftOpacity) ? downOpacity : 0 }} className="absolute top-8 left-1/2 -translate-x-1/2 border-4 border-yellow-500 text-yellow-500 font-black text-xl md:text-2xl uppercase tracking-widest px-4 py-2 rounded-xl bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(234,179,8,0.3)]">DÚVIDA</div>
                    </div>

                    <div className={`w-full h-full relative transition-transform duration-700 transform-style-3d ${isFlipped ? 'rotate-y-180' : ''}`}>
                      
                      {/* FRENTE */}
                      <div className={`rk-flashcard-face absolute inset-0 rounded-[2rem] border flex flex-col items-center text-center backface-hidden group transition-all shadow-xl ${isFlipped ? 'pointer-events-none' : 'pointer-events-auto'} ${isLight ? 'bg-white border-borda hover:border-orange-500/50' : 'bg-[#19222c] border-white/5 hover:border-orange-500/30'}`}>
                         <span className={`absolute top-6 left-6 transition-colors pointer-events-none ${isLight ? 'text-orange-200 group-hover:text-orange-600' : 'text-orange-500/30 group-hover:text-orange-500'}`}><Zap size={28}/></span>
                         <div className={`absolute top-16 bottom-16 left-6 right-6 overflow-hidden flex ${isDraggingCard ? 'pointer-events-none' : 'pointer-events-auto'}`} style={{ touchAction: 'none' }}>
                             <div className="m-auto w-full py-2 pointer-events-none">
                               <div
  className="rk-fc-front flashcard-content text-xl md:text-2xl font-bold leading-relaxed whitespace-pre-wrap break-words transition-colors"
  dangerouslySetInnerHTML={{ __html: currentItem.content.front }}
/>
                             </div>
                         </div>
                         {!isFlipped && <span className={`absolute bottom-6 font-bold text-[10px] md:text-xs uppercase tracking-widest animate-pulse flex items-center gap-2 px-4 py-2 rounded-full border shadow-sm pointer-events-none transition-colors ${isLight ? 'text-opaco bg-fundo border-borda' : 'text-[#8197a4] bg-[#0f171e] border-white/5'}`}>Toque no centro para virar</span>}
                      </div>

                      {/* VERSO */}
                      <div className={`rk-flashcard-face absolute inset-0 rounded-[2rem] border shadow-2xl flex flex-col items-center text-center backface-hidden rotate-y-180 transition-colors ${!isFlipped ? 'pointer-events-none' : 'pointer-events-auto'} ${isLight ? 'bg-white border-orange-500/40 shadow-[0_20px_50px_rgba(234,88,12,0.1)]' : 'bg-[#19222c] border-orange-500/20'}`}>
                         <span className={`absolute top-6 right-6 pointer-events-none ${isLight ? 'text-emerald-500/50' : 'text-green-500/30'}`}><CheckCircle2 size={28}/></span>
                         <div className={`absolute top-16 bottom-16 left-6 right-6 overflow-hidden flex ${isDraggingCard ? 'pointer-events-none' : 'pointer-events-auto'}`} style={{ touchAction: 'none' }}>
                             <div className="m-auto w-full py-2 pointer-events-none">
                               <div
  className="rk-fc-back flashcard-content text-lg md:text-xl font-medium leading-relaxed whitespace-pre-wrap break-words transition-colors"
  dangerouslySetInnerHTML={{ __html: currentItem.content.back }}
/>
                             </div>
                         </div>
                         <span className={`absolute bottom-6 font-bold text-[10px] md:text-xs uppercase tracking-widest animate-pulse flex items-center gap-2 px-4 py-2 rounded-full border shadow-sm pointer-events-none transition-colors ${isLight ? 'text-opaco bg-fundo border-borda' : 'text-[#8197a4] bg-[#0f171e] border-white/5'}`}>Arraste para responder</span>
                      </div>

                    </div>
                 </div>
              </div>

              {isJumpBarOpen ? (
                <div className="hidden md:flex w-full">
                  <PlayerJumpBar
                    currentIndex={currentIndex}
                    totalItems={items.length}
                    itemLabel="item"
                    isLight={isLight}
                    accent="orange"
                    onJump={handleJumpTo}
                    onPrevious={handlePrevious}
                    onNext={() => handleJumpTo(currentIndex + 1)}
                    onClose={() => setIsJumpBarOpen(false)}
                  />
                </div>
              ) : (
                <div className={`w-full flex gap-2 md:gap-4 transition-all duration-500 ${isFlipped ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8 pointer-events-none'}`}>
                   <button onClick={(e) => { e.stopPropagation(); handleSubmitFlashcard('errou'); }} className={`flex-1 py-4 md:py-5 border rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer active:scale-95 ${isLight ? 'bg-white border-borda text-red-600 hover:bg-red-50 hover:border-red-500 hover:shadow-[0_10px_20px_rgba(220,38,38,0.15)]' : 'bg-[#19222c] hover:bg-red-500 border-white/5 hover:border-red-500 text-red-500 hover:text-white hover:shadow-[0_0_20px_rgba(239,68,68,0.4)]'}`}>Errei</button>
                   <button onClick={(e) => { e.stopPropagation(); handleSubmitFlashcard('duvida'); }} className={`flex-1 py-4 md:py-5 border rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer active:scale-95 ${isLight ? 'bg-white border-borda text-amber-600 hover:bg-amber-50 hover:border-amber-500 hover:shadow-[0_10px_20px_rgba(245,158,11,0.15)]' : 'bg-[#19222c] hover:bg-yellow-500 border-white/5 hover:border-yellow-500 text-yellow-500 hover:text-white hover:shadow-[0_0_20px_rgba(234,179,8,0.4)]'}`}>Dúvida</button>
                   <button onClick={(e) => { e.stopPropagation(); handleSubmitFlashcard('acertou'); }} className={`flex-1 py-4 md:py-5 border rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer active:scale-95 ${isLight ? 'bg-white border-borda text-emerald-600 hover:bg-emerald-50 hover:border-emerald-500 hover:shadow-[0_10px_20px_rgba(16,185,129,0.15)]' : 'bg-[#19222c] hover:bg-green-500 border-white/5 hover:border-green-500 text-green-500 hover:text-white hover:shadow-[0_0_20px_rgba(34,197,94,0.4)]'}`}>Acertei</button>
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      {/* BARRA INFERIOR FLUTUANTE MOBILE */}
      {(isQuestion || isJumpBarOpen) && (
        <div className={`rk-mobile-footer md:hidden absolute bottom-0 left-0 right-0 z-40 p-4 border-t shrink-0 flex justify-center pointer-events-none transition-colors ${isLight ? 'bg-white/90 backdrop-blur-xl border-borda' : 'bg-[#19222c]/90 backdrop-blur-xl border-white/5'}`}>
           <div className="w-full max-w-[800px] flex justify-center pointer-events-auto">
             {isJumpBarOpen ? (
                <PlayerJumpBar
                  currentIndex={currentIndex}
                  totalItems={items.length}
                  itemLabel="item"
                  isLight={isLight}
                  accent={isQuestion ? 'sky' : 'orange'}
                  onJump={handleJumpTo}
                  onPrevious={handlePrevious}
                  onNext={() => handleJumpTo(currentIndex + 1)}
                  onClose={() => setIsJumpBarOpen(false)}
                />
             ) : isAnswered ? (
                <button onClick={handleNext} className={`w-full py-3.5 text-white font-black rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer text-base shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>
                   {currentIndex < items.length - 1 ? 'Próxima Questão' : 'Finalizar Fase'} <ArrowRight size={20} />
                </button>
             ) : (
                <button onClick={handleSubmitQuestion} disabled={!selectedOption} className={`w-full py-3.5 text-white font-black rounded-xl transition-all disabled:opacity-30 disabled:shadow-none cursor-pointer flex justify-center items-center text-base shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>Confirmar Resposta</button>
             )}
           </div>
        </div>
      )}

      {/* TUTOR POR VOZ DO NOB (QUESTÃO E FLASHCARD AO VIVO) */}
      {nobLiveContext && !editingContext && (
        <NobVoiceTutor
          isOpen={isNobVoiceOpen}
          onClose={() => setIsNobVoiceOpen(false)}
          context={nobLiveContext}
          playerActions={{
            onSelectOption: (optId) => handleSelectOption(optId, true),
            onDeselectOption: () => {
              if (!isAnswered) setSelectedOption(null);
            },
            onToggleCrossOut: (optId, forceState) => toggleCrossOut(optId, undefined, forceState),
            onConfirmAnswer: (optId) => handleSubmitQuestion(optId),
            onFlipCard: () => {
              setIsFlipped((prev) => !prev);
              playPlayerSound('flip');
            },
            onReviewFlashcard: handleSubmitFlashcard,
            onNextItem: () => (isAnswered ? handleNext() : handleSkip()),
            onPreviousItem: handlePrevious,
            onToggleAttention: toggleAttention,
          }}
          onExplanationUpdated={handleNobExplanationUpdated}
        />
      )}

      {/* OVERLAY DE EDIÇÃO RÁPIDA */}
      {editingContext && (
        <div className="fixed inset-0 z-[120]">
          <StudioCreator
            isOverlay
            initialContext={editingContext}
            onExit={() => setEditingContext(null)}
            onSaved={handleQuickEditSaved}
          />
        </div>
      )}

      {/* MODAL DE CADERNOS */}
      {isNotebookModalOpen && (
        <div className="fixed inset-0 z-[1000] max-md:z-[90] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsNotebookModalOpen(false)} />
          <div className={`rk-modal-shell bg-superficie border-borda p-5 md:p-6 shadow-2xl z-10 w-full max-w-md md:rounded-[2rem] md:border max-md:rounded-t-3xl max-md:rounded-b-none max-md:pb-12 max-md:pt-5 max-md:border-t animate-in max-md:slide-in-from-bottom md:zoom-in-95 duration-200 transition-colors ${isLight ? 'bg-white' : 'bg-[#19222c]'}`}>
            <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-5 shrink-0" />
            <div className="flex justify-between items-center mb-4">
              <h3 className={`text-lg md:text-xl font-bold flex items-center gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}><FolderOpen size={20} /> Salvar em um Caderno</h3>
              <button onClick={() => setIsNotebookModalOpen(false)} className="text-opaco hover:text-texto transition cursor-pointer bg-hover p-1.5 rounded-full"><X size={20} /></button>
            </div>
            <div className="flex flex-col gap-2 max-h-[40vh] overflow-y-auto rk-hide-scroll pr-1 mb-4">
              {availableNotebooks.length === 0 ? (
                 <div className="text-center p-6 border border-dashed border-borda rounded-xl text-opaco text-sm">Nenhum caderno criado.</div>
              ) : (
                availableNotebooks.map(notebook => {
                  const isLinked = activeItemNotebooks.includes(notebook.id);
                  return (
                    <button key={notebook.id} onClick={() => toggleNotebookLink(notebook.id)} disabled={isLinkingNotebook} className={`flex items-center justify-between w-full p-3 md:p-4 rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${isLinked ? (isLight ? 'bg-purple-50 text-purple-700 border-purple-300' : 'bg-purple-500/10 text-purple-400 border-purple-500/50') : (isLight ? 'bg-fundo border-borda text-texto hover:bg-hover' : 'bg-superficie border-white/5 text-[#8197a4] hover:bg-white/5')}`}>
                      <span className="font-bold text-sm truncate">{notebook.name}</span>
                      <div className={`w-5 h-5 rounded flex items-center justify-center border ${isLinked ? (isLight ? 'bg-purple-600 border-purple-600 text-white' : 'bg-purple-500 border-purple-500 text-white') : 'bg-transparent border-opaco'}`}>{isLinked && <CheckCircle2 size={14} />}</div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}