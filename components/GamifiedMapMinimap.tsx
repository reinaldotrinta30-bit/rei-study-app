'use client';

import React, { useMemo } from 'react';
import { IslandMapLayout } from '../utils/mapLayoutEngine';
import { getIslandThemeById } from '../utils/islandThemes';
import type { MapThemeBackdrop } from '../utils/systemThemes';

interface GamifiedMapMinimapProps {
  themeBackdrop?: MapThemeBackdrop | null;
  layout: IslandMapLayout;
  cam: { x: number; y: number; scale: number };
  viewportSize: { width: number; height: number };
  firstCurrentIdx: number;
  accentColor: string;
  onJumpToWorldPoint: (worldX: number, worldY: number) => void;
}

// =========================================================================
// CONTROLE PRÁTICO DE POSIÇÃO DO RADAR DA ILHA (DESKTOP)
// Aumente `distanciaDaBasePx` para subir mais o radar (ex.: 84, 92)
// ou diminua para aproximá-lo dos botões de Zoom / Fase Atual (ex.: 68, 72)
// =========================================================================
const MINIMAP_POSITION_CONFIG = {
  distanciaDaBasePx: 78,    // antes: 64px (bottom-16) -> sobe 14px para descolar do Zoom/Fase Atual
  distanciaDaDireitaPx: 16, // alinhado à direita com o botão Fase Atual (right-4)
};

export default function GamifiedMapMinimap({
 layout,
 cam,
 viewportSize,
 firstCurrentIdx,
 accentColor,
 onJumpToWorldPoint,
 themeBackdrop = null,
}: GamifiedMapMinimapProps) {
  const MINI_W = 156;
  const MINI_H = 118;

  const theme = useMemo(
    () => getIslandThemeById(layout.themeId),
    [layout.themeId]
  );

  // Escala uniforme centralizada (mantém proporção fiel da ilha e precisão 1:1 no clique e no retângulo da câmera)
  const projection = useMemo(() => {
    const scale = Math.min(MINI_W / layout.worldWidth, MINI_H / layout.worldHeight);
    const drawW = layout.worldWidth * scale;
    const drawH = layout.worldHeight * scale;
    return {
      scale,
      offsetX: (MINI_W - drawW) / 2,
      offsetY: (MINI_H - drawH) / 2,
    };
  }, [layout.worldWidth, layout.worldHeight]);

  // Retângulo representando o recorte exato visível na tela agora
  const viewRect = useMemo(() => {
    if (!viewportSize.width || !viewportSize.height || !cam.scale) {
      return { x: 0, y: 0, w: MINI_W, h: MINI_H };
    }
    const worldVisX = -cam.x / cam.scale;
    const worldVisY = -cam.y / cam.scale;
    const worldVisW = viewportSize.width / cam.scale;
    const worldVisH = viewportSize.height / cam.scale;

    const rawX = projection.offsetX + worldVisX * projection.scale;
    const rawY = projection.offsetY + worldVisY * projection.scale;
    const rawW = worldVisW * projection.scale;
    const rawH = worldVisH * projection.scale;

    const left = Math.max(0, Math.min(MINI_W - 14, rawX));
    const top = Math.max(0, Math.min(MINI_H - 12, rawY));
    const right = Math.max(left + 14, Math.min(MINI_W, rawX + rawW));
    const bottom = Math.max(top + 12, Math.min(MINI_H, rawY + rawH));

    return { x: left, y: top, w: right - left, h: bottom - top };
  }, [cam, viewportSize, projection]);

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    const worldX = Math.max(
      0,
      Math.min(layout.worldWidth, (px - projection.offsetX) / projection.scale)
    );
    const worldY = Math.max(
      0,
      Math.min(layout.worldHeight, (py - projection.offsetY) / projection.scale)
    );

    onJumpToWorldPoint(worldX, worldY);
  };

  const { terrain } = layout;
  const clipId = `rkMiniShoreClip-${layout.themeId}`;

  const oceanDeep = theme?.palette.oceanDeep || '#061222';
  const oceanShallow = theme?.palette.oceanShallow || '#0e3554';
  const landBase = theme?.palette.landBase || '#3b6b52';
  const landMid = theme?.palette.landMid || '#4c8064';
  const landHigh = theme?.palette.landHigh || '#5d9476';
  const shoreSand = theme?.palette.shoreSand || '#d6c6a3';
  const waterInner = theme?.palette.waterInner || '#38bdf8';
  const primaryAccent = theme?.palette.primary || accentColor;

  return (
    <div
      data-map-control="true"
      data-map-hud="minimap"
      onPointerDown={(e) => e.stopPropagation()}
      className="hidden md:block absolute z-30 rounded-2xl border border-white/15 bg-[#071120]/88 backdrop-blur-xl p-2 shadow-[0_14px_34px_rgba(0,0,0,0.55)] select-none group"
      style={{
        bottom: `${MINIMAP_POSITION_CONFIG.distanciaDaBasePx}px`,
        right: `${MINIMAP_POSITION_CONFIG.distanciaDaDireitaPx}px`,
      }}
      title="Clique no radar para navegar pela ilha"
    >
      <div className="flex items-center justify-between px-1 mb-1.5">
        <span className="rk-minimap-title text-[8.5px] font-black uppercase tracking-[0.16em] text-slate-300/90">
          Radar da Ilha
        </span>
        <span
          className="rk-minimap-dot w-2 h-2 rounded-full animate-pulse"
          style={{ backgroundColor: primaryAccent }}
        />
      </div>

      <div
        onClick={handleMapClick}
        className="rk-minimap-canvas relative rounded-xl overflow-hidden border border-white/12 cursor-crosshair"
        style={{
          width: `${MINI_W}px`,
          height: `${MINI_H}px`,
          background: themeBackdrop
            ? themeBackdrop.minimapBackground
            : `radial-gradient(ellipse at 50% 45%, ${oceanShallow} 0%, ${oceanDeep} 82%)`,
        }}
      >
        <svg
          width={MINI_W}
          height={MINI_H}
          viewBox={`0 0 ${layout.worldWidth} ${layout.worldHeight}`}
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-full pointer-events-none"
        >
          <defs>
            <clipPath id={clipId}>
              <path d={terrain.shorePath} />
            </clipPath>
          </defs>

          {/* Recife e costa real da ilha */}
          {terrain.reefPath && (
            <path d={terrain.reefPath} fill={waterInner} opacity="0.22" />
          )}
          <path
            d={terrain.shorePath}
            fill={shoreSand}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={20}
          />
          <path d={terrain.innerGrassPath} fill={landBase} opacity="0.92" />

          {/* Malha urbana sutil no radar (somente metrópoles) */}
          {terrain.urbanLayout && (
            <g clipPath={`url(#${clipId})`} opacity="0.5">
              <path
                d={terrain.urbanLayout.ringRoadPath}
                fill="none"
                stroke="#0f172a"
                strokeWidth={34}
              />
              {terrain.urbanLayout.gridRoads.map((d, idx) => (
                <path
                  key={`mr-${idx}`}
                  d={d}
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth={24}
                />
              ))}
            </g>
          )}

          {/* Platôs laterais (apenas nos arquétipos que possuem relevo lateral) */}
          {terrain.hasSidePlateaus && terrain.westHighlandPath && (
            <path d={terrain.westHighlandPath} fill={landMid} opacity="0.88" />
          )}
          {terrain.hasSidePlateaus && terrain.eastRidgePath && (
            <path d={terrain.eastRidgePath} fill={landMid} opacity="0.88" />
          )}

          {/* Platô do cume / Esplanada */}
          {terrain.summitPlateauPath && (
            <path
              d={terrain.summitPlateauPath}
              fill={landHigh}
              stroke="rgba(254, 240, 138, 0.35)"
              strokeWidth={14}
            />
          )}

          {/* Hidrografia condicional (só desenha se o mapa realmente tiver rio/lagoa) */}
          {terrain.hasRiver && layout.riverPath && (
            <g>
              {terrain.hasAlpineLake && terrain.lagoonWithOutletPath && (
                <path
                  d={terrain.lagoonWithOutletPath}
                  fill={waterInner}
                  opacity="0.85"
                />
              )}
              <path
                d={layout.riverPath}
                clipPath={`url(#${clipId})`}
                fill="none"
                stroke={waterInner}
                strokeWidth={56}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.88"
              />
            </g>
          )}

          {/* Rotas das fases em miniatura */}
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
                  : 'rgba(241, 245, 249, 0.62)'
              }
              strokeWidth={edge.isBranch ? 24 : 34}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Pontos das fases (módulo principal × subfase × atual × Boss) */}
          {layout.nodes.map((n) => {
            const isCurrent = n.index === firstCurrentIdx;
            const isSpec = n.stage.status === 'specialist';
            const isDone = n.stage.status === 'completed' || isSpec;
            const isLocked = n.stage.status === 'locked';
            const radius = isCurrent
              ? 64
              : n.stage.isBoss
              ? 58
              : n.isSubStage
              ? 30
              : 44;

            return (
              <g key={n.stage.stageKey}>
                {isCurrent && (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={105}
                    fill="#38bdf8"
                    opacity="0.28"
                  />
                )}
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={radius}
                  fill={
                    isCurrent
                      ? '#38bdf8'
                      : isSpec
                      ? '#fbbf24'
                      : isDone
                      ? '#34d399'
                      : isLocked
                      ? '#334155'
                      : primaryAccent
                  }
                  stroke={isCurrent || n.stage.isBoss ? '#ffffff' : 'rgba(2,10,22,0.55)'}
                  strokeWidth={isCurrent ? 18 : 12}
                />
              </g>
            );
          })}
        </svg>

        {/* Janela visível da câmera */}
        <div
          className="absolute border border-cyan-300/90 bg-cyan-400/12 rounded-[4px] pointer-events-none transition-all duration-150"
          style={{
            left: `${viewRect.x}px`,
            top: `${viewRect.y}px`,
            width: `${viewRect.w}px`,
            height: `${viewRect.h}px`,
            borderColor: themeBackdrop?.minimapRectBorder,
            backgroundColor: themeBackdrop?.minimapRectBg,
          }}
        />
      </div>
    </div>
  );
}