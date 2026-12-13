'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Route,
  Folder,
  FolderOpen,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Target,
  Zap,
  Save,
  Loader2,
  Search,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Sliders,
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import {
  GamificationPreset,
  GamificationRules,
  CustomStageConfig,
  CustomJourneyStructure,
  GAMIFICATION_PRESETS,
  BatchMode,
  createCustomJourney,
  updateJourneyConfig,
} from '../utils/gamificationEngine';

interface CustomJourneyBuilderProps {
  trackId: string;
  trackName?: string;
  isLight: boolean;
  editingJourney?: {
    id: string;
    name: string;
    preset: GamificationPreset;
    rules: GamificationRules;
    structure: CustomJourneyStructure;
  } | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

interface TreeTopic {
  id: string;
  disciplineId: string;
  parentId: string | null;
  name: string;
  qCount: number;
  fCount: number;
  depth: number;
}

interface TreeDiscipline {
  id: string;
  name: string;
  qCount: number;
  fCount: number;
  topics: TreeTopic[];
}

export default function CustomJourneyBuilder({
  trackId,
  trackName,
  isLight,
  editingJourney = null,
  onClose,
  onSaved,
}: CustomJourneyBuilderProps) {
  const isEditing = Boolean(editingJourney);

  const [name, setName] = useState(
    editingJourney?.name || `Jornada Personalizada${trackName ? ` — ${trackName}` : ''}`
  );
  const [preset, setPreset] = useState<GamificationPreset>(editingJourney?.preset || 'balanced');
  const [stages, setStages] = useState<CustomStageConfig[]>(
    editingJourney?.structure?.stages ? [...editingJourney.structure.stages] : []
  );

  const [tree, setTree] = useState<TreeDiscipline[]>([]);
  const [expandedDiscs, setExpandedDiscs] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileTab, setMobileTab] = useState<'pick' | 'order'>('pick');
  const [expandedStageOverride, setExpandedStageOverride] = useState<string | null>(null);
  const [isLoadingTree, setIsLoadingTree] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Carrega a hierarquia real da trilha (sem duplicar conteúdos)
  useEffect(() => {
    async function loadLibrary() {
      setIsLoadingTree(true);
      try {
        const [discsRaw, topicsRaw, questionsRaw] = await Promise.all([
          database.get('disciplines').query(Q.where('track_id', trackId)).fetch(),
          database.get('topics').query().fetch(),
          database
            .get('questions')
            .query(Q.where('type', Q.oneOf(['multiple_choice', 'true_false', 'flashcard'])))
            .fetch(),
        ]);

        const naturalSort = (a: any, b: any) =>
          String(a.name || '').localeCompare(String(b.name || ''), undefined, {
            numeric: true,
            sensitivity: 'base',
          });

        const discIds = new Set(discsRaw.map((d) => d.id));
        const trackTopics = (topicsRaw as any[]).filter((t) =>
          discIds.has(t.disciplineId || t._raw?.discipline_id)
        );
        const trackItems = (questionsRaw as any[]).filter((q) =>
          discIds.has(q.disciplineId || q._raw?.discipline_id)
        );

        const getDescendantIds = (rootId: string): string[] => {
          const children = trackTopics
            .filter((t) => (t.parentId || t._raw?.parent_id) === rootId)
            .map((t) => t.id);
          const acc = [...children];
          for (const c of children) acc.push(...getDescendantIds(c));
          return acc;
        };

        const built: TreeDiscipline[] = [...discsRaw].sort(naturalSort).map((d: any) => {
          const dItems = trackItems.filter(
            (q) => (q.disciplineId || q._raw?.discipline_id) === d.id
          );
          const dTopics = trackTopics
            .filter((t) => (t.disciplineId || t._raw?.discipline_id) === d.id)
            .sort(naturalSort);

          const flatTopics: TreeTopic[] = [];
          const walk = (parentId: string | null, depth: number) => {
            const list = dTopics.filter((t) => (t.parentId || t._raw?.parent_id || null) === parentId);
            for (const t of list) {
              const scopeIds = new Set([t.id, ...getDescendantIds(t.id)]);
              const scopedItems = dItems.filter((q) => scopeIds.has(q.topicId || q._raw?.topic_id));
              flatTopics.push({
                id: t.id,
                disciplineId: d.id,
                parentId,
                name: t.name || 'Tópico',
                qCount: scopedItems.filter((q) => q.type !== 'flashcard').length,
                fCount: scopedItems.filter((q) => q.type === 'flashcard').length,
                depth,
              });
              walk(t.id, depth + 1);
            }
          };
          walk(null, 0);

          return {
            id: d.id,
            name: d.name || 'Disciplina',
            qCount: dItems.filter((q) => q.type !== 'flashcard').length,
            fCount: dItems.filter((q) => q.type === 'flashcard').length,
            topics: flatTopics,
          };
        });

        setTree(built);
        if (built.length > 0) {
          setExpandedDiscs({ [built[0].id]: true });
        }
      } catch (err) {
        console.error('Erro ao carregar biblioteca da trilha:', err);
      } finally {
        setIsLoadingTree(false);
      }
    }
    loadLibrary();
  }, [trackId]);

  const filteredTree = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tree;
    return tree
      .map((d) => {
        const discMatches = d.name.toLowerCase().includes(q);
        const matchingTopics = d.topics.filter((t) => t.name.toLowerCase().includes(q));
        if (discMatches) return d;
        if (matchingTopics.length > 0) return { ...d, topics: matchingTopics };
        return null;
      })
      .filter(Boolean) as TreeDiscipline[];
  }, [tree, searchQuery]);

  const isStageAdded = (disciplineId: string, topicId: string | null) =>
    stages.some((s) => s.disciplineId === disciplineId && (s.topicId || null) === topicId);

  const handleToggleStage = (disciplineId: string, topicId: string | null, defaultTitle: string) => {
    if (isStageAdded(disciplineId, topicId)) {
      setStages((prev) =>
        prev.filter((s) => !(s.disciplineId === disciplineId && (s.topicId || null) === topicId))
      );
    } else {
      setStages((prev) => [
        ...prev,
        {
          id: `${disciplineId}:${topicId || 'all'}:${Date.now()}`,
          disciplineId,
          topicId,
          customTitle: defaultTitle,
        },
      ]);
    }
  };

  const handleAddAllTopicsOfDiscipline = (disc: TreeDiscipline) => {
    const validTopics = disc.topics.filter((t) => t.qCount > 0 || t.fCount > 0);
    if (validTopics.length === 0) {
      if (disc.qCount > 0 || disc.fCount > 0) {
        handleToggleStage(disc.id, null, disc.name);
      }
      return;
    }
    setStages((prev) => {
      const next = [...prev];
      for (const t of validTopics) {
        if (!next.some((s) => s.disciplineId === disc.id && s.topicId === t.id)) {
          next.push({
            id: `${disc.id}:${t.id}:${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            disciplineId: disc.id,
            topicId: t.id,
            customTitle: t.name,
          });
        }
      }
      return next;
    });
  };

  const moveStage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= stages.length) return;
    setStages((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const removeStage = (id: string) => {
    setStages((prev) => prev.filter((s) => s.id !== id));
  };

  const updateStageField = (id: string, patch: Partial<CustomStageConfig>) => {
    setStages((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const getDiscName = (discId: string) =>
    tree.find((d) => d.id === discId)?.name || 'Disciplina';

  const handleSave = async () => {
    if (stages.length === 0) {
      alert('Selecione pelo menos uma disciplina ou assunto para montar sua jornada.');
      return;
    }

    setIsSaving(true);
    try {
      // Ordem dos Mundos segue a primeira aparição de cada disciplina na fila criada
      const disciplineOrder: string[] = [];
      for (const st of stages) {
        if (!disciplineOrder.includes(st.disciplineId)) {
          disciplineOrder.push(st.disciplineId);
        }
      }

      const structure: CustomJourneyStructure = {
        disciplineOrder,
        stages,
      };

      const rulesToSave =
        editingJourney?.rules ||
        GAMIFICATION_PRESETS[preset === 'custom' ? 'balanced' : preset].rules;

      if (isEditing && editingJourney) {
        await updateJourneyConfig(editingJourney.id, {
          name: name.trim() || editingJourney.name,
          preset,
          rules: rulesToSave,
          structure,
        });
      } else {
        await createCustomJourney({
          trackId,
          name: name.trim() || 'Jornada Personalizada',
          preset,
          rules: rulesToSave,
          structure,
        });
      }

      await onSaved();
      onClose();
    } catch (err) {
      console.error('Erro ao salvar jornada personalizada:', err);
      alert('Falha ao salvar a jornada personalizada.');
    } finally {
      setIsSaving(false);
    }
  };

  const surfaceCls = isLight ? 'bg-fundo border-borda' : 'bg-[#0e1621] border-white/10';
  const inputCls = isLight
    ? 'bg-white border-borda text-texto'
    : 'bg-[#162130] border-white/15 text-white';

  return (
    <div className="fixed inset-0 z-[135] flex items-center justify-center p-3 md:p-6 max-md:p-0">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />

      <div
        className={`rk-modal-shell rk-gm-shell relative z-10 w-full max-w-5xl h-[92dvh] max-md:h-[100dvh] flex flex-col border shadow-2xl overflow-hidden md:rounded-[2rem] animate-in zoom-in-95 duration-200 ${
          isLight ? 'bg-white border-borda text-texto' : 'bg-[#121c27] border-white/10 text-white'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`rk-modal-header rk-gm-header p-4 md:p-6 border-b flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-borda bg-white' : 'border-white/10 bg-[#0e1722]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="rk-gm-header-icon w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 flex items-center justify-center shrink-0 shadow-md">
              <Route size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="rk-gm-header-title text-base md:text-xl font-black truncate">
                {isEditing ? 'Editar Jornada Personalizada' : 'Criar Jornada Personalizada'}
              </h3>
              <p className="rk-gm-header-sub text-[11px] md:text-xs text-opaco truncate">
                Monte sua rota estratégica escolhendo pastas, ordem das fases e metas próprias
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl bg-hover text-opaco hover:text-texto flex items-center justify-center cursor-pointer shrink-0 transition-all"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        {/* Configuração Rápida: Nome + Preset */}
        <div
          className={`rk-gm-builder-bar px-4 md:px-6 py-3.5 border-b grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-center shrink-0 ${
            isLight ? 'bg-fundo/70 border-borda' : 'bg-[#0f1823] border-white/10'
          }`}
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome da jornada (ex: Reta Final 30 Dias, Só Pontos Fracos...)"
            className={`rk-gm-input w-full px-3.5 py-2.5 rounded-xl border text-sm font-black focus:outline-none focus:border-amber-500 ${inputCls}`}
          />

          {!isEditing && (
            <div className="grid grid-cols-3 sm:flex items-center gap-1.5">
              {(['flexible', 'balanced', 'challenging'] as const).map((pKey) => {
                const active = preset === pKey;
                return (
                  <button
                    key={pKey}
                    type="button"
                    data-active={active ? 'true' : 'false'}
                    data-tone="amber"
                    onClick={() => setPreset(pKey)}
                    className={`rk-gm-segment px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border text-center ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                        : `${inputCls} hover:border-amber-500/40`
                    }`}
                  >
                    {GAMIFICATION_PRESETS[pKey].label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Abas Mobile (botões temáticos sem quebra e sem barra de rolagem) */}
        <div
          className={`md:hidden rk-gm-tabs-bar rk-hide-scroll px-4 py-2.5 border-b flex items-center gap-2 shrink-0 ${
            isLight ? 'border-borda' : 'border-white/10'
          }`}
        >
          <button
            type="button"
            data-active={mobileTab === 'pick' ? 'true' : 'false'}
            onClick={() => setMobileTab('pick')}
            className={`rk-gm-tab flex-1 py-2 px-3 rounded-xl text-xs font-black border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              mobileTab === 'pick'
                ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            1. Escolher Pastas
          </button>
          <button
            type="button"
            data-active={mobileTab === 'order' ? 'true' : 'false'}
            onClick={() => setMobileTab('order')}
            className={`rk-gm-tab flex-1 py-2 px-3 rounded-xl text-xs font-black border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              mobileTab === 'order'
                ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            2. Rota ({stages.length})
          </button>
        </div>

        {/* Corpo em 2 Colunas (Desktop) / 2 Abas (Mobile) */}
        <div className="rk-modal-body rk-gm-body rk-gm-builder-grid flex-1 min-h-0 grid grid-cols-1 grid-rows-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-borda/50 overflow-hidden">
          {/* COLUNA ESQUERDA: BIBLIOTECA DA TRILHA */}
          <div
            className={`flex-col h-full min-h-0 overflow-hidden ${
              mobileTab === 'pick' ? 'flex' : 'hidden md:flex'
            }`}
          >
            <div className="rk-gm-builder-col-header p-3.5 md:p-4 border-b border-borda/40 shrink-0">
              <div className={`rk-gm-search-wrap flex items-center gap-2 px-3 py-2 rounded-xl border ${inputCls}`}>
                <Search size={15} className="text-opaco shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar disciplinas ou assuntos..."
                  className="w-full bg-transparent text-xs font-semibold focus:outline-none"
                />
              </div>
            </div>

            <div className="rk-gm-scroll flex-1 min-h-0 overflow-y-auto p-3.5 md:p-4 pb-6 flex flex-col gap-2.5">
              {isLoadingTree ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-opaco">
                  <Loader2 size={24} className="animate-spin text-amber-500" />
                  <span className="text-xs font-bold">Lendo pastas da trilha...</span>
                </div>
              ) : filteredTree.length === 0 ? (
                <div className="py-12 text-center text-xs text-opaco">
                  Nenhuma disciplina ou assunto encontrado.
                </div>
              ) : (
                filteredTree.map((disc) => {
                  const isOpen = expandedDiscs[disc.id] ?? false;
                  const wholeAdded = isStageAdded(disc.id, null);
                  const hasContent = disc.qCount > 0 || disc.fCount > 0;

                  return (
                    <div
                      key={disc.id}
                      className={`rk-gm-builder-card shrink-0 rounded-2xl border overflow-hidden transition-all ${surfaceCls}`}
                    >
                      <div className="p-3 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDiscs((prev) => ({ ...prev, [disc.id]: !isOpen }))
                          }
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {isOpen ? (
                            <ChevronDown size={15} className="text-opaco shrink-0" />
                          ) : (
                            <ChevronRight size={15} className="text-opaco shrink-0" />
                          )}
                          {isOpen ? (
                            <FolderOpen size={16} className="text-amber-500 shrink-0" />
                          ) : (
                            <Folder size={16} className="text-sky-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="block text-xs font-black truncate">{disc.name}</span>
                            <span className="block text-[10px] text-opaco">
                              {disc.qCount}Q • {disc.fCount}F • {disc.topics.length} pastas
                            </span>
                          </div>
                        </button>

                        {hasContent && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {disc.topics.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleAddAllTopicsOfDiscipline(disc)}
                                className="rk-gm-mini-chip px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-500 text-[10px] font-black cursor-pointer transition-all"
                                title="Adicionar todos os tópicos desta disciplina"
                              >
                                + Todos
                              </button>
                            )}
                            <button
                              type="button"
                              data-added={wholeAdded ? 'true' : 'false'}
                              onClick={() => handleToggleStage(disc.id, null, `${disc.name} (Completa)`)}
                              className={`rk-gm-mini-toggle px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer transition-all ${
                                wholeAdded
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-hover text-opaco hover:text-texto'
                              }`}
                              title="Adicionar a disciplina inteira como uma única fase"
                            >
                              {wholeAdded ? '✓ Inteira' : '+ Inteira'}
                            </button>
                          </div>
                        )}
                      </div>

                      {isOpen && disc.topics.length > 0 && (
                        <div className="rk-gm-topic-list px-2.5 pb-2.5 pt-1.5 border-t border-borda/40 flex flex-col gap-1">
                          {disc.topics.map((topic) => {
                            const added = isStageAdded(disc.id, topic.id);
                            const empty = topic.qCount === 0 && topic.fCount === 0;
                            return (
                              <button
                                key={topic.id}
                                type="button"
                                data-added={added ? 'true' : 'false'}
                                disabled={empty}
                                onClick={() => handleToggleStage(disc.id, topic.id, topic.name)}
                                style={{ paddingLeft: `${10 + topic.depth * 14}px` }}
                                className={`rk-gm-topic-row w-full pr-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                  added
                                    ? isLight
                                      ? 'bg-amber-50 border border-amber-400 text-amber-900'
                                      : 'bg-amber-500/15 border border-amber-400/50 text-amber-200'
                                    : 'hover:bg-hover border border-transparent'
                                }`}
                              >
                                <span className="text-xs font-bold truncate">{topic.name}</span>
                                <div className="flex items-center gap-2 shrink-0 text-[10px] font-bold">
                                  <span className="text-opaco flex items-center gap-1">
                                    {topic.qCount > 0 && (
                                      <span className="flex items-center gap-0.5 text-sky-500">
                                        <Target size={10} /> {topic.qCount}
                                      </span>
                                    )}
                                    {topic.fCount > 0 && (
                                      <span className="flex items-center gap-0.5 text-orange-500">
                                        <Zap size={10} /> {topic.fCount}
                                      </span>
                                    )}
                                  </span>
                                  <span
                                    data-added={added ? 'true' : 'false'}
                                    className={`rk-gm-topic-plus w-5 h-5 rounded-md flex items-center justify-center ${
                                      added
                                        ? 'bg-amber-500 text-slate-950'
                                        : 'bg-hover text-opaco'
                                    }`}
                                  >
                                    {added ? '✓' : <Plus size={12} />}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* COLUNA DIREITA: SEQUÊNCIA DA JORNADA PERSONALIZADA */}
          <div
            className={`flex-col h-full min-h-0 overflow-hidden ${
              mobileTab === 'order' ? 'flex' : 'hidden md:flex'
            }`}
          >
            <div className="rk-gm-builder-col-header p-3.5 md:p-4 border-b border-borda/40 flex items-center justify-between shrink-0">
              <span className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles size={14} className="text-amber-500" /> Rota Selecionada ({stages.length})
              </span>
              {stages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStages([])}
                  className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer"
                >
                  Limpar tudo
                </button>
              )}
            </div>

            <div className="rk-gm-scroll flex-1 min-h-0 overflow-y-auto p-3.5 md:p-4 pb-6 flex flex-col gap-2">
              {stages.length === 0 ? (
                <div className="my-auto py-12 px-4 text-center flex flex-col items-center gap-2 text-opaco">
                  <Route size={34} className="opacity-35" />
                  <p className="text-xs font-bold">Sua rota personalizada está vazia</p>
                  <p className="text-[11px] max-w-xs">
                    Clique nas pastas à esquerda para montar a ordem exata das fases da sua jornada.
                  </p>
                </div>
              ) : (
                stages.map((st, idx) => {
                  const isOverrideOpen = expandedStageOverride === st.id;
                  const hasOverride = Boolean(st.batchModeOverride || st.minAccuracyOverride);
                  return (
                    <div
                      key={st.id}
                      className={`rk-gm-builder-card shrink-0 p-3 rounded-2xl border flex flex-col gap-2 transition-all ${surfaceCls}`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="rk-gm-route-idx w-6 h-6 rounded-lg bg-amber-500/20 text-amber-500 text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                          {idx + 1}
                        </span>

                        <div className="flex-1 min-w-0">
                          <span className="block text-[10px] font-bold text-opaco truncate">
                            {getDiscName(st.disciplineId)}
                          </span>
                          <input
                            type="text"
                            value={st.customTitle || ''}
                            onChange={(e) =>
                              updateStageField(st.id, { customTitle: e.target.value })
                            }
                            className="w-full bg-transparent text-xs font-black focus:outline-none border-b border-transparent focus:border-amber-500"
                          />
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-active={isOverrideOpen || hasOverride ? 'true' : 'false'}
                            onClick={() =>
                              setExpandedStageOverride(isOverrideOpen ? null : st.id)
                            }
                            className={`rk-gm-route-action p-1.5 rounded-lg cursor-pointer transition-colors ${
                              isOverrideOpen || hasOverride
                                ? 'bg-sky-500/20 text-sky-500'
                                : 'text-opaco hover:text-texto hover:bg-hover'
                            }`}
                            title="Ajustar meta/lote só desta fase"
                          >
                            <Sliders size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveStage(idx, -1)}
                            className="rk-gm-route-action p-1.5 rounded-lg text-opaco hover:text-texto hover:bg-hover disabled:opacity-25 cursor-pointer transition-colors"
                            title="Mover para cima"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === stages.length - 1}
                            onClick={() => moveStage(idx, 1)}
                            className="rk-gm-route-action p-1.5 rounded-lg text-opaco hover:text-texto hover:bg-hover disabled:opacity-25 cursor-pointer transition-colors"
                            title="Mover para baixo"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeStage(st.id)}
                            className="p-1.5 rounded-lg text-opaco hover:text-red-500 hover:bg-red-500/10 cursor-pointer transition-colors"
                            title="Remover fase"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {isOverrideOpen && (
                        <div className="rk-gm-override-box pt-2 mt-1 border-t border-borda/50 grid grid-cols-2 gap-2 text-[11px]">
                          <div>
                            <label className="block text-[10px] font-bold text-opaco mb-1">
                              Lote desta fase
                            </label>
                            <select
                              value={st.batchModeOverride || ''}
                              onChange={(e) =>
                                updateStageField(st.id, {
                                  batchModeOverride: (e.target.value || undefined) as
                                    | BatchMode
                                    | undefined,
                                })
                              }
                              className={`rk-gm-input w-full px-2 py-1.5 rounded-lg border text-xs font-bold focus:outline-none ${inputCls}`}
                            >
                              <option value="">Padrão da jornada</option>
                              <option value="single">Bloco Único</option>
                              <option value="progressive">Progressivo</option>
                              <option value="fixed">Lote Fixo</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-opaco mb-1">
                              % Mínimo (opcional)
                            </label>
                            <input
                              type="number"
                              min={30}
                              max={100}
                              placeholder="Padrão"
                              value={st.minAccuracyOverride ?? ''}
                              onChange={(e) =>
                                updateStageField(st.id, {
                                  minAccuracyOverride: e.target.value
                                    ? Math.max(30, Math.min(100, Number(e.target.value)))
                                    : undefined,
                                })
                              }
                              className={`rk-gm-input w-full px-2 py-1.5 rounded-lg border text-xs font-bold focus:outline-none ${inputCls}`}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Rodapé */}
        <div
          className={`rk-modal-footer rk-gm-footer p-4 md:p-5 border-t flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-borda bg-white' : 'border-white/10 bg-[#0e1722]'
          }`}
        >
          <span className="text-[11px] font-bold text-opaco hidden sm:inline">
            As fases selecionadas serão sincronizadas com a nuvem automaticamente.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rk-gm-btn-ghost px-4 py-2.5 rounded-xl text-xs font-bold text-opaco hover:text-texto hover:bg-hover cursor-pointer transition-all"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSaving || stages.length === 0}
              onClick={handleSave}
              className="rk-gm-btn-primary px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-40 transition-all"
            >
              {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {isEditing ? 'Salvar Alterações' : 'Criar e Ativar Jornada'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}