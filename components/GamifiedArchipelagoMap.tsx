'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Crown,
  Star,
  Trophy,
  Landmark,
  Shield,
  Scale,
  BookOpen,
  Calculator,
  Cpu,
  Compass,
  ChevronRight,
  Map as MapIcon,
  ZoomIn,
  ZoomOut,
  Move,
} from 'lucide-react';
import { ComputedWorld, BiomeMeta } from '../utils/gamificationEngine';
import { getScenicPalette } from './GamifiedMapScenery';

interface GamifiedArchipelagoMapProps {
  worlds: ComputedWorld[];
  trackBiome: BiomeMeta;
  onSelectWorld: (disciplineId: string) => void;
}

const ArchipelagoBiomeIcon: React.FC<{
  iconKey: BiomeMeta['iconKey'];
  size?: number;
  className?: string;
}> = ({ iconKey, size = 22, className = '' }) => {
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
    default:
      return <Compass size={size} className={className} />;
  }
};

export default function GamifiedArchipelagoMap({
  worlds,
  trackBiome,
  onSelectWorld,
}: GamifiedArchipelagoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackPalette = useMemo(() => getScenicPalette(trackBiome.iconKey), [trackBiome.iconKey]);

  const cols = worlds.length <= 2 ? worlds.length || 1 : worlds.length <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(worlds.length / cols));
  const cellW = 470;
  const cellH = 350;
  const padX = 180;
  const padY = 150;

  const mapWidth = Math.max(1120, padX * 2 + (cols - 1) * cellW + 260);
  const mapHeight = Math.max(760, padY * 2 + (rows - 1) * cellH + 160);

  const islandPositions = useMemo(() => {
    return worlds.map((world, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      // Alterna direção nas linhas pares/ímpares para criar rota marítima orgânica
      const effectiveCol = r % 2 === 1 ? cols - 1 - c : c;
      const staggerX = cols > 1 && effectiveCol === 1 ? 28 : -16;
      const staggerY = (idx % 2 === 0 ? -18 : 22);

      const x = padX + 130 + effectiveCol * cellW + staggerX;
      const y = padY + 90 + r * cellH + staggerY;
      return { world, idx, x, y };
    });
  }, [worlds, cols, cellW, cellH, padX, padY]);

  const seaRoutes = useMemo(() => {
    const routes: Array<{ id: string; d: string; isDone: boolean; isSpecialist: boolean }> = [];
    for (let i = 0; i < islandPositions.length - 1; i++) {
      const a = islandPositions[i];
      const b = islandPositions[i + 1];
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2 - 42;
      const d = `M ${a.x} ${a.y} Q ${midX} ${midY}, ${b.x} ${b.y}`;
      const isDone = a.world.totalStages > 0 && a.world.completedStages === a.world.totalStages;
      routes.push({
        id: `sea-${a.world.disciplineId}-${b.world.disciplineId}`,
        d,
        isDone,
        isSpecialist: a.world.isWorldSpecialist,
      });
    }
    return routes;
  }, [islandPositions]);

  const [cam, setCam] = useState({ x: 0, y: 0, scale: 0.92 });
  const [isDragging, setIsDragging] = useState(false);
  const pointersRef = useRef(new Map());
  const dragStartRef = useRef<{ x: number; y: number; camX: number; camY: number } | null>(null);
  const didDragRef = useRef(false);

  const centerOnArchipelago = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const fitScale = Math.max(
      0.52,
      Math.min(
        1,
        Math.min((rect.width - 40) / mapWidth, (rect.height - 40) / mapHeight)
      )
    );
    setCam({
      scale: fitScale,
      x: (rect.width - mapWidth * fitScale) / 2,
      y: Math.max(16, (rect.height - mapHeight * fitScale) / 2),
    });
  }, [mapWidth, mapHeight]);

  useEffect(() => {
    const t = setTimeout(() => centerOnArchipelago(), 30);
    return () => clearTimeout(t);
  }, [worlds.length, centerOnArchipelago]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      setCam((prev) => {
        const nextScale = Math.max(0.45, Math.min(1.4, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: mx - (mx - prev.x) * ratio,
          y: my - (my - prev.y) * ratio,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-map-control="true"]')) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1) {
      didDragRef.current = false;
      setIsDragging(true);
      dragStartRef.current = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) didDragRef.current = true;
      const nextX = dragStartRef.current.camX + dx;
      const nextY = dragStartRef.current.camY + dy;
      setCam((prev) => ({
        ...prev,
        x: nextX,
        y: nextY,
      }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      setIsDragging(false);
      dragStartRef.current = null;
    }
  };

  if (worlds.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400">
        <MapIcon size={42} className="opacity-40 mb-3" />
        <h3 className="text-base font-black text-white">Nenhuma ilha disponível</h3>
        <p className="text-xs max-w-sm mt-1">
          Crie disciplinas com questões ou flashcards nesta trilha para gerar as ilhas do mapa.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`flex-1 min-w-0 h-full relative overflow-hidden touch-none select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{ background: trackPalette.skyBg }}
    >
      <div
        className="absolute top-0 left-0 origin-top-left will-change-transform"
        style={{
          width: `${mapWidth}px`,
          height: `${mapHeight}px`,
          transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.scale})`,
        }}
      >
        {/* ROTAS MARÍTIMAS ENTRE AS ILHAS */}
        <svg
          width={mapWidth}
          height={mapHeight}
          viewBox={`0 0 ${mapWidth} ${mapHeight}`}
          className="absolute inset-0 pointer-events-none"
        >
          {seaRoutes.map((rt) => (
            <g key={rt.id}>
              <path
                d={rt.d}
                fill="none"
                stroke="rgba(2, 8, 22, 0.45)"
                strokeWidth="12"
                strokeLinecap="round"
                transform="translate(0, 5)"
              />
              <path
                d={rt.d}
                fill="none"
                stroke={
                  rt.isSpecialist
                    ? '#fbbf24'
                    : rt.isDone
                    ? '#34d399'
                    : 'rgba(186, 230, 253, 0.35)'
                }
                strokeWidth="4.5"
                strokeDasharray="12 14"
                strokeLinecap="round"
                className="rk-map-path-flow"
              />
            </g>
          ))}
        </svg>

        {/* ILHAS 2.5D FLUTUANTES (CADA DISCIPLINA = 1 ILHA) */}
        {islandPositions.map(({ world, idx, x, y }) => {
          const wPalette = getScenicPalette(world.biome.iconKey);
          const nextStage =
            world.stages.find((s) => s.status === 'in_progress') ||
            world.stages.find((s) => s.status === 'available') ||
            world.bossStage;

          return (
            <div
              key={world.disciplineId}
              onClick={(e) => {
                e.stopPropagation();
                if (didDragRef.current) return;
                onSelectWorld(world.disciplineId);
              }}
              className="group absolute -translate-x-1/2 -translate-y-1/2 w-[330px] cursor-pointer transition-transform duration-300 hover:-translate-y-[calc(50%+6px)]"
              style={{ left: `${x}px`, top: `${y}px` }}
            >
              {/* Aura e espuma ao redor da ilha */}
              <div
                className="absolute -inset-4 rounded-[2.6rem] blur-xl opacity-35 group-hover:opacity-60 transition-opacity pointer-events-none"
                style={{ background: wPalette.accent }}
              />

              {/* Corpo da Ilha 2.5D com falésia inferior */}
              <div
                className="relative rounded-[2.25rem] border-2 overflow-hidden shadow-[0_22px_45px_rgba(0,0,0,0.6),0_10px_0_#1e293b]"
                style={{
                  background: wPalette.skyBg,
                  borderColor: world.isWorldSpecialist
                    ? 'rgba(251, 191, 36, 0.85)'
                    : 'rgba(255, 255, 255, 0.2)',
                }}
              >
                <div className="p-5 pb-3 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 border border-white/25 shadow-lg"
                      style={{
                        background: `linear-gradient(135deg, ${world.biome.secondary}, ${world.biome.primary})`,
                      }}
                    >
                      <ArchipelagoBiomeIcon iconKey={world.biome.iconKey} size={22} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[9px] font-black uppercase tracking-[0.16em] text-cyan-300 block">
                        ILHA {String(idx + 1).padStart(2, '0')} • {world.biome.badge}
                      </span>
                      <h3 className="text-base font-black text-white leading-snug line-clamp-2">
                        {world.name}
                      </h3>
                    </div>
                  </div>

                  {world.isWorldSpecialist && (
                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase flex items-center gap-1">
                      <Crown size={10} /> Esp.
                    </span>
                  )}
                </div>

                {/* Mini-trilha de fases da ilha */}
                <div className="px-5 py-1.5 flex items-center gap-1">
                  {world.stages.slice(0, 9).map((st) => (
                    <span
                      key={st.stageKey}
                      className={`h-1.5 flex-1 rounded-full ${
                        st.status === 'specialist'
                          ? 'bg-amber-400'
                          : st.status === 'completed'
                          ? 'bg-emerald-400'
                          : st.status === 'in_progress'
                          ? 'bg-sky-400 animate-pulse'
                          : st.status === 'available'
                          ? 'bg-white/60'
                          : 'bg-white/15'
                      }`}
                    />
                  ))}
                  {world.bossStage && (
                    <Trophy
                      size={12}
                      className={
                        world.bossStage.status === 'completed' ||
                        world.bossStage.status === 'specialist'
                          ? 'text-amber-400 shrink-0 ml-0.5'
                          : 'text-white/30 shrink-0 ml-0.5'
                      }
                    />
                  )}
                </div>

                <div className="p-5 pt-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                    <span>
                      {world.completedStages}/{world.totalStages} fases ({world.progressPercent}%)
                    </span>
                    <span className="flex items-center gap-1 text-amber-300">
                      <Star size={12} className="fill-amber-300" /> {world.earnedStars}/
                      {world.maxStars}
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-black/45 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${world.progressPercent}%`,
                        background: `linear-gradient(90deg, ${wPalette.accent}, #34d399)`,
                      }}
                    />
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-300/80 truncate">
                      {nextStage ? nextStage.title : 'Ilha dominada!'}
                    </span>
                    <span className="shrink-0 font-black text-cyan-300 flex items-center gap-0.5 group-hover:translate-x-1 transition-transform">
                      Explorar <ChevronRight size={14} />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Controles de Zoom do Arquipélago */}
<div
  data-map-control="true"
  onPointerDown={(e) => e.stopPropagation()}
  className="absolute bottom-4 right-4 z-30 flex items-center bg-[#091526]/88 border border-white/15 rounded-full p-1 backdrop-blur-xl shadow-xl"
>
        <button
          type="button"
          onClick={() =>
            setCam((prev) => ({ ...prev, scale: Math.max(0.45, prev.scale - 0.14) }))
          }
          className="w-8 h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
          title="Afastar zoom"
        >
          <ZoomOut size={15} />
        </button>
        <button
          type="button"
          onClick={centerOnArchipelago}
          className="text-[10px] font-black text-slate-300 px-2 cursor-pointer tabular-nums"
          title="Centralizar arquipélago"
        >
          {Math.round(cam.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() =>
            setCam((prev) => ({ ...prev, scale: Math.min(1.4, prev.scale + 0.14) }))
          }
          className="w-8 h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
          title="Aproximar zoom"
        >
          <ZoomIn size={15} />
        </button>
      </div>

      <div className="hidden sm:flex absolute bottom-4 left-4 z-30 items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#091526]/75 border border-white/10 text-[10px] font-bold text-slate-300/80 backdrop-blur-md pointer-events-none">
        <Move size={12} className="text-cyan-400" /> Arraste o oceano para explorar as ilhas
      </div>
    </div>
  );
}