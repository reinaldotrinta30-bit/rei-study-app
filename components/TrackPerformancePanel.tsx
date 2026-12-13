'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { X, BarChart2, CheckCircle2, AlertTriangle, Clock, Target, BookOpen, Loader2, ShieldAlert, ChevronDown, ChevronRight, Crown, Folder, FolderOpen, Zap, Network, FileText, Play } from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface TrackPerformancePanelProps {
  isOpen: boolean;
  onClose: () => void;
  trackId: string | null;
  folderPath?: any[];
  onQuickStart?: (module: string, folderType: string, folderId: string) => void;
}

const stripFormat = (text: string | undefined | null) => {
  if (!text) return 'Item sem título';
  return text.replace(/<[^>]*>?/gm, '').replace(/(\*\*|~~|__)/g, '').trim();
};

export default function TrackPerformancePanel({ isOpen, onClose, trackId, folderPath = [], onQuickStart }: TrackPerformancePanelProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onClose();
  }, [onClose]);
  
  const [loading, setLoading] = useState(true);
  const [topicsReport, setTopicsReport] = useState<any[]>([]);
  const [disciplinesRanking, setDisciplinesRanking] = useState<any[]>([]); 
  const [stats, setStats] = useState({ total: 0, studied: 0, pending: 0, errorProne: 0 });

  const [expandedDisciplines, setExpandedDisciplines] = useState<Record<string, boolean>>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem('reino_perf_expandedDisciplines');
      if (saved) {
        try { return JSON.parse(saved); } catch(e) {}
      }
    }
    return {};
  });

  useEffect(() => {
    sessionStorage.setItem('reino_perf_expandedDisciplines', JSON.stringify(expandedDisciplines));
  }, [expandedDisciplines]);

  // NOVOS ESTADOS PARA OS ACORDEÕES PRINCIPAIS
  const [isRankingExpanded, setIsRankingExpanded] = useState(() => {
    if (typeof window !== 'undefined') return sessionStorage.getItem('reino_perf_ranking') === 'true';
    return false;
  });
  const [isDetailedExpanded, setIsDetailedExpanded] = useState(() => {
    if (typeof window !== 'undefined') return sessionStorage.getItem('reino_perf_detailed') === 'true';
    return false;
  });

  useEffect(() => { sessionStorage.setItem('reino_perf_ranking', String(isRankingExpanded)); }, [isRankingExpanded]);
  useEffect(() => { sessionStorage.setItem('reino_perf_detailed', String(isDetailedExpanded)); }, [isDetailedExpanded]);

  const toggleDiscipline = (id: string) => {
    setExpandedDisciplines(prev => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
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
        const currentFolder = folderPath.length > 0 ? folderPath[folderPath.length - 1] : null;
        const currentId = currentFolder ? currentFolder.id : null;

        const mapW = (arr: any[], type?: string) => arr.map(x => {
            const r = x._raw || {};
            const getId = (keyRaw: string, keyObj: string) => typeof r[keyRaw] === 'string' ? r[keyRaw] : (typeof x[keyObj] === 'string' ? x[keyObj] : null);
            
            return { 
                id: getId('id', 'id') || x.id || '', 
                name: r.name || x.name, 
                parentId: getId('parent_id', 'parentId'), 
                disciplineId: getId('discipline_id', 'disciplineId'), 
                topicId: getId('topic_id', 'topicId'),
                trackId: getId('track_id', 'trackId'), 
                notebookId: getId('notebook_id', 'notebookId'),
                itemId: getId('item_id', 'itemId') || getId('question_id', 'questionId'), 
                type: type || r.type || x.type || 'unknown',
                content: parseContent(r.content || x.content), 
                isCorrect: r.is_correct !== undefined ? r.is_correct : x.isCorrect,
                reps: r.reps !== undefined ? r.reps : (x.reps || 0), 
                lapses: r.lapses !== undefined ? r.lapses : (x.lapses || 0)
            };
        });

        const allNotebooks = mapW(await database.get('notebooks').query().fetch(), 'notebook');
        
        let isNotebookMode = !trackId || trackId === 'null' || trackId === 'undefined' || trackId === ''; 
        if (currentId && allNotebooks.some(n => n.id === currentId)) {
            isNotebookMode = true;
        }

        let allDisciplines: any[] = [];
        let allTopics: any[] = [];
        let allQuestions: any[] = [];
        let allNbItems: any[] = [];

        if (isNotebookMode) {
            allNbItems = mapW(await database.get('notebook_items').query().fetch());
            allQuestions = mapW(await database.get('questions').query().fetch());
        } else {
            const dQuery = trackId && trackId !== 'null' ? [Q.where('track_id', trackId)] : [];
            const rawDiscs = await database.get('disciplines').query(...dQuery).fetch();
            allDisciplines = mapW(rawDiscs, 'discipline');
            
            const discIds = allDisciplines.map(d => d.id).filter(Boolean) as string[];
            if (discIds.length > 0) {
                allTopics = mapW(await database.get('topics').query(Q.where('discipline_id', Q.oneOf(discIds))).fetch(), 'topic');
                allQuestions = mapW(await database.get('questions').query(Q.where('discipline_id', Q.oneOf(discIds))).fetch());
            }
        }

        let currentType = 'track';
        if (isNotebookMode) {
            currentType = currentId ? 'notebook' : 'root_notebook';
        } else {
            if (currentId) currentType = allDisciplines.some(d => d.id === currentId) ? 'discipline' : 'topic';
            else currentType = 'track';
        }

        const allAttempts = mapW(await database.get('question_attempts').query().fetch());
        const allFlashcards = mapW(await database.get('flashcard_reviews').query().fetch());

        const itemStats: Record<string, any> = {};
        allQuestions.forEach(q => {
            if (!q.id) return;
            const attempts = allAttempts.filter(a => a.itemId === q.id);
            const fcs = allFlashcards.filter(f => f.itemId === q.id);
            
            let studied = attempts.length + fcs.reduce((acc, f) => acc + f.reps, 0);
            let errors = attempts.filter(a => !a.isCorrect).length + fcs.reduce((acc, f) => acc + f.lapses, 0);

            let itemName = q.name;
            if ((!itemName || itemName.trim() === '' || itemName === 'Sem nome') && q.content) {
                itemName = q.content?.prompt || q.content?.front || q.content?.title || q.content?.text; 
            }
            itemName = stripFormat(itemName).substring(0, 60);

            itemStats[q.id] = { id: q.id, studied, errors, type: q.type, name: itemName };
        });

        const getSubNbIds = (nbId: string): string[] => {
           const children = allNotebooks.filter(n => n.parentId === nbId).map(n => n.id).filter(Boolean) as string[];
           let descendants = [...children];
           children.forEach(c => descendants.push(...getSubNbIds(c)));
           return descendants;
        };
        const getSubTopIds = (topId: string): string[] => {
           const children = allTopics.filter(t => t.parentId === topId).map(t => t.id).filter(Boolean) as string[];
           let descendants = [...children];
           children.forEach(c => descendants.push(...getSubTopIds(c)));
           return descendants;
        };
        const getItemsInTree = (nodeId: string | null, nodeType: string): string[] => {
            if (nodeType === 'notebook') {
                const ids = nodeId ? [nodeId, ...getSubNbIds(nodeId)] : allNotebooks.map(n => n.id).filter(Boolean) as string[];
                const qIds = allNbItems.filter(ni => ni.notebookId && ids.includes(ni.notebookId)).map(ni => ni.itemId).filter(Boolean) as string[];
                return Array.from(new Set(qIds));
            } else if (nodeType === 'discipline') {
                const tops = allTopics.filter(t => t.disciplineId === nodeId).map(t => t.id).filter(Boolean) as string[];
                return allQuestions.filter(q => q.disciplineId === nodeId || (q.topicId && tops.includes(q.topicId))).map(q => q.id).filter(Boolean) as string[];
            } else if (nodeType === 'topic') {
                const ids = [nodeId, ...getSubTopIds(nodeId as string)].filter(Boolean) as string[];
                return allQuestions.filter(q => q.topicId && ids.includes(q.topicId)).map(q => q.id).filter(Boolean) as string[];
            }
            return [];
        };

        let immediateChildren: any[] = [];
        let looseItemIds: string[] = [];

        if (isNotebookMode) {
            if (!currentId) {
                immediateChildren = allNotebooks.filter(n => !n.parentId);
            } else {
                immediateChildren = allNotebooks.filter(n => n.parentId === currentId);
                looseItemIds = allNbItems.filter(ni => ni.notebookId === currentId).map(ni => ni.itemId).filter(Boolean) as string[];
            }
        } else {
            if (!currentId) {
                immediateChildren = allDisciplines;
            } else {
                if (currentType === 'discipline') {
                    immediateChildren = allTopics.filter(t => t.disciplineId === currentId && !t.parentId);
                    looseItemIds = allQuestions.filter(q => q.disciplineId === currentId && !q.topicId).map(q => q.id).filter(Boolean) as string[];
                } else {
                    immediateChildren = allTopics.filter(t => t.parentId === currentId);
                    looseItemIds = allQuestions.filter(q => q.topicId === currentId).map(q => q.id).filter(Boolean) as string[];
                }
            }
        }

        const finalGroups: any[] = [];

        if (immediateChildren.length > 0 || looseItemIds.length > 0) {
            
            immediateChildren.forEach(child => {
                if (!child.id) return;
                const cType = isNotebookMode ? 'notebook' : (currentType === 'track' ? 'discipline' : 'topic');
                const treeItemIds = getItemsInTree(child.id, cType);
                
                let cTotal = treeItemIds.length;
                let cStudied = 0; let cErrors = 0;
                treeItemIds.forEach(id => { 
                    if(id && itemStats[id]){ 
                        if(itemStats[id].studied > 0) cStudied++; 
                        cErrors += itemStats[id].errors; 
                    } 
                });

                let directSubfolders: any[] = [];
                let directLooseItemIds: string[] = [];
                
                if (isNotebookMode) {
                    directSubfolders = allNotebooks.filter(n => n.parentId === child.id);
                    directLooseItemIds = allNbItems.filter(ni => ni.notebookId === child.id).map(ni => ni.itemId).filter(Boolean) as string[];
                } else {
                    if (cType === 'discipline') {
                        directSubfolders = allTopics.filter(t => t.disciplineId === child.id && !t.parentId);
                        directLooseItemIds = allQuestions.filter(q => q.disciplineId === child.id && !q.topicId).map(q=>q.id).filter(Boolean) as string[];
                    } else {
                        directSubfolders = allTopics.filter(t => t.parentId === child.id);
                        directLooseItemIds = allQuestions.filter(q => q.topicId === child.id).map(q=>q.id).filter(Boolean) as string[];
                    }
                }

                const subItems: any[] = [];
                
                directSubfolders.forEach(sf => {
                    if (!sf.id) return;
                    const sfType = isNotebookMode ? 'notebook' : 'topic';
                    const sfTreeIds = getItemsInTree(sf.id, sfType);
                    let sfTotal = sfTreeIds.length; let sfStudied = 0; let sfErrors = 0;
                    sfTreeIds.forEach(id => { 
                        if(id && itemStats[id]){ 
                            if(itemStats[id].studied > 0) sfStudied++; 
                            sfErrors += itemStats[id].errors; 
                        } 
                    });
                    
                    const sfQfIds = sfTreeIds.filter(id => itemStats[id] && itemStats[id].type !== 'mindmap' && itemStats[id].type !== 'note');
                    
                    subItems.push({ id: sf.id, name: sf.name, isFolder: true, type: sfType, total: sfTotal, timesStudied: sfStudied, errors: sfErrors, qfItemIds: sfQfIds });
                });
                
                directLooseItemIds.forEach(id => { if (id && itemStats[id]) subItems.push({ ...itemStats[id], isFolder: false }); });

                const cQfIds = treeItemIds.filter(id => itemStats[id] && itemStats[id].type !== 'mindmap' && itemStats[id].type !== 'note');

                finalGroups.push({
                    id: child.id, name: child.name, isFolderGroup: true, type: cType,
                    total: cTotal, studied: cStudied, errors: cErrors,
                    progress: cTotal > 0 ? Math.round((cStudied / cTotal) * 100) : 0,
                    score: (cTotal > 0 ? Math.round((cStudied / cTotal) * 100) : 0) - (cErrors * 2),
                    qfItemIds: cQfIds,
                    subItems: subItems.sort((a,b) => (b.errors - a.errors) || ((b.studied || b.timesStudied) - (a.studied || a.timesStudied)) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
                });
            });

            if (looseItemIds.length > 0 && immediateChildren.length > 0) {
                let cTotal = looseItemIds.length; let cStudied = 0; let cErrors = 0;
                const subItems: any[] = [];
                looseItemIds.forEach(id => { 
                    if(id && itemStats[id]){ 
                        if(itemStats[id].studied > 0) cStudied++; 
                        cErrors += itemStats[id].errors; 
                        subItems.push({ ...itemStats[id], isFolder: false });
                    } 
                });
                
                const rQfIds = looseItemIds.filter(id => itemStats[id] && itemStats[id].type !== 'mindmap' && itemStats[id].type !== 'note');
                
                finalGroups.unshift({
                    id: 'root_items', name: 'Arquivos Soltos nesta Raiz', isFolderGroup: true, type: 'custom_list',
                    total: cTotal, studied: cStudied, errors: cErrors,
                    progress: cTotal > 0 ? Math.round((cStudied / cTotal) * 100) : 0,
                    score: (cTotal > 0 ? Math.round((cStudied / cTotal) * 100) : 0) - (cErrors * 2),
                    qfItemIds: rQfIds,
                    subItems: subItems.sort((a,b) => (b.errors - a.errors) || (b.studied - a.studied) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
                });
            }
        } 
        
        if (immediateChildren.length === 0 && looseItemIds.length > 0) {
            const typeConfig = [
                { id: 'questions', label: 'Questões de Prova', filter: (t: string) => t === 'multiple_choice' || t === 'true_false' },
                { id: 'flashcards', label: 'Flashcards', filter: (t: string) => t === 'flashcard' },
                { id: 'notes', label: 'Notas e Mapas Mentais', filter: (t: string) => t === 'note' || t === 'mindmap' }
            ];

            typeConfig.forEach(tc => {
                const typeIds = looseItemIds.filter(id => id && itemStats[id] && tc.filter(itemStats[id].type));
                if (typeIds.length > 0) {
                    let cTotal = typeIds.length; let cStudied = 0; let cErrors = 0;
                    const subItems: any[] = [];
                    typeIds.forEach(id => {
                        if (id && itemStats[id]) {
                            if (itemStats[id].studied > 0) cStudied++;
                            cErrors += itemStats[id].errors;
                            subItems.push({ ...itemStats[id], isFolder: false });
                        }
                    });
                    
                    const tcQfIds = typeIds.filter(id => itemStats[id] && itemStats[id].type !== 'mindmap' && itemStats[id].type !== 'note');
                    
                    finalGroups.push({
                        id: tc.id, name: tc.label, isFolderGroup: false, type: 'custom_list',
                        total: cTotal, studied: cStudied, errors: cErrors,
                        progress: cTotal > 0 ? Math.round((cStudied / cTotal) * 100) : 0,
                        score: (cTotal > 0 ? Math.round((cStudied / cTotal) * 100) : 0) - (cErrors * 2),
                        qfItemIds: tcQfIds,
                        subItems: subItems.sort((a,b) => (b.errors - a.errors) || (b.studied - a.studied) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
                    });
                }
            });
        }

        finalGroups.sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
        setDisciplinesRanking(finalGroups);
        setTopicsReport(finalGroups);

        let gTotal = 0; let gStudied = 0; let gErrorProne = 0;
        
        if (immediateChildren.length === 0) {
            looseItemIds.forEach(id => {
                if (id && itemStats[id]) { gTotal++; if (itemStats[id].studied > 0) gStudied++; if (itemStats[id].errors >= 2) gErrorProne++; }
            });
        } else {
            const ctxType = isNotebookMode ? 'notebook' : (allDisciplines.some(d => d.id === currentId) ? 'discipline' : 'topic');
            const ctxItems = getItemsInTree(currentId, ctxType);
            gTotal = ctxItems.length;
            ctxItems.forEach(id => {
                if (id && itemStats[id]) { if (itemStats[id].studied > 0) gStudied++; if (itemStats[id].errors >= 2) gErrorProne++; }
            });
        }

        setStats({ total: gTotal, studied: gStudied, pending: gTotal - gStudied, errorProne: gErrorProne });

      } catch (err) { console.error("Erro ao calcular relatório profundo:", err); }
      setLoading(false);
    }

    fetchPerformanceData();
  }, [isOpen, trackId, folderPath]);

  const getIconForType = (type: string) => {
    if (type === 'flashcard') return <Zap size={14} className={theme === 'light' ? 'text-orange-600' : 'text-orange-500'}/>;
    if (type === 'mindmap') return <Network size={14} className={theme === 'light' ? 'text-amber-600' : 'text-yellow-500'}/>;
    if (type === 'note') return <BookOpen size={14} className={theme === 'light' ? 'text-emerald-600' : 'text-emerald-500'}/>;
    return <Target size={14} className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}/>;
  };

  const getLabelForType = (type: string) => {
    if (type === 'flashcard') return 'Flashcard';
    if (type === 'mindmap') return 'Mapa Mental';
    if (type === 'note') return 'Nota de Estudo';
    return 'Questão';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex justify-center items-end md:items-center">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300" onClick={handleSafeClose} />

      <div className="rk-modal-shell rk-gm-shell rk-pf-modal relative w-full h-[100dvh] md:h-[85vh] md:max-w-[900px] bg-superficie shadow-[0_20px_60px_rgba(0,0,0,0.4)] md:border border-borda rounded-none md:rounded-3xl flex flex-col animate-in slide-in-from-bottom md:slide-in-from-bottom-0 md:zoom-in-95 duration-300 overflow-hidden transition-colors">

        {/* HEADER */}
        <div className={`rk-modal-header rk-gm-header p-5 md:px-8 md:py-5 border-b flex items-center justify-between gap-3 shrink-0 transition-colors ${theme === 'light' ? 'bg-gradient-to-r from-purple-100/80 to-transparent border-purple-200/60' : 'bg-gradient-to-r from-purple-600/10 to-blue-600/10 border-borda'}`}>
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`rk-gm-header-icon w-10 h-10 md:w-11 md:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors border ${theme === 'light' ? 'bg-white text-purple-600 border-purple-100 shadow-sm' : 'bg-[#0f171e] text-purple-400 border-white/10'}`}>
              <BarChart2 size={21} />
            </div>
            <div className="min-w-0">
              <h2 className="rk-gm-header-title text-lg md:text-2xl font-black text-texto tracking-wide transition-colors truncate">
                {folderPath && folderPath.length > 0 ? folderPath[folderPath.length - 1].name : 'Visão Geral do Painel'}
              </h2>
              <p className="rk-gm-header-sub text-opaco text-xs md:text-sm font-medium transition-colors line-clamp-1">
                Estatísticas profundas deste diretório e subpastas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSafeClose}
            className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl text-opaco hover:text-texto transition-all cursor-pointer bg-hover hover:bg-borda flex items-center justify-center shrink-0"
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </div>

        {/* BODY */}
        <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-5 md:p-8 flex flex-col gap-7 bg-superficie transition-colors">

          {loading ? (
            <div className={`flex flex-col items-center justify-center py-24 gap-4 transition-colors ${theme === 'light' ? 'text-purple-600' : 'text-purple-400'}`}>
              <Loader2 size={40} className="animate-spin" />
              <span className="font-bold">Escaneando todos os subníveis da pasta...</span>
            </div>
          ) : (
            <>
              {/* CARDS GLOBAIS */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 md:gap-4">
                <div className={`rk-card rk-pf-kpi-card p-4 md:p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Volume Atual</span>
                  <span className="text-3xl font-black text-texto tabular-nums transition-colors">{stats.total}</span>
                </div>
                <div className={`rk-card rk-pf-kpi-card p-4 md:p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Estudados / Vistos</span>
                  <span className={`text-3xl font-black tabular-nums transition-colors ${theme === 'light' ? 'text-emerald-600' : 'text-green-400'}`}>{stats.studied}</span>
                </div>
                <div className={`rk-card rk-pf-kpi-card p-4 md:p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-1 transition-colors">Pendentes</span>
                  <span className="text-3xl font-black text-opaco tabular-nums transition-colors">{stats.pending}</span>
                </div>
                <div className={`rk-card rk-pf-kpi-card p-4 md:p-5 rounded-2xl border flex flex-col transition-colors ${theme === 'light' ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                  <span className="text-[10px] font-bold uppercase tracking-widest mb-1 text-red-500 transition-colors">Erros Acumulados</span>
                  <span className={`text-3xl font-black tabular-nums transition-colors ${theme === 'light' ? 'text-red-600' : 'text-red-500'}`}>{stats.errorProne}</span>
                </div>
              </div>

              {/* RANKING */}
              {disciplinesRanking.length > 1 && disciplinesRanking[0].isFolderGroup && (
                <div className="flex flex-col animate-in fade-in">
                  <button type="button" onClick={() => setIsRankingExpanded(!isRankingExpanded)} className="rk-pf-section-btn flex items-center justify-between w-full group cursor-pointer mb-2">
                    <h3 className="rk-st-kicker text-xs font-black text-opaco group-hover:text-texto uppercase tracking-widest flex items-center gap-2 transition-colors">
                      <Crown size={16} className={`rk-st-accent-icon ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}/> Ranking Deste Nível
                    </h3>
                    <div className={`rk-pf-chevron p-1.5 rounded-lg transition-colors ${theme === 'light' ? 'text-opaco group-hover:text-sky-600 group-hover:bg-sky-50' : 'text-opaco group-hover:text-[#00a8e1] group-hover:bg-[#00a8e1]/10'}`}>
                      <ChevronDown size={16} className={`transition-transform duration-300 ${isRankingExpanded ? 'rotate-180' : ''}`} />
                    </div>
                  </button>

                  <div className={`transition-all duration-500 ease-in-out ${isRankingExpanded ? 'max-h-[5000px] opacity-100 mt-2' : 'max-h-0 opacity-0 overflow-hidden'}`}>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4 pb-2">
                      {disciplinesRanking.map((nb, index) => {
                        const isTop = index === 0;
                        return (
                          <div key={nb.id} className={`rk-pf-rank-card p-4 md:p-5 rounded-2xl border flex flex-col gap-4 transition-all shadow-sm ${theme === 'light' ? 'bg-white border-borda hover:border-sky-300 hover:shadow-md' : 'bg-superficie border-borda hover:border-[#00a8e1]/50 hover:shadow-lg'}`}>
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                              <div data-top={isTop ? 'true' : 'false'} className={`rk-pf-rank-num w-10 h-10 rounded-xl flex items-center justify-center font-black text-base transition-colors shrink-0 ${isTop ? (theme === 'light' ? 'bg-amber-100 text-amber-600' : 'bg-yellow-500/10 text-yellow-500') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda' : 'bg-[#0f171e] text-[#8197a4] border border-white/5')}`}>
                                #{index + 1}
                              </div>
                              <div className="flex flex-col flex-1 min-w-0">
                                <h4 className="font-bold text-sm text-texto transition-colors truncate">{nb.name}</h4>
                                <div className="flex items-center gap-2 mt-1.5">
                                  <div className="rk-pf-progress-track w-full h-1.5 bg-borda rounded-full overflow-hidden">
                                    <div className={`rk-pf-progress-fill h-full transition-all ${theme === 'light' ? 'bg-sky-600' : 'bg-[#00a8e1]'}`} style={{ width: `${nb.progress}%` }} />
                                  </div>
                                  <span className="text-[10px] font-bold text-opaco uppercase whitespace-nowrap tabular-nums">{nb.progress}%</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <div className={`rk-pf-pill border px-2.5 py-1.5 rounded-lg text-[10px] md:text-xs font-bold flex items-center gap-1.5 transition-colors ${theme === 'light' ? 'bg-sky-50 border-sky-200 text-sky-700' : 'bg-fundo border-borda text-opaco'}`}>
                                <Target size={12} className={`rk-st-accent-icon ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}/> {nb.studied} <span className="text-opaco">/ {nb.total}</span>
                              </div>
                              {nb.errors > 0 && (
                                <div className={`rk-pf-pill-err border px-2.5 py-1.5 rounded-lg text-[10px] md:text-xs font-bold flex items-center gap-1.5 transition-colors ${theme === 'light' ? 'bg-red-50 border-red-200 text-red-600' : 'bg-red-500/10 border-red-500/30 text-red-400'}`}>
                                  <ShieldAlert size={12}/> {nb.errors} Erros
                                </div>
                              )}

                              {nb.type !== 'custom_list' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!onQuickStart) return alert("Roteador indisponível.");
                                    if (!nb.qfItemIds || nb.qfItemIds.length === 0) return alert("Não há Questões/Flashcards nesta pasta.");

                                    const payload = JSON.stringify({ currentIndex: 0, queue: [{ isAvulso: true, itemIds: nb.qfItemIds.join(','), discName: nb.name }] });
                                    onQuickStart('simulado_misto', 'smart_mix', payload);
                                  }}
                                  className={`rk-pf-play-btn w-8 h-8 rounded-xl flex items-center justify-center shadow-sm transition-all cursor-pointer ml-auto shrink-0 ${theme === 'light' ? 'bg-sky-600 text-white hover:bg-sky-700' : 'bg-[#00a8e1] text-white hover:bg-sky-400'}`}
                                  title="Estudar Pasta (Apenas Questões e Flashcards)"
                                >
                                  <Play size={12} className="fill-current ml-0.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* MATRIZ DE RECORRÊNCIA (DESEMPENHO DETALHADO) */}
              <div className="flex flex-col">
                <button type="button" onClick={() => setIsDetailedExpanded(!isDetailedExpanded)} className="rk-pf-section-btn flex items-center justify-between w-full group cursor-pointer mb-2">
                  <h3 className="rk-st-kicker text-xs font-black text-opaco group-hover:text-texto uppercase tracking-widest flex items-center gap-2 transition-colors">
                    <BookOpen size={16} className={`rk-st-accent-icon ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}/> Desempenho Detalhado
                  </h3>
                  <div className={`rk-pf-chevron p-1.5 rounded-lg transition-colors ${theme === 'light' ? 'text-opaco group-hover:text-sky-600 group-hover:bg-sky-50' : 'text-opaco group-hover:text-[#00a8e1] group-hover:bg-[#00a8e1]/10'}`}>
                    <ChevronDown size={16} className={`transition-transform duration-300 ${isDetailedExpanded ? 'rotate-180' : ''}`} />
                  </div>
                </button>

                <div className={`transition-all duration-500 ease-in-out ${isDetailedExpanded ? 'max-h-[10000px] opacity-100 mt-2' : 'max-h-0 opacity-0 overflow-hidden'}`}>
                  {topicsReport.length === 0 ? (
                    <div className={`rk-pf-group-card text-center py-12 text-sm rounded-3xl border border-dashed flex flex-col items-center gap-4 transition-colors ${theme === 'light' ? 'bg-white border-borda text-opaco' : 'bg-fundo border-borda text-opaco'}`}>
                      <FolderOpen size={40} className="opacity-20" />
                      Nenhum arquivo ou subpasta encontrado neste nível.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      {topicsReport.map((group) => {
                        const isExpanded = expandedDisciplines[group.id];
                        const coveredCount = group.studied;
                        const totalCount = group.total;
                        const progress = group.progress;
                        const isFolderGroup = group.isFolderGroup;

                        return (
                          <div key={group.id} data-expanded={isExpanded ? 'true' : 'false'} className={`rk-pf-group-card rounded-2xl overflow-hidden transition-all duration-300 shadow-md border ${isExpanded ? (theme === 'light' ? 'bg-white border-sky-300 shadow-[0_10px_30px_rgba(2,132,199,0.1)]' : 'bg-superficie border-[#00a8e1]/40 shadow-[0_10px_30px_rgba(0,168,225,0.1)]') : (theme === 'light' ? 'bg-white border-borda hover:border-sky-300 hover:shadow-lg' : 'bg-superficie border-borda hover:border-borda-forte hover:shadow-lg')}`}>

                            <div
                              onClick={() => toggleDiscipline(group.id)}
                              className={`rk-pf-group-head w-full flex items-center justify-between p-4 md:p-5 transition-all cursor-pointer relative overflow-hidden ${isExpanded ? (theme === 'light' ? 'bg-sky-50/50 border-b border-sky-100' : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent border-b border-[#00a8e1]/20') : 'bg-transparent hover:bg-hover'}`}
                            >
                              <div className="flex items-center gap-3 md:gap-4 relative z-10 flex-1 min-w-0 pr-2">
                                <div data-expanded={isExpanded ? 'true' : 'false'} className={`rk-pf-group-icon w-11 h-11 md:w-12 md:h-12 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${isExpanded ? (theme === 'light' ? 'bg-sky-600 text-white shadow-[0_0_20px_rgba(2,132,199,0.3)]' : 'bg-[#00a8e1] text-white shadow-[0_0_20px_rgba(0,168,225,0.4)]') : 'bg-fundo text-opaco border border-borda'}`}>
                                  {isFolderGroup ? <Folder size={20} /> : <FileText size={20} />}
                                </div>
                                <div className="flex flex-col items-start text-left min-w-0 flex-1">
                                  <span className={`font-black text-base md:text-lg tracking-wide transition-colors truncate w-full ${theme === 'light' ? (isExpanded ? 'text-sky-800' : 'text-texto') : 'text-texto'}`}>
                                    {group.name}
                                  </span>
                                  <div className="flex items-center gap-2 mt-1 w-full">
                                    <div className="rk-pf-progress-track w-24 h-1.5 bg-borda rounded-full overflow-hidden shrink-0">
                                      <div className={`rk-pf-progress-fill h-full transition-all duration-500 ${theme === 'light' ? 'bg-sky-600' : 'bg-[#00a8e1]'}`} style={{ width: `${progress}%` }} />
                                    </div>
                                    <span className="text-[10px] font-bold text-opaco uppercase tracking-widest transition-colors whitespace-nowrap truncate">{progress}% Concluído</span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5 md:gap-4 relative z-10 shrink-0 pl-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!onQuickStart) return alert("Roteador indisponível.");

                                    if (group.type === 'custom_list') {
                                      const qfIds = group.subItems.filter((s: any) => s.type !== 'note' && s.type !== 'mindmap').map((s: any) => s.id);
                                      if (qfIds.length === 0) return alert("Não há Questões/Flashcards aqui.");
                                      onQuickStart('simulado_misto', 'custom_list', qfIds.join(','));
                                    } else {
                                      if (!group.qfItemIds || group.qfItemIds.length === 0) return alert("Não há Questões/Flashcards nesta pasta.");
                                      const payload = JSON.stringify({ currentIndex: 0, queue: [{ isAvulso: true, itemIds: group.qfItemIds.join(','), discName: group.name }] });
                                      onQuickStart('simulado_misto', 'smart_mix', payload);
                                    }
                                  }}
                                  className={`rk-pf-play-btn w-8 h-8 md:w-9 md:h-9 rounded-xl flex items-center justify-center shadow-sm transition-all cursor-pointer shrink-0 ${theme === 'light' ? 'bg-sky-600 text-white hover:bg-sky-700' : 'bg-[#00a8e1] text-white hover:bg-sky-400'}`}
                                  title="Estudar Pasta (Apenas Questões e Flashcards)"
                                >
                                  <Play size={14} className="fill-current ml-0.5" />
                                </button>

                                <div className="flex-col items-end hidden md:flex shrink-0">
                                  <span className="text-[10px] font-bold text-opaco uppercase tracking-widest mb-0.5 transition-colors">Progresso</span>
                                  <span className={`rk-st-accent-text text-sm font-black tabular-nums transition-colors ${coveredCount === totalCount && totalCount > 0 ? (theme === 'light' ? 'text-emerald-600' : 'text-green-400') : (theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]')}`}>
                                    {coveredCount} <span className="text-opaco font-medium text-xs">/ {totalCount}</span>
                                  </span>
                                </div>
                                <div className={`rk-pf-chevron p-2 rounded-xl transition-all duration-300 flex items-center justify-center shrink-0 ${isExpanded ? (theme === 'light' ? 'bg-sky-100 rotate-180' : 'bg-borda rotate-180') : 'bg-fundo border border-borda'}`}>
                                  <ChevronDown size={18} className={isExpanded ? (theme === 'light' ? 'text-sky-600' : 'text-texto') : 'text-opaco'} />
                                </div>
                              </div>
                            </div>

                            <div className={`transition-all duration-500 ease-in-out ${isExpanded ? 'max-h-[5000px] opacity-100' : 'max-h-0 opacity-0'}`}>
                              <div className={`rk-pf-sub-list p-4 md:p-5 flex flex-col gap-3 transition-colors ${theme === 'light' ? 'bg-fundo/40' : 'bg-[#0f171e]/80'}`}>
                                {group.subItems.map((sub: any) => {
                                  const isCovered = sub.isFolder ? (sub.timesStudied === sub.total && sub.total > 0) : sub.studied > 0;
                                  const hasErrors = sub.isFolder ? sub.errors >= 2 : sub.errors >= 1;

                                  return (
                                    <div key={sub.id} className={`rk-pf-sub-card group relative border p-3.5 md:p-4 rounded-xl flex flex-row items-center justify-between gap-3 md:gap-4 transition-all hover:shadow-md ml-2 md:ml-5 ${theme === 'light' ? 'bg-white border-borda hover:border-sky-300' : 'bg-superficie border-borda hover:border-borda-forte'}`}>

                                      <div className={`absolute -left-3.5 top-1/2 -translate-y-1/2 w-1.5 h-8 rounded-r-full transition-colors ${isCovered ? (theme === 'light' ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]' : 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.5)]') : 'bg-borda'}`} />

                                      <div className="flex flex-col gap-1 min-w-0 flex-1 pl-1">
                                        <div className="flex items-center gap-2">
                                          {sub.isFolder ? <Folder size={14} className="text-opaco shrink-0"/> : getIconForType(sub.type)}
                                          <h4 className={`font-bold text-sm truncate transition-colors text-texto ${theme === 'light' ? 'group-hover:text-sky-600' : 'group-hover:text-[#00a8e1]'}`}>{sub.name}</h4>
                                        </div>
                                        <span className="text-[10px] text-opaco uppercase tracking-wider font-bold ml-6 truncate">
                                          {sub.isFolder ? 'Subpasta' : getLabelForType(sub.type)}
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-2 md:gap-2.5 shrink-0 ml-2">
                                        <div className={`rk-pf-pill hidden md:flex border px-3 py-1.5 rounded-lg text-xs font-bold items-center gap-2 shadow-sm transition-colors ${theme === 'light' ? 'bg-sky-50 border-sky-200 text-sky-700' : 'bg-fundo border-borda text-opaco'}`}>
                                          <Clock size={14} className={`rk-st-accent-icon ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}/>
                                          {sub.isFolder ? `Vistos: ${sub.timesStudied}/${sub.total}` : `Estudado: ${sub.studied}x`}
                                        </div>

                                        {hasErrors && (
                                          <div className={`rk-pf-pill-err hidden md:flex border px-3 py-1.5 rounded-lg text-xs font-bold items-center gap-2 transition-colors ${theme === 'light' ? 'bg-red-50 border-red-200 text-red-600' : 'bg-red-500/10 border-red-500/30 text-red-400'}`} title="Erros acumulados neste item">
                                            <ShieldAlert size={14}/> {sub.isFolder ? `Ponto Cego (${sub.errors})` : `Erros: ${sub.errors}`}
                                          </div>
                                        )}

                                        <span data-covered={isCovered ? 'true' : 'false'} className={`rk-pf-status-pill px-2.5 py-1.5 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-wider transition-colors shadow-sm ${isCovered ? (theme === 'light' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-green-500/10 text-green-400 border border-green-500/20') : 'bg-fundo text-opaco border border-borda'}`}>
                                          {isCovered ? 'Visto' : 'Não Visto'}
                                        </span>

                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (!onQuickStart) return alert("Roteador indisponível.");

                                            if (sub.isFolder) {
                                              if (!sub.qfItemIds || sub.qfItemIds.length === 0) return alert("Não há Questões/Flashcards nesta pasta.");
                                              const payload = JSON.stringify({ currentIndex: 0, queue: [{ isAvulso: true, itemIds: sub.qfItemIds.join(','), discName: sub.name }] });
                                              onQuickStart('simulado_misto', 'smart_mix', payload);
                                            } else {
                                              const targetModule = sub.type === 'flashcard' ? 'flashcards' : sub.type === 'mindmap' ? 'mindmap_viewer' : sub.type === 'note' ? 'notes_viewer' : 'questions';
                                              onQuickStart(targetModule, 'file', sub.id);
                                            }
                                          }}
                                          className={`rk-pf-play-btn w-8 h-8 md:w-9 md:h-9 rounded-xl flex items-center justify-center shadow-sm transition-all cursor-pointer shrink-0 ${theme === 'light' ? 'bg-sky-600 text-white hover:bg-sky-700' : 'bg-[#00a8e1] text-white hover:bg-sky-400'}`}
                                          title={sub.isFolder ? 'Estudar Pasta (Questões e Flashcards)' : 'Abrir Item'}
                                        >
                                          <Play size={14} className="fill-current ml-0.5" />
                                        </button>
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
              </div>
            </>
          )}

        </div>

        {/* FOOTER */}
        <div className={`rk-modal-footer rk-gm-footer p-4 md:p-5 border-t flex justify-end shrink-0 transition-colors ${theme === 'light' ? 'bg-fundo/40 border-borda' : 'bg-fundo border-borda'}`}>
          <button
            type="button"
            onClick={handleSafeClose}
            className={`rk-gm-btn-ghost px-6 py-2.5 rounded-xl font-bold text-sm transition-all cursor-pointer shadow-sm ${theme === 'light' ? 'bg-white border border-borda text-opaco hover:text-texto hover:bg-hover' : 'bg-hover hover:bg-borda text-texto'}`}
          >
            Fechar Painel
          </button>
        </div>

      </div>
    </div>
  );
}