'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Calendar, BookOpen, Play, Pause, ChevronRight, CheckCircle2, Loader2, CalendarDays, Settings, ListTodo, Trash2, Plus, RefreshCw, Filter, ChevronDown, List, FolderTree, Wand2, Copy, Code2, ArrowRightLeft, Repeat, RotateCcw, BrainCircuit, Paperclip } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface TrackPlannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  trackId: string | null;
}

const WEEK_DAYS = [
  { id: '1', name: 'Segunda' }, { id: '2', name: 'Terça' }, { id: '3', name: 'Quarta' },
  { id: '4', name: 'Quinta' }, { id: '5', name: 'Sexta' }, { id: '6', name: 'Sábado' }, { id: '0', name: 'Domingo' }
];

const isLeafLocal = (topicId: string, allTopics: any[]) => !allTopics.some(t => t.parent_id === topicId);

const getRootTopicLocal = (topicId: string, allTopics: any[]) => {
  let current = allTopics.find(t => t.id === topicId);
  while(current && current.parent_id) current = allTopics.find(t => t.id === current.parent_id);
  return current ? current.id : '';
};

const isDescendantOrSelfLocal = (childId: string, ancestorId: string, allTopics: any[]) => {
  if (!ancestorId) return false;
  let current = childId;
  while (current) {
      if (current === ancestorId) return true;
      const node = allTopics.find(t => t.id === current);
      current = node ? node.parent_id : null;
  }
  return false;
};

const normalizeString = (str: string) => {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, ' ').toLowerCase();
};

export default function TrackPlannerModal({ isOpen, onClose, trackId }: TrackPlannerModalProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const isLight = theme === 'light';
  
  const [activeTab, setActiveTab] = useState<'config' | 'grid'>('config');
  const [step, setStep] = useState(1);
  
  const [planId, setPlanId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [hasTrackTasks, setHasTrackTasks] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [rawStructure, setRawStructure] = useState('');
  const [extractedDisciplines, setExtractedDisciplines] = useState<string[]>([]);
  const [weeklyPlan, setWeeklyPlan] = useState<Record<string, string[]>>({ '1': [], '2': [], '3': [], '4': [], '5': [], '6': [], '0': [] });
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoadingPlan, setIsLoadingPlan] = useState(true);
  const [progressMsg, setProgressMsg] = useState('');

  const [gridTasks, setGridTasks] = useState<any[]>([]);
  const [allDisciplines, setAllDisciplines] = useState<any[]>([]);
  const [allTopics, setAllTopics] = useState<any[]>([]);
  const [isLoadingGrid, setIsLoadingGrid] = useState(false);
  const [hideCompleted, setHideCompleted] = useState(true);
  const [sortConfig, setSortConfig] = useState<Record<string, { field: string, direction: 'asc' | 'desc' }>>({});
  const [activeFilterColumn, setActiveFilterColumn] = useState<string | null>(null);
  const [columnFilters, setColumnFilters] = useState<Record<string, Record<string, string>>>({});
  const [viewMode, setViewMode] = useState<'date' | 'discipline'>('date');
  const [expandedGridDisciplines, setExpandedGridDisciplines] = useState<Record<string, boolean>>({});

  const [isPromptBuilderOpen, setIsPromptBuilderOpen] = useState(false);
  const [pbConcurso, setPbConcurso] = useState('');
  const [pbCargo, setPbCargo] = useState('');
  const [pbModo, setPbModo] = useState('anexo');
  const [pbFoco, setPbFoco] = useState('completo');
  const [pbDisciplinasEspecificas, setPbDisciplinasEspecificas] = useState('');
  const [isCopied, setIsCopied] = useState(false);

  // === ESTADOS DO MOTOR DO NOB INTEGRADO NO EDITAL ===
  const [isGeneratingNOB, setIsGeneratingNOB] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<'gemini' | 'gemini_lite' | 'openai' | 'groq'>('gemini');
  const [attachments, setAttachments] = useState<{name: string, type: string, base64: string}[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        setAttachments(prev => [...prev, { name: file.name, type: file.type, base64 }]);
      };
      reader.readAsDataURL(file);
    });
    if (e.target) e.target.value = '';
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  // === ESTADOS DA RECORRÊNCIA FLEXÍVEL ===
  const [recurrenceConfig, setRecurrenceConfig] = useState<{ global: number, globalMode: 'consecutive'|'interleaved', exceptions: Record<string, number>, exceptionModes: Record<string, 'consecutive'|'interleaved'> }>({ global: 2, globalMode: 'consecutive', exceptions: {}, exceptionModes: {} });
  const [isRecurrenceMenuOpen, setIsRecurrenceMenuOpen] = useState(false);

  const promptRef = useRef(isPromptBuilderOpen);
  useEffect(() => { promptRef.current = isPromptBuilderOpen; }, [isPromptBuilderOpen]);

  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onClose();
  }, [onClose]);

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

  const filterRef = useRef(activeFilterColumn);
  useEffect(() => { filterRef.current = activeFilterColumn; }, [activeFilterColumn]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('global-modal-open');

    const handleBackAction = () => {
      if (promptRef.current) {
        setIsPromptBuilderOpen(false);
      } else if (filterRef.current) {
        setActiveFilterColumn(null);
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
        nativeListener = await App.addListener('backButton', () => {
          handleBackAction();
        });
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [isOpen, handleSafeClose]);

  const generateSyllabusPrompt = () => {
    let p = `Atue como um Especialista Sênior em Concursos Públicos e Analista de Editais.\n\n`;
    p += `Sua tarefa é extrair e organizar de forma estritamente lógica e hierárquica o CONTEÚDO PROGRAMÁTICO do concurso: ${pbConcurso || '[NOME DO CONCURSO]'}`;
    if (pbCargo) p += ` para o cargo de ${pbCargo}`;
    p += `.\n\n`;

    if (pbModo === 'anexo') {
      p += `📌 IMPORTANTE: O conteúdo do edital será fornecido na PRÓXIMA mensagem (ou em anexo). Analise-o profundamente e extraia toda a estrutura de disciplinas e assuntos.\n\n`;
    } else {
      p += `📌 IMPORTANTE: Busque em sua base de dados o edital mais recente e consolidado para este certame e extraia os assuntos cobrados.\n\n`;
    }

    if (pbFoco === 'especifico') {
      p += `🎯 FOCO RESTRITO: Gere a estrutura APENAS para a(s) seguinte(s) disciplina(s): ${pbDisciplinasEspecificas || '[INSERIR DISCIPLINAS]'}.\n\n`;
    }

    p += `⚠️ REGRAS RIGOROSAS DE FORMATAÇÃO DA SAÍDA:\n`;
    p += `1. Retorne ABSOLUTAMENTE APENAS o texto estruturado. NENHUMA palavra a mais. Sem saudações, sem explicações, sem avisos finais.\n`;
    p += `2. É PROIBIDO usar Markdown para blocos de código (não use \`\`\`). NÃO USE negrito, itálico ou bullets (-, *, •). NÃO numere as linhas.\n`;
    p += `3. A hierarquia DEVE ser definida EXCLUSIVAMENTE pelo recuo (espaços em branco literais no início da linha).\n`;
    p += `4. Padrão Exato de Recuo que deve ser respeitado:\n`;
    p += `[Nenhum espaço] Nome da Disciplina\n`;
    p += `[Exatamente 2 espaços] Tópico Principal\n`;
    p += `[Exatamente 4 espaços] Subtópico (apenas se necessário desdobrar)\n\n`;

    p += `💡 EXEMPLO ESPERADO (Siga esta formatação visual rigidamente):\n`;
    p += `Língua Portuguesa\n  Compreensão de textos\n    Tipologia textual\n  Ortografia\nDireito Constitucional\n  Direitos fundamentais\n    Direitos individuais\n\n`;
    
    p += `Estou aguardando a estrutura no formato exato solicitado.`;
    return p;
  };

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(generateSyllabusPrompt());
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleGenerateWithNOB = async () => {
    if (pbModo === 'anexo' && attachments.length === 0) {
      alert("Atenção: Você selecionou a opção de anexar o edital, mas não incluiu nenhum arquivo no clipe.");
      return;
    }
    setIsGeneratingNOB(true);
    try {
      let finalPrompt = generateSyllabusPrompt();
      if (attachments.length > 0) {
         const fileNames = attachments.map(a => a.name).join(', ');
         finalPrompt += `\n\n[O usuário anexou os seguintes arquivos de edital: ${fileNames}. Leia este documento com máxima atenção para extrair a estrutura solicitada.]`;
      }

      const apiUrl = 'https://rei-study-app.vercel.app';
      const response = await fetch(`${apiUrl}/api/nob`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', text: finalPrompt }], contextName: 'Estruturador de Edital', provider: selectedProvider, files: attachments })
      });

      const rawText = await response.text();
      let data;
      try { data = JSON.parse(rawText); } catch (e) { throw new Error("A IA falhou ao processar a requisição ou o edital era muito pesado."); }
      if (!data.success) throw new Error(data.error);

      // Limpeza tática do retorno para garantir que ele só jogue a hierarquia limpa na caixa
      let extractedText = data.text.replace(/```text/g, '').replace(/```/g, '').trim();

      setRawStructure(extractedText);
      setIsPromptBuilderOpen(false);
      setAttachments([]);
      setStep(2); // Muda para o passo 2 automaticamente onde a caixa de texto está!
    } catch (err: any) {
      alert(`⚠️ Falha no Mapeamento: ${err.message}`);
    } finally {
      setIsGeneratingNOB(false);
    }
  };

  useEffect(() => {
    const closeFilter = () => setActiveFilterColumn(null);
    if (activeFilterColumn) document.addEventListener('click', closeFilter);
    return () => document.removeEventListener('click', closeFilter);
  }, [activeFilterColumn]);
  
  // === CIRURGIA 1: Construir Árvore a partir do Banco Local ===
  const buildStructureFromDatabase = async () => {
    try {
      const discsData = await database.get('disciplines').query(Q.where('track_id', trackId), Q.sortBy('created_at', Q.asc)).fetch();
      const discs = discsData.map((d: any) => ({ id: d.id, name: d.name }));
      if (!discs || discs.length === 0) return '';
      
      const topsData = await database.get('topics').query(Q.where('discipline_id', Q.oneOf(discs.map(d => d.id))), Q.sortBy('created_at', Q.asc)).fetch();
      const tops = topsData.map((t: any) => ({ id: t.id, name: t.name, discipline_id: t.disciplineId, parent_id: t.parentId }));
      
      let builtStructure = '';
      for (const disc of discs) {
         builtStructure += `${disc.name}\n`;
         const allTops = tops || [];
         const rootTopics = allTops.filter(t => t.discipline_id === disc.id && !t.parent_id);
         
         const appendTopics = (topicsList: any[], indentLevel: number) => {
            for (const t of topicsList) {
               builtStructure += `${'  '.repeat(indentLevel)}${t.name}\n`;
               const children = allTops.filter(child => child.parent_id === t.id);
               if (children.length > 0) appendTopics(children, indentLevel + 1);
            }
         };
         appendTopics(rootTopics, 1);
      }
      return builtStructure;
    } catch (err) {
      console.error("Erro ao puxar árvore do banco", err);
      return '';
    }
  };

  const handleManualSync = async () => {
    setIsGenerating(true);
    setProgressMsg('Buscando pastas no banco...');
    const newStructure = await buildStructureFromDatabase();
    if (newStructure) {
      setRawStructure(newStructure);
      alert("Estrutura sincronizada com sucesso!");
    } else {
      alert("Nenhuma pasta encontrada no banco para sincronizar.");
    }
    setIsGenerating(false);
  };

  // === CIRURGIA 2: Puxar o Plano Base (Offline) ===
  useEffect(() => {
    if (!isOpen || !trackId) return;
    async function fetchExistingPlan() {
      setIsLoadingPlan(true);
      try {
        const [plans, trackDiscs] = await Promise.all([
          database.get('study_plans').query(Q.where('track_id', trackId), Q.take(1)).fetch(),
          database.get('disciplines').query(Q.where('track_id', trackId)).fetch()
        ]);
        const trackDiscIds = trackDiscs.map((d: any) => d.id);
        const tasksByTrackCount = await database.get('planner_tasks').query(Q.where('track_id', trackId)).fetchCount();
        const tasksByDiscCount = trackDiscIds.length > 0
          ? await database.get('planner_tasks').query(Q.where('discipline_id', Q.oneOf(trackDiscIds))).fetchCount()
          : 0;
        setHasTrackTasks(tasksByTrackCount > 0 || tasksByDiscCount > 0);

        const data = plans.length > 0 ? plans[0] : null;
        let currentRawStructure = '';

        if (data) {
          setPlanId(data.id); 
          setStartDate((data as any).startDate || ''); 
          setEndDate((data as any).endDate || '');
          currentRawStructure = (data as any).rawStructure || '';
          
          let parsedWeeklyPlan: any = null;
          try { 
            parsedWeeklyPlan = typeof (data as any).weeklyPlan === 'string' ? JSON.parse((data as any).weeklyPlan) : { ...(data as any).weeklyPlan }; 
          } catch(e) {}
          
          if (parsedWeeklyPlan) {
             setIsPaused(Boolean(parsedWeeklyPlan._paused));
             delete parsedWeeklyPlan._paused;
             delete parsedWeeklyPlan._pausedAt;

             if (parsedWeeklyPlan._recurrence) {
                 setRecurrenceConfig({
                   global: parsedWeeklyPlan._recurrence.global || 2,
                   globalMode: parsedWeeklyPlan._recurrence.globalMode || 'consecutive',
                   exceptions: parsedWeeklyPlan._recurrence.exceptions || {},
                   exceptionModes: parsedWeeklyPlan._recurrence.exceptionModes || {}
                 });
                 delete parsedWeeklyPlan._recurrence;
             }
             setWeeklyPlan({ '1': [], '2': [], '3': [], '4': [], '5': [], '6': [], '0': [], ...parsedWeeklyPlan });
          } else {
             setIsPaused(false);
             setWeeklyPlan({ '1': [], '2': [], '3': [], '4': [], '5': [], '6': [], '0': [] });
          }
        } else {
          setPlanId(null);
          setIsPaused(false);
          setStartDate('');
          setEndDate('');
          setWeeklyPlan({ '1': [], '2': [], '3': [], '4': [], '5': [], '6': [], '0': [] });
          setRecurrenceConfig({ global: 2, globalMode: 'consecutive', exceptions: {}, exceptionModes: {} });
        }

        if (!currentRawStructure.trim()) {
           const autoBuilt = await buildStructureFromDatabase();
           if (autoBuilt) currentRawStructure = autoBuilt;
        }

        setRawStructure(currentRawStructure);
        if (currentRawStructure) {
          setExtractedDisciplines(currentRawStructure.split('\n').filter((l: string) => l.trim().length > 0 && l.search(/\S/) === 0).map((l: string) => l.trim()));
        }
      } catch (err) { 
        console.error("Erro ao puxar plano offline:", err); 
      }
      setIsLoadingPlan(false);
    }
    fetchExistingPlan();
  }, [isOpen, trackId]);

  useEffect(() => {
    if (activeTab === 'grid' && trackId) fetchGridData();
  }, [activeTab, trackId]);

  // === CIRURGIA 3: Buscar Tarefas para a Grade Livre (Offline) ===
  const fetchGridData = async () => {
    setIsLoadingGrid(true);
    try {
      const [tasksData, discsData, topsData] = await Promise.all([
        database.get('planner_tasks').query(Q.where('track_id', trackId), Q.sortBy('scheduled_date', Q.asc)).fetch(),
        database.get('disciplines').query(Q.where('track_id', trackId)).fetch(),
        database.get('topics').query().fetch()
      ]);

      const discs = discsData.map((d: any) => ({ id: d.id, name: d.name }));
      const tops = topsData.map((t: any) => ({ id: t.id, name: t.name, discipline_id: t.disciplineId, parent_id: t.parentId }));
      const tasks = tasksData.map((t: any) => {
        const discName = discs.find(d => d.id === t.disciplineId)?.name;
        return {
          id: t.id, track_id: t.trackId, discipline_id: t.disciplineId, topic_id: t.topicId,
          title: t.title, task_type: t.taskType, scheduled_date: t.scheduledDate, is_completed: t.isCompleted,
          discipline: { name: discName }
        };
      });

      const enrichedTasks = tasks.map((t: any) => ({ ...t, ui_parent_topic_id: t.topic_id ? getRootTopicLocal(t.topic_id, tops) : '' }));

      setGridTasks(enrichedTasks);
      setAllDisciplines(discs);
      setAllTopics(tops);
    } catch (err) { console.error("Erro ao puxar tarefas offline:", err); }
    setIsLoadingGrid(false);
  };

  const handlePrepareStep3 = () => {
    if (!rawStructure.trim()) return alert("Cole a estrutura do edital!");
    const lines = rawStructure.split('\n').filter(l => l.trim().length > 0);
    const disciplines = lines.filter(l => l.search(/\S/) === 0).map(l => l.trim());
    if (disciplines.length === 0) return alert("Não consegui identificar nenhuma disciplina.");
    setExtractedDisciplines(disciplines);
    setStep(3);
  };

  const toggleDisciplineDay = (day: string, discName: string) => {
    setWeeklyPlan(prev => {
      const dayList = prev[day] || []; // Se o dia estiver corrompido, assume array vazio
      return { ...prev, [day]: dayList.includes(discName) ? dayList.filter(d => d !== discName) : [...dayList, discName] };
    });
  };

  const handleGeneratePlan = async () => {
    if (!startDate || !endDate) return alert("Faltam as datas!");
    setIsGenerating(true);
    try {
      // === CIRURGIA 4.1: Salvar e Mesclar Pastas (Offline) ===
      setProgressMsg('Salvando Configurações...');
      
      await database.write(async () => {
        const payloadStr = JSON.stringify({ ...weeklyPlan, _recurrence: recurrenceConfig, _paused: false });
        if (planId) {
          const pToUpdate = await database.get('study_plans').find(planId);
          await pToUpdate.update((p: any) => { p.startDate = startDate; p.endDate = endDate; p.rawStructure = rawStructure; p.weeklyPlan = payloadStr; });
        } else {
          const newP = await database.get('study_plans').create((p: any) => { p.trackId = trackId; p.startDate = startDate; p.endDate = endDate; p.rawStructure = rawStructure; p.weeklyPlan = payloadStr; });
          setPlanId(newP.id);
        }
      });

      setProgressMsg('Analisando Pastas via Merge...');
      const lines = rawStructure.split('\n').filter(l => l.trim().length > 0);
      let currentDiscipline: any = null;
      let topicStack: { id: string, indent: number, name: string }[] = [];
      const topicsByDiscipline: Record<string, any[]> = {}; 
      const disciplineMap: Record<string, string> = {};

      const existingDiscsData = await database.get('disciplines').query(Q.where('track_id', trackId)).fetch();
      let discList = existingDiscsData.map((d: any) => ({ id: d.id, name: d.name }));
      const existingTopsData = discList.length > 0 ? await database.get('topics').query(Q.where('discipline_id', Q.oneOf(discList.map(d => d.id)))).fetch() : [];
      let topList = existingTopsData.map((t: any) => ({ id: t.id, name: t.name, discipline_id: t.disciplineId, parent_id: t.parentId }));

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const indent = line.search(/\S/);
        const name = line.trim();
        const normalizedName = normalizeString(name);

        if (indent === 0) {
          let dData = discList.find(d => normalizeString(d.name) === normalizedName);
          if (!dData) {
            await database.write(async () => {
               const newD = await database.get('disciplines').create((d: any) => { d.name = name; d.trackId = trackId; d.metadata = JSON.stringify({ created_at: new Date().toISOString() }); });
               dData = { id: newD.id, name: (newD as any).name };
               discList.push(dData);
            });
          }
          currentDiscipline = dData;
          topicStack = [];
          if (!topicsByDiscipline[currentDiscipline.name]) topicsByDiscipline[currentDiscipline.name] = [];
          disciplineMap[currentDiscipline.name] = currentDiscipline.id;
        } else {
          if (!currentDiscipline) continue;
          while (topicStack.length > 0 && topicStack[topicStack.length - 1].indent >= indent) topicStack.pop();
          const parentId = topicStack.length > 0 ? topicStack[topicStack.length - 1].id : null;
          
          let tData = topList.find(t => t.discipline_id === currentDiscipline.id && t.parent_id === parentId && normalizeString(t.name) === normalizedName);

          if (!tData) {
            await database.write(async () => {
               const newT = await database.get('topics').create((t: any) => { t.name = name; t.disciplineId = currentDiscipline.id; t.parentId = parentId; t.metadata = JSON.stringify({ created_at: new Date().toISOString() }); });
               tData = { id: newT.id, name: (newT as any).name, discipline_id: (newT as any).disciplineId, parent_id: (newT as any).parentId };
               topList.push(tData);
            });
          }

          if (parentId) {
            const parentNode = topicsByDiscipline[currentDiscipline.name].find(t => t.id === parentId);
            if (parentNode) parentNode.isLeaf = false;
          }

          const contextualName = topicStack.map(t => t.name).concat(name).join(' ❯ ');
          topicsByDiscipline[currentDiscipline.name].push({ id: tData!.id, name: name, contextualName, isLeaf: true });
          topicStack.push({ id: tData!.id, indent, name });
        }
      }

      // === CIRURGIA 4.2: Lançar Tarefas com Recorrência em Carrossel ===
      setProgressMsg('Sincronizando Cronograma Inteligente...');
      const start = new Date(startDate); start.setMinutes(start.getMinutes() + start.getTimezoneOffset());
      const end = new Date(endDate); end.setMinutes(end.getMinutes() + end.getTimezoneOffset());
      
      const allTasksData = await database.get('planner_tasks').query(Q.where('track_id', trackId)).fetch();
      const taskCountPerTopic: Record<string, number> = {};
      const pendingTaskDatesPerDisc: Record<string, Set<string>> = {};

      allTasksData.forEach((t: any) => {
         if (t.topicId) taskCountPerTopic[t.topicId] = (taskCountPerTopic[t.topicId] || 0) + 1;
         if (!t.isCompleted && t.disciplineId) {
            if (!pendingTaskDatesPerDisc[t.disciplineId]) pendingTaskDatesPerDisc[t.disciplineId] = new Set();
            pendingTaskDatesPerDisc[t.disciplineId].add(t.scheduledDate);
         }
      });

      const tasksToInsert: any[] = [];
      const discState: Record<string, { lastIndex: number }> = {};
      extractedDisciplines.forEach(d => discState[d] = { lastIndex: -1 });

      let currentDate = new Date(start);
      while (currentDate <= end) {
        const dayOfWeek = currentDate.getDay().toString();
        const discsToStudyToday = weeklyPlan[dayOfWeek] || [];
        const dateStr = currentDate.toISOString().split('T')[0];

        for (const discName of discsToStudyToday) {
           const discId = disciplineMap[discName];
           if (!discId) continue;
           
           const topicsArray = (topicsByDiscipline[discName] || []).filter(t => t.isLeaf);
           const targetRecurrence = recurrenceConfig.exceptions[discName] !== undefined ? recurrenceConfig.exceptions[discName] : recurrenceConfig.global;
           const targetMode = recurrenceConfig.exceptionModes?.[discName] || recurrenceConfig.globalMode;
           
           let foundTopicIndex = -1;
           if (topicsArray.length > 0) {
             // O SEGREDOS DOS MODOS: Consecutivo sempre olha do zero. Alternado começa de onde parou.
             let startIndex = targetMode === 'interleaved' ? (discState[discName].lastIndex + 1) % topicsArray.length : 0;
             for (let i = 0; i < topicsArray.length; i++) {
               let checkIdx = (startIndex + i) % topicsArray.length;
               let tId = topicsArray[checkIdx].id;
               if ((taskCountPerTopic[tId] || 0) < targetRecurrence) {
                  foundTopicIndex = checkIdx;
                  break;
               }
             }
           }

           const hasTaskToday = pendingTaskDatesPerDisc[discId]?.has(dateStr);

           if (!hasTaskToday) {
             if (foundTopicIndex !== -1) {
                discState[discName].lastIndex = foundTopicIndex;
                const currentTopic = topicsArray[foundTopicIndex];
                const currentRepCount = (taskCountPerTopic[currentTopic.id] || 0) + 1;
                
                let titleSuffix = targetRecurrence > 1 ? ` (${currentRepCount}/${targetRecurrence})` : '';
                tasksToInsert.push({ track_id: trackId, discipline_id: discId, topic_id: currentTopic.id, title: `${currentTopic.contextualName}${titleSuffix}`, task_type: 'theory', scheduled_date: dateStr });
                
                taskCountPerTopic[currentTopic.id] = currentRepCount;
                if (!pendingTaskDatesPerDisc[discId]) pendingTaskDatesPerDisc[discId] = new Set();
                pendingTaskDatesPerDisc[discId].add(dateStr);
             } else {
                tasksToInsert.push({ track_id: trackId, discipline_id: discId, topic_id: null, title: `Revisão Geral de ${discName}`, task_type: 'review', scheduled_date: dateStr });
                if (!pendingTaskDatesPerDisc[discId]) pendingTaskDatesPerDisc[discId] = new Set();
                pendingTaskDatesPerDisc[discId].add(dateStr);
             }
           }
        }
        currentDate.setDate(currentDate.getDate() + 1);
      }

      setProgressMsg('Alocando Novas Metas...');
      if (tasksToInsert.length > 0) {
         await database.write(async () => {
           for (const t of tasksToInsert) {
             await database.get('planner_tasks').create((task: any) => {
               task.trackId = t.track_id; task.disciplineId = t.discipline_id; task.topicId = t.topic_id;
               task.title = t.title; task.taskType = t.task_type; task.scheduledDate = t.scheduled_date; task.isCompleted = false;
             });
           }
         });
      }
      
      // =========================================================================
      // MÁGICA: O REALINHAMENTO AUTOMÁTICO DA GRADE
      // =========================================================================
      setProgressMsg('Ajustando Tarefas Existentes à Nova Grade...');
      
      const discIdToName: Record<string, string> = {};
      discList.forEach(d => discIdToName[d.id] = d.name);

      // Remove tarefas pendentes de disciplinas que foram totalmente retiradas da grade semanal
      const activeDiscNames = new Set(Object.values(weeklyPlan).flat());
      const rawPendingTasks = await database.get('planner_tasks').query(Q.where('track_id', trackId), Q.where('is_completed', false), Q.sortBy('scheduled_date', Q.asc)).fetch();
      const tasksOfRemovedDiscs = rawPendingTasks.filter((t: any) => {
        const dName = discIdToName[t.disciplineId];
        return dName && !activeDiscNames.has(dName);
      });
      if (tasksOfRemovedDiscs.length > 0) {
        await database.write(async () => {
          for (const rt of tasksOfRemovedDiscs) await rt.markAsDeleted();
        });
      }

      const removedIds = new Set(tasksOfRemovedDiscs.map(t => t.id));
      const allPendingTasks = rawPendingTasks.filter(t => !removedIds.has(t.id));

      const tasksToUpdateReal: any[] = [];
      const pointers: Record<string, Date> = {};
      const todayDate = new Date();
      todayDate.setMinutes(todayDate.getMinutes() - todayDate.getTimezoneOffset());
      
      const getNextValidDateReal = (dName: string, sDate: Date) => {
        let curr = new Date(sDate);
        const isInPlan = Object.values(weeklyPlan).some(days => days.includes(dName));
        while (true) {
          const dw = curr.getDay().toString();
          if (!isInPlan || (weeklyPlan[dw] && weeklyPlan[dw].includes(dName))) return new Date(curr);
          curr.setDate(curr.getDate() + 1);
        }
      };

      for (const t of allPendingTasks) {
         const dName = discIdToName[(t as any).disciplineId] || 'Geral';
         let searchStart = new Date(Math.max(todayDate.getTime(), new Date((t as any).scheduledDate).getTime()));
         if (pointers[dName] && pointers[dName] > searchStart) searchStart = pointers[dName];
         
         const idealD = getNextValidDateReal(dName, searchStart);
         const idealDStr = idealD.toISOString().split('T')[0];
         
         if (idealDStr !== (t as any).scheduledDate) {
            tasksToUpdateReal.push({ id: t.id, newDate: idealDStr });
         }
         idealD.setDate(idealD.getDate() + 1);
         pointers[dName] = idealD;
      }

      if (tasksToUpdateReal.length > 0) {
         await database.write(async () => {
            for (const upd of tasksToUpdateReal) {
               const rec = await database.get('planner_tasks').find(upd.id);
               await rec.update((r: any) => { r.scheduledDate = upd.newDate; });
            }
         });
      }

      setIsPaused(false);
      setHasTrackTasks(true);
      window.dispatchEvent(new CustomEvent('reino_planner_updated'));
      import('../database/sync').then(({ syncDatabase }) => syncDatabase().catch(() => {})).catch(() => {});

      setProgressMsg('Plano Atualizado!');
      
      setTimeout(() => { 
        setIsGenerating(false); 
        setActiveTab('grid');
      }, 1000);
      
    } catch (error: any) { alert(`Erro: ${error.message}`); setIsGenerating(false); }
  };

  // === PAUSAR / RETOMAR PLANO (SINCRONIZADO COM A AGENDA) ===
  const handleTogglePausePlan = async () => {
    if (!planId || !trackId) return;

    if (!isPaused) {
      const confirmed = window.confirm(
        "Pausar o plano desta trilha?\n\nAs tarefas pendentes ficarão ocultas na Agenda e nas Missões Diárias até você retomar o plano. Suas tarefas já concluídas e a configuração da grade serão preservadas."
      );
      if (!confirmed) return;

      setIsGenerating(true);
      setProgressMsg("Pausando plano...");
      try {
        await database.write(async () => {
          const planRec = await database.get('study_plans').find(planId);
          const payloadStr = JSON.stringify({
            ...weeklyPlan,
            _recurrence: recurrenceConfig,
            _paused: true,
            _pausedAt: new Date().toISOString()
          });
          await planRec.update((p: any) => { p.weeklyPlan = payloadStr; });
        });

        setIsPaused(true);
        window.dispatchEvent(new CustomEvent('reino_planner_updated'));
        import('../database/sync').then(({ syncDatabase }) => syncDatabase().catch(() => {})).catch(() => {});
      } catch (err: any) {
        alert(`Erro ao pausar plano: ${err.message}`);
      } finally {
        setIsGenerating(false);
        setProgressMsg('');
      }
      return;
    }

    // RETOMAR PLANO
    setIsGenerating(true);
    setProgressMsg("Retomando plano...");
    try {
      await database.write(async () => {
        const planRec = await database.get('study_plans').find(planId);
        const payloadStr = JSON.stringify({
          ...weeklyPlan,
          _recurrence: recurrenceConfig,
          _paused: false
        });
        await planRec.update((p: any) => { p.weeklyPlan = payloadStr; });
      });

      setIsPaused(false);

      const shouldReschedule = window.confirm(
        "Plano retomado com sucesso!\n\nDeseja reagendar automaticamente as tarefas pendentes a partir de hoje para que não fiquem acumuladas como atrasadas?"
      );

      if (shouldReschedule) {
        setProgressMsg("Reagendando tarefas a partir de hoje...");
        const discsData = await database.get('disciplines').query(Q.where('track_id', trackId)).fetch();
        const discIdToName: Record<string, string> = {};
        discsData.forEach((d: any) => { discIdToName[d.id] = d.name; });

        const pendingTasks = await database.get('planner_tasks').query(
          Q.where('track_id', trackId),
          Q.where('is_completed', false),
          Q.sortBy('scheduled_date', Q.asc)
        ).fetch();

        const today = new Date();
        today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
        today.setHours(0, 0, 0, 0);

        const pointers: Record<string, Date> = {};
        const getNextValidDate = (dName: string, sDate: Date) => {
          let curr = new Date(sDate);
          const isInPlan = Object.values(weeklyPlan).some(days => days.includes(dName));
          while (true) {
            const dw = curr.getDay().toString();
            if (!isInPlan || (weeklyPlan[dw] && weeklyPlan[dw].includes(dName))) return new Date(curr);
            curr.setDate(curr.getDate() + 1);
          }
        };

        const updates: { id: string; newDate: string }[] = [];
        for (const t of pendingTasks) {
          const dName = discIdToName[(t as any).disciplineId] || 'Geral';
          let searchStart = new Date(today);
          if (pointers[dName] && pointers[dName] > searchStart) searchStart = new Date(pointers[dName]);

          const ideal = getNextValidDate(dName, searchStart);
          const idealStr = ideal.toISOString().split('T')[0];
          if (idealStr !== (t as any).scheduledDate) {
            updates.push({ id: t.id, newDate: idealStr });
          }
          ideal.setDate(ideal.getDate() + 1);
          pointers[dName] = ideal;
        }

        if (updates.length > 0) {
          await database.write(async () => {
            for (const upd of updates) {
              const rec = await database.get('planner_tasks').find(upd.id);
              await rec.update((r: any) => { r.scheduledDate = upd.newDate; });
            }
          });
        }
      }

      window.dispatchEvent(new CustomEvent('reino_planner_updated'));
      if (activeTab === 'grid') await fetchGridData();
      import('../database/sync').then(({ syncDatabase }) => syncDatabase().catch(() => {})).catch(() => {});
    } catch (err: any) {
      alert(`Erro ao retomar plano: ${err.message}`);
    } finally {
      setIsGenerating(false);
      setProgressMsg('');
    }
  };

  // === ZERAR PLANO MANTENDO ESTRUTURA (LIMPEZA PROFUNDA NA AGENDA) ===
  const handleResetPlan = async () => {
    if (!trackId) return;
    if (!window.confirm("ATENÇÃO: Isso apagará todas as tarefas desta trilha na Agenda e zerará as datas do plano atual. A estrutura de pastas (disciplinas e assuntos) será preservada. Deseja continuar?")) return;
    setIsGenerating(true);
    setProgressMsg("Zerando plano e atualizando Agenda...");
    try {
      await database.write(async () => {
        // 1. Busca TODAS as tarefas vinculadas à trilha OU às disciplinas desta trilha (evita órfãs)
        const trackDiscs = await database.get('disciplines').query(Q.where('track_id', trackId)).fetch();
        const trackDiscIds = trackDiscs.map((d: any) => d.id);

        const tasksByTrack = await database.get('planner_tasks').query(Q.where('track_id', trackId)).fetch();
        const tasksByDisc = trackDiscIds.length > 0
          ? await database.get('planner_tasks').query(Q.where('discipline_id', Q.oneOf(trackDiscIds))).fetch()
          : [];

        const uniqueTasksMap = new Map<string, any>();
        [...tasksByTrack, ...tasksByDisc].forEach(t => uniqueTasksMap.set(t.id, t));

        for (const t of uniqueTasksMap.values()) {
          await t.markAsDeleted();
        }

        // 2. Apaga TODOS os registros de study_plans vinculados à trilha
        const plansToDel = await database.get('study_plans').query(Q.where('track_id', trackId)).fetch();
        for (const p of plansToDel) {
          await p.markAsDeleted();
        }
      });

      // 3. Limpar os estados locais e notificar Agenda/Dashboard imediatamente
      setPlanId(null);
      setIsPaused(false);
      setHasTrackTasks(false);
      setStartDate('');
      setEndDate('');
      setWeeklyPlan({ '1': [], '2': [], '3': [], '4': [], '5': [], '6': [], '0': [] });
      setRecurrenceConfig({ global: 2, globalMode: 'consecutive', exceptions: {}, exceptionModes: {} });
      setGridTasks([]);
      setStep(1);

      window.dispatchEvent(new CustomEvent('reino_planner_updated'));
      import('../database/sync').then(({ syncDatabase }) => syncDatabase().catch(() => {})).catch(() => {});

      alert("Plano zerado e Agenda atualizada com sucesso! A estrutura do seu edital foi mantida.");
    } catch (err: any) {
      alert(`Erro ao zerar plano: ${err.message}`);
    } finally {
      setIsGenerating(false);
      setProgressMsg('');
    }
  };
      

  // === CIRURGIA 5: Edições Manuais na Grade Livre (Offline) ===
  const handleUpdateTaskField = async (taskId: string, field: string, value: any) => {
    setGridTasks(prev => prev.map(t => {
      if (t.id === taskId) {
        const updated = { ...t, [field]: value };
        if (field === 'discipline_id') {
           updated.ui_parent_topic_id = ''; updated.topic_id = null;
           updated.discipline = { name: allDisciplines.find(d => d.id === value)?.name };
           updated.title = `Estudar: ${updated.discipline?.name || 'Nova Matéria'}`;
        }
        if (field === 'ui_parent_topic_id') {
           updated.topic_id = null; updated.title = `Estudar: Selecione o Assunto Final`;
        }
        if (field === 'topic_id') {
           const rootName = allTopics.find(tp => tp.id === updated.ui_parent_topic_id)?.name;
           const topicName = allTopics.find(tp => tp.id === value)?.name;
           if (topicName) updated.title = rootName ? `${rootName} ❯ ${topicName}` : topicName;
        }
        return updated;
      }
      return t;
    }));

    try {
      await database.write(async () => {
        const taskToUpdate = await database.get('planner_tasks').find(taskId);
        if (field === 'ui_parent_topic_id') {
            await taskToUpdate.update((t: any) => { t.topicId = null; t.title = 'Estudar: Selecione o Assunto Final'; });
            return;
        }
        await taskToUpdate.update((t: any) => {
          if (field === 'scheduled_date') t.scheduledDate = value;
          else if (field === 'discipline_id') {
            t.disciplineId = value; t.topicId = null; t.title = `Estudar: ${allDisciplines.find(d => d.id === value)?.name || 'Nova Matéria'}`;
          } else if (field === 'topic_id') {
            t.topicId = value;
            const rootTopicId = getRootTopicLocal(value, allTopics);
            const rootName = allTopics.find(tp => tp.id === rootTopicId)?.name;
            const topicName = allTopics.find(tp => tp.id === value)?.name || 'Assunto';
            t.title = rootName ? `${rootName} ❯ ${topicName}` : topicName;
          }
        });
      });
    } catch (err) { console.error(err); }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!window.confirm("Remover esta tarefa?")) return;
    setGridTasks(prev => prev.filter(t => t.id !== taskId));
    await database.write(async () => { const t = await database.get('planner_tasks').find(taskId); await t.markAsDeleted(); });
  };

  const handleDuplicateTask = async (task: any) => {
    try {
      const nextDay = new Date(task.scheduled_date);
      nextDay.setMinutes(nextDay.getMinutes() + nextDay.getTimezoneOffset());
      nextDay.setDate(nextDay.getDate() + 1);
      
      let newRecordId = '';
      await database.write(async () => {
        const newRecord = await database.get('planner_tasks').create((t: any) => {
          t.trackId = task.track_id; t.disciplineId = task.discipline_id; t.topicId = task.topic_id;
          t.title = task.title; t.taskType = task.task_type; t.scheduledDate = nextDay.toISOString().split('T')[0]; t.isCompleted = false;
        });
        newRecordId = newRecord.id;
      });
      
      const newGridTask = {
          id: newRecordId, track_id: task.track_id, discipline_id: task.discipline_id, topic_id: task.topic_id,
          title: task.title, task_type: task.task_type, scheduled_date: nextDay.toISOString().split('T')[0], is_completed: false,
          ui_parent_topic_id: task.topic_id ? getRootTopicLocal(task.topic_id, allTopics) : '',
          discipline: { name: allDisciplines.find(d => d.id === task.discipline_id)?.name }
      };
      setGridTasks(prev => [...prev, newGridTask].sort((a, b) => new Date(a.scheduled_date).getTime() - new Date(b.scheduled_date).getTime()));
    } catch (err: any) { alert(`Erro ao duplicar: ${err.message}`); }
  };

  const handleAddManualTask = async (prefilledDiscId: string | null = null) => {
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const discName = prefilledDiscId ? allDisciplines.find(d => d.id === prefilledDiscId)?.name : null;
      const tTitle = discName ? `Nova Tarefa de ${discName}` : 'Nova Tarefa Manual';
      
      let newRecordId = '';
      await database.write(async () => {
        const newRecord = await database.get('planner_tasks').create((t: any) => {
          t.trackId = trackId; t.disciplineId = prefilledDiscId; t.topicId = null;
          t.title = tTitle; t.taskType = 'theory'; t.scheduledDate = todayStr; t.isCompleted = false;
        });
        newRecordId = newRecord.id;
      });
      
      const newGridTask = {
          id: newRecordId, track_id: trackId, discipline_id: prefilledDiscId, topic_id: null,
          title: tTitle, task_type: 'theory', scheduled_date: todayStr, is_completed: false, ui_parent_topic_id: '',
          discipline: { name: discName }
      };
      setGridTasks(prev => [newGridTask, ...prev].sort((a, b) => new Date(a.scheduled_date).getTime() - new Date(b.scheduled_date).getTime()));
      if (prefilledDiscId) setExpandedGridDisciplines(prev => ({ ...prev, [prefilledDiscId]: true }));
    } catch (err: any) { alert(`Erro ao criar tarefa: ${err.message}`); }
  };

  // === CIRURGIA 6: Auto-Ajustar Calendário Inteligente (Postpone Offline) ===
  const handleSmartPostpone = async () => {
    if (!window.confirm("O algoritmo vai empurrar as tarefas pendentes para as próximas datas da sua grade semanal. Prosseguir?")) return;
    setIsGenerating(true); setProgressMsg("Calculando cascata...");
    try {
      const today = new Date(); today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
      const pendingTasks = gridTasks.filter(t => !t.is_completed).sort((a, b) => new Date(a.scheduled_date).getTime() - new Date(b.scheduled_date).getTime());
      const tasksToUpdate: any[] = [];
      const disciplinePointers: Record<string, Date> = {};

      const getNextValidDate = (discName: string, startDate: Date) => {
        let currentDate = new Date(startDate);
        const isDiscInPlan = Object.values(weeklyPlan).some(days => days.includes(discName));
        while (true) {
          const dayOfWeek = currentDate.getDay().toString();
          if (!isDiscInPlan || (weeklyPlan[dayOfWeek] && weeklyPlan[dayOfWeek].includes(discName))) return new Date(currentDate);
          currentDate.setDate(currentDate.getDate() + 1);
        }
      };

      for (const task of pendingTasks) {
        const discName = task.discipline?.name || 'Geral';
        let searchStartDate = new Date(Math.max(today.getTime(), new Date(task.scheduled_date).getTime()));
        if (disciplinePointers[discName] && disciplinePointers[discName] > searchStartDate) searchStartDate = disciplinePointers[discName];
        const idealDate = getNextValidDate(discName, searchStartDate);
        const idealDateStr = idealDate.toISOString().split('T')[0];

        if (idealDateStr !== task.scheduled_date) {
           tasksToUpdate.push({ id: task.id, scheduled_date: idealDateStr });
           task.scheduled_date = idealDateStr; 
        }
        idealDate.setDate(idealDate.getDate() + 1);
        disciplinePointers[discName] = idealDate;
      }
      setProgressMsg("Sincronizando...");
      await database.write(async () => {
        for (const update of tasksToUpdate) {
           const tRec = await database.get('planner_tasks').find(update.id);
           await tRec.update((r: any) => { r.scheduledDate = update.scheduled_date; });
        }
      });
      setGridTasks([...gridTasks].sort((a, b) => new Date(a.scheduled_date).getTime() - new Date(b.scheduled_date).getTime()));
    } catch (err) { alert("Erro ao reorganizar."); }
    setIsGenerating(false);
  };

  const toggleGridDiscipline = (discId: string) => {
    setExpandedGridDisciplines(prev => ({ ...prev, [discId]: !prev[discId] }));
  };

  if (!isOpen) return null;

  const baseVisibleTasks = hideCompleted ? gridTasks.filter(t => !t.is_completed) : gridTasks;

  const tasksByDiscipline = baseVisibleTasks.reduce((acc, task) => {
     const discId = task.discipline_id || 'unassigned';
     if (!acc[discId]) acc[discId] = [];
     acc[discId].push(task);
     return acc;
  }, {} as Record<string, any[]>);

  const getProcessedTasks = (tasksToProcess: any[], tableKey: string) => {
    let result = [...tasksToProcess];
    const filters = columnFilters[tableKey] || {};
    const sort = sortConfig[tableKey];

    Object.entries(filters).forEach(([field, value]) => {
      if (!value) return;
      const lowerValue = value.toLowerCase();
      result = result.filter(t => {
        if (field === 'scheduled_date') return t.scheduled_date?.includes(lowerValue);
        if (field === 'discipline_id') {
          const dName = allDisciplines.find(d => d.id === t.discipline_id)?.name || '';
          return dName.toLowerCase().includes(lowerValue);
        }
        if (field === 'ui_parent_topic_id') {
          const tpName = allTopics.find(tp => tp.id === t.ui_parent_topic_id)?.name || '';
          return tpName.toLowerCase().includes(lowerValue);
        }
        if (field === 'topic_id') {
          const tName = allTopics.find(tp => tp.id === t.topic_id)?.name || '';
          return tName.toLowerCase().includes(lowerValue);
        }
        return true;
      });
    });

    if (sort) {
      result.sort((a, b) => {
         let valA = ''; let valB = '';
         if (sort.field === 'scheduled_date') {
           valA = a.scheduled_date || ''; valB = b.scheduled_date || '';
         } else if (sort.field === 'discipline_id') {
           valA = allDisciplines.find(d => d.id === a.discipline_id)?.name || '';
           valB = allDisciplines.find(d => d.id === b.discipline_id)?.name || '';
         } else if (sort.field === 'ui_parent_topic_id') {
           valA = allTopics.find(tp => tp.id === a.ui_parent_topic_id)?.name || '';
           valB = allTopics.find(tp => tp.id === b.ui_parent_topic_id)?.name || '';
         } else if (sort.field === 'topic_id') {
           valA = allTopics.find(tp => tp.id === a.topic_id)?.name || '';
           valB = allTopics.find(tp => tp.id === b.topic_id)?.name || '';
         }
         if (valA < valB) return sort.direction === 'asc' ? -1 : 1;
         if (valA > valB) return sort.direction === 'asc' ? 1 : -1;
         return 0;
      });
    } else {
      result.sort((a,b) => new Date(a.scheduled_date).getTime() - new Date(b.scheduled_date).getTime());
    }

    return result;
  };

  const handleSort = (tableKey: string, field: string) => {
    setSortConfig(prev => {
       const current = prev[tableKey];
       if (current?.field === field) return { ...prev, [tableKey]: { field, direction: current.direction === 'asc' ? 'desc' : 'asc' } };
       return { ...prev, [tableKey]: { field, direction: 'asc' } };
    });
  };

  const renderHeaderCell = (tableKey: string, label: string, field: string, colSpan: string) => {
    const isSorted = sortConfig[tableKey]?.field === field;
    const isFiltered = !!columnFilters[tableKey]?.[field];
    const filterId = `${tableKey}-${field}`;
    const isFilterOpen = activeFilterColumn === filterId;
    const brandColor = isLight ? 'text-purple-700 bg-purple-200' : 'text-purple-300 bg-purple-500/20';

    return (
      <div className={`col-span-${colSpan} flex items-center gap-1.5 relative`}>
        <span className={`rk-tp-th-label ${isLight ? 'text-purple-700' : 'text-white'}`}>{label}</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            data-active={isSorted ? 'true' : 'false'}
            onClick={(e) => { e.stopPropagation(); handleSort(tableKey, field); }}
            className={`rk-tp-th-btn p-1 rounded transition-colors cursor-pointer ${isSorted ? brandColor : `hover:bg-hover hover:text-texto ${isLight ? 'text-purple-400' : 'text-white/60'}`}`}
            title="Ordenar Coluna"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transform ${isSorted && sortConfig[tableKey].direction === 'desc' ? '-rotate-90' : 'rotate-90'}`}><path d="m16 3-4 4-4-4"/><path d="M12 3v14"/><path d="m8 21 4-4 4 4"/><path d="M12 21V7"/></svg>
          </button>
          <button
            type="button"
            data-active={isFiltered || isFilterOpen ? 'true' : 'false'}
            onClick={(e) => { e.stopPropagation(); setActiveFilterColumn(isFilterOpen ? null : filterId); }}
            className={`rk-tp-th-btn p-1 rounded transition-colors cursor-pointer ${isFiltered || isFilterOpen ? (isLight ? 'bg-purple-200 text-purple-700' : 'bg-purple-500/30 text-purple-300') : `hover:bg-hover hover:text-texto ${isLight ? 'text-purple-400' : 'text-white/60'}`}`}
            title="Filtrar Coluna"
          >
            <Filter size={12} />
          </button>
        </div>

        {isFilterOpen && (
          <div className={`rk-tp-filter-pop absolute top-full left-0 mt-2 w-56 border rounded-xl shadow-[0_10px_50px_rgba(0,0,0,0.25)] z-50 p-3 font-normal normal-case tracking-normal text-sm transition-colors ${isLight ? 'bg-white border-borda text-texto' : 'bg-superficie border-borda text-texto'}`} onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-2.5">
              <span className="text-xs font-black text-texto">Filtrar {label}</span>
              <button type="button" onClick={() => setActiveFilterColumn(null)} className="text-opaco hover:text-texto transition-colors cursor-pointer"><X size={14}/></button>
            </div>
            <input
              type="text"
              placeholder="Digite aqui..."
              value={columnFilters[tableKey]?.[field] || ''}
              onChange={(e) => setColumnFilters(prev => ({ ...prev, [tableKey]: { ...(prev[tableKey] || {}), [field]: e.target.value } }))}
              className={`rk-gm-input w-full border rounded-lg p-2 text-texto text-xs focus:outline-none transition-all ${isLight ? 'bg-white border-borda focus:border-purple-500 shadow-sm' : 'bg-fundo border-borda focus:border-purple-400'}`}
              autoFocus
            />
            <div className="flex justify-end mt-2.5">
              <button type="button" onClick={() => { setColumnFilters(prev => ({ ...prev, [tableKey]: { ...(prev[tableKey] || {}), [field]: '' } })); setActiveFilterColumn(null); }} className="text-[10px] uppercase font-black tracking-widest text-opaco hover:text-texto transition-colors cursor-pointer">Limpar</button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const GridHeader = ({ tableKey }: { tableKey: string }) => (
    <div className={`rk-tp-table-head grid grid-cols-12 min-w-[800px] md:min-w-0 gap-2 p-3 font-bold text-[10px] md:text-[11px] uppercase tracking-wider border-b shrink-0 items-center relative z-20 transition-colors ${isLight ? 'bg-purple-50 border-purple-200/60' : 'bg-purple-500/10 border-purple-500/20 text-white'}`}>
      {renderHeaderCell(tableKey, 'Data', 'scheduled_date', '2')}
      {renderHeaderCell(tableKey, 'Disciplina', 'discipline_id', '2')}
      {renderHeaderCell(tableKey, 'Tópico Principal', 'ui_parent_topic_id', '3')}
      {renderHeaderCell(tableKey, 'Assunto Final', 'topic_id', '4')}
      <div className={`rk-tp-th-label col-span-1 text-center ${isLight ? 'text-purple-700' : 'text-white'}`}>Ações</div>
    </div>
  );

  const renderTaskRow = (task: any) => {
    const inputClass = `rk-tp-cell-input w-full border rounded-lg px-2 py-1.5 text-texto text-[11px] md:text-xs focus:outline-none cursor-pointer truncate transition-all ${isLight ? 'bg-white border-borda hover:border-borda-forte focus:border-purple-500 shadow-sm' : 'bg-superficie border-borda focus:border-purple-400'}`;

    return (
      <div key={task.id} className={`rk-tp-row grid grid-cols-12 min-w-[800px] md:min-w-0 gap-2 p-3 items-center border-b border-borda transition-colors text-sm ${task.is_completed ? (isLight ? 'bg-fundo/60 opacity-60' : 'bg-hover opacity-60') : (isLight ? 'hover:bg-sky-50/50' : 'hover:bg-hover')}`}>
        <div className="col-span-2">
          <input type="date" value={task.scheduled_date} onChange={(e) => handleUpdateTaskField(task.id, 'scheduled_date', e.target.value)} disabled={task.is_completed} className={inputClass} />
        </div>
        <div className="col-span-2">
          <select value={task.discipline_id || ''} onChange={(e) => handleUpdateTaskField(task.id, 'discipline_id', e.target.value)} disabled={task.is_completed} className={inputClass}>
            <option value="">Selecione...</option>
            {allDisciplines.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div className="col-span-3">
          <select value={task.ui_parent_topic_id || ''} onChange={(e) => handleUpdateTaskField(task.id, 'ui_parent_topic_id', e.target.value)} disabled={task.is_completed || !task.discipline_id} className={inputClass}>
            <option value="">{task.discipline_id ? 'Selecione o Tópico...' : '---'}</option>
            {allTopics.filter(tp => tp.discipline_id === task.discipline_id && tp.parent_id === null).map(tp => <option key={tp.id} value={tp.id} title={tp.name}>{tp.name}</option>)}
          </select>
        </div>
        <div className="col-span-4">
          <select value={task.topic_id || ''} onChange={(e) => handleUpdateTaskField(task.id, 'topic_id', e.target.value)} disabled={task.is_completed || !task.ui_parent_topic_id} className={inputClass}>
            <option value="">{task.ui_parent_topic_id ? 'Selecione o Assunto...' : '---'}</option>
            {allTopics.filter(tp => tp.discipline_id === task.discipline_id && isLeafLocal(tp.id, allTopics) && isDescendantOrSelfLocal(tp.id, task.ui_parent_topic_id, allTopics)).map(tp => <option key={tp.id} value={tp.id} title={tp.name}>{tp.name}</option>)}
          </select>
        </div>

        <div className="col-span-1 flex justify-center gap-1.5">
          <button type="button" onClick={() => handleDuplicateTask(task)} disabled={task.is_completed} className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 text-opaco ${isLight ? 'hover:text-sky-600 hover:bg-sky-100 bg-sky-50 md:bg-transparent' : 'hover:text-[#00a8e1] hover:bg-[#00a8e1]/10 bg-[#00a8e1]/10 md:bg-transparent'}`} title="Duplicar">
            <BookOpen size={14} />
          </button>
          <button type="button" onClick={() => handleDeleteTask(task.id)} className={`p-1.5 text-opaco rounded-lg transition-colors cursor-pointer ${isLight ? 'hover:text-red-600 hover:bg-red-100 bg-red-50 md:bg-transparent' : 'hover:text-red-500 hover:bg-red-500/10 bg-red-500/10 md:bg-transparent'}`} title="Remover">
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[9999] flex justify-center items-end md:items-center">
      <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileSelect} accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv" />
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm animate-in fade-in duration-300" onClick={handleSafeClose} />

      <div className="rk-modal-shell rk-gm-shell rk-tp-modal relative w-full h-[100dvh] md:h-[90vh] md:max-w-[1100px] bg-superficie shadow-[0_20px_60px_rgba(0,0,0,0.4)] md:border border-borda rounded-none md:rounded-3xl flex flex-col animate-in slide-in-from-bottom md:slide-in-from-bottom-0 md:zoom-in-95 duration-300 overflow-hidden transition-colors">

        {/* HEADER */}
        <div className={`rk-modal-header rk-gm-header shrink-0 px-5 py-4 md:px-8 md:py-5 flex items-center justify-between gap-3 transition-colors border-b ${isLight ? 'bg-gradient-to-r from-sky-100/80 to-transparent border-sky-200/60' : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent border-borda'}`}>
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`rk-gm-header-icon w-10 h-10 md:w-11 md:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors border ${isLight ? 'bg-white text-sky-600 border-borda shadow-sm' : 'bg-[#00a8e1]/10 text-[#00a8e1] border-[#00a8e1]/20'}`}>
              <CalendarDays size={22} />
            </div>
            <div className="min-w-0">
              <h2 className="rk-gm-header-title text-lg md:text-2xl font-black text-texto truncate transition-colors">
                Central do Cronograma
              </h2>
              <p className="rk-gm-header-sub text-opaco text-xs md:text-sm font-medium truncate transition-colors hidden md:block">
                Planejamento e estruturação da sua trilha
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSafeClose}
            className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl bg-hover hover:bg-borda text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </div>

        {/* FAIXA DE ABAS SEPARADA (LEGÍVEL EM TODOS OS TEMAS + SEM SCROLLBAR NO MOBILE) */}
        <div className="rk-gm-tabs-bar rk-hide-scroll px-5 md:px-8 py-2.5 border-b border-borda flex items-center gap-2 overflow-x-auto touch-pan-x shrink-0">
          <button
            type="button"
            data-active={activeTab === 'config' ? 'true' : 'false'}
            onClick={() => setActiveTab('config')}
            className={`rk-gm-tab px-4 py-2 rounded-xl text-xs md:text-sm font-black whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-2 border ${
              activeTab === 'config'
                ? isLight
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                  : 'bg-[#00a8e1] text-white border-[#00a8e1] shadow-sm'
                : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            <Settings size={15} /> Parâmetros da Trilha
          </button>
          <button
            type="button"
            data-active={activeTab === 'grid' ? 'true' : 'false'}
            onClick={() => setActiveTab('grid')}
            className={`rk-gm-tab px-4 py-2 rounded-xl text-xs md:text-sm font-black whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-2 border ${
              activeTab === 'grid'
                ? isLight
                  ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                  : 'bg-purple-500 text-white border-purple-500 shadow-sm'
                : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            <ListTodo size={15} /> Grade de Tarefas (Modo Livre)
          </button>
        </div>

        {/* BODY */}
        <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-5 md:p-8 bg-superficie transition-colors">
          {!isLoadingPlan && isPaused && (
            <div className={`rk-tp-pause-banner mb-6 p-4 md:px-5 rounded-2xl border border-l-[3px] flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 animate-in fade-in shadow-sm transition-colors ${isLight ? 'bg-fundo border-borda border-l-sky-600' : 'bg-fundo border-borda border-l-[#00a8e1]'}`}>
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className={`rk-tp-pause-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${isLight ? 'bg-white border-borda text-sky-600 shadow-sm' : 'bg-[#00a8e1]/10 border-[#00a8e1]/20 text-[#00a8e1]'}`}>
                  <Pause size={16} />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-texto leading-tight">Cronograma em pausa</h4>
                  <p className="text-xs text-opaco mt-0.5 leading-relaxed">As tarefas pendentes estão ocultas na Agenda até você retomar.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleTogglePausePlan}
                disabled={isGenerating}
                className={`rk-gm-btn-primary w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-all shadow-sm disabled:opacity-50 ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}
              >
                {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} className="fill-current" />}
                Retomar Plano
              </button>
            </div>
          )}

          {isLoadingPlan ? (
            <div className={`flex flex-col items-center justify-center h-full transition-colors ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
              <Loader2 size={32} className="animate-spin mb-4" />
              <span className="font-bold text-texto">Sincronizando...</span>
            </div>
          ) : activeTab === 'config' ? (
            <>
              {/* STEP 1: PRAZO DO PROJETO */}
              {step === 1 && (
                <div className="flex flex-col gap-5 md:gap-6 animate-in fade-in max-w-2xl mx-auto">
                  <div className="flex items-center gap-3">
                    <div className={`rk-tp-step-badge w-8 h-8 rounded-xl flex items-center justify-center font-black text-white shadow-md shrink-0 transition-colors ${isLight ? 'bg-sky-600' : 'bg-[#00a8e1]'}`}>1</div>
                    <h3 className="text-lg md:text-xl font-black text-texto transition-colors">Prazo do Projeto</h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rk-tp-card p-4 rounded-2xl border bg-fundo border-borda transition-colors">
                      <label className="rk-st-kicker block text-xs md:text-sm font-bold text-opaco mb-2 uppercase tracking-wider transition-colors">Início</label>
                      <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={`rk-gm-input w-full text-texto border rounded-xl px-4 py-3 text-sm outline-none transition-all ${isLight ? 'bg-white border-borda focus:border-sky-500 shadow-sm' : 'bg-superficie border-borda focus:border-[#00a8e1]'}`} />
                    </div>
                    <div className="rk-tp-card p-4 rounded-2xl border bg-fundo border-borda transition-colors">
                      <label className="rk-st-kicker block text-xs md:text-sm font-bold text-opaco mb-2 uppercase tracking-wider transition-colors">Término</label>
                      <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={`rk-gm-input w-full text-texto border rounded-xl px-4 py-3 text-sm outline-none transition-all ${isLight ? 'bg-white border-borda focus:border-sky-500 shadow-sm' : 'bg-superficie border-borda focus:border-[#00a8e1]'}`} />
                    </div>
                  </div>

                  {(planId || hasTrackTasks || gridTasks.length > 0) && (
                    <div className="rk-tp-card p-4 md:px-5 rounded-2xl border border-borda bg-fundo flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors">
                      <div className="flex flex-col gap-0.5">
                        <span className="rk-st-kicker text-[11px] font-bold uppercase tracking-wider text-opaco">Gerenciar Cronograma</span>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${isPaused ? 'bg-opaco' : (isLight ? 'bg-sky-600' : 'bg-[#00a8e1]')}`} />
                          <span className="text-xs md:text-sm font-bold text-texto">
                            {isPaused ? 'Plano pausado' : planId ? 'Plano ativo na Agenda' : 'Tarefas pendentes na Agenda'}
                          </span>
                        </div>
                      </div>

                      <div className={`grid gap-2 w-full sm:w-auto sm:flex sm:items-center ${planId && !isPaused ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        {planId && !isPaused && (
                          <button
                            type="button"
                            onClick={handleTogglePausePlan}
                            disabled={isGenerating}
                            className={`rk-gm-btn-ghost flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 ${isLight ? 'bg-white border-borda text-texto hover:border-sky-400 hover:text-sky-600 shadow-sm' : 'bg-superficie border-borda text-texto hover:border-[#00a8e1]/50 hover:text-[#00a8e1]'}`}
                          >
                            {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Pause size={14} />}
                            Pausar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleResetPlan}
                          disabled={isGenerating}
                          className={`rk-st-btn-danger-outline flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 ${isLight ? 'bg-white border-borda text-opaco hover:text-red-600 hover:border-red-200 hover:bg-red-50/70 shadow-sm' : 'bg-superficie border-borda text-opaco hover:text-red-400 hover:border-red-500/30 hover:bg-red-500/10'}`}
                        >
                          {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                          Zerar Plano
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: ESTRUTURA DO EDITAL */}
              {step === 2 && (
                <div className="flex flex-col gap-5 animate-in fade-in h-full">
                  <div className="flex flex-col md:flex-row items-start md:items-center justify-between shrink-0 gap-3">
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className={`rk-tp-step-badge w-8 h-8 rounded-xl flex items-center justify-center font-black text-white shadow-md shrink-0 transition-colors ${isLight ? 'bg-purple-600' : 'bg-purple-500'}`}>2</div>
                      <h3 className="text-lg md:text-xl font-black text-texto transition-colors">Estrutura do Edital</h3>
                    </div>

                    <div className="flex items-center gap-2 w-full md:w-auto justify-start md:justify-end">
                      <button type="button" onClick={() => setIsPromptBuilderOpen(true)} className={`rk-gm-btn-accent flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[10px] md:text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm ${isLight ? 'bg-purple-100 text-purple-700 hover:bg-purple-200 border border-purple-200' : 'bg-purple-500/20 text-purple-400 hover:bg-purple-500/30 border border-purple-500/30'}`}>
                        <Wand2 size={14}/> <span className="hidden md:inline">Estúdio de Prompts</span><span className="md:hidden">IA Edital</span>
                      </button>
                      <button type="button" onClick={handleManualSync} disabled={isGenerating} className={`rk-gm-btn-ghost flex items-center gap-1.5 px-3.5 py-2 border rounded-xl text-[10px] md:text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 shadow-sm ${isLight ? 'bg-white border-borda hover:bg-black/5 text-opaco hover:text-texto' : 'bg-hover border-borda text-opaco hover:text-texto'}`}>
                        {isGenerating ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14}/>} <span className="hidden md:inline">Sincronizar Banco</span><span className="md:hidden">Sincronizar</span>
                      </button>
                    </div>
                  </div>

                  <div className="rk-tp-card flex-1 p-4 rounded-2xl border bg-fundo border-borda flex flex-col gap-3 transition-colors overflow-hidden min-h-[260px]">
                    <textarea value={rawStructure} onChange={(e) => setRawStructure(e.target.value)} placeholder="Cole seu edital aqui com recuos precisos..." className={`rk-gm-input rk-gm-scroll w-full h-full flex-1 text-texto border rounded-xl p-4 outline-none font-mono text-sm resize-none transition-all ${isLight ? 'bg-white border-borda focus:border-purple-500 shadow-sm' : 'bg-superficie border-borda focus:border-purple-400 shadow-sm'}`} />
                  </div>
                </div>
              )}

              {/* STEP 3: O CICLO DE ESTUDOS */}
              {step === 3 && (
                <div className="flex flex-col gap-5 animate-in fade-in h-full">
                  <div className="flex items-center gap-3 shrink-0">
                    <div className={`rk-tp-step-badge w-8 h-8 rounded-xl flex items-center justify-center font-black text-white shadow-md transition-colors ${isLight ? 'bg-emerald-600' : 'bg-emerald-500'}`}>3</div>
                    <h3 className="text-lg md:text-xl font-black text-texto transition-colors">O Ciclo de Estudos</h3>
                  </div>

                  <div className="rk-gm-scroll flex-1 overflow-y-auto md:pr-1 pb-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {WEEK_DAYS.map(day => (
                        <div key={day.id} className={`rk-tp-day-card rounded-2xl border overflow-hidden flex flex-col transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-fundo border-borda'}`}>
                          <div className="rk-tp-day-header p-3 border-b font-black text-center tracking-wider uppercase text-xs md:text-sm transition-colors bg-[#009966] text-white border-[#009966]">{day.name}</div>
                          <div className="rk-gm-scroll p-3 flex flex-col gap-2 flex-1 max-h-[250px] overflow-y-auto">
                            {extractedDisciplines.map(disc => {
                              const dayList = weeklyPlan[day.id] || [];
                              const isSelected = dayList.includes(disc);
                              return (
                                <button
                                  key={`${day.id}-${disc}`}
                                  type="button"
                                  data-selected={isSelected ? 'true' : 'false'}
                                  onClick={() => toggleDisciplineDay(day.id, disc)}
                                  className={`rk-tp-disc-btn text-left p-2.5 rounded-xl text-xs font-bold transition-all border flex items-center justify-between group shadow-sm cursor-pointer ${
                                    isSelected
                                      ? isLight
                                        ? 'bg-[#009966]/10 border-[#009966]/40 text-[#007a52] shadow-sm'
                                        : 'bg-[#009966]/20 border-[#009966]/50 text-white'
                                      : isLight
                                      ? 'bg-fundo border-borda text-opaco hover:border-borda-forte'
                                      : 'bg-superficie border-borda text-opaco hover:border-borda-forte'
                                  }`}
                                >
                                  <span className="truncate pr-2">{disc}</span>
                                  <div data-selected={isSelected ? 'true' : 'false'} className={`rk-tp-disc-check w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${isSelected ? 'bg-[#009966] border-[#009966] text-white' : 'border-borda-forte'}`}>
                                    {isSelected && <CheckCircle2 size={12}/>}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* MENU DE RECORRÊNCIA AVANÇADA */}
                    <div className={`rk-tp-card mt-6 p-4 md:p-5 border rounded-2xl transition-colors shadow-sm ${isLight ? 'bg-fundo border-borda' : 'bg-superficie border-white/5'}`}>
                      <div className="flex items-center justify-between cursor-pointer" onClick={() => setIsRecurrenceMenuOpen(!isRecurrenceMenuOpen)}>
                        <div className="flex items-center gap-2">
                          <Repeat size={18} className={`rk-st-accent-icon ${isLight ? 'text-purple-600' : 'text-purple-400'}`}/>
                          <h4 className="font-bold text-xs md:text-sm text-texto">Avançado: Frequência de Assuntos</h4>
                        </div>
                        {isRecurrenceMenuOpen ? <ChevronDown size={18} className="text-opaco rotate-180 transition-transform"/> : <ChevronDown size={18} className="text-opaco transition-transform"/>}
                      </div>

                      {isRecurrenceMenuOpen && (
                        <div className="flex flex-col gap-4 animate-in fade-in zoom-in-95 pt-5">
                          <div className={`rk-tp-exc-row flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-xl border transition-colors ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-fundo border-borda'}`}>
                            <div>
                              <span className="text-xs font-bold block text-texto">Repetição Global (Meta)</span>
                              <span className="text-[10px] text-opaco block max-w-sm mt-0.5">Defina quantas vezes e como o assunto deve ser repetido.</span>
                            </div>
                            <div className="flex flex-col md:items-end gap-2 mt-2 md:mt-0">
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={() => setRecurrenceConfig(p => ({ ...p, global: Math.max(1, p.global - 1) }))} className="rk-tp-stepper-btn w-8 h-8 flex justify-center items-center border border-borda rounded-lg hover:bg-hover text-texto font-black transition-colors cursor-pointer">-</button>
                                <span className="font-black w-8 text-center text-sm tabular-nums">{recurrenceConfig.global}x</span>
                                <button type="button" onClick={() => setRecurrenceConfig(p => ({ ...p, global: Math.min(10, p.global + 1) }))} className="rk-tp-stepper-btn w-8 h-8 flex justify-center items-center border border-borda rounded-lg hover:bg-hover text-texto font-black transition-colors cursor-pointer">+</button>
                              </div>
                              <select value={recurrenceConfig.globalMode} onChange={(e) => setRecurrenceConfig(p => ({ ...p, globalMode: e.target.value as any }))} className={`rk-gm-input text-[10px] uppercase font-bold p-1.5 rounded-lg outline-none border cursor-pointer w-full md:w-auto ${isLight ? 'bg-fundo border-borda' : 'bg-superficie border-white/10'}`}>
                                <option value="consecutive">Consecutivo (A,A,B,B)</option>
                                <option value="interleaved">Alternado (A,B...A,B)</option>
                              </select>
                            </div>
                          </div>

                          <div className="flex flex-col gap-2 mt-2">
                            <span className="rk-st-kicker text-[10px] font-bold uppercase tracking-wider text-opaco pl-1 mb-1">Exceções por Matéria</span>
                            {extractedDisciplines.map(disc => {
                              const currentVal = recurrenceConfig.exceptions[disc] !== undefined ? recurrenceConfig.exceptions[disc] : recurrenceConfig.global;
                              const currentMode = recurrenceConfig.exceptionModes?.[disc] || recurrenceConfig.globalMode;
                              const isCustom = recurrenceConfig.exceptions[disc] !== undefined || recurrenceConfig.exceptionModes?.[disc] !== undefined;
                              return (
                                <div key={disc} data-custom={isCustom ? 'true' : 'false'} className={`rk-tp-exc-row flex flex-col md:flex-row md:items-center justify-between p-3 md:p-3.5 rounded-xl border transition-colors gap-3 ${isCustom ? (isLight ? 'bg-purple-50 border-purple-200' : 'bg-purple-500/10 border-purple-500/30') : (isLight ? 'bg-white border-borda' : 'bg-superficie border-borda hover:border-borda-forte')}`}>
                                  <span className="text-[11px] md:text-xs font-bold truncate pr-4 text-texto flex-1">{disc}</span>
                                  <div className="flex items-center gap-2 shrink-0 justify-between w-full md:w-auto">
                                    <select value={currentMode} onChange={(e) => setRecurrenceConfig(p => ({ ...p, exceptionModes: { ...(p.exceptionModes || {}), [disc]: e.target.value as any } }))} className={`rk-gm-input text-[9px] uppercase font-bold p-1.5 rounded-lg outline-none border cursor-pointer flex-1 md:flex-none ${isLight ? 'bg-white border-borda' : 'bg-fundo border-white/10'}`}>
                                      <option value="consecutive">A,A,B,B</option>
                                      <option value="interleaved">A,B,A,B</option>
                                    </select>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button type="button" onClick={() => setRecurrenceConfig(p => ({ ...p, exceptions: { ...p.exceptions, [disc]: Math.max(1, currentVal - 1) } }))} className="rk-tp-stepper-btn w-7 h-7 flex items-center justify-center border border-borda rounded-md hover:bg-hover text-texto font-black transition-colors cursor-pointer">-</button>
                                      <span className="font-bold w-6 text-center text-xs tabular-nums">{currentVal}x</span>
                                      <button type="button" onClick={() => setRecurrenceConfig(p => ({ ...p, exceptions: { ...p.exceptions, [disc]: Math.min(10, currentVal + 1) } }))} className="rk-tp-stepper-btn w-7 h-7 flex items-center justify-center border border-borda rounded-md hover:bg-hover text-texto font-black transition-colors cursor-pointer">+</button>
                                      <button type="button" onClick={() => {
                                        const newExc = { ...recurrenceConfig.exceptions }; delete newExc[disc];
                                        const newModes = { ...(recurrenceConfig.exceptionModes || {}) }; delete newModes[disc];
                                        setRecurrenceConfig(p => ({ ...p, exceptions: newExc, exceptionModes: newModes }));
                                      }} className={`w-7 h-7 flex items-center justify-center ml-1 rounded-md transition-colors cursor-pointer ${isCustom ? 'text-red-500 hover:bg-red-500/10' : 'text-opaco opacity-30 cursor-not-allowed'}`} title="Remover Exceção" disabled={!isCustom}><RotateCcw size={12}/></button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ABA 2: GRADE DE TAREFAS (MODO LIVRE) */
            <div className="flex flex-col h-full animate-in fade-in">
              <div className={`rk-tp-toolbar flex flex-col md:flex-row items-center justify-between gap-3 md:gap-4 mb-4 p-4 rounded-2xl border transition-colors ${isLight ? 'bg-white shadow-sm border-borda' : 'bg-fundo border-borda'}`}>
                <div className="flex items-center gap-2.5 w-full md:w-auto">
                  <button type="button" onClick={() => handleAddManualTask(null)} className={`rk-gm-btn-primary flex-1 md:flex-none justify-center flex items-center gap-2 px-4 py-2 border rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer shadow-sm ${isLight ? 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100' : 'bg-purple-600/20 text-purple-400 border-purple-500/30 hover:bg-purple-600/30'}`}>
                    <Plus size={16}/> Adicionar
                  </button>
                  <button type="button" onClick={handleSmartPostpone} disabled={isGenerating} className={`rk-gm-btn-ghost flex-1 md:flex-none justify-center flex items-center gap-2 px-4 py-2 border rounded-xl text-xs md:text-sm font-bold transition-all cursor-pointer shadow-sm disabled:opacity-50 ${isLight ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100' : 'bg-[#00a8e1]/10 text-[#00a8e1] border-[#00a8e1]/30 hover:bg-[#00a8e1]/20'}`}>
                    {isGenerating ? <Loader2 size={16} className="animate-spin"/> : <RefreshCw size={16}/>} Auto-Ajustar
                  </button>
                </div>

                <div className="flex items-center gap-2.5 w-full md:w-auto justify-between md:justify-end">
                  <div className="rk-sc-seg-wrap flex bg-superficie border border-borda p-1 rounded-xl gap-1 shadow-sm transition-colors">
                    <button
                      type="button"
                      data-active={viewMode === 'date' ? 'true' : 'false'}
                      data-tone="sky"
                      onClick={() => setViewMode('date')}
                      className={`rk-sc-seg-btn flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${viewMode === 'date' ? (isLight ? 'bg-sky-600 text-white shadow-md' : 'bg-[#00a8e1] text-white shadow-md') : 'text-opaco hover:text-texto'}`}
                    >
                      <List size={14} /> Data
                    </button>
                    <button
                      type="button"
                      data-active={viewMode === 'discipline' ? 'true' : 'false'}
                      data-tone="purple"
                      onClick={() => setViewMode('discipline')}
                      className={`rk-sc-seg-btn flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${viewMode === 'discipline' ? (isLight ? 'bg-purple-600 text-white shadow-md' : 'bg-purple-500 text-white shadow-md') : 'text-opaco hover:text-texto'}`}
                    >
                      <FolderTree size={14} /> Pastas
                    </button>
                  </div>
                  <button
                    type="button"
                    data-active={hideCompleted ? 'true' : 'false'}
                    onClick={() => setHideCompleted(!hideCompleted)}
                    className={`rk-tp-filter-btn flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${hideCompleted ? 'bg-hover text-texto border-borda-forte shadow-sm' : 'bg-transparent text-opaco border-transparent hover:bg-hover'}`}
                  >
                    <Filter size={14}/> {hideCompleted ? 'Pendentes' : 'Todas'}
                  </button>
                </div>
              </div>

              {isLoadingGrid ? (
                <div className={`flex flex-col items-center justify-center flex-1 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-400'}`}>
                  <Loader2 size={32} className="animate-spin mb-4" />
                  <span className="font-bold text-texto">Sincronizando tarefas...</span>
                </div>
              ) : (
                <div className="rk-gm-scroll flex-1 overflow-y-auto relative">
                  <div className="rk-tp-hint-pill flex md:hidden items-center justify-center gap-2 mb-3 text-opaco text-[10px] uppercase font-bold tracking-widest bg-hover px-3 py-2 rounded-xl border border-borda w-max mx-auto shadow-sm">
                    <ArrowRightLeft size={12}/> Deslize a tabela para os lados
                  </div>

                  {viewMode === 'date' && (
                    <div className={`rk-tp-table-wrap rounded-2xl border flex flex-col pb-0 md:pb-4 transition-colors overflow-hidden ${isLight ? 'bg-white border-borda shadow-sm' : 'bg-fundo border-borda'}`}>
                      <div className="rk-hide-scroll md:rk-gm-scroll w-full overflow-x-auto">
                        <div className="min-w-[800px] md:min-w-0 flex flex-col">
                          <GridHeader tableKey="all" />
                          <div className="flex flex-col bg-superficie transition-colors">
                            {getProcessedTasks(baseVisibleTasks, 'all').length > 0 ? (
                              getProcessedTasks(baseVisibleTasks, 'all').map(renderTaskRow)
                            ) : (
                              <div className="p-8 text-center text-opaco font-medium text-sm transition-colors">Nenhuma tarefa encontrada neste filtro.</div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {viewMode === 'discipline' && (
                    <div className="flex flex-col gap-4 pb-20">
                      {Object.entries(tasksByDiscipline).map(([discId, tasks]) => {
                        const discName = discId === 'unassigned' ? 'Sem Disciplina' : allDisciplines.find(d => d.id === discId)?.name || 'Desconhecida';
                        const isExpanded = expandedGridDisciplines[discId];
                        const processedDiscTasks = getProcessedTasks(tasks as any[], discId);

                        return (
                          <div key={discId} className={`rk-tp-acc-card rounded-2xl border overflow-hidden transition-all shadow-md hover:shadow-lg ${isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'}`}>
                            <button type="button" onClick={() => toggleGridDiscipline(discId)} className={`rk-tp-acc-btn w-full flex items-center justify-between p-4 transition-all cursor-pointer ${isLight ? 'bg-gradient-to-r from-purple-100/50 to-transparent hover:from-purple-100' : 'bg-gradient-to-r from-purple-500/10 to-transparent hover:from-purple-500/20'}`}>
                              <div className="flex items-center gap-3 min-w-0">
                                {isExpanded ? <ChevronDown size={18} className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} /> : <ChevronRight size={18} className="text-opaco shrink-0" />}
                                <span className={`font-black uppercase tracking-wider text-sm truncate transition-colors ${isExpanded ? (isLight ? 'text-sky-700' : 'text-[#00a8e1]') : 'text-texto'}`}>{discName}</span>
                              </div>
                              <span className="rk-tp-acc-badge text-xs font-bold text-opaco bg-hover px-3 py-1 rounded-lg border border-borda shrink-0 transition-colors">{(tasks as any)?.length || 0} Tarefas</span>
                            </button>

                            {isExpanded && (
                              <div className="border-t border-borda bg-fundo/50 transition-colors">
                                <div className="rk-hide-scroll md:rk-gm-scroll w-full overflow-x-auto">
                                  <div className="min-w-[800px] md:min-w-0 flex flex-col">
                                    <GridHeader tableKey={discId} />
                                    <div className="flex flex-col bg-superficie transition-colors">
                                      {processedDiscTasks.length > 0 ? (
                                        processedDiscTasks.map(renderTaskRow)
                                      ) : (
                                        <div className="p-8 text-center text-opaco font-medium text-sm transition-colors">Nenhuma tarefa encontrada neste filtro.</div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                {discId !== 'unassigned' && (
                                  <div className={`p-3 border-t border-borda flex justify-center transition-colors ${isLight ? 'bg-black/5' : 'bg-hover'}`}>
                                    <button type="button" onClick={() => handleAddManualTask(discId)} className={`rk-gm-mini-chip flex items-center gap-2 px-4 py-2 border rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm ${isLight ? 'bg-purple-50 text-purple-700 hover:bg-purple-100 border-purple-200' : 'bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 border-purple-500/30'}`}>
                                      <Plus size={14} /> Adicionar Nova Linha em {discName}
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* FOOTER CONTROLS (SÓ APARECE NA ABA CONFIG) */}
        {activeTab === 'config' && !isLoadingPlan && (
          <div className="rk-modal-footer rk-gm-footer p-4 md:p-5 bg-fundo border-t border-borda flex justify-between items-center shrink-0 transition-colors gap-4">
            <div className="flex gap-1.5 md:gap-2 shrink-0">
              {[1, 2, 3].map(s => (
                <div key={s} data-active={step >= s ? 'true' : 'false'} className={`rk-tp-step-bar w-6 h-1.5 md:w-12 rounded-full transition-colors ${step >= s ? (isLight ? 'bg-sky-500' : 'bg-[#00a8e1]') : 'bg-borda-forte'}`} />
              ))}
            </div>
            <div className="flex gap-2 md:gap-3 shrink-0">
              {step > 1 && <button type="button" onClick={() => setStep(s => s - 1)} disabled={isGenerating} className="rk-gm-btn-ghost px-4 py-2.5 md:px-6 rounded-xl font-bold text-xs md:text-sm text-opaco hover:text-texto hover:bg-hover transition-all cursor-pointer disabled:opacity-50 border border-transparent hover:border-borda shadow-sm">Voltar</button>}
              {step === 1 && <button type="button" onClick={() => setStep(2)} className={`rk-btn-primary rk-gm-btn-primary px-5 py-2.5 md:px-8 rounded-xl font-bold text-xs md:text-sm flex items-center gap-1.5 transition-all cursor-pointer text-white shadow-sm hover:shadow-md ${isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}>Próximo <ChevronRight size={16} /></button>}
              {step === 2 && <button type="button" onClick={handlePrepareStep3} className={`rk-btn-primary rk-gm-btn-primary px-5 py-2.5 md:px-8 rounded-xl font-bold text-xs md:text-sm flex items-center gap-1.5 transition-all cursor-pointer text-white shadow-sm hover:shadow-md ${isLight ? 'bg-purple-600 hover:bg-purple-700' : 'bg-purple-500 hover:bg-purple-400'}`}>Ajustar Grade <CalendarDays size={14} /></button>}
              {step === 3 && <button type="button" onClick={handleGeneratePlan} disabled={isGenerating} className={`rk-btn-primary rk-gm-btn-primary px-5 py-2.5 md:px-8 rounded-xl font-bold text-xs md:text-sm flex items-center gap-1.5 transition-all cursor-pointer text-white shadow-sm hover:shadow-md disabled:opacity-50 ${isLight ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-500 hover:bg-emerald-400'}`}>{isGenerating ? <><Loader2 size={14} className="animate-spin"/> {progressMsg}</> : <><Play size={14} className="fill-current"/> <span className="hidden md:inline">Salvar e Atualizar Calendário</span><span className="md:hidden">Salvar Grade</span></>}</button>}
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* SUB-MODAL: ESTRUTURADOR DE EDITAL (IA)                         */}
        {/* ============================================================== */}
        {isPromptBuilderOpen && (
          <div className="absolute inset-0 z-[10000] flex justify-center items-end md:items-center overflow-hidden">
            <div className="absolute inset-0 bg-black/65 backdrop-blur-sm transition-opacity animate-in fade-in" onClick={() => setIsPromptBuilderOpen(false)} />

            <div className={`rk-modal-shell rk-gm-shell w-full md:max-w-[1100px] h-[92dvh] md:h-[90vh] bg-superficie md:rounded-3xl shadow-[0_20px_60px_rgba(0,0,0,0.5)] relative z-10 flex flex-col overflow-hidden animate-in max-md:slide-in-from-bottom md:zoom-in-95 duration-300 transition-colors max-md:rounded-t-[2rem] border-t md:border border-borda ${isLight ? 'bg-white' : 'bg-[#19222c]'}`}>

              <div className="rk-modal-header rk-gm-header p-4 md:p-5 border-b border-borda flex justify-between items-center gap-3 transition-colors shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="rk-gm-header-icon w-9 h-9 md:w-10 md:h-10 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                    <Wand2 size={19} />
                  </div>
                  <h3 className="rk-gm-header-title text-base md:text-xl font-black text-texto truncate">
                    Estruturador de Edital
                  </h3>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <select value={selectedProvider} onChange={(e) => setSelectedProvider(e.target.value as any)} className="rk-tp-header-select hidden md:block bg-fundo border border-borda rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none cursor-pointer text-texto">
                    <option value="gemini">Gemini Flash (Padrão)</option>
                    <option value="gemini_lite">Gemini Flash Lite (Rápido)</option>
                    <option value="openai">ChatGPT (OpenAI)</option>
                    <option value="groq">DeepSeek / Llama (Groq)</option>
                  </select>
                  <button type="button" onClick={() => setIsPromptBuilderOpen(false)} className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl text-opaco hover:text-texto bg-hover flex items-center justify-center transition-all cursor-pointer shrink-0"><X size={18}/></button>
                </div>
              </div>

              <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-4 md:p-8">
                <div className="flex flex-col md:grid md:grid-cols-2 gap-6 md:gap-10 h-full">

                  {/* COLUNA ESQUERDA: PARÂMETROS */}
                  <div className="flex flex-col gap-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="flex flex-col gap-2">
                        <label className="rk-st-kicker text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider pl-1">Concurso / Banca</label>
                        <input type="text" value={pbConcurso} onChange={(e) => setPbConcurso(e.target.value)} placeholder="Ex: Polícia Federal" className={`rk-gm-input w-full bg-fundo border border-borda rounded-xl p-3 text-texto text-xs md:text-sm focus:outline-none transition-colors ${isLight ? 'focus:border-sky-500 shadow-sm' : 'focus:border-[#00a8e1]'}`} />
                      </div>
                      <div className="flex flex-col gap-2">
                        <label className="rk-st-kicker text-[10px] md:text-xs font-bold text-opaco uppercase tracking-wider pl-1">Cargo Desejado</label>
                        <input type="text" value={pbCargo} onChange={(e) => setPbCargo(e.target.value)} placeholder="Ex: Agente" className={`rk-gm-input w-full bg-fundo border border-borda rounded-xl p-3 text-texto text-xs md:text-sm focus:outline-none transition-colors ${isLight ? 'focus:border-sky-500 shadow-sm' : 'focus:border-[#00a8e1]'}`} />
                      </div>
                    </div>

                    <div className="rk-im-pb-box p-4 md:p-5 rounded-2xl border bg-fundo border-borda flex flex-col gap-4 transition-colors shadow-sm">
                      <div>
                        <div className="flex justify-between items-center mb-3 gap-2">
                          <label className={`rk-st-kicker text-[10px] md:text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}><Code2 size={16}/> 1. Origem do Edital</label>
                          <select value={selectedProvider} onChange={(e) => setSelectedProvider(e.target.value as any)} className="rk-gm-input md:hidden bg-superficie border border-borda rounded-lg px-2 py-1 text-[10px] font-bold text-texto focus:outline-none cursor-pointer">
                            <option value="gemini">Gemini Flash</option>
                            <option value="gemini_lite">Gemini Lite</option>
                            <option value="openai">ChatGPT</option>
                            <option value="groq">DeepSeek/Llama</option>
                          </select>
                        </div>
                        <select value={pbModo} onChange={(e) => setPbModo(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-xs md:text-sm focus:outline-none cursor-pointer transition-colors shadow-sm ${isLight ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}>
                          <option value="anexo">Vou anexar o Edital</option>
                          <option value="ia">A IA deve buscar o Edital</option>
                        </select>

                        {pbModo === 'anexo' && (
                          <div className="mt-3 bg-superficie p-3 rounded-xl border border-dashed border-borda flex flex-col gap-2">
                            <div className="flex justify-between items-center">
                              <label className="rk-st-kicker text-[10px] font-bold text-opaco uppercase tracking-wider">Edital de Referência (PDF, DOC)</label>
                              <button type="button" onClick={() => fileInputRef.current?.click()} className={`rk-gm-mini-chip flex items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${isLight ? 'bg-sky-100 text-sky-700 hover:bg-sky-200' : 'bg-[#00a8e1]/10 text-[#00a8e1] hover:bg-[#00a8e1]/20'}`}>
                                <Paperclip size={14}/> Anexar
                              </button>
                            </div>
                            {attachments.length > 0 && (
                              <div className="flex flex-wrap gap-2 mt-1">
                                {attachments.map((file, idx) => (
                                  <div key={idx} className={`flex items-center gap-2 px-2 py-1 rounded-md text-[10px] font-medium border shadow-sm ${isLight ? 'bg-white border-borda text-sky-700' : 'bg-fundo border-white/10 text-[#00a8e1]'}`}>
                                    <span className="truncate max-w-[120px]">{file.name}</span>
                                    <button type="button" onClick={() => removeAttachment(idx)} className="text-opaco hover:text-red-500 transition-colors cursor-pointer"><X size={12}/></button>
                                  </div>
                                ))}
                              </div>
                            )}
                            {attachments.length === 0 && (
                              <p className="text-[10px] text-opaco mt-1">Anexe o arquivo do edital para o NOB mapear a estrutura.</p>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="w-full h-px bg-borda" />
                      <div>
                        <label className={`rk-st-kicker text-[10px] md:text-xs font-bold uppercase tracking-wider flex items-center gap-2 mb-3 transition-colors ${isLight ? 'text-purple-600' : 'text-purple-500'}`}><BookOpen size={16}/> 2. Disciplinas (Foco)</label>
                        <select value={pbFoco} onChange={(e) => setPbFoco(e.target.value)} className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-xs md:text-sm focus:outline-none cursor-pointer transition-colors shadow-sm mb-3 ${isLight ? 'focus:border-purple-500' : 'focus:border-purple-400'}`}>
                          <option value="completo">Mapear o Edital Completo</option>
                          <option value="especifico">Mapear Disciplinas Específicas</option>
                        </select>
                        {pbFoco === 'especifico' && (
                          <input type="text" value={pbDisciplinasEspecificas} onChange={(e) => setPbDisciplinasEspecificas(e.target.value)} placeholder="Ex: Informática, RLM e Português" className={`rk-gm-input w-full bg-superficie border border-borda rounded-xl p-3 text-texto text-xs md:text-sm focus:outline-none transition-colors shadow-sm ${isLight ? 'focus:border-purple-500' : 'focus:border-purple-400'}`} />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* COLUNA DIREITA: RESULTADO E AÇÃO */}
                  <div className="mt-2 md:mt-0 flex flex-col flex-1 min-h-[220px] md:min-h-full">
                    <label className={`rk-st-kicker text-[10px] md:text-xs font-bold uppercase tracking-wider mb-2 flex justify-between items-center transition-colors pl-1 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                      <span>Seu Prompt de Extração</span>
                    </label>
                    <div className={`rk-im-prompt-preview rk-gm-scroll w-full flex-1 border border-borda rounded-2xl p-4 md:p-6 text-[11px] md:text-xs font-mono whitespace-pre-wrap overflow-y-auto transition-colors shadow-inner ${isLight ? 'bg-fundo text-texto/80' : 'bg-black/40 text-[#8197a4]'}`}>
                      {generateSyllabusPrompt()}
                    </div>

                    <div className="mt-4 md:mt-6 shrink-0 flex flex-col md:flex-row gap-3 pb-4 md:pb-0">
                      <button
                        type="button"
                        onClick={handleCopyPrompt}
                        className={`rk-gm-btn-ghost w-full py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${isCopied ? (isLight ? 'bg-emerald-100 text-emerald-700 border-emerald-300' : 'bg-green-500/20 text-green-400 border-green-500/30') : (isLight ? 'bg-white text-opaco hover:text-sky-600 border border-borda shadow-sm' : 'bg-transparent text-opaco border border-borda hover:text-[#00a8e1] hover:border-[#00a8e1]/50')} border`}
                      >
                        {isCopied ? <><CheckCircle2 size={18}/> Copiado!</> : <><Copy size={18}/> Copiar Prompt</>}
                      </button>

                      <button
                        type="button"
                        onClick={handleGenerateWithNOB}
                        disabled={isGeneratingNOB}
                        className={`rk-btn-primary rk-gm-btn-primary w-full py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${isLight ? 'bg-purple-600 text-white hover:bg-purple-700 shadow-purple-600/30' : 'bg-[#00a8e1] text-white hover:bg-sky-400 shadow-[#00a8e1]/20'}`}
                      >
                        {isGeneratingNOB ? <><Loader2 className="animate-spin" size={18}/> Processando Edital...</> : <><BrainCircuit size={18}/> Mapear Direto com NOB</>}
                      </button>
                    </div>
                  </div>

                </div>
              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  );
}