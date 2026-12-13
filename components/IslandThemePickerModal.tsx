'use client';

import React, { useMemo, useState } from 'react';
import {
  X,
  Check,
  Sparkles,
  RotateCcw,
  Palette,
  Loader2,
} from 'lucide-react';
import {
  ISLAND_THEME_LIST,
  detectIslandTheme,
  type IslandArchetype,
  type IslandThemeId,
} from '../utils/islandThemes';
import { MiniIslandSilhouetteSvg } from './NeighborIslandsLayer';

interface IslandThemePickerModalProps {
  disciplineName: string;
  currentThemeId: IslandThemeId;
  customThemeId?: IslandThemeId | null;
  onSelectTheme: (themeId: IslandThemeId | null) => Promise<void> | void;
  onClose: () => void;
}

const ARCHETYPE_FILTERS: Array<{ id: 'all' | IslandArchetype; label: string }> = [
  { id: 'all', label: 'Todos (25)' },
  { id: 'metropolis', label: 'Metrópole' },
  { id: 'acropolis', label: 'Acrópole' },
  { id: 'fortress', label: 'Fortaleza' },
  { id: 'archipelago_inner', label: 'Arquipélago' },
  { id: 'highlands', label: 'Terras Altas' },
  { id: 'heritage', label: 'Patrimônio' },
];

const ARCHETYPE_LABELS: Record<IslandArchetype, string> = {
  metropolis: 'Metrópole Urbana',
  acropolis: 'Acrópole Clássica',
  fortress: 'Fortaleza',
  archipelago_inner: 'Arquipélago',
  highlands: 'Terras Altas',
  heritage: 'Patrimônio',
};

export default function IslandThemePickerModal({
  disciplineName,
  currentThemeId,
  customThemeId,
  onSelectTheme,
  onClose,
}: IslandThemePickerModalProps) {
  const [activeFilter, setActiveFilter] = useState<'all' | IslandArchetype>('all');
  const [savingId, setSavingId] = useState<string | null>(null);

  const autoTheme = useMemo(
    () => detectIslandTheme(disciplineName),
    [disciplineName]
  );

  const filteredThemes = useMemo(() => {
    if (activeFilter === 'all') return ISLAND_THEME_LIST;
    return ISLAND_THEME_LIST.filter((t) => t.archetype === activeFilter);
  }, [activeFilter]);

  const handleChoose = async (themeId: IslandThemeId | null) => {
    if (savingId) return;
    setSavingId(themeId || 'auto');
    try {
      await onSelectTheme(themeId);
      onClose();
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88dvh] flex flex-col rounded-3xl bg-[#081325]/96 border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.75)] overflow-hidden text-white"
      >
        {/* Cabeçalho do Modal */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 bg-white/[0.02]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-indigo-500/25 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Palette size={19} className="text-cyan-300" />
            </div>
            <div className="min-w-0">
              <span className="text-[9.5px] font-black uppercase tracking-[0.16em] text-cyan-300 block">
                Personalizar Mapa da Ilha
              </span>
              <h2 className="text-sm sm:text-base font-black text-white truncate">
                {disciplineName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {customThemeId && (
              <button
                type="button"
                disabled={Boolean(savingId)}
                onClick={() => handleChoose(null)}
                className="h-9 px-3 rounded-xl bg-amber-400/12 hover:bg-amber-400/20 border border-amber-300/35 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title={`Voltar ao tema automático (${autoTheme.name})`}
              >
                {savingId === 'auto' ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <RotateCcw size={13} />
                )}
                <span className="hidden sm:inline">Restaurar automático</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Fechar"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Filtros por Arquétipo Geográfico */}
        <div className="px-5 py-3 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto shrink-0 bg-[#060f1d]/70">
          {ARCHETYPE_FILTERS.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFilter(f.id)}
                className={`h-8 px-3 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer border ${
                  active
                    ? 'bg-cyan-400/20 border-cyan-300/60 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-slate-300'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Grade de Miniaturas dos 25 Mapas */}
        <div className="flex-1 overflow-y-auto rk-gamified-scroll p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredThemes.map((t) => {
              const isSelected = currentThemeId === t.id;
              const isAutoMatch = autoTheme.id === t.id;
              const isBusy = savingId === t.id;

              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={Boolean(savingId)}
                  onClick={() => handleChoose(t.id)}
                  className={`group relative rounded-2xl border p-3 text-left transition-all cursor-pointer flex flex-col overflow-hidden ${
                    isSelected
                      ? 'bg-cyan-400/12 border-cyan-300 ring-2 ring-cyan-400/35'
                      : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10 hover:border-white/25'
                  }`}
                >
                  {/* Preview visual 2.5D real da ilha */}
                  <div
                    className="relative w-full h-[110px] rounded-xl overflow-hidden flex items-center justify-center border border-white/10 mb-2.5"
                    style={{
                      background: `radial-gradient(ellipse at 50% 45%, ${t.palette.oceanShallow} 0%, ${t.palette.oceanDeep} 85%)`,
                    }}
                  >
                    <div className="transition-transform duration-300 group-hover:scale-105">
                      <MiniIslandSilhouetteSvg
                        theme={t}
                        isSpecialist={false}
                        width={168}
                        height={109}
                      />
                    </div>

                    {/* Selos de estado no canto superior */}
                    <div className="absolute top-2 left-2 flex items-center gap-1">
                      <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[9px] font-black uppercase tracking-wider text-slate-200">
                        {ARCHETYPE_LABELS[t.archetype]}
                      </span>
                    </div>

                    {isSelected && (
                      <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center shadow-lg">
                        {isBusy ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Check size={13} strokeWidth={3} />
                        )}
                      </span>
                    )}

                    {!isSelected && isAutoMatch && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-amber-200 text-[8.5px] font-black uppercase flex items-center gap-0.5 backdrop-blur-md">
                        <Sparkles size={9} /> Auto
                      </span>
                    )}
                  </div>

                  {/* Informações do Tema */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-white leading-tight truncate">
                        {t.name}
                      </p>
                      <p className="text-[10.5px] font-semibold text-slate-400 truncate mt-0.5">
                        {t.label}
                      </p>
                    </div>
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5 border border-white/30 shadow-sm"
                      style={{ backgroundColor: t.palette.primary }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Rodapé informativo */}
        <div className="px-5 py-2.5 border-t border-white/10 bg-[#060f1d]/80 flex items-center justify-between gap-2 text-[10.5px] text-slate-400 font-semibold shrink-0">
          <span className="truncate">
            Detecção automática desta disciplina:{' '}
            <strong className="text-slate-200">{autoTheme.name}</strong>
          </span>
          <span className="shrink-0 text-slate-500">
            Salvo na jornada ativa
          </span>
        </div>
      </div>
    </div>
  );
}