'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Sliders,
  Sparkles,
  Layers,
  Target,
  Crown,
  Star,
  Lock,
  Shuffle,
  RefreshCw,
  Plus,
  Trash2,
  Route,
  Edit3,
  Save,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import {
  GamifiedMapData,
  GamificationPreset,
  GamificationRules,
  UnlockMode,
  BatchMode,
  GAMIFICATION_PRESETS,
  toRomanLevel,
  updateJourneyConfig,
  switchActiveJourney,
  deleteCustomJourney,
} from '../utils/gamificationEngine';

interface GamificationConfigModalProps {
  mapData: GamifiedMapData;
  isLight: boolean;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
  onOpenNewCustomJourney: () => void;
  onEditCurrentCustomJourney: () => void;
}

export default function GamificationConfigModal({
  mapData,
  isLight,
  onClose,
  onChanged,
  onOpenNewCustomJourney,
  onEditCurrentCustomJourney,
}: GamificationConfigModalProps) {
  const { journey, allJourneys } = mapData;

  const [activeTab, setActiveTab] = useState<'rules' | 'journeys'>('rules');
  const [journeyName, setJourneyName] = useState(journey.name);
  const [preset, setPreset] = useState<GamificationPreset>(journey.preset);
  const [rules, setRules] = useState<GamificationRules>({
    ...journey.rules,
    progressiveSizes: [...journey.rules.progressiveSizes],
    starThresholds: { ...journey.rules.starThresholds },
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setJourneyName(journey.name);
    setPreset(journey.preset);
    setRules({
      ...journey.rules,
      progressiveSizes: [...journey.rules.progressiveSizes],
      starThresholds: { ...journey.rules.starThresholds },
    });
  }, [journey.id]);

  const formatPresetLabel = (p: GamificationPreset) => {
    if (p === 'flexible') return 'Flexível';
    if (p === 'balanced') return 'Equilibrada';
    if (p === 'challenging') return 'Desafiadora';
    return 'Personalizada';
  };

  const handleSelectPreset = (key: Exclude<GamificationPreset, 'custom'>) => {
    setPreset(key);
    const pRules = GAMIFICATION_PRESETS[key].rules;
    setRules({
      ...pRules,
      progressiveSizes: [...pRules.progressiveSizes],
      starThresholds: { ...pRules.starThresholds },
    });
  };

  const updateRule = <K extends keyof GamificationRules>(key: K, value: GamificationRules[K]) => {
    setPreset('custom');
    setRules((prev) => ({ ...prev, [key]: value }));
  };

  const handleUpdateProgressiveSize = (idx: number, val: number) => {
    const safe = Math.max(5, Math.min(300, Number(val) || 5));
    setPreset('custom');
    setRules((prev) => {
      const next = [...prev.progressiveSizes];
      next[idx] = safe;
      return { ...prev, progressiveSizes: next };
    });
  };

  const handleAddProgressiveStep = () => {
    setPreset('custom');
    setRules((prev) => {
      const last = prev.progressiveSizes[prev.progressiveSizes.length - 1] || 30;
      return { ...prev, progressiveSizes: [...prev.progressiveSizes, Math.min(200, last + 15)] };
    });
  };

  const handleRemoveProgressiveStep = (idx: number) => {
    if (rules.progressiveSizes.length <= 1) return;
    setPreset('custom');
    setRules((prev) => ({
      ...prev,
      progressiveSizes: prev.progressiveSizes.filter((_, i) => i !== idx),
    }));
  };

  // Prévia dinâmica de como um assunto de 100 questões seria dividido
  const batchPreview = useMemo(() => {
    const sampleTotal = 100;
    if (rules.batchMode === 'single') {
      return [{ label: 'Fase Única', qty: sampleTotal }];
    }
    const out: Array<{ label: string; qty: number }> = [];
    let rem = sampleTotal;
    let step = 0;
    while (rem > 0) {
      const target =
        rules.batchMode === 'fixed'
          ? Math.max(5, rules.fixedBatchSize || 25)
          : rules.progressiveSizes[Math.min(step, rules.progressiveSizes.length - 1)] || 35;
      if (rem > target && rem - target < Math.min(5, Math.floor(target * 0.25))) {
        out.push({ label: `Nível ${toRomanLevel(step + 1)}`, qty: rem });
        rem = 0;
      } else {
        const take = Math.min(rem, target);
        out.push({ label: `Nível ${toRomanLevel(step + 1)}`, qty: take });
        rem -= take;
      }
      step++;
      if (step > 12) break;
    }
    return out;
  }, [rules.batchMode, rules.fixedBatchSize, rules.progressiveSizes]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateJourneyConfig(journey.id, {
        name: journeyName.trim() || journey.name,
        preset,
        rules,
      });
      await onChanged();
      onClose();
    } catch (err) {
      console.error('Erro ao salvar regras da jornada:', err);
      alert('Não foi possível salvar as configurações.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSwitch = async (targetId: string) => {
    if (targetId === journey.id) return;
    setIsSaving(true);
    try {
      await switchActiveJourney(journey.trackId, targetId);
      await onChanged();
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (targetId: string, name: string) => {
    if (
      !window.confirm(
        `Excluir a jornada "${name}" e seu progresso de fases? As questões e flashcards originais não serão afetados.`
      )
    ) {
      return;
    }
    setIsSaving(true);
    try {
      await deleteCustomJourney(journey.trackId, targetId);
      await onChanged();
    } finally {
      setIsSaving(false);
    }
  };

  const cardSurface = isLight ? 'bg-fundo border-borda' : 'bg-[#0f1722] border-white/10';
  const inputSurface = isLight
    ? 'bg-white border-borda text-texto'
    : 'bg-[#162130] border-white/15 text-white';

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      <div
        className={`rk-modal-shell rk-gm-shell relative z-10 w-full max-w-2xl max-h-[90dvh] flex flex-col border shadow-2xl overflow-hidden md:rounded-[2rem] max-md:rounded-t-3xl animate-in md:zoom-in-95 max-md:slide-in-from-bottom duration-200 ${
          isLight ? 'bg-white border-borda text-texto' : 'bg-[#131d29] border-white/10 text-white'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`rk-modal-header rk-gm-header p-5 md:p-6 border-b flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-borda bg-white' : 'border-white/10 bg-[#0f1823]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="rk-gm-header-icon w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <Sliders size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="rk-gm-header-title text-base md:text-lg font-black truncate">
                Regras & Jornadas Gamificadas
              </h3>
              <p className="rk-gm-header-sub text-xs text-opaco truncate">
                Personalize lotes, dificuldade e gerencie jornadas independentes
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

        {/* Abas (rolagem horizontal sem barra visível no mobile) */}
        <div
          className={`rk-gm-tabs-bar rk-hide-scroll px-5 py-3 border-b flex items-center gap-2 overflow-x-auto touch-pan-x shrink-0 ${
            isLight ? 'border-borda' : 'border-white/10'
          }`}
        >
          <button
            type="button"
            data-active={activeTab === 'rules' ? 'true' : 'false'}
            onClick={() => setActiveTab('rules')}
            className={`rk-gm-tab px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1.5 border ${
              activeTab === 'rules'
                ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            <Sliders size={14} /> Regras & Lotes
          </button>
          <button
            type="button"
            data-active={activeTab === 'journeys' ? 'true' : 'false'}
            onClick={() => setActiveTab('journeys')}
            className={`rk-gm-tab px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1.5 border ${
              activeTab === 'journeys'
                ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                : 'border-transparent text-opaco hover:text-texto hover:bg-hover'
            }`}
          >
            <Route size={14} /> Minhas Jornadas ({allJourneys.length})
          </button>
        </div>

        {/* Corpo Rolável (scrollbar oculta no mobile, slim no desktop) */}
        <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 min-h-0 overflow-y-auto p-5 md:p-6 pb-8">
          <div className="flex flex-col gap-5">
            {activeTab === 'rules' ? (
              <>
                {/* Nome da Jornada Ativa */}
                <div>
                  <label className="rk-gm-label block text-[11px] font-black uppercase tracking-wider text-opaco mb-1.5">
                    Nome da Jornada Ativa
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={journeyName}
                      onChange={(e) => setJourneyName(e.target.value)}
                      className={`rk-gm-input flex-1 px-3.5 py-2.5 rounded-xl border text-sm font-bold focus:outline-none focus:border-sky-500 ${inputSurface}`}
                      placeholder="Ex: Reta Final BNB..."
                    />
                    {journey.mode === 'custom' && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditCurrentCustomJourney();
                        }}
                        className="rk-gm-btn-accent px-3.5 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0 transition-all"
                      >
                        <Edit3 size={14} /> Editar Fases
                      </button>
                    )}
                  </div>
                </div>

                {/* Presets de Dificuldade */}
                <div>
                  <label className="rk-gm-label block text-[11px] font-black uppercase tracking-wider text-opaco mb-2 flex items-center gap-1.5">
                    <Sparkles size={13} className="text-amber-500" /> Perfil de Dificuldade
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(['flexible', 'balanced', 'challenging'] as const).map((key) => {
                      const p = GAMIFICATION_PRESETS[key];
                      const selected = preset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          data-active={selected ? 'true' : 'false'}
                          onClick={() => handleSelectPreset(key)}
                          className={`rk-gm-choice p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                            selected
                              ? isLight
                                ? 'bg-sky-50 border-sky-500 ring-1 ring-sky-500/40'
                                : 'bg-sky-500/15 border-sky-400 ring-1 ring-sky-400/40'
                              : `${cardSurface} hover:border-sky-500/40`
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-black text-sm">{p.label}</span>
                            {selected && (
                              <CheckCircle2 size={15} className="rk-gm-choice-check text-sky-500" />
                            )}
                          </div>
                          <p className="rk-gm-choice-desc text-[11px] text-opaco leading-snug">
                            {p.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Divisão em Lotes por Assunto */}
                <div className={`rk-gm-section p-4 rounded-2xl border flex flex-col gap-3.5 ${cardSurface}`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="rk-gm-section-title text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                      <Layers size={15} className="text-sky-500" /> Divisão de Assuntos em Lotes (Níveis)
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'progressive', label: 'Progressivo', sub: '20 → 35 → 50' },
                        { id: 'fixed', label: 'Lote Fixo', sub: 'Ex: 25 por nível' },
                        { id: 'single', label: 'Bloco Único', sub: 'Assunto inteiro' },
                      ] as Array<{ id: BatchMode; label: string; sub: string }>
                    ).map((opt) => {
                      const active = rules.batchMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          data-tone="primary"
                          onClick={() => updateRule('batchMode', opt.id)}
                          className={`rk-gm-segment p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                              : `${inputSurface} hover:border-sky-500/40`
                          }`}
                        >
                          <span className="block text-xs font-black">{opt.label}</span>
                          <span
                            className={`rk-gm-segment-sub block text-[10px] mt-0.5 ${
                              active ? 'text-white/80' : 'text-opaco'
                            }`}
                          >
                            {opt.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {rules.batchMode === 'progressive' && (
                    <div className="flex flex-col gap-2">
                      <span className="text-[11px] text-opaco font-semibold">
                        Quantidade de questões por nível (o último valor repete para os níveis extras):
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {rules.progressiveSizes.map((size, idx) => (
                          <div
                            key={idx}
                            className={`rk-gm-subcard flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${inputSurface}`}
                          >
                            <span className="rk-gm-level-tag text-[10px] font-black text-sky-500 uppercase">
                              Nv {toRomanLevel(idx + 1)}
                            </span>
                            <input
                              type="number"
                              min={5}
                              max={300}
                              value={size}
                              onChange={(e) => handleUpdateProgressiveSize(idx, Number(e.target.value))}
                              className="w-12 bg-transparent text-center text-xs font-black focus:outline-none"
                            />
                            {rules.progressiveSizes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveProgressiveStep(idx)}
                                className="text-opaco hover:text-red-500 cursor-pointer"
                                title="Remover nível"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </div>
                        ))}
                        {rules.progressiveSizes.length < 6 && (
                          <button
                            type="button"
                            onClick={handleAddProgressiveStep}
                            className="rk-gm-dashed-btn px-2.5 py-1.5 rounded-xl border border-dashed border-sky-500/50 text-sky-500 hover:bg-sky-500/10 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Plus size={13} /> Nível
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {rules.batchMode === 'fixed' && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-bold text-opaco">Questões por lote fixo:</span>
                      <input
                        type="number"
                        min={5}
                        max={200}
                        value={rules.fixedBatchSize}
                        onChange={(e) =>
                          updateRule('fixedBatchSize', Math.max(5, Number(e.target.value) || 25))
                        }
                        className={`rk-gm-input w-24 px-3 py-1.5 rounded-xl border text-center text-sm font-black focus:outline-none focus:border-sky-500 ${inputSurface}`}
                      />
                    </div>
                  )}

                  {/* Prévia ao vivo */}
                  <div
                    className={`rk-gm-preview-box p-3 rounded-xl border text-[11px] ${
                      isLight ? 'bg-white border-borda' : 'bg-black/25 border-white/10'
                    }`}
                  >
                    <span className="font-bold text-opaco block mb-1.5">
                      Prévia em um assunto com 100 questões:
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {batchPreview.map((b, i) => (
                        <span
                          key={i}
                          className="rk-gm-preview-chip px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-500 font-black"
                        >
                          {b.label} ({b.qty})
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Critérios de Aprovação e Maestria */}
                <div className={`rk-gm-section p-4 rounded-2xl border flex flex-col gap-4 ${cardSurface}`}>
                  <span className="rk-gm-section-title text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                    <Target size={15} className="text-emerald-500" /> Critérios de Conclusão & Especialista
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-opaco mb-1">
                        Aproveitamento mínimo (%)
                      </label>
                      <input
                        type="number"
                        min={30}
                        max={100}
                        value={rules.minAccuracy}
                        onChange={(e) =>
                          updateRule(
                            'minAccuracy',
                            Math.max(30, Math.min(100, Number(e.target.value) || 70))
                          )
                        }
                        className={`rk-gm-input w-full px-3 py-2 rounded-xl border text-sm font-black focus:outline-none focus:border-sky-500 ${inputSurface}`}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-opaco mb-1 flex items-center gap-1">
                        <Crown size={12} className="text-amber-500" /> Rodadas 100% p/ Especialista
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={rules.specialistRunsRequired}
                        onChange={(e) =>
                          updateRule(
                            'specialistRunsRequired',
                            Math.max(1, Math.min(10, Number(e.target.value) || 3))
                          )
                        }
                        className={`rk-gm-input w-full px-3 py-2 rounded-xl border text-sm font-black focus:outline-none focus:border-amber-500 ${inputSurface}`}
                      />
                    </div>
                  </div>

                  {/* Regra de conclusão: Todos os itens do lote vs Meta mínima */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-active={rules.completionMode === 'all_items' ? 'true' : 'false'}
                      data-tone="emerald"
                      onClick={() => updateRule('completionMode', 'all_items')}
                      className={`rk-gm-segment p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        rules.completionMode === 'all_items'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : inputSurface
                      }`}
                    >
                      <span className="block text-xs font-black">Lote Completo</span>
                      <span
                        className={`rk-gm-segment-sub block text-[10px] ${
                          rules.completionMode === 'all_items' ? 'text-white/80' : 'text-opaco'
                        }`}
                      >
                        Responde todos os itens do nível
                      </span>
                    </button>
                    <button
                      type="button"
                      data-active={rules.completionMode === 'min_threshold' ? 'true' : 'false'}
                      data-tone="emerald"
                      onClick={() => updateRule('completionMode', 'min_threshold')}
                      className={`rk-gm-segment p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        rules.completionMode === 'min_threshold'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : inputSurface
                      }`}
                    >
                      <span className="block text-xs font-black">Meta Mínima</span>
                      <span
                        className={`rk-gm-segment-sub block text-[10px] ${
                          rules.completionMode === 'min_threshold' ? 'text-white/80' : 'text-opaco'
                        }`}
                      >
                        Basta atingir Q e F mínimos
                      </span>
                    </button>
                  </div>

                  {rules.completionMode === 'min_threshold' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-opaco mb-1">
                          Mínimo de Questões
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={200}
                          value={rules.minQuestions}
                          onChange={(e) =>
                            updateRule('minQuestions', Math.max(1, Number(e.target.value) || 10))
                          }
                          className={`rk-gm-input w-full px-3 py-2 rounded-xl border text-sm font-black focus:outline-none ${inputSurface}`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-opaco mb-1">
                          Mínimo de Flashcards
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={rules.minFlashcards}
                          onChange={(e) =>
                            updateRule('minFlashcards', Math.max(0, Number(e.target.value) || 0))
                          }
                          className={`rk-gm-input w-full px-3 py-2 rounded-xl border text-sm font-black focus:outline-none ${inputSurface}`}
                        />
                      </div>
                    </div>
                  )}

                  {/* Estrelas 1 / 2 / 3 */}
                  <div>
                    <span className="block text-[11px] font-bold text-opaco mb-1.5 flex items-center gap-1">
                      <Star size={12} className="text-amber-400 fill-amber-400" /> Notas para Estrelas (%)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { k: 'one', label: '★ 1 Estrela' },
                          { k: 'two', label: '★★ 2 Estrelas' },
                          { k: 'three', label: '★★★ 3 Estrelas' },
                        ] as const
                      ).map(({ k, label }) => (
                        <div key={k} className={`rk-gm-subcard p-2 rounded-xl border ${inputSurface}`}>
                          <span className="block text-[10px] font-bold text-opaco mb-1">{label}</span>
                          <input
                            type="number"
                            min={30}
                            max={100}
                            value={rules.starThresholds[k]}
                            onChange={(e) => {
                              const val = Math.max(30, Math.min(100, Number(e.target.value) || 70));
                              setPreset('custom');
                              setRules((prev) => ({
                                ...prev,
                                starThresholds: { ...prev.starThresholds, [k]: val },
                              }));
                            }}
                            className="w-full bg-transparent text-sm font-black focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Toggles de comportamento inteligente */}
                  <div className="flex flex-col gap-2.5 pt-1">
                    <div className={`rk-gm-subcard p-3 rounded-xl border flex flex-col gap-2 ${inputSurface}`}>
                      <div className="flex items-center gap-2">
                        <Lock size={15} className="text-amber-500 shrink-0" />
                        <div>
                          <span className="block text-xs font-black">Modo de Desbloqueio das Fases</span>
                          <span className="block text-[10px] text-opaco">
                            Escolha se os tópicos abrem em sequência ou se ficam livres para explorar
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        {(
                          [
                            { id: 'sequential', label: 'Sequencial', sub: '1 por 1 (Padrão)' },
                            { id: 'topics_free', label: 'Tópicos Livres', sub: 'Níveis em ordem' },
                            { id: 'all_free', label: 'Tudo Livre', sub: 'Acesso aberto' },
                          ] as Array<{ id: UnlockMode; label: string; sub: string }>
                        ).map((opt) => {
                          const currentMode: UnlockMode =
                            rules.unlockMode || (rules.requireSequential ? 'sequential' : 'all_free');
                          const active = currentMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-active={active ? 'true' : 'false'}
                              data-tone="amber"
                              onClick={() => {
                                setPreset('custom');
                                setRules((prev) => ({
                                  ...prev,
                                  unlockMode: opt.id,
                                  requireSequential: opt.id !== 'all_free',
                                }));
                              }}
                              className={`rk-gm-segment p-2 rounded-lg border text-center transition-all cursor-pointer ${
                                active
                                  ? 'bg-amber-500 text-slate-950 border-amber-500 font-black'
                                  : isLight
                                  ? 'bg-fundo border-borda text-opaco hover:text-texto'
                                  : 'bg-black/15 border-white/10 text-opaco hover:text-texto'
                              }`}
                            >
                              <span className="block text-[11px] font-black">{opt.label}</span>
                              <span
                                className={`rk-gm-segment-sub block text-[9px] ${
                                  active ? 'text-slate-900/80' : 'text-opaco'
                                }`}
                              >
                                {opt.sub}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateRule('adaptiveRebalanceOnRepeat', !rules.adaptiveRebalanceOnRepeat)
                      }
                      className={`rk-gm-toggle-row p-3 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer transition-all ${inputSurface}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <RefreshCw size={16} className="text-sky-500 shrink-0" />
                        <div>
                          <span className="block text-xs font-black">
                            Rebalanceamento por Dificuldade Real
                          </span>
                          <span className="block text-[10px] text-opaco">
                            Ao repetir um assunto, redistribui questões nos níveis usando seu ELO e erros
                          </span>
                        </div>
                      </div>
                      <span
                        data-on={rules.adaptiveRebalanceOnRepeat ? 'true' : 'false'}
                        className={`rk-gm-status-pill px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${
                          rules.adaptiveRebalanceOnRepeat
                            ? 'bg-sky-500/20 text-sky-500'
                            : 'bg-hover text-opaco'
                        }`}
                      >
                        {rules.adaptiveRebalanceOnRepeat ? 'Ativo' : 'Off'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateRule('shuffleFirstRun', !rules.shuffleFirstRun)}
                      className={`rk-gm-toggle-row p-3 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer transition-all ${inputSurface}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Shuffle size={16} className="text-purple-500 shrink-0" />
                        <div>
                          <span className="block text-xs font-black">
                            Embaralhar Lotes na 1ª Passagem
                          </span>
                          <span className="block text-[10px] text-opaco">
                            Distribui questões aleatoriamente nos níveis antes de gerar histórico
                          </span>
                        </div>
                      </div>
                      <span
                        data-on={rules.shuffleFirstRun ? 'true' : 'false'}
                        className={`rk-gm-status-pill px-2.5 py-1 rounded-full text-[10px] font-black uppercase shrink-0 ${
                          rules.shuffleFirstRun
                            ? 'bg-purple-500/20 text-purple-500'
                            : 'bg-hover text-opaco'
                        }`}
                      >
                        {rules.shuffleFirstRun ? 'Ativo' : 'Ordem'}
                      </span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              /* ABA 2: MINHAS JORNADAS */
              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-xs text-opaco">
                    Cada jornada mantém regras e progresso próprios usando os mesmos conteúdos da trilha.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenNewCustomJourney();
                    }}
                    className="rk-gm-btn-accent w-full sm:w-auto justify-center px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm transition-all"
                  >
                    <Plus size={14} /> Nova Personalizada
                  </button>
                </div>

                <div className="flex flex-col gap-2.5">
                  {allJourneys.map((j) => {
                    const isCurrent = j.id === journey.id;
                    return (
                      <div
                        key={j.id}
                        data-active={isCurrent ? 'true' : 'false'}
                        className={`rk-gm-journey-card p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                          isCurrent
                            ? isLight
                              ? 'bg-sky-50 border-sky-500'
                              : 'bg-sky-500/15 border-sky-400'
                            : cardSurface
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                            <span className="font-black text-sm truncate">{j.name}</span>
                            <span
                              className={`rk-gm-badge px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                                j.mode === 'custom'
                                  ? 'bg-amber-500/20 text-amber-500'
                                  : 'bg-sky-500/20 text-sky-500'
                              }`}
                            >
                              {j.mode === 'custom' ? 'Personalizada' : 'Original'}
                            </span>
                            {isCurrent && (
                              <span className="rk-gm-badge-active px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-500 text-white">
                                Ativa
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-opaco">
                            Perfil: {formatPresetLabel(j.preset)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isCurrent && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSwitch(j.id)}
                              className="rk-gm-btn-primary px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer transition-all"
                            >
                              Ativar
                            </button>
                          )}
                          {isCurrent && j.mode === 'custom' && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onEditCurrentCustomJourney();
                              }}
                              className="rk-gm-icon-btn p-2 rounded-xl bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 cursor-pointer transition-all"
                              title="Editar fases desta jornada"
                            >
                              <Edit3 size={15} />
                            </button>
                          )}
                          {j.mode === 'custom' && allJourneys.length > 1 && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleDelete(j.id, j.name)}
                              className="rk-gm-icon-btn-danger p-2 rounded-xl bg-red-500/10 text-red-500 hover:bg-red-500/20 cursor-pointer transition-all"
                              title="Excluir jornada personalizada"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Rodapé */}
        {activeTab === 'rules' && (
          <div
            className={`rk-modal-footer rk-gm-footer p-4 md:p-5 border-t flex items-center justify-end gap-2.5 shrink-0 ${
              isLight ? 'border-borda bg-white' : 'border-white/10 bg-[#0f1823]'
            }`}
          >
            <button
              type="button"
              onClick={onClose}
              className="rk-gm-btn-ghost px-4 py-2.5 rounded-xl text-xs font-bold text-opaco hover:text-texto hover:bg-hover cursor-pointer transition-all"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="rk-gm-btn-primary px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50 transition-all"
            >
              {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              Salvar Regras
            </button>
          </div>
        )}
      </div>
    </div>
  );
}