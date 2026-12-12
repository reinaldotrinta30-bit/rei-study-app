'use client';

import React, { useMemo } from 'react';
import { BiomeMeta } from '../utils/gamificationEngine';
import { IslandMapLayout } from '../utils/mapLayoutEngine';
import { getScenicPalette, ScenicPalette } from './GamifiedMapScenery';

interface GamifiedIslandArtProps {
  biome: BiomeMeta;
  layout: IslandMapLayout;
}

// Gera um contorno orgânico fechado (curvas suaves) abraçando a área da ilha
function buildOrganicIslandPath(
  left: number,
  top: number,
  width: number,
  height: number,
  seed: number
): string {
  const cx = left + width / 2;
  const cy = top + height / 2;
  const rx = width / 2;
  const ry = height / 2;
  const steps = 28;
  const pts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    // Ondulação natural de litoral (costa recortada sem ficar pontuda)
    const wobble =
      1 +
      Math.sin(angle * 3 + seed) * 0.045 +
      Math.cos(angle * 5 - seed * 0.7) * 0.028 +
      Math.sin(angle * 7 + seed * 1.3) * 0.015;

    // Forma super-elíptica (mais cheia nos cantos que um oval comum)
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const superCos = Math.sign(cosA) * Math.pow(Math.abs(cosA), 0.72);
    const superSin = Math.sign(sinA) * Math.pow(Math.abs(sinA), 0.72);

    pts.push({
      x: cx + superCos * rx * wobble,
      y: cy + superSin * ry * wobble,
    });
  }

  let d = '';
  for (let i = 0; i < steps; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % steps];
    const midX = (p0.x + p1.x) / 2;
    const midY = (p0.y + p1.y) / 2;
    if (i === 0) {
      const prev = pts[steps - 1];
      d += `M ${(prev.x + p0.x) / 2} ${(prev.y + p0.y) / 2} `;
    }
    d += `Q ${p0.x} ${p0.y}, ${midX} ${midY} `;
  }
  return d + 'Z';
}

// === PROPS 2.5D SEM COLISÃO ===

const IslandTree: React.FC<{ palette: ScenicPalette; variant: number; scale: number }> = ({
  palette,
  variant,
  scale,
}) => {
  if (variant === 2) {
    return (
      <svg width={56 * scale} height={74 * scale} viewBox="0 0 56 74" fill="none">
        <ellipse cx="28" cy="66" rx="18" ry="6" fill="rgba(2,6,23,0.45)" />
        <rect x="24" y="51" width="8" height="14" rx="2" fill="#5c3a21" />
        <path d="M28 6L47 33H9L28 6Z" fill={palette.treePrimary} />
        <path d="M28 17L50 45H6L28 17Z" fill={palette.treeSecondary} />
        <path d="M28 29L52 56H4L28 29Z" fill={palette.treePrimary} />
        <path d="M28 6L37 33H28V6Z" fill={palette.treeHighlight} opacity="0.28" />
      </svg>
    );
  }
  const isBlossom = variant === 1;
  const c1 = isBlossom ? palette.blossomDark : palette.treePrimary;
  const c2 = isBlossom ? palette.blossomColor : palette.treeSecondary;
  const c3 = isBlossom ? '#fce7f3' : palette.treeHighlight;

  return (
    <svg width={70 * scale} height={74 * scale} viewBox="0 0 70 74" fill="none">
      <ellipse cx="35" cy="66" rx="23" ry="7" fill="rgba(2,6,23,0.45)" />
      <path d="M31 46H39L41 65H29L31 46Z" fill="#6b4423" />
      <circle cx="21" cy="38" r="14" fill={c1} />
      <circle cx="49" cy="39" r="13" fill={c1} />
      <circle cx="35" cy="26" r="18" fill={c2} />
      <circle cx="28" cy="20" r="8" fill={c3} opacity="0.45" />
    </svg>
  );
};

const IslandRockBush: React.FC<{ palette: ScenicPalette; scale: number }> = ({ palette, scale }) => (
  <svg width={60 * scale} height={40 * scale} viewBox="0 0 60 40" fill="none">
    <ellipse cx="30" cy="33" rx="23" ry="6" fill="rgba(2,6,23,0.4)" />
    <path d="M7 31L15 16L27 18L32 31H7Z" fill={palette.rockDark} />
    <path d="M15 16L23 19L20 31H7L15 16Z" fill={palette.rockLight} opacity="0.55" />
    <circle cx="37" cy="25" r="10" fill={palette.treePrimary} />
    <circle cx="46" cy="27" r="7.5" fill={palette.treeSecondary} />
    <circle cx="43" cy="23" r="2" fill={palette.blossomColor} />
  </svg>
);

const IslandLamp: React.FC<{ palette: ScenicPalette; scale: number }> = ({ palette, scale }) => (
  <svg width={38 * scale} height={64 * scale} viewBox="0 0 38 64" fill="none">
    <ellipse cx="19" cy="59" rx="9" ry="3.5" fill="rgba(2,6,23,0.45)" />
    <circle cx="19" cy="17" r="17" fill={palette.lampGlow} opacity="0.16" />
    <circle cx="19" cy="17" r="9" fill={palette.lampGlow} opacity="0.34" />
    <rect x="17.5" y="20" width="3" height="37" rx="1.5" fill="#475569" />
    <rect x="14" y="54" width="10" height="4.5" rx="2" fill="#334155" />
    <circle cx="19" cy="17" r="4.2" fill="#fffbeb" />
  </svg>
);

const IslandLandmark: React.FC<{
  iconKey: BiomeMeta['iconKey'];
  palette: ScenicPalette;
  variant: number;
}> = ({ iconKey, palette, variant }) => {
  if (iconKey === 'finance' && variant % 2 === 0) {
    return (
      <svg width="126" height="110" viewBox="0 0 132 116" fill="none">
        <ellipse cx="66" cy="99" rx="54" ry="13" fill="rgba(2,6,23,0.5)" />
        <ellipse cx="66" cy="94" rx="48" ry="11" fill="#1b3554" stroke="#fbbf24" strokeOpacity="0.4" strokeWidth="1.5" />
        <rect x="22" y="84" width="88" height="10" rx="3" fill="#cbd5e1" />
        <rect x="27" y="77" width="78" height="8" rx="2" fill="#e2e8f0" />
        <rect x="31" y="42" width="70" height="36" fill="#1e293b" />
        {[36, 50, 64, 78, 89].map((x) => (
          <rect key={x} x={x} y="43" width="6.5" height="34" rx="1" fill="#f8fafc" />
        ))}
        <rect x="59" y="54" width="14" height="23" rx="7" fill="#fbbf24" />
        <path d="M23 44L66 17L109 44H23Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
        <circle cx="66" cy="33" r="6.5" fill="#f59e0b" />
        <ellipse cx="105" cy="87" rx="11" ry="4.5" fill="#b45309" />
        <ellipse cx="105" cy="82" rx="11" ry="4.5" fill="#f59e0b" />
        <ellipse cx="105" cy="77" rx="11" ry="4.5" fill="#fde047" />
      </svg>
    );
  }

  if (iconKey === 'finance') {
    return (
      <svg width="116" height="112" viewBox="0 0 122 118" fill="none">
        <ellipse cx="61" cy="102" rx="46" ry="11" fill="rgba(2,6,23,0.5)" />
        <ellipse cx="61" cy="97" rx="41" ry="9" fill="#17324f" stroke="#38bdf8" strokeOpacity="0.4" strokeWidth="1.5" />
        <rect x="20" y="20" width="38" height="77" rx="6" fill="#0f294a" stroke="#38bdf8" strokeWidth="1.6" />
        {[28, 40, 52, 64, 76].map((y) => (
          <g key={y}>
            <rect x="26" y={y} width="10" height="7" rx="1.5" fill="#7dd3fc" opacity="0.68" />
            <rect x="41" y={y} width="10" height="7" rx="1.5" fill="#fde047" opacity="0.72" />
          </g>
        ))}
        <rect x="63" y="40" width="38" height="57" rx="6" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.6" />
        <rect x="70" y="74" width="6" height="16" rx="1.5" fill="#34d399" />
        <rect x="79" y="64" width="6" height="26" rx="1.5" fill="#38bdf8" />
        <rect x="88" y="53" width="6" height="37" rx="1.5" fill="#fbbf24" />
      </svg>
    );
  }

  return (
    <svg width="114" height="108" viewBox="0 0 118 112" fill="none">
      <ellipse cx="59" cy="98" rx="44" ry="11" fill="rgba(2,6,23,0.5)" />
      <rect x="26" y="48" width="66" height="47" rx="6" fill="#1e293b" stroke={palette.accent} strokeWidth="1.6" />
      <path d="M35 48C35 30 83 30 83 48H35Z" fill={palette.accent} opacity="0.88" />
      <rect x="57" y="16" width="4" height="18" fill="#f8fafc" />
      <path d="M61 17L76 23L61 29V17Z" fill={palette.lampGlow} />
      <rect x="51" y="66" width="16" height="29" rx="8" fill={palette.lampGlow} opacity="0.88" />
    </svg>
  );
};

export default function GamifiedIslandArt({ biome, layout }: GamifiedIslandArtProps) {
  const palette = useMemo(() => getScenicPalette(biome.iconKey), [biome.iconKey]);

  // Calcula os contornos da ilha (costa, falésia 2.5D, areia e platô interno)
  const paths = useMemo(() => {
    const padX = 115;
    const padY = 65;
    const w = layout.worldWidth - padX * 2;
    const h = layout.worldHeight - padY * 2;
    const seed = biome.id.length * 1.7;

    return {
      foam: buildOrganicIslandPath(padX - 24, padY - 22, w + 48, h + 44, seed),
      shore: buildOrganicIslandPath(padX, padY, w, h, seed),
      plateau: buildOrganicIslandPath(padX + 58, padY + 46, w - 116, h - 92, seed + 0.9),
      innerGlow: buildOrganicIslandPath(padX + 125, padY + 95, w - 250, h - 190, seed + 1.8),
    };
  }, [layout.worldWidth, layout.worldHeight, biome.id]);

  // Distribuição de elementos 100% LIVRE DE COLISÕES (checa nós, placas e estradas)
  const safeProps = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'landmark' | 'tree' | 'rock' | 'lamp';
      x: number;
      y: number;
      scale: number;
      variant: number;
    }> = [];

    const isClear = (cx: number, cy: number, minNodeDist = 150) => {
      // 1. Mantém dentro da terra firme da ilha
      if (cx < 210 || cx > layout.worldWidth - 210 || cy < 130 || cy > layout.worldHeight - 140) {
        return false;
      }
      // 2. Evita todos os nós e suas placas laterais
      for (const n of layout.nodes) {
        const dist = Math.hypot(cx - n.x, cy - n.y);
        if (dist < minNodeDist) return false;
        const labelCenterX =
          n.branchSide === 'left' || (n.isBranch && n.branchSide === 'right')
            ? n.x + 150
            : n.x - 150;
        if (Math.abs(cx - labelCenterX) < 145 && Math.abs(cy - n.y) < 72) {
          return false;
        }
      }
      // 3. Evita sobrepor o meio das estradas
      for (const e of layout.edges) {
        const from = layout.nodes[e.fromIndex];
        const to = layout.nodes[e.toIndex];
        if (!from || !to) continue;
        const midX = (from.x + to.x) / 2;
        const midY = (from.y + to.y) / 2;
        if (Math.hypot(cx - midX, cy - midY) < 92) return false;
      }
      // 4. Evita empilhar 2 elementos no mesmo lugar
      for (const placed of items) {
        if (Math.hypot(cx - placed.x, cy - placed.y) < 95) return false;
      }
      return true;
    };

    // Tenta posicionar monumentos temáticos nas bordas nobres da ilha
    const rows = Math.max(4, Math.ceil(layout.worldHeight / 230));
    let landmarkIdx = 0;
    for (let r = 0; r < rows; r++) {
      const y = 190 + r * 225;
      const sideX = r % 2 === 0 ? layout.worldWidth - 275 : 275;
      if (isClear(sideX, y, 165)) {
        items.push({
          id: `lm-${r}`,
          kind: 'landmark',
          x: sideX,
          y,
          scale: 1,
          variant: landmarkIdx++,
        });
      }
    }

    // Distribui bosques, pedras e postes com pseudo-aleatório determinístico
    let seed = 42 + biome.id.length * 13;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const attempts = Math.min(110, Math.max(45, layout.nodes.length * 7));
    for (let i = 0; i < attempts; i++) {
      const x = 215 + rand() * (layout.worldWidth - 430);
      const y = 140 + rand() * (layout.worldHeight - 280);
      if (!isClear(x, y, 138)) continue;

      const roll = rand();
      const kind: 'tree' | 'rock' | 'lamp' =
        roll < 0.6 ? 'tree' : roll < 0.84 ? 'rock' : 'lamp';

      items.push({
        id: `prop-${i}`,
        kind,
        x,
        y,
        scale: 0.82 + rand() * 0.28,
        variant: Math.floor(rand() * 3),
      });
    }

    // Ordena por Y para profundidade 2.5D natural (quem está mais abaixo sobrepõe quem está atrás)
    return items.sort((a, b) => a.y - b.y);
  }, [layout, biome.id]);

  // Ondas sutis no oceano ao redor da ilha
  const oceanWaves = useMemo(
    () =>
      Array.from({ length: 14 }).map((_, i) => ({
        id: i,
        x: i % 2 === 0 ? 32 + (i % 3) * 18 : layout.worldWidth - 110 + (i % 2) * 24,
        y: 90 + i * Math.max(70, Math.floor((layout.worldHeight - 160) / 14)),
      })),
    [layout.worldWidth, layout.worldHeight]
  );

  return (
    <div className="absolute inset-0 pointer-events-none select-none">
      {/* CAMADA SVG: OCEANO, ESPUMA ANIMADA, FALÉSIA 2.5D E TERRENO COM MICRO-TEXTURA */}
      <svg
        width={layout.worldWidth}
        height={layout.worldHeight}
        viewBox={`0 0 ${layout.worldWidth} ${layout.worldHeight}`}
        className="absolute inset-0"
      >
        <defs>
          {/* Micro-textura sutil de terreno (elimina o visual liso/chapado) */}
          <pattern
            id="rkTerrainGrain"
            width="64"
            height="64"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="12" cy="14" r="1.4" fill="#ffffff" opacity="0.06" />
            <circle cx="44" cy="26" r="1.1" fill="#000000" opacity="0.1" />
            <circle cx="28" cy="50" r="1.5" fill="#ffffff" opacity="0.05" />
            <path
              d="M50 52 Q53 47 56 52 M52 52 Q54 48 58 51"
              stroke={palette.treeHighlight}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.12"
              fill="none"
            />
            <path
              d="M8 42 Q11 38 14 42"
              stroke={palette.treeHighlight}
              strokeWidth="1.1"
              strokeLinecap="round"
              opacity="0.1"
              fill="none"
            />
          </pattern>

          {/* Gradiente de luz atmosférica na ilha */}
          <radialGradient id="rkIslandLight" cx="35%" cy="20%" r="70%">
            <stop offset="0%" stopColor={palette.accent} stopOpacity="0.18" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
          </radialGradient>

          {/* Gradiente da falésia 2.5D (espessura da ilha) */}
          <linearGradient id="rkCliffGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3b2f2f" />
            <stop offset="100%" stopColor="#141a24" />
          </linearGradient>
        </defs>

        {/* Ondas animadas no oceano externo */}
        <g opacity="0.32">
          {oceanWaves.map((w) => (
            <path
              key={w.id}
              d={`M ${w.x} ${w.y} Q ${w.x + 18} ${w.y - 6}, ${w.x + 36} ${w.y} T ${w.x + 72} ${w.y}`}
              fill="none"
              stroke={palette.riverInner}
              strokeWidth="2.5"
              strokeLinecap="round"
              className="rk-ocean-wave"
            />
          ))}
        </g>

        {/* Espuma suave e água rasa abraçando o litoral */}
        <path
          d={paths.foam}
          fill={palette.riverOuter}
          opacity="0.28"
          className="rk-shore-foam"
        />
        <path
          d={paths.foam}
          fill="none"
          stroke="rgba(186, 230, 253, 0.35)"
          strokeWidth="3"
          strokeDasharray="18 14"
          className="rk-map-path-flow"
        />

        {/* Sombra profunda da ilha no mar */}
        <path
          d={paths.shore}
          fill="rgba(2, 6, 23, 0.58)"
          transform="translate(0, 32)"
        />

        {/* Falésia 2.5D (espessura de rocha/terra sob a borda) */}
        <path
          d={paths.shore}
          fill="url(#rkCliffGrad)"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="2"
          transform="translate(0, 18)"
        />

        {/* Superfície principal da Ilha */}
        <path
          d={paths.shore}
          fill={palette.plateauA}
          stroke={palette.plateauRim}
          strokeWidth="3"
        />

        {/* Micro-textura orgânica sobre a ilha */}
        <path d={paths.shore} fill="url(#rkTerrainGrain)" />

        {/* Platô elevado intermediário */}
        <path
          d={paths.plateau}
          fill={palette.plateauB}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="2"
          opacity="0.82"
        />
        <path d={paths.plateau} fill="url(#rkTerrainGrain)" />

        {/* Brilho central de atmosfera */}
        <path d={paths.innerGlow} fill="url(#rkIslandLight)" opacity="0.65" />
      </svg>

      {/* PROPS 2.5D EM PROFUNDIDADE (MONUMENTOS, ÁRVORES, ROCHAS E POSTES) */}
      {safeProps.map((prop) => (
        <div
          key={prop.id}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${prop.x}px`, top: `${prop.y}px` }}
        >
          {prop.kind === 'landmark' ? (
            <IslandLandmark
              iconKey={biome.iconKey}
              palette={palette}
              variant={prop.variant}
            />
          ) : prop.kind === 'tree' ? (
            <IslandTree palette={palette} variant={prop.variant} scale={prop.scale} />
          ) : prop.kind === 'rock' ? (
            <IslandRockBush palette={palette} scale={prop.scale} />
          ) : (
            <IslandLamp palette={palette} scale={prop.scale} />
          )}
        </div>
      ))}
    </div>
  );
}