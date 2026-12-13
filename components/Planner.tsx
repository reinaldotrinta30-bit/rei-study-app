'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft, CalendarDays, CheckCircle2, Circle, BookOpen, RotateCcw, Target,
  Play, ChevronLeft, ChevronRight, Loader2, Plus, AlertCircle, ArrowRight, Zap, Network, Crown, Folder, Trash2, FastForward, FileText, Database, FolderOpen, X, LayoutGrid
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface PlannerProps {
  onExit: () => void;
  onStartTask: (module: string, folderType: string, folderId: string) => void;
}

export default function Planner({ onExit, onStartTask }: PlannerProps) {
  // LEITURA DO TEMA
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';

  const dateInputRef = useRef<HTMLInputElement>(null);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [tasks, setTasks] = useState<any[]>([]);
  const [overdueTasks, setOverdueTasks] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // ESTADOS DA TAREFA MANUAL & MULTI-PASTAS
  const [isNewTaskModalOpen, setIsNewTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState('questions');
  const [newTaskDate, setNewTaskDate] = useState('');
  const [isSavingTask, setIsSavingTask] = useState(false);

  // Carrinho de Pastas e Mini-Navegador
  const [linkedFolders, setLinkedFolders] = useState<{ id: string; name: string; type: string; mode: string; qty: number }[]>([]);
  const [isPickingFolder, setIsPickingFolder] = useState(false);
  const [destMode, setDestMode] = useState<'tracks' | 'notebooks'>('tracks');
  const [destPath, setDestPath] = useState<any[]>([]);
  const [destFolders, setDestFolders] = useState<any[]>([]);
  const [destLoading, setDestLoading] = useState(false);

  // ESTADOS DO MODAL DE ADIAMENTO
  const [postponeConfig, setPostponeConfig] = useState<{ isOpen: boolean; taskId: string | null }>({ isOpen: false, taskId: null });
  const [customPostponeDate, setCustomPostponeDate] = useState('');

  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onExit();
  }, [onExit]);

  const handleNavigate = (destination: string) => {
    sessionStorage.setItem('reino_pending_navigation', destination);
    window.dispatchEvent(new CustomEvent('reino_navigation', { detail: destination }));
    handleSafeClose();
  };

  const isTaskModalOpenRef = useRef(isNewTaskModalOpen);
  const isPostponeModalOpenRef = useRef(postponeConfig.isOpen);
  useEffect(() => {
    isTaskModalOpenRef.current = isNewTaskModalOpen;
    isPostponeModalOpenRef.current = postponeConfig.isOpen;
  }, [isNewTaskModalOpen, postponeConfig.isOpen]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    window.addEventListener('reino_system_theme_updated', handleThemeEvent);
    return () => window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
  }, []);

  // INTERCEPTA O GESTO DE VOLTAR DO ANDROID COM SUPORTE A SUBCAMADAS
  useEffect(() => {
    document.body.classList.add('global-modal-open');

    const handleBackAction = () => {
      if (isPostponeModalOpenRef.current) {
        setPostponeConfig({ isOpen: false, taskId: null });
      } else if (isTaskModalOpenRef.current) {
        setIsNewTaskModalOpen(false);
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
      } catch {}
    };
    setupNativeBack();

    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [handleSafeClose]);

  const formatDateForDB = (date: Date) => {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().split('T')[0];
  };

  const todayStr = formatDateForDB(new Date());
  const selectedDateStr = formatDateForDB(selectedDate);
  const isToday = selectedDateStr === todayStr;

  const openPostponeModal = (taskId: string) => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setCustomPostponeDate(formatDateForDB(tomorrow));
    setPostponeConfig({ isOpen: true, taskId });
  };

  const executePostpone = async (taskId: string, targetDateStr: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setOverdueTasks((prev) => prev.filter((t) => t.id !== taskId));

    try {
      await database.write(async () => {
        const t = await database.get('planner_tasks').find(taskId);
        await t.update((record: any) => {
          record.scheduledDate = targetDateStr;
        });
      });
    } catch (err) {
      console.error('Erro ao adiar localmente', err);
    }

    setPostponeConfig({ isOpen: false, taskId: null });
  };

  // Mini-Navegador de Pastas (Offline)
  useEffect(() => {
    async function fetchDestinations() {
      if (!isPickingFolder) return;
      setDestLoading(true);
      try {
        if (destMode === 'notebooks') {
          if (destPath.length === 0) {
            const data = await database.get('notebooks').query(Q.where('parent_id', null), Q.sortBy('name', Q.asc)).fetch();
            setDestFolders(data.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook' })));
          } else {
            const current = destPath[destPath.length - 1];
            const data = await database.get('notebooks').query(Q.where('parent_id', current.id), Q.sortBy('name', Q.asc)).fetch();
            setDestFolders(data.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook' })));
          }
        } else {
          if (destPath.length === 0) {
            const data = await database.get('tracks').query(Q.sortBy('name', Q.asc)).fetch();
            setDestFolders(data.map((t: any) => ({ id: t.id, name: t.name, type: 'track' })));
          } else {
            const current = destPath[destPath.length - 1];
            if (current.type === 'track') {
              const data = await database.get('disciplines').query(Q.where('track_id', current.id), Q.sortBy('name', Q.asc)).fetch();
              setDestFolders(data.map((d: any) => ({ id: d.id, name: d.name, type: 'discipline' })));
            } else if (current.type === 'discipline') {
              const data = await database.get('topics').query(Q.where('discipline_id', current.id), Q.where('parent_id', null), Q.sortBy('name', Q.asc)).fetch();
              setDestFolders(data.map((t: any) => ({ id: t.id, name: t.name, type: 'topic' })));
            } else if (current.type === 'topic') {
              const data = await database.get('topics').query(Q.where('parent_id', current.id), Q.sortBy('name', Q.asc)).fetch();
              setDestFolders(data.map((t: any) => ({ id: t.id, name: t.name, type: 'topic' })));
            }
          }
        }
      } catch (error) {
        console.error('Erro ao carregar mini-navegador offline:', error);
      } finally {
        setDestLoading(false);
      }
    }
    fetchDestinations();
  }, [isPickingFolder, destPath, destMode]);

  const handleCreateManualTask = async () => {
    if (!newTaskTitle.trim() || !newTaskDate) return;
    setIsSavingTask(true);
    try {
      const payload: any = {
        title: newTaskTitle,
        task_type: newTaskType,
        scheduled_date: newTaskDate,
        is_completed: false,
      };

      if (linkedFolders.length > 0) {
        payload.metadata = { linkedFolders };
      }

      await database.write(async () => {
        await database.get('planner_tasks').create((t: any) => {
          t.title = payload.title;
          t.taskType = payload.task_type;
          t.scheduledDate = payload.scheduled_date;
          t.isCompleted = false;
          if (payload.metadata) t.metadata = JSON.stringify(payload.metadata);
        });
      });

      setIsNewTaskModalOpen(false);
      setNewTaskTitle('');
      setLinkedFolders([]);

      fetchTasks(false);
    } catch (error: any) {
      alert(`Erro ao criar tarefa: ${error.message}`);
    }
    setIsSavingTask(false);
  };

  const getDaysOfWeek = (date: Date) => {
    const current = new Date(date);
    const week = [];
    current.setDate(current.getDate() - current.getDay());
    for (let i = 0; i < 7; i++) {
      week.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }
    return week;
  };

  const weekDays = getDaysOfWeek(selectedDate);

  const fetchTasks = async (showLoader = true) => {
    if (showLoader) setIsLoading(true);

    const parseMetadata = (m: any) => {
      if (!m) return null;
      let parsed = m;
      try {
        if (typeof parsed === 'string') parsed = JSON.parse(parsed);
        if (typeof parsed === 'string') parsed = JSON.parse(parsed);
      } catch {}
      return parsed;
    };

    try {
      const [allDiscs, allTops, allTracks, allPlans] = await Promise.all([
        database.get('disciplines').query().fetch(),
        database.get('topics').query().fetch(),
        database.get('tracks').query().fetch(),
        database.get('study_plans').query().fetch(),
      ]);

      const validTrackIds = new Set(allTracks.map((tr: any) => tr.id));
      const pausedTrackIds = new Set<string>();
      allPlans.forEach((p: any) => {
        try {
          const wp = typeof p.weeklyPlan === 'string' ? JSON.parse(p.weeklyPlan) : p.weeklyPlan;
          if (wp?._paused && p.trackId && validTrackIds.has(p.trackId)) {
            pausedTrackIds.add(p.trackId);
          }
        } catch {}
      });

      const isTaskVisible = (t: any) => {
        if (t.trackId && !validTrackIds.has(t.trackId)) return false;
        if (!t.isCompleted && t.trackId && pausedTrackIds.has(t.trackId)) return false;
        return true;
      };

      const formatTask = (t: any) => {
        const discName = (allDiscs.find((d: any) => d.id === t.disciplineId) as any)?.name;
        const topName = (allTops.find((tp: any) => tp.id === t.topicId) as any)?.name;
        return {
          id: t.id,
          track_id: t.trackId,
          discipline_id: t.disciplineId,
          topic_id: t.topicId,
          title: t.title,
          task_type: t.taskType,
          scheduled_date: t.scheduledDate,
          is_completed: t.isCompleted,
          metadata: parseMetadata(t.metadata),
          discipline: { name: discName },
          topic: { name: topName },
        };
      };

      const dayTasksData = await database
        .get('planner_tasks')
        .query(Q.where('scheduled_date', selectedDateStr), Q.sortBy('created_at', Q.asc))
        .fetch();

      setTasks(dayTasksData.filter(isTaskVisible).map(formatTask));

      if (isToday) {
        const delayedData = await database
          .get('planner_tasks')
          .query(Q.where('is_completed', false), Q.where('scheduled_date', Q.lt(todayStr)), Q.sortBy('scheduled_date', Q.asc))
          .fetch();
        setOverdueTasks(delayedData.filter(isTaskVisible).map(formatTask));
      } else {
        setOverdueTasks([]);
      }
    } catch (err) {
      console.error('Erro ao buscar tarefas do Planner local:', err);
    }
    if (showLoader) setIsLoading(false);
  };

  useEffect(() => {
    fetchTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDateStr, isToday]);

  useEffect(() => {
    const handleRefresh = () => fetchTasks(false);
    window.addEventListener('reino_planner_updated', handleRefresh);
    return () => window.removeEventListener('reino_planner_updated', handleRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDateStr, isToday]);

  const toggleTaskCompletion = async (taskId: string, currentStatus: boolean, isOverdueList = false) => {
    const newStatus = !currentStatus;

    if (isOverdueList) {
      setOverdueTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, is_completed: newStatus } : t)));
      if (newStatus) setTimeout(() => setOverdueTasks((prev) => prev.filter((t) => t.id !== taskId)), 1000);
    } else {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, is_completed: newStatus } : t)));
    }

    try {
      await database.write(async () => {
        const t = await database.get('planner_tasks').find(taskId);
        await t.update((record: any) => {
          record.isCompleted = newStatus;
        });
      });
    } catch (err) {
      console.error('Erro ao atualizar tarefa', err);
    }
  };

  const handleBringToToday = async (taskId: string) => {
    const taskToMove = overdueTasks.find((t) => t.id === taskId);
    if (!taskToMove) return;

    setOverdueTasks((prev) => prev.filter((t) => t.id !== taskId));

    const updatedTask = { ...taskToMove, scheduled_date: todayStr };
    setTasks((prev) => [...prev, updatedTask]);

    try {
      await database.write(async () => {
        const t = await database.get('planner_tasks').find(taskId);
        await t.update((record: any) => {
          record.scheduledDate = todayStr;
        });
      });
    } catch (err) {
      console.error(err);
    }
  };

  const changeWeek = (offset: number) => {
    const newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + offset * 7);
    setSelectedDate(newDate);
  };

  const pendingTasks = tasks.filter((t) => !t.is_completed);
  const completedTasks = tasks.filter((t) => t.is_completed);
  const progress = tasks.length === 0 ? 0 : Math.round((completedTasks.length / tasks.length) * 100);

  return (
    <div className={`fixed inset-0 z-[90] flex flex-col h-[100dvh] w-screen overflow-hidden font-sans transition-colors duration-300 ${isLight ? 'bg-fundo text-texto' : 'bg-[#0f171e] text-white'}`}>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .hide-scrollbar::-webkit-scrollbar { display: none; }
            .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
          `,
        }}
      />

      {/* HEADER & CALENDÁRIO UNIFICADOS */}
      <div className={`rk-page-header relative shrink-0 flex flex-col md:flex-row md:items-center justify-between border-b transition-colors z-20 ${isLight ? 'bg-white shadow-sm border-borda' : 'bg-[#19222c] border-white/5 shadow-md'}`}>
        {/* BARRA DE PROGRESSO SLIM NA BORDA INFERIOR */}
        {tasks.length > 0 && isToday && (
          <div className={`absolute bottom-0 left-0 right-0 h-1 w-full transition-colors z-30 ${isLight ? 'bg-superficie border-t border-borda' : 'bg-[#0f171e] border-t border-white/5'}`}>
            <div className={`h-full transition-all duration-1000 ease-out bg-gradient-to-r ${isLight ? 'from-sky-500 to-purple-500' : 'from-[#00a8e1] to-purple-500'}`} style={{ width: `${progress}%` }} />
          </div>
        )}

        {/* TOPO: VOLTAR (QUADRADO) + TÍTULO (CENTRALIZADO NO MOBILE, ESQUERDA NO DESKTOP) + NOVA TAREFA (MOBILE) */}
        <header className={`grid grid-cols-[auto_1fr_auto] md:flex items-center justify-between gap-2.5 w-full md:w-[30%] p-3 md:p-4 md:px-6 transition-colors ${isLight ? 'bg-gradient-to-r from-sky-100/60 to-transparent' : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent'}`}>
          {/* Botão Voltar quadrado-arredondado (mesmo formato do "+") */}
          <button
            type="button"
            onClick={handleSafeClose}
            className={`rk-pl-back-btn w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer border ${
              isLight
                ? 'text-opaco hover:text-texto bg-white/80 hover:bg-white border-borda shadow-sm'
                : 'text-opaco hover:text-white bg-white/5 hover:bg-white/10 border-white/10'
            }`}
            title="Voltar"
            aria-label="Voltar"
          >
            <ArrowLeft size={18} />
          </button>

          {/* Título + Ícone (Centralizado no Mobile | Alinhado à esquerda no Desktop) */}
          <div className="rk-pl-title-wrap flex items-center justify-center md:justify-start gap-2.5 md:gap-3 min-w-0 md:flex-1">
            <div
              className={`rk-pl-brand-icon w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors border ${
                isLight
                  ? 'bg-white text-sky-600 border-borda shadow-sm'
                  : 'bg-[#0f171e] text-[#00a8e1] border-white/10'
              }`}
            >
              <CalendarDays size={17} className="md:w-5 md:h-5" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="rk-pl-title text-[15px] md:text-lg font-black text-texto tracking-wide leading-tight truncate">
                Meu Planner
              </h2>
              <p className="rk-pl-subtitle text-opaco text-[10px] md:text-xs font-medium hidden lg:block truncate">
                Gerencie suas metas diárias
              </p>
            </div>
          </div>

          {/* Botão Nova Tarefa Mobile (mesmo tamanho 36x36px do Voltar) */}
          <div className="md:hidden shrink-0">
            <button
              type="button"
              onClick={() => {
                setNewTaskDate(selectedDateStr);
                setIsNewTaskModalOpen(true);
              }}
              className={`rk-btn-primary rk-pl-add-btn w-9 h-9 flex items-center justify-center rounded-xl text-white font-bold transition-all cursor-pointer shadow-md ${
                isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/20' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_4px_15px_rgba(0,168,225,0.3)]'
              }`}
              title="Nova Tarefa"
              aria-label="Nova Tarefa"
            >
              <Plus size={18} />
            </button>
          </div>
        </header>

        {/* CALENDÁRIO COMPACTO CENTRALIZADO (PRESERVADO) */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-center flex-1 w-full md:w-auto px-2 pt-1 md:pt-0 pb-4 md:pb-0 gap-3 md:gap-6">
          {/* CONTROLES DE MÊS */}
          <div className="flex items-center justify-between w-full md:w-auto px-2 md:px-0">
            <button onClick={() => changeWeek(-1)} className={`p-1.5 rounded-full transition-colors cursor-pointer ${isLight ? 'text-opaco hover:text-texto hover:bg-hover' : 'text-opaco hover:text-white hover:bg-white/5'}`}>
              <ChevronLeft size={18} />
            </button>

            <div onClick={() => dateInputRef.current?.showPicker()} className={`relative group flex items-center cursor-pointer px-3 py-1 md:py-1.5 rounded-lg transition-colors ${isLight ? 'hover:bg-fundo' : 'hover:bg-white/5'}`}>
              <h3 className="font-bold text-xs md:text-sm uppercase tracking-widest text-texto flex items-center gap-2 pointer-events-none">
                {selectedDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
                {isToday && (
                  <span className={`text-[8px] md:text-[9px] px-1.5 py-0.5 rounded border font-black tracking-widest hidden md:inline-block ${isLight ? 'bg-sky-100 text-sky-700 border-sky-200' : 'bg-[#00a8e1]/10 text-[#00a8e1] border-[#00a8e1]/20'}`}>
                    HOJE
                  </span>
                )}
              </h3>
              <input
                ref={dateInputRef}
                type="date"
                className="absolute w-0 h-0 opacity-0 pointer-events-none"
                value={selectedDateStr}
                onChange={(e) => {
                  if (e.target.value) {
                    const [y, m, d] = e.target.value.split('-');
                    setSelectedDate(new Date(Number(y), Number(m) - 1, Number(d)));
                  }
                }}
              />
            </div>

            <button onClick={() => changeWeek(1)} className={`p-1.5 rounded-full transition-colors cursor-pointer ${isLight ? 'text-opaco hover:text-texto hover:bg-hover' : 'text-opaco hover:text-white hover:bg-white/5'}`}>
              <ChevronRight size={18} />
            </button>
          </div>

          {/* DIAS DA SEMANA */}
          <div className="flex justify-between md:justify-center items-center w-full md:w-auto gap-1 md:gap-2 px-1 pb-1 md:pb-0">
            {weekDays.map((date, i) => {
              const isSelected = date.toDateString() === selectedDate.toDateString();
              const isTodayCircle = date.toDateString() === new Date().toDateString();
              const dayName = date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');

              return (
                <button
                  key={i}
                  onClick={() => setSelectedDate(date)}
                  className={`${isSelected ? 'rk-day-btn-active' : 'rk-day-btn'} flex flex-col items-center justify-center w-10 h-12 md:w-11 md:h-12 shrink-0 rounded-lg transition-all cursor-pointer border ${
                    isSelected
                      ? isLight
                        ? 'bg-sky-600 border-sky-600 text-white shadow-md scale-105'
                        : 'bg-[#00a8e1] border-[#00a8e1] text-white shadow-lg scale-105'
                      : isTodayCircle
                      ? isLight
                        ? 'bg-sky-50 border-sky-300 text-sky-700'
                        : 'bg-[#00a8e1]/10 border-[#00a8e1]/30 text-[#00a8e1]'
                      : isLight
                      ? 'bg-fundo border-borda shadow-sm text-opaco hover:border-borda-forte'
                      : 'bg-[#0f171e] border-white/5 text-opaco hover:border-white/20'
                  }`}
                >
                  <span className={`text-[8px] font-bold uppercase tracking-widest leading-none ${isSelected ? 'text-white/90' : ''}`}>{dayName}</span>
                  <span className={`text-sm md:text-base font-black leading-tight ${isSelected ? 'text-white' : ''}`}>{date.getDate()}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* NOVA TAREFA DESKTOP */}
        <div className="hidden md:flex md:w-[30%] justify-end pr-6">
          <button
            type="button"
            onClick={() => {
              setNewTaskDate(selectedDateStr);
              setIsNewTaskModalOpen(true);
            }}
            className={`rk-btn-primary flex items-center gap-2 px-4 py-2 text-white font-bold rounded-xl transition-colors cursor-pointer text-xs shadow-md ${
              isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/20' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_4px_15px_rgba(0,168,225,0.3)]'
            }`}
          >
            <Plus size={16} /> Nova Tarefa
          </button>
        </div>
      </div>

      {/* ÁREA PRINCIPAL */}
      <main className="rk-page flex-1 overflow-y-auto pb-32 md:pb-10 p-4 md:p-6 lg:p-10 rk-hide-scroll flex justify-center bg-fundo transition-colors duration-300">
        <div className="w-full max-w-4xl flex flex-col gap-6 md:gap-8 animate-in fade-in zoom-in-[0.98] duration-300">
          {isLoading ? (
            <div className={`flex flex-col items-center justify-center py-20 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
              <Loader2 size={32} className="animate-spin mb-4" />
              <span className="font-bold">Buscando tarefas...</span>
            </div>
          ) : (
            <>
              {/* BACKLOG (ATRASADOS - Só aparece se for Hoje) */}
              {isToday && overdueTasks.length > 0 && (
                <div className="flex flex-col gap-3 animate-in slide-in-from-top-4">
                  <h2 className={`rk-section-title rk-pl-section-danger text-xs md:text-sm font-bold uppercase tracking-widest flex items-center gap-2 pl-1 transition-colors ${isLight ? 'text-red-600' : 'text-red-400'}`}>
                    <AlertCircle size={16} /> Missões Pendentes ({overdueTasks.length})
                  </h2>
                  <div className="flex flex-col gap-2">
                    {overdueTasks.map((task) => (
                      <div key={task.id} className={`rk-pl-overdue-card group flex flex-col md:flex-row md:items-center justify-between p-3 md:p-4 border rounded-2xl transition-colors gap-3 md:gap-4 shadow-sm ${isLight ? 'bg-red-50 border-red-200 hover:bg-red-100' : 'bg-red-500/5 border-red-500/20 hover:bg-red-500/10'}`}>
                        <div className="flex items-center gap-3 md:gap-4 flex-1 overflow-hidden">
                          <button onClick={() => toggleTaskCompletion(task.id, task.is_completed, true)} className={`transition-colors shrink-0 cursor-pointer ${isLight ? 'text-red-500 hover:text-red-600' : 'text-red-400 hover:text-red-300'}`}>
                            {task.is_completed ? <CheckCircle2 size={24} className="text-emerald-500" /> : <Circle size={24} />}
                          </button>
                          <div className="flex flex-col truncate">
                            <span className={`text-[9px] md:text-[10px] font-bold uppercase tracking-wider transition-colors ${isLight ? 'text-red-800' : 'text-red-400/80'}`}>{task.discipline?.name || 'Geral'}</span>
                            <span className={`font-bold text-sm truncate transition-all ${task.is_completed ? 'text-opaco line-through' : isLight ? 'text-red-900' : 'text-red-100'}`}>{task.title}</span>
                          </div>
                        </div>
                        {!task.is_completed && (
                          <div className="flex items-center gap-2 w-full md:w-auto">
                            <button onClick={() => openPostponeModal(task.id)} className={`rk-pl-postpone-btn flex-1 md:flex-none flex justify-center items-center p-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 border ${isLight ? 'bg-fundo text-opaco border-borda hover:bg-white' : 'bg-superficie text-opaco border-white/10 hover:bg-[#19222c]'}`} title="Adiar tarefa">
                              <FastForward size={16} />
                            </button>
                            <button onClick={() => handleBringToToday(task.id)} className={`rk-pl-bring-btn flex-[3] md:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 border ${isLight ? 'bg-red-100 text-red-700 border-red-200 hover:bg-red-200' : 'bg-red-500/20 text-red-300 hover:bg-red-500/40 hover:text-white border-red-500/20'}`}>
                              Trazer p/ Hoje <ArrowRight size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* FOCO PRINCIPAL (PENDENTES DO DIA) */}
              <div className="flex flex-col gap-3">
                <h2 className={`rk-section-title text-xs md:text-sm font-bold uppercase tracking-widest flex items-center gap-2 pl-1 transition-colors ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                  <BookOpen size={16} /> Foco Principal
                </h2>

                {pendingTasks.length === 0 ? (
                  <div className={`rk-card border rounded-2xl md:rounded-3xl p-8 md:p-10 text-center flex flex-col items-center gap-3 md:gap-4 shadow-sm transition-colors duration-300 ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'}`}>
                    <div className={`rk-pl-empty-badge w-16 h-16 md:w-20 md:h-20 rounded-full flex items-center justify-center mb-1 md:mb-2 border transition-colors ${isLight ? 'bg-emerald-100 text-emerald-600 border-emerald-200' : 'bg-green-500/10 text-green-500 border-green-500/20'}`}>
                      <CheckCircle2 size={32} className="md:w-10 md:h-10" />
                    </div>
                    <h3 className="text-xl md:text-2xl font-black text-texto transition-colors">Tudo limpo por aqui!</h3>
                    <p className="text-opaco text-xs md:text-sm max-w-sm transition-colors">
                      Você não tem missões pendentes para este dia. Aproveite para descansar ou adiantar matérias!
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {pendingTasks.map((task) => {
                      let tLabel = 'Outros';
                      let TIcon = FileText;
                      let tColor = isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]';
                      if (task.task_type === 'theory') { tLabel = 'Teoria'; TIcon = BookOpen; tColor = isLight ? 'bg-blue-100 text-blue-700' : 'bg-blue-500/10 text-blue-400'; }
                      if (task.task_type === 'review') { tLabel = 'Revisão'; TIcon = RotateCcw; tColor = isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/10 text-orange-400'; }
                      if (task.task_type === 'questions') { tLabel = 'Questões'; TIcon = Target; tColor = isLight ? 'bg-sky-100 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]'; }
                      if (task.task_type === 'flashcards') { tLabel = 'Flashcards'; TIcon = Zap; tColor = isLight ? 'bg-orange-100 text-orange-700' : 'bg-orange-500/10 text-orange-400'; }
                      if (task.task_type === 'notes') { tLabel = 'Notas'; TIcon = BookOpen; tColor = isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-500/10 text-emerald-400'; }
                      if (task.task_type === 'mindmaps') { tLabel = 'Mapas Mentais'; TIcon = Network; tColor = isLight ? 'bg-amber-100 text-amber-700' : 'bg-yellow-500/10 text-yellow-400'; }

                      const hasLinks = task.metadata?.linkedFolders && task.metadata.linkedFolders.length > 0;

                      const executeTaskAction = () => {
                        let targetModule = 'questions';
                        if (task.task_type === 'flashcards') targetModule = 'flashcards';
                        if (task.task_type === 'notes' || task.task_type === 'theory') targetModule = 'notes_viewer';
                        if (task.task_type === 'mindmaps') targetModule = 'mindmap_viewer';

                        if (hasLinks) {
                          onStartTask(targetModule, 'planner_mix', JSON.stringify(task.metadata.linkedFolders));
                        } else if (task.topic_id) {
                          onStartTask(targetModule, 'topic', task.topic_id);
                        }
                      };

                      return (
                        <div key={task.id} className={`rk-card group flex flex-col md:flex-row md:items-center justify-between p-3.5 md:p-5 border rounded-2xl transition-all gap-3 md:gap-4 shadow-sm hover:shadow-md ${isLight ? 'bg-white border-borda hover:border-sky-400' : 'bg-superficie border-borda hover:border-[#00a8e1]/50 hover:shadow-[0_0_20px_rgba(0,168,225,0.1)]'}`}>
                          <div className="flex items-start gap-3 md:gap-4 flex-1 min-w-0">
                            <button onClick={() => toggleTaskCompletion(task.id, task.is_completed)} className={`mt-0.5 md:mt-1 text-opaco transition-colors shrink-0 cursor-pointer ${isLight ? 'hover:text-sky-600' : 'hover:text-[#00a8e1]'}`}>
                              <Circle size={24} className="md:w-[26px] md:h-[26px]" strokeWidth={2} />
                            </button>
                            <div className="flex flex-col flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                <span className={`rk-pl-type-badge px-2 py-0.5 rounded text-[8px] md:text-[9px] font-bold uppercase tracking-wider flex items-center gap-1 w-fit transition-colors ${tColor}`}>
                                  <TIcon size={10} /> {tLabel}
                                </span>
                                {task.discipline?.name && <span className="text-[9px] md:text-[10px] text-opaco font-bold uppercase tracking-wider truncate max-w-[150px] md:max-w-[200px] transition-colors">{task.discipline.name}</span>}
                              </div>
                              <h4 className={`font-bold text-sm md:text-lg text-texto transition-colors whitespace-normal md:truncate ${isLight ? 'group-hover:text-sky-700' : 'group-hover:text-[#00a8e1]'}`}>
                                {task.title}
                              </h4>

                              {hasLinks && (
                                <div className="flex flex-wrap gap-2 mt-2">
                                  {task.metadata.linkedFolders.map((link: any, idx: number) => (
                                    <span key={idx} className="rk-pl-link-chip flex items-center gap-1.5 px-2 py-1 rounded-md text-[9px] md:text-[10px] font-bold border text-opaco transition-colors bg-fundo border-borda">
                                      {link.mode === 'notebooks' ? <BookOpen size={10} className={isLight ? 'text-purple-600' : 'text-purple-400'} /> : <Folder size={10} className={isLight ? 'text-sky-600' : 'text-sky-400'} />}
                                      <span className="truncate max-w-[100px] md:max-w-[150px]">{link.name}</span>
                                      <span className="text-texto ml-1 bg-superficie px-1.5 rounded">{link.qty}x</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 w-full md:w-auto md:ml-4 flex-none">
                            <button onClick={() => openPostponeModal(task.id)} className={`rk-pl-postpone-btn flex-1 md:flex-none flex justify-center items-center px-3 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${isLight ? 'bg-fundo text-opaco border-borda hover:bg-white' : 'bg-superficie text-opaco border-white/10 hover:bg-[#19222c]'}`} title="Adiar tarefa">
                              <FastForward size={14} />
                            </button>
                            {(task.topic_id || hasLinks) && (
                              <button
                                onClick={executeTaskAction}
                                className={`rk-pl-start-btn flex-[3] md:flex-none px-4 md:px-5 py-2 md:py-2.5 rounded-xl text-xs font-bold transition-all flex justify-center items-center gap-2 cursor-pointer shadow-sm border ${
                                  isLight
                                    ? 'bg-fundo border-borda text-opaco hover:text-sky-600 hover:bg-sky-50 hover:border-sky-300'
                                    : 'bg-[#0f171e] border-white/10 text-[#8197a4] hover:text-[#00a8e1] hover:bg-[#00a8e1]/10 hover:border-[#00a8e1]/30'
                                }`}
                              >
                                <Play size={14} className="fill-current" /> Começar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* TAREFAS CONCLUÍDAS */}
              {completedTasks.length > 0 && (
                <div className="flex flex-col gap-3 mt-4 md:mt-6">
                  <h2 className={`rk-section-title rk-pl-section-done text-xs md:text-sm font-bold uppercase tracking-widest flex items-center gap-2 pl-1 transition-colors ${isLight ? 'text-emerald-600' : 'text-green-500'}`}>
                    <CheckCircle2 size={16} /> Missões Concluídas ({completedTasks.length})
                  </h2>
                  <div className="flex flex-col gap-2">
                    {completedTasks.map((task) => (
                      <div key={task.id} className={`rk-pl-done-card flex items-center p-3 md:p-4 border rounded-2xl transition-all opacity-80 hover:opacity-100 ${isLight ? 'bg-fundo/50 border-borda hover:bg-fundo' : 'bg-white/5 border-white/5 hover:bg-white/10'}`}>
                        <button onClick={() => toggleTaskCompletion(task.id, task.is_completed)} className={`transition-colors shrink-0 mr-3 md:mr-4 cursor-pointer ${isLight ? 'text-emerald-500 hover:text-emerald-400' : 'text-green-500 hover:text-green-400'}`}>
                          <CheckCircle2 size={20} className="md:w-6 md:h-6" />
                        </button>
                        <div className="flex flex-col truncate">
                          <span className="text-[9px] md:text-[10px] font-bold text-opaco uppercase tracking-wider transition-colors">{task.discipline?.name || 'Geral'}</span>
                          <span className="font-medium text-xs md:text-sm text-opaco line-through truncate transition-colors">{task.title}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="h-32 md:h-56 w-full shrink-0 pointer-events-none" />
            </>
          )}
        </div>
      </main>

      {/* BOTTOM TAB BAR */}
      <nav
        className="rk-bottom-nav md:hidden fixed bottom-0 left-0 right-0 rounded-t-3xl bg-superficie/80 backdrop-blur-2xl border-t z-[100] transition-colors duration-300 pb-2 pt-1"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))', borderColor: isLight ? 'rgba(2, 132, 199, 0.3)' : 'rgba(0, 168, 225, 0.3)' }}
      >
        <div className="absolute left-1/2 -translate-x-1/2 -top-5 z-20 pointer-events-auto p-1 bg-fundo/80 backdrop-blur-xl rounded-full shadow-sm">
          <button
            onClick={() => handleNavigate('play')}
            className={`rk-play-fab w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform hover:scale-105 cursor-pointer ${isLight ? 'bg-sky-600 text-white' : 'bg-[#00a8e1] text-white'}`}
            title="Iniciar Mix Diário"
          >
            <Play size={24} className="fill-current ml-1" />
          </button>
        </div>

        <div className="flex w-full overflow-x-auto rk-hide-scroll snap-x snap-mandatory relative z-10 pointer-events-auto">
          <button onClick={() => handleNavigate('home')} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 transition-colors text-opaco hover:text-texto">
            <LayoutGrid size={20} />
            <span className="text-[9px] font-bold">Início</span>
          </button>

          <button onClick={() => {}} className={`w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 transition-colors ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
            <CalendarDays size={20} />
            <span className="text-[9px] font-bold">Agenda</span>
          </button>

          <div className="w-[20%] shrink-0 snap-center pointer-events-none opacity-0" />

          <button onClick={() => handleNavigate('notebooks')} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 transition-colors text-opaco hover:text-texto">
            <FolderOpen size={20} />
            <span className="text-[9px] font-bold">Cadernos</span>
          </button>

          <button onClick={() => handleNavigate('attention')} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 transition-colors text-opaco hover:text-texto">
            <AlertCircle size={20} />
            <span className="text-[9px] font-bold">Atenção</span>
          </button>

          <div className="w-[20%] shrink-0 snap-center pointer-events-none opacity-0" />

          <button onClick={() => handleNavigate('create')} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 text-opaco hover:text-texto transition-colors cursor-pointer">
            <Plus size={20} />
            <span className="text-[9px] font-bold">Criar</span>
          </button>

          <button onClick={() => handleNavigate('import')} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 text-opaco hover:text-texto transition-colors cursor-pointer">
            <FileText size={20} />
            <span className="text-[9px] font-bold">Importar</span>
          </button>
        </div>
      </nav>

      {/* MODAL HÍBRIDO: TAREFA MANUAL & MINI-NAVEGADOR */}
      {isNewTaskModalOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => {
              setIsNewTaskModalOpen(false);
              setIsPickingFolder(false);
              setLinkedFolders([]);
            }}
          />
          <div className={`rk-modal-shell rk-gm-shell border md:rounded-3xl max-md:rounded-t-3xl shadow-2xl z-10 w-full max-w-md animate-in md:zoom-in-95 max-md:slide-in-from-bottom duration-200 transition-colors overflow-hidden flex flex-col max-h-[90dvh] ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'}`}>
            {isPickingFolder ? (
              /* TELA 2: MINI-NAVEGADOR DE PASTAS */
              <div className="flex flex-col h-full min-h-0">
                <div className="rk-modal-header rk-gm-header p-4 md:p-5 border-b border-borda flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="rk-gm-header-icon w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                      <FolderOpen size={18} />
                    </div>
                    <h3 className="rk-gm-header-title text-base md:text-lg font-black text-texto truncate">
                      Selecionar Pasta
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsPickingFolder(false)}
                    className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl bg-hover text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer shrink-0"
                    aria-label="Voltar"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="rk-modal-body rk-gm-body rk-gm-scroll p-5 overflow-y-auto flex-1">
                  <div className={`rk-sc-seg-wrap flex p-1 rounded-xl border mb-3 transition-colors shrink-0 ${isLight ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
                    <button
                      type="button"
                      data-active={destMode === 'tracks' ? 'true' : 'false'}
                      data-tone="sky"
                      onClick={() => {
                        setDestMode('tracks');
                        setDestPath([]);
                      }}
                      className={`rk-sc-seg-btn flex-1 flex justify-center items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        destMode === 'tracks' ? (isLight ? 'bg-sky-600 text-white shadow-sm' : 'bg-[#00a8e1] text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'
                      }`}
                    >
                      <Crown size={14} /> Trilhas
                    </button>
                    <button
                      type="button"
                      data-active={destMode === 'notebooks' ? 'true' : 'false'}
                      data-tone="purple"
                      onClick={() => {
                        setDestMode('notebooks');
                        setDestPath([]);
                      }}
                      className={`rk-sc-seg-btn flex-1 flex justify-center items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        destMode === 'notebooks' ? (isLight ? 'bg-purple-600 text-white shadow-sm' : 'bg-purple-500 text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'
                      }`}
                    >
                      <BookOpen size={14} /> Cadernos
                    </button>
                  </div>

                  <div className="rk-pl-breadcrumb rk-hide-scroll flex gap-2 bg-fundo border border-borda p-2 rounded-xl overflow-x-auto mb-3 items-center shrink-0 transition-colors">
                    <button type="button" onClick={() => setDestPath([])} className="p-1 rounded transition text-opaco cursor-pointer hover:bg-hover">
                      <FolderOpen size={14} />
                    </button>
                    {destPath.map((p, i) => (
                      <React.Fragment key={p.id}>
                        <ChevronRight size={14} className="text-opaco shrink-0" />
                        <button type="button" onClick={() => setDestPath(destPath.slice(0, i + 1))} className="whitespace-nowrap text-xs font-bold text-texto transition cursor-pointer hover:underline">
                          {p.name}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2 relative min-h-[150px]">
                    {destLoading ? (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Loader2 className="animate-spin text-sky-500" size={24} />
                      </div>
                    ) : destFolders.length === 0 ? (
                      <p className="text-center mt-6 text-opaco text-sm">Vazio.</p>
                    ) : (
                      destFolders.map((f) => (
                        <div key={f.id} className={`rk-pl-folder-row w-full text-left p-3 rounded-xl flex items-center justify-between gap-2 group transition-colors border ${isLight ? 'bg-white border-borda hover:border-sky-300' : 'bg-superficie border-white/5 hover:border-sky-500/50'}`}>
                          <button type="button" onClick={() => setDestPath([...destPath, f])} className="flex items-center gap-3 flex-1 overflow-hidden cursor-pointer text-left">
                            {f.type === 'track' ? <Crown size={16} className={isLight ? 'text-sky-600' : 'text-[#00a8e1]'} /> : f.type === 'notebook' ? <BookOpen size={16} className={isLight ? 'text-purple-500' : 'text-purple-400'} /> : <Folder size={16} className="text-opaco" />}
                            <span className="font-bold text-sm text-texto truncate">{f.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!linkedFolders.find((l) => l.id === f.id)) {
                                setLinkedFolders([...linkedFolders, { id: f.id, name: f.name, type: f.type, mode: destMode, qty: 10 }]);
                              }
                              setIsPickingFolder(false);
                            }}
                            className={`rk-gm-mini-chip px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all shrink-0 ${isLight ? 'bg-sky-50 text-sky-700 hover:bg-sky-600 hover:text-white' : 'bg-[#00a8e1]/10 text-[#00a8e1] hover:bg-[#00a8e1] hover:text-white'}`}
                          >
                            Adicionar
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* TELA 1: CADASTRO DA TAREFA */
              <>
                <div className="rk-modal-header rk-gm-header p-4 md:p-5 border-b border-borda flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="rk-gm-header-icon w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                      <Plus size={19} />
                    </div>
                    <h3 className="rk-gm-header-title text-base md:text-lg font-black text-texto truncate">
                      Adicionar Tarefa
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewTaskModalOpen(false);
                      setLinkedFolders([]);
                    }}
                    className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl bg-hover text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer shrink-0"
                    aria-label="Fechar"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="rk-modal-body rk-gm-body rk-gm-scroll p-5 md:p-6 flex-1 overflow-y-auto">
                  <div className="flex flex-col gap-5 mb-2">
                    {/* TÍTULO E DATA */}
                    <div className="flex flex-col md:flex-row gap-4 w-full">
                      <div className="flex-1">
                        <label className="rk-st-kicker block text-[10px] md:text-xs font-bold text-opaco uppercase tracking-widest mb-2 transition-colors">
                          Título da Tarefa
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: Metralhadora de Português..."
                          value={newTaskTitle}
                          onChange={(e) => setNewTaskTitle(e.target.value)}
                          className={`rk-gm-input w-full border rounded-xl p-3 text-sm text-texto focus:outline-none transition-all shadow-sm ${isLight ? 'bg-fundo border-borda focus:border-sky-500 focus:bg-white' : 'bg-fundo border-borda focus:border-[#00a8e1]'}`}
                          autoFocus
                        />
                      </div>

                      <div className="w-full md:w-40 shrink-0">
                        <label className="rk-st-kicker block text-[10px] md:text-xs font-bold text-opaco uppercase tracking-widest mb-2 transition-colors">
                          Data
                        </label>
                        <input
                          type="date"
                          value={newTaskDate}
                          onChange={(e) => setNewTaskDate(e.target.value)}
                          className={`rk-gm-input w-full border rounded-xl p-3 text-sm text-texto focus:outline-none transition-all shadow-sm ${isLight ? 'bg-fundo border-borda focus:border-sky-500 focus:bg-white' : 'bg-fundo border-borda focus:border-[#00a8e1]'}`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="rk-st-kicker block text-[10px] md:text-xs font-bold text-opaco uppercase tracking-widest mb-2 transition-colors">
                        Categoria
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { id: 'questions', label: 'Questões' },
                          { id: 'flashcards', label: 'Flashcards' },
                          { id: 'notes', label: 'Notas' },
                          { id: 'mindmaps', label: 'Mapas' },
                          { id: 'theory', label: 'Teoria' },
                          { id: 'review', label: 'Revisão' },
                          { id: 'manual', label: 'Outros' },
                        ].map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            data-active={newTaskType === cat.id ? 'true' : 'false'}
                            onClick={() => setNewTaskType(cat.id)}
                            className={`rk-pl-cat-chip px-3 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                              newTaskType === cat.id
                                ? isLight
                                  ? 'bg-sky-50 border-sky-500 text-sky-700 shadow-sm'
                                  : 'bg-sky-500/10 border-sky-500 text-sky-400'
                                : 'bg-fundo border-borda text-opaco hover:border-borda-forte'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* VINCULAR PASTAS */}
                    {['questions', 'flashcards', 'notes', 'mindmaps'].includes(newTaskType) && (
                      <div className={`rk-pl-link-box p-4 rounded-2xl border transition-colors ${isLight ? 'bg-fundo/50 border-borda' : 'bg-[#0f171e]/50 border-white/5'}`}>
                        <label className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[10px] md:text-xs font-bold text-texto uppercase tracking-widest mb-3">
                          <span className="flex items-center gap-1.5 whitespace-nowrap">
                            <Database size={14} className="text-opaco shrink-0" /> Vincular Conteúdo{' '}
                            <span className="text-[9px] text-opaco font-medium lowercase shrink-0">(Opcional)</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setIsPickingFolder(true);
                              setDestPath([]);
                            }}
                            className={`rk-gm-mini-chip w-fit text-[10px] font-bold px-3 py-1.5 rounded-lg bg-superficie border shadow-sm transition-all cursor-pointer ${isLight ? 'text-sky-600 border-borda hover:border-sky-300' : 'text-[#00a8e1] border-white/10 hover:border-[#00a8e1]/50'}`}
                          >
                            + Add Pasta
                          </button>
                        </label>

                        {linkedFolders.length === 0 ? (
                          <p className="text-xs text-opaco italic text-center py-2">Nenhuma pasta vinculada.</p>
                        ) : (
                          <div className="flex flex-col gap-2">
                            {linkedFolders.map((link, idx) => (
                              <div key={idx} className="rk-pl-folder-row flex items-center gap-2 bg-superficie p-2.5 rounded-xl border border-borda shadow-sm">
                                <div className="flex-1 min-w-0">
                                  <span className="text-xs font-bold text-texto truncate block">{link.name}</span>
                                </div>
                                <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
                                  <span className="text-[9px] md:text-[10px] font-bold text-opaco">QTD:</span>
                                  <input
                                    type="number"
                                    min="1"
                                    max="100"
                                    value={link.qty}
                                    onChange={(e) => {
                                      const newQty = Number(e.target.value);
                                      setLinkedFolders((prev) => prev.map((l, i) => (i === idx ? { ...l, qty: newQty } : l)));
                                    }}
                                    className={`rk-gm-input w-12 md:w-14 bg-fundo border border-borda rounded-lg text-center text-xs font-bold p-1 focus:outline-none ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}
                                  />
                                  <button type="button" onClick={() => setLinkedFolders((prev) => prev.filter((_, i) => i !== idx))} className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-lg cursor-pointer transition-colors">
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className={`rk-modal-footer rk-gm-footer flex justify-end gap-2.5 p-4 md:p-5 border-t shrink-0 pb-7 md:pb-5 transition-colors ${isLight ? 'bg-fundo/40 border-borda' : 'bg-fundo border-borda'}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewTaskModalOpen(false);
                      setLinkedFolders([]);
                    }}
                    className={`rk-gm-btn-ghost px-4 py-2.5 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer border ${isLight ? 'bg-white border-borda text-opaco hover:bg-hover hover:text-texto' : 'bg-superficie border-white/5 text-opaco hover:text-texto hover:bg-hover'}`}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateManualTask}
                    disabled={isSavingTask || !newTaskTitle.trim()}
                    className={`rk-btn-primary rk-gm-btn-primary px-5 py-2.5 rounded-xl text-xs md:text-sm font-bold text-white transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_4px_15px_rgba(0,168,225,0.3)]'}`}
                  >
                    {isSavingTask ? <Loader2 size={16} className="animate-spin" /> : 'Agendar Tarefa'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE ADIAR TAREFA */}
      {postponeConfig.isOpen && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={() => setPostponeConfig({ isOpen: false, taskId: null })} />
          <div className={`rk-modal-shell rk-gm-shell border rounded-3xl shadow-2xl z-10 w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 transition-colors duration-300 ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'}`}>
            <div className="rk-modal-header rk-gm-header p-4 md:p-5 border-b border-borda flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="rk-gm-header-icon w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                  <FastForward size={17} />
                </div>
                <h3 className="rk-gm-header-title text-base font-black text-texto">Adiar Tarefa</h3>
              </div>
              <button
                type="button"
                onClick={() => setPostponeConfig({ isOpen: false, taskId: null })}
                className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl bg-hover text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer shrink-0"
                aria-label="Fechar"
              >
                <X size={17} />
              </button>
            </div>

            <div className="rk-modal-body rk-gm-body p-5 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  const tmrw = new Date();
                  tmrw.setDate(tmrw.getDate() + 1);
                  executePostpone(postponeConfig.taskId!, formatDateForDB(tmrw));
                }}
                className={`rk-gm-btn-accent w-full py-3.5 rounded-xl text-sm font-black border transition-all cursor-pointer ${isLight ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100' : 'bg-[#00a8e1]/10 text-[#00a8e1] border-[#00a8e1]/20 hover:bg-[#00a8e1]/20'}`}
              >
                Para Amanhã
              </button>

              <div className="relative flex items-center gap-2 my-1">
                <div className="flex-1 border-t border-borda" />
                <span className="text-[10px] uppercase font-bold text-opaco tracking-widest">Ou escolha a data</span>
                <div className="flex-1 border-t border-borda" />
              </div>

              <input
                type="date"
                value={customPostponeDate}
                onChange={(e) => setCustomPostponeDate(e.target.value)}
                className={`rk-gm-input w-full border rounded-xl p-3.5 text-sm font-bold text-texto focus:outline-none transition-all shadow-sm ${isLight ? 'bg-fundo border-borda focus:border-sky-500' : 'bg-fundo border-borda focus:border-[#00a8e1]'}`}
              />
            </div>

            <div className="rk-modal-footer rk-gm-footer flex justify-end gap-2.5 p-4 border-t border-borda">
              <button
                type="button"
                onClick={() => setPostponeConfig({ isOpen: false, taskId: null })}
                className={`rk-gm-btn-ghost px-4 py-2.5 rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer border ${isLight ? 'bg-fundo border-borda text-opaco hover:bg-hover hover:text-texto' : 'border-transparent text-opaco hover:text-texto hover:bg-hover'}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => executePostpone(postponeConfig.taskId!, customPostponeDate)}
                disabled={!customPostponeDate}
                className={`rk-btn-primary rk-gm-btn-primary px-5 py-2.5 rounded-xl text-xs md:text-sm font-bold text-white transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_4px_15px_rgba(0,168,225,0.3)]'}`}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}