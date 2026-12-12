'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { X, Play, Target, Zap, Loader2, CheckSquare, Square, ChevronDown, ChevronRight, Timer, Folder, Filter, BrainCircuit } from 'lucide-react';
import { supabase } from '../lib/supabase';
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

export default function SimuladoConfigModal({ isOpen, onClose, activeTrack, initialFolderId, folderType, onStart }: SimuladoConfigModalProps) {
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

    // Ativa o escudo protetor do Dashboard
    document.body.classList.add('global-modal-open');

    // Navegador (Consome o popstate do Dashboard que logo será reposto)
    const handlePopState = () => {
      handleSafeClose();
    };
    window.addEventListener('popstate', handlePopState);

    // Nativo Capacitor
    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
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
  }, [isOpen, handleSafeClose]);

  const isAttention = folderType === 'attention' || initialFolderId === 'attention';

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [disciplines, setDisciplines] = useState<any[]>([]);
  
  const [expandedDisc, setExpandedDisc] = useState<string[]>([]);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [selectedDisciplines, setSelectedDisciplines] = useState<string[]>([]);

  // === NOVOS ESTADOS PARA CADERNOS ===
  const [sourceTab, setSourceTab] = useState<'track' | 'notebooks'>('track');
  const [searchTerm, setSearchTerm] = useState(''); // <--- O ESTADO DA BUSCA
  const [notebooks, setNotebooks] = useState<any[]>([]);
  const [expandedNotebooks, setExpandedNotebooks] = useState<string[]>([]);
  const [selectedNotebooks, setSelectedNotebooks] = useState<string[]>([]);
  const [selectedSubNotebooks, setSelectedSubNotebooks] = useState<string[]>([]);

  const [qLimit, setQLimit] = useState<number | ''>(20);
  const [fLimit, setFLimit] = useState<number | ''>(10);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | ''>(''); // <--- NOVO ESTADO

  const [selectedTypes, setSelectedTypes] = useState<string[]>(['multiple_choice', 'true_false', 'flashcard']);
  const [questionSource, setQuestionSource] = useState<'all' | 'unseen' | 'errors'>('all');


  // === CIRURGIA 1: Carregamento de Disciplinas, Tópicos e CADERNOS (Offline) ===
  useEffect(() => {
    if (!isOpen) return;
    async function fetchData() {
      setLoading(true);
      try {
        // 1. CARREGA AS TRILHAS
        let dConditions: any[] = [];
        if (activeTrack) dConditions.push(Q.where('track_id', activeTrack));
        
        const disciplinesData = await database.get('disciplines').query(...dConditions, Q.sortBy('name', Q.asc)).fetch();
        const discIds = disciplinesData.map((d: any) => d.id);
        const topicsData = discIds.length > 0 ? await database.get('topics').query(Q.where('discipline_id', Q.oneOf(discIds)), Q.sortBy('name', Q.asc)).fetch() : [];
        
        const formattedData = disciplinesData.map((d: any) => {
          const discTops = topicsData.filter((t: any) => t.disciplineId === d.id).map((t: any) => ({ id: t.id, name: t.name, discipline_id: t.disciplineId }));
          return { id: d.id, name: d.name, track_id: d.trackId, topics: discTops };
        });
        setDisciplines(formattedData);

        // 2. CARREGA OS CADERNOS
        const nbsData = await database.get('notebooks').query(Q.sortBy('name', Q.asc)).fetch();
        const rootNbs = nbsData.filter((n: any) => !n.parentId);
        const formattedNbs = rootNbs.map((root: any) => ({
          id: root.id, name: root.name,
          subNotebooks: nbsData.filter((n: any) => n.parentId === root.id).map((sub: any) => ({ id: sub.id, name: sub.name }))
        }));
        setNotebooks(formattedNbs);

        // 3. SELEÇÃO INICIAL INTELIGENTE (Define a Aba e as Pastas Abertas)
        if (initialFolderId && initialFolderId !== 'attention') {
          const isTopic = formattedData.some(d => d.topics.some((t: any) => t.id === initialFolderId));
          const isDisc = formattedData.some(d => d.id === initialFolderId);
          const isSubNb = formattedNbs.some(r => r.subNotebooks.some((s: any) => s.id === initialFolderId));
          const isRootNb = formattedNbs.some(r => r.id === initialFolderId);

          if (isTopic || isDisc) {
            setSourceTab('track');
            if (isTopic) {
              setSelectedTopics([initialFolderId]);
              const parentDisc = formattedData.find(d => d.topics.some((t: any) => t.id === initialFolderId));
              if (parentDisc) setExpandedDisc([parentDisc.id]);
            } else {
              setSelectedDisciplines([initialFolderId]);
              setExpandedDisc([initialFolderId]);
            }
          } else if (isSubNb || isRootNb) {
            setSourceTab('notebooks');
            if (isSubNb) {
              setSelectedSubNotebooks([initialFolderId]);
              const parent = formattedNbs.find(r => r.subNotebooks.some((s: any) => s.id === initialFolderId));
              if (parent) setExpandedNotebooks([parent.id]);
            } else {
              setSelectedNotebooks([initialFolderId]);
              setExpandedNotebooks([initialFolderId]);
            }
          }
        } else {
          setSelectedTopics([]); setSelectedDisciplines([]);
          setSelectedSubNotebooks([]); setSelectedNotebooks([]);
          if (formattedData && formattedData.length > 0) setExpandedDisc([formattedData[0].id]);
        }
      } catch (err) { console.error("Erro ao carregar diretórios do simulado offline:", err); } 
      finally { setLoading(false); }
    }
    fetchData();
  }, [isOpen, activeTrack, initialFolderId]);

  const toggleDiscipline = (id: string) => setSelectedDisciplines(prev => prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]);
  const toggleTopic = (id: string) => setSelectedTopics(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);
  const toggleType = (type: string) => setSelectedTypes(prev => prev.includes(type) ? prev.filter(t => t !== type) : [...prev, type]);
  
  const toggleNotebook = (id: string) => setSelectedNotebooks(prev => prev.includes(id) ? prev.filter(n => n !== id) : [...prev, id]);
  const toggleSubNotebook = (id: string) => setSelectedSubNotebooks(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]);

  // === CIRURGIA 2: Motor de Geração do Simulado (Híbrido - Trilhas + Cadernos) ===
  const handleGenerate = async () => {
    if (!isAttention && selectedDisciplines.length === 0 && selectedTopics.length === 0 && selectedNotebooks.length === 0 && selectedSubNotebooks.length === 0) 
      return alert("Selecione pelo menos uma pasta, assunto ou caderno.");
    if (selectedTypes.length === 0) return alert("Selecione pelo menos um tipo de item (Questões ou Flashcards).");
    
    setGenerating(true);
    try {
      let availableItems: any[] = [];

      if (isAttention) {
        // Se for modo Atenção, busca apenas itens com a estrela marcada
        const rawItems = await database.get('questions').query(Q.where('type', Q.oneOf(selectedTypes)), Q.where('is_attention', true)).fetch();
        availableItems.push(...rawItems);
      } else {
        // 1. Mapeia da Trilha Principal
        if (selectedDisciplines.length > 0 || selectedTopics.length > 0) {
          let qConditions: any[] = [Q.where('type', Q.oneOf(selectedTypes))];
          if (selectedDisciplines.length > 0 && selectedTopics.length > 0) {
            qConditions.push(Q.or(Q.where('discipline_id', Q.oneOf(selectedDisciplines)), Q.where('topic_id', Q.oneOf(selectedTopics))));
          } else if (selectedDisciplines.length > 0) {
            qConditions.push(Q.where('discipline_id', Q.oneOf(selectedDisciplines)));
          } else if (selectedTopics.length > 0) {
            qConditions.push(Q.where('topic_id', Q.oneOf(selectedTopics)));
          }
          const trackItems = await database.get('questions').query(...qConditions).fetch();
          availableItems.push(...trackItems);
        }

        // 2. Mapeia dos Cadernos
        const allSelectedNbs = [...selectedNotebooks, ...selectedSubNotebooks];
        if (allSelectedNbs.length > 0) {
          const nbItems = await database.get('notebook_items').query(Q.where('notebook_id', Q.oneOf(allSelectedNbs))).fetch();
          const itemIds = nbItems.map((ni: any) => ni.itemId);
          if (itemIds.length > 0) {
            const nbQuestions = await database.get('questions').query(Q.where('id', Q.oneOf(itemIds)), Q.where('type', Q.oneOf(selectedTypes))).fetch();
            availableItems.push(...nbQuestions);
          }
        }
      }

      // 3. Remove duplicações (caso um item esteja na trilha E no caderno selecionados)
      const uniqueMap = new Map();
      availableItems.forEach(item => uniqueMap.set(item.id, item));
      availableItems = Array.from(uniqueMap.values()).map((q: any) => ({ id: q.id, type: q.type }));

      if (availableItems.length === 0) {
        alert("Nenhum conteúdo do tipo selecionado encontrado nas pastas escolhidas.");
        setGenerating(false); return;
      }

      if (questionSource !== 'all') {
        const attemptsData = await database.get('question_attempts').query().fetch();
        if (questionSource === 'unseen') {
          const attemptedIds = new Set(attemptsData.map((a: any) => a.itemId));
          availableItems = availableItems.filter(item => !attemptedIds.has(item.id));
        } 
        else if (questionSource === 'errors') {
          const redemptionMap: Record<string, boolean> = {};
          attemptsData.forEach((a: any) => { redemptionMap[a.itemId] = a.isCorrect; });
          const errorIds = new Set(Object.keys(redemptionMap).filter(id => !redemptionMap[id]));
          availableItems = availableItems.filter(item => errorIds.has(item.id));
        }
      }

      const allQuestions = availableItems.filter(d => d.type === 'multiple_choice' || d.type === 'true_false').sort(() => Math.random() - 0.5);
      const allFlashcards = availableItems.filter(d => d.type === 'flashcard').sort(() => Math.random() - 0.5);

      const numQLimit = qLimit === '' ? allQuestions.length : Number(qLimit);
      const numFLimit = fLimit === '' ? allFlashcards.length : Number(fLimit);

      const finalIds = [...allQuestions.slice(0, numQLimit).map(q => q.id), ...allFlashcards.slice(0, numFLimit).map(f => f.id)];

      if (finalIds.length === 0) {
        alert("Nenhum item restou após aplicar os filtros (ex: Inéditas). Altere o filtro Geral ou selecione mais pastas.");
        setGenerating(false); return;
      }

      onStart({ itemIds: finalIds.join(','), timeLimitMinutes: timeLimitMinutes === '' ? null : Number(timeLimitMinutes) });
      
    } catch (err) {
      console.error("Erro ao gerar simulado híbrido:", err);
      alert("Erro ao gerar simulado.");
    } finally {
      setGenerating(false);
    }
  };

  if (!isMounted || !isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex justify-center items-end md:items-center">
      <style dangerouslySetInnerHTML={{__html: `
        input[type="number"]::-webkit-inner-spin-button, 
        input[type="number"]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; } 
        input[type="number"] { -moz-appearance: textfield; }
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--color-superficie); border-radius: 4px; border: 1px solid var(--color-borda); }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--color-opaco); }
      `}} />
      <div className="absolute inset-0 bg-black/70 backdrop-blur-md animate-in fade-in duration-300" onClick={handleSafeClose} />
      
      {/* NATIVO MOBILE: Modal em Tela Cheia (h-[100dvh]). No PC: Flutuante centralizado */}
      <div className={`rk-modal-shell relative w-full h-[100dvh] md:h-auto md:max-h-[90vh] md:max-w-[600px] shadow-[0_20px_60px_rgba(0,0,0,0.4)] flex flex-col overflow-hidden transition-colors rounded-none md:rounded-3xl animate-in slide-in-from-bottom md:slide-in-from-bottom-0 md:zoom-in-95 duration-300 ${isLight ? 'bg-fundo border border-borda' : 'bg-superficie border border-white/5'}`}>

        {/* HEADER COM GRADIENTE PREMIUM */}
        <div className={`rk-modal-header p-4 md:p-6 md:px-8 border-b flex items-center justify-between shrink-0 transition-colors ${isLight ? 'bg-gradient-to-r from-purple-100/80 to-transparent border-purple-200/60' : 'bg-gradient-to-r from-purple-500/10 to-transparent border-white/5'}`}>
          <div className="flex items-center gap-3 md:gap-4">
            <div className={`w-10 h-10 md:w-12 md:h-12 rounded-[0.85rem] md:rounded-2xl flex items-center justify-center transition-colors ${isLight ? 'bg-white text-purple-600 border border-borda shadow-sm' : 'bg-purple-500/10 text-purple-400 border border-purple-500/20'}`}>
              <Timer size={24} className="md:w-6 md:h-6" />
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-black text-texto tracking-wide transition-colors">Configurar Sessão</h2>
              <p className="text-opaco text-xs md:text-sm font-medium transition-colors hidden md:block">Personalize a extração de conteúdo</p>
            </div>
          </div>
          <button onClick={handleSafeClose} className={`rk-modal-close transition-colors cursor-pointer p-2 rounded-full ${isLight ? 'bg-white/50 hover:bg-white text-opaco hover:text-texto border border-borda shadow-sm' : 'text-opaco hover:text-texto bg-white/5 hover:bg-white/10'}`}><X size={20} /></button>
        </div>

        {/* ÁREA ROLÁVEL */}
        <div className={`rk-modal-body flex-1 overflow-y-auto p-5 md:p-8 custom-scrollbar flex flex-col gap-6 md:gap-8 transition-colors ${isLight ? 'bg-fundo' : 'bg-superficie'}`}>
          
          {/* TIPOS DE ITENS */}
          <div>
            <h3 className={`text-[10px] md:text-xs font-bold uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}><Filter size={16}/> 1. Tipos de Itens</h3>
            <div className="flex flex-row gap-1.5 md:gap-2">
              <button onClick={() => toggleType('multiple_choice')} className={`flex-1 py-2.5 md:py-2.5 rounded-xl md:rounded-lg border font-bold text-[9px] md:text-[10px] leading-tight uppercase flex items-center justify-center text-center transition-all cursor-pointer active:scale-[0.98] ${selectedTypes.includes('multiple_choice') ? (isLight ? 'bg-sky-50 border-sky-400 text-sky-700 shadow-sm scale-[1.02]' : 'bg-[#00a8e1]/10 border-[#00a8e1] text-[#00a8e1]') : (isLight ? 'bg-white border-borda text-opaco hover:border-borda-forte hover:text-texto shadow-sm' : 'bg-fundo border-white/5 text-opaco hover:border-white/20 hover:text-texto')}`}>Múltipla<br className="md:hidden"/> Escolha</button>
              <button onClick={() => toggleType('true_false')} className={`flex-1 py-2.5 md:py-2.5 rounded-xl md:rounded-lg border font-bold text-[9px] md:text-[10px] leading-tight uppercase flex items-center justify-center text-center transition-all cursor-pointer active:scale-[0.98] ${selectedTypes.includes('true_false') ? (isLight ? 'bg-sky-50 border-sky-400 text-sky-700 shadow-sm scale-[1.02]' : 'bg-[#00a8e1]/10 border-[#00a8e1] text-[#00a8e1]') : (isLight ? 'bg-white border-borda text-opaco hover:border-borda-forte hover:text-texto shadow-sm' : 'bg-fundo border-white/5 text-opaco hover:border-white/20 hover:text-texto')}`}>Certo /<br className="md:hidden"/> Errado</button>
              <button onClick={() => toggleType('flashcard')} className={`flex-1 py-2.5 md:py-2.5 rounded-xl md:rounded-lg border font-bold text-[9px] md:text-[10px] leading-tight uppercase flex items-center justify-center text-center transition-all cursor-pointer active:scale-[0.98] ${selectedTypes.includes('flashcard') ? (isLight ? 'bg-orange-50 border-orange-400 text-orange-700 shadow-sm scale-[1.02]' : 'bg-orange-500/10 border-orange-500 text-orange-500') : (isLight ? 'bg-white border-borda text-opaco hover:border-borda-forte hover:text-texto shadow-sm' : 'bg-fundo border-white/5 text-opaco hover:border-white/20 hover:text-texto')}`}>Flashcards</button>
            </div>
          </div>

          {/* ORIGEM (TOGGLE SEGMENTADO iOS STYLE) */}
          <div>
            <h3 className={`text-[10px] md:text-xs font-bold uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}><BrainCircuit size={16}/> 2. Origem das Questões</h3>
            <div className={`flex p-1.5 rounded-xl md:rounded-xl gap-1 border transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
              <button onClick={() => setQuestionSource('all')} className={`flex-1 py-3 md:py-2 rounded-[0.6rem] md:rounded-lg text-sm md:text-xs font-bold transition-all cursor-pointer ${questionSource === 'all' ? (isLight ? 'bg-fundo text-texto shadow-sm border border-borda' : 'bg-superficie text-texto shadow-sm border border-white/5') : 'text-opaco hover:text-texto'}`}>Geral</button>
              <button onClick={() => setQuestionSource('unseen')} className={`flex-1 py-3 md:py-2 rounded-[0.6rem] md:rounded-lg text-sm md:text-xs font-bold transition-all cursor-pointer ${questionSource === 'unseen' ? (isLight ? 'bg-sky-50 text-sky-700 shadow-sm border border-sky-200' : 'bg-[#00a8e1]/10 text-[#00a8e1] shadow-sm border border-[#00a8e1]/30') : 'text-opaco hover:text-texto'}`}>Só Inéditas</button>
              <button onClick={() => setQuestionSource('errors')} className={`flex-1 py-3 md:py-2 rounded-[0.6rem] md:rounded-lg text-sm md:text-xs font-bold transition-all cursor-pointer ${questionSource === 'errors' ? (isLight ? 'bg-red-50 text-red-700 shadow-sm border border-red-200' : 'bg-red-500/10 text-red-400 shadow-sm border border-red-500/30') : 'text-opaco hover:text-texto'}`}>Erros</button>
            </div>
          </div>

          {/* QUANTIDADE */}
          <div>
            <h3 className={`text-[10px] md:text-xs font-bold uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}><Target size={16}/> 3. Quantidade Máxima</h3>
            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <div className={`p-4 md:p-3 rounded-2xl md:rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-0 transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                <div>
                   <label className="block text-sm md:text-base font-bold text-texto mb-1 md:mb-0 transition-colors">Questões</label>
                   <span className="block text-[10px] md:text-[9px] text-opaco transition-colors">Vazio = Todas</span>
                </div>
                {/* O text-xl no mobile previne o zoom indesejado no input do iOS */}
                <input 
                  type="number" min="0" value={qLimit} onChange={(e) => setQLimit(e.target.value === '' ? '' : Number(e.target.value))}
                  disabled={!selectedTypes.includes('multiple_choice') && !selectedTypes.includes('true_false')}
                  className={`w-full md:w-16 text-center font-black text-xl md:text-lg border rounded-xl py-2 focus:outline-none transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm ${isLight ? 'bg-fundo border-borda text-sky-600 focus:border-sky-500 focus:bg-white' : 'bg-superficie border-white/5 text-[#00a8e1] focus:border-[#00a8e1]'}`}
                />
              </div>
              <div className={`p-4 md:p-3 rounded-2xl md:rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-0 transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                <div>
                   <label className="block text-sm md:text-base font-bold text-texto mb-1 md:mb-0 transition-colors">Flashcards</label>
                   <span className="block text-[10px] md:text-[9px] text-opaco transition-colors">Vazio = Todos</span>
                </div>
                <input 
                  type="number" min="0" value={fLimit} onChange={(e) => setFLimit(e.target.value === '' ? '' : Number(e.target.value))}
                  disabled={!selectedTypes.includes('flashcard')}
                  className={`w-full md:w-16 text-center font-black text-xl md:text-lg border rounded-xl py-2 focus:outline-none transition-colors disabled:opacity-30 disabled:cursor-not-allowed shadow-sm ${isLight ? 'bg-fundo border-borda text-orange-600 focus:border-orange-500 focus:bg-white' : 'bg-superficie border-white/5 text-orange-500 focus:border-orange-500'}`}
                />
              </div>
            </div>
          </div>

          

          {/* LIMITE DE TEMPO */}
          <div>
            <h3 className={`text-[10px] md:text-xs font-bold uppercase tracking-widest mb-3 flex items-center gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}><Timer size={16}/> 4. Limite de Tempo (Opcional)</h3>
            <div className={`p-4 md:p-3 rounded-2xl md:rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-0 transition-colors shadow-sm ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
              <div>
                 <label className="block text-sm md:text-base font-bold text-texto mb-1 md:mb-0 transition-colors">Duração da Prova (Minutos)</label>
                 <span className="block text-[10px] md:text-[9px] text-opaco transition-colors">Deixe vazio para fazer sem limite de tempo.</span>
              </div>
              <input 
                type="number" min="1" value={timeLimitMinutes} onChange={(e) => setTimeLimitMinutes(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="Ex: 270"
                className={`w-full md:w-24 text-center font-black text-xl md:text-lg border rounded-xl py-2 focus:outline-none transition-colors shadow-sm ${isLight ? 'bg-fundo border-borda text-purple-600 focus:border-purple-500 focus:bg-white' : 'bg-superficie border-white/5 text-purple-500 focus:border-purple-500'}`}
              />
            </div>
          </div>

          {/* DIRETÓRIOS (HÍBRIDO: TRILHAS E CADERNOS COM BUSCA) */}
          {!isAttention && (
            <div className="mb-4 md:mb-0 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                 <h3 className={`text-[10px] md:text-xs font-bold uppercase tracking-widest flex items-center gap-2 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}><Folder size={16}/> 5. Diretórios Fontes</h3>
                 
                 {/* TOGGLE TABS (Trilhas vs Cadernos) */}
                 <div className={`flex p-1 rounded-lg border shadow-sm transition-colors ${isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                    <button onClick={() => { setSourceTab('track'); setSearchTerm(''); }} className={`px-3 py-1.5 rounded-md text-[10px] md:text-xs font-bold transition-all cursor-pointer ${sourceTab === 'track' ? (isLight ? 'bg-sky-50 text-sky-700 shadow-sm' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : 'text-opaco hover:text-texto'}`}>Sua Trilha</button>
                    <button onClick={() => { setSourceTab('notebooks'); setSearchTerm(''); }} className={`px-3 py-1.5 rounded-md text-[10px] md:text-xs font-bold transition-all cursor-pointer ${sourceTab === 'notebooks' ? (isLight ? 'bg-purple-50 text-purple-700 shadow-sm' : 'bg-purple-500/10 text-purple-400') : 'text-opaco hover:text-texto'}`}>Cadernos</button>
                 </div>
              </div>

              {/* BARRA DE PESQUISA EM TEMPO REAL */}
              <div className="relative w-full">
                <input 
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={sourceTab === 'track' ? "Pesquisar disciplina ou assunto..." : "Pesquisar caderno ou subpasta..."}
                  className={`w-full border rounded-xl py-2.5 px-3.5 text-xs text-texto focus:outline-none transition-all shadow-sm ${isLight ? 'bg-white border-borda focus:border-purple-500' : 'bg-[#0f171e] border-white/10 focus:border-purple-400'}`}
                />
                {searchTerm && (
                  <button onClick={() => setSearchTerm('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-opaco hover:text-texto text-xs font-bold">Limpar</button>
                )}
              </div>

              {loading ? (
                <div className={`flex flex-col items-center py-6 gap-3 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}><Loader2 className="animate-spin" size={24} /></div>
              ) : (
                <div className={`flex flex-col gap-2 p-3 md:p-2 rounded-2xl md:rounded-2xl border max-h-[50vh] md:max-h-[300px] overflow-y-auto custom-scrollbar transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-[#0f171e] border-white/5 shadow-inner'}`}>
                  
                  {sourceTab === 'track' ? (
                    (() => {
                      const lowerTerm = searchTerm.toLowerCase();
                      const filteredDisciplines = disciplines.map(disc => {
                        const discMatches = disc.name.toLowerCase().includes(lowerTerm);
                        const matchingTopics = disc.topics.filter((t: any) => t.name.toLowerCase().includes(lowerTerm));
                        if (discMatches || matchingTopics.length > 0 || !searchTerm) {
                          return { ...disc, topics: discMatches ? disc.topics : matchingTopics };
                        }
                        return null;
                      }).filter(Boolean);

                      return filteredDisciplines.length === 0 ? (
                        <p className="text-opaco text-sm text-center py-4 transition-colors">Nenhum resultado encontrado.</p>
                      ) : (
                        filteredDisciplines.map((disc: any) => {
                          const isDiscSelected = selectedDisciplines.includes(disc.id);
                          const isExpanded = searchTerm ? true : expandedDisc.includes(disc.id); // Auto-expande se estiver buscando!
                          return (
                            <div key={disc.id} className={`shrink-0 rounded-xl md:rounded-xl border overflow-hidden transition-colors ${isLight ? 'bg-fundo border-borda shadow-sm hover:border-purple-300' : 'bg-superficie border-white/5 shadow-sm hover:border-purple-500/50'}`}>
                              <div className="flex items-center w-full">
                                <button onClick={() => setExpandedDisc(prev => isExpanded ? prev.filter(d => d !== disc.id) : [...prev, disc.id])} className="p-4 md:p-2.5 text-opaco hover:text-texto transition cursor-pointer">
                                  {isExpanded ? <ChevronDown size={20} className="md:w-4 md:h-4" /> : <ChevronRight size={20} className="md:w-4 md:h-4" />}
                                </button>
                                <div onClick={() => toggleDiscipline(disc.id)} className={`flex-1 flex items-center gap-3 p-4 md:p-2.5 pl-0 cursor-pointer transition ${isDiscSelected ? (isLight ? 'text-purple-700' : 'text-purple-400') : 'text-texto'}`}>
                                  {isDiscSelected ? <CheckSquare size={20} className={`md:w-4 md:h-4 ${isLight ? 'text-purple-600' : 'text-purple-500'}`} /> : <Square size={20} className="md:w-4 md:h-4 text-opaco" />}
                                  <span className="font-bold text-sm md:text-base">{disc.name}</span>
                                </div>
                              </div>
                              {isExpanded && disc.topics && disc.topics.length > 0 && (
                                <div className={`px-2 pb-2 flex flex-col gap-1 ml-6 border-l transition-colors ${isLight ? 'border-borda' : 'border-white/10'}`}>
                                  {disc.topics.map((topic: any) => {
                                    const isSelected = selectedTopics.includes(topic.id) || isDiscSelected;
                                    return (
                                      <div key={topic.id} onClick={() => !isDiscSelected && toggleTopic(topic.id)} className={`flex items-center gap-3 p-3 md:p-2 rounded-lg md:rounded cursor-pointer transition ${isSelected ? (isLight ? 'bg-purple-50 text-purple-700 font-bold' : 'bg-purple-500/10 text-purple-400') : (isLight ? 'bg-transparent text-opaco hover:bg-white hover:text-purple-600' : 'bg-transparent text-opaco hover:bg-white/5 hover:text-texto')} ${isDiscSelected ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                        {isSelected ? <CheckSquare size={18} className={`md:w-3.5 md:h-3.5 ${isLight ? 'text-purple-600' : 'text-purple-500'}`} /> : <Square size={18} className="md:w-3.5 md:h-3.5" />}
                                        <span className="text-[13px] font-medium leading-tight">{topic.name}</span>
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
                  ) : (
                    // ABA DOS CADERNOS COM FILTRO DE BUSCA
                    (() => {
                      const lowerTerm = searchTerm.toLowerCase();
                      const filteredNotebooks = notebooks.map(nb => {
                        const nbMatches = nb.name.toLowerCase().includes(lowerTerm);
                        const matchingSubs = nb.subNotebooks.filter((s: any) => s.name.toLowerCase().includes(lowerTerm));
                        if (nbMatches || matchingSubs.length > 0 || !searchTerm) {
                          return { ...nb, subNotebooks: nbMatches ? nb.subNotebooks : matchingSubs };
                        }
                        return null;
                      }).filter(Boolean);

                      return filteredNotebooks.length === 0 ? (
                        <p className="text-opaco text-sm text-center py-4 transition-colors">Nenhum caderno encontrado.</p>
                      ) : (
                        filteredNotebooks.map((nb: any) => {
                          const isNbSelected = selectedNotebooks.includes(nb.id);
                          const isExpanded = searchTerm ? true : expandedNotebooks.includes(nb.id);
                          return (
                            <div key={nb.id} className={`shrink-0 rounded-xl md:rounded-xl border overflow-hidden transition-colors ${isLight ? 'bg-fundo border-borda shadow-sm hover:border-purple-300' : 'bg-superficie border-white/5 shadow-sm hover:border-purple-500/50'}`}>
                              <div className="flex items-center w-full">
                                <button onClick={() => setExpandedNotebooks(prev => isExpanded ? prev.filter(n => n !== nb.id) : [...prev, nb.id])} className="p-4 md:p-2.5 text-opaco hover:text-texto transition cursor-pointer">
                                  {isExpanded ? <ChevronDown size={20} className="md:w-4 md:h-4" /> : <ChevronRight size={20} className="md:w-4 md:h-4" />}
                                </button>
                                <div onClick={() => toggleNotebook(nb.id)} className={`flex-1 flex items-center gap-3 p-4 md:p-2.5 pl-0 cursor-pointer transition ${isNbSelected ? (isLight ? 'text-purple-700' : 'text-purple-400') : 'text-texto'}`}>
                                  {isNbSelected ? <CheckSquare size={20} className={`md:w-4 md:h-4 ${isLight ? 'text-purple-600' : 'text-purple-500'}`} /> : <Square size={20} className="md:w-4 md:h-4 text-opaco" />}
                                  <span className="font-bold text-sm md:text-base">{nb.name}</span>
                                </div>
                              </div>
                              {isExpanded && nb.subNotebooks && nb.subNotebooks.length > 0 && (
                                <div className={`px-2 pb-2 flex flex-col gap-1 ml-6 border-l transition-colors ${isLight ? 'border-borda' : 'border-white/10'}`}>
                                  {nb.subNotebooks.map((sub: any) => {
                                    const isSelected = selectedSubNotebooks.includes(sub.id) || isNbSelected;
                                    return (
                                      <div key={sub.id} onClick={() => !isNbSelected && toggleSubNotebook(sub.id)} className={`flex items-center gap-3 p-3 md:p-2 rounded-lg md:rounded cursor-pointer transition ${isSelected ? (isLight ? 'bg-purple-50 text-purple-700 font-bold' : 'bg-purple-500/10 text-purple-400') : (isLight ? 'bg-transparent text-opaco hover:bg-white hover:text-purple-600' : 'bg-transparent text-opaco hover:bg-white/5 hover:text-texto')} ${isNbSelected ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                        {isSelected ? <CheckSquare size={18} className={`md:w-3.5 md:h-3.5 ${isLight ? 'text-purple-600' : 'text-purple-500'}`} /> : <Square size={18} className="md:w-3.5 md:h-3.5" />}
                                        <span className="text-[13px] font-medium leading-tight">{sub.name}</span>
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
                  )}
                </div>
              )}
            </div>
          )}

        </div>

        {/* STICKY FOOTER PREMIUM */}
        <div className={`rk-modal-footer p-4 md:p-6 border-t flex flex-col md:flex-row justify-end gap-3 shrink-0 pb-8 md:pb-6 transition-colors backdrop-blur-md ${isLight ? 'bg-white/90 border-borda shadow-[0_-10px_30px_rgba(0,0,0,0.05)]' : 'bg-[#19222c]/90 border-white/5'}`}>
          <button onClick={handleSafeClose} className={`w-full md:w-auto px-5 py-4 md:py-2.5 rounded-xl font-bold text-sm transition-all cursor-pointer active:scale-95 shadow-sm ${isLight ? 'bg-fundo border border-borda text-opaco hover:text-texto hover:bg-hover' : 'bg-transparent border border-white/10 text-opaco hover:text-texto hover:border-white/20 hover:bg-white/5'}`}>
            Cancelar
          </button>
          <button 
            onClick={handleGenerate} 
            disabled={generating || loading || selectedTypes.length === 0 || (!isAttention && selectedDisciplines.length === 0 && selectedTopics.length === 0 && selectedNotebooks.length === 0 && selectedSubNotebooks.length === 0)}
            className={`rk-btn-primary w-full md:w-auto px-6 py-4 md:py-2.5 rounded-xl font-bold text-base md:text-sm flex justify-center items-center gap-2 transition-all cursor-pointer active:scale-95 text-white disabled:opacity-50 disabled:shadow-none shadow-md ${isLight ? 'bg-purple-600 hover:bg-purple-700 shadow-purple-600/30' : 'bg-purple-500 hover:bg-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.4)]'}`}
          >
            {generating ? <Loader2 size={18} className="animate-spin" /> : <><Play size={16} className="fill-current" /> <span className="hidden md:inline">Extrair e</span> Começar Simulado</>}
          </button>
        </div>
      </div>
    </div>
  );
}