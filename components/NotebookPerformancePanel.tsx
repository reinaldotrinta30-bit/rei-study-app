'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { X, BarChart2, CheckCircle2, AlertTriangle, Clock, Target, BookOpen, Loader2, ShieldAlert, ChevronDown, ChevronRight, Zap, Network, Crown } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface NotebookPerformancePanelProps {
  isOpen: boolean;
  onClose: () => void;
  notebookId: string | null;
}

const stripFormat = (text: string | undefined | null) => {
  if (!text) return 'Item sem título';
  return text.replace(/<[^>]*>?/gm, '').replace(/(\*\*|~~|__)/g, '').trim();
};

export default function NotebookPerformancePanel({ isOpen, onClose, notebookId }: NotebookPerformancePanelProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [loading, setLoading] = useState(true);
  const [itemsReport, setItemsReport] = useState<any[]>([]);
  const [generalReport, setGeneralReport] = useState<any[]>([]); // NOVO: Guarda o Ranking Geral
  const [stats, setStats] = useState({ total: 0, studied: 0, pending: 0, errorProne: 0 });
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [notebookName, setNotebookName] = useState('Meu Caderno');

  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onClose();
  }, [onClose]);

  const toggleGroup = (groupName: string) => {
    setExpandedGroups(prev => ({ ...prev, [groupName]: !prev[groupName] }));
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('global-modal-open');
    const handlePopState = () => handleSafeClose();
    window.addEventListener('popstate', handlePopState);

    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => handleSafeClose());
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [isOpen, handleSafeClose]);

  useEffect(() => {
    if (!isOpen) return;

    // === CIRURGIA FINAL: Motor de Estatísticas dos Cadernos (Offline) ===
    async function fetchPerformanceData() {
      setLoading(true);

      const parseContent = (c: any) => {
        if (!c) return null;
        let parsed = c;
        try {
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
        } catch(e) {}
        return parsed;
      };

      try {
        if (notebookId) {
          // ==========================================
          // MODO 1: CADERNO ESPECÍFICO (MICRO)
          // ==========================================
          const nbData = await database.get('notebooks').find(notebookId);
          if (nbData) setNotebookName((nbData as any).name);

          const nItemsData = await database.get('notebook_items').query(Q.where('notebook_id', notebookId)).fetch();
          const itemIds = [...new Set(nItemsData.map((ni: any) => ni.itemId))];

          if (itemIds.length === 0) {
            setItemsReport([]); setStats({ total: 0, studied: 0, pending: 0, errorProne: 0 }); setLoading(false); return;
          }

          const questionsData = await database.get('questions').query(Q.where('id', Q.oneOf(itemIds))).fetch();
          const allItems = questionsData.map((q: any) => ({
             id: q.id, type: q.type, name: q.name, content: parseContent(q.content)
          }));

          const attemptsData = await database.get('question_attempts').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
          const flashcardsData = await database.get('flashcard_reviews').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();

          const studyCountMap: Record<string, number> = {};
          const errorCountMap: Record<string, number> = {};

          attemptsData.forEach((att: any) => {
            if (att.notebookId && att.notebookId !== notebookId) return; 
            studyCountMap[att.itemId] = (studyCountMap[att.itemId] || 0) + 1;
            if (!att.isCorrect) errorCountMap[att.itemId] = (errorCountMap[att.itemId] || 0) + 1;
          });

          flashcardsData.forEach((fc: any) => {
            studyCountMap[fc.itemId] = (studyCountMap[fc.itemId] || 0) + (fc.reps || 1);
            if (fc.lapses && fc.lapses > 0) errorCountMap[fc.itemId] = (errorCountMap[fc.itemId] || 0) + fc.lapses;
          });

          let studiedCount = 0; let errorProneCount = 0;

          const report = allItems.map(item => {
            const timesStudied = studyCountMap[item.id] || 0;
            const errors = errorCountMap[item.id] || 0;
            let groupName = 'Questões';
            if (item.type === 'flashcard') groupName = 'Flashcards';
            if (item.type === 'mindmap') groupName = 'Mapas Mentais';
            if (item.type === 'note') groupName = 'Notas de Estudo';

            const rawTitle = item.type === 'flashcard' ? item.content?.front : item.type === 'mindmap' || item.type === 'note' ? item.name || item.content?.title : item.content?.prompt;
            if (timesStudied > 0) studiedCount++;
            if (errors >= 2) errorProneCount++; 

            return { ...item, groupName, displayName: stripFormat(rawTitle), timesStudied, errors };
          });

          setItemsReport(report);
          setStats({ total: allItems.length, studied: studiedCount, pending: allItems.length - studiedCount, errorProne: errorProneCount });

        } else {
          // ==========================================
          // MODO 2: VISÃO GERAL (MACRO E RANKING)
          // ==========================================
          setNotebookName('Visão Geral dos Cadernos');

          const allNotebooks = await database.get('notebooks').query().fetch();
          const nItemsData = await database.get('notebook_items').query().fetch();
          
          const rawItemIds = [...new Set(nItemsData.map((ni: any) => ni.itemId))];

          if (allNotebooks.length === 0 || rawItemIds.length === 0) {
            setGeneralReport([]); setStats({ total: 0, studied: 0, pending: 0, errorProne: 0 }); setLoading(false); return;
          }

          const questionsData = await database.get('questions').query(Q.where('id', Q.oneOf(rawItemIds))).fetch();
          const validItemIds = questionsData.map((q: any) => q.id);

          const linkedItems = nItemsData.filter((ni: any) => validItemIds.includes(ni.itemId)).map((ni: any) => ({ notebook_id: ni.notebookId, item_id: ni.itemId }));
          const itemIds = [...new Set(linkedItems.map((i: any) => i.item_id))];

          if (itemIds.length === 0) {
            setGeneralReport([]); setStats({ total: 0, studied: 0, pending: 0, errorProne: 0 }); setLoading(false); return;
          }

          const attemptsData = await database.get('question_attempts').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
          const flashcardsData = await database.get('flashcard_reviews').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();

          let globalTotal = 0; let globalStudied = 0; let globalErrorProne = 0;

          const report = allNotebooks.map((nb: any) => {
            const nbItems = linkedItems.filter((ni: any) => ni.notebook_id === nb.id);
            const nbItemIds = nbItems.map((ni: any) => ni.item_id);

            let nbStudied = 0; let nbErrors = 0;
            const studyMap: Record<string, number> = {};
            const errorMap: Record<string, number> = {};

            attemptsData.forEach((att: any) => {
              if (!nbItemIds.includes(att.itemId)) return;
              if (att.notebookId && att.notebookId !== nb.id) return;
              studyMap[att.itemId] = (studyMap[att.itemId] || 0) + 1;
              if (!att.isCorrect) errorMap[att.itemId] = (errorMap[att.itemId] || 0) + 1;
            });

            flashcardsData.forEach((fc: any) => {
              if (!nbItemIds.includes(fc.itemId)) return;
              studyMap[fc.itemId] = (studyMap[fc.itemId] || 0) + (fc.reps || 1);
              if (fc.lapses && fc.lapses > 0) errorMap[fc.itemId] = (errorMap[fc.itemId] || 0) + fc.lapses;
            });

            nbItems.forEach((ni: any) => {
              const times = studyMap[ni.item_id] || 0;
              const errs = errorMap[ni.item_id] || 0;
              if (times > 0) nbStudied++;
              if (errs >= 2) nbErrors++;
            });

            globalTotal += nbItems.length;
            globalStudied += nbStudied;
            globalErrorProne += nbErrors;

            const progress = nbItems.length > 0 ? Math.round((nbStudied / nbItems.length) * 100) : 0;
            const score = progress - (nbErrors * 5); 

            return { id: nb.id, name: nb.name, totalItems: nbItems.length, studied: nbStudied, errors: nbErrors, progress, score };
          });

          const validReport = report.filter(r => r.totalItems > 0).sort((a, b) => b.score - a.score);
          setGeneralReport(validReport);
          setStats({ total: globalTotal, studied: globalStudied, pending: globalTotal - globalStudied, errorProne: globalErrorProne });
        }

      } catch (err) { console.error("Erro ao calcular relatório de cadernos offline:", err); }
      setLoading(false);
    }

    fetchPerformanceData();
  }, [isOpen, notebookId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex justify-center items-end md:items-center">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300" onClick={handleSafeClose} />
      
      <div className="relative w-full h-[100dvh] md:h-[85vh] md:max-w-[900px] bg-superficie shadow-[0_20px_60px_rgba(0,0,0,0.4)] md:border border-borda rounded-none md:rounded-3xl flex flex-col animate-in slide-in-from-bottom md:slide-in-from-bottom-0 md:zoom-in-95 duration-300 overflow-hidden transition-colors">
        
        {/* HEADER COM GRADIENTE PREMIUM CADERNO (ROXO) */}
        <div className={`p-6 md:px-8 border-b flex items-center justify-between shrink-0 transition-colors ${theme === 'light' ? 'bg-gradient-to-r from-purple-100/80 to-transparent border-purple-200/60' : 'bg-gradient-to-r from-purple-600/10 to-transparent border-borda'}`}>
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${theme === 'light' ? 'bg-white text-purple-600 border border-purple-100 shadow-md' : 'bg-[#0f171e] text-purple-400 border border-white/5 hidden md:flex'}`}>
              <BarChart2 size={24} />
            </div>
            <div className="min-w-0 pr-4">
              <h2 className="text-xl md:text-2xl font-black text-texto tracking-wide transition-colors truncate">{notebookName}</h2>
              <p className="text-opaco text-xs md:text-sm font-medium transition-colors">Aproveitamento e histórico deste caderno isolado.</p>
            </div>
          </div>
          <button onClick={handleSafeClose} className="text-opaco hover:text-texto transition cursor-pointer bg-hover hover:bg-borda p-2 rounded-full shrink-0"><X size={20} /></button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar flex flex-col gap-8 bg-superficie transition-colors">
          
          {loading ? (
            <div className={`flex flex-col items-center justify-center py-24 gap-4 transition-colors ${theme === 'light' ? 'text-purple-600' : 'text-purple-400'}`}>
              <Loader2 size={40} className="animate-spin" />
              <span className="font-bold">Analisando histórico do caderno...</span>
            </div>
          ) : (
            <>
              {/* CARDS DE RESUMO ESTATÍSTICO */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Total de Itens</span>
                  <span className="text-3xl font-black text-texto transition-colors">{stats.total}</span>
                </div>
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Estudados / Vistos</span>
                  <span className={`text-3xl font-black transition-colors ${theme === 'light' ? 'text-emerald-600' : 'text-green-400'}`}>{stats.studied}</span>
                </div>
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Pendentes no Caderno</span>
                  <span className="text-3xl font-black text-opaco transition-colors">{stats.pending}</span>
                </div>
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className={`text-[10px] font-bold uppercase tracking-widest mb-1 transition-colors ${theme === 'light' ? 'text-red-500' : 'text-red-500'}`}>Pontos Cegos (Erros)</span>
                  <span className={`text-3xl font-black transition-colors ${theme === 'light' ? 'text-red-600' : 'text-red-500'}`}>{stats.errorProne}</span>
                </div>
              </div>

              {/* MATRIZ DE RECORRÊNCIA POR TIPO DE CONTEÚDO */}
              {/* MATRIZ DE RECORRÊNCIA OU RANKING DE CADERNOS */}
              <div className="flex flex-col gap-4 mt-2">
                {!notebookId ? (
                  <>
                    <h3 className="text-xs font-bold text-opaco uppercase tracking-widest flex items-center gap-2 mb-2 transition-colors">
                      <Crown size={16} className={theme === 'light' ? 'text-purple-600' : 'text-purple-400'}/> Ranking de Cadernos
                    </h3>

                    {generalReport.length === 0 ? (
                      <div className={`text-center py-12 text-sm rounded-3xl border border-dashed flex flex-col items-center gap-4 transition-colors ${theme === 'light' ? 'bg-white border-borda text-opaco' : 'bg-fundo border-borda text-opaco'}`}>
                        <BookOpen size={40} className="opacity-20" />
                        Sua biblioteca de cadernos está vazia ou sem itens.<br/>Crie cadernos e vincule itens para ativar o ranking.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-4">
                        {generalReport.map((nb, index) => {
                          const isTop = index === 0;
                          return (
                            <div key={nb.id} className={`p-4 md:p-5 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors shadow-sm ${theme === 'light' ? 'bg-white border-borda hover:border-purple-300 hover:shadow-md' : 'bg-superficie border-borda hover:border-purple-500/50 hover:shadow-lg'}`}>
                              <div className="flex items-center gap-4 flex-1">
                                <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center font-black text-lg transition-colors ${isTop ? (theme === 'light' ? 'bg-amber-100 text-amber-600 shadow-sm' : 'bg-yellow-500/10 text-yellow-500') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda' : 'bg-[#0f171e] text-[#8197a4] border border-white/5')}`}>
                                  #{index + 1}
                                </div>
                                <div className="flex flex-col flex-1 min-w-0 pr-4">
                                  <h4 className="font-bold text-sm md:text-base text-texto transition-colors truncate">{nb.name}</h4>
                                  <div className="flex items-center gap-2 mt-1">
                                    <div className="w-full max-w-[150px] h-1.5 bg-borda rounded-full overflow-hidden">
                                      <div className={`h-full transition-all ${theme === 'light' ? 'bg-purple-600' : 'bg-purple-500'}`} style={{ width: `${nb.progress}%` }} />
                                    </div>
                                    <span className="text-[10px] font-bold text-opaco uppercase whitespace-nowrap">{nb.progress}% Coberto</span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 shrink-0">
                                 <div className={`border px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 shadow-sm transition-colors ${theme === 'light' ? 'bg-purple-50 border-purple-200 text-purple-700' : 'bg-fundo border-borda text-opaco'}`}>
                                   <Target size={14} className={theme === 'light' ? 'text-purple-600' : 'text-purple-400'}/> {nb.studied} <span className="text-opaco">/ {nb.totalItems}</span>
                                 </div>
                                 {nb.errors > 0 && (
                                   <div className={`border px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors ${theme === 'light' ? 'bg-red-50 border-red-200 text-red-600' : 'bg-red-500/10 border-red-500/30 text-red-400'}`}>
                                     <ShieldAlert size={14}/> {nb.errors} <span className="hidden md:inline">Pontos Cegos</span>
                                   </div>
                                 )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <h3 className="text-xs font-bold text-opaco uppercase tracking-widest flex items-center gap-2 mb-2 transition-colors">
                      <Target size={16} className={theme === 'light' ? 'text-purple-600' : 'text-purple-400'}/> Aproveitamento por Tipo
                    </h3>

                    {itemsReport.length === 0 ? (
                      <div className={`text-center py-12 text-sm rounded-3xl border border-dashed flex flex-col items-center gap-4 transition-colors ${theme === 'light' ? 'bg-white border-borda text-opaco' : 'bg-fundo border-borda text-opaco'}`}>
                        <BookOpen size={40} className="opacity-20" />
                        Seu caderno está vazio.<br/>Salve arquivos aqui para acompanhar o desempenho.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-4">
                        {Object.entries(
                          itemsReport.reduce((acc: Record<string, any[]>, item) => {
                            if (!acc[item.groupName]) acc[item.groupName] = [];
                            acc[item.groupName].push(item);
                            return acc;
                          }, {})
                        ).map(([groupName, items]) => {
                          const isExpanded = expandedGroups[groupName];
                          const coveredCount = items.filter(t => t.timesStudied > 0).length;
                          const totalCount = items.length;
                          const progress = Math.round((coveredCount / totalCount) * 100) || 0;
                          
                          const Icon = groupName === 'Flashcards' ? Zap : groupName === 'Mapas Mentais' ? Network : groupName === 'Notas de Estudo' ? BookOpen : Target;

                          return (
                            <div key={groupName} className={`rounded-2xl overflow-hidden transition-all duration-300 shadow-md border ${isExpanded ? (theme === 'light' ? 'bg-white border-purple-300 shadow-[0_10px_30px_rgba(168,85,247,0.1)]' : 'bg-superficie border-purple-500/40 shadow-[0_10px_30px_rgba(168,85,247,0.1)]') : (theme === 'light' ? 'bg-white border-borda hover:border-purple-300 hover:shadow-lg' : 'bg-superficie border-borda hover:border-borda-forte hover:shadow-lg')}`}>
                              
                              <button
                                onClick={() => toggleGroup(groupName)}
                                className={`w-full flex items-center justify-between p-5 transition-all cursor-pointer relative overflow-hidden ${isExpanded ? (theme === 'light' ? 'bg-purple-50/50 border-b border-purple-100' : 'bg-gradient-to-r from-purple-500/10 to-transparent border-b border-purple-500/20') : 'bg-transparent hover:bg-hover'}`}
                              >
                                <div className="flex items-center gap-5 relative z-10">
                                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${isExpanded ? (theme === 'light' ? 'bg-purple-600 text-white shadow-[0_0_20px_rgba(168,85,247,0.3)] scale-110' : 'bg-purple-500 text-white shadow-[0_0_20px_rgba(168,85,247,0.4)] scale-110') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda' : 'bg-fundo text-opaco border border-borda')}`}>
                                    <Icon size={20} />
                                  </div>
                                  <div className="flex flex-col items-start text-left">
                                    <span className={`font-black text-lg tracking-wide drop-shadow-sm transition-colors ${theme === 'light' ? (isExpanded ? 'text-purple-800' : 'text-texto') : 'text-texto'}`}>
                                      {groupName}
                                    </span>
                                    <div className="flex items-center gap-2 mt-1">
                                      <div className="w-24 h-1.5 bg-borda rounded-full overflow-hidden border border-transparent">
                                        <div className={`h-full transition-all duration-500 ${theme === 'light' ? 'bg-purple-600' : 'bg-purple-500'}`} style={{ width: `${progress}%` }} />
                                      </div>
                                      <span className="text-[10px] font-bold text-opaco uppercase tracking-widest transition-colors">{progress}% Visto</span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-5 relative z-10">
                                  <div className="flex flex-col items-end hidden md:flex">
                                    <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-0.5 transition-colors">Progresso</span>
                                    <span className={`text-sm font-black transition-colors ${coveredCount === totalCount ? (theme === 'light' ? 'text-emerald-600' : 'text-green-400') : (theme === 'light' ? 'text-purple-600' : 'text-purple-400')}`}>
                                      {coveredCount} <span className="text-opaco font-medium text-xs">/ {totalCount}</span>
                                    </span>
                                  </div>
                                  <div className={`p-2.5 rounded-xl transition-all duration-300 flex items-center justify-center ${isExpanded ? (theme === 'light' ? 'bg-purple-100 rotate-180' : 'bg-borda rotate-180') : 'bg-fundo border border-borda'}`}>
                                    <ChevronDown size={18} className={isExpanded ? (theme === 'light' ? 'text-purple-600' : 'text-texto') : 'text-opaco'} />
                                  </div>
                                </div>
                              </button>

                              <div className={`transition-all duration-500 ease-in-out ${isExpanded ? 'max-h-[3000px] opacity-100' : 'max-h-0 opacity-0'}`}>
                                <div className={`p-5 flex flex-col gap-3 transition-colors ${theme === 'light' ? 'bg-fundo/40' : 'bg-[#0f171e]/80'}`}>
                                  {items.map((item: any) => {
                                    const isCovered = item.timesStudied > 0;
                                    const hasErrors = item.errors >= 2;

                                    return (
                                      <div key={item.id} className={`group relative border p-4 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all hover:shadow-md ml-2 md:ml-6 ${theme === 'light' ? 'bg-white border-borda hover:border-purple-300' : 'bg-superficie border-borda hover:border-borda-forte'}`}>
                                        <div className={`absolute -left-4 top-1/2 -translate-y-1/2 w-1.5 h-8 rounded-r-full transition-colors ${isCovered ? (theme === 'light' ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]' : 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.5)]') : 'bg-borda'}`}></div>

                                        <div className="flex flex-col gap-1 min-w-0 flex-1 pl-2">
                                          <h4 className={`font-bold text-sm truncate transition-colors text-texto ${theme === 'light' ? 'group-hover:text-purple-600' : 'group-hover:text-purple-400'}`}>{item.displayName}</h4>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                                          <div className={`border px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 shadow-sm transition-colors ${theme === 'light' ? 'bg-purple-50 border-purple-200 text-purple-700' : 'bg-fundo border-borda text-opaco'}`}>
                                            <Clock size={14} className={theme === 'light' ? 'text-purple-600' : 'text-purple-400'}/> Tentativas: <strong className="text-texto transition-colors">{item.timesStudied}x</strong>
                                          </div>

                                          {hasErrors && (
                                            <div className={`border px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors ${theme === 'light' ? 'bg-red-50 border-red-200 text-red-600 shadow-[0_0_10px_rgba(220,38,38,0.1)]' : 'bg-red-500/10 border-red-500/30 text-red-400 shadow-[0_0_15px_rgba(239,68,68,0.15)]'}`} title="Muitos erros neste item">
                                              <ShieldAlert size={14}/> Ponto Cego ({item.errors})
                                            </div>
                                          )}

                                          <span className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors shadow-sm ${isCovered ? (theme === 'light' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-green-500/10 text-green-400 border border-green-500/20') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda' : 'bg-fundo text-opaco border border-borda')}`}>
                                            {isCovered ? 'Visto' : 'Não Visto'}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}

        </div>

        <div className={`p-6 border-t flex justify-end shrink-0 transition-colors ${theme === 'light' ? 'bg-fundo/40 border-borda' : 'bg-fundo border-borda'}`}>
          <button onClick={handleSafeClose} className={`px-6 py-2.5 rounded-xl font-bold text-sm transition cursor-pointer shadow-sm ${theme === 'light' ? 'bg-white border border-borda text-opaco hover:text-texto hover:bg-hover' : 'bg-hover hover:bg-borda text-texto'}`}>
            Fechar Painel
          </button>
        </div>

      </div>
    </div>
  );
}