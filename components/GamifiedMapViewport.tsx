'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Crown,
  Star,
  Lock,
  Check,
  Trophy,
  Flame,
  Target,
  Zap,
  Navigation,
  ZoomIn,
  ZoomOut,
  Move,
} from 'lucide-react';
import { ComputedWorld, ComputedStage } from '../utils/gamificationEngine';
import { computeIslandLayout } from '../utils/mapLayoutEngine';
import { getScenicPalette } from './GamifiedMapScenery';
import GamifiedIslandArt from './GamifiedIslandArt';
import GamifiedMapMinimap from './GamifiedMapMinimap';

interface GamifiedMapViewportProps {
  world: ComputedWorld;
  stages: ComputedStage[];
  selectedStageKey: string | null;
  onSelectStage: (stageKey: string) => void;
}

const MIN_SCALE = 0.48;
const MAX_SCALE = 1.45;

export default function GamifiedMapViewport({
  world,
  stages,
  selectedStageKey,
  onSelectStage,
}: GamifiedMapViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const palette = useMemo(() => getScenicPalette(world.biome.iconKey), [world.biome.iconKey]);
  const layout = useMemo(() => computeIslandLayout(stages), [stages]);

  const [cam, setCam] = useState({ x: 0, y: 0, scale: 0.9 });
  const [viewportSize, setViewportSize] = useState({ width: 960, height: 700 });
  const [isAnimating, setIsAnimating] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Refs para gestos fluidos (mouse drag + pinça mobile)
const pointersRef = useRef<Map<number, { x: number; y: number }>>(
  new Map<number, { x: number; y: number }>()
);

const dragStartRef = useRef<{
  x: number;
  y: number;
  camX: number;
  camY: number;
} | null>(null);

const pinchStartRef = useRef<{
  dist: number;
  scale: number;
  midX: number;
  midY: number;
  camX: number;
  camY: number;
} | null>(null);

const didDragRef = useRef(false);


  const firstCurrentIdx = useMemo(
    () => stages.findIndex((s) => s.status === 'in_progress' || s.status === 'available'),
    [stages]
  );

  // Centraliza a câmera com voo suave em qualquer coordenada do mundo
  const flyToPoint = useCallback(
    (
      worldX: number,
      worldY: number,
      targetScale?: number,
      animate = true,
      verticalAnchor = 0.5
    ) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const defaultScale =
        rect.width < 640
          ? Math.min(0.92, Math.max(0.76, (rect.width - 32) / 360))
          : rect.width < 1100
          ? 0.9
          : 0.96;
      const clampedScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, targetScale ?? defaultScale)
      );

      setIsAnimating(animate);
      setCam({
        scale: clampedScale,
        x: rect.width / 2 - worldX * clampedScale,
        y: rect.height * verticalAnchor - worldY * clampedScale,
      });
    },
    []
  );

  // Enquadra nó + placa inteira (sem cortar no mobile e sem deixar metade da tela em oceano vazio)
  const focusOnNode = useCallback(
    (nodeIdx: number, animate = true) => {
      const targetNode = layout.nodes[nodeIdx] || layout.nodes[0];
      if (!targetNode) return;
      const labelOnRight = targetNode.isBranch
        ? targetNode.branchSide === 'right'
        : targetNode.branchSide === 'left';
      const visualCenterX = targetNode.x + (labelOnRight ? 115 : -115);
      flyToPoint(visualCenterX, targetNode.y, undefined, animate, 0.3);
    },
    [layout.nodes, flyToPoint]
  );

  const initialFocusKeyRef = useRef<string>('');

  // Foca automaticamente na fase atual ao abrir o mundo ou trocar de jornada
  useEffect(() => {
    if (!viewportSize.width || !viewportSize.height) return;
    const focusKey = `${world.disciplineId}:${stages[0]?.stageKey || ''}:${stages.length}`;
    if (initialFocusKeyRef.current === focusKey) return;
    initialFocusKeyRef.current = focusKey;

    const idx = firstCurrentIdx >= 0 ? firstCurrentIdx : 0;
    const raf = requestAnimationFrame(() => focusOnNode(idx, false));
    return () => cancelAnimationFrame(raf);
  }, [world.disciplineId, stages, firstCurrentIdx, viewportSize.width, viewportSize.height, focusOnNode]);

  // Zoom no cursor via scroll do mouse (listener não-passivo para evitar scroll da página)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;

      setIsAnimating(false);
      setCam((prev) => {
        const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: mouseX - (mouseX - prev.x) * ratio,
          y: mouseY - (mouseY - prev.y) * ratio,
        };
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Nunca intercepta cliques nos controles flutuantes (zoom, radar, fase atual)
    if ((e.target as HTMLElement).closest('[data-map-control="true"]')) {
      return;
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsAnimating(false);

    if (pointersRef.current.size === 1) {
      didDragRef.current = false;
      setIsDragging(true);
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        camX: cam.x,
        camY: cam.y,
      };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const rect = containerRef.current?.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left || 0);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top || 0);
      pinchStartRef.current = {
        dist,
        scale: cam.scale,
        midX,
        midY,
        camX: cam.x,
        camY: cam.y,
      };
      dragStartRef.current = null;
      didDragRef.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const p0 = pinchStartRef.current;
      const nextScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, p0.scale * (dist / p0.dist))
      );
      const ratio = nextScale / p0.scale;
      setCam({
        scale: nextScale,
        x: p0.midX - (p0.midX - p0.camX) * ratio,
        y: p0.midY - (p0.midY - p0.camY) * ratio,
      });
      return;
    }

    if (pointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (!didDragRef.current && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        didDragRef.current = true;
        // Só captura o ponteiro quando realmente arrastar (não bloqueia cliques simples)
        try {
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        } catch {}
      }
      if (didDragRef.current) {
        const nextX = dragStartRef.current.camX + dx;
        const nextY = dragStartRef.current.camY + dy;
        setCam((prev) => ({
          ...prev,
          x: nextX,
          y: nextY,
        }));
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if ((e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      }
    } catch {}
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      setIsDragging(false);
      dragStartRef.current = null;
      pinchStartRef.current = null;
    }
  };

  const handleZoomStep = (delta: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setIsAnimating(true);
    setCam((prev) => {
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale + delta));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  const handleCenterCurrent = () => {
    const idx = firstCurrentIdx >= 0 ? firstCurrentIdx : 0;
    focusOnNode(idx, true);
  };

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
      style={{ background: palette.skyBg }}
    >
      {/* MUND0 2D TRANSFORMÁVEL (PAN 360° + ZOOM) */}
      <div
        className="absolute top-0 left-0 origin-top-left will-change-transform"
        style={{
          width: `${layout.worldWidth}px`,
          height: `${layout.worldHeight}px`,
          transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.scale})`,
          transition: isAnimating
            ? 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none',
        }}
      >
        {/* ARTE 2.5D DA ILHA: OCEANO, ESPUMA, FALÉSIA, MICRO-TEXTURAS E CENÁRIO SEM COLISÃO */}
        <GamifiedIslandArt biome={world.biome} layout={layout} />

        {/* ESTRADAS PRINCIPAIS & BIFURCAÇÕES */}
        <svg
          width={layout.worldWidth}
          height={layout.worldHeight}
          viewBox={`0 0 ${layout.worldWidth} ${layout.worldHeight}`}
          preserveAspectRatio="none"
          className="absolute inset-0 pointer-events-none z-10"
        >
          <defs>
            <filter id="rkRoadGlow2D">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* ESTRADAS PRINCIPAIS & BIFURCAÇÕES */}
          {layout.edges.map((edge) => (
            <g key={edge.id}>
              {/* Sombra projetada */}
              <path
                d={edge.pathD}
                fill="none"
                stroke="rgba(2, 6, 23, 0.58)"
                strokeWidth={edge.isBranch ? 24 : 34}
                strokeLinecap="round"
                transform="translate(0, 7)"
              />
              {/* Borda da pista */}
              <path
                d={edge.pathD}
                fill="none"
                stroke={
                  edge.isDone
                    ? 'rgba(52, 211, 153, 0.45)'
                    : edge.isBranch
                    ? 'rgba(168, 85, 247, 0.28)'
                    : 'rgba(148, 163, 184, 0.22)'
                }
                strokeWidth={edge.isBranch ? 19 : 27}
                strokeLinecap="round"
              />
              {/* Pavimento */}
              <path
                d={edge.pathD}
                fill="none"
                stroke={edge.isDone ? '#064e3b' : '#1e293b'}
                strokeWidth={edge.isBranch ? 14 : 21}
                strokeLinecap="round"
              />
              {/* Núcleo luminoso ou tracejado */}
              {edge.isDone ? (
                <>
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke={edge.isSpecialist ? '#fbbf24' : '#34d399'}
                    strokeWidth={edge.isBranch ? 6 : 9}
                    strokeLinecap="round"
                    filter="url(#rkRoadGlow2D)"
                  />
                  {edge.isActive && (
                    <path
                      d={edge.pathD}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={3}
                      strokeDasharray="10 15"
                      strokeLinecap="round"
                      className="rk-map-path-flow"
                    />
                  )}
                </>
              ) : (
                <path
                  d={edge.pathD}
                  fill="none"
                  stroke={
                    edge.isBranch
                      ? 'rgba(216, 180, 254, 0.5)'
                      : 'rgba(226, 232, 240, 0.42)'
                  }
                  strokeWidth={3.5}
                  strokeDasharray={edge.isBranch ? '6 10' : '10 14'}
                  strokeLinecap="round"
                />
              )}
            </g>
          ))}
        </svg>

        {/* NÓS INTERATIVOS 2.5D + CARDS LIMPOS */}
        {layout.nodes.map((node) => {
          const { stage, index, x, y, isBranch, branchSide, parentLabel, shortTitle } = node;
          const isSelected = selectedStageKey === stage.stageKey;
          const isCurrentTarget = index === firstCurrentIdx;
          const isLocked = stage.status === 'locked';
          const isCompleted = stage.status === 'completed';
          const isSpecialist = stage.status === 'specialist';
          const isInProgress = stage.status === 'in_progress';
          const nodeNumber = String(index + 1).padStart(2, '0');

          const labelOnRight = isBranch ? branchSide === 'right' : branchSide === 'left';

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

          const handleNodeClick = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (didDragRef.current) return;
            onSelectStage(stage.stageKey);
          };

          return (
            <div
              key={stage.stageKey}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
              style={{ left: `${x}px`, top: `${y}px` }}
            >
              <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-[78px] h-5 rounded-full bg-black/48 blur-[2px] pointer-events-none" />

              {(isCurrentTarget || isInProgress) && (
                <span className="rk-map-node-pulse absolute -inset-3.5 rounded-full pointer-events-none" />
              )}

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
                type="button"
                onClick={handleNodeClick}
                className={`relative w-[68px] h-[68px] rounded-full border-2 flex flex-col items-center justify-center transition-transform cursor-pointer active:translate-y-1 ${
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

                {/* Estrelas com contraste corrigido */}
                {!isLocked && (
                  <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#091322]/95 border border-white/20 shadow-lg">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        size={10}
                        className={
                          s <= stage.stars
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-400/55'
                        }
                      />
                    ))}
                  </div>
                )}
              </button>

              {/* Card Glass Limpo (com assunto-pai separado do nome da fase) */}
              <button
                type="button"
                onClick={handleNodeClick}
                className={`absolute top-1/2 -translate-y-1/2 w-[235px] text-left px-3.5 py-2.5 rounded-2xl border backdrop-blur-xl shadow-[0_14px_30px_rgba(0,0,0,0.48)] transition-all cursor-pointer ${
                  labelOnRight ? 'left-[calc(100%+16px)]' : 'right-[calc(100%+16px)]'
                } ${
                  isSelected
                    ? 'bg-[#091526]/96 border-cyan-400/90 ring-1 ring-cyan-400/40'
                    : isLocked
                    ? 'bg-[#091322]/80 border-white/10 opacity-85 hover:opacity-100'
                    : 'bg-[#0a1628]/90 border-white/20 hover:border-white/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-0.5">
                  <span
                    className={`text-[9px] font-black uppercase tracking-[0.14em] ${
                      isBranch ? 'text-purple-300' : 'text-cyan-300'
                    }`}
                  >
                    {stage.isBoss
                      ? 'DESAFIO BOSS'
                      : isBranch
                      ? `ROTA EXTRA • ${nodeNumber}`
                      : `FASE ${nodeNumber}`}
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
                      ESP
                    </span>
                  )}
                </div>

                {parentLabel && (
                  <p className="text-[10px] font-semibold text-slate-400 truncate mb-0.5">
                    {parentLabel}
                  </p>
                )}

                <p className="text-xs font-bold text-white leading-snug line-clamp-2">
                  {shortTitle}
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

      {/* MINIMAPA RADAR VIVO E CLICÁVEL (DESKTOP) */}
      <GamifiedMapMinimap
        layout={layout}
        cam={cam}
        viewportSize={viewportSize}
        firstCurrentIdx={firstCurrentIdx}
        accentColor={world.biome.primary}
        onJumpToWorldPoint={(wx, wy) => flyToPoint(wx, wy, cam.scale, true)}
      />

      {/* CONTROLES DE CÂMERA (ZOOM + CENTRALIZAR NA FASE ATUAL) */}
      <div
        data-map-control="true"
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 right-4 z-30 flex items-center gap-2"
      >
        <div className="flex items-center bg-[#091526]/88 border border-white/15 rounded-full p-1 backdrop-blur-xl shadow-xl">
          <button
            type="button"
            onClick={() => handleZoomStep(-0.15)}
            className="w-8 h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            title="Afastar zoom"
          >
            <ZoomOut size={15} />
          </button>
          <span className="text-[10px] font-black text-slate-300 px-1.5 tabular-nums">
            {Math.round(cam.scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomStep(0.15)}
            className="w-8 h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            title="Aproximar zoom"
          >
            <ZoomIn size={15} />
          </button>
        </div>

        {firstCurrentIdx >= 0 && (
          <button
            type="button"
            onClick={handleCenterCurrent}
            className="h-10 px-3.5 rounded-full bg-[#091526]/90 hover:bg-[#0e213b] border border-cyan-400/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 shadow-xl backdrop-blur-xl cursor-pointer transition-all"
            title="Centralizar na fase atual"
          >
            <Navigation size={13} className="fill-cyan-300/20" />
            <span className="hidden sm:inline">Fase atual</span>
          </button>
        )}
      </div>

      {/* Dica discreta de exploração */}
      <div className="hidden sm:flex absolute top-4 left-4 z-30 items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#091526]/75 border border-white/10 text-[10px] font-bold text-slate-300/80 backdrop-blur-md pointer-events-none">
        <Move size={12} className="text-cyan-400" /> Arraste para explorar • Scroll para zoom
      </div>
    </div>
  );
}