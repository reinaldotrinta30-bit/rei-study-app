'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Play,
  Target,
  Loader2,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronRight,
  Timer,
  Folder,
  Filter,
  BrainCircuit,
  Search,
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface SimuladoConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTrack: string | null;
  initialFolderId?: string | null;
  folderType?: string;
  onStart: (config: any) => void;
}

export default function SimuladoConfigModal({
  isOpen,
  onClose,
  activeTrack,
  initialFolderId,
  folderType,
  onStart,
}: SimuladoConfigModalProps) {
  // LEITURA DO TEMA E HIDRATAÇÃO
  const [isMounted, setIsMounted] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  useEffect(() => {
    setIsMounted(true);
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, [isOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    window.addEventListener('reino_system_theme_updated', handleThemeEvent);
    return () => window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
  }, []);

  // MÁGICA: FUNÇÃO DE SAÍDA SEGURA E DO ESCUDO PROTETOR
  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onClose();
  }, [onClose]);

  // =========================================================================
  // MÁGICA: INTERCEPTA O GESTO DE VOLTAR DO ANDROID (SEM LIXO NO HISTÓRICO)
  // =========================================================================
  useEffect(() => {
    if (!isOpen) return;

    document.body.classList.add('global-modal-open');

    const handlePopState = () => {
      handleSafeClose();
    };
    window.addEventListener('popstate', handlePopState);

    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
          handleSafeClose();
        });
      } catch {}
    };
    setupNativeBack();

    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [isOpen, handleSafeClose]);

  const isAttention = folderType === 'attention' || initialFolderId === 'attention';

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [disciplines, setDisciplines] = useState<any[]>([]);

  const [expandedDisc, setExpandedDisc] = useState<string[]>([]);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [selectedDisciplines, setSelectedDisciplines] = useState<string[]>([]);

  // === ESTADOS PARA CADERNOS ===
  const [sourceTab, setSourceTab] = useState<'track' | 'notebooks'>('track');
  const [searchTerm, setSearchTerm] = useState('');
  const [notebooks, setNotebooks] = useState<any[]>([]);
  const [expandedNotebooks, setExpandedNotebooks] = useState<string[]>([]);
  const [selectedNotebooks, setSelectedNotebooks] = useState<string[]>([]);
  const [selectedSubNotebooks, setSelectedSubNotebooks] = useState<string[]>([]);

  const [qLimit, setQLimit] = useState<number | ''>(20);
  const [fLimit, setFLimit] = useState<number | ''>(10);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | ''>('');

  const [selectedTypes, setSelectedTypes] = useState<string[]>([
    'multiple_choice',
    'true_false',
    'flashcard',
  ]);
  const [questionSource, setQuestionSource] = useState<'all' | 'unseen' | 'errors'>('all');

  // === CIRURGIA 1: Carregamento de Disciplinas, Tópicos e CADERNOS (Offline) ===
  useEffect(() => {
    if (!isOpen) return;
    async function fetchData() {
      setLoading(true);
      try {
        let dConditions: any[] = [];
        if (activeTrack) dConditions.push(Q.where('track_id', activeTrack));

        const disciplinesData = await database
          .get('disciplines')
          .query(...dConditions, Q.sortBy('name', Q.asc))
          .fetch();
        const discIds = disciplinesData.map((d: any) => d.id);
        const topicsData =
          discIds.length > 0
            ? await database
                .get('topics')
                .query(Q.where('discipline_id', Q.oneOf(discIds)), Q.sortBy('name', Q.asc))
                .fetch()
            : [];

        const formattedData = disciplinesData.map((d: any) => {
          const discTops = topicsData
            .filter((t: any) => t.disciplineId === d.id)
            .map((t: any) => ({ id: t.id, name: t.name, discipline_id: t.disciplineId }));
          return { id: d.id, name: d.name, track_id: d.trackId, topics: discTops };
        });
        setDisciplines(formattedData);

        const nbsData = await database
          .get('notebooks')
          .query(Q.sortBy('name', Q.asc))
          .fetch();
        const rootNbs = nbsData.filter((n: any) => !n.parentId);
        const formattedNbs = rootNbs.map((root: any) => ({
          id: root.id,
          name: root.name,
          subNotebooks: nbsData
            .filter((n: any) => n.parentId === root.id)
            .map((sub: any) => ({ id: sub.id, name: sub.name })),
        }));
        setNotebooks(formattedNbs);

        if (initialFolderId && initialFolderId !== 'attention') {
          const isTopic = formattedData.some((d) =>
            d.topics.some((t: any) => t.id === initialFolderId)
          );
          const isDisc = formattedData.some((d) => d.id === initialFolderId);
          const isSubNb = formattedNbs.some((r) =>
            r.subNotebooks.some((s: any) => s.id === initialFolderId)
          );
          const isRootNb = formattedNbs.some((r) => r.id === initialFolderId);

          if (isTopic || isDisc) {
            setSourceTab('track');
            if (isTopic) {
              setSelectedTopics([initialFolderId]);
              const parentDisc = formattedData.find((d) =>
                d.topics.some((t: any) => t.id === initialFolderId)
              );
              if (parentDisc) setExpandedDisc([parentDisc.id]);
            } else {
              setSelectedDisciplines([initialFolderId]);
              setExpandedDisc([initialFolderId]);
            }
          } else if (isSubNb || isRootNb) {
            setSourceTab('notebooks');
            if (isSubNb) {
              setSelectedSubNotebooks([initialFolderId]);
              const parent = formattedNbs.find((r) =>
                r.subNotebooks.some((s: any) => s.id === initialFolderId)
              );
              if (parent) setExpandedNotebooks([parent.id]);
            } else {
              setSelectedNotebooks([initialFolderId]);
              setExpandedNotebooks([initialFolderId]);
            }
          }
        } else {
          setSelectedTopics([]);
          setSelectedDisciplines([]);
          setSelectedSubNotebooks([]);
          setSelectedNotebooks([]);
          if (formattedData && formattedData.length > 0) setExpandedDisc([formattedData[0].id]);
        }
      } catch (err) {
        console.error('Erro ao carregar diretórios do simulado offline:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [isOpen, activeTrack, initialFolderId]);

  const toggleDiscipline = (id: string) =>
    setSelectedDisciplines((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  const toggleTopic = (id: string) =>
    setSelectedTopics((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  const toggleType = (type: string) =>
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );

  const toggleNotebook = (id: string) =>
    setSelectedNotebooks((prev) =>
      prev.includes(id) ? prev.filter((n) => n !== id) : [...prev, id]
    );
  const toggleSubNotebook = (id: string) =>
    setSelectedSubNotebooks((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );

  // === CIRURGIA 2: Motor de Geração do Simulado (Híbrido - Trilhas + Cadernos) ===
  const handleGenerate = async () => {
    if (
      !isAttention &&
      selectedDisciplines.length === 0 &&
      selectedTopics.length === 0 &&
      selectedNotebooks.length === 0 &&
      selectedSubNotebooks.length === 0
    )
      return alert('Selecione pelo menos uma pasta, assunto ou caderno.');
    if (selectedTypes.length === 0)
      return alert('Selecione pelo menos um tipo de item (Questões ou Flashcards).');

    setGenerating(true);
    try {
      let availableItems: any[] = [];

      if (isAttention) {
        const rawItems = await database
          .get('questions')
          .query(Q.where('type', Q.oneOf(selectedTypes)), Q.where('is_attention', true))
          .fetch();
        availableItems.push(...rawItems);
      } else {
        if (selectedDisciplines.length > 0 || selectedTopics.length > 0) {
          let qConditions: any[] = [Q.where('type', Q.oneOf(selectedTypes))];
          if (selectedDisciplines.length > 0 && selectedTopics.length > 0) {
            qConditions.push(
              Q.or(
                Q.where('discipline_id', Q.oneOf(selectedDisciplines)),
                Q.where('topic_id', Q.oneOf(selectedTopics))
              )
            );
          } else if (selectedDisciplines.length > 0) {
            qConditions.push(Q.where('discipline_id', Q.oneOf(selectedDisciplines)));
          } else if (selectedTopics.length > 0) {
            qConditions.push(Q.where('topic_id', Q.oneOf(selectedTopics)));
          }
          const trackItems = await database.get('questions').query(...qConditions).fetch();
          availableItems.push(...trackItems);
        }

        const allSelectedNbs = [...selectedNotebooks, ...selectedSubNotebooks];
        if (allSelectedNbs.length > 0) {
          const nbItems = await database
            .get('notebook_items')
            .query(Q.where('notebook_id', Q.oneOf(allSelectedNbs)))
            .fetch();
          const itemIds = nbItems.map((ni: any) => ni.itemId);
          if (itemIds.length > 0) {
            const nbQuestions = await database
              .get('questions')
              .query(Q.where('id', Q.oneOf(itemIds)), Q.where('type', Q.oneOf(selectedTypes)))
              .fetch();
            availableItems.push(...nbQuestions);
          }
        }
      }

      const uniqueMap = new Map();
      availableItems.forEach((item) => uniqueMap.set(item.id, item));
      availableItems = Array.from(uniqueMap.values()).map((q: any) => ({
        id: q.id,
        type: q.type,
      }));

      if (availableItems.length === 0) {
        alert('Nenhum conteúdo do tipo selecionado encontrado nas pastas escolhidas.');
        setGenerating(false);
        return;
      }

      if (questionSource !== 'all') {
        const attemptsData = await database.get('question_attempts').query().fetch();
        if (questionSource === 'unseen') {
          const attemptedIds = new Set(attemptsData.map((a: any) => a.itemId));
          availableItems = availableItems.filter((item) => !attemptedIds.has(item.id));
        } else if (questionSource === 'errors') {
          const redemptionMap: Record<string, boolean> = {};
          attemptsData.forEach((a: any) => {
            redemptionMap[a.itemId] = a.isCorrect;
          });
          const errorIds = new Set(Object.keys(redemptionMap).filter((id) => !redemptionMap[id]));
          availableItems = availableItems.filter((item) => errorIds.has(item.id));
        }
      }

      const allQuestions = availableItems
        .filter((d) => d.type === 'multiple_choice' || d.type === 'true_false')
        .sort(() => Math.random() - 0.5);
      const allFlashcards = availableItems
        .filter((d) => d.type === 'flashcard')
        .sort(() => Math.random() - 0.5);

      const numQLimit = qLimit === '' ? allQuestions.length : Number(qLimit);
      const numFLimit = fLimit === '' ? allFlashcards.length : Number(fLimit);

      const finalIds = [
        ...allQuestions.slice(0, numQLimit).map((q) => q.id),
        ...allFlashcards.slice(0, numFLimit).map((f) => f.id),
      ];

      if (finalIds.length === 0) {
        alert(
          'Nenhum item restou após aplicar os filtros (ex: Inéditas). Altere o filtro Geral ou selecione mais pastas.'
        );
        setGenerating(false);
        return;
      }

      onStart({
        itemIds: finalIds.join(','),
        timeLimitMinutes: timeLimitMinutes === '' ? null : Number(timeLimitMinutes),
      });
    } catch (err) {
      console.error('Erro ao gerar simulado híbrido:', err);
      alert('Erro ao gerar simulado.');
    } finally {
      setGenerating(false);
    }
  };

  if (!isMounted || !isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex justify-center items-end md:items-center">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .rk-sc-modal input[type="number"]::-webkit-inner-spin-button,
            .rk-sc-modal input[type="number"]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
            .rk-sc-modal input[type="number"] { -moz-appearance: textfield; }
          `,
        }}
      />
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-md animate-in fade-in duration-300"
        onClick={handleSafeClose}
      />

      {/* NATIVO MOBILE: Modal em Tela Cheia (h-[100dvh]). No PC: Flutuante centralizado */}
      <div
        className={`rk-modal-shell rk-gm-shell rk-sc-modal relative w-full h-[100dvh] md:h-auto md:max-h-[90vh] md:max-w-[600px] shadow-[0_20px_60px_rgba(0,0,0,0.4)] flex flex-col overflow-hidden transition-colors rounded-none md:rounded-3xl animate-in slide-in-from-bottom md:slide-in-from-bottom-0 md:zoom-in-95 duration-300 ${
          isLight ? 'bg-fundo border border-borda' : 'bg-superficie border border-white/5'
        }`}
      >
        {/* HEADER */}
        <div
          className={`rk-modal-header rk-gm-header p-4 md:p-6 md:px-8 border-b flex items-center justify-between gap-3 shrink-0 transition-colors ${
            isLight
              ? 'bg-gradient-to-r from-purple-100/80 to-transparent border-purple-200/60'
              : 'bg-gradient-to-r from-purple-500/10 to-transparent border-white/5'
          }`}
        >
          <div className="flex items-center gap-3 md:gap-4 min-w-0">
            <div
              className={`rk-gm-header-icon w-10 h-10 md:w-12 md:h-12 rounded-[0.85rem] md:rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                isLight
                  ? 'bg-white text-purple-600 border border-borda shadow-sm'
                  : 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
              }`}
            >
              <Timer size={22} className="md:w-6 md:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="rk-gm-header-title text-lg md:text-xl font-black text-texto tracking-wide truncate transition-colors">
                Configurar Sessão
              </h2>
              <p className="rk-gm-header-sub text-opaco text-xs md:text-sm font-medium truncate transition-colors hidden md:block">
                Personalize a extração de conteúdo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSafeClose}
            className={`rk-modal-close rk-gm-close w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer ${
              isLight
                ? 'bg-white/60 hover:bg-white text-opaco hover:text-texto border border-borda shadow-sm'
                : 'text-opaco hover:text-texto bg-white/5 hover:bg-white/10'
            }`}
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </div>

        {/* ÁREA ROLÁVEL (scrollbar oculta no mobile, slim no desktop) */}
        <div
          className={`rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-5 md:p-8 flex flex-col gap-6 md:gap-7 transition-colors ${
            isLight ? 'bg-fundo' : 'bg-superficie'
          }`}
        >
          {/* 1. TIPOS DE ITENS */}
          <div>
            <h3
              className={`rk-sc-section-label text-[10px] md:text-xs font-black uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${
                isLight ? 'text-purple-600' : 'text-purple-400'
              }`}
            >
              <Filter size={15} /> 1. Tipos de Itens
            </h3>
            <div className="flex flex-row gap-2">
              <button
                type="button"
                data-active={selectedTypes.includes('multiple_choice') ? 'true' : 'false'}
                data-tone="sky"
                onClick={() => toggleType('multiple_choice')}
                className={`rk-sc-type-btn flex-1 py-2.5 rounded-xl border font-bold text-[10px] leading-tight uppercase flex items-center justify-center text-center transition-all cursor-pointer active:scale-[0.98] ${
                  selectedTypes.includes('multiple_choice')
                    ? isLight
                      ? 'bg-sky-50 border-sky-400 text-sky-700 shadow-sm'
                      : 'bg-[#00a8e1]/10 border-[#00a8e1] text-[#00a8e1]'
                    : isLight
                    ? 'bg-white border-borda text-opaco hover:border-borda-forte hover:text-texto shadow-sm'
                    : 'bg-fundo border-white/5 text-opaco hover:border-white/20 hover:text-texto'
                }`}
              >
                Múltipla
                <br className="md:hidden" /> Escolha
              </button>
              <button
                type="button"
                data-active={selectedTypes.includes('true_false') ? 'true' : 'false'}
                data-tone="sky"
                onClick={() => toggleType('true_false')}
                className={`rk-sc-type-btn flex-1 py-2.5 rounded-xl border font-bold text-[10px] leading-tight uppercase flex items-center justify-center text-center transition-all cursor-pointer active:scale-[0.98] ${
                  selectedTypes.includes('true_false')
                    ? isLight
                      ? 'bg-sky-50 border-sky-400 text-sky-700 shadow-sm'
                      : 'bg-[#00a8e1]/10 border-[#00a8e1] text-[#00a8e1]'
                    : isLight
                    ? 'bg-white border-borda text-opaco hover:border-borda-forte hover:text-texto shadow-sm'
                    : 'bg-fundo border-white/5 text-opaco hover:border-white/20 hover:text-texto'
                }`}
              >
                Certo /
                <br className="md:hidden" /> Errado
              </button>
              <button
                type="button"
                data-active={selectedTypes.includes('flashcard') ? 'true' : 'false'}
                data-tone="orange"
                onClick={() => toggleType('flashcard')}
                className={`rk-sc-type-btn flex-1 py-2.5 rounded-xl border font-bold text-[10px] leading-tight uppercase flex items-center justify-center text-center transition-all cursor-pointer active:scale-[0.98] ${
                  selectedTypes.includes('flashcard')
                    ? isLight
                      ? 'bg-orange-50 border-orange-400 text-orange-700 shadow-sm'
                      : 'bg-orange-500/10 border-orange-500 text-orange-500'
                    : isLight
                    ? 'bg-white border-borda text-opaco hover:border-borda-forte hover:text-texto shadow-sm'
                    : 'bg-fundo border-white/5 text-opaco hover:border-white/20 hover:text-texto'
                }`}
              >
                Flashcards
              </button>
            </div>
          </div>

          {/* 2. ORIGEM DAS QUESTÕES */}
          <div>
            <h3
              className={`rk-sc-section-label text-[10px] md:text-xs font-black uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${
                isLight ? 'text-purple-600' : 'text-purple-400'
              }`}
            >
              <BrainCircuit size={15} /> 2. Origem das Questões
            </h3>
            <div
              className={`rk-sc-seg-wrap flex p-1.5 rounded-xl gap-1.5 border transition-colors shadow-sm ${
                isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'
              }`}
            >
              <button
                type="button"
                data-active={questionSource === 'all' ? 'true' : 'false'}
                data-tone="neutral"
                onClick={() => setQuestionSource('all')}
                className={`rk-sc-seg-btn flex-1 py-2.5 md:py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  questionSource === 'all'
                    ? isLight
                      ? 'bg-fundo text-texto shadow-sm border border-borda'
                      : 'bg-superficie text-texto shadow-sm border border-white/5'
                    : 'text-opaco hover:text-texto border border-transparent'
                }`}
              >
                Geral
              </button>
              <button
                type="button"
                data-active={questionSource === 'unseen' ? 'true' : 'false'}
                data-tone="sky"
                onClick={() => setQuestionSource('unseen')}
                className={`rk-sc-seg-btn flex-1 py-2.5 md:py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  questionSource === 'unseen'
                    ? isLight
                      ? 'bg-sky-50 text-sky-700 shadow-sm border border-sky-200'
                      : 'bg-[#00a8e1]/10 text-[#00a8e1] shadow-sm border border-[#00a8e1]/30'
                    : 'text-opaco hover:text-texto border border-transparent'
                }`}
              >
                Só Inéditas
              </button>
              <button
                type="button"
                data-active={questionSource === 'errors' ? 'true' : 'false'}
                data-tone="red"
                onClick={() => setQuestionSource('errors')}
                className={`rk-sc-seg-btn flex-1 py-2.5 md:py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  questionSource === 'errors'
                    ? isLight
                      ? 'bg-red-50 text-red-700 shadow-sm border border-red-200'
                      : 'bg-red-500/10 text-red-400 shadow-sm border border-red-500/30'
                    : 'text-opaco hover:text-texto border border-transparent'
                }`}
              >
                Erros
              </button>
            </div>
          </div>

          {/* 3. QUANTIDADE MÁXIMA */}
          <div>
            <h3
              className={`rk-sc-section-label text-[10px] md:text-xs font-black uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${
                isLight ? 'text-purple-600' : 'text-purple-400'
              }`}
            >
              <Target size={15} /> 3. Quantidade Máxima
            </h3>
            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <div
                className={`rk-sc-card p-4 md:p-3.5 rounded-2xl md:rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-0 transition-colors shadow-sm ${
                  isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'
                }`}
              >
                <div>
                  <label className="block text-sm md:text-base font-bold text-texto mb-0.5 md:mb-0 transition-colors">
                    Questões
                  </label>
                  <span className="block text-[10px] text-opaco transition-colors">
                    Vazio = Todas
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  value={qLimit}
                  onChange={(e) => setQLimit(e.target.value === '' ? '' : Number(e.target.value))}
                  disabled={
                    !selectedTypes.includes('multiple_choice') &&
                    !selectedTypes.includes('true_false')
                  }
                  className={`rk-sc-num-input w-full md:w-16 text-center font-black text-xl md:text-lg border rounded-xl py-2 focus:outline-none transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm ${
                    isLight
                      ? 'bg-fundo border-borda text-sky-600 focus:border-sky-500 focus:bg-white'
                      : 'bg-superficie border-white/5 text-[#00a8e1] focus:border-[#00a8e1]'
                  }`}
                />
              </div>

              <div
                className={`rk-sc-card p-4 md:p-3.5 rounded-2xl md:rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-0 transition-colors shadow-sm ${
                  isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'
                }`}
              >
                <div>
                  <label className="block text-sm md:text-base font-bold text-texto mb-0.5 md:mb-0 transition-colors">
                    Flashcards
                  </label>
                  <span className="block text-[10px] text-opaco transition-colors">
                    Vazio = Todos
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  value={fLimit}
                  onChange={(e) => setFLimit(e.target.value === '' ? '' : Number(e.target.value))}
                  disabled={!selectedTypes.includes('flashcard')}
                  className={`rk-sc-num-input w-full md:w-16 text-center font-black text-xl md:text-lg border rounded-xl py-2 focus:outline-none transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm ${
                    isLight
                      ? 'bg-fundo border-borda text-orange-600 focus:border-orange-500 focus:bg-white'
                      : 'bg-superficie border-white/5 text-orange-500 focus:border-orange-500'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* 4. LIMITE DE TEMPO */}
          <div>
            <h3
              className={`rk-sc-section-label text-[10px] md:text-xs font-black uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${
                isLight ? 'text-purple-600' : 'text-purple-400'
              }`}
            >
              <Timer size={15} /> 4. Limite de Tempo (Opcional)
            </h3>
            <div
              className={`rk-sc-card p-4 md:p-3.5 rounded-2xl md:rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-0 transition-colors shadow-sm ${
                isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'
              }`}
            >
              <div>
                <label className="block text-sm md:text-base font-bold text-texto mb-0.5 md:mb-0 transition-colors">
                  Duração da Prova (Minutos)
                </label>
                <span className="block text-[10px] text-opaco transition-colors">
                  Deixe vazio para fazer sem limite de tempo.
                </span>
              </div>
              <input
                type="number"
                min="1"
                value={timeLimitMinutes}
                onChange={(e) =>
                  setTimeLimitMinutes(e.target.value === '' ? '' : Number(e.target.value))
                }
                placeholder="Ex: 270"
                className={`rk-sc-num-input w-full md:w-24 text-center font-black text-xl md:text-lg border rounded-xl py-2 focus:outline-none transition-colors shadow-sm ${
                  isLight
                    ? 'bg-fundo border-borda text-purple-600 focus:border-purple-500 focus:bg-white'
                    : 'bg-superficie border-white/5 text-purple-500 focus:border-purple-500'
                }`}
              />
            </div>
          </div>

          {/* 5. DIRETÓRIOS FONTES (HÍBRIDO: TRILHAS E CADERNOS COM BUSCA) */}
          {!isAttention && (
            <div className="mb-4 md:mb-0 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3
                  className={`rk-sc-section-label text-[10px] md:text-xs font-black uppercase tracking-widest flex items-center gap-2 transition-colors ${
                    isLight ? 'text-purple-600' : 'text-purple-400'
                  }`}
                >
                  <Folder size={15} /> 5. Diretórios Fontes
                </h3>

                {/* TOGGLE TABS (Trilhas vs Cadernos) */}
                <div
                  className={`rk-sc-seg-wrap flex p-1 rounded-xl gap-1 border shadow-sm transition-colors ${
                    isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'
                  }`}
                >
                  <button
                    type="button"
                    data-active={sourceTab === 'track' ? 'true' : 'false'}
                    data-tone="sky"
                    onClick={() => {
                      setSourceTab('track');
                      setSearchTerm('');
                    }}
                    className={`rk-sc-seg-btn px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer border ${
                      sourceTab === 'track'
                        ? isLight
                          ? 'bg-sky-50 text-sky-700 border-sky-200 shadow-sm'
                          : 'bg-[#00a8e1]/10 text-[#00a8e1] border-[#00a8e1]/30'
                        : 'border-transparent text-opaco hover:text-texto'
                    }`}
                  >
                    Sua Trilha
                  </button>
                  <button
                    type="button"
                    data-active={sourceTab === 'notebooks' ? 'true' : 'false'}
                    data-tone="purple"
                    onClick={() => {
                      setSourceTab('notebooks');
                      setSearchTerm('');
                    }}
                    className={`rk-sc-seg-btn px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer border ${
                      sourceTab === 'notebooks'
                        ? isLight
                          ? 'bg-purple-50 text-purple-700 border-purple-200 shadow-sm'
                          : 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                        : 'border-transparent text-opaco hover:text-texto'
                    }`}
                  >
                    Cadernos
                  </button>
                </div>
              </div>

              {/* BARRA DE PESQUISA EM TEMPO REAL */}
              <div
                className={`rk-gm-search-wrap relative w-full flex items-center gap-2 border rounded-xl px-3.5 py-2.5 transition-all shadow-sm ${
                  isLight
                    ? 'bg-white border-borda focus-within:border-purple-500'
                    : 'bg-[#0f171e] border-white/10 focus-within:border-purple-400'
                }`}
              >
                <Search size={14} className="text-opaco shrink-0" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={
                    sourceTab === 'track'
                      ? 'Pesquisar disciplina ou assunto...'
                      : 'Pesquisar caderno ou subpasta...'
                  }
                  className="w-full bg-transparent text-xs font-semibold text-texto focus:outline-none"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="text-opaco hover:text-texto text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>

              {loading ? (
                <div
                  className={`flex flex-col items-center py-6 gap-3 transition-colors ${
                    isLight ? 'text-purple-600' : 'text-purple-400'
                  }`}
                >
                  <Loader2 className="animate-spin" size={24} />
                </div>
              ) : (
                <div
                  className={`rk-sc-dir-box rk-gm-scroll flex flex-col gap-2 p-3 md:p-2.5 rounded-2xl border max-h-[50vh] md:max-h-[300px] overflow-y-auto transition-colors ${
                    isLight
                      ? 'bg-white border-borda shadow-sm'
                      : 'bg-[#0f171e] border-white/5 shadow-inner'
                  }`}
                >
                  {sourceTab === 'track'
                    ? (() => {
                        const lowerTerm = searchTerm.toLowerCase();
                        const filteredDisciplines = disciplines
                          .map((disc) => {
                            const discMatches = disc.name.toLowerCase().includes(lowerTerm);
                            const matchingTopics = disc.topics.filter((t: any) =>
                              t.name.toLowerCase().includes(lowerTerm)
                            );
                            if (discMatches || matchingTopics.length > 0 || !searchTerm) {
                              return { ...disc, topics: discMatches ? disc.topics : matchingTopics };
                            }
                            return null;
                          })
                          .filter(Boolean);

                        return filteredDisciplines.length === 0 ? (
                          <p className="text-opaco text-sm text-center py-4 transition-colors">
                            Nenhum resultado encontrado.
                          </p>
                        ) : (
                          filteredDisciplines.map((disc: any) => {
                            const isDiscSelected = selectedDisciplines.includes(disc.id);
                            const isExpanded = searchTerm ? true : expandedDisc.includes(disc.id);
                            return (
                              <div
                                key={disc.id}
                                data-selected={isDiscSelected ? 'true' : 'false'}
                                className={`rk-sc-dir-item shrink-0 rounded-xl border overflow-hidden transition-colors ${
                                  isLight
                                    ? 'bg-fundo border-borda shadow-sm hover:border-purple-300'
                                    : 'bg-superficie border-white/5 shadow-sm hover:border-purple-500/50'
                                }`}
                              >
                                <div className="flex items-center w-full">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedDisc((prev) =>
                                        isExpanded
                                          ? prev.filter((d) => d !== disc.id)
                                          : [...prev, disc.id]
                                      )
                                    }
                                    className="p-3.5 md:p-2.5 text-opaco hover:text-texto transition cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown size={18} className="md:w-4 md:h-4" />
                                    ) : (
                                      <ChevronRight size={18} className="md:w-4 md:h-4" />
                                    )}
                                  </button>
                                  <div
                                    onClick={() => toggleDiscipline(disc.id)}
                                    className={`flex-1 flex items-center gap-3 p-3.5 md:p-2.5 pl-0 cursor-pointer transition ${
                                      isDiscSelected
                                        ? isLight
                                          ? 'text-purple-700'
                                          : 'text-purple-400'
                                        : 'text-texto'
                                    }`}
                                  >
                                    {isDiscSelected ? (
                                      <CheckSquare
                                        size={19}
                                        className={`rk-sc-check-icon md:w-4 md:h-4 shrink-0 ${
                                          isLight ? 'text-purple-600' : 'text-purple-500'
                                        }`}
                                      />
                                    ) : (
                                      <Square size={19} className="md:w-4 md:h-4 text-opaco shrink-0" />
                                    )}
                                    <span className="font-bold text-sm md:text-base leading-snug">
                                      {disc.name}
                                    </span>
                                  </div>
                                </div>
                                {isExpanded && disc.topics && disc.topics.length > 0 && (
                                  <div
                                    className={`px-2 pb-2 flex flex-col gap-1 ml-6 border-l transition-colors ${
                                      isLight ? 'border-borda' : 'border-white/10'
                                    }`}
                                  >
                                    {disc.topics.map((topic: any) => {
                                      const isSelected =
                                        selectedTopics.includes(topic.id) || isDiscSelected;
                                      return (
                                        <div
                                          key={topic.id}
                                          data-selected={isSelected ? 'true' : 'false'}
                                          onClick={() => !isDiscSelected && toggleTopic(topic.id)}
                                          className={`rk-sc-topic-row flex items-center gap-2.5 p-2.5 md:p-2 rounded-lg cursor-pointer transition ${
                                            isSelected
                                              ? isLight
                                                ? 'bg-purple-50 text-purple-700 font-bold'
                                                : 'bg-purple-500/10 text-purple-400'
                                              : isLight
                                              ? 'bg-transparent text-opaco hover:bg-white hover:text-purple-600'
                                              : 'bg-transparent text-opaco hover:bg-white/5 hover:text-texto'
                                          } ${isDiscSelected ? 'opacity-50 cursor-not-allowed' : ''}`}
                                        >
                                          {isSelected ? (
                                            <CheckSquare
                                              size={17}
                                              className={`rk-sc-check-icon md:w-3.5 md:h-3.5 shrink-0 ${
                                                isLight ? 'text-purple-600' : 'text-purple-500'
                                              }`}
                                            />
                                          ) : (
                                            <Square size={17} className="md:w-3.5 md:h-3.5 shrink-0" />
                                          )}
                                          <span className="text-[13px] font-medium leading-tight">
                                            {topic.name}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        );
                      })()
                    : (() => {
                        const lowerTerm = searchTerm.toLowerCase();
                        const filteredNotebooks = notebooks
                          .map((nb) => {
                            const nbMatches = nb.name.toLowerCase().includes(lowerTerm);
                            const matchingSubs = nb.subNotebooks.filter((s: any) =>
                              s.name.toLowerCase().includes(lowerTerm)
                            );
                            if (nbMatches || matchingSubs.length > 0 || !searchTerm) {
                              return {
                                ...nb,
                                subNotebooks: nbMatches ? nb.subNotebooks : matchingSubs,
                              };
                            }
                            return null;
                          })
                          .filter(Boolean);

                        return filteredNotebooks.length === 0 ? (
                          <p className="text-opaco text-sm text-center py-4 transition-colors">
                            Nenhum caderno encontrado.
                          </p>
                        ) : (
                          filteredNotebooks.map((nb: any) => {
                            const isNbSelected = selectedNotebooks.includes(nb.id);
                            const isExpanded = searchTerm
                              ? true
                              : expandedNotebooks.includes(nb.id);
                            return (
                              <div
                                key={nb.id}
                                data-selected={isNbSelected ? 'true' : 'false'}
                                className={`rk-sc-dir-item shrink-0 rounded-xl border overflow-hidden transition-colors ${
                                  isLight
                                    ? 'bg-fundo border-borda shadow-sm hover:border-purple-300'
                                    : 'bg-superficie border-white/5 shadow-sm hover:border-purple-500/50'
                                }`}
                              >
                                <div className="flex items-center w-full">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedNotebooks((prev) =>
                                        isExpanded
                                          ? prev.filter((n) => n !== nb.id)
                                          : [...prev, nb.id]
                                      )
                                    }
                                    className="p-3.5 md:p-2.5 text-opaco hover:text-texto transition cursor-pointer"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown size={18} className="md:w-4 md:h-4" />
                                    ) : (
                                      <ChevronRight size={18} className="md:w-4 md:h-4" />
                                    )}
                                  </button>
                                  <div
                                    onClick={() => toggleNotebook(nb.id)}
                                    className={`flex-1 flex items-center gap-3 p-3.5 md:p-2.5 pl-0 cursor-pointer transition ${
                                      isNbSelected
                                        ? isLight
                                          ? 'text-purple-700'
                                          : 'text-purple-400'
                                        : 'text-texto'
                                    }`}
                                  >
                                    {isNbSelected ? (
                                      <CheckSquare
                                        size={19}
                                        className={`rk-sc-check-icon md:w-4 md:h-4 shrink-0 ${
                                          isLight ? 'text-purple-600' : 'text-purple-500'
                                        }`}
                                      />
                                    ) : (
                                      <Square size={19} className="md:w-4 md:h-4 text-opaco shrink-0" />
                                    )}
                                    <span className="font-bold text-sm md:text-base leading-snug">
                                      {nb.name}
                                    </span>
                                  </div>
                                </div>
                                {isExpanded && nb.subNotebooks && nb.subNotebooks.length > 0 && (
                                  <div
                                    className={`px-2 pb-2 flex flex-col gap-1 ml-6 border-l transition-colors ${
                                      isLight ? 'border-borda' : 'border-white/10'
                                    }`}
                                  >
                                    {nb.subNotebooks.map((sub: any) => {
                                      const isSelected =
                                        selectedSubNotebooks.includes(sub.id) || isNbSelected;
                                      return (
                                        <div
                                          key={sub.id}
                                          data-selected={isSelected ? 'true' : 'false'}
                                          onClick={() => !isNbSelected && toggleSubNotebook(sub.id)}
                                          className={`rk-sc-topic-row flex items-center gap-2.5 p-2.5 md:p-2 rounded-lg cursor-pointer transition ${
                                            isSelected
                                              ? isLight
                                                ? 'bg-purple-50 text-purple-700 font-bold'
                                                : 'bg-purple-500/10 text-purple-400'
                                              : isLight
                                              ? 'bg-transparent text-opaco hover:bg-white hover:text-purple-600'
                                              : 'bg-transparent text-opaco hover:bg-white/5 hover:text-texto'
                                          } ${isNbSelected ? 'opacity-50 cursor-not-allowed' : ''}`}
                                        >
                                          {isSelected ? (
                                            <CheckSquare
                                              size={17}
                                              className={`rk-sc-check-icon md:w-3.5 md:h-3.5 shrink-0 ${
                                                isLight ? 'text-purple-600' : 'text-purple-500'
                                              }`}
                                            />
                                          ) : (
                                            <Square size={17} className="md:w-3.5 md:h-3.5 shrink-0" />
                                          )}
                                          <span className="text-[13px] font-medium leading-tight">
                                            {sub.name}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        );
                      })()}
                </div>
              )}
            </div>
          )}
        </div>

        {/* STICKY FOOTER */}
        <div
          className={`rk-modal-footer rk-gm-footer p-4 md:p-6 border-t flex flex-col md:flex-row justify-end gap-3 shrink-0 pb-8 md:pb-6 transition-colors backdrop-blur-md ${
            isLight
              ? 'bg-white/90 border-borda shadow-[0_-10px_30px_rgba(0,0,0,0.05)]'
              : 'bg-[#19222c]/90 border-white/5'
          }`}
        >
          <button
            type="button"
            onClick={handleSafeClose}
            className={`rk-gm-btn-ghost w-full md:w-auto px-5 py-3.5 md:py-2.5 rounded-xl font-bold text-sm transition-all cursor-pointer active:scale-95 shadow-sm ${
              isLight
                ? 'bg-fundo border border-borda text-opaco hover:text-texto hover:bg-hover'
                : 'bg-transparent border border-white/10 text-opaco hover:text-texto hover:border-white/20 hover:bg-white/5'
            }`}
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={
              generating ||
              loading ||
              selectedTypes.length === 0 ||
              (!isAttention &&
                selectedDisciplines.length === 0 &&
                selectedTopics.length === 0 &&
                selectedNotebooks.length === 0 &&
                selectedSubNotebooks.length === 0)
            }
            className={`rk-btn-primary rk-gm-btn-primary w-full md:w-auto px-6 py-3.5 md:py-2.5 rounded-xl font-bold text-base md:text-sm flex justify-center items-center gap-2 transition-all cursor-pointer active:scale-95 text-white disabled:opacity-50 disabled:shadow-none shadow-md ${
              isLight
                ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-600/30'
                : 'bg-purple-500 hover:bg-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.4)]'
            }`}
          >
            {generating ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <>
                <Play size={16} className="fill-current" />{' '}
                <span className="hidden md:inline">Extrair e</span> Começar Simulado
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}