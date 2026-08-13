'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { X, BarChart2, CheckCircle2, AlertTriangle, Clock, Target, BookOpen, Loader2, ShieldAlert, ChevronDown, ChevronRight, Crown } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface TrackPerformancePanelProps {
  isOpen: boolean;
  onClose: () => void;
  trackId: string | null;
  folderPath?: any[]; // <--- MÁGICA: Recebe o caminho exato do Dashboard
}

export default function TrackPerformancePanel({ isOpen, onClose, trackId, folderPath = [] }: TrackPerformancePanelProps) {
  // LEITURA DO TEMA
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // MÁGICA: FUNÇÃO DE SAÍDA SEGURA E DO ESCUDO PROTETOR
  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onClose();
  }, [onClose]);
  
  const [loading, setLoading] = useState(true);
  const [topicsReport, setTopicsReport] = useState<any[]>([]);
  const [disciplinesRanking, setDisciplinesRanking] = useState<any[]>([]); // NOVO: Guarda o Ranking
  const [stats, setStats] = useState({ total: 0, studied: 0, pending: 0, errorProne: 0 });

  const [expandedDisciplines, setExpandedDisciplines] = useState<Record<string, boolean>>({});

  const toggleDiscipline = (discName: string) => {
    setExpandedDisciplines(prev => ({
      ...prev,
      [discName]: !prev[discName]
    }));
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, [isOpen]);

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

  useEffect(() => {
    if (!isOpen || !trackId) return;

    // === CIRURGIA 1: Motor de Relatório de Desempenho (Offline) ===
    async function fetchPerformanceData() {
      setLoading(true);
      try {
        const currentFolder = folderPath.length > 0 ? folderPath[folderPath.length - 1] : null;
        let dFilter = null;
        let tFilter = null;

        if (currentFolder) {
          if (currentFolder.type === 'discipline') dFilter = currentFolder.id;
          else if (currentFolder.type === 'topic') {
            dFilter = currentFolder.discipline_id;
            tFilter = currentFolder.id;
          }
        }

        let dConditions = [Q.where('track_id', trackId)];
        if (dFilter) dConditions.push(Q.where('id', dFilter));
        const disciplinesData = await database.get('disciplines').query(...dConditions).fetch();
        const disciplines = disciplinesData.map((d: any) => ({ id: d.id, name: d.name }));
        const discIds = disciplines.map(d => d.id);

        if (discIds.length === 0) {
          setTopicsReport([]); setStats({ total: 0, studied: 0, pending: 0, errorProne: 0 }); setLoading(false); return;
        }

        let tConditions: any[] = [Q.where('discipline_id', Q.oneOf(discIds))];
        if (tFilter) tConditions.push(Q.or(Q.where('id', tFilter), Q.where('parent_id', tFilter)));
        const topicsData = await database.get('topics').query(...tConditions).fetch();
        const allTopics = topicsData.map((t: any) => ({ id: t.id, name: t.name, discipline_id: t.disciplineId }));
        const validTopicIds = allTopics.map(t => t.id);

        if (validTopicIds.length === 0) {
          setTopicsReport([]); setStats({ total: 0, studied: 0, pending: 0, errorProne: 0 }); setLoading(false); return;
        }

        const completedTasksData = await database.get('planner_tasks').query(
          Q.where('track_id', trackId), Q.where('topic_id', Q.oneOf(validTopicIds))
        ).fetch();

        const studyCountMap: Record<string, number> = {};
        completedTasksData.forEach((t: any) => {
          if (t.topicId && t.isCompleted) studyCountMap[t.topicId] = (studyCountMap[t.topicId] || 0) + 1;
        });

        const questionsData = await database.get('questions').query(Q.where('topic_id', Q.oneOf(validTopicIds))).fetch();
        const questions = questionsData.map((q: any) => ({ id: q.id, topic_id: q.topicId }));
        const questionIds = questions.map(q => q.id);

        let errorCountMap: Record<string, number> = {};
        
        if (questionIds.length > 0) {
          const attemptsData = await database.get('question_attempts').query(
            Q.where('item_id', Q.oneOf(questionIds)), Q.where('is_correct', false)
          ).fetch();

          const flashcardsData = await database.get('flashcard_reviews').query(
            Q.where('item_id', Q.oneOf(questionIds)), Q.where('lapses', Q.gt(0))
          ).fetch();

          const qTopicMap: Record<string, string> = {};
          questions.forEach(q => { if (q.topic_id) qTopicMap[q.id] = q.topic_id; });

          attemptsData.forEach((att: any) => {
            const tId = qTopicMap[att.itemId];
            if (tId) errorCountMap[tId] = (errorCountMap[tId] || 0) + 1;
          });

          flashcardsData.forEach((fc: any) => {
            const tId = qTopicMap[fc.itemId];
            if (tId && fc.lapses) errorCountMap[tId] = (errorCountMap[tId] || 0) + fc.lapses;
          });
        }

        let studiedCount = 0;
        let errorProneCount = 0;

        const report = allTopics.map(topic => {
          const timesStudied = studyCountMap[topic.id] || 0;
          const errors = errorCountMap[topic.id] || 0;
          const discName = disciplines.find(d => d.id === topic.discipline_id)?.name || 'Geral';

          if (timesStudied > 0) studiedCount++;
          if (errors >= 2) errorProneCount++; 

          return { ...topic, disciplineName: discName, timesStudied, errors };
        });

        setTopicsReport(report);

        const discMap: Record<string, any> = {};
        report.forEach(topic => {
          if (!discMap[topic.disciplineName]) discMap[topic.disciplineName] = { name: topic.disciplineName, total: 0, studied: 0, errors: 0 };
          discMap[topic.disciplineName].total++;
          if (topic.timesStudied > 0) discMap[topic.disciplineName].studied++;
          discMap[topic.disciplineName].errors += topic.errors;
        });

        const ranking = Object.values(discMap).map(d => {
          const progress = d.total > 0 ? Math.round((d.studied / d.total) * 100) : 0;
          const score = progress - (d.errors * 2);
          return { ...d, progress, score };
        }).sort((a, b) => b.score - a.score);

        setDisciplinesRanking(ranking);
        setStats({ total: allTopics.length, studied: studiedCount, pending: allTopics.length - studiedCount, errorProne: errorProneCount });

      } catch (err) { console.error("Erro ao calcular relatório de desempenho local:", err); }
      setLoading(false);
    }

    fetchPerformanceData();
  }, [isOpen, trackId, folderPath]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex justify-center items-end md:items-center">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300" onClick={handleSafeClose} />
      
      <div className="relative w-full h-[100dvh] md:h-[85vh] md:max-w-[900px] bg-superficie shadow-[0_20px_60px_rgba(0,0,0,0.4)] md:border border-borda rounded-none md:rounded-3xl flex flex-col animate-in slide-in-from-bottom md:slide-in-from-bottom-0 md:zoom-in-95 duration-300 overflow-hidden transition-colors">
        
        {/* HEADER COM GRADIENTE PREMIUM NO CLARO */}
        <div className={`p-6 md:px-8 border-b flex items-center justify-between shrink-0 transition-colors ${theme === 'light' ? 'bg-gradient-to-r from-purple-100/80 to-transparent border-purple-200/60' : 'bg-gradient-to-r from-purple-600/10 to-blue-600/10 border-borda'}`}>
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${theme === 'light' ? 'bg-white text-purple-600 border border-purple-100 shadow-md' : 'bg-[#0f171e] text-purple-400 border border-white/5 hidden md:flex'}`}>
              <BarChart2 size={24} />
            </div>
            <div className="min-w-0 pr-4">
              <h2 className="text-xl md:text-2xl font-black text-texto tracking-wide transition-colors truncate">
                {folderPath && folderPath.length > 0 ? folderPath[folderPath.length - 1].name : 'Painel de Desempenho'}
              </h2>
              <p className="text-opaco text-xs md:text-sm font-medium transition-colors line-clamp-1">
                {folderPath && folderPath.length > 0 ? 'Aproveitamento detalhado desta pasta.' : 'Cobertura de edital, recorrência e pontos cegos.'}
              </p>
            </div>
          </div>
          <button onClick={handleSafeClose} className="text-opaco hover:text-texto transition cursor-pointer bg-hover hover:bg-borda p-2 rounded-full"><X size={20} /></button>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar flex flex-col gap-8 bg-superficie transition-colors">
          
          {loading ? (
            <div className={`flex flex-col items-center justify-center py-24 gap-4 transition-colors ${theme === 'light' ? 'text-purple-600' : 'text-purple-400'}`}>
              <Loader2 size={40} className="animate-spin" />
              <span className="font-bold">Analisando dados da trilha e histórico...</span>
            </div>
          ) : (
            <>
              {/* CARDS DE RESUMO ESTATÍSTICO (CARTÕES BRANCOS NO CLARO) */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Total de Tópicos</span>
                  <span className="text-3xl font-black text-texto transition-colors">{stats.total}</span>
                </div>
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Estudados / Vistos</span>
                  <span className={`text-3xl font-black transition-colors ${theme === 'light' ? 'text-emerald-600' : 'text-green-400'}`}>{stats.studied}</span>
                </div>
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Pendentes na Grade</span>
                  <span className="text-3xl font-black text-opaco transition-colors">{stats.pending}</span>
                </div>
                <div className={`p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className={`text-[10px] font-bold uppercase tracking-widest mb-1 transition-colors ${theme === 'light' ? 'text-red-500' : 'text-red-500'}`}>Pontos Cegos (Erros)</span>
                  <span className={`text-3xl font-black transition-colors ${theme === 'light' ? 'text-red-600' : 'text-red-500'}`}>{stats.errorProne}</span>
                </div>
              </div>

              {/* NOVO: RANKING DE DISCIPLINAS (Só aparece na raiz da Trilha) */}
              {folderPath.length === 0 && disciplinesRanking.length > 0 && (
                <div className="flex flex-col gap-4 mt-2 mb-2 animate-in fade-in">
                  <h3 className="text-xs font-bold text-opaco uppercase tracking-widest flex items-center gap-2 mb-1 transition-colors">
                    <Crown size={16} className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}/> Ranking de Disciplinas
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
                    {disciplinesRanking.map((nb, index) => {
                      const isTop = index === 0;
                      return (
                        <div key={nb.name} className={`p-4 md:p-5 rounded-2xl border flex flex-col gap-4 transition-colors shadow-sm ${theme === 'light' ? 'bg-white border-borda hover:border-sky-300 hover:shadow-md' : 'bg-superficie border-borda hover:border-[#00a8e1]/50 hover:shadow-lg'}`}>
                          <div className="flex items-center gap-3">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-lg transition-colors shrink-0 ${isTop ? (theme === 'light' ? 'bg-amber-100 text-amber-600' : 'bg-yellow-500/10 text-yellow-500') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda' : 'bg-[#0f171e] text-[#8197a4] border border-white/5')}`}>
                              #{index + 1}
                            </div>
                            <div className="flex flex-col flex-1 min-w-0 pr-2">
                              <h4 className="font-bold text-sm text-texto transition-colors truncate">{nb.name}</h4>
                              <div className="flex items-center gap-2 mt-1">
                                <div className="w-full h-1.5 bg-borda rounded-full overflow-hidden">
                                  <div className={`h-full transition-all ${theme === 'light' ? 'bg-sky-600' : 'bg-[#00a8e1]'}`} style={{ width: `${nb.progress}%` }} />
                                </div>
                                <span className="text-[10px] font-bold text-opaco uppercase whitespace-nowrap">{nb.progress}%</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                             <div className={`border px-2.5 py-1.5 rounded-lg text-[10px] md:text-xs font-bold flex items-center gap-1.5 transition-colors ${theme === 'light' ? 'bg-sky-50 border-sky-200 text-sky-700' : 'bg-fundo border-borda text-opaco'}`}>
                               <Target size={12} className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}/> {nb.studied} <span className="text-opaco">/ {nb.total}</span>
                             </div>
                             {nb.errors > 0 && (
                               <div className={`border px-2.5 py-1.5 rounded-lg text-[10px] md:text-xs font-bold flex items-center gap-1.5 transition-colors ${theme === 'light' ? 'bg-red-50 border-red-200 text-red-600' : 'bg-red-500/10 border-red-500/30 text-red-400'}`}>
                                 <ShieldAlert size={12}/> {nb.errors} Erros
                               </div>
                             )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* MATRIZ DE RECORRÊNCIA (SANFONA) - AGORA ORDENADA PELO RANKING */}
              <div className="flex flex-col gap-4 mt-2">
                <h3 className="text-xs font-bold text-opaco uppercase tracking-widest flex items-center gap-2 mb-2 transition-colors">
                  <BookOpen size={16} className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}/> Matriz de Recorrência (Assuntos)
                </h3>

                {topicsReport.length === 0 ? (
                  <div className={`text-center py-12 text-sm rounded-3xl border border-dashed flex flex-col items-center gap-4 transition-colors ${theme === 'light' ? 'bg-white border-borda text-opaco' : 'bg-fundo border-borda text-opaco'}`}>
                    <BookOpen size={40} className="opacity-20" />
                    Nenhum tópico cadastrado nesta trilha ainda.<br/>Use o botão de configurar plano para gerar a estrutura.
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    {/* AGRUPAMENTO POR DISCIPLINA (Ordenado pelo disciplinesRanking) */}
                    {disciplinesRanking.map((discRank) => {
                      const discName = discRank.name;
                      const topics = topicsReport.filter(t => t.disciplineName === discName);
                      if (topics.length === 0) return null;

                      const isExpanded = expandedDisciplines[discName];
                      const coveredCount = discRank.studied;
                      const totalCount = discRank.total;
                      const progress = discRank.progress;

                      return (
                        <div key={discName} className={`rounded-2xl overflow-hidden transition-all duration-300 shadow-md border ${isExpanded ? (theme === 'light' ? 'bg-white border-sky-300 shadow-[0_10px_30px_rgba(2,132,199,0.1)]' : 'bg-superficie border-[#00a8e1]/40 shadow-[0_10px_30px_rgba(0,168,225,0.1)]') : (theme === 'light' ? 'bg-white border-borda hover:border-sky-300 hover:shadow-lg' : 'bg-superficie border-borda hover:border-borda-forte hover:shadow-lg')}`}>
                          
                          {/* CABEÇALHO DA DISCIPLINA */}
                          <button
                            onClick={() => toggleDiscipline(discName)}
                            className={`w-full flex items-center justify-between p-5 transition-all cursor-pointer relative overflow-hidden ${isExpanded ? (theme === 'light' ? 'bg-sky-50/50 border-b border-sky-100' : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent border-b border-[#00a8e1]/20') : 'bg-transparent hover:bg-hover'}`}
                          >
                            <div className="flex items-center gap-5 relative z-10">
                              <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${isExpanded ? (theme === 'light' ? 'bg-sky-600 text-white shadow-[0_0_20px_rgba(2,132,199,0.3)] scale-110' : 'bg-[#00a8e1] text-white shadow-[0_0_20px_rgba(0,168,225,0.4)] scale-110') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda' : 'bg-fundo text-opaco border border-borda')}`}>
                                <BookOpen size={20} />
                              </div>
                              <div className="flex flex-col items-start text-left">
                                <span className={`font-black text-lg tracking-wide drop-shadow-sm transition-colors ${theme === 'light' ? (isExpanded ? 'text-sky-800' : 'text-texto') : 'text-texto'}`}>
                                  {discName}
                                </span>
                                <div className="flex items-center gap-2 mt-1">
                                  <div className="w-24 h-1.5 bg-borda rounded-full overflow-hidden border border-transparent">
                                    <div className={`h-full transition-all duration-500 ${theme === 'light' ? 'bg-sky-600' : 'bg-[#00a8e1]'}`} style={{ width: `${progress}%` }} />
                                  </div>
                                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest transition-colors">{progress}% Concluído</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-5 relative z-10">
                              <div className="flex flex-col items-end hidden md:flex">
                                <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-0.5 transition-colors">Progresso</span>
                                <span className={`text-sm font-black transition-colors ${coveredCount === totalCount ? (theme === 'light' ? 'text-emerald-600' : 'text-green-400') : (theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]')}`}>
                                  {coveredCount} <span className="text-opaco font-medium text-xs">/ {totalCount}</span>
                                </span>
                              </div>
                              <div className={`p-2.5 rounded-xl transition-all duration-300 flex items-center justify-center ${isExpanded ? (theme === 'light' ? 'bg-sky-100 rotate-180' : 'bg-borda rotate-180') : 'bg-fundo border border-borda'}`}>
                                <ChevronDown size={18} className={isExpanded ? (theme === 'light' ? 'text-sky-600' : 'text-texto') : 'text-opaco'} />
                              </div>
                            </div>
                          </button>

                          {/* LISTA DE ASSUNTOS (CONTEÚDO DA SANFONA) */}
                          <div className={`transition-all duration-500 ease-in-out ${isExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'}`}>
                            <div className={`p-5 flex flex-col gap-3 transition-colors ${theme === 'light' ? 'bg-fundo/40' : 'bg-[#0f171e]/80'}`}>
                              {topics.map((topic: any) => {
                                const isCovered = topic.timesStudied > 0;
                                const hasErrors = topic.errors >= 2;

                                return (
                                  <div key={topic.id} className={`group relative border p-4 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all hover:shadow-md ml-2 md:ml-6 ${theme === 'light' ? 'bg-white border-borda hover:border-sky-300' : 'bg-superficie border-borda hover:border-borda-forte'}`}>
                                    
                                    {/* Indicador lateral de status (Linha conectora) */}
                                    <div className={`absolute -left-4 top-1/2 -translate-y-1/2 w-1.5 h-8 rounded-r-full transition-colors ${isCovered ? (theme === 'light' ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]' : 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.5)]') : 'bg-borda'}`}></div>

                                    <div className="flex flex-col gap-1 min-w-0 flex-1 pl-2">
                                      <h4 className={`font-bold text-sm truncate transition-colors text-texto ${theme === 'light' ? 'group-hover:text-sky-600' : 'group-hover:text-[#00a8e1]'}`}>{topic.name}</h4>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                                      {/* Status de Recorrência */}
                                      <div className={`border px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 shadow-sm transition-colors ${theme === 'light' ? 'bg-sky-50 border-sky-200 text-sky-700' : 'bg-fundo border-borda text-opaco'}`}>
                                        <Clock size={14} className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}/> Estudado: <strong className="text-texto transition-colors">{topic.timesStudied}x</strong>
                                      </div>

                                      {/* Alerta de Erros / Ponto Cego */}
                                      {hasErrors && (
                                        <div className={`border px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-colors ${theme === 'light' ? 'bg-red-50 border-red-200 text-red-600 shadow-[0_0_10px_rgba(220,38,38,0.1)]' : 'bg-red-500/10 border-red-500/30 text-red-400 shadow-[0_0_15px_rgba(239,68,68,0.15)]'}`} title="Muitos erros acumulados neste assunto">
                                          <ShieldAlert size={14}/> Ponto Cego ({topic.errors})
                                        </div>
                                      )}

                                      {/* Status Visual */}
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
              </div>
            </>
          )}

        </div>

        {/* FOOTER */}
        <div className={`p-6 border-t flex justify-end shrink-0 transition-colors ${theme === 'light' ? 'bg-fundo/40 border-borda' : 'bg-fundo border-borda'}`}>
          <button onClick={handleSafeClose} className={`px-6 py-2.5 rounded-xl font-bold text-sm transition cursor-pointer shadow-sm ${theme === 'light' ? 'bg-white border border-borda text-opaco hover:text-texto hover:bg-hover' : 'bg-hover hover:bg-borda text-texto'}`}>
            Fechar Painel
          </button>
        </div>

      </div>
    </div>
  );
}