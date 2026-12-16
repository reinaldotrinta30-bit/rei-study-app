'use client';

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ArrowLeft, Zap, RotateCcw, AlertCircle, Loader2, BarChart, CheckCircle2, XCircle, Clock, HelpCircle, Bookmark, BookmarkPlus, X, FolderOpen, FastForward, Pencil } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { calculateNextReview } from '../utils/algorithms';
import { getDueFlashcardsQueue, DAILY_FLASHCARD_LIMIT } from '../utils/studyQueueEngine';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import { useTelemetry } from '../hooks/useTelemetry';
import { usePlayerShortcuts } from '../hooks/usePlayerShortcuts';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { playPlayerSound } from '../utils/playerSkins';
import PlayerJumpBar from './PlayerJumpBar';
import PlayerThemePickerButton from './PlayerThemePickerButton';
import StudioCreator from './StudioCreator';
import { parsePlayerContent } from '../utils/parsePlayerContent';
import { recordGamifiedProgressStep } from '../utils/gamificationEngine';
import NobVoiceTutor, { NobVoiceTriggerButton, consumeNobVoiceBack } from './NobVoiceTutor';
import { NobTutorContext } from '../utils/nobQuestionTutor';
import { resolveContextHierarchyNames } from '../utils/nobTutorActions';

interface FlashcardPlayerProps {
  onExit: () => void;
  config?: any;
}

export default function FlashcardPlayer({ onExit, config }: FlashcardPlayerProps) {
  // LEITURA DO TEMA
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [items, setItems] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isFlipped, setIsFlipped] = useState(false);
  
  // === ESTADOS PARA A ENGENHARIA DE GESTOS (SWIPE) ===
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [mouseDownPos, setMouseDownPos] = useState({ x: 0, y: 0 });
  const SWIPE_THRESHOLD = 120; // Quantos pixels o usuário precisa arrastar para registrar a resposta

  const [stats, setStats] = useState({ acertou: 0, errou: 0, duvida: 0, pulou: 0 });
  const [startTime, setStartTime] = useState<number>(0);
  const [isFinished, setIsFinished] = useState(false);
  
  const [isSavingStats, setIsSavingStats] = useState(false);
  const [isMarkingPlanner, setIsMarkingPlanner] = useState(false); 

  // === ESTADOS DA POLINIZAÇÃO CRUZADA (MEUS CADERNOS) ===
  const [isNotebookModalOpen, setIsNotebookModalOpen] = useState(false);
  const [availableNotebooks, setAvailableNotebooks] = useState<any[]>([]);
  const [activeItemNotebooks, setActiveItemNotebooks] = useState<string[]>([]);
  const [isLinkingNotebook, setIsLinkingNotebook] = useState(false);
  const { trackResponse, resetTimer } = useTelemetry('flashcard');

  // === SALTO RÁPIDO & EDIÇÃO INSTANTÂNEA ===
  const [isJumpBarOpen, setIsJumpBarOpen] = useState(false);
  const lastHeaderTapRef = useRef<number>(0);
  const [editingContext, setEditingContext] = useState<any>(null);
  const isEditingRef = useRef(false);

  // === NOB TUTOR POR VOZ ===
  const [isNobVoiceOpen, setIsNobVoiceOpen] = useState(false);
  const [nobMeta, setNobMeta] = useState<{
    disciplineName: string | null;
    topicName: string | null;
  }>({
    disciplineName: null,
    topicName: null,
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
    setCurrentIndex(targetIndex);
    setIsFlipped(false);
    setDragOffset({ x: 0, y: 0 });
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
        type: 'flashcard',
        fileData: {
          id: currentItem.id,
          type: 'flashcard',
          content: rawContent || currentItem.content,
        },
      });
    } catch (err) {
      console.error('Erro ao abrir edição rápida:', err);
    }
  };

  const handleQuickEditSaved = (updatedRawContent: any) => {
    const parsed = parsePlayerContent(updatedRawContent, false);
    setItems(prev =>
      prev.map((item, idx) => (idx === currentIndex ? { ...item, content: parsed } : item))
    );
    setEditingContext(null);
  };

  const fType = config?.folderType;
  const fId = config?.folderId;
  const fFileId = config?.fileId;
  const fTopicId = config?.topicId;
  const fDiscId = config?.disciplineId;
  const fItemIds = config?.itemIds;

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

  // MÁGICA: FUNÇÃO DE SAÍDA SEGURA
  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onExit();
  }, [onExit]);

  // MÁGICA: INTERCEPTA O GESTO DE VOLTAR SEM POLUIR O HISTÓRICO
  useEffect(() => {
    // Liga a trava protetora do Dashboard
    document.body.classList.add('global-modal-open');

    // Navegador (Consome o popstate do Dashboard que logo será reposto)
    const handlePopState = () => {
  if (isEditingRef.current) return;
  handleSafeClose();
};
    window.addEventListener('popstate', handlePopState);

    // Nativo Capacitor
    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
  if (consumeNobVoiceBack()) return;
  if (isEditingRef.current) return;
  handleSafeClose();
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

  // === CIRURGIA 1: Carregamento da Fila de Flashcards (Offline) + Tradutor ===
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
        
        if (parsed && typeof parsed === 'object') {
           if (parsed.front) parsed.front = applyMarkdown(parsed.front);
           if (parsed.back) parsed.back = applyMarkdown(parsed.back);
           if (parsed.prompt) parsed.prompt = applyMarkdown(parsed.prompt);
           if (parsed.explanation) parsed.explanation = applyMarkdown(parsed.explanation);
           if (parsed.options && Array.isArray(parsed.options)) {
              parsed.options = parsed.options.map((opt: any) => ({ ...opt, text: applyMarkdown(opt.text) }));
           }
        }
        return parsed || {};
      };

      try {
        let qConditions: any[] = [Q.where('type', 'flashcard')];
        let skipDefaultQuery = false;

        if (fType === 'daily_review') {
          skipDefaultQuery = true;
          const { items: dueCards } = await getDueFlashcardsQueue({ limit: DAILY_FLASHCARD_LIMIT });

          // Mantém a ordem estratégica FSRS (mais atrasados e críticos primeiro)
          setItems(dueCards.map((q: any) => ({
            id: q.id,
            type: q.type,
            content: parseContent(q.content),
            is_attention: q.isAttention,
            discipline_id: q.disciplineId,
            topic_id: q.topicId
          })));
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
        } else if (fType === 'attention') {
          qConditions.push(Q.where('is_attention', true));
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
        else if (fType === 'planner_mix') {
          skipDefaultQuery = true;
          const linkedFolders = JSON.parse(fId);
          let allFetchedItems: any[] = [];
          
          for (const folder of linkedFolders) {
            let folderConditions = [Q.where('type', 'flashcard')];
            
            if (folder.mode === 'notebooks') {
              const nItems = await database.get('notebook_items').query(Q.where('notebook_id', folder.id)).fetch();
              const itemIds = nItems.map((ni: any) => ni.itemId);
              
              if (itemIds.length > 0) {
                folderConditions.push(Q.where('id', Q.oneOf(itemIds)));
                const qData = await database.get('questions').query(...folderConditions, Q.take(folder.qty)).fetch();
                allFetchedItems = [...allFetchedItems, ...qData];
              }
            } else {
              if (folder.type === 'discipline') folderConditions.push(Q.where('discipline_id', folder.id));
              if (folder.type === 'topic') folderConditions.push(Q.where('topic_id', folder.id));
              
              const qData = await database.get('questions').query(...folderConditions, Q.take(folder.qty)).fetch();
              allFetchedItems = [...allFetchedItems, ...qData];
            }
          }
          
          const mixData = allFetchedItems.sort(() => Math.random() - 0.5);
          // APLICAÇÃO DO TRADUTOR NO MISTO
          setItems(mixData.map(q => ({ id: q.id, type: q.type, content: parseContent(q.content), is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId })));
          setStartTime(Date.now());
          setIsLoading(false);
          return;
        }

        if (!skipDefaultQuery) {
          const data = await database.get('questions').query(...qConditions).fetch();
          // APLICAÇÃO DO TRADUTOR NA LEITURA PADRÃO
          let finalData = data.map((q: any) => ({ id: q.id, type: q.type, content: parseContent(q.content), is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId }));
          
          if (fType === 'custom_list' && typeof fId === 'string') {
            const idArray = fId.split(',');
            finalData = [...finalData].sort((a, b) => idArray.indexOf(a.id) - idArray.indexOf(b.id));
          } else if (fItemIds && fItemIds.length > 0) {
            finalData = finalData.sort(() => Math.random() - 0.5);
          }

          setItems(finalData);
          setStartTime(Date.now());
        }
      } catch (err) { console.error(err); }
      setIsLoading(false);
    }
    loadContent();
  }, [fType, fId, fFileId, fTopicId, fDiscId, fItemIds]);

  const currentItem = items[currentIndex];
  const progress = items.length > 0 ? ((currentIndex + 1) / items.length) * 100 : 0;

  useEffect(() => {
    if (!isNobVoiceOpen || !currentItem?.id) return;
    let cancelled = false;

    resolveContextHierarchyNames({
      disciplineId: currentItem.discipline_id,
      topicId: currentItem.topic_id,
    }).then((names) => {
      if (cancelled) return;
      setNobMeta(names);
    });

    return () => {
      cancelled = true;
    };
  }, [isNobVoiceOpen, currentItem?.id, currentItem?.discipline_id, currentItem?.topic_id]);

  const nobTutorContext = useMemo<NobTutorContext | null>(() => {
    if (!currentItem) return null;
    return {
      itemId: currentItem.id,
      itemKind: 'flashcard',
      sourcePlayer: 'flashcard',
      disciplineId: currentItem.discipline_id ?? null,
      disciplineName: nobMeta.disciplineName,
      topicId: currentItem.topic_id ?? null,
      topicName: nobMeta.topicName,
      front: currentItem.content?.front || '',
      back: currentItem.content?.back || '',
      isAnswered: isFlipped,
      isCardFlipped: isFlipped,
    };
  }, [currentItem, isFlipped, nobMeta]);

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

  // === CIRURGIA 3: Salvar Revisão Espaçada e Estatísticas (Offline) ===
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
            r.difficulty = newDifficulty;
            r.stability = newStability;
            r.reps = newReps;
            r.lapses = newLapses;
            r.lastReview = Date.now();
            r.nextReview = nextReviewTime;
          });
        } else {
          await database.get('flashcard_reviews').create((r: any) => {
            r.itemId = cardId;
            r.difficulty = newDifficulty;
            r.stability = newStability;
            r.reps = newReps;
            r.lapses = newLapses;
            r.lastReview = Date.now();
            r.nextReview = nextReviewTime;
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

        await uRecord.update((u: any) => {
          u.totalFlashcardsReviewed = (u.totalFlashcardsReviewed || 0) + 1;
        });
      });
    } catch (error) { console.error("Erro ao salvar revisão FSRS local:", error); } 
    finally { setIsSavingStats(false); }
  };

  const handleReview = (status: 'acertou' | 'errou' | 'duvida') => {
 setStats(prev => ({ ...prev, [status]: prev[status] + 1 }));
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

  // === CIRURGIA 4: Concluir Missão na Agenda (Offline) ===
  const finishSession = async () => {
    setIsNobVoiceOpen(false);
    setIsFinished(true);
    setIsMarkingPlanner(true);
    try {
      const reviewedTopics = items.map(item => item.topic_id).filter(Boolean);
      const uniqueTopics = [...new Set(reviewedTopics)];

      if (uniqueTopics.length === 0) return;

      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      const todayStr = now.toISOString().split('T')[0];

      await database.write(async () => {
        const tasksToComplete = await database.get('planner_tasks').query(
          Q.where('scheduled_date', todayStr),
          Q.where('is_completed', false),
          Q.where('topic_id', Q.oneOf(uniqueTopics))
        ).fetch();
        
        for (const task of tasksToComplete) {
          await task.update((t: any) => { t.isCompleted = true; });
        }
      });
    } catch (err) { console.error("Erro ao cruzar conclusão com a Agenda local:", err); } 
    finally { setIsMarkingPlanner(false); }
  };

  const handleNext = () => {
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
      setIsFlipped(false);
      setDragOffset({ x: 0, y: 0 }); // Restaura o card para o centro
      resetTimer(); // Prepara cronômetro para o próximo flashcard
    } else {
      finishSession(); 
    }
  };

  const handlePrevious = () => { 
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1); 
      setIsFlipped(false);
      setDragOffset({ x: 0, y: 0 });
      resetTimer(); // Prepara cronômetro para o flashcard anterior
    }
  };

  const handleSkip = () => {
    setStats(prev => ({ ...prev, pulou: prev.pulou + 1 }));
    handleNext();
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsFinished(false);
    setDragOffset({ x: 0, y: 0 });
    setStats({ acertou: 0, errou: 0, duvida: 0, pulou: 0 });
    setStartTime(Date.now());
  };

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // ==========================================
  // EVENTOS DE GESTO TÁTIL (SWIPE TINDER)
  // ==========================================
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setMouseDownPos({ x: e.clientX, y: e.clientY });
    setIsDragging(true);
    setDragOffset({ x: 0, y: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - mouseDownPos.x;
    const dy = e.clientY - mouseDownPos.y;
    setDragOffset({ x: dx, y: dy });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);

    const dx = dragOffset.x;
    const dy = dragOffset.y;

    // DETECÇÃO DE TOQUE CENTRAL PARA VIRAR O CARD
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      setDragOffset({ x: 0, y: 0 });
      
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      
      const isCenter = clickX > rect.width * 0.2 && clickX < rect.width * 0.8 &&
                       clickY > rect.height * 0.2 && clickY < rect.height * 0.8;
                       
      if (isCenter) {
      setIsFlipped(prev => !prev);
      playPlayerSound('flip');
   }
      return;
    }

    const THRESHOLD = 100; // Sensibilidade otimizada para mobile
    const isVertical = Math.abs(dy) > Math.abs(dx);
    
    // MOTOR DIRECIONAL EXCLUSIVO TINDER-LIKE
    if (isVertical) {
       if (Math.abs(dy) > THRESHOLD) handleReview('duvida');
       else setDragOffset({ x: 0, y: 0 });
    } else {
       if (dx > THRESHOLD) handleReview('acertou');
       else if (dx < -THRESHOLD) handleReview('errou');
       else setDragOffset({ x: 0, y: 0 });
    }
  };

  // === CIRURGIA 5: Polinização de Cadernos (Offline) ===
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
    enabled: !isLoading && !isFinished && !editingContext && !!currentItem,
    mode: 'flashcard',
    isJumpBarOpen,
    isNotebookModalOpen,
    onPrevious: handlePrevious,
    onNext: handleSkip,
    onJumpPrevious: () => handleJumpTo(currentIndex - 1),
    onJumpNext: () => handleJumpTo(currentIndex + 1),
    onToggleNotebook: handleOpenNotebookModal,
    onCloseNotebook: () => setIsNotebookModalOpen(false),
    onToggleAttention: toggleAttention,
    onQuickEdit: handleOpenQuickEdit,
    onFlipCard: () => {
      setIsFlipped(prev => !prev);
      playPlayerSound('flip');
    },
    onReviewFlashcard: handleReview,
  });


  if (isLoading) return <div className={`h-screen w-screen flex items-center justify-center transition-colors ${theme === 'light' ? 'bg-fundo text-orange-600' : 'bg-[#0f171e] text-orange-500'}`}><Loader2 size={48} className="animate-spin" /></div>;

  if (items.length === 0) {
    return (
      <div className={`h-screen w-screen flex flex-col items-center justify-center p-6 text-center transition-colors ${theme === 'light' ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 transition-colors ${theme === 'light' ? 'bg-white border border-borda shadow-sm' : 'bg-[#19222c]'}`}><AlertCircle size={40} className="text-opaco" /></div>
        <h2 className="text-2xl font-bold mb-2 transition-colors">Nenhum Flashcard encontrado</h2>
        <p className="text-opaco mb-8 transition-colors">Crie novos cartões pelo estúdio ou importe da sua planilha.</p>
        <button onClick={handleSafeClose} className={`px-6 py-3 font-bold rounded-xl mt-6 cursor-pointer shadow-sm transition-colors text-white ${theme === 'light' ? 'bg-orange-600 hover:bg-orange-700' : 'bg-orange-500 hover:bg-orange-400'}`}>Voltar</button>
      </div>
    );
  }

  // ==========================================
  // TELA DE RESULTADOS (MODO CLARO E ESCURO)
  // ==========================================
  if (isFinished) {
    const timeSpent = Date.now() - startTime;
    return (
      <div className={`rk-player-root h-[100dvh] w-screen flex flex-col font-sans overflow-hidden relative transition-colors ${theme === 'light' ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        
        {/* CABEÇALHO DA TELA DE RESULTADOS */}
        {/* CABEÇALHO DA TELA DE RESULTADOS */}
        <header className={`rk-player-header grid grid-cols-3 items-center p-4 md:p-6 border-b z-20 shrink-0 transition-colors ${theme === 'light' ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
          <div className="flex justify-start">
            <button type="button" onClick={handleSafeClose} className="rk-res-back-btn flex items-center gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold">
              <ArrowLeft size={20} /> <span className="hidden md:inline">Voltar ao Painel</span>
            </button>
          </div>
          <div className="flex justify-center">
            <span className="rk-res-header-title font-black tracking-wider flex items-center gap-2 transition-colors text-texto text-sm md:text-base">
              {isMarkingPlanner ? <Loader2 size={16} className={`animate-spin ${theme === 'light' ? 'text-orange-600' : 'text-orange-500'}`}/> : <BarChart className={theme === 'light' ? 'text-orange-600' : 'text-orange-500'} size={20} />} 
              RESULTADO
            </span>
          </div>
          <div className="flex justify-end"></div>
        </header>

        <main className="flex-1 overflow-y-auto flex flex-col items-center p-4 md:p-6 rk-hide-scroll">
          <div className={`rk-card rk-res-card w-full max-w-[800px] my-auto p-6 md:p-10 rounded-[2rem] border shadow-xl animate-in zoom-in-95 transition-colors ${theme === 'light' ? 'bg-superficie border-borda shadow-[0_20px_60px_rgba(0,0,0,0.05)]' : 'bg-[#19222c] border-white/5 shadow-2xl'}`}>
            <div className="text-center mb-8 md:mb-10">
              <h2 className="text-2xl md:text-4xl font-black mb-2 transition-colors text-texto">Revisão Concluída!</h2>
              <p className="text-sm md:text-base text-opaco transition-colors">Você revisou {items.length} flashcards.</p>
              {!isMarkingPlanner && <p className={`rk-res-status-badge font-bold text-[10px] md:text-xs mt-3 uppercase tracking-widest inline-block px-3 py-1 rounded-lg transition-colors ${theme === 'light' ? 'text-emerald-700 bg-emerald-100' : 'text-green-500 bg-green-500/10'}`}>Agenda do Dia Atualizada</p>}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6 md:mb-8">
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${theme === 'light' ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <CheckCircle2 size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${theme === 'light' ? 'text-emerald-600' : 'text-green-500'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${theme === 'light' ? 'text-emerald-600' : 'text-green-500'}`}>{stats.acertou}</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Acertei</span>
              </div>
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${theme === 'light' ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <HelpCircle size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${theme === 'light' ? 'text-amber-500' : 'text-yellow-500'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${theme === 'light' ? 'text-amber-600' : 'text-yellow-500'}`}>{stats.duvida}</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Dúvida</span>
              </div>
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${theme === 'light' ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <XCircle size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${theme === 'light' ? 'text-red-600' : 'text-red-500'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${theme === 'light' ? 'text-red-600' : 'text-red-500'}`}>{stats.errou}</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Errei</span>
              </div>
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${theme === 'light' ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <FastForward size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}>{stats.pulou}</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Puladas</span>
              </div>
            </div>

            <div className={`rk-res-time-box flex items-center justify-center gap-2 md:gap-3 py-3 md:py-4 rounded-xl border mb-6 md:mb-8 font-semibold text-sm md:text-base transition-colors ${theme === 'light' ? 'bg-white border-borda text-texto shadow-sm' : 'bg-[#0f171e] border-white/5 text-[#8197a4]'}`}>
              <Clock size={18} className="text-opaco md:w-5 md:h-5" /> Tempo Total: <strong className="text-base md:text-lg font-black tabular-nums transition-colors text-texto">{formatTime(timeSpent)}</strong>
            </div>

            <div className="flex flex-col md:flex-row gap-3 md:gap-4">
              <button type="button" onClick={handleRestart} className={`rk-res-btn-sec w-full md:flex-1 py-3.5 md:py-4 font-bold rounded-xl text-sm md:text-base transition-all cursor-pointer shadow-sm border ${theme === 'light' ? 'bg-white text-opaco hover:text-texto hover:bg-hover border-borda' : 'bg-white/5 text-white hover:bg-white/10 border-transparent'}`}>Revisar Novamente</button>
              <button type="button" onClick={handleSafeClose} className={`rk-res-btn-primary w-full md:flex-1 py-3.5 md:py-4 font-black rounded-xl text-sm md:text-base transition-all cursor-pointer text-white shadow-md ${theme === 'light' ? 'bg-orange-600 hover:bg-orange-700 shadow-orange-600/30' : 'bg-orange-500 hover:bg-orange-400 shadow-[0_0_20px_rgba(249,115,22,0.4)]'}`}>Concluir Sessão</button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ==========================================
  // LÓGICA VISUAL DOS CARIMBOS E FÍSICA
  // ==========================================
  // Calcula opacidade dos selos baseado na força do arraste do usuário
  const rightOpacity = Math.min(Math.max(dragOffset.x / 100, 0), 1);
  const leftOpacity = Math.min(Math.max(-dragOffset.x / 100, 0), 1);
  const downOpacity = Math.min(Math.max(Math.abs(dragOffset.y) / 100, 0), 1);
  
  const cardTransform = `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotateZ(${dragOffset.x * 0.05}deg)`;
  const containerTransition = isDragging ? '' : 'transition-transform duration-300 ease-out';


  // ==========================================
  // PLAYER DE RESOLUÇÃO (MODO CLARO E ESCURO)
  // ==========================================
  return (
    <div className={`rk-player-root flex flex-col h-[100dvh] w-screen font-sans overflow-hidden relative transition-colors ${theme === 'light' ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
      <style dangerouslySetInnerHTML={{__html: `
        .perspective-1000 { perspective: 1000px; }
        .transform-style-3d { transform-style: preserve-3d; }
        .backface-hidden { backface-visibility: hidden; }
        .rotate-y-180 { transform: rotateY(180deg); }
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

        .flashcard-content ul { list-style-type: disc !important; padding-left: 1.5rem !important; text-align: left; }
        .flashcard-content ol { list-style-type: decimal !important; padding-left: 1.5rem !important; text-align: left; }
        
      `}} />

      {/* CABEÇALHO SÓLIDO E ESTRATÉGICO (Barra de progresso na borda inferior) */}
      <header className={`rk-player-header relative flex justify-between items-center p-3 md:p-6 pb-4 md:pb-6 z-30 shrink-0 transition-colors ${theme === 'light' ? 'bg-white shadow-sm' : 'bg-[#19222c] shadow-md'}`}>
        
        {/* Barra de Progresso (Borda Inferior Absoluta) */}
        <div className={`absolute bottom-0 left-0 right-0 h-1 md:h-1.5 w-full transition-colors ${theme === 'light' ? 'bg-superficie border-t border-borda' : 'bg-[#0f171e] border-t border-white/5'}`}>
           <div className={`h-full transition-all duration-300 ${theme === 'light' ? 'bg-orange-600' : 'bg-orange-500'}`} style={{ width: `${progress}%` }} />
        </div>

        {/* Lado Esquerdo: Botão Sair */}
        <div className="flex shrink-0 justify-start md:flex-1 min-w-0">
          <button onClick={handleSafeClose} className="flex items-center gap-1.5 md:gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold pr-2 md:pr-0">
            <ArrowLeft size={20} /> <span className="hidden md:inline">Sair</span>
          </button>
        </div>
        
        {/* Centro: Contagem de Cards (Duplo toque abre/fecha Ir para card) */}
        <div className="flex-1 flex justify-start md:justify-center items-center shrink-0 pl-2 md:pl-2">
           <button
             type="button"
             onClick={handleCounterTap}
             title="Clique duas vezes para ir direto a um card"
             className={`px-2 py-1 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-widest transition-all whitespace-nowrap select-none touch-manipulation cursor-pointer ${
               isJumpBarOpen
                 ? theme === 'light'
                   ? 'bg-orange-100 text-orange-700 ring-1 ring-orange-400'
                   : 'bg-white/15 text-white ring-1 ring-white/30'
                 : 'text-opaco hover:text-texto'
             }`}
           >
             Card {currentIndex + 1} de {items.length}
           </button>
        </div>

        {/* Lado Direito: Ações e Contadores */}
        <div className="flex shrink-0 md:flex-1 justify-end items-center gap-1.5 md:gap-3 text-opaco font-bold text-xs md:text-sm transition-colors min-w-0">
           {isSavingStats && <Loader2 size={14} className="animate-spin text-opaco mr-1" />}
           
           {/* Contadores (Desktop) */}
           <div className="hidden md:flex items-center gap-1">
             <CheckCircle2 size={14} className={`md:w-4 md:h-4 ${theme === 'light' ? 'text-emerald-600' : 'text-green-500'}`} /> <span className="text-texto">{stats.acertou}</span>
           </div>
           <div className="hidden md:flex items-center gap-1 ml-0.5 md:ml-1">
             <XCircle size={14} className={`md:w-4 md:h-4 ${theme === 'light' ? 'text-red-600' : 'text-red-500'}`} /> <span className="text-texto">{stats.errou}</span>
           </div>
           <div className="hidden md:flex items-center gap-1 ml-0.5 md:ml-1">
             <HelpCircle size={14} className={`md:w-4 md:h-4 ${theme === 'light' ? 'text-amber-500' : 'text-yellow-500'}`} /> <span className="text-texto">{stats.duvida}</span>
           </div>

           {/* Contadores Compactos (Mobile) */}
           <div className="flex md:hidden items-center gap-1.5 mr-1">
             <div className="flex items-center"><CheckCircle2 size={12} className={theme === 'light' ? 'text-emerald-600 mr-0.5' : 'text-green-500 mr-0.5'} /> <span className="text-texto text-[10px]">{stats.acertou}</span></div>
             <div className="flex items-center"><XCircle size={12} className={theme === 'light' ? 'text-red-600 mr-0.5' : 'text-red-500 mr-0.5'} /> <span className="text-texto text-[10px]">{stats.errou}</span></div>
             <div className="flex items-center"><HelpCircle size={12} className={theme === 'light' ? 'text-amber-500 mr-0.5' : 'text-yellow-500 mr-0.5'} /> <span className="text-texto text-[10px]">{stats.duvida}</span></div>
           </div>
           
           <div className="w-px h-4 md:h-5 bg-borda mx-1 md:mx-2 transition-colors"></div>
           
           {currentItem && (
             <div className="flex items-center gap-1 md:gap-2">
               <PlayerThemePickerButton isLight={theme === 'light'} />
               {/* Botão de Polinização (Cadernos) */}
               <button 
                 onClick={handleOpenNotebookModal}
                 className={`p-1.5 md:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center border shadow-sm ${activeItemNotebooks.length > 0 ? (theme === 'light' ? 'text-purple-600 bg-purple-50 border-purple-200' : 'text-purple-400 bg-purple-500/10 border-purple-500/30') : (theme === 'light' ? 'text-opaco hover:text-purple-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-purple-400 hover:bg-white/5 border-transparent')}`}
                 title="Salvar em um Caderno"
               >
                 {activeItemNotebooks.length > 0 ? <Bookmark size={18} className={`md:w-5 md:h-5 ${theme === 'light' ? 'fill-purple-100' : 'fill-purple-500/20'}`}/> : <BookmarkPlus size={18} className="md:w-5 md:h-5"/>}
               </button>

               {/* Atenção */}
               <button 
                 onClick={toggleAttention}
                 className={`p-1.5 md:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center shadow-sm border ${currentItem.is_attention ? (theme === 'light' ? 'text-red-600 bg-red-50 border-red-200' : 'text-red-500 bg-red-500/10 border-red-500/30 shadow-[0_0_15px_rgba(239,68,68,0.2)]') : (theme === 'light' ? 'text-opaco hover:text-red-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-red-400 hover:bg-white/5 border-transparent')}`}
                 title={currentItem.is_attention ? 'Remover da Atenção' : 'Marcar como Atenção'}
               >
                 <AlertCircle size={18} className={`md:w-5 md:h-5 ${currentItem.is_attention ? (theme === 'light' ? 'fill-red-100' : 'fill-red-500/20') : ''}`} />
               </button>
               {/* Editar Flashcard */}
               <button
                 onClick={handleOpenQuickEdit}
                 className={`p-1.5 md:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center shadow-sm border ${theme === 'light' ? 'text-opaco hover:text-orange-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-orange-400 hover:bg-white/5 border-transparent'}`}
                 title="Editar flashcard"
               >
                 <Pencil size={18} className="md:w-5 md:h-5" />
               </button>
             </div>
           )}
        </div>
      </header>

      <main className={`flex-1 flex justify-center p-4 md:p-10 relative z-10 rk-hide-scroll overscroll-none ${isDragging ? 'overflow-hidden touch-none' : 'overflow-y-auto'}`}>
        {/* O pt-12 empurra para baixo no mobile. O pb-4 reduz a margem inferior para centralizar. */}
        <div className="w-full max-w-[800px] flex flex-col items-center justify-center min-h-full pb-12 md:pb-10 pt-12 md:pt-0">
            {/* O md:max-w-[600px] foi isolado aqui para facilitar seu controle no desktop */}
            <div className="w-full max-w-[600px] md:max-w-[660px] flex flex-col items-center animate-in fade-in zoom-in-95">
              
              {/* NAV BAR: PULAR / ANTERIOR (Inserido diretamente acima do Card, sem quebrar o layout) */}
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
                  {currentIndex < items.length - 1 ? (
                     <button onClick={handleSkip} className="text-opaco hover:text-texto text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer">
                        <span className="hidden md:inline">Pular / Próxima</span><span className="md:hidden">Pular</span>
                     </button>
                  ) : (
                     <button onClick={finishSession} className={`text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${theme === 'light' ? 'text-orange-600 hover:text-orange-700' : 'text-orange-400 hover:text-orange-300'}`}>
                        Finalizar <CheckCircle2 size={14}/>
                     </button>
                  )}
                </div>
              </div>

              {/* ÁREA DO PAN GESTURE - CONTAINER PRINCIPAL */}
              {/* O touch-none previne o scroll nativo da tela ao arrastar o card no celular */}
              <div className="relative w-full h-[65vh] md:h-[600px] perspective-1000 mb-8 md:mb-10 touch-none select-none" style={{ touchAction: 'none' }}>
                 
                 <div 
                    className={`w-full h-full relative cursor-pointer ${containerTransition} ${isDragging ? 'z-50' : 'z-10'}`}
                    style={{ transform: cardTransform, touchAction: 'none' }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                 >

                    {/* OVERLAYS HOLOGRÁFICOS DOS CARIMBOS (Ficam por cima do card e acompanham o movimento) */}
                    <div className="absolute inset-0 z-50 pointer-events-none rounded-[2rem] overflow-hidden">
                       {/* Carimbo Verde - ACERTEI (Aparece ao arrastar para a Direita) */}
                       <div style={{ opacity: rightOpacity }} className="absolute top-8 left-8 border-4 border-green-500 text-green-500 font-black text-2xl md:text-3xl uppercase tracking-widest px-4 py-2 rounded-xl transform -rotate-12 bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(34,197,94,0.3)]">ACERTEI</div>
                       
                       {/* Carimbo Vermelho - ERREI (Aparece ao arrastar para a Esquerda) */}
                       <div style={{ opacity: leftOpacity }} className="absolute top-8 right-8 border-4 border-red-500 text-red-500 font-black text-2xl md:text-3xl uppercase tracking-widest px-4 py-2 rounded-xl transform rotate-12 bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(239,68,68,0.3)]">ERREI</div>
                       
                       {/* Carimbo Amarelo - DÚVIDA (Aparece ao arrastar para Baixo ou Cima) */}
                       <div style={{ opacity: (downOpacity > rightOpacity && downOpacity > leftOpacity) ? downOpacity : 0 }} className="absolute top-8 left-1/2 -translate-x-1/2 border-4 border-yellow-500 text-yellow-500 font-black text-xl md:text-2xl uppercase tracking-widest px-4 py-2 rounded-xl bg-white/10 backdrop-blur-sm shadow-[0_0_20px_rgba(234,179,8,0.3)]">DÚVIDA</div>
                    </div>


                    <div className={`w-full h-full relative transition-transform duration-700 transform-style-3d ${isFlipped ? 'rotate-y-180' : ''}`}>
                      
                      {/* FRENTE DO CARTÃO */}
                   <div className={`rk-flashcard-face absolute inset-0 rounded-[2rem] border flex flex-col items-center text-center backface-hidden group transition-all shadow-xl ${isFlipped ? 'pointer-events-none' : 'pointer-events-auto'} ${theme === 'light' ? 'bg-white border-borda hover:border-orange-500/50' : 'bg-[#19222c] border-white/5 hover:border-orange-500/30'}`}>
                         <span className={`absolute top-6 left-6 transition-colors pointer-events-none ${theme === 'light' ? 'text-orange-200 group-hover:text-orange-600' : 'text-orange-500/30 group-hover:text-orange-500'}`}><Zap size={28}/></span>
                         
                         {/* Anti-hijacking Mágico: Impede o scroll nativo de quebrar o card no Mobile */}
                         <div className={`absolute top-16 bottom-16 left-6 right-6 overflow-hidden flex ${isDragging ? 'pointer-events-none' : 'pointer-events-auto'}`} style={{ touchAction: 'none' }}>
                             <div className="m-auto w-full py-2 pointer-events-none">
                               <div
                                  className="rk-fc-front flashcard-content text-xl md:text-2xl font-bold leading-relaxed whitespace-pre-wrap break-words transition-colors"
                                  dangerouslySetInnerHTML={{ __html: currentItem.content.front }}
                               />
                             </div>
                         </div>

                         {/* DICA DE FLIP: Pisca gentilmente no rodapé */}
                         {!isFlipped && <span className={`absolute bottom-6 font-bold text-[10px] md:text-xs uppercase tracking-widest animate-pulse flex items-center gap-2 px-4 py-2 rounded-full border shadow-sm pointer-events-none transition-colors ${theme === 'light' ? 'text-opaco bg-fundo border-borda' : 'text-[#8197a4] bg-[#0f171e] border-white/5'}`}>Toque no centro para virar</span>}
                      </div>

                      {/* VERSO DO CARTÃO (RESPOSTA) */}
                   <div className={`rk-flashcard-face absolute inset-0 rounded-[2rem] border shadow-2xl flex flex-col items-center text-center backface-hidden rotate-y-180 transition-colors ${!isFlipped ? 'pointer-events-none' : 'pointer-events-auto'} ${theme === 'light' ? 'bg-white border-orange-500/40 shadow-[0_20px_50px_rgba(234,88,12,0.1)]' : 'bg-[#19222c] border-orange-500/20'}`}>
                         <span className={`absolute top-6 right-6 pointer-events-none ${theme === 'light' ? 'text-emerald-500/50' : 'text-green-500/30'}`}><CheckCircle2 size={28}/></span>
                         
                         {/* Anti-hijacking Mágico: Impede o scroll nativo de quebrar o card no Mobile */}
                         <div className={`absolute top-16 bottom-16 left-6 right-6 overflow-hidden flex ${isDragging ? 'pointer-events-none' : 'pointer-events-auto'}`} style={{ touchAction: 'none' }}>
                             <div className="m-auto w-full py-2 pointer-events-none">
                               <div
                                  className="rk-fc-back flashcard-content text-lg md:text-xl font-medium leading-relaxed whitespace-pre-wrap break-words transition-colors"
                                  dangerouslySetInnerHTML={{ __html: currentItem.content.back }}
                               />
                             </div>
                         </div>
                         
                         <span className={`absolute bottom-6 font-bold text-[10px] md:text-xs uppercase tracking-widest animate-pulse flex items-center gap-2 px-4 py-2 rounded-full border shadow-sm pointer-events-none transition-colors ${theme === 'light' ? 'text-opaco bg-fundo border-borda' : 'text-[#8197a4] bg-[#0f171e] border-white/5'}`}>Arraste para responder</span>
                      </div>

                    </div>
                 </div>
              </div>

              {/* BOTÕES DE AÇÃO MASSIVOS (Acessibilidade) ou BARRA DE SALTO (Desktop) */}
              {isJumpBarOpen ? (
                <div className="hidden md:flex w-full">
                  <PlayerJumpBar
                    currentIndex={currentIndex}
                    totalItems={items.length}
                    itemLabel="card"
                    isLight={theme === 'light'}
                    accent="orange"
                    onJump={handleJumpTo}
                    onPrevious={handlePrevious}
                    onNext={() => handleJumpTo(currentIndex + 1)}
                    onClose={() => setIsJumpBarOpen(false)}
                  />
                </div>
              ) : (
                <div className={`w-full flex gap-2 md:gap-4 transition-all duration-500 ${isFlipped ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8 pointer-events-none'}`}>
                   <button onClick={(e) => { e.stopPropagation(); handleReview('errou'); }} className={`flex-1 py-4 md:py-5 border rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer active:scale-95 ${theme === 'light' ? 'bg-white border-borda text-red-600 hover:bg-red-50 hover:border-red-500 hover:shadow-[0_10px_20px_rgba(220,38,38,0.15)]' : 'bg-[#19222c] hover:bg-red-500 border-white/5 hover:border-red-500 text-red-500 hover:text-white hover:shadow-[0_0_20px_rgba(239,68,68,0.4)]'}`}>
                      Errei
                   </button>
                   <button onClick={(e) => { e.stopPropagation(); handleReview('duvida'); }} className={`flex-1 py-4 md:py-5 border rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer active:scale-95 ${theme === 'light' ? 'bg-white border-borda text-amber-600 hover:bg-amber-50 hover:border-amber-500 hover:shadow-[0_10px_20px_rgba(245,158,11,0.15)]' : 'bg-[#19222c] hover:bg-yellow-500 border-white/5 hover:border-yellow-500 text-yellow-500 hover:text-white hover:shadow-[0_0_20px_rgba(234,179,8,0.4)]'}`}>
                      Dúvida
                   </button>
                   <button onClick={(e) => { e.stopPropagation(); handleReview('acertou'); }} className={`flex-1 py-4 md:py-5 border rounded-2xl font-black text-sm md:text-base transition-all shadow-md cursor-pointer active:scale-95 ${theme === 'light' ? 'bg-white border-borda text-emerald-600 hover:bg-emerald-50 hover:border-emerald-500 hover:shadow-[0_10px_20px_rgba(16,185,129,0.15)]' : 'bg-[#19222c] hover:bg-green-500 border-white/5 hover:border-green-500 text-green-500 hover:text-white hover:shadow-[0_0_20px_rgba(34,197,94,0.4)]'}`}>
                      Acertei
                   </button>
                </div>
              )}

            </div>
            
            {/* MODAL DE MEUS CADERNOS (A Polinização Cruzada) */}
            {isNotebookModalOpen && (
              <div className="fixed inset-0 z-[1000] max-md:z-[90] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsNotebookModalOpen(false)} />
                <div className={`rk-modal-shell bg-superficie border-borda p-5 md:p-6 shadow-2xl z-10 w-full max-w-md md:rounded-[2rem] md:border max-md:rounded-t-3xl max-md:rounded-b-none max-md:pb-12 max-md:pt-5 max-md:border-t animate-in max-md:slide-in-from-bottom md:zoom-in-95 duration-200 transition-colors ${theme === 'light' ? 'bg-white' : 'bg-[#19222c]'}`}>
                  <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-5 shrink-0" />
                  <div className="flex justify-between items-center mb-4">
                    <h3 className={`text-lg md:text-xl font-bold flex items-center gap-2 transition-colors ${theme === 'light' ? 'text-purple-600' : 'text-purple-400'}`}>
                      <FolderOpen size={20} /> Salvar em um Caderno
                    </h3>
                    <button onClick={() => setIsNotebookModalOpen(false)} className="text-opaco hover:text-texto transition cursor-pointer bg-hover p-1.5 rounded-full"><X size={20} /></button>
                  </div>
                  
                  <p className="text-[11px] md:text-sm text-opaco mb-4 transition-colors">Vincule este flashcard a um ou mais cadernos personalizados da sua biblioteca.</p>
                  
                  <div className="flex flex-col gap-2 max-h-[40vh] overflow-y-auto rk-hide-scroll pr-1 mb-4">
                    {availableNotebooks.length === 0 ? (
                       <div className="text-center p-6 border border-dashed border-borda rounded-xl text-opaco text-sm">Você ainda não tem nenhum caderno. Crie um na guia "Meus Cadernos" do seu Painel!</div>
                    ) : (
                      availableNotebooks.map(notebook => {
                        const isLinked = activeItemNotebooks.includes(notebook.id);
                        return (
                          <button 
                            key={notebook.id}
                            onClick={() => toggleNotebookLink(notebook.id)}
                            disabled={isLinkingNotebook}
                            className={`flex items-center justify-between w-full p-3 md:p-4 rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${isLinked ? (theme === 'light' ? 'bg-purple-50 border-purple-300 text-purple-700 shadow-sm' : 'bg-purple-500/10 border-purple-500/50 text-purple-400') : (theme === 'light' ? 'bg-fundo border-borda text-texto hover:bg-hover' : 'bg-superficie border-white/5 text-[#8197a4] hover:bg-white/5')}`}
                          >
                            <span className="font-bold text-sm truncate">{notebook.name}</span>
                            <div className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${isLinked ? (theme === 'light' ? 'bg-purple-600 border-purple-600 text-white' : 'bg-purple-500 border-purple-500 text-white') : 'bg-transparent border-opaco'}`}>
                              {isLinked && <CheckCircle2 size={14} />}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                  
                  <button onClick={() => setIsNotebookModalOpen(false)} className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all cursor-pointer ${theme === 'light' ? 'bg-fundo border border-borda text-texto hover:bg-hover' : 'bg-white/5 text-white hover:bg-white/10 border border-transparent'}`}>Concluir</button>
                </div>
              </div>
            )}
        </div>
      </main>

      {/* BARRA INFERIOR MOBILE DE SALTO RÁPIDO */}
      {isJumpBarOpen && (
        <div className={`rk-mobile-footer md:hidden fixed bottom-0 left-0 right-0 z-40 p-4 border-t flex justify-center transition-colors ${theme === 'light' ? 'bg-white/95 backdrop-blur-xl border-borda' : 'bg-[#19222c]/95 backdrop-blur-xl border-white/5'}`}>
          <div className="w-full max-w-[800px] flex justify-center">
            <PlayerJumpBar
              currentIndex={currentIndex}
              totalItems={items.length}
              itemLabel="card"
              isLight={theme === 'light'}
              accent="orange"
              onJump={handleJumpTo}
              onPrevious={handlePrevious}
              onNext={() => handleJumpTo(currentIndex + 1)}
              onClose={() => setIsJumpBarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* TUTOR POR VOZ DO NOB (MODO PROVA ORAL -> DIÁLOGO LIVRE AO VIRAR) */}
      {nobTutorContext && !editingContext && (
        <NobVoiceTutor
          isOpen={isNobVoiceOpen}
          onClose={() => setIsNobVoiceOpen(false)}
          context={nobTutorContext}
          playerActions={{
            onFlipCard: () => {
              setIsFlipped((prev) => !prev);
              playPlayerSound('flip');
            },
            onReviewFlashcard: handleReview,
            onNextItem: handleSkip,
            onPreviousItem: handlePrevious,
            onToggleAttention: toggleAttention,
          }}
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

    </div>
  );
}