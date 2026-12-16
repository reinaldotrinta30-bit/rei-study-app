'use client';

import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle, Loader2, ArrowRight, SkipForward, Clock, BarChart, Target, SkipBack, Scissors, Bookmark, BookmarkPlus, X, FolderOpen, Pencil } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { calculateElo } from '../utils/algorithms';
import { getErrorNotebookQueue, DAILY_ERROR_LIMIT } from '../utils/studyQueueEngine';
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

interface StudyPlayerProps {
  onExit: () => void;
  config?: any;
}

export default function StudyPlayer({ onExit, config }: StudyPlayerProps) {
  // LEITURA DO TEMA E HIDRATAÇÃO
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  const [items, setItems] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [responses, setResponses] = useState<Record<number, { option: string, isCorrect: boolean }>>({});
  const responsesRef = useRef(responses);
  useEffect(() => { responsesRef.current = responses; }, [responses]);
  const [forceShowExp, setForceShowExp] = useState(false); 
  const [startTime, setStartTime] = useState<number>(0);
  const [isFinished, setIsFinished] = useState(false);
  const [streak, setStreak] = useState(0);

  const [questionStartTime, setQuestionStartTime] = useState<number>(0);
  const [isSavingStats, setIsSavingStats] = useState(false);
  const [isMarkingPlanner, setIsMarkingPlanner] = useState(false);

  // === ESTADOS DA TESOURINHA (ELIMINAÇÃO DE ALTERNATIVAS) ===
  const [crossedOut, setCrossedOut] = useState<Record<string, boolean>>({});
  const [swipeOffsets, setSwipeOffsets] = useState<Record<string, number>>({});
  const [draggingOpt, setDraggingOpt] = useState<string | null>(null);
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });

  // === ESTADOS DA POLINIZAÇÃO CRUZADA (MEUS CADERNOS) ===
  const [isNotebookModalOpen, setIsNotebookModalOpen] = useState(false);
  const [availableNotebooks, setAvailableNotebooks] = useState<any[]>([]);
  const [activeItemNotebooks, setActiveItemNotebooks] = useState<string[]>([]);
  const [isLinkingNotebook, setIsLinkingNotebook] = useState(false);
  const { trackResponse, resetTimer } = useTelemetry('study');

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
    setSelectedOption(null);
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

  const fType = config?.folderType;
  const fId = config?.folderId;
  const fFileId = config?.fileId;
  const fTopicId = config?.topicId;
  const fDiscId = config?.disciplineId;
  const fItemIds = config?.itemIds;

  // MÁGICA: FUNÇÃO DE SAÍDA SEGURA E DO ESCUDO PROTETOR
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

  // =========================================================================
  // MÁGICA: INTERCEPTA O GESTO DE VOLTAR DO ANDROID (SEM LIXO NO HISTÓRICO)
  // =========================================================================
  useEffect(() => {
    // Ativa o escudo protetor do Dashboard
    document.body.classList.add('global-modal-open');

    // Navegador (Consome o popstate natural sem injetar falso histórico)
    const handlePopState = () => {
      if (isEditingRef.current) return;
      handleSafeClose();
    };
    window.addEventListener('popstate', handlePopState);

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
      // Limpeza total da memória
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [handleSafeClose]);

  // === CIRURGIA 1: Carregamento da Fila de Estudos (Offline) ===
  // === CIRURGIA 1: Carregamento da Fila de Estudos (Offline) + Tradutor ===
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
        let qConditions: any[] = [
          Q.where('type', Q.oneOf(['multiple_choice', 'true_false']))
        ];
        let skipDefaultQuery = false;

        if (fType === 'error_notebook') {
          skipDefaultQuery = true;
          const { items: errorQuestions } = await getErrorNotebookQueue({ limit: DAILY_ERROR_LIMIT });

          // Mantém a ordem estratégica (mais reincidentes e antigos primeiro)
          setItems(errorQuestions.map((q: any) => ({
            id: q.id,
            type: q.type,
            content: parseContent(q.content),
            is_attention: q.isAttention,
            discipline_id: q.disciplineId,
            topic_id: q.topicId
          })));
          setStartTime(Date.now());
          setQuestionStartTime(Date.now());
          setIsLoading(false);
          return;
        }
        else if (fType === 'custom_list' && typeof fId === 'string') {
          const idArray = fId.split(',');
          qConditions.push(Q.where('id', Q.oneOf(idArray)));
        }
        else if (fItemIds && fItemIds.length > 0) {
          const idArray = typeof fItemIds === 'string' ? fItemIds.split(',') : fItemIds;
          if (fType === 'daily_challenge' || fType === 'topic') {
             qConditions.push(Q.where('topic_id', Q.oneOf(idArray)));
          } else {
             qConditions.push(Q.where('id', Q.oneOf(idArray)));
          }
        } 
        else if (fType === 'attention') {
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
            let folderConditions = [Q.where('type', Q.oneOf(['multiple_choice', 'true_false']))];
            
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
          // TRADUTOR APLICADO AQUI 👇
          setItems(mixData.map(q => ({ id: q.id, type: q.type, content: parseContent(q.content), is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId })));
          setStartTime(Date.now());
          setQuestionStartTime(Date.now());
          setIsLoading(false);
          return;
        }  
        
        if (!skipDefaultQuery) {
          const data = await database.get('questions').query(...qConditions).fetch();
          // TRADUTOR APLICADO AQUI 👇
          let finalData = data.map((q: any) => ({ id: q.id, type: q.type, content: parseContent(q.content), is_attention: q.isAttention, discipline_id: q.disciplineId, topic_id: q.topicId }));
          
          if (fType === 'custom_list' && typeof fId === 'string') {
            const idArray = fId.split(',');
            finalData = [...finalData].sort((a, b) => idArray.indexOf(a.id) - idArray.indexOf(b.id));
          } else if ((fItemIds && fItemIds.length > 0) || fType === 'error_notebook') {
            finalData = finalData.sort(() => Math.random() - 0.5);
          }

          if (fType === 'daily_challenge' && finalData.length > 10) {
            finalData = finalData.slice(0, 10);
          }

          setItems(finalData);
          setStartTime(Date.now());
          setQuestionStartTime(Date.now());
        }
      } catch (err) { console.error(err); }
      setIsLoading(false);
    }
    loadContent();
  }, [fType, fId, fFileId, fTopicId, fDiscId, fItemIds]);

  const currentItem = items[currentIndex];
  const progress = items.length > 0 ? ((currentIndex + 1) / items.length) * 100 : 0;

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

  const isAnswered = !!responses[currentIndex];
  const activeOption = isAnswered ? responses[currentIndex].option : selectedOption;

  // Carrega nomes de disciplina/tópico e histórico de erros apenas quando o Tutor está aberto
  useEffect(() => {
    if (!isNobVoiceOpen || !currentItem?.id) return;
    let cancelled = false;

    Promise.all([
      resolveContextHierarchyNames({
        disciplineId: currentItem.discipline_id,
        topicId: currentItem.topic_id,
      }),
      fetchQuestionAttemptStats(currentItem.id),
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
  }, [isNobVoiceOpen, currentItem?.id, currentItem?.discipline_id, currentItem?.topic_id]);

  const nobTutorContext = useMemo<NobTutorContext | null>(() => {
    if (!currentItem) return null;
    return {
      itemId: currentItem.id,
      itemKind: currentItem.type === 'true_false' ? 'true_false' : 'multiple_choice',
      sourcePlayer: 'study',
      disciplineId: currentItem.discipline_id ?? null,
      disciplineName: nobMeta.disciplineName,
      topicId: currentItem.topic_id ?? null,
      topicName: nobMeta.topicName,
      prompt: currentItem.content?.prompt || '',
      options: currentItem.content?.options || [],
      correctAnswer: currentItem.content?.correct_answer || [],
      explanation: currentItem.content?.explanation || '',
      isAnswered,
      selectedAnswer: activeOption,
      wasCorrect: isAnswered ? Boolean(responses[currentIndex]?.isCorrect) : null,
      crossedOutOptions: Object.keys(crossedOut).filter((k) => crossedOut[k]),
      previousAttemptsCount: nobMeta.previousAttemptsCount,
      previousErrorsCount: nobMeta.previousErrorsCount,
    };
  }, [currentItem, isAnswered, activeOption, responses, currentIndex, nobMeta, crossedOut]);

  const handleNobExplanationUpdated = useCallback((updatedExplanationHtml: string, itemId: string) => {
    const formatted = parsePlayerContent({ explanation: updatedExplanationHtml }, false).explanation || updatedExplanationHtml;
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, content: { ...item.content, explanation: formatted } }
          : item
      )
    );
    setForceShowExp(true);
  }, []);
  
  const correctCount = Object.values(responses).filter(r => r.isCorrect).length;
  const wrongCount = Object.values(responses).filter(r => !r.isCorrect).length;
  const skippedCount = items.length - (correctCount + wrongCount);

  // === LÓGICA DA TESOURINHA ===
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
    setDraggingOpt(optId);
    setStartPos({ x: e.touches[0].clientX, y: e.touches[0].clientY });
  };

  const handleTouchMove = (e: React.TouchEvent, optId: string) => {
    if (draggingOpt !== optId || isAnswered) return;
    const dx = e.touches[0].clientX - startPos.x;
    const dy = e.touches[0].clientY - startPos.y;

    // Se rolar verticalmente, cancela o drag para permitir o scroll natural da página
    if (Math.abs(dy) > Math.abs(dx) && (swipeOffsets[optId] || 0) < 10) {
       setDraggingOpt(null);
       return;
    }

    // Permite apenas arrastar para a direita
    if (dx > 0) {
      setSwipeOffsets(prev => ({ ...prev, [optId]: Math.min(dx, 80) }));
    }
  };

  const handleTouchEnd = (optId: string) => {
    if (draggingOpt !== optId) return;
    const dx = swipeOffsets[optId] || 0;
    if (dx > 50) { // Limiar de ativação
      toggleCrossOut(optId);
    }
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

 // === CIRURGIA 3: Salvar Estatísticas e ELO (Offline) ===
  const saveAttemptStats = async (questionId: string, correct: boolean, timeSpentMs: number) => {
    setIsSavingStats(true);
    try {
      const notebookTag = fType === 'notebook' ? fId : null;

      await database.write(async () => {
        const qRecord = await database.get('questions').find(questionId);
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
        const { newUserElo, newQuestionElo } = calculateElo(uElo, qElo, correct);

        await qRecord.update((record: any) => { record.eloRating = newQuestionElo; });
        await uRecord.update((record: any) => { 
          record.globalElo = newUserElo; 
          record.totalQuestionsAnswered = (record.totalQuestionsAnswered || 0) + 1; 
        });

        await database.get('question_attempts').create((a: any) => {
          a.itemId = questionId;
          a.isCorrect = correct;
          a.timeSpentMs = timeSpentMs;
          a.notebookId = notebookTag;
        });
      });
    } catch (error) { console.error("Erro ao salvar no motor de estatísticas offline:", error); } 
    finally { setIsSavingStats(false); }
  };

  // === CIRURGIA 4: Polinização de Cadernos (Offline) ===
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

  const handleSubmitAnswer = async (overrideOptId?: string | React.MouseEvent): Promise<boolean> => {
  if (responsesRef.current[currentIndex]) return true;
  const chosen = typeof overrideOptId === 'string' ? overrideOptId : selectedOption;
  if (!chosen || !currentItem) return false;
  if (chosen !== selectedOption) setSelectedOption(chosen);
  const correctAns = currentItem?.content?.correct_answer?.[0];
  const isAnsCorrect = chosen === correctAns;
  const timeSpent = Date.now() - questionStartTime;

  const nextResponses = { ...responsesRef.current, [currentIndex]: { option: chosen, isCorrect: isAnsCorrect } };
  responsesRef.current = nextResponses;
  setResponses(nextResponses);
  setStreak(prev => (isAnsCorrect ? prev + 1 : 0));
  playPlayerSound(isAnsCorrect ? 'correct' : 'wrong');

  // Dispara a telemetria silenciosa
  trackResponse('geral', 'geral', isAnsCorrect);
  if (config?.gamifiedRun && currentItem?.id) {
    recordGamifiedProgressStep(config.gamifiedRun, {
      itemId: currentItem.id,
      itemType: 'question',
      isCorrect: isAnsCorrect,
    });
  }

  await saveAttemptStats(currentItem.id, isAnsCorrect, timeSpent);
  return true;
};

  const handleSkip = () => {
    setForceShowExp(false);
    handleNext(); 
  };

  // === CIRURGIA 5: Concluir Missão na Agenda (Offline) ===
  const finishSession = async () => {
     setIsFinished(true);
     setIsMarkingPlanner(true);
     try {
       const answeredIndexes = Object.keys(responsesRef.current).map(Number);
       const answeredTopics = answeredIndexes.map(i => items[i]?.topic_id).filter(Boolean);
       const uniqueTopics = [...new Set(answeredTopics)];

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
    setForceShowExp(false);
    setCrossedOut({}); // Limpa a tesourinha para a próxima questão
    if (currentIndex < items.length - 1) {
      setCurrentIndex(prev => prev + 1);
      setSelectedOption(null); 
      setQuestionStartTime(Date.now()); 
      resetTimer(); // Prepara cronômetro para a nova questão
    } else {
      finishSession();
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setForceShowExp(false);
      setCrossedOut({}); // Limpa a tesourinha para a questão anterior
      setCurrentIndex(prev => prev - 1);
      setSelectedOption(null); 
      setQuestionStartTime(Date.now()); 
      resetTimer(); // Prepara cronômetro para a questão anterior
    }
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setSelectedOption(null);
    setResponses({});
    setStreak(0);
    setIsFinished(false);
    setForceShowExp(false);
    setCrossedOut({}); // Limpa a tesourinha
    setStartTime(Date.now());
    setQuestionStartTime(Date.now());
  };

  usePlayerShortcuts({
    enabled: !isLoading && !isFinished && !editingContext && !!currentItem,
    mode: 'question',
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
    onConfirmAnswer: handleSubmitAnswer,
    onCrossOutSelected: () => {
      if (selectedOption) toggleCrossOut(selectedOption);
    },
  });

  const formatTime = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  if (isLoading) return <div className={`h-screen w-screen flex items-center justify-center transition-colors ${isLight ? 'bg-fundo text-sky-600' : 'bg-[#0f171e] text-[#00a8e1]'}`}><Loader2 size={48} className="animate-spin" /></div>;

  if (items.length === 0) {
    return (
      <div className={`h-screen w-screen flex flex-col items-center justify-center p-6 text-center transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-6 transition-colors ${isLight ? 'bg-white border border-borda shadow-sm' : 'bg-[#19222c]'}`}><AlertCircle size={40} className="text-opaco" /></div>
        <h2 className="text-2xl font-bold mb-2 transition-colors">Nenhuma questão encontrada</h2>
        <button onClick={handleSafeClose} className={`px-6 py-3 font-bold rounded-xl mt-6 cursor-pointer shadow-sm transition-colors text-white ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}>Voltar ao Painel</button>
      </div>
    );
  }

  // ==========================================
  // TELA DE RESULTADOS (PADRÃO GRID)
  // ==========================================
  if (isFinished) {
    const timeSpent = Date.now() - startTime;
    const totalAnswered = correctCount + wrongCount;
    const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;

    return (
      <div className={`rk-player-root h-[100dvh] w-screen flex flex-col font-sans overflow-hidden relative transition-colors ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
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

        .question-content ul, .question-explanation ul { list-style-type: disc !important; padding-left: 1.5rem !important; }
        .question-content ol, .question-explanation ol { list-style-type: decimal !important; padding-left: 1.5rem !important; }
        
        /* Ajuste fino de tipografia no modo Claro para a questão ser perfeitamente legível */
        ${isLight ? `
        ` : ''}

        /* MÁGICA: Controle exato de parágrafos para matar os espaços fantasmas */
        .question-content p, .question-explanation p { margin-bottom: 0.75rem; }
        .question-content p:last-child, .question-explanation p:last-child { margin-bottom: 0; }
        .question-content img, .question-explanation img { margin: 1.5rem auto !important; }
      `}} />
        
        <header className={`rk-player-header grid grid-cols-3 items-center p-4 md:p-6 border-b z-20 shrink-0 transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#19222c] border-white/5'}`}>
          <div className="flex justify-start">
            <button type="button" onClick={handleSafeClose} className="rk-res-back-btn flex items-center gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold">
              <ArrowLeft size={20} /> <span className="hidden md:inline">Voltar ao Painel</span>
            </button>
          </div>
          <div className="flex justify-center">
            <span className="rk-res-header-title font-black tracking-wider flex items-center gap-2 transition-colors text-texto text-sm md:text-base whitespace-nowrap">
              {isMarkingPlanner ? <Loader2 size={16} className={`animate-spin ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}/> : <BarChart className={isLight ? 'text-sky-600' : 'text-[#00a8e1]'} size={20} />} 
              RESULTADO
            </span>
          </div>
          <div className="flex justify-end"></div>
        </header>

        <main className="flex-1 overflow-y-auto flex flex-col items-center p-4 md:p-6 rk-hide-scroll">
          <div className={`rk-card rk-res-card w-full max-w-[800px] my-auto p-6 md:p-10 rounded-[2rem] border shadow-xl animate-in zoom-in-95 transition-colors ${isLight ? 'bg-superficie border-borda shadow-[0_20px_60px_rgba(0,0,0,0.05)]' : 'bg-[#19222c] border-white/5 shadow-2xl'}`}>
            <div className="text-center mb-8 md:mb-10">
              <h2 className="text-2xl md:text-4xl font-black mb-2 transition-colors text-texto">Sessão Concluída!</h2>
              <p className="text-sm md:text-base text-opaco transition-colors">Aqui está o resumo do seu desempenho nesta rodada.</p>
              {!isMarkingPlanner && <p className={`rk-res-status-badge font-bold text-[10px] md:text-xs mt-3 uppercase tracking-widest inline-block px-3 py-1 rounded-lg transition-colors ${isLight ? 'text-emerald-700 bg-emerald-100' : 'text-green-500 bg-green-500/10'}`}>Agenda do Dia Atualizada</p>}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6 md:mb-8">
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <Target size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>{accuracy}%</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Acerto</span>
              </div>
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <CheckCircle2 size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${isLight ? 'text-emerald-600' : 'text-green-500'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${isLight ? 'text-emerald-600' : 'text-green-500'}`}>{correctCount}</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Acertos</span>
              </div>
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <XCircle size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${isLight ? 'text-red-600' : 'text-red-500'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${isLight ? 'text-red-600' : 'text-red-500'}`}>{wrongCount}</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Erros</span>
              </div>
              <div className={`rk-res-kpi p-4 md:p-6 rounded-2xl border flex flex-col items-center justify-center transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5'}`}>
                <SkipForward size={24} className={`mb-1 md:mb-2 transition-colors md:w-8 md:h-8 ${isLight ? 'text-amber-500' : 'text-yellow-500'}`} />
                <span className={`text-2xl md:text-4xl font-black tabular-nums transition-colors ${isLight ? 'text-amber-600' : 'text-yellow-500'}`}>{skippedCount}</span>
                <span className="text-[9px] md:text-xs uppercase font-bold text-opaco tracking-widest mt-1 md:mt-2 transition-colors">Puladas</span>
              </div>
            </div>

            <div className={`rk-res-time-box flex items-center justify-center gap-2 md:gap-3 py-3 md:py-4 rounded-xl border mb-6 md:mb-8 font-semibold text-sm md:text-base transition-colors ${isLight ? 'bg-white border-borda text-texto shadow-sm' : 'bg-[#0f171e] border-white/5 text-[#8197a4]'}`}>
              <Clock size={18} className="text-opaco md:w-5 md:h-5" /> Tempo de Estudo: <strong className="text-base md:text-lg font-black tabular-nums transition-colors text-texto">{formatTime(timeSpent)}</strong>
            </div>

            <div className="flex flex-col md:flex-row gap-3 md:gap-4">
              <button type="button" onClick={handleRestart} className={`rk-res-btn-sec w-full md:flex-1 py-3.5 md:py-4 font-bold rounded-xl text-sm md:text-base transition-all cursor-pointer shadow-sm border ${isLight ? 'bg-white text-opaco hover:text-texto hover:bg-hover border-borda' : 'bg-white/5 text-white hover:bg-white/10 border-transparent'}`}>Fazer Novamente</button>
              <button type="button" onClick={handleSafeClose} className={`rk-res-btn-primary w-full md:flex-1 py-3.5 md:py-4 font-black rounded-xl text-sm md:text-base transition-all cursor-pointer text-white shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_0_20px_rgba(0,168,225,0.4)]'}`}>Concluir Estudo</button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const isCompactOptions =
    (currentItem?.content?.options || []).length >= 2 &&
    (currentItem?.content?.options || []).every(
      (o: any) => String(o.text || '').replace(/<[^>]*>/g, '').trim().length <= 55
    );
  const companionStatus: 'idle' | 'correct' | 'wrong' = !isAnswered
    ? 'idle'
    : responses[currentIndex]?.isCorrect
    ? 'correct'
    : 'wrong';

  // ==========================================
  // PLAYER DE RESOLUÇÃO (QUESTÕES)
  // ==========================================
  return (
    <div className={`rk-player-root flex flex-col h-[100dvh] w-screen font-sans overflow-hidden transition-colors ${isLight ? 'bg-white md:bg-fundo text-texto' : 'bg-[#19222c] md:bg-[#0f171e] text-white'}`}>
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

        .question-content ul, .question-explanation ul { list-style-type: disc !important; padding-left: 1.5rem !important; }
        .question-content ol, .question-explanation ol { list-style-type: decimal !important; padding-left: 1.5rem !important; }
        
        /* Ajuste fino de tipografia no modo Claro para a questão ser perfeitamente legível */
        ${isLight ? `
          .question-content, .question-explanation { color: var(--color-texto); font-weight: 500; }
          .question-content strong, .question-explanation strong { color: #111827; }
        ` : ''}
      `}} />
      
      {/* CABEÇALHO SÓLIDO E ESTRATÉGICO (Barra de progresso na borda inferior) */}
      <header className={`rk-player-header relative flex justify-between items-center p-3 md:p-6 pb-4 md:pb-6 z-30 shrink-0 transition-colors ${isLight ? 'bg-white shadow-sm' : 'bg-[#19222c] shadow-md'}`}>
        
        {/* Barra de Progresso (Borda Inferior Absoluta) */}
        <div className={`absolute bottom-0 left-0 right-0 h-1 md:h-1.5 w-full transition-colors ${isLight ? 'bg-superficie border-t border-borda' : 'bg-[#0f171e] border-t border-white/5'}`}>
           <div className={`h-full transition-all duration-300 ${isLight ? 'bg-sky-600' : 'bg-[#00a8e1]'}`} style={{ width: `${progress}%` }} />
        </div>

        {/* Lado Esquerdo: Botão Sair */}
        <div className="flex shrink-0 justify-start md:flex-1 min-w-0">
          <button onClick={handleSafeClose} className="flex items-center gap-1.5 md:gap-2 text-opaco hover:text-texto transition-colors cursor-pointer font-bold pr-2 md:pr-0">
            <ArrowLeft size={20} /> <span className="hidden md:inline">Sair</span>
          </button>
        </div>
        
        {/* Centro: Contagem de Questões (Duplo toque abre/fecha Ir para questão) */}
        <div className="flex-1 flex justify-start md:justify-center items-center shrink-0 pl-2 md:pl-2">
           <button
             type="button"
             onClick={handleCounterTap}
             title="Clique duas vezes para ir direto a uma questão"
             className={`px-2 py-1 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-widest transition-all whitespace-nowrap select-none touch-manipulation cursor-pointer ${
               isJumpBarOpen
                 ? isLight
                   ? 'bg-sky-100 text-sky-700 ring-1 ring-sky-400'
                   : 'bg-white/15 text-white ring-1 ring-white/30'
                 : 'text-opaco hover:text-texto'
             }`}
           >
             Questão {currentIndex + 1} de {items.length}
           </button>
        </div>

        {/* Lado Direito: Ações e Contadores */}
        <div className="flex-1 flex items-center justify-end gap-1.5 md:gap-3 text-opaco font-bold text-xs md:text-sm transition-colors min-w-0">
           {isSavingStats && <Loader2 size={14} className="animate-spin text-opaco mr-1" />}
           
           <div className="flex items-center gap-1">
             <CheckCircle2 size={14} className={`md:w-4 md:h-4 ${isLight ? 'text-emerald-600' : 'text-green-500'}`} /> <span className="text-texto">{correctCount}</span>
           </div>
           <div className="flex items-center gap-1 ml-0.5 md:ml-1">
             <XCircle size={14} className={`md:w-4 md:h-4 ${isLight ? 'text-red-600' : 'text-red-500'}`} /> <span className="text-texto">{wrongCount}</span>
           </div>
           
           <div className="w-px h-4 md:h-5 bg-borda mx-1 md:mx-2 transition-colors"></div>
           
           {currentItem && (
             <div className="flex items-center gap-1 md:gap-2">
               <PlayerThemePickerButton isLight={isLight} />
               {/* NOVO: Botão de Polinização (Cadernos) */}
               <button 
                 onClick={handleOpenNotebookModal}
                 className={`p-1.5 md:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center border shadow-sm ${activeItemNotebooks.length > 0 ? (isLight ? 'text-purple-600 bg-purple-50 border-purple-200' : 'text-purple-400 bg-purple-500/10 border-purple-500/30') : (isLight ? 'text-opaco hover:text-purple-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-purple-400 hover:bg-white/5 border-transparent')}`}
                 title="Salvar em um Caderno"
               >
                 {activeItemNotebooks.length > 0 ? <Bookmark size={18} className={`md:w-5 md:h-5 ${isLight ? 'fill-purple-100' : 'fill-purple-500/20'}`}/> : <BookmarkPlus size={18} className="md:w-5 md:h-5"/>}
               </button>

               {/* Atenção */}
               <button 
                 onClick={toggleAttention}
                 className={`p-1.5 md:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center shadow-sm border ${currentItem.is_attention ? (isLight ? 'text-red-600 bg-red-50 border-red-200' : 'text-red-500 bg-red-500/10 border-red-500/30 shadow-[0_0_15px_rgba(239,68,68,0.2)]') : (isLight ? 'text-opaco hover:text-red-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-red-400 hover:bg-white/5 border-transparent')}`}
                 title={currentItem.is_attention ? 'Remover da Atenção' : 'Marcar como Atenção'}
               >
                 <AlertCircle size={18} className={`md:w-5 md:h-5 ${currentItem.is_attention ? (isLight ? 'fill-red-100' : 'fill-red-500/20') : ''}`} />
               </button>
               {/* Editar Item */}
               <button
                 onClick={handleOpenQuickEdit}
                 className={`p-1.5 md:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center shadow-sm border ${isLight ? 'text-opaco hover:text-sky-600 hover:bg-hover border-transparent hover:border-borda' : 'text-[#8197a4] hover:text-[#00a8e1] hover:bg-white/5 border-transparent'}`}
                 title="Editar questão"
               >
                 <Pencil size={18} className="md:w-5 md:h-5" />
               </button>
             </div>
           )}
        </div>
      </header>

      {/* ÁREA DE CONTEÚDO (Scroll independente) */}
      <main className="flex-1 flex flex-col overflow-hidden relative z-10">
        <div className="flex-1 overflow-y-auto rk-hide-scroll flex flex-col items-center p-0 md:p-8">
            
            <div className={`rk-player-shell w-full max-w-[800px] flex flex-col flex-1 md:flex-none transition-colors border-x-0 border-y-0 rounded-none min-h-full md:min-h-0 md:border md:rounded-3xl md:h-fit ${isLight ? 'bg-white md:border-borda md:shadow-[0_10px_40px_rgba(0,0,0,0.05)]' : 'bg-[#19222c] md:border-white/5 md:shadow-2xl'}`}>
              
              <PlayerCompanionBanner
                status={companionStatus}
                streak={streak}
                questionIndex={currentIndex}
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
                   <div 
                      className="text-[15px] md:text-[17px] font-normal leading-[1.75] tracking-[0.01em] break-words question-content transition-colors"
                      dangerouslySetInnerHTML={{ __html: currentItem.content.prompt }}
                   />
                </div>
              </div>

              <div className="rk-options-wrapper px-5 md:px-8 pt-0 pb-6 flex flex-col gap-6 md:gap-8 w-full">
                 <div className={`rk-options-grid ${isCompactOptions ? 'rk-options-compact' : ''} flex flex-col gap-2 md:gap-3 w-full`}>
                    {(currentItem?.content?.options || []).map((opt: any) => {
                      const isOptSelected = activeOption === opt.id;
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
                         if (isLight) optClasses += isOptSelected ? "bg-sky-50 border-sky-500 shadow-md cursor-pointer scale-[1.01]" : `bg-superficie border-borda ${!isCrossedOut ? 'hover:border-borda-forte cursor-pointer active:scale-[0.98] hover:bg-hover hover:shadow-md' : 'cursor-default'}`;
                         else optClasses += isOptSelected ? "bg-[#00a8e1]/10 border-[#00a8e1] cursor-pointer shadow-sm" : `bg-[#0f171e] border-white/5 ${!isCrossedOut ? 'hover:border-white/20 cursor-pointer active:scale-[0.98] hover:bg-white/5' : 'cursor-default'}`;
                      } else {
                        if (isOptCorrect) {
                           optClasses += isLight ? "bg-emerald-50 border-emerald-500 shadow-md" : "bg-green-500/10 border-green-500 shadow-[0_0_20px_rgba(34,197,94,0.15)]";
                        }
                        else if (isOptSelected && !isOptCorrect) {
                           optClasses += isLight ? "bg-red-50 border-red-500 opacity-90" : "bg-red-500/10 border-red-500 opacity-80";
                        }
                        else {
                           optClasses += isLight ? "bg-superficie border-borda opacity-50" : "bg-[#0f171e] border-white/5 opacity-40";
                        }
                      }
                      
                      return (
                        <div key={opt.id} className="relative w-full group flex items-center">
                          
                          {!isAnswered && (
                            <button 
                              onClick={(e) => toggleCrossOut(opt.id, e)}
                              className={`hidden md:flex absolute -left-8 w-8 h-8 items-center justify-center rounded-full transition-all duration-300 opacity-0 group-hover:opacity-100 cursor-pointer shadow-sm border ${isCrossedOut ? (isLight ? 'bg-red-50 text-red-600 border-red-200' : 'bg-red-500/20 text-red-500 border-red-500/30') : (isLight ? 'bg-white text-opaco hover:text-red-500 hover:border-red-200' : 'bg-superficie text-opaco hover:text-red-400 hover:border-red-500/30')}`}
                              title={isCrossedOut ? 'Desfazer corte' : 'Eliminar alternativa'}
                            >
                              <Scissors size={14} />
                            </button>
                          )}

                          {!isAnswered && (
                            <div className={`md:hidden absolute inset-0 rounded-2xl flex items-center px-4 transition-opacity ${swipeOffsets[opt.id] ? 'opacity-100' : 'opacity-0'} ${isLight ? 'bg-red-50' : 'bg-red-500/10'}`}>
                               <Scissors size={20} className={isLight ? 'text-red-500' : 'text-red-400'} />
                            </div>
                          )}

                          <div 
                             onTouchStart={(e) => handleTouchStart(e, opt.id)}
                             onTouchMove={(e) => handleTouchMove(e, opt.id)}
                             onTouchEnd={() => handleTouchEnd(opt.id)}
                             onTouchCancel={() => handleTouchEnd(opt.id)}
                             onClick={() => handleSelectOption(opt.id)} 
                             style={{ transform: `translateX(${swipeOffsets[opt.id] || 0}px)`, touchAction: 'pan-y' }}
                             className={`${optClasses} ${draggingOpt === opt.id ? '' : 'transition-all duration-300'}`}
                          >
                            <div className={`rk-option-badge w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center shrink-0 font-bold text-xs md:text-sm border mt-0.5 md:mt-0.5 transition-colors ${
                              !isAnswered && isOptSelected ? (isLight ? 'bg-sky-600 text-white border-sky-600' : 'bg-[#00a8e1] text-white border-[#00a8e1]') :
                              isAnswered && isOptCorrect ? (isLight ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-green-500 text-white border-green-500') :
                              isAnswered && isOptSelected && !isOptCorrect ? (isLight ? 'bg-red-500 text-white border-red-500' : 'bg-red-500 text-white border-red-500') :
                              (isLight ? 'bg-white text-opaco border-borda shadow-sm' : 'bg-transparent text-[#8197a4] border-white/10')
                            }`}>
                              {isAnswered && isOptCorrect ? <CheckCircle2 size={14} className="md:w-4 md:h-4"/> : isAnswered && isOptSelected && !isOptCorrect ? <XCircle size={14} className="md:w-4 md:h-4"/> : opt.id}
                            </div>
                            
                            <div className="flex-1 min-w-0 flex items-center min-h-[28px] md:min-h-[32px]">
                              <span 
                                 className={`question-option-text text-sm md:text-base leading-relaxed block break-words transition-colors w-full ${!isAnswered && isOptSelected ? (isLight ? 'text-sky-900 font-bold' : 'text-white') : (isLight ? 'text-texto' : 'text-[#8197a4]')} ${isCrossedOut ? 'line-through' : ''}`}
                                 dangerouslySetInnerHTML={{ __html: opt.text }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                 </div>

                 {isAnswered && currentItem.content.explanation && (
                    <div className="animate-in fade-in slide-in-from-top-4 w-full">
                       <div className={`rk-feedback-panel p-5 md:p-6 rounded-2xl border shadow-inner w-full min-w-0 transition-colors ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                         
                         <div className="flex items-center justify-between">
                           <h4 className={`text-xs md:text-sm font-bold uppercase tracking-wider flex items-center gap-1.5 md:gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-[#8197a4]'}`}>
                             <Target size={14} className="md:w-4 md:h-4"/> Comentário da Questão
                           </h4>
                           {responses[currentIndex]?.isCorrect && !forceShowExp && (
                             <button 
                                onClick={() => setForceShowExp(true)} 
                                className={`font-bold text-[10px] md:text-xs px-3 py-1.5 md:px-4 md:py-2 rounded-lg transition-colors cursor-pointer shadow-sm border ${isLight ? 'bg-white text-sky-600 border-sky-100 hover:border-sky-300' : 'text-[#00a8e1] hover:text-sky-400 bg-[#00a8e1]/10 hover:bg-[#00a8e1]/20 border-transparent'}`}
                             >
                               Revelar
                             </button>
                           )}
                         </div>
                         
                         {(!responses[currentIndex]?.isCorrect || forceShowExp) && (
                           <div 
                              className={`text-xs md:text-sm leading-relaxed break-words question-explanation mt-3 md:mt-4 pt-3 md:pt-4 border-t transition-colors ${isLight ? 'border-borda text-texto' : 'text-white/90 border-white/5'}`}
                              dangerouslySetInnerHTML={{ __html: currentItem.content.explanation }}
                           />
                         )}

                       </div>
                    </div>
                 )}
                 
                 <div className="hidden md:flex justify-end pt-2 w-full">
                   {isJumpBarOpen ? (
                     <PlayerJumpBar
                       currentIndex={currentIndex}
                       totalItems={items.length}
                       itemLabel="questão"
                       isLight={isLight}
                       accent="sky"
                       onJump={handleJumpTo}
                       onPrevious={handlePrevious}
                       onNext={() => handleJumpTo(currentIndex + 1)}
                       onClose={() => setIsJumpBarOpen(false)}
                     />
                   ) : isAnswered ? (
                      <button onClick={handleNext} className={`py-2.5 px-8 text-white font-bold rounded-full transition-all flex justify-center items-center gap-2 cursor-pointer text-sm shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>
                         {currentIndex < items.length - 1 ? 'Próxima Questão' : 'Ver Resultados'} <ArrowRight size={16} />
                      </button>
                   ) : (
                      <button onClick={handleSubmitAnswer} disabled={!selectedOption} className={`py-2.5 px-8 text-white font-bold rounded-full transition-all disabled:opacity-30 disabled:shadow-none cursor-pointer flex justify-center items-center text-sm shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>
                         Confirmar Resposta
                      </button>
                   )}
                 </div>

                 <div className="h-28 w-full shrink-0 md:hidden" />
              </div>
            </div>
        </div>
      </main>

      <div className={`rk-mobile-footer md:hidden absolute bottom-0 left-0 right-0 z-40 p-4 border-t shrink-0 flex justify-center pointer-events-none transition-colors ${isLight ? 'bg-white/90 backdrop-blur-xl border-borda' : 'bg-[#19222c]/90 backdrop-blur-xl border-white/5'}`}>
         <div className="w-full max-w-[800px] flex justify-center pointer-events-auto">
           {isJumpBarOpen ? (
             <PlayerJumpBar
               currentIndex={currentIndex}
               totalItems={items.length}
               itemLabel="questão"
               isLight={isLight}
               accent="sky"
               onJump={handleJumpTo}
               onPrevious={handlePrevious}
               onNext={() => handleJumpTo(currentIndex + 1)}
               onClose={() => setIsJumpBarOpen(false)}
             />
           ) : isAnswered ? (
              <button onClick={handleNext} className={`w-full py-3.5 text-white font-black rounded-xl transition-all flex justify-center items-center gap-2 cursor-pointer text-base shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>
                 {currentIndex < items.length - 1 ? 'Próxima Questão' : 'Ver Resultados'} <ArrowRight size={20} />
              </button>
           ) : (
              <button onClick={handleSubmitAnswer} disabled={!selectedOption} className={`w-full py-3.5 text-white font-black rounded-xl transition-all disabled:opacity-30 disabled:shadow-none cursor-pointer flex justify-center items-center text-base shadow-md active:scale-[0.98] ${isLight ? 'bg-sky-700 hover:bg-sky-800 shadow-sky-700/30' : 'bg-[#0284c7] hover:bg-[#0369a1] shadow-[0_0_20px_rgba(2,132,199,0.4)]'}`}>Confirmar Resposta</button>
           )}
         </div>
      </div>

      {/* MODAL DE MEUS CADERNOS (A Polinização Cruzada) */}
      {isNotebookModalOpen && (
        <div className="fixed inset-0 z-[1000] max-md:z-[90] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsNotebookModalOpen(false)} />
          <div className={`rk-modal-shell bg-superficie border-borda p-5 md:p-6 shadow-2xl z-10 w-full max-w-md md:rounded-[2rem] md:border max-md:rounded-t-3xl max-md:rounded-b-none max-md:pb-12 max-md:pt-5 max-md:border-t animate-in max-md:slide-in-from-bottom md:zoom-in-95 duration-200 transition-colors ${isLight ? 'bg-white' : 'bg-[#19222c]'}`}>
            <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-5 shrink-0" />
            <div className="flex justify-between items-center mb-4">
              <h3 className={`text-lg md:text-xl font-bold flex items-center gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}>
                <FolderOpen size={20} /> Salvar em um Caderno
              </h3>
              <button onClick={() => setIsNotebookModalOpen(false)} className="text-opaco hover:text-texto transition cursor-pointer bg-hover p-1.5 rounded-full"><X size={20} /></button>
            </div>
            
            <p className="text-[11px] md:text-sm text-opaco mb-4 transition-colors">Vincule esta questão a um ou mais cadernos personalizados da sua biblioteca.</p>
            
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
                      className={`flex items-center justify-between w-full p-3 md:p-4 rounded-xl border transition-all cursor-pointer disabled:opacity-50 ${isLinked ? (isLight ? 'bg-purple-50 border-purple-300 text-purple-700 shadow-sm' : 'bg-purple-500/10 border-purple-500/50 text-purple-400') : (isLight ? 'bg-fundo border-borda text-texto hover:bg-hover' : 'bg-superficie border-white/5 text-[#8197a4] hover:bg-white/5')}`}
                    >
                      <span className="font-bold text-sm truncate">{notebook.name}</span>
                      <div className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${isLinked ? (isLight ? 'bg-purple-600 border-purple-600 text-white' : 'bg-purple-500 border-purple-500 text-white') : 'bg-transparent border-opaco'}`}>
                        {isLinked && <CheckCircle2 size={14} />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            
            <button onClick={() => setIsNotebookModalOpen(false)} className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all cursor-pointer ${isLight ? 'bg-fundo border border-borda text-texto hover:bg-hover' : 'bg-white/5 text-white hover:bg-white/10 border border-transparent'}`}>Concluir</button>
          </div>
        </div>
      )}

      {/* TUTOR POR VOZ DO NOB (ORBE FLUTUANTE + GAVETA SOB DEMANDA) */}
      {nobTutorContext && !editingContext && (
        <NobVoiceTutor
          isOpen={isNobVoiceOpen}
          onClose={() => setIsNobVoiceOpen(false)}
          context={nobTutorContext}
          playerActions={{
            onSelectOption: (optId) => handleSelectOption(optId, true),
            onDeselectOption: () => {
              if (!isAnswered) setSelectedOption(null);
            },
            onToggleCrossOut: (optId, forceState) => toggleCrossOut(optId, undefined, forceState),
            onConfirmAnswer: (optId) => handleSubmitAnswer(optId),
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

    </div>
  );
}