'use client';

import React, { useMemo } from 'react';
import { IslandMapLayout } from '../utils/mapLayoutEngine';

interface GamifiedMapMinimapProps {
  layout: IslandMapLayout;
  cam: { x: number; y: number; scale: number };
  viewportSize: { width: number; height: number };
  firstCurrentIdx: number;
  accentColor: string;
  onJumpToWorldPoint: (worldX: number, worldY: number) => void;
}

export default function GamifiedMapMinimap({
  layout,
  cam,
  viewportSize,
  firstCurrentIdx,
  accentColor,
  onJumpToWorldPoint,
}: GamifiedMapMinimapProps) {
  const MINI_W = 148;
  const MINI_H = 112;

  const scaleX = MINI_W / layout.worldWidth;
  const scaleY = MINI_H / layout.worldHeight;

  // Retângulo representando o que está visível na tela agora
  const viewRect = useMemo(() => {
    if (!viewportSize.width || !viewportSize.height || !cam.scale) {
      return { x: 0, y: 0, w: MINI_W, h: MINI_H };
    }
    const worldVisX = -cam.x / cam.scale;
    const worldVisY = -cam.y / cam.scale;
    const worldVisW = viewportSize.width / cam.scale;
    const worldVisH = viewportSize.height / cam.scale;

    const x = Math.max(0, Math.min(MINI_W, worldVisX * scaleX));
    const y = Math.max(0, Math.min(MINI_H, worldVisY * scaleY));
    const w = Math.max(14, Math.min(MINI_W - x, worldVisW * scaleX));
    const h = Math.max(12, Math.min(MINI_H - y, worldVisH * scaleY));

    return { x, y, w, h };
  }, [cam, viewportSize, scaleX, scaleY]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onJumpToWorldPoint(relX * layout.worldWidth, relY * layout.worldHeight);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={handleClick}
      className="hidden md:block absolute bottom-16 right-4 z-30 rounded-2xl border border-white/15 bg-[#071120]/88 backdrop-blur-xl p-2 shadow-[0_14px_34px_rgba(0,0,0,0.55)] cursor-crosshair select-none group"
      title="Clique no radar para navegar pela ilha"
    >
      <div className="flex items-center justify-between px-1 mb-1">
        <span className="text-[8px] font-black uppercase tracking-[0.16em] text-slate-400">
          Radar da Ilha
        </span>
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
      </div>

      <div
        className="relative rounded-xl overflow-hidden bg-[#060e1a] border border-white/10"
        style={{ width: `${MINI_W}px`, height: `${MINI_H}px` }}
      >
        <svg
          width={MINI_W}
          height={MINI_H}
          viewBox={`0 0 ${layout.worldWidth} ${layout.worldHeight}`}
          className="w-full h-full"
        >
          {/* Contorno resumido da ilha */}
          <rect
            x={140}
            y={80}
            width={layout.worldWidth - 280}
            height={layout.worldHeight - 160}
            rx={220}
            fill="rgba(56, 189, 248, 0.12)"
            stroke="rgba(125, 211, 252, 0.25)"
            strokeWidth={28}
          />

          {/* Riacho em miniatura */}
          <defs>
            <clipPath id="rkMiniIslandClip">
              <rect
                x={140}
                y={80}
                width={layout.worldWidth - 280}
                height={layout.worldHeight - 160}
                rx={220}
              />
            </clipPath>
          </defs>

          {/* Riacho em miniatura (recortado na borda da ilha) */}
          <path
            d={layout.riverPath}
            clipPath="url(#rkMiniIslandClip)"
            fill="none"
            stroke="rgba(56, 189, 248, 0.72)"
            strokeWidth={54}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Rotas em miniatura */}
          {layout.edges.map((edge) => (
            <path
              key={edge.id}
              d={edge.pathD}
              fill="none"
              stroke={
                edge.isDone
                  ? edge.isSpecialist
                    ? '#fbbf24'
                    : '#34d399'
                  : 'rgba(226, 232, 240, 0.55)'
              }
              strokeWidth={34}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Pontos das fases */}
          {layout.nodes.map((n, idx) => {
            const isCurrent = idx === firstCurrentIdx;
            const isSpec = n.stage.status === 'specialist';
            const isDone = n.stage.status === 'completed' || isSpec;
            const isLocked = n.stage.status === 'locked';

            return (
              <circle
                key={n.stage.stageKey}
                cx={n.x}
                cy={n.y}
                r={isCurrent ? 64 : n.stage.isBoss ? 54 : 38}
                fill={
                  isCurrent
                    ? '#38bdf8'
                    : isSpec
                    ? '#fbbf24'
                    : isDone
                    ? '#34d399'
                    : isLocked
                    ? '#475569'
                    : accentColor
                }
              />
            );
          })}
        </svg>

        {/* Janela visível da câmera */}
        <div
          className="absolute border border-cyan-300/85 bg-cyan-400/10 rounded-[4px] pointer-events-none transition-all duration-150"
          style={{
            left: `${viewRect.x}px`,
            top: `${viewRect.y}px`,
            width: `${viewRect.w}px`,
            height: `${viewRect.h}px`,
          }}
        />
      </div>
    </div>
  );
}