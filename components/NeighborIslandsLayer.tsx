'use client';

import React, { useMemo } from 'react';
import { Star, Crown } from 'lucide-react';
import { ComputedWorld } from '../utils/gamificationEngine';
import type { MapThemeBackdrop } from '../utils/systemThemes';
import {
  detectIslandTheme,
  getIslandThemeById,
  type IslandArchetype,
  type IslandThemeConfig,
} from '../utils/islandThemes';

export interface NeighborIslandPlacement {
  world: ComputedWorld;
  theme: IslandThemeConfig;
  x: number;
  y: number;
  angle: number;
  coastAnchorX: number;
  coastAnchorY: number;
}

interface NeighborIslandsLayerProps {
  neighborWorlds: ComputedWorld[];
  worldWidth: number;
  worldHeight: number;
  islandCx: number;
  islandCy: number;
  islandRx: number;
  islandRy: number;
  travelingWorldId: string | null;
  themeBackdrop?: MapThemeBackdrop | null;
  didDragRef: React.MutableRefObject<boolean>;
  onSelectNeighbor: (world: ComputedWorld, pos: { x: number; y: number }) => void;
}

// Ângulos bem espaçados ao redor da ilha ativa (evita sobreposição de placas e barcos)
const RING_ANGLES = [
  -0.38, // Nordeste
  3.52,  // Noroeste
  0.42,  // Sudeste
  2.72,  // Sudoeste
  0.02,  // Leste
  3.12,  // Oeste
  -1.15, // Norte-Nordeste
  -1.99, // Norte-Noroeste
  1.15,  // Sul-Sudeste
  1.99,  // Sul-Sudoeste
];

export function computeNeighborPlacements(params: {
  neighborWorlds: ComputedWorld[];
  islandCx: number;
  islandCy: number;
  islandRx: number;
  islandRy: number;
}): NeighborIslandPlacement[] {
  const { neighborWorlds, islandCx, islandCy, islandRx, islandRy } = params;
  if (!neighborWorlds.length) return [];

  return neighborWorlds.map((world, idx) => {
    const theme =
      getIslandThemeById(world.biome.themeId) || detectIslandTheme(world.name, idx);

    const ringIndex = Math.floor(idx / RING_ANGLES.length);
    const slotInRing = idx % RING_ANGLES.length;
    const baseAngle = RING_ANGLES[slotInRing] + ringIndex * 0.24;

    const orbitRx = islandRx + 470 + ringIndex * 410;
    const orbitRy = islandRy + 430 + ringIndex * 370;

    const x = Math.round(islandCx + Math.cos(baseAngle) * orbitRx);
    const y = Math.round(islandCy + Math.sin(baseAngle) * orbitRy);

    const coastAnchorX = Math.round(islandCx + Math.cos(baseAngle) * (islandRx * 1.12));
    const coastAnchorY = Math.round(islandCy + Math.sin(baseAngle) * (islandRy * 1.12));

    return {
      world,
      theme,
      x,
      y,
      angle: baseAngle,
      coastAnchorX,
      coastAnchorY,
    };
  });
}

export const MiniIslandSilhouetteSvg: React.FC<{
  theme: IslandThemeConfig;
  isSpecialist: boolean;
  width?: number;
  height?: number;
}> = ({ theme, isSpecialist, width = 400, height = 260 }) => {
  const p = theme.palette;
  const arch: IslandArchetype = theme.archetype;
  const isCyber = theme.id === 'it_tech';
  const isDesert = theme.id === 'generic_desert';
  const isSnow = theme.id === 'generic_nordic';
  const isMaranhao = theme.id === 'maranhao_history';

  // Formato característico por arquétipo
  const landPath =
    arch === 'metropolis'
      ? 'M 42 74 Q 44 38 92 34 L 148 34 Q 196 38 198 74 Q 196 116 146 122 L 94 122 Q 44 116 42 74 Z'
      : arch === 'fortress'
      ? 'M 44 76 L 68 36 L 172 36 L 196 76 L 170 120 L 70 120 Z'
      : arch === 'archipelago_inner'
      ? 'M 40 76 C 46 42, 86 28, 128 34 C 166 38, 198 54, 194 84 C 190 112, 152 126, 108 122 C 66 120, 36 104, 40 76 Z'
      : 'M 42 78 C 44 44, 82 32, 122 32 C 162 32, 198 46, 198 78 C 198 110, 162 124, 120 124 C 78 124, 40 110, 42 78 Z';

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 240 156"
      fill="none"
    >
      {/* Recife / halo de água rasa */}
      <ellipse cx="120" cy="84" rx="108" ry="62" fill={p.waterInner} opacity="0.22" />
      <ellipse
        cx="120"
        cy="82"
        rx="96"
        ry="54"
        fill="none"
        stroke={isSpecialist ? '#fde047' : p.oceanFoam}
        strokeWidth="2.4"
        strokeDasharray="10 8"
        opacity={isSpecialist ? '0.82' : '0.52'}
      />

      {/* Sombra e paredão 2.5D */}
      <path d={landPath} fill="rgba(2, 8, 20, 0.52)" transform="translate(0, 16)" />
      <path d={landPath} fill={p.cliffDark} transform="translate(0, 10)" />
      <path d={landPath} fill={p.shoreSand} transform="translate(0, 4)" />

      {/* Superfície principal */}
      <path
        d={landPath}
        fill={p.landBase}
        stroke={isCyber ? '#22d3ee' : 'rgba(255,255,255,0.22)'}
        strokeWidth="2"
      />

      {/* Mini relevo / centro característico de cada arquétipo */}
      {arch === 'metropolis' ? (
        <g>
          {/* Ruas retas miniaturas */}
          <line x1="66" y1="86" x2="174" y2="86" stroke={p.roadBase} strokeWidth="9" strokeLinecap="round" />
          <line x1="120" y1="54" x2="120" y2="112" stroke={p.roadBase} strokeWidth="9" strokeLinecap="round" />
          <line x1="66" y1="86" x2="174" y2="86" stroke={p.roadStripe} strokeWidth="1.6" strokeDasharray="5 5" />
          {/* Mini prédios 2.5D */}
          <rect x="70" y="44" width="24" height="32" rx="2.5" fill="#1e3a5f" stroke="#94a3b8" strokeWidth="1.2" />
          <rect x="146" y="48" width="24" height="28" rx="2.5" fill="#334155" stroke="#94a3b8" strokeWidth="1.2" />
          <rect x="104" y="34" width="32" height="40" rx="3" fill={isCyber ? '#0f172a' : '#1e293b'} stroke={p.primary} strokeWidth="1.6" />
          <rect x="110" y="42" width="8" height="6" rx="1" fill={isCyber ? '#22d3ee' : '#fde047'} />
          <rect x="122" y="42" width="8" height="6" rx="1" fill="#7dd3fc" />
          <rect x="110" y="54" width="8" height="6" rx="1" fill="#7dd3fc" />
          <rect x="122" y="54" width="8" height="6" rx="1" fill={isCyber ? '#22d3ee' : '#fde047'} />
          <rect x="74" y="94" width="30" height="16" rx="3" fill="#4a8c5c" />
          <rect x="136" y="94" width="30" height="16" rx="3" fill="#cbd5e1" />
        </g>
      ) : arch === 'fortress' ? (
        <g>
          <path
            d="M 78 66 L 162 66 L 154 104 L 86 104 Z"
            fill={p.landHigh}
            stroke="#cbd5e1"
            strokeWidth="3.5"
            strokeDasharray="8 5"
          />
          <rect x="92" y="44" width="56" height="40" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="1.6" />
          <rect x="86" y="36" width="16" height="46" rx="2" fill="#64748b" stroke="#1e293b" strokeWidth="1.4" />
          <rect x="138" y="36" width="16" height="46" rx="2" fill="#64748b" stroke="#1e293b" strokeWidth="1.4" />
          <path d="M 120 46 L 130 51 V61 C130 68 124 72 120 74 C116 72 110 68 110 61 V51 Z" fill={p.primary} stroke="#f8fafc" strokeWidth="1.5" />
        </g>
      ) : arch === 'acropolis' ? (
        <g>
          <ellipse cx="120" cy="80" rx="54" ry="26" fill={p.landHigh} stroke="rgba(255,255,255,0.28)" strokeWidth="1.8" />
          <rect x="92" y="54" width="56" height="28" fill="#1e293b" />
          {[98, 108, 118, 128, 138].map((x) => (
            <rect key={x} x={x} y="55" width="4" height="26" fill="#f8fafc" />
          ))}
          <path d="M 86 56 L 120 36 L 154 56 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.5" />
          <circle cx="120" cy="48" r="4.5" fill={p.primary} />
        </g>
      ) : arch === 'heritage' ? (
        <g>
          <ellipse cx="120" cy="82" rx="54" ry="26" fill={p.landHigh} />
          <rect
            x="88"
            y="50"
            width="64"
            height="36"
            rx="2.5"
            fill="#f8fafc"
            stroke={isMaranhao ? '#1d4ed8' : '#94a3b8'}
            strokeWidth="1.8"
          />
          {isMaranhao &&
            [96, 110, 124, 138].map((x) => (
              <rect key={x} x={x} y="56" width="7" height="12" rx="3.5" fill="#1d4ed8" />
            ))}
          <path d="M 82 52 L 120 32 L 158 52 Z" fill={p.roofAccent} />
          <circle cx="72" cy="84" r="10" fill="#15803d" />
          <circle cx="168" cy="84" r="10" fill="#166534" />
        </g>
      ) : isDesert ? (
        <g>
          <path d="M 84 94 L 120 38 L 156 94 Z" fill="#c78b3e" stroke="#78350f" strokeWidth="1.6" />
          <path d="M 120 38 L 156 94 L 124 98 Z" fill="#925b1f" />
          <path d="M 111 52 L 120 38 L 129 52 Z" fill="#fde047" />
          <ellipse cx="76" cy="94" rx="16" ry="8" fill="#14b8a6" />
        </g>
      ) : (
        <g>
          {/* Terras Altas / Arquipélago Natural / Fiorde Nórdico */}
          <path d="M 74 92 L 106 42 L 138 92 Z" fill={p.cliffDark} />
          <path d="M 108 92 L 140 36 L 172 92 Z" fill={p.cliffLight} />
          {isSnow && (
            <>
              <path d="M 97 56 L 106 42 L 115 56 Z" fill="#f8fafc" />
              <path d="M 130 52 L 140 36 L 150 52 Z" fill="#f8fafc" />
            </>
          )}
          <path d="M 122 88 Q 134 102, 152 114" stroke={p.waterInner} strokeWidth="7" strokeLinecap="round" fill="none" />
          <circle cx="76" cy="86" r="11" fill={isSnow ? '#2c556e' : '#15803d'} />
          <circle cx="162" cy="86" r="10" fill={isSnow ? '#1e3a4c' : '#166534'} />
          {arch === 'archipelago_inner' && (
            <ellipse cx="204" cy="112" rx="16" ry="9" fill={p.landMid} stroke={p.shoreSand} strokeWidth="2.5" />
          )}
        </g>
      )}
    </svg>
  );
};

function NeighborIslandsLayerInner({
  neighborWorlds,
  worldWidth,
  worldHeight,
  islandCx,
  islandCy,
  islandRx,
  islandRy,
  travelingWorldId,
  didDragRef,
  onSelectNeighbor,
   themeBackdrop = null,
}: NeighborIslandsLayerProps) {
  const placements = useMemo(
    () =>
      computeNeighborPlacements({
        neighborWorlds,
        islandCx,
        islandCy,
        islandRx,
        islandRy,
      }),
    [neighborWorlds, islandCx, islandCy, islandRx, islandRy]
  );

  if (placements.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none select-none z-15">
      {/* ROTAS MARÍTIMAS TRACEJADAS CONECTANDO A ILHA ATIVA ÀS VIZINHAS */}
      <svg
        width={worldWidth}
        height={worldHeight}
        viewBox={`0 0 ${worldWidth} ${worldHeight}`}
        className="absolute inset-0 overflow-visible pointer-events-none"
      >
        {placements.map((item) => {
          const isTarget = travelingWorldId === item.world.disciplineId;
          const midX = (item.coastAnchorX + item.x) / 2;
          const midY = (item.coastAnchorY + item.y) / 2;
          const perpX = -(item.y - item.coastAnchorY) * 0.12;
          const perpY = (item.x - item.coastAnchorX) * 0.12;
          const ctrlX = midX + perpX;
          const ctrlY = midY + perpY;

          return (
            <g key={`sea-route-${item.world.disciplineId}`}>
              <path
                d={`M ${item.coastAnchorX} ${item.coastAnchorY} Q ${ctrlX} ${ctrlY}, ${item.x} ${item.y}`}
                fill="none"
                stroke={
                  isTarget
                    ? item.theme.palette.primary
                    : themeBackdrop
                    ? themeBackdrop.routeColor
                    : 'rgba(186, 230, 253, 0.38)'
                }
                strokeWidth={isTarget ? 6 : 4}
                strokeDasharray="14 16"
                strokeLinecap="round"
                className={isTarget ? 'rk-map-path-flow' : undefined}
              />
              <circle
                cx={item.coastAnchorX}
                cy={item.coastAnchorY}
                r="7"
                fill={
                  isTarget
                    ? item.theme.palette.primary
                    : themeBackdrop
                    ? themeBackdrop.routeDotColor
                    : 'rgba(186, 230, 253, 0.55)'
                }
              />
            </g>
          );
        })}
      </svg>

      {/* MINIATURAS CLICÁVEIS DAS ILHAS VIZINHAS */}
      {placements.map((item) => {
        const { world, theme, x, y } = item;
        const isTarget = travelingWorldId === world.disciplineId;

        return (
          <div
            key={world.disciplineId}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto"
            style={{ left: `${x}px`, top: `${y}px` }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (didDragRef.current) return;
                onSelectNeighbor(world, { x, y });
              }}
              className={`group relative flex flex-col items-center cursor-pointer transition-transform duration-300 focus:outline-none ${
                isTarget ? 'scale-115' : 'hover:scale-108 active:scale-95'
              }`}
              title={`Navegar para ${world.name}`}
            >
              {/* Halo pulsante quando selecionada para viagem */}
              {isTarget && (
                <span
                  className="absolute inset-4 rounded-full animate-ping opacity-35 pointer-events-none"
                  style={{ backgroundColor: theme.palette.primary }}
                />
              )}

              {/* Coroa de Especialista se a ilha vizinha estiver 100% dominada */}
              {world.isWorldSpecialist && (
                <div className="rk-map-float absolute -top-6 left-1/2 -translate-x-1/2 z-10">
                  <Crown
                    size={34}
                    className="text-amber-300 fill-amber-400 drop-shadow-[0_0_16px_rgba(251,191,36,0.95)]"
                  />
                </div>
              )}

              <MiniIslandSilhouetteSvg
                theme={theme}
                isSpecialist={world.isWorldSpecialist}
              />

              {/* Placa náutica flutuante da ilha vizinha */}
              <div
                className={`-mt-6 px-5 py-3 rounded-2xl border shadow-[0_14px_28px_rgba(0,0,0,0.58)] min-w-[270px] max-w-[335px] transition-colors ${
                  isTarget
                    ? 'bg-[#08192e]/96 border-cyan-300 ring-2 ring-cyan-400/50'
                    : 'bg-[#081526]/95 border-white/22 group-hover:border-cyan-300/80 group-hover:bg-[#0b1d36]/96'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5 mb-1">
                  <span
                    className="text-[11px] font-black uppercase tracking-[0.14em] truncate"
                    style={{ color: theme.palette.pathActive }}
                  >
                    {theme.badge}
                  </span>
                  <span className="text-xs font-black text-emerald-300 tabular-nums shrink-0">
                    {world.progressPercent}%
                  </span>
                </div>

                <p className="text-base font-black text-white leading-tight truncate text-left">
                  {world.name}
                </p>

                <div className="flex items-center justify-between gap-3 mt-2 text-xs font-bold text-slate-300/90">
                  <span className="flex items-center gap-1.5 text-amber-300">
                    <Star size={13} className="fill-amber-300" />
                    {world.earnedStars}/{world.maxStars}
                  </span>
                  <span className="text-[11px] font-black uppercase tracking-wider text-cyan-300 opacity-90 group-hover:opacity-100">
                    {isTarget ? 'Navegando...' : 'Viajar →'}
                  </span>
                </div>
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}

const NeighborIslandsLayer = React.memo(NeighborIslandsLayerInner);
export default NeighborIslandsLayer;