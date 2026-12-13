'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Check,
  Sparkles,
  RotateCcw,
  Palette,
  Loader2,
  Map as MapIcon,
  Sun,
  Moon,
  Compass,
} from 'lucide-react';
import {
  ISLAND_THEME_LIST,
  detectIslandTheme,
  type IslandArchetype,
  type IslandThemeId,
} from '../utils/islandThemes';
import {
  SYSTEM_THEMES,
  loadSystemTheme,
  saveAndApplySystemTheme,
  getMapThemeBackdrop,
  type SystemThemeId,
} from '../utils/systemThemes';
import { MiniIslandSilhouetteSvg } from './NeighborIslandsLayer';

interface IslandThemePickerModalProps {
  disciplineName?: string | null;
  currentThemeId?: IslandThemeId | null;
  customThemeId?: IslandThemeId | null;
  onSelectTheme?: (themeId: IslandThemeId | null) => Promise<void> | void;
  activeSystemTheme?: SystemThemeId;
  onSelectSystemTheme?: (themeId: SystemThemeId) => void;
  followThemeMapBg?: boolean;
  onToggleFollowThemeMapBg?: (enabled: boolean) => void;
  initialTab?: 'system' | 'island';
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

const SYSTEM_THEME_META_COPY: Record<
  string,
  { subtitle: string; badge: string }
> = {
  dark: {
    subtitle: 'Vidro escuro clássico com contraste suave para longas sessões.',
    badge: 'Clássico',
  },
  light: {
    subtitle: 'Azul-marinho executivo com cartões limpos em fundo gelo.',
    badge: 'Executivo',
  },
  gameshow: {
    subtitle: 'Palco dourado, roxo real e botões 3D de alto impacto.',
    badge: '3D Show',
  },
  neopop: {
    subtitle: 'Contornos marcantes em estilo HQ com turquesa e violeta.',
    badge: 'HQ Pop',
  },
  duel: {
    subtitle: 'Petróleo profundo com destaque esmeralda em relevo arcade.',
    badge: 'Arcade',
  },
  cyber: {
    subtitle: 'Obsidiana tática com grade ciano neon e brilho HUD.',
    badge: 'HUD Neon',
  },
};

export default function IslandThemePickerModal({
  disciplineName,
  currentThemeId,
  customThemeId,
  onSelectTheme,
  activeSystemTheme,
  onSelectSystemTheme,
  followThemeMapBg = false,
  onToggleFollowThemeMapBg,
  initialTab = 'system',
  onClose,
}: IslandThemePickerModalProps) {
  const hasIslandContext = Boolean(disciplineName && onSelectTheme);
  const [activeTab, setActiveTab] = useState<'system' | 'island'>(
    initialTab === 'island' && hasIslandContext ? 'island' : 'system'
  );
  const [localSystemTheme, setLocalSystemTheme] = useState<SystemThemeId>(() =>
    activeSystemTheme || loadSystemTheme()
  );
  const [activeFilter, setActiveFilter] = useState<'all' | IslandArchetype>('all');
  const [savingId, setSavingId] = useState<string | null>(null);
  const filterRailRef = useRef<HTMLDivElement | null>(null);

  const resolvedSystemTheme = activeSystemTheme || localSystemTheme;

  const autoTheme = useMemo(
    () => (disciplineName ? detectIslandTheme(disciplineName) : null),
    [disciplineName]
  );

  const filteredThemes = useMemo(() => {
    if (activeFilter === 'all') return ISLAND_THEME_LIST;
    return ISLAND_THEME_LIST.filter((t) => t.archetype === activeFilter);
  }, [activeFilter]);

  const handleChooseSystemTheme = (themeId: SystemThemeId) => {
    if (onSelectSystemTheme) {
      onSelectSystemTheme(themeId);
    } else {
      saveAndApplySystemTheme(themeId);
    }
    setLocalSystemTheme(themeId);
  };

  const handleChooseIslandTheme = async (themeId: IslandThemeId | null) => {
    if (!onSelectTheme || savingId) return;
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
        className="rk-tm-shell w-full max-w-4xl max-h-[88dvh] flex flex-col rounded-3xl bg-[#081325]/96 border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.75)] overflow-hidden text-white"
      >
        {/* Cabeçalho do Modal */}
        <div className="rk-tm-header px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 bg-white/[0.02]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="rk-tm-header-icon w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-indigo-500/25 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Palette size={19} className="text-cyan-300" />
            </div>
            <div className="min-w-0">
              <span className="rk-tm-kicker text-[9.5px] font-black uppercase tracking-[0.16em] text-cyan-300 block">
                {activeTab === 'system'
                  ? 'Aparência Global do Aplicativo'
                  : 'Personalizar Mapa da Ilha'}
              </span>
              <h2 className="rk-tm-title text-sm sm:text-base font-black text-white truncate">
                {activeTab === 'system'
                  ? 'Temas & Visual do Sistema'
                  : disciplineName || 'Cenário da Ilha'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'island' && hasIslandContext && customThemeId && (
              <button
                type="button"
                disabled={Boolean(savingId)}
                onClick={() => handleChooseIslandTheme(null)}
                className="rk-tm-restore-btn h-9 px-3 rounded-xl bg-amber-400/12 hover:bg-amber-400/20 border border-amber-300/35 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title={
                  autoTheme
                    ? `Voltar ao tema automático (${autoTheme.name})`
                    : 'Voltar ao tema automático'
                }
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
              className="rk-tm-close-btn w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Fechar"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Navegação em 2 Guias (Tema Geral × Mapa da Ilha) */}
        <div className="rk-tm-tabs-bar px-5 py-2.5 border-b border-white/10 flex items-center gap-2 shrink-0 bg-[#060f1d]/80">
          <button
            type="button"
            onClick={() => setActiveTab('system')}
            data-active={activeTab === 'system' ? 'true' : 'false'}
            className={`rk-tm-tab flex-1 sm:flex-none h-9 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer border ${
              activeTab === 'system'
                ? 'bg-cyan-400/18 border-cyan-300/60 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/10 text-slate-300'
            }`}
          >
            <Sparkles size={14} />
            <span>Tema do Sistema</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('island')}
            data-active={activeTab === 'island' ? 'true' : 'false'}
            className={`rk-tm-tab flex-1 sm:flex-none h-9 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer border ${
              activeTab === 'island'
                ? 'bg-cyan-400/18 border-cyan-300/60 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/10 text-slate-300'
            }`}
          >
            <MapIcon size={14} />
            <span>Mapa da Ilha</span>
            {hasIslandContext && (
              <span className="rk-tm-tab-pill px-1.5 py-0.5 rounded-md bg-white/10 text-[9.5px] font-black tabular-nums">
                25
              </span>
            )}
          </button>
        </div>

        {/* =============================================================== */}
        {/* GUIA 1: TEMA GERAL DO SISTEMA (SINCRONIZADO COM O DASHBOARD)    */}
        {/* =============================================================== */}
        {activeTab === 'system' ? (
          <div className="rk-tm-body flex-1 overflow-y-auto rk-gamified-scroll p-4 sm:p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {SYSTEM_THEMES.map((t) => {
                const isSelected = resolvedSystemTheme === t.id;
                const copy = SYSTEM_THEME_META_COPY[t.id] || {
                  subtitle: 'Paleta completa aplicada ao Dashboard, Players e Mapa.',
                  badge: t.basePolarity === 'light' ? 'Claro' : 'Escuro',
                };
                const isLightBase = t.basePolarity === 'light';

                return (
                  <button
                    key={t.id}
                    type="button"
                    data-selected={isSelected ? 'true' : 'false'}
                    onClick={() => handleChooseSystemTheme(t.id)}
                    className={`rk-tm-card group relative rounded-2xl border p-3.5 text-left transition-all cursor-pointer flex flex-col overflow-hidden ${
                      isSelected
                        ? 'bg-cyan-400/12 border-cyan-300 ring-2 ring-cyan-400/35'
                        : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10 hover:border-white/25'
                    }`}
                  >
                    {/* Miniatura do Layout Real do Tema */}
                    <div
                      className="rk-tm-sys-preview relative w-full h-[106px] rounded-xl overflow-hidden border border-black/20 mb-3 p-2.5 flex flex-col justify-between transition-transform duration-300 group-hover:scale-[1.02]"
                      style={{ background: t.previewBg }}
                    >
                      {/* Mini Barra Superior */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-5 h-5 rounded-lg border border-black/25 shadow-sm"
                            style={{ background: t.previewAccent }}
                          />
                          <span
                            className="h-2 w-16 rounded-full opacity-80"
                            style={{
                              background: isLightBase ? '#0f172a' : '#f8fafc',
                            }}
                          />
                        </div>

                        {isSelected ? (
                          <span className="w-6 h-6 rounded-full bg-emerald-400 text-slate-950 border border-black/25 flex items-center justify-center shadow-md">
                            <Check size={13} strokeWidth={3} />
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-sm border border-white/20 text-[9px] font-black uppercase tracking-wider text-white">
                            {copy.badge}
                          </span>
                        )}
                      </div>

                      {/* Mini Cartões + Botão de Acento */}
                      <div className="flex items-end justify-between gap-2 mt-auto">
                        <div className="flex-1 flex flex-col gap-1.5">
                          <span
                            className="h-2.5 w-3/4 rounded-full opacity-45"
                            style={{
                              background: isLightBase ? '#0f172a' : '#ffffff',
                            }}
                          />
                          <span
                            className="h-2 w-1/2 rounded-full opacity-30"
                            style={{
                              background: isLightBase ? '#0f172a' : '#ffffff',
                            }}
                          />
                        </div>
                        <span
                          className="px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider border border-black/25 shadow-sm shrink-0"
                          style={{
                            background: t.previewAccent,
                            color:
                              t.id === 'gameshow' || t.id === 'duel'
                                ? '#0f172a'
                                : '#ffffff',
                          }}
                        >
                          {isSelected ? 'Ativo' : 'Usar'}
                        </span>
                      </div>
                    </div>

                    {/* Nome + Polaridade + Descrição */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="rk-tm-card-title text-xs sm:text-[13px] font-black text-white leading-tight truncate">
                          {t.name}
                        </p>
                        <p className="rk-tm-card-sub text-[10.5px] font-medium text-slate-400 leading-snug mt-1 line-clamp-2">
                          {copy.subtitle}
                        </p>
                      </div>
                      <span
                        className="rk-tm-polarity-icon w-6 h-6 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center shrink-0 text-slate-300"
                        title={isLightBase ? 'Base Clara' : 'Base Escura'}
                      >
                        {isLightBase ? <Sun size={12} /> : <Moon size={12} />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            {/* Opção opcional: Fundo do mapa acompanhar o tema ativo (padrão: desligado) */}
            {onToggleFollowThemeMapBg && (
              <div className="rk-tm-bg-sync-bar px-5 py-3 border-b border-white/10 bg-[#060f1d]/85 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="rk-tm-bg-swatch w-8 h-8 rounded-xl border border-white/25 shrink-0 shadow-sm"
                    style={{
                      background: followThemeMapBg
                        ? getMapThemeBackdrop(resolvedSystemTheme).swatch
                        : 'radial-gradient(circle at 35% 35%, #0e4a6f 0%, #051629 100%)',
                    }}
                  />
                  <div className="min-w-0">
                    <p className="rk-tm-bg-sync-title text-xs font-black text-white leading-tight truncate">
                      Fundo do mapa acompanha o tema
                    </p>
                    <p className="rk-tm-bg-sync-sub text-[10.5px] font-semibold text-slate-400 leading-tight truncate mt-0.5">
                      {followThemeMapBg
                        ? 'Ativo — fundo e rotas adaptados à paleta do tema atual'
                        : 'Padrão — mantém o oceano original de cada bioma'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={followThemeMapBg}
                  data-on={followThemeMapBg ? 'true' : 'false'}
                  onClick={() => onToggleFollowThemeMapBg(!followThemeMapBg)}
                  className={`rk-tm-switch relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-all cursor-pointer ${
                    followThemeMapBg
                      ? 'bg-cyan-400 border-cyan-300'
                      : 'bg-white/10 border-white/20'
                  }`}
                  title="Alternar fundo do mapa entre oceano do bioma e paleta do tema"
                >
                  <span
                    className={`rk-tm-switch-thumb inline-block h-5 w-5 rounded-full bg-white shadow-md transition-transform ${
                      followThemeMapBg ? 'translate-x-6' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            )}

            {!hasIslandContext ? (
          /* Estado informativo quando aberto a partir do Arquipélago */
          <div className="rk-tm-body flex-1 flex flex-col items-center justify-center text-center p-8 sm:p-12">
            <div className="rk-tm-empty-icon w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center mb-4">
              <Compass size={26} className="text-cyan-300" />
            </div>
            <h3 className="rk-tm-card-title text-base font-black text-white">
              Entre em uma disciplina primeiro
            </h3>
            <p className="rk-tm-card-sub text-xs sm:text-sm text-slate-400 max-w-md mt-1.5 leading-relaxed">
              Você está na visão geral do Arquipélago. Abra qualquer ilha de disciplina para
              personalizar o bioma e a arquitetura dela entre os 25 cenários 2.5D disponíveis.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('system')}
              className="rk-tm-empty-cta mt-5 h-9 px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-300/50 text-cyan-200 text-xs font-black cursor-pointer transition-all"
            >
              Voltar para Tema do Sistema
            </button>
          </div>
        ) : (
          /* =============================================================== */
          /* GUIA 2: PERSONALIZAÇÃO DO MAPA DA ILHA (25 CENÁRIOS 2.5D)       */
          /* =============================================================== */
          <>
            {/* Filtros por Arquétipo Geográfico — Scrollbar 100% Oculta */}
            <div
              ref={filterRailRef}
              onWheel={(e) => {
                const el = filterRailRef.current;
                if (!el || el.scrollWidth <= el.clientWidth) return;
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  e.preventDefault();
                  el.scrollLeft += e.deltaY;
                }
              }}
              className="rk-tm-filters-bar rk-hide-scroll px-5 py-3 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto touch-pan-x shrink-0 bg-[#060f1d]/70"
            >
              {ARCHETYPE_FILTERS.map((f) => {
                const active = activeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-active={active ? 'true' : 'false'}
                    onClick={() => setActiveFilter(f.id)}
                    className={`rk-tm-filter-chip h-8 px-3 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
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
            <div className="rk-tm-body flex-1 overflow-y-auto rk-gamified-scroll p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredThemes.map((t) => {
                  const isSelected = currentThemeId === t.id;
                  const isAutoMatch = autoTheme?.id === t.id;
                  const isBusy = savingId === t.id;

                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-selected={isSelected ? 'true' : 'false'}
                      disabled={Boolean(savingId)}
                      onClick={() => handleChooseIslandTheme(t.id)}
                      className={`rk-tm-card group relative rounded-2xl border p-3 text-left transition-all cursor-pointer flex flex-col overflow-hidden ${
                        isSelected
                          ? 'bg-cyan-400/12 border-cyan-300 ring-2 ring-cyan-400/35'
                          : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10 hover:border-white/25'
                      }`}
                    >
                      {/* Preview visual 2.5D real da ilha */}
                      <div
                        className="rk-tm-island-preview relative w-full h-[110px] rounded-xl overflow-hidden flex items-center justify-center border border-white/10 mb-2.5"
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
                          <span className="rk-tm-check-badge absolute top-2 right-2 w-6 h-6 rounded-full bg-cyan-400 text-slate-950 flex items-center justify-center shadow-lg">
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
                          <p className="rk-tm-card-title text-xs font-black text-white leading-tight truncate">
                            {t.name}
                          </p>
                          <p className="rk-tm-card-sub text-[10.5px] font-semibold text-slate-400 truncate mt-0.5">
                            {t.label}
                          </p>
                        </div>
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5 border border-black/25 shadow-sm"
                          style={{ backgroundColor: t.palette.primary }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
          </>
        )}

        {/* Rodapé informativo */}
        <div className="rk-tm-footer px-5 py-2.5 border-t border-white/10 bg-[#060f1d]/80 flex items-center justify-between gap-2 text-[10.5px] text-slate-400 font-semibold shrink-0">
          {activeTab === 'system' ? (
            <>
              <span className="truncate">
                O tema escolhido aplica imediatamente em{' '}
                <strong className="rk-tm-footer-strong text-slate-200">
                  todo o aplicativo
                </strong>
                .
              </span>
              <span className="rk-tm-footer-tag shrink-0 text-slate-500">
                Sincronizado com o Dashboard
              </span>
            </>
          ) : (
            <>
              <span className="truncate">
                Detecção automática desta disciplina:{' '}
                <strong className="rk-tm-footer-strong text-slate-200">
                  {autoTheme?.name || 'Padrão'}
                </strong>
              </span>
              <span className="rk-tm-footer-tag shrink-0 text-slate-500">
                Salvo na jornada ativa
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}