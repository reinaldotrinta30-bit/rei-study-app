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
} from '../utils/gamificationEngine';
import GamifiedStagePanel from './GamifiedStagePanel';
import GamifiedMapScenery, { getScenicPalette } from './GamifiedMapScenery';
import GamificationConfigModal from './GamificationConfigModal';
import CustomJourneyBuilder from './CustomJourneyBuilder';
import GamificationRewardsModal from './GamificationRewardsModal';
import GamificationCelebrationModal from './GamificationCelebrationModal';

interface GamifiedTrackMapProps {
  trackId: string;
  trackName?: string;
  theme: 'dark' | 'light';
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

  const activeNodeRef = useRef<HTMLButtonElement | null>(null);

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
    const NODE_STEP_Y = 166;
    const TOP_PAD = 118;
    const BOTTOM_PAD = 148;
    const canvasHeight = Math.max(
      680,
      TOP_PAD + Math.max(0, worldAllStages.length - 1) * NODE_STEP_Y + BOTTOM_PAD
    );

    const points = worldAllStages.map((stage, idx) => ({
      stage,
      idx,
      xPct: getNodeXPercent(idx),
      xSvg: getNodeXPercent(idx) * 10,
      y: TOP_PAD + idx * NODE_STEP_Y,
    }));

    const firstCurrentIdx = worldAllStages.findIndex(
      (s) => s.status === 'in_progress' || s.status === 'available'
    );

    return (
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* ÁREA PRINCIPAL ROLÁVEL — CENÁRIO 100% FULL-BLEED DE PONTA A PONTA */}
        <div className="flex-1 min-w-0 h-full overflow-y-auto overflow-x-hidden rk-gamified-scroll relative">
          <div className="relative w-full" style={{ height: `${canvasHeight}px` }}>
            {/* CAMADA 1: CENÁRIO ILUSTRADO OCUPANDO 100% DA LARGURA DA TELA */}
            <GamifiedMapScenery
              biome={world.biome}
              canvasHeight={canvasHeight}
              stageCount={worldAllStages.length}
              nodeStepY={NODE_STEP_Y}
              topPad={TOP_PAD}
            />

            {/* CAMADA 2: TRILHA E NÓS CENTRALIZADOS (SEM CORTAR O CENÁRIO AO REDOR) */}
            <div className="relative z-10 w-full max-w-[820px] mx-auto h-full">
              {/* ESTRADA SINUOSA 2.5D EM SVG */}
              <svg
                viewBox={`0 0 1000 ${canvasHeight}`}
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <defs>
                  <filter id="rkRoadGlow">
                    <feGaussianBlur stdDeviation="5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {points.slice(0, -1).map((pt, idx) => {
                  const next = points[idx + 1];
                  const midY = (pt.y + next.y) / 2;
                  const pathD = `M ${pt.xSvg} ${pt.y} C ${pt.xSvg} ${midY}, ${next.xSvg} ${midY}, ${next.xSvg} ${next.y}`;

                  const isDoneSeg =
                    pt.stage.status === 'completed' || pt.stage.status === 'specialist';
                  const isActiveSeg =
                    isDoneSeg &&
                    (next.stage.status === 'available' || next.stage.status === 'in_progress');

                  return (
                    <g key={`seg-${pt.stage.stageKey}`}>
                      {/* Sombra profunda projetada */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke="rgba(2, 6, 23, 0.62)"
                        strokeWidth="34"
                        strokeLinecap="round"
                        transform="translate(0, 8)"
                      />

                      {/* Meio-fio claro sutil */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke={
                          isDoneSeg
                            ? 'rgba(52, 211, 153, 0.45)'
                            : 'rgba(148, 163, 184, 0.22)'
                        }
                        strokeWidth="28"
                        strokeLinecap="round"
                      />

                      {/* Pavimento escuro */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke={isDoneSeg ? '#064e3b' : '#1e293b'}
                        strokeWidth="22"
                        strokeLinecap="round"
                      />

                      {/* Pista central */}
                      {isDoneSeg ? (
                        <>
                          <path
                            d={pathD}
                            fill="none"
                            stroke={pt.stage.status === 'specialist' ? '#fbbf24' : '#34d399'}
                            strokeWidth="10"
                            strokeLinecap="round"
                            filter="url(#rkRoadGlow)"
                          />
                          {isActiveSeg && (
                            <path
                              d={pathD}
                              fill="none"
                              stroke="#ffffff"
                              strokeWidth="3.5"
                              strokeDasharray="10 16"
                              strokeLinecap="round"
                              className="rk-map-path-flow"
                            />
                          )}
                        </>
                      ) : (
                        <path
                          d={pathD}
                          fill="none"
                          stroke="rgba(226, 232, 240, 0.42)"
                          strokeWidth="3.5"
                          strokeDasharray="10 14"
                          strokeLinecap="round"
                        />
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* NÓS 2.5D INTERATIVOS + PLACAS GLASS */}
              {points.map(({ stage, idx, xPct, y }) => {
                const isSelected = selectedStage?.stageKey === stage.stageKey;
                const isCurrentTarget = idx === firstCurrentIdx;
                const isLocked = stage.status === 'locked';
                const isCompleted = stage.status === 'completed';
                const isSpecialist = stage.status === 'specialist';
                const isInProgress = stage.status === 'in_progress';

                const labelOnRight = xPct <= 48;
                const nodeNumber = String(idx + 1).padStart(2, '0');

                let diskStyle: React.CSSProperties = {
                  background: 'linear-gradient(180deg, #64748b 0%, #334155 100%)',
                  boxShadow: '0 8px 0 #1e293b, 0 14px 26px rgba(0,0,0,0.55)',
                  borderColor: 'rgba(255,255,255,0.22)',
                };

                if (isSpecialist) {
                  diskStyle = {
                    background: 'linear-gradient(180deg, #fef08a 0%, #f59e0b 100%)',
                    boxShadow: '0 8px 0 #92400e, 0 0 32px rgba(251, 191, 36, 0.72)',
                    borderColor: '#fef9c3',
                  };
                } else if (isCompleted) {
                  diskStyle = {
                    background: 'linear-gradient(180deg, #4ade80 0%, #059669 100%)',
                    boxShadow: '0 8px 0 #065f46, 0 0 26px rgba(16, 185, 129, 0.58)',
                    borderColor: '#bbf7d0',
                  };
                } else if (isInProgress || isCurrentTarget) {
                  diskStyle = {
                    background: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
                    boxShadow: '0 8px 0 #075985, 0 0 36px rgba(56, 189, 248, 0.8)',
                    borderColor: '#e0f2fe',
                  };
                } else if (stage.isBoss && !isLocked) {
                  diskStyle = {
                    background: 'linear-gradient(180deg, #c084fc 0%, #6d28d9 100%)',
                    boxShadow: '0 8px 0 #4c1d95, 0 0 28px rgba(168, 85, 247, 0.65)',
                    borderColor: '#f3e8ff',
                  };
                } else if (!isLocked) {
                  diskStyle = {
                    background: `linear-gradient(180deg, ${world.biome.primary} 0%, ${world.biome.secondary} 100%)`,
                    boxShadow: '0 8px 0 #0f172a, 0 12px 24px rgba(0,0,0,0.45)',
                    borderColor: 'rgba(255,255,255,0.45)',
                  };
                }

                return (
                  <div
                    key={stage.stageKey}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
                    style={{ left: `${xPct}%`, top: `${y}px` }}
                  >
                    {/* Base de sombra 2.5D */}
                    <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-[78px] h-5 rounded-full bg-black/48 blur-[2px] pointer-events-none" />

                    {/* Aura pulsante */}
                    {(isCurrentTarget || isInProgress) && (
                      <span className="rk-map-node-pulse absolute -inset-3.5 rounded-full pointer-events-none" />
                    )}

                    {/* Anel SVG de progresso parcial */}
                    {isInProgress && (
                      <svg
                        viewBox="0 0 92 92"
                        className="absolute -inset-3 w-[calc(100%+24px)] h-[calc(100%+24px)] -rotate-90 pointer-events-none"
                      >
                        <circle
                          cx="46"
                          cy="46"
                          r="42"
                          fill="none"
                          stroke="rgba(255,255,255,0.16)"
                          strokeWidth="4.5"
                        />
                        <circle
                          cx="46"
                          cy="46"
                          r="42"
                          fill="none"
                          stroke="#7dd3fc"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={`${2 * Math.PI * 42}`}
                          strokeDashoffset={`${2 * Math.PI * 42 * (1 - stage.progressPercent / 100)}`}
                        />
                      </svg>
                    )}

                    {/* Pin acima do nó (sem duplicar o % do card) */}
                    {isSpecialist || stage.isBoss ? (
                      <div className="rk-map-float absolute -top-9 left-1/2 -translate-x-1/2 pointer-events-none">
                        {stage.isBoss ? (
                          <Trophy
                            size={28}
                            className={
                              isLocked
                                ? 'text-slate-400/65'
                                : 'text-amber-300 fill-amber-400/40 drop-shadow-[0_0_14px_rgba(251,191,36,0.9)]'
                            }
                          />
                        ) : (
                          <Crown
                            size={25}
                            className="text-amber-300 fill-amber-400 drop-shadow-[0_0_14px_rgba(251,191,36,0.95)]"
                          />
                        )}
                      </div>
                    ) : isCurrentTarget ? (
                      <div className="rk-map-float absolute -top-9 left-1/2 -translate-x-1/2 pointer-events-none flex flex-col items-center">
                        <span className="px-2.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-[0_4px_14px_rgba(34,211,238,0.65)]">
                          Atual
                        </span>
                        <span className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[5px] border-t-cyan-400" />
                      </div>
                    ) : null}

                    {/* Disco 2.5D */}
                    <button
                      ref={isCurrentTarget ? activeNodeRef : undefined}
                      type="button"
                      onClick={() => {
                        setSelectedStageKey(stage.stageKey);
                        setIsMobileDrawerOpen(true);
                      }}
                      className={`relative w-16 h-16 md:w-[70px] md:h-[70px] rounded-full border-2 flex flex-col items-center justify-center transition-transform cursor-pointer active:translate-y-1 ${
                        isSelected ? 'scale-110 ring-4 ring-white/85' : 'hover:scale-105'
                      }`}
                      style={diskStyle}
                      title={stage.title}
                    >
                      <span className="absolute top-1.5 left-1/2 -translate-x-1/2 w-8 h-2.5 rounded-full bg-white/30 blur-[1px] pointer-events-none" />

                      {isLocked ? (
                        <Lock size={21} className="text-slate-200/80" />
                      ) : isCompleted || isSpecialist ? (
                        <Check
                          size={26}
                          strokeWidth={3.2}
                          className={isSpecialist ? 'text-slate-950' : 'text-white'}
                        />
                      ) : stage.isBoss ? (
                        <Flame size={24} className="text-white" />
                      ) : (
                        <span className="font-black text-lg text-white tracking-tight drop-shadow">
                          {nodeNumber}
                        </span>
                      )}

                      {!isLocked && (
                        <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#091322]/90 border border-white/15 shadow-lg">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              size={10}
                              className={
                                s <= stage.stars
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-slate-600'
                              }
                            />
                          ))}
                        </div>
                      )}
                    </button>

                    {/* Placa Glass da Fase */}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStageKey(stage.stageKey);
                        setIsMobileDrawerOpen(true);
                      }}
                      className={`absolute top-1/2 -translate-y-1/2 w-[min(248px,55vw)] text-left px-3.5 py-2.5 rounded-2xl border backdrop-blur-xl shadow-[0_14px_30px_rgba(0,0,0,0.48)] transition-all cursor-pointer ${
                        labelOnRight ? 'left-[calc(100%+14px)]' : 'right-[calc(100%+14px)]'
                      } ${
                        isSelected
                          ? 'bg-[#091526]/95 border-cyan-400/90 ring-1 ring-cyan-400/40'
                          : isLocked
                          ? 'bg-[#091322]/78 border-white/10 opacity-85 hover:opacity-100'
                          : 'bg-[#0a1628]/90 border-white/20 hover:border-white/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 mb-0.5">
                        <span className="text-[9px] font-black uppercase tracking-[0.14em] text-cyan-300">
                          {stage.isBoss ? 'DESAFIO BOSS' : `FASE ${nodeNumber}`}
                        </span>
                        {isInProgress && (
                          <span className="text-[10px] font-black text-sky-300 tabular-nums">
                            {stage.progressPercent}%
                          </span>
                        )}
                        {isCompleted && stage.bestAccuracy > 0 && (
                          <span className="text-[10px] font-black text-emerald-400 tabular-nums">
                            {stage.bestAccuracy}%
                          </span>
                        )}
                        {isSpecialist && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-300 text-[9px] font-black">
                            ESPECIALISTA
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] sm:text-xs font-bold text-white leading-snug line-clamp-2">
                        {stage.title}
                      </p>

                      {isInProgress && (
                        <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden mt-1.5">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300"
                            style={{ width: `${stage.progressPercent}%` }}
                          />
                        </div>
                      )}

                      <div className="flex items-center gap-2.5 mt-1.5 text-[10px] text-slate-300/80 font-semibold">
                        {stage.totalQuestions > 0 && (
                          <span className="flex items-center gap-1">
                            <Target size={10} className="text-sky-400" />
                            {isInProgress
                              ? `${stage.answeredQuestions}/${stage.totalQuestions}Q`
                              : `${stage.totalQuestions}Q`}
                          </span>
                        )}
                        {stage.totalFlashcards > 0 && (
                          <span className="flex items-center gap-1">
                            <Zap size={10} className="text-orange-400" />
                            {isInProgress
                              ? `${stage.reviewedFlashcards}/${stage.totalFlashcards}F`
                              : `${stage.totalFlashcards}F`}
                          </span>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Botão flutuante discreto para centralizar na fase atual */}
          {firstCurrentIdx >= 0 && (
            <button
              type="button"
              onClick={() =>
                activeNodeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }
              className="fixed bottom-5 right-5 lg:right-[405px] z-30 h-10 px-3.5 rounded-full bg-[#091526]/88 hover:bg-[#0e213b] border border-cyan-400/35 text-cyan-300 text-xs font-bold flex items-center gap-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.5)] backdrop-blur-xl cursor-pointer transition-all"
              title="Centralizar na fase atual"
            >
              <Navigation size={13} className="fill-cyan-300/20" />
              <span className="hidden sm:inline">Fase atual</span>
            </button>
          )}
        </div>

        {/* COLUNA LATERAL DIREITA (DESKTOP): PAINEL GLASS DE MISSÃO */}
        <aside className="hidden lg:flex w-[360px] xl:w-[385px] shrink-0 h-full overflow-y-auto rk-gamified-scroll p-5 border-l border-white/10 bg-[#070f1c]/70 backdrop-blur-2xl flex-col justify-between gap-4">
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
            <div className="relative z-10 w-full max-w-lg animate-in slide-in-from-bottom duration-200 max-h-[82dvh] overflow-y-auto rk-gamified-scroll">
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
      <div className="flex-1 min-h-0 overflow-y-auto rk-gamified-scroll relative">
        <div className="max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-8 flex flex-col gap-6">
          {/* Missões Táticas de Revisão */}
          {mapData.reviewMissions.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400 flex items-center gap-1.5">
                <Sparkles size={12} className="text-amber-400" /> Missões Táticas Ativas
              </span>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {mapData.reviewMissions.map((mission) => {
                  const isErr = mission.id === 'error_rescue';
                  const isFsrs = mission.id === 'fsrs_due';
                  return (
                    <button
                      key={mission.id}
                      type="button"
                      onClick={() => handleLaunchReviewMission(mission)}
                      className="group p-3.5 rounded-2xl border border-white/12 bg-[#0c1729]/80 hover:bg-[#102038] hover:border-white/25 backdrop-blur-xl text-left flex items-center justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer shadow-lg"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white shadow-md ${
                            isErr
                              ? 'bg-gradient-to-br from-rose-500 to-red-600'
                              : isFsrs
                              ? 'bg-gradient-to-br from-amber-500 to-orange-600'
                              : 'bg-gradient-to-br from-purple-500 to-indigo-600'
                          }`}
                        >
                          {isErr ? <Target size={18} /> : isFsrs ? <Zap size={18} /> : <Sparkles size={18} />}
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                            {mission.badge}
                          </span>
                          <span className="block text-xs font-black text-white truncate">
                            {mission.title}
                          </span>
                          <span className="block text-[11px] text-slate-400 truncate">
                            {mission.subtitle}
                          </span>
                        </div>
                      </div>
                      <ChevronRight
                        size={16}
                        className="text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lista de Mundos */}
          {mapData.worlds.length === 0 ? (
            <div className="w-full py-20 px-6 rounded-3xl border border-dashed border-white/15 bg-white/[0.03] text-center flex flex-col items-center gap-3">
              <MapIcon size={40} className="text-slate-500" />
              <h3 className="text-lg font-black text-white">Nenhum mundo disponível ainda</h3>
              <p className="text-xs md:text-sm text-slate-400 max-w-md">
                Adicione disciplinas com questões ou flashcards nesta trilha para que o mapa transforme
                suas pastas em mundos jogáveis.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                  Mundos da Trilha ({mapData.worlds.length})
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-5 pb-10">
                {mapData.worlds.map((world, idx) => {
                  const wPalette = getScenicPalette(world.biome.iconKey);
                  const nextStage =
                    world.stages.find((s) => s.status === 'in_progress') ||
                    world.stages.find((s) => s.status === 'available') ||
                    world.bossStage;

                  return (
                    <div
                      key={world.disciplineId}
                      onClick={() => setActiveWorldId(world.disciplineId)}
                      className="group relative rounded-[1.75rem] border overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.45)] flex flex-col"
                      style={{
                        background: wPalette.skyBg,
                        borderColor: world.isWorldSpecialist
                          ? 'rgba(251, 191, 36, 0.7)'
                          : 'rgba(255, 255, 255, 0.14)',
                      }}
                    >
                      <div
                        className="absolute -right-10 -top-10 w-40 h-40 rounded-full blur-3xl opacity-30 group-hover:opacity-55 transition-opacity pointer-events-none"
                        style={{ background: wPalette.accent }}
                      />

                      <div className="p-5 pb-4 relative z-10 flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 border border-white/20 shadow-lg"
                            style={{
                              background: `linear-gradient(135deg, ${world.biome.secondary}, ${world.biome.primary})`,
                            }}
                          >
                            <BiomeIcon iconKey={world.biome.iconKey} size={22} />
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-300/75 block">
                              Mundo {idx + 1} • {world.biome.badge}
                            </span>
                            <h3 className="text-base md:text-lg font-black text-white leading-tight line-clamp-2">
                              {world.name}
                            </h3>
                          </div>
                        </div>

                        {world.isWorldSpecialist && (
                          <span className="shrink-0 px-2 py-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-md">
                            <Crown size={11} /> Esp.
                          </span>
                        )}
                      </div>

                      {/* Mini trilha de progresso dos nós */}
                      <div className="px-5 py-2 relative z-10">
                        <div className="flex items-center gap-1.5">
                          {world.stages.slice(0, 8).map((st) => (
                            <span
                              key={st.stageKey}
                              className={`h-1.5 flex-1 rounded-full transition-all ${
                                st.status === 'specialist'
                                  ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
                                  : st.status === 'completed'
                                  ? 'bg-emerald-400'
                                  : st.status === 'in_progress'
                                  ? 'bg-sky-400 animate-pulse'
                                  : st.status === 'available'
                                  ? 'bg-white/55'
                                  : 'bg-white/15'
                              }`}
                            />
                          ))}
                          {world.bossStage && (
                            <Trophy
                              size={13}
                              className={
                                world.bossStage.status === 'completed' ||
                                world.bossStage.status === 'specialist'
                                  ? 'text-amber-400 shrink-0 ml-1'
                                  : 'text-white/30 shrink-0 ml-1'
                              }
                            />
                          )}
                        </div>
                      </div>

                      <div className="p-5 pt-3 mt-auto relative z-10 flex flex-col gap-3">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                          <span>
                            {world.completedStages}/{world.totalStages} fases
                          </span>
                          <span className="flex items-center gap-1 text-amber-300">
                            <Star size={13} className="fill-amber-300" /> {world.earnedStars}/
                            {world.maxStars}
                          </span>
                        </div>

                        <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${world.progressPercent}%`,
                              background: `linear-gradient(90deg, ${wPalette.accent}, #34d399)`,
                            }}
                          />
                        </div>

                        <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-300/80 truncate">
                            {nextStage ? (
                              <>
                                Próxima: <strong className="text-white">{nextStage.title}</strong>
                              </>
                            ) : (
                              'Mundo concluído!'
                            )}
                          </span>
                          <span className="shrink-0 inline-flex items-center gap-1 text-xs font-black text-white group-hover:translate-x-1 transition-transform">
                            Entrar <ChevronRight size={15} />
                          </span>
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
    );
  };

  return (
    <div
      className="fixed inset-0 z-[120] h-[100dvh] w-screen flex flex-col overflow-hidden text-white animate-in fade-in duration-200"
      style={{ background: scenicPalette.skyBg }}
    >
      {/* ================================================================= */}
      {/* TOP BAR IMERSIVA ULTRA-REFINADA (GLASSMORPHISM)                   */}
      {/* ================================================================= */}
      <header className="relative z-40 shrink-0 bg-[#07101e]/82 backdrop-blur-2xl border-b border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
        {/* Linha 1: Navegação + Título + Ações */}
        <div className="px-3 md:px-6 h-14 md:h-16 flex items-center justify-between gap-2 md:gap-4">
          {/* Esquerda: Voltar/Sair + Título + Seletor de Jornada */}
          <div className="flex items-center gap-2 md:gap-3 min-w-0">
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

            <div className="min-w-0 flex flex-col">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-sm md:text-base font-black text-white tracking-tight truncate">
                  {hudTitle}
                </h1>
                {mapData.allJourneys.length > 1 && (
                  <select
                    value={mapData.journey.id}
                    onChange={(e) => handleSwitchJourney(e.target.value)}
                    className="hidden md:inline-block bg-white/[0.07] hover:bg-white/12 border border-white/15 text-slate-200 text-[11px] font-bold rounded-lg px-2 py-0.5 focus:outline-none cursor-pointer max-w-[180px] truncate"
                  >
                    {mapData.allJourneys.map((j) => (
                      <option key={j.id} value={j.id} className="bg-[#0b1524] text-white">
                        {j.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <span className="text-[10px] text-slate-400 font-semibold truncate hidden sm:block">
                {hudBiome.label} • {hudCompleted}/{hudTotal} fases ({hudPercent}%)
              </span>
            </div>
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
              className="h-9 px-2.5 md:px-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:brightness-110 text-slate-950 font-black text-xs flex items-center gap-1 transition-all cursor-pointer shadow-[0_4px_16px_rgba(251,191,36,0.35)]"
              title="Criar Jornada Personalizada"
            >
              <Plus size={15} strokeWidth={2.8} />
              <span className="hidden sm:inline">Jornada</span>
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
        <div className="xl:hidden px-3 md:px-6 pb-2.5 pt-0.5 flex items-center justify-between gap-3 text-[11px] font-bold">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="flex-1 max-w-[160px] h-1.5 rounded-full bg-white/10 overflow-hidden">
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

            {/* Linha 2 (Apenas < xl): Faixa fina e elegante de progresso + métricas */}
        <div className="xl:hidden px-3 md:px-6 pb-2.5 pt-0.5 flex items-center justify-between gap-2.5 text-[11px] font-bold">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {mapData.allJourneys.length > 1 && (
              <select
                value={mapData.journey.id}
                onChange={(e) => handleSwitchJourney(e.target.value)}
                className="md:hidden bg-white/[0.08] border border-white/15 text-slate-200 text-[10px] font-bold rounded-lg px-2 py-0.5 focus:outline-none max-w-[115px] truncate shrink-0"
              >
                {mapData.allJourneys.map((j) => (
                  <option key={j.id} value={j.id} className="bg-[#0b1524] text-white">
                    {j.name}
                  </option>
                ))}
              </select>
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