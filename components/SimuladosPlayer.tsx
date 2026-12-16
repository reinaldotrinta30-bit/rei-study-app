'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle, Loader2, ArrowRight, SkipForward, SkipBack, Clock, BarChart, Target, Zap, HelpCircle, FileSearch, RotateCcw, ChevronLeft, ChevronRight, Scissors } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { calculateElo, calculateNextReview } from '../utils/algorithms';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import { useTelemetry } from '../hooks/useTelemetry';
import { usePlayerShortcuts } from '../hooks/usePlayerShortcuts';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { formatQuestionPrompt } from '../utils/formatQuestionPrompt';
import PlayerCompanionBanner from './PlayerCompanionBanner';
import { playPlayerSound } from '../utils/playerSkins';
import { parsePlayerContent } from '../utils/parsePlayerContent';
import PlayerThemePickerButton from './PlayerThemePickerButton';
import NobVoiceTutor, { NobVoiceTriggerButton, consumeNobVoiceBack } from './NobVoiceTutor';
import { NobTutorContext } from '../utils/nobQuestionTutor';
import { fetchQuestionAttemptStats, resolveContextHierarchyNames } from '../utils/nobTutorActions';

interface SimuladosPlayerProps {
  onExit: () => void;
  config?: any;
}

export default function SimuladosPlayer({ onExit, config }: SimuladosPlayerProps) {
  // LEITURA DO TEMA
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  const [items, setItems] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  // Estados de Controle Gerais
  const [responses, setResponses] = useState<Record<number, any>>({});
  const [startTime, setStartTime] = useState<number>(0);
  const [isFinished, setIsFinished] = useState(false);
  const [isMarkingPlanner, setIsMarkingPlanner] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisPage, setAnalysisPage] = useState(1);
  const [timeLeft, setTimeLeft] = useState<number | null>(null); // <--- NOVO ESTADO
  const [isFlipped, setIsFlipped] = useState(false);
  const ITEMS_PER_PAGE = 10;

  // === NOB TUTOR POR VOZ (EXCLUSIVO NA ANÁLISE PÓS-SIMULADO) ===
  const [nobReviewEntry, setNobReviewEntry] = useState<{ item: any; response: any } | null>(null);
  const [nobReviewMeta, setNobReviewMeta] = useState<{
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

  // === ESTADOS DA TESOURINHA (QUESTÕES) ===
  const [crossedOut, setCrossedOut] = useState<Record<string, boolean>>({});
  const [swipeOffsets, setSwipeOffsets] = useState<Record<string, number>>({});
  const [draggingOpt, setDraggingOpt] = useState<string | null>(null);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });

  // === ESTADOS DO SWIPE (FLASHCARDS) ===
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDraggingCard, setIsDraggingCard] = useState(false);
  const [mouseCardPos, setMouseCardPos] = useState({ x: 0, y: 0 });
  const SWIPE_THRESHOLD = 120;

  // Filtros de Extração
  const fItemIds = config?.itemIds;
  const fTimeLimit = config?.timeLimitMinutes; // <--- NOVA CAPTURA
  const fType = config?.folderType;
  const fId = config?.folderId;
  const fFileId = config?.fileId;
  const fTopicId = config?.topicId;
  const fDiscId = config?.disciplineId;
  
  const { trackResponse, resetTimer } = useTelemetry('simulation');

  // MÁGICA: FUNÇÃO DE SAÍDA SEGURA E DO ESCUDO PROTETOR
  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    if (onExit) onExit();
  }, [onExit]);

  // MÁGICA: FOTOGRAFIA INSTANTÂNEA DA SUBCAMADA DE ANÁLISE
  const isAnalyzingRef = useRef(isAnalyzing);
  useEffect(() => {
    isAnalyzingRef.current = isAnalyzing;
  }, [isAnalyzing]);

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

  // =========================================================================
  // MÁGICA: INTERCEPTA O GESTO DE VOLTAR DO ANDROID COM SUPORTE A SUBCAMADAS
  // =========================================================================
  useEffect(() => {
    // Ativa o escudo protetor do Dashboard
    document.body.classList.add('global-modal-open');

    const handleBackAction = () => {
      if (consumeNobVoiceBack()) return;
      // Se a tela de análise detalhada estiver aberta, fecha apenas ela!
      if (isAnalyzingRef.current) {
        setNobReviewEntry(null);
        setIsAnalyzing(false);
      } else {
        // Se estiver no placar ou no player normal, sai do Simulado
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
      // Limpeza brutal para não deixar rastros
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [handleSafeClose]);

  // === CIRURGIA 1: Carregamento do Simulado Misto (Offline) ===
  useEffect(() => {
    async function loadContent() {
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
        let qConditions: any[] = [Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard']))];
        let skipDefaultQuery = false;
        let finalMix: any[] = [];

        if (fType === 'daily_challenge') {
          skipDefaultQuery = true;
          let baseConditions = [Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard']))];
          
          if (fItemIds && fItemIds.length > 0 && fItemIds !== 'mix') {
             const idArray = typeof fItemIds === 'string' ? fItemIds.split(',') : fItemIds;
             baseConditions.push(Q.where('topic_id', Q.oneOf(idArray))); 
          }

          const allData = await database.get('questions').query(...baseConditions).fetch();
          
          const qAttempts = await database.get('question_attempts').query(Q.where('is_correct', false)).fetch();
          const errorCount: Record<string, number> = {};
          qAttempts.forEach((att: any) => { errorCount[att.itemId] = (errorCount[att.itemId] || 0) + 1; });

          const fReviews = await database.get('flashcard_reviews').query().fetch();
          const reviewMap = new Map(fReviews.map((r: any) => [r.itemId, r]));

          const allQuestions = allData.filter((i: any) => i.type === 'multiple_choice' || i.type === 'true_false');
          const sortedQuestions = allQuestions.sort((a: any, b: any) => {
             const errorsA = errorCount[a.id] || 0;
             const errorsB = errorCount[b.id] || 0;
             if (errorsA !== errorsB) return errorsB - errorsA; 
             return Math.random() - 0.5; 
          });
          const selectedQuestions = sortedQuestions.slice(0, 10);

          const allFlashcards = allData.filter((i: any) => i.type === 'flashcard');
          const sortedFlashcards = allFlashcards.sort((a: any, b: any) => {
             const revA = reviewMap.get(a.id);
             const revB = reviewMap.get(b.id);
             const scoreA = revA ? (revA.lapses * 2) + revA.difficulty : 0;
             const scoreB = revB ? (revB.lapses * 2) + revB.difficulty : 0;
             if (scoreA !== scoreB) return scoreB - scoreA;
             return Math.random() - 0.5;
          });
          const selectedFlashcards = sortedFlashcards.slice(0, 10);

          const attentionItems = allData.filter((i: any) => i.isAttention);
          const extraAttention = attentionItems.sort(() => Math.random() - 0.5).slice(0, 5);

          const baseMix = [...selectedQuestions, ...selectedFlashcards].filter(
            item => !extraAttention.some((extra: any) => extra.id === item.id)
          ).sort(() => Math.random() - 0.5);

          // APLICAÇÃO DO TRADUTOR NA HORA DA EXTRAÇÃO DA FILA MISTA
          finalMix = [...baseMix, ...extraAttention].map((q: any) => ({
            id: q.id, type: q.type, 
            content: parseContent(q.content), 
            is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId
          }));

          setItems(finalMix);
          setStartTime(Date.now());
          setIsLoading(false);
          return; 
        }
        else if (fType === 'custom_list' && typeof fId === 'string') {
          const idArray = fId.split(',');
          qConditions.push(Q.where('id', Q.oneOf(idArray)));
        }
        else if (fItemIds && fItemIds.length > 0) {
          const idArray = typeof fItemIds === 'string' ? fItemIds.split(',') : fItemIds;
          qConditions.push(Q.where('id', Q.oneOf(idArray)));
        } else if (fType === 'file' || fType === 'question' || fFileId) {
          qConditions.push(Q.where('id', fFileId || fId));
        } else if (fType === 'topic' || fTopicId) {
          qConditions.push(Q.where('topic_id', fTopicId || fId));
        } else if (fType === 'discipline' || fDiscId) {
          qConditions.push(Q.where('discipline_id', fDiscId || fId));
        } else if (fType === 'track') {
          const d = await database.get('disciplines').query(Q.where('track_id', fId)).fetch();
          const dIds = d.map((x: any) => x.id);
          if (dIds.length > 0) qConditions.push(Q.where('discipline_id', Q.oneOf(dIds)));
          else qConditions.push(Q.where('id', '00000000-0000-0000-0000-000000000000'));
        }

        if (!skipDefaultQuery) {
          const data = await database.get('questions').query(...qConditions).fetch();
          
          // APLICAÇÃO DO TRADUTOR NA HORA DA EXTRAÇÃO DA FILA NORMAL
          let finalData = data.map((q: any) => ({
             id: q.id, type: q.type, 
             content: parseContent(q.content), 
             is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId
          }));
          
          if (fType === 'custom_list' && typeof fId === 'string') {
            const idArray = fId.split(',');
            finalData = [...finalData].sort((a, b) => idArray.indexOf(a.id) - idArray.indexOf(b.id));
          } else if (fItemIds && fItemIds.length > 0) {
            finalData = finalData.sort(() => Math.random() - 0.5);
          }
          setItems(finalData);
          setStartTime(Date.now());
          if (fTimeLimit) setTimeLeft(fTimeLimit * 60); // <--- INJETA OS SEGUNDOS AQUI
        }
      } catch (err) { console.error(err); }
      setIsLoading(false);
    }
    loadContent();
  }, [fType, fId, fFileId, fTopicId, fDiscId, fItemIds]);

  const currentItem = items[currentIndex];
  const progress = items.length > 0 ? ((currentIndex + 1) / items.length) * 100 : 0;
  const isQuestion = currentItem?.type === 'multiple_choice' || currentItem?.type === 'true_false';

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
    } catch (err) { console.error("Erro ao atualizar status de atenção local:", err); }
  };

  const qItems = items.filter(i => i.type !== 'flashcard');
  const fItems = items.filter(i => i.type === 'flashcard');
  const qResponses = Object.values(responses).filter(r => r.itemType !== 'flashcard');
  const fResponses = Object.values(responses).filter(r => r.itemType === 'flashcard');

  const qCorrect = qResponses.filter(r => r.isCorrect).length;
  const qWrong = qResponses.filter(r => !r.isCorrect).length;
  const qSkipped = qItems.length - (qCorrect + qWrong);
  const qAccuracy = (qCorrect + qWrong) > 0 ? Math.round((qCorrect / (qCorrect + qWrong)) * 100) : 0;

  const fAcertou = fResponses.filter(r => r.status === 'acertou').length;
  const fDuvida = fResponses.filter(r => r.status === 'duvida').length;
  const fErrou = fResponses.filter(r => r.status === 'errou').length;
  const fSkipped = fItems.length - (fAcertou + fDuvida + fErrou);

  // ==========================================================================
  // LÓGICA DA TESOURINHA (QUESTÕES)
  // ==========================================================================
  const toggleCrossOut = (optId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const willCrossOut = !crossedOut[optId];
    setCrossedOut(prev => ({ ...prev, [optId]: willCrossOut }));
    if (willCrossOut && responses[currentIndex]?.option === optId) {
      setResponses(prev => {
        const next = { ...prev };
        delete next[currentIndex];
        return next;
      });
    }
  };

  const handleOptTouchStart = (e: React.TouchEvent, optId: string) => {
    setDraggingOpt(optId);
    setStartPos({ x: e.touches[0].clientX, y: e.touches[0].clientY });
  };

  const handleOptTouchMove = (e: React.TouchEvent, optId: string) => {
    if (draggingOpt !== optId) return;
    const dx = e.touches[0].clientX - startPos.x;
    const dy = e.touches[0].clientY - startPos.y;

    if (Math.abs(dy) > Math.abs(dx) && (swipeOffsets[optId] || 0) < 10) {
       setDraggingOpt(null);
       return;
    }
    if (dx > 0) setSwipeOffsets(prev => ({ ...prev, [optId]: Math.min(dx, 80) }));
  };

  const handleOptTouchEnd = (optId: string) => {
    if (draggingOpt !== optId) return;
    const dx = swipeOffsets[optId] || 0;
    if (dx > 50) toggleCrossOut(optId);
    setSwipeOffsets(prev => ({ ...prev, [optId]: 0 }));
    setDraggingOpt(null);
  };

  const handleSelectOption = (optId: string, allowUncross = false) => {
    if (crossedOut[optId]) {
      if (!allowUncross) return;
      setCrossedOut(prev => ({ ...prev, [optId]: false }));
    }
    const isAnsCorrect = optId === currentItem.content.correct_answer[0];
    
    // No simulado, ao clicar na opção, disparamos o tempo gasto até ali
    if (!responses[currentIndex]) {
      trackResponse('geral', 'geral', isAnsCorrect);
    }
    
    setResponses(prev => ({ ...prev, [currentIndex]: { itemType: 'question', option: optId, isCorrect: isAnsCorrect } }));
    playPlayerSound('select');
  };

  // === CIRURGIA TIMER: Cronômetro Regressivo ===
  useEffect(() => {
    if (timeLeft === null || isFinished || isAnalyzing || isLoading) return;
    const timerId = setInterval(() => setTimeLeft(prev => (prev && prev > 0 ? prev - 1 : 0)), 1000);
    return () => clearInterval(timerId);
  }, [timeLeft, isFinished, isAnalyzing, isLoading]);

  // Guilhotina: Encerra compulsoriamente se o tempo zerar
  useEffect(() => {
    if (timeLeft === 0 && !isFinished) finishSession();
  }, [timeLeft, isFinished]);

  const formatCountdown = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // ==========================================================================
  // LÓGICA DE SWIPE (FLASHCARDS)
  // ==========================================================================
  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setMouseCardPos({ x: e.clientX, y: e.clientY });
    setIsDraggingCard(true);
    setDragOffset({ x: 0, y: 0 });
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCard) return;
    const dx = e.clientX - mouseCardPos.x;
    const dy = e.clientY - mouseCardPos.y;
    setDragOffset({ x: dx, y: dy });
  };

  const handleCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingCard) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDraggingCard(false);

    const dx = dragOffset.x;
    const dy = dragOffset.y;

    // Prevenção de cliques acidentais
    if (Math.abs(dx) < 5 && Math.abs(dy) < 5) {
      setDragOffset({ x: 0, y: 0 });
      return;
    }

    const SWIPE_THRESHOLD = 100; // Reduzido para ficar mais rápido no mobile
    const isVertical = Math.abs(dy) > Math.abs(dx); // Verifica se o movimento foi mais vertical do que horizontal
    
    // Motor Direcional Exclusivo Tinder-Like
    if (isVertical) {
       if (Math.abs(dy) > SWIPE_THRESHOLD) handleReviewFlashcard('duvida');
       else setDragOffset({ x: 0, y: 0 });
    } else {
       if (dx > SWIPE_THRESHOLD) handleReviewFlashcard('acertou');
       else if (dx < -SWIPE_THRESHOLD) handleReviewFlashcard('errou');
       else setDragOffset({ x: 0, y: 0 });
    }
  };

  const rightOpacity = Math.min(Math.max(dragOffset.x / 100, 0), 1);
  const leftOpacity = Math.min(Math.max(-dragOffset.x / 100, 0), 1);
  const downOpacity = Math.min(Math.max(Math.abs(dragOffset.y) / 100, 0), 1); // Cima ou Baixo ativam Dúvida
  const cardTransform = `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotateZ(${dragOffset.x * 0.05}deg)`;
  const containerTransition = isDraggingCard ? '' : 'transition-transform duration-300 ease-out';

  const handleReviewFlashcard = (status: 'acertou' | 'errou' | 'duvida') => {
    setResponses(prev => ({ ...prev, [currentIndex]: { itemType: 'flashcard', status: status } }));
    
    // Dispara a telemetria silenciosa
    const isCorrect = status === 'acertou';
    trackResponse('geral', 'geral', isCorrect);
    playPlayerSound('flip');
    
    handleNext();
  };

  // === CIRURGIA 3: Concluir Simulado Misto (Offline) ===
  const finishSession = async () => {
    setIsFinished(true);
    setIsMarkingPlanner(true); 

    try {
      const answeredIndexes = Object.keys(responses).map(Number);
      if (answeredIndexes.length === 0) { setIsMarkingPlanner(false); return; }

      await database.write(async () => {
        const uDataArray = await database.get('user_stats').query().fetch();
        let uRecord = uDataArray.length > 0 ? uDataArray[0] : null;
        if (!uRecord) { 
          uRecord = await database.get('user_stats').create((u: any) => { 
            u._raw.id = 'bc881719-36c0-461a-ba94-111ae3a8b43a';
            u.globalElo = 1000; 
          }); 
        }

        let currentUserElo = (uRecord as any).globalElo || 1000;
        let totalQ = (uRecord as any).totalQuestionsAnswered || 0;
        let totalF = (uRecord as any).totalFlashcardsReviewed || 0;
        const uniqueTopics = new Set<string>();

        for (const idx of answeredIndexes) {
          const response = responses[idx];
          const item = items[idx];
          if (item.topic_id) uniqueTopics.add(item.topic_id);

          if (response.itemType === 'question') {
             const qRecord = await database.get('questions').find(item.id);
             const qElo = (qRecord as any).eloRating || 1000;
             const { newUserElo, newQuestionElo } = calculateElo(currentUserElo, qElo, response.isCorrect);
             
             currentUserElo = newUserElo;
             totalQ += 1;

             await qRecord.update((r: any) => { r.eloRating = newQuestionElo; });
             await database.get('question_attempts').create((a: any) => {
               a.itemId = item.id; a.isCorrect = response.isCorrect; a.timeSpentMs = 0;
             });
          } 
          else if (response.itemType === 'flashcard') {
             const reviewsArray = await database.get('flashcard_reviews').query(Q.where('item_id', item.id)).fetch();
             let reviewRecord = reviewsArray.length > 0 ? reviewsArray[0] : null;
             
             const { newStability, newDifficulty, nextReview } = calculateNextReview(
               response.status, (reviewRecord as any)?.stability || 0, (reviewRecord as any)?.difficulty || 0, (reviewRecord as any)?.reps || 0
             );
             
             if (reviewRecord) {
                await reviewRecord.update((r: any) => {
                  r.difficulty = newDifficulty; r.stability = newStability;
                  r.reps = (r.reps || 0) + 1; r.lapses = response.status === 'errou' ? (r.lapses || 0) + 1 : (r.lapses || 0);
                  r.lastReview = Date.now(); r.nextReview = new Date(nextReview).getTime();
                });
             } else {
                await database.get('flashcard_reviews').create((r: any) => {
                  r.itemId = item.id; r.difficulty = newDifficulty; r.stability = newStability;
                  r.reps = 1; r.lapses = response.status === 'errou' ? 1 : 0;
                  r.lastReview = Date.now(); r.nextReview = new Date(nextReview).getTime();
                });
             }
             totalF += 1;
          }
        }

        await uRecord.update((u: any) => {
           u.globalElo = currentUserElo; u.totalQuestionsAnswered = totalQ; u.totalFlashcardsReviewed = totalF;
        });

        const topicsArray = Array.from(uniqueTopics);
        if (topicsArray.length > 0) {
          const now = new Date();
          now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
          const todayStr = now.toISOString().split('T')[0];

          const tasksToComplete = await database.get('planner_tasks').query(
             Q.where('scheduled_date', todayStr), Q.where('is_completed', false), Q.where('topic_id', Q.oneOf(topicsArray))
          ).fetch();
          for (const task of tasksToComplete) await task.update((t: any) => { t.isCompleted = true; });
        }
      });
    } catch (err) { console.error("Erro no fechamento do simulado offline:", err); } 
    finally { setIsMarkingPlanner(false); }
  };

  const handleNext = () => {
    setCrossedOut({});
    setDragOffset({ x: 0, y: 0 });
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
      resetTimer(); // Prepara cronômetro para a nova questão
    }
    else finishSession();
  };

  const handlePrevious = () => { 
    if (currentIndex > 0) {
      setCrossedOut({});
      setDragOffset({ x: 0, y: 0 });
      setCurrentIndex(prev => prev - 1); 
      resetTimer(); // Prepara cronômetro para a questão anterior
    }
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setResponses({});
    setCrossedOut({});
    setDragOffset({ x: 0, y: 0 });
    setIsFinished(false);
    setIsAnalyzing(false);
    setAnalysisPage(1);
    setStartTime(Date.now());
  };

  usePlayerShortcuts({
    enabled: !isLoading && !isFinished && !isAnalyzing && !!currentItem,
    mode: isQuestion ? 'question' : 'flashcard',
    onPrevious: handlePrevious,
    onNext: () => {
      if (currentIndex < items.length - 1) handleNext();
    },
    onToggleAttention: toggleAttention,
    availableOptionIds: (currentItem?.content?.options || []).map((o: any) => o.id),
    selectedOption: responses[currentIndex]?.option || null,
    isAnswered: false,
    onSelectOption: (optId) => handleSelectOption(optId, true),
    onConfirmAnswer: () => {
      if (currentIndex < items.length - 1) handleNext();
      else finishSession();
    },
    onCrossOutSelected: () => {
      const currentOpt = responses[currentIndex]?.option;
      if (currentOpt) toggleCrossOut(currentOpt);
    },
    onReviewFlashcard: handleReviewFlashcard,
  });

  useEffect(() => {
    if (!isAnalyzing) setNobReviewEntry(null);
  }, [isAnalyzing, analysisPage]);

  useEffect(() => {
    if (!nobReviewEntry?.item?.id) return;
    let cancelled = false;

    const item = nobReviewEntry.item;
    const isQ = item.type !== 'flashcard';

    Promise.all([
      resolveContextHierarchyNames({
        disciplineId: item.discipline_id,
        topicId: item.topic_id,
      }),
      isQ ? fetchQuestionAttemptStats(item.id) : Promise.resolve({ previousAttemptsCount: 0, previousErrorsCount: 0 }),
    ]).then(([names, stats]) => {
      if (cancelled) return;
      setNobReviewMeta({
        disciplineName: names.disciplineName,
        topicName: names.topicName,
        previousAttemptsCount: stats.previousAttemptsCount,
        previousErrorsCount: stats.previousErrorsCount,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [nobReviewEntry?.item?.id, nobReviewEntry?.item?.discipline_id, nobReviewEntry?.item?.topic_id, nobReviewEntry?.item?.type]);

  const nobReviewContext = useMemo<NobTutorContext | null>(() => {
    if (!isAnalyzing || !nobReviewEntry?.item) return null;
    const item = nobReviewEntry.item;
    const resp = nobReviewEntry.response;
    const isFlash = item.type === 'flashcard';

    if (isFlash) {
      return {
        itemId: item.id,
        itemKind: 'flashcard',
        sourcePlayer: 'simulado_review',
        disciplineId: item.discipline_id ?? null,
        disciplineName: nobReviewMeta.disciplineName,
        topicId: item.topic_id ?? null,
        topicName: nobReviewMeta.topicName,
        front: item.content?.front || '',
        back: item.content?.back || '',
        isAnswered: true,
        isCardFlipped: true,
      };
    }

    return {
      itemId: item.id,
      itemKind: item.type === 'true_false' ? 'true_false' : 'multiple_choice',
      sourcePlayer: 'simulado_review',
      disciplineId: item.discipline_id ?? null,
      disciplineName: nobReviewMeta.disciplineName,
      topicId: item.topic_id ?? null,
      topicName: nobReviewMeta.topicName,
      prompt: item.content?.prompt || '',
      options: item.content?.options || [],
      correctAnswer: item.content?.correct_answer || [],
      explanation: item.content?.explanation || '',
      isAnswered: true,
      selectedAnswer: resp?.option ?? null,
      wasCorrect: typeof resp?.isCorrect === 'boolean' ? resp.isCorrect : null,
      previousAttemptsCount: nobReviewMeta.previousAttemptsCount,
      previousErrorsCount: nobReviewMeta.previousErrorsCount,
    };
  }, [isAnalyzing, nobReviewEntry, nobReviewMeta]);

  const handleNobReviewExplanationUpdated = useCallback((updatedExplanationHtml: string, itemId: string) => {
    const formatted = parsePlayerContent({ explanation: updatedExplanationHtml }, false).explanation || updatedExplanationHtml;
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, content: { ...item.content, explanation: formatted } }
          : item
      )
    );
    setNobReviewEntry((prev) =>
      prev && prev.item.id === itemId
        ? { ...prev, item: { ...prev.item, content: { ...prev.item.content, explanation: formatted } } }
        : prev
    );
  }, []);

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  if (isLoading) return <div className={`h-screen w-screen flex items-center justify-center transition-colors ${isLight ? 'bg-fundo text-purple-600' : 'bg-[#0f171e] text-purple-500'}`}><Loader2 size={48} className="animate-spin" /></div>;

  if (items.length === 0) {
    return (
      <div className={`h-screen w-screen flex flex-col items-center justify-center p-6 text-center transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 transition-colors ${isLight ? 'bg-white border border-borda shadow-sm' : 'bg-[#19222c]'}`}><AlertCircle size={40} className="text-opaco" /></div>
        <h2 className="text-2xl font-bold mb-2 transition-colors">Nenhum conteúdo configurado</h2>
        <button onClick={handleSafeClose} className={`px-6 py-3 font-bold rounded-xl mt-6 cursor-pointer shadow-sm transition-colors text-white ${isLight ? 'bg-purple-600 hover:bg-purple-700' : 'bg-[#19222c] border border-white/10 hover:bg-white/5'}`}>Voltar ao Painel</button>
      </div>
    );
  }

  // ==========================================================================
  // TELA DE ANÁLISE PÓS-SIMULADO (REVISÃO PAGINADA)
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

    const renderPagination = () => {
      if (totalPages <= 1) return null;
      return (
        <div className={`rk-an-pagination flex flex-wrap items-center justify-between border p-3 md:p-4 rounded-2xl gap-3 md:gap-4 shrink-0 shadow-sm transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
           <button
             type="button"
             onClick={() => { setAnalysisPage(p => Math.max(1, p - 1)); document.getElementById('analysis-scroll-area')?.scrollTo({ top: 0, behavior: 'smooth' }); }}
             disabled={analysisPage === 1}
             className={`rk-an-page-nav p-2.5 md:p-3 rounded-xl disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-all ${isLight ? 'bg-fundo hover:bg-hover text-texto' : 'bg-white/5 hover:bg-white/10 text-white'}`}
           >
             <ChevronLeft size={18}/>
           </button>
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
           <button
             type="button"
             onClick={() => { setAnalysisPage(p => Math.min(totalPages, p + 1)); document.getElementById('analysis-scroll-area')?.scrollTo({ top: 0, behavior: 'smooth' }); }}
             disabled={analysisPage === totalPages}
             className={`rk-an-page-nav p-2.5 md:p-3 rounded-xl disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-all ${isLight ? 'bg-fundo hover:bg-hover text-texto' : 'bg-white/5 hover:bg-white/10 text-white'}`}
           >
             <ChevronRight size={18}/>
           </button>
        </div>
      );
    };

    return (
      <div className={`rk-player-root h-[100dvh] w-screen flex flex-col font-sans overflow-hidden relative transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <style dangerouslySetInnerHTML={{__html: `
          .hide-scrollbar::-webkit-scrollbar { display: none; } 
          .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; } 
          main img { max-width: 100%; height: auto; border-radius: 8px; margin: 0.25rem auto; display: block; border: 1px solid rgba(150, 150, 150, 0.2); box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
          .math-display { overflow-x: auto; overflow-y: hidden; padding-block: 0.5rem; max-width: 100%; }
          .question-content ul, .question-explanation ul, .flashcard-content ul { list-style-type: disc !important; padding-left: 1.5rem !important; }
          .question-content ol, .question-explanation ol, .flashcard-content ol { list-style-type: decimal !important; padding-left: 1.5rem !important; }
          .question-content p, .question-explanation p, .flashcard-content p { margin-bottom: 0.75rem; }
          .question-content p:last-child, .question-explanation p:last-child, .flashcard-content p:last-child { margin-bottom: 0; }
          .question-content img, .question-explanation img, .flashcard-content img { margin: 1.5rem auto !important; }
        `}} />
        
        <header className={`rk-player-header grid grid-cols-3 items-center p-4 md:p-6 border-b z-20 shrink-0 transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
          <div className="flex justify-start">
            <button type="button" onClick={() => setIsAnalyzing(false)} className="rk-res-back-btn flex items-center gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold">
              <ArrowLeft size={20} /> <span className="hidden md:inline">Voltar ao Resumo</span>
            </button>
          </div>
          <div className="flex justify-center">
            <span className="rk-res-header-title font-black tracking-wider flex items-center gap-2 transition-colors text-texto text-sm md:text-base whitespace-nowrap">
              <FileSearch className={isLight ? 'text-purple-600' : 'text-purple-500'} size={20} /> 
              <span className="hidden md:inline">ANÁLISE DE ERROS E DÚVIDAS</span>
              <span className="md:hidden">ANÁLISE</span>
            </span>
          </div>
          <div className="flex justify-end"></div>
        </header>

        <main id="analysis-scroll-area" className="flex-1 overflow-y-auto p-4 md:p-10 rk-hide-scroll flex flex-col items-center scroll-smooth">
          <div className="w-full max-w-[800px] flex flex-col gap-6 md:gap-8 pb-20 animate-in fade-in slide-in-from-bottom-4 my-auto">
            
            <div className={`rk-an-banner p-5 md:p-6 rounded-2xl flex items-start gap-3 md:gap-4 transition-colors border ${isLight ? 'bg-purple-50 border-purple-200' : 'bg-purple-500/10 border-purple-500/30'}`}>
               <FileSearch size={30} className={`rk-an-banner-icon shrink-0 transition-colors hidden md:block ${isLight ? 'text-purple-600' : 'text-purple-400'}`} />
               <div>
                 <h2 className={`rk-an-banner-title text-lg md:text-xl font-black mb-1 transition-colors ${isLight ? 'text-purple-900' : 'text-white'}`}>Gabarito e Comentários</h2>
                 <p className={`rk-an-banner-sub text-xs md:text-sm transition-colors ${isLight ? 'text-purple-700' : 'text-purple-300/80'}`}>Mostrando os itens que requerem revisão ({allReviewItems.length} no total).</p>
               </div>
            </div>

            {renderPagination()}

            {allReviewItems.length === 0 ? (
              <div className={`rk-card rk-res-card rounded-[2rem] border p-12 text-center font-black text-lg md:text-xl text-texto transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
                Você acertou tudo! Parabéns.
              </div>
            ) : (
              currentReviewItems.map(({ item, index, response }) => {
                const isQ = item.type !== 'flashcard';
                const statusKey = !response ? 'skipped' : response.status === 'duvida' ? 'doubt' : 'wrong';
                return (
                  <div key={item.id} className={`rk-card rk-an-item-card rounded-[2rem] border overflow-hidden transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5 shadow-lg'}`}>
                    <div className={`rk-an-item-head p-4 md:p-6 border-b flex justify-between items-center gap-2 transition-colors ${isLight ? 'bg-fundo/50 border-borda' : 'bg-[#0f171e]/50 border-white/5'}`}>
                       <span className={`rk-an-item-tag px-2.5 md:px-3 py-1 rounded-lg font-bold text-[10px] md:text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-sm ${isQ ? (isLight ? 'bg-sky-50 text-sky-700 border border-sky-100' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : (isLight ? 'bg-orange-50 text-orange-700 border border-orange-100' : 'bg-orange-500/10 text-orange-500')}`}>
                         {isQ ? <Target size={12} className="md:w-[14px] md:h-[14px]"/> : <Zap size={12} className="md:w-[14px] md:h-[14px]"/>} 
                         <span className="hidden md:inline">Item Original</span> {index + 1}
                       </span>
                       <div className="flex items-center gap-2">
                         <NobVoiceTriggerButton
                           compact
                           active={nobReviewEntry?.item?.id === item.id}
                           onClick={() =>
                             setNobReviewEntry((prev) =>
                               prev?.item?.id === item.id ? null : { item, response }
                             )
                           }
                         />
                         <span data-status={statusKey} className={`rk-an-status-pill font-bold text-[10px] md:text-xs uppercase px-2.5 md:px-3 py-1 rounded-full border transition-colors shadow-sm ${statusKey === 'skipped' ? (isLight ? 'bg-fundo text-opaco border-borda' : 'bg-white/5 text-[#8197a4] border-white/10') : statusKey === 'doubt' ? (isLight ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20') : (isLight ? 'bg-red-50 text-red-600 border-red-200' : 'bg-red-500/10 text-red-500 border-red-500/20')}`}>
                           {statusKey === 'skipped' ? 'Não Respondida' : statusKey === 'doubt' ? 'Dúvida' : 'Errou'}
                         </span>
                       </div>
                    </div>

                    <div className="p-5 md:p-8">
                       {isQ ? (
                         <div className="flex flex-col gap-5 md:gap-6">
                            <div className="text-[15px] md:text-[17px] font-normal leading-[1.75] tracking-[0.01em] break-words question-content transition-colors" dangerouslySetInnerHTML={{ __html: item.content.prompt }} />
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
                                      <div data-state={optState} className={`rk-an-opt-badge w-6 h-6 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs md:text-sm border mt-0.5 md:mt-0 transition-colors ${isCorrect ? (isLight ? 'bg-emerald-500 border-emerald-500 text-white' : 'bg-green-500 border-green-500 text-white') : isSelected && !isCorrect ? (isLight ? 'bg-red-500 border-red-500 text-white' : 'bg-red-500 border-red-500 text-white') : (isLight ? 'bg-white border-borda text-opaco shadow-sm' : 'border-white/10 text-[#8197a4]')}`}>
                                        {isCorrect ? <CheckCircle2 size={14} className="md:w-4 md:h-4"/> : isSelected && !isCorrect ? <XCircle size={14} className="md:w-4 md:h-4"/> : opt.id}
                                      </div>
                                      <div className="flex-1 min-w-0 flex items-center min-h-[24px] md:min-h-[32px]">
                                        <span className={`question-option-text text-sm md:text-base leading-relaxed block break-words transition-colors ${isCorrect ? (isLight ? 'text-emerald-700 font-bold' : 'text-green-400 font-medium') : isSelected && !isCorrect ? (isLight ? 'text-red-700' : 'text-red-400') : (isLight ? 'text-texto' : 'text-[#8197a4]')}`} dangerouslySetInnerHTML={{ __html: opt.text }} />
                                      </div>
                                   </div>
                                 );
                               })}
                            </div>
                            {item.content.explanation && (
                              <div className={`rk-an-exp-box mt-2 md:mt-4 p-5 md:p-6 rounded-2xl border transition-colors ${isLight ? 'bg-fundo border-borda shadow-inner' : 'bg-[#0f171e] border-white/5'}`}>
                                <h4 className={`rk-st-kicker text-[11px] md:text-sm font-bold uppercase tracking-wider mb-3 md:mb-4 flex items-center gap-1.5 md:gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-[#8197a4]'}`}><Target size={14} className="md:w-4 md:h-4"/> Comentário da Questão</h4>
                                <div className="text-xs md:text-sm leading-relaxed break-words question-explanation transition-colors" dangerouslySetInnerHTML={{ __html: item.content.explanation }} />
                              </div>
                            )}
                         </div>
                       ) : (
                         <div className="flex flex-col gap-4 md:gap-6">
                            <div className={`rk-an-fc-front p-5 md:p-6 rounded-2xl border text-center transition-colors shadow-sm ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                              <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-2 md:mb-3 block transition-colors">Frente (Pergunta)</span>
                              <div className="text-base md:text-lg font-bold leading-relaxed break-words flashcard-content transition-colors" dangerouslySetInnerHTML={{ __html: item.content.front }} />
                            </div>
                            <div className={`rk-an-fc-back p-5 md:p-6 rounded-2xl border text-center relative overflow-hidden transition-colors shadow-sm ${isLight ? 'bg-orange-50 border-orange-200' : 'bg-orange-500/5 border-orange-500/20'}`}>
                              <span className={`text-[10px] font-bold uppercase tracking-widest mb-2 md:mb-3 block transition-colors ${isLight ? 'text-orange-700' : 'text-orange-500'}`}>Verso (Resposta Oculta)</span>
                              <div className="text-base md:text-lg font-medium leading-relaxed break-words flashcard-content transition-colors" dangerouslySetInnerHTML={{ __html: item.content.back }} />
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

        {nobReviewContext && (
          <NobVoiceTutor
            key={nobReviewContext.itemId}
            isOpen={true}
            onClose={() => setNobReviewEntry(null)}
            context={nobReviewContext}
            onExplanationUpdated={handleNobReviewExplanationUpdated}
          />
        )}
      </div>
    );
  }

  // ==========================================================================
  // TELA 2: RESULTADOS GERAIS (PLACAR PREMIUM)
  // ==========================================================================
  if (isFinished && !isAnalyzing) {
    const timeSpent = Date.now() - startTime;

    return (
      <div className={`rk-player-root h-[100dvh] w-screen flex flex-col font-sans overflow-hidden relative transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <style dangerouslySetInnerHTML={{__html: `.hide-scrollbar::-webkit-scrollbar { display: none; } .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }`}} />
        
        <header className={`rk-player-header grid grid-cols-3 items-center p-4 md:p-6 border-b z-20 shrink-0 transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
          <div className="flex justify-start">
            <button type="button" onClick={handleSafeClose} className="rk-res-back-btn flex items-center gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold">
              <ArrowLeft size={20} /> <span className="hidden md:inline">Abandonar Simulado</span>
            </button>
          </div>
          <div className="flex justify-center">
            <span className="rk-res-header-title font-black tracking-wider flex items-center gap-2 transition-colors text-texto text-sm md:text-base whitespace-nowrap">
              {isMarkingPlanner ? <Loader2 size={16} className={`animate-spin ${isLight ? 'text-purple-600' : 'text-purple-500'}`} /> : <BarChart className={isLight ? 'text-purple-600' : 'text-purple-500'} size={20} />} 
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
                  <p className="text-opaco text-xs md:text-sm transition-colors">Resumo do seu desempenho na extração mista.</p>
                  {!isMarkingPlanner && <p className={`rk-res-status-badge font-bold text-[10px] md:text-xs mt-2.5 uppercase tracking-widest inline-block px-3 py-1 rounded-lg transition-colors ${isLight ? 'text-emerald-700 bg-emerald-100' : 'text-green-500 bg-green-500/10'}`}>Desempenho e Agenda Salvos!</p>}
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
                        <span className="text-4xl md:text-5xl font-black tabular-nums transition-colors text-texto">{qAccuracy}%</span>
                        <span className="text-opaco text-[10px] md:text-sm font-bold uppercase tracking-wider mb-1 transition-colors">Aproveitamento</span>
                     </div>

                     <div className="flex gap-2 md:gap-3 mt-auto">
                        <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                           <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-emerald-600' : 'text-green-500'}`}>{qCorrect}</span>
                           <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Acertos</span>
                        </div>
                        <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                           <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-red-600' : 'text-red-500'}`}>{qWrong}</span>
                           <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Erros</span>
                        </div>
                        <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                           <span className="text-xl md:text-2xl font-black tabular-nums text-opaco transition-colors">{qSkipped}</span>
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
                             <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-emerald-600' : 'text-green-500'}`}>{fAcertou}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Acertei</span>
                          </div>
                          <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                             <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-amber-500' : 'text-yellow-500'}`}>{fDuvida}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Dúvida</span>
                          </div>
                       </div>
                       <div className="flex gap-2 md:gap-3">
                          <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                             <span className={`text-xl md:text-2xl font-black tabular-nums transition-colors ${isLight ? 'text-red-600' : 'text-red-500'}`}>{fErrou}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Errei</span>
                          </div>
                          <div className={`rk-res-kpi flex-1 rounded-2xl p-3 md:p-4 border flex flex-col items-center transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                             <span className="text-xl md:text-2xl font-black tabular-nums text-opaco transition-colors">{fSkipped}</span>
                             <span className="text-[9px] md:text-[10px] uppercase font-bold text-opaco tracking-widest mt-1 transition-colors">Branco</span>
                          </div>
                       </div>
                     </div>
                  </div>
                )}
             </div>

             <div className={`rk-card rk-res-card rounded-[2rem] border p-4 md:p-6 flex flex-col md:flex-row items-center gap-3 md:gap-4 shadow-xl mt-2 transition-colors ${isLight ? 'bg-superficie border-borda' : 'bg-[#19222c] border-white/5'}`}>
                <button type="button" onClick={handleRestart} className={`rk-res-btn-sec w-full md:w-auto py-3.5 px-6 border font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 text-sm shadow-sm ${isLight ? 'bg-white text-opaco border-borda hover:bg-hover hover:text-texto' : 'bg-[#0f171e] text-[#8197a4] hover:text-white border-white/5 hover:bg-white/5'}`}>
                  <RotateCcw size={16}/> Refazer
                </button>
                
                <button type="button" onClick={() => setIsAnalyzing(true)} className={`rk-res-btn-sec flex-1 w-full py-3.5 border font-bold rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer text-sm shadow-sm ${isLight ? 'bg-white text-texto border-borda hover:border-purple-300 hover:text-purple-600' : 'bg-[#0f171e] border-white/10 text-white hover:text-purple-400 hover:border-purple-500/30 hover:bg-purple-500/5'}`}>
                  <FileSearch size={16} className={isLight ? 'text-purple-600' : 'text-purple-400'}/> Análise Detalhada
                </button>

                <button type="button" onClick={handleSafeClose} className={`rk-res-btn-primary w-full md:w-auto py-3.5 px-10 text-white font-black rounded-xl transition-all cursor-pointer text-sm shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_4px_15px_rgba(0,168,225,0.3)]'}`}>
                  Concluir
                </button>
             </div>

          </div>
        </main>
      </div>
    );
  }

  // ==========================================================================
  // TELA DO PLAYER DA PROVA CEGA
  // ==========================================================================
  const isCompactOptions =
    isQuestion &&
    (currentItem?.content?.options || []).length >= 2 &&
    (currentItem?.content?.options || []).every(
      (o: any) => String(o.text || '').replace(/<[^>]*>/g, '').trim().length <= 55
    );

  return (
    <div className={`rk-player-root flex flex-col h-[100dvh] w-screen font-sans overflow-hidden transition-colors ${isLight ? (isQuestion ? 'bg-white md:bg-fundo text-texto' : 'bg-fundo text-texto') : (isQuestion ? 'bg-[#19222c] md:bg-[#0f171e] text-white' : 'bg-[#0f171e] text-white')}`}>
      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

        /* BLINDAGEM DE IMAGENS E MATEMÁTICA (ANTI-QUEBRA DE TELA) */
        main img {
          max-width: 100%;
          height: auto;
          border-radius: 8px;
          margin: 0.25rem auto;
          display: block;
          border: 1px solid rgba(150, 150, 150, 0.2);
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
        }
        .math-display {
          overflow-x: auto;
          overflow-y: hidden;
          padding-block: 0.5rem;
          max-width: 100%;
        }

        .question-content ul, .question-explanation ul, .flashcard-content ul { list-style-type: disc !important; padding-left: 1.5rem !important; text-align: left; }
        .question-content ol, .question-explanation ol, .flashcard-content ol { list-style-type: decimal !important; padding-left: 1.5rem !important; text-align: left; }

        /* MÁGICA: Controle exato de parágrafos para matar os espaços fantasmas */
        .question-content p, .question-explanation p, .flashcard-content p { margin-bottom: 0.75rem; }
        .question-content p:last-child, .question-explanation p:last-child, .flashcard-content p:last-child { margin-bottom: 0; }
        .question-content img, .question-explanation img, .flashcard-content img { margin: 1.5rem auto !important; }
      `}} />
      
      <header className={`rk-player-header relative flex items-center justify-between gap-2 md:gap-4 px-3.5 pt-3 pb-3.5 md:px-6 md:py-5 z-30 shrink-0 transition-colors shadow-md ${isLight ? 'bg-white' : 'bg-[#19222c]'}`}>
        {/* Barra de Progresso na borda inferior (padrão StudyPlayer / FlashcardPlayer) */}
        <div className={`rk-sim-progress-track absolute bottom-0 left-0 right-0 h-1 md:h-1.5 w-full overflow-hidden transition-colors ${isLight ? 'bg-superficie border-t border-borda' : 'bg-[#0f171e] border-t border-white/5'}`}>
          <div className={`rk-sim-progress-fill h-full transition-all duration-300 ${isLight ? 'bg-purple-600' : 'bg-purple-500'}`} style={{ width: `${progress}%` }} />
        </div>

        {/* Esquerda: Voltar / Abandonar */}
        <div className="flex items-center justify-start shrink-0 md:flex-1 min-w-0">
          <button onClick={handleSafeClose} className="rk-sim-back-btn flex items-center gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold p-1 -ml-1 md:p-0 md:ml-0">
            <ArrowLeft size={20} /> <span className="hidden md:inline">Abandonar Simulado</span>
          </button>
        </div>

        {/* Centro (Desktop) / Acompanhando o Voltar (Mobile): Contador limpo sem aperto */}
        <div className="flex-1 flex items-center justify-start md:justify-center pl-1.5 md:pl-0 min-w-0">
          <span className="rk-sim-counter text-[11px] md:text-xs font-black text-opaco uppercase tracking-widest whitespace-nowrap tabular-nums transition-colors">
            <span className="hidden md:inline">Item {currentIndex + 1} de {items.length}</span>
            <span className="md:hidden">Item {currentIndex + 1}/{items.length}</span>
          </span>
        </div>

        {/* Direita: Cronômetro HUD + Botão de Atenção */}
        <div className="flex items-center justify-end gap-2 md:gap-2.5 shrink-0 md:flex-1 min-w-0">
           {timeLeft !== null && (
             <span
               data-urgent={timeLeft < 300 ? 'true' : 'false'}
               className={`rk-sim-timer-pill h-8 md:h-9 px-2.5 md:px-3.5 rounded-full border text-[11px] md:text-xs font-black tracking-wide tabular-nums flex items-center gap-1.5 shrink-0 shadow-sm transition-colors ${
                 timeLeft < 300
                   ? 'text-red-500 border-red-500/40 bg-red-500/15 animate-pulse'
                   : isLight
                   ? 'text-slate-700 border-slate-200 bg-slate-100'
                   : 'text-sky-300 border-white/12 bg-[#0f171e]/85'
               }`}
               title="Tempo restante do simulado"
             >
               <Clock size={13} className="shrink-0" />
               <span>{formatCountdown(timeLeft)}</span>
             </span>
           )}
           <PlayerThemePickerButton isLight={isLight} variant="round" />
           {currentItem && (
             <button 
               onClick={toggleAttention}
               className={`rk-sim-attention-btn w-8 h-8 md:w-9 md:h-9 rounded-full transition-colors cursor-pointer flex items-center justify-center shrink-0 shadow-sm border ${currentItem.is_attention ? (isLight ? 'text-red-600 bg-red-50 border-red-200' : 'text-red-500 bg-red-500/10 border-red-500/30 shadow-[0_0_15px_rgba(239,68,68,0.2)]') : (isLight ? 'text-opaco hover:text-red-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-red-400 hover:bg-white/5 border-transparent')}`}
               title={currentItem.is_attention ? 'Remover da Atenção' : 'Marcar como Atenção'}
             >
               <AlertCircle size={18} className={`md:w-5 md:h-5 ${currentItem.is_attention ? (isLight ? 'fill-red-100' : 'fill-red-500/20') : ''}`} />
             </button>
           )}
        </div>
      </header>

      <main className="flex-1 flex flex-col overflow-hidden relative z-10">
        
        {/* MÁGICA ANTI-TRAVAMENTO: overscroll-none mata o pull-to-refresh e isDraggingCard congela a tela! */}
        <div className={`flex-1 rk-hide-scroll flex flex-col items-center p-0 md:p-8 overscroll-none ${isDraggingCard ? 'overflow-hidden touch-none' : 'overflow-y-auto'}`}>
            
            {/* O min-h-full garante que estique no mobile evitando fundo vazado */}
            <div key={currentItem.id} className={`rk-player-shell w-full max-w-[800px] flex flex-col flex-1 md:flex-none animate-in fade-in zoom-in-[0.98] duration-300 transition-colors border-x-0 border-y-0 rounded-none min-h-full md:min-h-0 md:h-fit ${isQuestion ? (isLight ? 'bg-white md:border md:rounded-3xl md:border-borda md:shadow-[0_10px_40px_rgba(0,0,0,0.05)]' : 'bg-[#19222c] md:border md:rounded-3xl md:border-white/5 md:shadow-2xl') : ''}`}>
              
              {isQuestion && (
                <PlayerCompanionBanner
                  status="idle"
                  streak={0}
                  questionIndex={currentIndex}
                />
              )}

              {!isQuestion && (
                <div className="flex items-center justify-between shrink-0 p-5 md:p-8 pb-4 px-6">
                  <span className={`px-2 md:px-3 py-1 rounded font-bold text-[10px] md:text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-sm ${isLight ? 'bg-orange-50 text-orange-700 border border-orange-100' : 'bg-orange-500/10 text-orange-500'}`}>
                    <Zap size={12} className="md:w-[14px] md:h-[14px]"/>
                    Flashcard
                  </span>
                  
                  <div className="flex items-center gap-4 md:gap-6">
                    {currentIndex > 0 && (
                       <button onClick={handlePrevious} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                          <SkipBack size={14}/> <span className="hidden md:inline">Anterior</span>
                       </button>
                    )}
                    {currentIndex < items.length - 1 ? (
                       <button onClick={handleNext} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                          <span className="hidden md:inline">Pular / Próxima</span><span className="md:hidden">Pular</span> <SkipForward size={14}/>
                       </button>
                    ) : (
                       <button onClick={finishSession} className={`text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${isLight ? 'text-purple-600 hover:text-purple-700' : 'text-purple-400 hover:text-purple-300'}`}>
                          Finalizar <ArrowRight size={14}/>
                       </button>
                    )}
                  </div>
                </div>
              )}

              {isQuestion ? (
                <div className="flex flex-col w-full h-full">
                  <div className="rk-question-card">
                    <div className="rk-card-meta flex items-center justify-between shrink-0 p-5 md:p-8 pb-4">
                      <span className={`px-2 md:px-3 py-1 rounded font-bold text-[10px] md:text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-sm ${isLight ? 'bg-sky-50 text-sky-700 border border-sky-100' : 'bg-[#00a8e1]/10 text-[#00a8e1]'}`}>
                        <Target size={12} className="md:w-[14px] md:h-[14px]"/>
                        {currentItem.type === 'multiple_choice' ? 'Múltipla Escolha' : 'Certo / Errado'}
                      </span>
                      
                      <div className="flex items-center gap-4 md:gap-6">
                        {currentIndex > 0 && (
                           <button onClick={handlePrevious} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                              <SkipBack size={14}/> <span className="hidden md:inline">Anterior</span>
                           </button>
                        )}
                        {currentIndex < items.length - 1 ? (
                           <button onClick={handleNext} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                              <span className="hidden md:inline">Pular / Próxima</span><span className="md:hidden">Pular</span> <SkipForward size={14}/>
                           </button>
                        ) : (
                           <button onClick={finishSession} className={`text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${isLight ? 'text-purple-600 hover:text-purple-700' : 'text-purple-400 hover:text-purple-300'}`}>
                              Finalizar <ArrowRight size={14}/>
                           </button>
                        )}
                      </div>
                    </div>

                    <div className="px-5 md:px-8 pt-0 pb-6 md:pb-8 w-full">
                       <div className="text-[15px] md:text-[17px] font-normal leading-[1.75] tracking-[0.01em] break-words question-content transition-colors mt-1 md:mt-2" dangerouslySetInnerHTML={{ __html: currentItem.content.prompt }} />
                    </div>
                  </div>

                  <div className="rk-options-wrapper px-5 md:px-8 pt-0 pb-6 flex flex-col gap-6 md:gap-8 w-full">
                     <div className={`rk-options-grid ${isCompactOptions ? 'rk-options-compact' : ''} flex flex-col gap-2 md:gap-3 w-full`}>
                        {(currentItem?.content?.options || []).map((opt: any) => {
                          const isOptSelected = responses[currentIndex]?.option === opt.id;
                          const isCrossedOut = crossedOut[opt.id];
                          
                          let optClasses = `rk-option-btn ${isOptSelected ? 'rk-option-selected' : ''} p-3 md:p-4 border rounded-2xl flex items-start gap-3 md:gap-4 transition-all w-full min-w-0 shadow-sm ${isCrossedOut ? 'opacity-40' : ''} `;
                          
                          if (isLight) {
                             optClasses += isOptSelected ? "bg-sky-50 border-sky-500 shadow-md scale-[1.01]" : `bg-superficie border-borda ${!isCrossedOut ? 'hover:border-borda-forte hover:bg-hover active:scale-[0.98] hover:shadow-md cursor-pointer' : 'cursor-default'}`;
                          } else {
                             optClasses += isOptSelected ? "bg-[#00a8e1]/10 border-[#00a8e1] shadow-sm" : `bg-[#0f171e] border-white/5 ${!isCrossedOut ? 'hover:border-white/20 active:scale-[0.98] hover:bg-white/5 cursor-pointer' : 'cursor-default'}`;
                          }

                          return (
                            <div key={opt.id} className="relative w-full group flex items-center">
                               {/* Botão de Tesourinha (PC) */}
                               <button 
                                 onClick={(e) => toggleCrossOut(opt.id, e)}
                                 className={`hidden md:flex absolute -left-8 w-8 h-8 items-center justify-center rounded-full transition-all duration-300 opacity-0 group-hover:opacity-100 cursor-pointer shadow-sm border ${isCrossedOut ? (isLight ? 'bg-red-50 text-red-600 border-red-200' : 'bg-red-500/20 text-red-500 border-red-500/30') : (isLight ? 'bg-white text-opaco hover:text-red-500 hover:border-red-200' : 'bg-superficie text-opaco hover:text-red-400 hover:border-red-500/30')}`}
                                 title={isCrossedOut ? 'Desfazer corte' : 'Eliminar alternativa'}
                               >
                                 <Scissors size={14} />
                               </button>

                               {/* Fundo Revelador (Mobile Swipe) */}
                               <div className={`md:hidden absolute inset-0 rounded-2xl flex items-center px-4 transition-opacity ${swipeOffsets[opt.id] ? 'opacity-100' : 'opacity-0'} ${isLight ? 'bg-red-50' : 'bg-red-500/10'}`}>
                                  <Scissors size={20} className={isLight ? 'text-red-500' : 'text-red-400'} />
                               </div>

                               <div 
                                  onTouchStart={(e) => handleOptTouchStart(e, opt.id)}
                                  onTouchMove={(e) => handleOptTouchMove(e, opt.id)}
                                  onTouchEnd={() => handleOptTouchEnd(opt.id)}
                                  onTouchCancel={() => handleOptTouchEnd(opt.id)}
                                  onClick={() => handleSelectOption(opt.id)} 
                                  style={{ transform: `translateX(${swipeOffsets[opt.id] || 0}px)`, touchAction: 'pan-y' }}
                                  className={`${optClasses} ${draggingOpt === opt.id ? '' : 'transition-all duration-300'}`}
                               >
                                 <div className={`rk-option-badge w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs md:text-sm border mt-0.5 transition-colors ${isOptSelected ? (isLight ? 'bg-sky-600 text-white border-sky-600' : 'bg-[#00a8e1] text-white border-[#00a8e1]') : (isLight ? 'bg-white text-opaco border-borda shadow-sm' : 'bg-transparent text-[#8197a4] border-white/10')}`}>
                                   {opt.id}
                                 </div>
                                 <div className="flex-1 min-w-0 flex items-center min-h-[28px] md:min-h-[32px]">
                                   <span className={`question-option-text text-sm md:text-base leading-relaxed block break-words transition-colors w-full ${isOptSelected ? (isLight ? 'text-sky-900 font-bold' : 'text-white') : (isLight ? 'text-texto' : 'text-[#8197a4]')} ${isCrossedOut ? 'line-through' : ''}`} dangerouslySetInnerHTML={{ __html: opt.text }} />
                                 </div>
                               </div>
                            </div>
                          );
                        })}
                     </div>
                     <div className="h-24 md:h-4 w-full shrink-0" />
                  </div>
                  
                  {/* STICKY BOTTOM ACTION BAR */}
                  <div className={`rk-mobile-footer mt-auto absolute md:relative bottom-0 left-0 right-0 z-40 p-4 md:p-8 pt-4 border-t shrink-0 flex justify-center transition-colors ${isLight ? 'bg-white/90 md:bg-white backdrop-blur-xl border-borda md:rounded-b-3xl' : 'bg-[#19222c]/90 md:bg-[#19222c] backdrop-blur-xl border-white/5 md:border-t-0'}`}>
                     <div className="w-full max-w-[800px]">
                       <button onClick={currentIndex < items.length - 1 ? handleNext : finishSession} className={`w-full py-3.5 md:py-4 border font-black rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer text-base md:text-lg shadow-md active:scale-[0.98] ${isLight ? 'bg-purple-600 text-white hover:bg-purple-700 border-purple-700 shadow-purple-600/30' : 'bg-[#19222c] border-purple-500/50 text-purple-400 hover:bg-purple-500/10'}`}>
                          {currentIndex < items.length - 1 ? 'Salvar e Avançar' : 'Finalizar Simulado'} <ArrowRight size={20}/>
                       </button>
                     </div>
                  </div>
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center animate-in fade-in pb-20 md:pb-10 my-auto px-4 md:px-0">
                  
                  {/* Container de Swipe Flashcard */}
                  <div className="relative w-full max-w-[600px] h-[55vh] md:h-[450px] mb-8 perspective-1000 touch-none select-none" style={{ touchAction: 'none' }}>
                     <div 
                        className={`w-full h-full relative cursor-grab ${containerTransition} ${isDraggingCard ? 'z-50' : 'z-10'}`}
                        style={{ transform: cardTransform, touchAction: 'none' }}
                        onPointerDown={handleCardPointerDown}
                        onPointerMove={handleCardPointerMove}
                        onPointerUp={handleCardPointerUp}
                        onPointerCancel={handleCardPointerUp}
                     >
                        {/* OVERLAYS HOLOGRÁFICOS */}
                        <div className="absolute inset-0 z-50 pointer-events-none rounded-[2rem] overflow-hidden">
                           <div style={{ opacity: rightOpacity }} className="absolute top-8 left-8 border-4 border-green-500 text-green-500 font-black text-2xl md:text-3xl uppercase tracking-widest px-4 py-2 rounded-xl transform -rotate-12 bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(34,197,94,0.3)]">ACERTEI</div>
                           <div style={{ opacity: leftOpacity }} className="absolute top-8 right-8 border-4 border-red-500 text-red-500 font-black text-2xl md:text-3xl uppercase tracking-widest px-4 py-2 rounded-xl transform rotate-12 bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(239,68,68,0.3)]">ERREI</div>
                           <div style={{ opacity: (downOpacity > rightOpacity && downOpacity > leftOpacity) ? downOpacity : 0 }} className="absolute top-8 left-1/2 -translate-x-1/2 border-4 border-yellow-500 text-yellow-500 font-black text-xl md:text-2xl uppercase tracking-widest px-4 py-2 rounded-xl bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(234,179,8,0.3)]">DÚVIDA</div>
                        </div>

                        {/* CARD FRENTE ÚNICA (PROVA CEGA) */}
                        {/* MÁGICA: Removido o pointer-events-none do fundo. Agora o card é "sólido" ao toque no centro! */}
                        <div className={`rk-flashcard-face absolute inset-0 rounded-[2rem] border shadow-xl flex flex-col items-center text-center transition-colors ${isLight ? 'bg-white border-borda' : 'bg-[#19222c] border-white/5'}`}>
                           <span className={`absolute top-6 left-6 transition-colors pointer-events-none ${isLight ? 'text-orange-200' : 'text-orange-500/30'}`}><Zap size={28}/></span>
                           <span className={`absolute top-6 right-6 text-[9px] md:text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full border shadow-sm transition-colors pointer-events-none ${isLight ? 'bg-fundo text-opaco border-borda' : 'bg-[#0f171e] text-[#8197a4] border-transparent'}`}>Avaliação Cega</span>
                           
                           {/* Textos bloqueados ao toque direto para evitar seleção que trava o card */}
                           <div className="absolute inset-0 pt-20 pb-16 px-6 flex flex-col overflow-hidden" style={{ touchAction: 'none' }}>
                              <div className="m-auto w-full text-center py-2 pointer-events-none">
                                <div
                                  className="rk-fc-front flashcard-content text-xl md:text-2xl font-bold leading-relaxed whitespace-pre-wrap break-words text-center transition-colors w-full"
                                  dangerouslySetInnerHTML={{ __html: currentItem.content.front }}
                                />
                              </div>
                           </div>

                           <span className={`absolute bottom-6 font-bold text-[10px] md:text-xs uppercase tracking-widest animate-pulse flex items-center gap-2 px-4 py-2 rounded-full border shadow-sm transition-colors pointer-events-none ${isLight ? 'text-opaco bg-fundo border-borda' : 'text-[#8197a4] bg-[#0f171e] border-white/5'}`}>Arraste para responder</span>
                        </div>
                     </div>
                  </div>

                  <div className="w-full max-w-[600px] flex gap-2 md:gap-4">
                     <button onClick={() => handleReviewFlashcard('errou')} className={`flex-1 py-4 md:py-5 rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer border active:scale-95 ${
                        responses[currentIndex]?.status === 'errou' 
                          ? (isLight ? 'bg-red-600 text-white border-red-600 shadow-[0_10px_20px_rgba(220,38,38,0.2)]' : 'bg-red-500 text-white border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.4)]') 
                          : (isLight ? 'bg-white border-borda text-red-600 hover:bg-red-50 hover:border-red-500 hover:shadow-[0_10px_20px_rgba(220,38,38,0.15)]' : 'bg-[#19222c] text-red-500 border-white/5 hover:border-red-500 hover:bg-red-500 hover:text-white')
                      }`}>Errei</button>
                     <button onClick={() => handleReviewFlashcard('duvida')} className={`flex-1 py-4 md:py-5 rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer border active:scale-95 ${
                        responses[currentIndex]?.status === 'duvida' 
                          ? (isLight ? 'bg-amber-500 text-white border-amber-500 shadow-[0_10px_20px_rgba(245,158,11,0.2)]' : 'bg-yellow-500 text-white border-yellow-500 shadow-[0_0_20px_rgba(234,179,8,0.4)]') 
                          : (isLight ? 'bg-white border-borda text-amber-600 hover:bg-amber-50 hover:border-amber-500 hover:shadow-[0_10px_20px_rgba(245,158,11,0.15)]' : 'bg-[#19222c] text-yellow-500 border-white/5 hover:border-yellow-500 hover:bg-yellow-500 hover:text-white')
                      }`}>Dúvida</button>
                     <button onClick={() => handleReviewFlashcard('acertou')} className={`flex-1 py-4 md:py-5 rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer border active:scale-95 ${
                        responses[currentIndex]?.status === 'acertou' 
                          ? (isLight ? 'bg-emerald-500 text-white border-emerald-500 shadow-[0_10px_20px_rgba(16,185,129,0.2)]' : 'bg-green-500 text-white border-green-500 shadow-[0_0_20px_rgba(34,197,94,0.4)]') 
                          : (isLight ? 'bg-white border-borda text-emerald-600 hover:bg-emerald-50 hover:border-emerald-500 hover:shadow-[0_10px_20px_rgba(16,185,129,0.15)]' : 'bg-[#19222c] text-green-500 border-white/5 hover:border-green-500 hover:bg-green-500 hover:text-white')
                      }`}>Acertei</button>
                  </div>
                  {currentIndex === items.length - 1 && (
                     <button onClick={finishSession} className={`w-full max-w-[600px] mt-6 py-4 md:py-4 border font-black rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer text-base md:text-lg shadow-md active:scale-[0.98] ${isLight ? 'bg-purple-600 text-white hover:bg-purple-700 border-purple-700 shadow-purple-600/30' : 'bg-[#19222c] border-purple-500/50 text-purple-400 hover:bg-purple-500/10'}`}>
                       Finalizar Simulado <ArrowRight size={20}/>
                     </button>
                  )}
                </div>
              )}

            </div>
        </div>
      </main>
    </div>
  );
}