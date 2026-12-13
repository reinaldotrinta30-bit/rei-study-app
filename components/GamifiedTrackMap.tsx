'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  Crown,
  Star,
  Lock,
  Check,
  Trophy,
  Landmark,
  Shield,
  Scale,
  BookOpen,
  Calculator,
  Cpu,
  Compass,
  Sparkles,
  Loader2,
  Sliders,
  ChevronRight,
  Target,
  Zap,
  Flame,
  Plus,
  Award,
  Navigation,
  Map as MapIcon,
  LogOut,
  ChevronDown,
  Palette,
} from 'lucide-react';
import {
  buildGamifiedMap,
  GamifiedMapData,
  ComputedWorld,
  ComputedStage,
  BiomeMeta,
  GamifiedRunContext,
  ReviewMission,
  PendingCelebration,
  GamificationMedal,
  resetStageCheckpoint,
  switchActiveJourney,
  setDisciplineThemeOverride,
} from '../utils/gamificationEngine';
import { detectIslandTheme, type IslandThemeId } from '../utils/islandThemes';
import {
  getMapThemeBackdrop,
  loadMapBgFollowTheme,
  loadSystemTheme,
  saveMapBgFollowTheme,
  type SystemThemeId,
} from '../utils/systemThemes';
import GamifiedStagePanel from './GamifiedStagePanel';
import GamifiedMapViewport from './GamifiedMapViewport';
import GamifiedArchipelagoMap from './GamifiedArchipelagoMap';
import GamifiedMapScenery, { getScenicPalette } from './GamifiedMapScenery';
import GamificationConfigModal from './GamificationConfigModal';
import CustomJourneyBuilder from './CustomJourneyBuilder';
import GamificationRewardsModal from './GamificationRewardsModal';
import GamificationCelebrationModal from './GamificationCelebrationModal';
import IslandThemePickerModal from './IslandThemePickerModal';

interface GamifiedTrackMapProps {
  trackId: string;
  trackName?: string;
  theme: 'dark' | 'light';
  systemTheme?: SystemThemeId;
  onSelectSystemTheme?: (themeId: SystemThemeId) => void;
  onExit?: () => void;
  onQuickStart: (
    module: string,
    folderType: string,
    folderId: string,
    extraConfig?: any
  ) => void;
  onOpenConfig?: () => void;
}

const BiomeIcon: React.FC<{ iconKey: BiomeMeta['iconKey']; size?: number; className?: string }> = ({
  iconKey,
  size = 20,
  className = '',
}) => {
  switch (iconKey) {
    case 'finance':
      return <Landmark size={size} className={className} />;
    case 'social':
      return <Shield size={size} className={className} />;
    case 'law':
      return <Scale size={size} className={className} />;
    case 'language':
      return <BookOpen size={size} className={className} />;
    case 'math':
      return <Calculator size={size} className={className} />;
    case 'tech':
      return <Cpu size={size} className={className} />;
    case 'world':
      return <Compass size={size} className={className} />;
    default:
      return <Crown size={size} className={className} />;
  }
};

// Serpentina alternada com folga garantida nas duas laterais (evita recorte de placa no mobile e no PC)
function getNodeXPercent(idx: number): number {
  const wave = [24, 74, 28, 72];
  return wave[idx % wave.length];
}

export default function GamifiedTrackMap({
  trackId,
  trackName,
  theme,
  systemTheme,
  onSelectSystemTheme,
  onExit,
  onQuickStart,
  onOpenConfig,
}: GamifiedTrackMapProps) {
  const isLight = theme === 'light';
  const [mapData, setMapData] = useState<GamifiedMapData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeWorldId, setActiveWorldId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem(`reino_gamified_world_${trackId}`) || null;
    }
    return null;
  });
  const [selectedStageKey, setSelectedStageKey] = useState<string | null>(null);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isEditingCurrentJourney, setIsEditingCurrentJourney] = useState(false);
  const [rewardsModalTab, setRewardsModalTab] = useState<'medals' | 'missions' | null>(null);
  const [activeCelebration, setActiveCelebration] = useState<PendingCelebration | null>(null);
  const [newlyUnlockedMedals, setNewlyUnlockedMedals] = useState<GamificationMedal[]>([]);
  const [isJourneyMenuOpen, setIsJourneyMenuOpen] = useState(false);
  const [isThemePickerOpen, setIsThemePickerOpen] = useState(false);
  const [followThemeMapBg, setFollowThemeMapBg] = useState<boolean>(() =>
    loadMapBgFollowTheme()
  );
  const [liveSystemTheme, setLiveSystemTheme] = useState<SystemThemeId>(() =>
    systemTheme || loadSystemTheme()
  );

  useEffect(() => {
    if (systemTheme) setLiveSystemTheme(systemTheme);
  }, [systemTheme]);

  useEffect(() => {
    const handleSystemThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ systemTheme?: SystemThemeId }>).detail;
      if (detail?.systemTheme) setLiveSystemTheme(detail.systemTheme);
    };
    window.addEventListener('reino_system_theme_updated', handleSystemThemeEvent);
    return () =>
      window.removeEventListener('reino_system_theme_updated', handleSystemThemeEvent);
  }, []);

  useEffect(() => {
    const handleMapBgEvent = (e: Event) => {
      const enabled = Boolean((e as CustomEvent<boolean>).detail);
      setFollowThemeMapBg(enabled);
    };
    window.addEventListener('reino_map_bg_follow_updated', handleMapBgEvent);
    return () => window.removeEventListener('reino_map_bg_follow_updated', handleMapBgEvent);
  }, []);

  const handleToggleFollowThemeMapBg = useCallback((enabled: boolean) => {
    setFollowThemeMapBg(enabled);
    saveMapBgFollowTheme(enabled);
  }, []);

  const resolvedSysTheme = systemTheme || liveSystemTheme;
  const activeMapBackdrop =
    followThemeMapBg && resolvedSysTheme !== 'light'
      ? getMapThemeBackdrop(resolvedSysTheme)
      : null;

  const activeNodeRef = useRef<HTMLButtonElement | null>(null);

  // Fecha o menu de jornadas ao clicar fora ou apertar Esc
  useEffect(() => {
    if (!isJourneyMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-journey-menu="true"]')) {
        setIsJourneyMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsJourneyMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isJourneyMenuOpen]);

  const formatPresetLabel = (preset: string) => {
    if (preset === 'flexible') return 'Flexível';
    if (preset === 'balanced') return 'Equilibrada';
    if (preset === 'challenging') return 'Desafiadora';
    return 'Personalizada';
  };

  const loadMap = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await buildGamifiedMap(trackId);
      setMapData(data);

      // Detecta medalhas recém-desbloqueadas
      const seenKey = `reino_gamified_seen_medals_${trackId}`;
      const previouslySeen: string[] = (() => {
        try {
          return JSON.parse(localStorage.getItem(seenKey) || '[]');
        } catch {
          return [];
        }
      })();
      const unlockedNow = data.medals.filter((m) => m.unlocked);
      const freshMedals = unlockedNow.filter((m) => !previouslySeen.includes(m.id));
      if (unlockedNow.length > 0) {
        try {
          localStorage.setItem(seenKey, JSON.stringify(unlockedNow.map((m) => m.id)));
        } catch {}
      }

      // Dispara modal de celebração se houve conclusão ao sair do player
      try {
        const rawPending = sessionStorage.getItem('reino_gamified_pending_celebration');
        if (rawPending) {
          const parsed: PendingCelebration = JSON.parse(rawPending);
          if (parsed.journeyId === data.journey.id) {
            sessionStorage.removeItem('reino_gamified_pending_celebration');
            setNewlyUnlockedMedals(freshMedals);
            setActiveCelebration(parsed);
          }
        }
      } catch {}

      setActiveWorldId((prev) => {
        if (prev && data.worlds.some((w) => w.disciplineId === prev)) return prev;
        if (data.worlds.length === 1) return data.worlds[0].disciplineId;
        return null;
      });
    } catch (err) {
      console.error('Erro ao carregar mapa gamificado:', err);
    } finally {
      setIsLoading(false);
    }
  }, [trackId]);

  useEffect(() => {
    loadMap();
  }, [loadMap]);

  useEffect(() => {
    const handleUpdate = () => loadMap();
    window.addEventListener('reino_gamification_updated', handleUpdate);
    return () => window.removeEventListener('reino_gamification_updated', handleUpdate);
  }, [loadMap]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (activeWorldId) {
        sessionStorage.setItem(`reino_gamified_world_${trackId}`, activeWorldId);
      } else {
        sessionStorage.removeItem(`reino_gamified_world_${trackId}`);
      }
    }
  }, [activeWorldId, trackId]);

  const activeWorld: ComputedWorld | null =
    mapData?.worlds.find((w) => w.disciplineId === activeWorldId) || null;

  const worldAllStages: ComputedStage[] = activeWorld
    ? activeWorld.bossStage
      ? [...activeWorld.stages, activeWorld.bossStage]
      : activeWorld.stages
    : [];

  useEffect(() => {
    if (!activeWorld || worldAllStages.length === 0) {
      setSelectedStageKey(null);
      return;
    }
    const stillExists = worldAllStages.some((s) => s.stageKey === selectedStageKey);
    if (!stillExists) {
      const target =
        worldAllStages.find((s) => s.status === 'in_progress') ||
        worldAllStages.find((s) => s.status === 'available') ||
        worldAllStages[worldAllStages.length - 1];
      setSelectedStageKey(target.stageKey);
    }
  }, [activeWorldId, mapData]);

  useEffect(() => {
    if (!activeWorldId) return;
    const t = setTimeout(() => {
      activeNodeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 200);
    return () => clearTimeout(t);
  }, [activeWorldId]);

  const selectedStage =
    worldAllStages.find((s) => s.stageKey === selectedStageKey) || worldAllStages[0] || null;

  const selectedStageIdx = selectedStage
    ? worldAllStages.findIndex((s) => s.stageKey === selectedStage.stageKey)
    : -1;
  const nextStageTitle =
    selectedStageIdx >= 0 && selectedStageIdx < worldAllStages.length - 1
      ? worldAllStages[selectedStageIdx + 1].title
      : null;

  const handleLaunchStage = (
    stage: ComputedStage,
    launchMode: 'mix' | 'questions' | 'flashcards'
  ) => {
    if (!mapData) return;

    const qIds =
      stage.status === 'in_progress' ? stage.remainingQuestionIds : stage.allQuestionIds;
    const fIds =
      stage.status === 'in_progress' ? stage.remainingFlashcardIds : stage.allFlashcardIds;

    const gamifiedRun: GamifiedRunContext = {
      journeyId: mapData.journey.id,
      stageKey: stage.stageKey,
      stageTitle: stage.title,
      isBoss: stage.isBoss,
      disciplineId: stage.disciplineId,
      topicId: stage.topicId,
      levelIndex: stage.levelIndex,
      queueQuestionIds: stage.allQuestionIds,
      queueFlashcardIds: stage.allFlashcardIds,
      rules: mapData.journey.rules,
    };

    setIsMobileDrawerOpen(false);

    if (launchMode === 'questions' && qIds.length > 0) {
      onQuickStart('questions', 'custom_list', qIds.join(','), { gamifiedRun });
      return;
    }

    if (launchMode === 'flashcards' && fIds.length > 0) {
      onQuickStart('flashcards', 'custom_list', fIds.join(','), { gamifiedRun });
      return;
    }

    const combinedIds = [...qIds, ...fIds];
    if (combinedIds.length === 0) return;

    if (fIds.length === 0) {
      onQuickStart('questions', 'custom_list', qIds.join(','), { gamifiedRun });
    } else if (qIds.length === 0) {
      onQuickStart('flashcards', 'custom_list', fIds.join(','), { gamifiedRun });
    } else {
      const mixPayload = JSON.stringify({
        currentIndex: 0,
        queue: [
          {
            isAvulso: true,
            preserveOrder: true,
            itemIds: combinedIds.join(','),
            discName: stage.title,
          },
        ],
      });
      onQuickStart('simulado_misto', 'smart_mix', mixPayload, { gamifiedRun });
    }
  };

  const handleLaunchReviewMission = (mission: ReviewMission) => {
    if (mission.launchType === 'questions' && mission.questionIds.length > 0) {
      onQuickStart('questions', 'custom_list', mission.questionIds.join(','));
      return;
    }
    if (mission.launchType === 'flashcards' && mission.flashcardIds.length > 0) {
      onQuickStart('flashcards', 'custom_list', mission.flashcardIds.join(','));
      return;
    }
    if (mission.itemIds.length > 0) {
      const mixPayload = JSON.stringify({
        currentIndex: 0,
        queue: [
          {
            isAvulso: true,
            preserveOrder: true,
            itemIds: mission.itemIds.join(','),
            discName: mission.title,
          },
        ],
      });
      onQuickStart('simulado_misto', 'smart_mix', mixPayload);
    }
  };

  const handleResetCheckpoint = async (stage: ComputedStage) => {
    if (!mapData) return;
    if (
      !window.confirm(
        'Reiniciar o progresso parcial desta rodada? Suas estrelas e histórico de Especialista serão mantidos.'
      )
    ) {
      return;
    }
    await resetStageCheckpoint(mapData.journey.id, stage.stageKey);
    await loadMap();
  };

  const handleSwitchJourney = async (journeyId: string) => {
    await switchActiveJourney(trackId, journeyId);
    setActiveWorldId(null);
    await loadMap();
  };

  // Tela de carregamento imersiva
  if (isLoading || !mapData) {
    return (
      <div className="fixed inset-0 z-[120] bg-[#081221] text-white flex flex-col items-center justify-center gap-3">
        <Loader2 size={36} className="animate-spin text-sky-400" />
        <span className="text-sm font-bold text-slate-300 tracking-wide">
          Carregando mundo da jornada...
        </span>
      </div>
    );
  }

  const hudBiome = activeWorld ? activeWorld.biome : mapData.trackBiome;
  const scenicPalette = getScenicPalette(hudBiome.iconKey);
  const hudTitle = activeWorld
    ? activeWorld.name
    : trackName || mapData.journey.name;
  const hudCompleted = activeWorld
    ? activeWorld.completedStages
    : mapData.summary.completedStages;
  const hudTotal = activeWorld ? activeWorld.totalStages : mapData.summary.totalStages;
  const hudPercent = activeWorld
    ? activeWorld.progressPercent
    : mapData.summary.overallPercent;
  const hudStars = activeWorld ? activeWorld.earnedStars : mapData.summary.totalStars;
  const hudMaxStars = activeWorld ? activeWorld.maxStars : mapData.summary.maxStars;
  const roundedXp = Math.round(mapData.summary.userElo);

  // =========================================================================
  // RENDER: VISÃO DE FASES DO MUNDO (FULL-BLEED 2.5D + PAINEL GLASS À DIREITA)
  // =========================================================================
  const renderWorldStagesView = (world: ComputedWorld) => {
    return (
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* MAPA 2D EXPLORÁVEL (PAN 360° + ZOOM + BIFURCAÇÕES + ILHAS VIZINHAS) */}
        <GamifiedMapViewport
          world={world}
          stages={worldAllStages}
          themeBackdrop={activeMapBackdrop}
          selectedStageKey={selectedStage?.stageKey || null}
          onSelectStage={(stageKey) => {
            setSelectedStageKey(stageKey);
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              setIsMobileDrawerOpen(true);
            }
          }}
          allWorlds={mapData.worlds}
          onSwitchWorld={(disciplineId) => {
            setIsMobileDrawerOpen(false);
            setActiveWorldId(disciplineId);
          }}
          onLaunchStage={(stage) => handleLaunchStage(stage, 'mix')}
          disableKeyboardNav={
            isConfigModalOpen ||
            isBuilderOpen ||
            Boolean(rewardsModalTab) ||
            Boolean(activeCelebration) ||
            isThemePickerOpen ||
            isMobileDrawerOpen
          }
        />

        {/* COLUNA LATERAL DIREITA (DESKTOP): PAINEL GLASS DE MISSÃO */}
        <aside className="rk-map-aside hidden lg:flex w-[360px] xl:w-[385px] shrink-0 h-full overflow-y-auto rk-gamified-scroll p-5 border-l border-white/10 bg-[#070f1c]/75 backdrop-blur-2xl flex-col justify-between gap-4">
          <GamifiedStagePanel
            stage={selectedStage}
            biome={world.biome}
            rules={mapData.journey.rules}
            nextStageTitle={nextStageTitle}
            onLaunch={handleLaunchStage}
            onResetCheckpoint={handleResetCheckpoint}
          />

          <div className="px-3 py-2.5 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[10px] font-bold text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
              Concluído
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
              Atual
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
              Especialista
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-500 inline-block" />
              Bloqueado
            </span>
          </div>
        </aside>

        {/* GAVETA INFERIOR MOBILE */}
        {isMobileDrawerOpen && selectedStage && (
          <div className="lg:hidden fixed inset-0 z-[135] flex items-end justify-center">
            <div
              className="absolute inset-0 bg-black/65 backdrop-blur-sm"
              onClick={() => setIsMobileDrawerOpen(false)}
            />
            <div className="rk-map-drawer relative z-10 w-full max-w-lg animate-in slide-in-from-bottom duration-200 max-h-[82dvh] overflow-y-auto rk-gamified-scroll">
              <GamifiedStagePanel
                stage={selectedStage}
                biome={world.biome}
                rules={mapData.journey.rules}
                isMobileDrawer
                nextStageTitle={nextStageTitle}
                onCloseMobile={() => setIsMobileDrawerOpen(false)}
                onLaunch={handleLaunchStage}
                onResetCheckpoint={handleResetCheckpoint}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  // =========================================================================
  // RENDER: OVERWORLD IMERSIVO (SELEÇÃO DE MUNDOS + MISSÕES TÁTICAS)
  // =========================================================================
  const renderOverworld = () => {
    return (
      <GamifiedArchipelagoMap
        worlds={mapData.worlds}
        trackBiome={mapData.trackBiome}
        trackName={trackName || mapData.journey.name}
        themeBackdrop={activeMapBackdrop}
        onSelectWorld={(disciplineId) => setActiveWorldId(disciplineId)}
      />
    );
  };

  return (
    <div
      className="fixed inset-0 z-[120] h-[100dvh] w-screen flex flex-col overflow-hidden text-white"
      style={{ background: scenicPalette.skyBg }}
    >
      {/* ================================================================= */}
      {/* TOP BAR IMERSIVA ULTRA-REFINADA (GLASSMORPHISM)                   */}
      {/* ================================================================= */}
      <header className="rk-map-header relative z-40 shrink-0 bg-[#07101e]/82 backdrop-blur-2xl border-b border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
        {/* Linha 1: Navegação + Título + Ações */}
        <div className="px-3 md:px-6 h-14 md:h-16 flex items-center justify-between gap-2 md:gap-4">
          {/* Esquerda: Voltar/Sair + Título + Seletor de Jornada */}
          <div className="flex items-center gap-2 md:gap-3 max-md:flex-1 min-w-0">
            {activeWorld && mapData.worlds.length > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setActiveWorldId(null);
                  setIsMobileDrawerOpen(false);
                }}
                className="h-9 px-2.5 md:px-3 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/12 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                title="Voltar aos Mundos"
              >
                <ArrowLeft size={15} />
                <span className="hidden sm:inline">Mundos</span>
              </button>
            ) : onExit ? (
              <button
                type="button"
                onClick={onExit}
                className="h-9 px-2.5 md:px-3 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/12 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                title="Sair do Modo Aventura"
              >
                <LogOut size={14} className="rotate-180" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            ) : null}

            <div
              className="w-8 h-8 md:w-9 md:h-9 rounded-xl flex items-center justify-center text-white shrink-0 border border-white/20 shadow-md"
              style={{
                background: `linear-gradient(135deg, ${hudBiome.secondary}, ${hudBiome.primary})`,
              }}
            >
              <BiomeIcon iconKey={hudBiome.iconKey} size={17} />
            </div>

            <div className="max-md:flex-1 min-w-0 flex flex-col justify-center">
              <div className="w-full overflow-x-auto md:overflow-hidden touch-pan-x hide-scrollbar [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <h1 className="text-sm md:text-base font-black text-white tracking-tight leading-tight whitespace-nowrap md:truncate max-md:inline-block max-md:pr-3">
                  {hudTitle}
                </h1>
              </div>
              <span className="text-[10.5px] text-slate-400 font-semibold leading-tight truncate hidden sm:block mt-0.5">
                {hudBiome.label} • {hudCompleted}/{hudTotal} fases ({hudPercent}%)
              </span>
            </div>

            {mapData.allJourneys.length > 1 && (
              <>
                <span className="hidden md:block h-7 w-px bg-white/12 shrink-0 mx-0.5" />
                <div data-journey-menu="true" className="hidden md:block relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsJourneyMenuOpen((prev) => !prev)}
                    className={`h-9 pl-2.5 pr-3 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                      isJourneyMenuOpen
                        ? 'bg-white/[0.13] border-cyan-400/50 shadow-[0_0_0_3px_rgba(34,211,238,0.12)]'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/12 hover:border-white/20'
                    }`}
                    title="Alternar jornada ativa"
                  >
                    <span className="w-6 h-6 rounded-lg bg-amber-400/15 border border-amber-300/25 flex items-center justify-center shrink-0">
                      <MapIcon size={12} className="text-amber-300" />
                    </span>
                    <div className="flex flex-col min-w-0 max-w-[148px]">
                      <span className="text-[8.5px] font-black uppercase tracking-[0.14em] text-slate-400 leading-none">
                        Jornada
                      </span>
                      <span className="text-[11.5px] font-bold text-slate-100 leading-tight truncate mt-0.5">
                        {mapData.journey.name}
                      </span>
                    </div>
                    <ChevronDown
                      size={14}
                      className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                        isJourneyMenuOpen ? 'rotate-180 text-cyan-300' : ''
                      }`}
                    />
                  </button>

                  {isJourneyMenuOpen && (
                    <div className="absolute left-0 top-[calc(100%+8px)] w-68 rounded-2xl bg-[#081325]/96 border border-white/15 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.68)] p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-2.5 py-1.5 flex items-center justify-between">
                        <span className="text-[9.5px] font-black uppercase tracking-[0.16em] text-slate-400">
                          Jornadas da trilha
                        </span>
                        <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                          {mapData.allJourneys.length}
                        </span>
                      </div>

                      <div className="flex flex-col gap-0.5 max-h-60 overflow-y-auto rk-gamified-scroll">
                        {mapData.allJourneys.map((j) => {
                          const isSelected = j.id === mapData.journey.id;
                          return (
                            <button
                              key={j.id}
                              type="button"
                              onClick={() => {
                                setIsJourneyMenuOpen(false);
                                if (!isSelected) handleSwitchJourney(j.id);
                              }}
                              className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-cyan-400/12 border border-cyan-400/35 text-white'
                                  : 'border border-transparent hover:bg-white/[0.07] text-slate-200'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold truncate leading-tight">
                                  {j.name}
                                </p>
                                <span className="text-[10px] text-slate-400 font-semibold">
                                  {j.mode === 'custom' ? 'Personalizada' : 'Original'} •{' '}
                                  {formatPresetLabel(j.preset)}
                                </span>
                              </div>
                              {isSelected ? (
                                <span className="w-5 h-5 rounded-full bg-cyan-400/20 border border-cyan-300/50 flex items-center justify-center shrink-0">
                                  <Check size={11} strokeWidth={3} className="text-cyan-300" />
                                </span>
                              ) : (
                                <span className="w-2 h-2 rounded-full bg-white/15 shrink-0 mr-1.5" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="mt-1.5 pt-1.5 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => {
                            setIsJourneyMenuOpen(false);
                            setIsEditingCurrentJourney(false);
                            setIsBuilderOpen(true);
                          }}
                          className="w-full px-2.5 py-2 rounded-xl text-xs font-bold text-amber-300 hover:bg-amber-400/10 flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <Plus size={14} strokeWidth={2.5} />
                          Nova jornada personalizada
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Centro (Desktop): Barra de Progresso + Pílulas de Métricas */}
          <div className="hidden xl:flex items-center gap-3 px-4 py-1.5 rounded-2xl bg-white/[0.04] border border-white/10">
            <div className="flex items-center gap-2.5 min-w-[155px]">
              <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500 shadow-[0_0_10px_rgba(52,211,153,0.6)]"
                  style={{ width: `${hudPercent}%` }}
                />
              </div>
              <span className="text-xs font-black text-emerald-400 tabular-nums">
                {hudPercent}%
              </span>
            </div>

            <span className="h-4 w-[1px] bg-white/10" />

            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="flex items-center gap-1 text-amber-300" title="Estrelas">
                <Star size={13} className="fill-amber-300" /> {hudStars}/{hudMaxStars}
              </span>
              <span className="flex items-center gap-1 text-orange-400" title="Sequência de dias">
                <Flame size={13} className="fill-orange-400/30" /> {mapData.summary.studyStreakDays}d
              </span>
              <span className="flex items-center gap-1 text-amber-200" title="Fases Especialista">
                <Crown size={13} /> {mapData.summary.specialistStages}
              </span>
              <span className="text-cyan-300 tabular-nums" title="ELO / XP">
                {roundedXp} XP
              </span>
            </div>
          </div>

          {/* Direita: Barra de Ações Sofisticada */}
          <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsThemePickerOpen(true)}
              className="h-9 px-2.5 md:px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/12 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
              title="Alterar Tema do Sistema ou personalizar o Mapa da Ilha"
            >
              <Palette size={15} className="text-cyan-300" />
              <span className="hidden md:inline">Tema</span>
            </button>

            <button
              type="button"
              onClick={() => setRewardsModalTab('medals')}
              className="relative h-9 px-2.5 md:px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/12 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
              title="Medalhas e Missões"
            >
              <Award size={15} className="text-amber-300" />
              <span className="hidden md:inline">Conquistas</span>
              {mapData.reviewMissions.length > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-[#07101e]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenConfig) onOpenConfig();
                else setIsConfigModalOpen(true);
              }}
              className="h-9 px-2.5 md:px-3.5 rounded-xl bg-white/[0.07] hover:bg-white/15 border border-white/12 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
              title="Regras e Lotes"
            >
              <Sliders size={15} className="text-sky-300" />
              <span className="hidden md:inline">Regras</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsEditingCurrentJourney(false);
                setIsBuilderOpen(true);
              }}
              className="max-md:!hidden hidden md:flex h-9 px-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:brightness-110 text-slate-950 font-black text-xs items-center gap-1 transition-all cursor-pointer shadow-[0_4px_16px_rgba(251,191,36,0.35)]"
              title="Criar Jornada Personalizada"
            >
              <Plus size={15} strokeWidth={2.8} />
              <span>Jornada</span>
            </button>

            {/* Botão Sair extra quando estiver dentro de um Mundo (para sair direto ao Dashboard) */}
            {activeWorld && mapData.worlds.length > 1 && onExit && (
              <button
                type="button"
                onClick={onExit}
                className="h-9 w-9 rounded-xl bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 text-slate-400 hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                title="Voltar à lista tradicional"
              >
                <LogOut size={15} />
              </button>
            )}
          </div>
        </div>

            {/* Linha 2 (Apenas < xl): Faixa fina e elegante de progresso + métricas */}
        <div className="xl:hidden px-3 md:px-6 pb-2.5 pt-0.5 flex items-center justify-between gap-2.5 text-[11px] font-bold">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {mapData.allJourneys.length > 1 && (
              <div data-journey-menu="true" className="md:hidden relative shrink-0">
                <button
                  type="button"
                  onClick={() => setIsJourneyMenuOpen((prev) => !prev)}
                  className={`h-6 px-2 rounded-lg border flex items-center gap-1 text-[10px] font-bold transition-all cursor-pointer max-w-[132px] ${
                    isJourneyMenuOpen
                      ? 'bg-white/15 border-cyan-400/50 text-white'
                      : 'bg-white/[0.07] border-white/15 text-slate-200'
                  }`}
                >
                  <MapIcon size={10} className="text-amber-300 shrink-0" />
                  <span className="truncate">{mapData.journey.name}</span>
                  <ChevronDown
                    size={11}
                    className={`text-slate-400 shrink-0 transition-transform ${
                      isJourneyMenuOpen ? 'rotate-180 text-cyan-300' : ''
                    }`}
                  />
                </button>

                {isJourneyMenuOpen && (
                  <div className="absolute left-0 top-[calc(100%+6px)] w-60 rounded-2xl bg-[#081325]/96 border border-white/15 backdrop-blur-2xl shadow-[0_18px_44px_rgba(0,0,0,0.7)] p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="px-2 py-1 text-[9px] font-black uppercase tracking-[0.14em] text-slate-400">
                      Jornadas da trilha
                    </div>
                    <div className="flex flex-col gap-0.5 max-h-52 overflow-y-auto rk-gamified-scroll">
                      {mapData.allJourneys.map((j) => {
                        const isSelected = j.id === mapData.journey.id;
                        return (
                          <button
                            key={j.id}
                            type="button"
                            onClick={() => {
                              setIsJourneyMenuOpen(false);
                              if (!isSelected) handleSwitchJourney(j.id);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-cyan-400/12 border border-cyan-400/35 text-white'
                                : 'border border-transparent hover:bg-white/[0.07] text-slate-200'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-bold truncate leading-tight">
                                {j.name}
                              </p>
                              <span className="text-[9.5px] text-slate-400 font-semibold">
                                {j.mode === 'custom' ? 'Personalizada' : 'Original'} •{' '}
                                {formatPresetLabel(j.preset)}
                              </span>
                            </div>
                            {isSelected && (
                              <Check size={12} strokeWidth={3} className="text-cyan-300 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="flex-1 max-w-[150px] h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                style={{ width: `${hudPercent}%` }}
              />
            </div>
            <span className="text-emerald-400 font-black tabular-nums">{hudPercent}%</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="flex items-center gap-0.5 text-amber-300">
              <Star size={11} className="fill-amber-300" /> {hudStars}/{hudMaxStars}
            </span>
            <span className="flex items-center gap-0.5 text-orange-400">
              <Flame size={11} /> {mapData.summary.studyStreakDays}d
            </span>
            <span className="flex items-center gap-0.5 text-amber-200">
              <Crown size={11} /> {mapData.summary.specialistStages}
            </span>
            <span className="text-cyan-300 tabular-nums">{roundedXp} XP</span>
          </div>
        </div>

      </header>

      {/* CORPO PRINCIPAL IMERSIVO */}
      {activeWorld ? renderWorldStagesView(activeWorld) : renderOverworld()}

      {/* MODAIS (EMPILHADOS ACIMA DO OVERLAY Z-80) */}
      {isConfigModalOpen && mapData && (
        <GamificationConfigModal
          mapData={mapData}
          isLight={isLight}
          onClose={() => setIsConfigModalOpen(false)}
          onChanged={loadMap}
          onOpenNewCustomJourney={() => {
            setIsEditingCurrentJourney(false);
            setIsBuilderOpen(true);
          }}
          onEditCurrentCustomJourney={() => {
            setIsEditingCurrentJourney(true);
            setIsBuilderOpen(true);
          }}
        />
      )}

      {isBuilderOpen && mapData && (
        <CustomJourneyBuilder
          trackId={trackId}
          trackName={trackName}
          isLight={isLight}
          editingJourney={
            isEditingCurrentJourney && mapData.journey.mode === 'custom'
              ? {
                  id: mapData.journey.id,
                  name: mapData.journey.name,
                  preset: mapData.journey.preset,
                  rules: mapData.journey.rules,
                  structure: mapData.journey.structure,
                }
              : null
          }
          onClose={() => setIsBuilderOpen(false)}
          onSaved={async () => {
            setActiveWorldId(null);
            await loadMap();
          }}
        />
      )}

      {rewardsModalTab && mapData && (
        <GamificationRewardsModal
          mapData={mapData}
          isLight={isLight}
          initialTab={rewardsModalTab}
          onClose={() => setRewardsModalTab(null)}
          onLaunchMission={handleLaunchReviewMission}
        />
      )}

      {isThemePickerOpen && mapData && (
        <IslandThemePickerModal
          disciplineName={activeWorld?.name || null}
          currentThemeId={
            activeWorld
              ? activeWorld.biome.themeId || detectIslandTheme(activeWorld.name).id
              : null
          }
          customThemeId={activeWorld?.customThemeId || null}
          activeSystemTheme={systemTheme || liveSystemTheme}
          onSelectSystemTheme={onSelectSystemTheme}
          followThemeMapBg={followThemeMapBg}
          onToggleFollowThemeMapBg={handleToggleFollowThemeMapBg}
          initialTab="system"
          onClose={() => setIsThemePickerOpen(false)}
          onSelectTheme={
            activeWorld
              ? async (themeId) => {
                  await setDisciplineThemeOverride(
                    mapData.journey.id,
                    activeWorld.disciplineId,
                    themeId
                  );
                  await loadMap();
                }
              : undefined
          }
        />
      )}

      {activeCelebration && (
        <GamificationCelebrationModal
          celebration={activeCelebration}
          newlyUnlockedMedals={newlyUnlockedMedals}
          isLight={isLight}
          onClose={() => {
            setActiveCelebration(null);
            setNewlyUnlockedMedals([]);
          }}
        />
      )}
    </div>
  );
}