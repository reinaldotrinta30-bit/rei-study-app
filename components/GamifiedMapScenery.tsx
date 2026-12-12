'use client';

import React, { useMemo } from 'react';
import { BiomeMeta } from '../utils/gamificationEngine';

export interface ScenicPalette {
  skyBg: string;
  terrainBase: string;
  plateauA: string;
  plateauB: string;
  plateauRim: string;
  riverBed: string;
  riverOuter: string;
  riverInner: string;
  accent: string;
  treePrimary: string;
  treeSecondary: string;
  treeHighlight: string;
  blossomDark: string;
  blossomColor: string;
  lampGlow: string;
  rockDark: string;
  rockLight: string;
}

export function getScenicPalette(iconKey: BiomeMeta['iconKey']): ScenicPalette {
  switch (iconKey) {
    case 'finance':
      return {
        skyBg: 'radial-gradient(ellipse at 25% 0%, #1c3b5e 0%, #0e2239 48%, #081424 100%)',
        terrainBase: '#0d2236',
        plateauA: '#133548',
        plateauB: '#184452',
        plateauRim: 'rgba(125, 211, 252, 0.14)',
        riverBed: 'rgba(2, 10, 24, 0.5)',
        riverOuter: 'rgba(14, 165, 233, 0.42)',
        riverInner: 'rgba(56, 189, 248, 0.68)',
        accent: '#fbbf24',
        treePrimary: '#15803d',
        treeSecondary: '#22c55e',
        treeHighlight: '#86efac',
        blossomDark: '#be185d',
        blossomColor: '#f472b6',
        lampGlow: '#fde047',
        rockDark: '#334155',
        rockLight: '#64748b',
      };
    case 'social':
      return {
        skyBg: 'radial-gradient(ellipse at 75% 0%, #0e4a6e 0%, #0a2440 50%, #061526 100%)',
        terrainBase: '#0a2138',
        plateauA: '#0e344d',
        plateauB: '#13465e',
        plateauRim: 'rgba(125, 211, 252, 0.16)',
        riverBed: 'rgba(2, 10, 24, 0.5)',
        riverOuter: 'rgba(56, 189, 248, 0.42)',
        riverInner: 'rgba(125, 211, 252, 0.68)',
        accent: '#38bdf8',
        treePrimary: '#0f766e',
        treeSecondary: '#14b8a6',
        treeHighlight: '#5eead4',
        blossomDark: '#0369a1',
        blossomColor: '#7dd3fc',
        lampGlow: '#7dd3fc',
        rockDark: '#334155',
        rockLight: '#64748b',
      };
    case 'law':
      return {
        skyBg: 'radial-gradient(ellipse at 25% 0%, #3d1e70 0%, #1c1338 52%, #0f0921 100%)',
        terrainBase: '#191133',
        plateauA: '#261b4d',
        plateauB: '#322461',
        plateauRim: 'rgba(196, 181, 253, 0.16)',
        riverBed: 'rgba(10, 4, 24, 0.55)',
        riverOuter: 'rgba(139, 92, 246, 0.36)',
        riverInner: 'rgba(196, 181, 253, 0.55)',
        accent: '#c084fc',
        treePrimary: '#4c1d95',
        treeSecondary: '#7c3aed',
        treeHighlight: '#c4b5fd',
        blossomDark: '#a21caf',
        blossomColor: '#f0abfc',
        lampGlow: '#f5d0fe',
        rockDark: '#3b3355',
        rockLight: '#6b5e91',
      };
    case 'language':
      return {
        skyBg: 'radial-gradient(ellipse at 70% 0%, #065f46 0%, #092c26 52%, #051916 100%)',
        terrainBase: '#082621',
        plateauA: '#0e3c32',
        plateauB: '#144f40',
        plateauRim: 'rgba(110, 231, 183, 0.15)',
        riverBed: 'rgba(2, 16, 14, 0.52)',
        riverOuter: 'rgba(20, 184, 166, 0.42)',
        riverInner: 'rgba(94, 234, 212, 0.62)',
        accent: '#34d399',
        treePrimary: '#166534',
        treeSecondary: '#10b981',
        treeHighlight: '#6ee7b7',
        blossomDark: '#be123c',
        blossomColor: '#fda4af',
        lampGlow: '#fef08a',
        rockDark: '#2f4542',
        rockLight: '#587873',
      };
    case 'math':
      return {
        skyBg: 'radial-gradient(ellipse at 30% 0%, #4a1c10 0%, #22152b 52%, #100c1f 100%)',
        terrainBase: '#1d1326',
        plateauA: '#2e1d36',
        plateauB: '#3e253e',
        plateauRim: 'rgba(253, 186, 116, 0.14)',
        riverBed: 'rgba(12, 6, 18, 0.55)',
        riverOuter: 'rgba(249, 115, 22, 0.36)',
        riverInner: 'rgba(253, 186, 116, 0.52)',
        accent: '#fb923c',
        treePrimary: '#9a3412',
        treeSecondary: '#ea580c',
        treeHighlight: '#fdba74',
        blossomDark: '#a16207',
        blossomColor: '#fde047',
        lampGlow: '#fed7aa',
        rockDark: '#44354a',
        rockLight: '#735b7a',
      };
    case 'tech':
      return {
        skyBg: 'radial-gradient(ellipse at 75% 0%, #093a4d 0%, #0a1c2e 52%, #040c18 100%)',
        terrainBase: '#071a29',
        plateauA: '#0b293d',
        plateauB: '#10384f',
        plateauRim: 'rgba(103, 232, 249, 0.18)',
        riverBed: 'rgba(2, 10, 20, 0.55)',
        riverOuter: 'rgba(6, 182, 212, 0.45)',
        riverInner: 'rgba(103, 232, 249, 0.72)',
        accent: '#22d3ee',
        treePrimary: '#0e7490',
        treeSecondary: '#06b6d4',
        treeHighlight: '#a5f3fc',
        blossomDark: '#0284c7',
        blossomColor: '#67e8f9',
        lampGlow: '#67e8f9',
        rockDark: '#1e3a4c',
        rockLight: '#476f85',
      };
    default:
      return {
        skyBg: 'radial-gradient(ellipse at 25% 0%, #1e3a8a 0%, #0e1e3d 52%, #071022 100%)',
        terrainBase: '#0b1a36',
        plateauA: '#132a52',
        plateauB: '#193766',
        plateauRim: 'rgba(125, 211, 252, 0.15)',
        riverBed: 'rgba(2, 8, 22, 0.52)',
        riverOuter: 'rgba(56, 189, 248, 0.38)',
        riverInner: 'rgba(125, 211, 252, 0.62)',
        accent: '#38bdf8',
        treePrimary: '#15803d',
        treeSecondary: '#22c55e',
        treeHighlight: '#86efac',
        blossomDark: '#be185d',
        blossomColor: '#f472b6',
        lampGlow: '#fde047',
        rockDark: '#334155',
        rockLight: '#64748b',
      };
  }
}

// === PROPS VETORIAIS 2.5D DE ALTA DEFINIÇÃO ===

const TreeProp: React.FC<{
  palette: ScenicPalette;
  variant?: 'lush' | 'blossom' | 'pine';
  scale?: number;
}> = ({ palette, variant = 'lush', scale = 1 }) => {
  const c1 = variant === 'blossom' ? palette.blossomDark : palette.treePrimary;
  const c2 = variant === 'blossom' ? palette.blossomColor : palette.treeSecondary;
  const c3 = variant === 'blossom' ? '#fce7f3' : palette.treeHighlight;

  if (variant === 'pine') {
    return (
      <svg width={58 * scale} height={76 * scale} viewBox="0 0 58 76" fill="none">
        <ellipse cx="29" cy="68" rx="19" ry="6" fill="rgba(2,6,23,0.48)" />
        <rect x="25" y="52" width="8" height="15" rx="2" fill="#5c3a21" />
        <path d="M29 6L48 34H10L29 6Z" fill={c1} />
        <path d="M29 17L51 46H7L29 17Z" fill={c2} />
        <path d="M29 29L53 57H5L29 29Z" fill={c1} />
        <path d="M29 6L38 34H29V6Z" fill={c3} opacity="0.28" />
        <path d="M29 17L40 46H29V17Z" fill={c3} opacity="0.2" />
      </svg>
    );
  }

  return (
    <svg width={72 * scale} height={76 * scale} viewBox="0 0 72 76" fill="none">
      <ellipse cx="36" cy="68" rx="24" ry="7.5" fill="rgba(2,6,23,0.48)" />
      <path d="M32 47H40L42 67H30L32 47Z" fill="#6b4423" />
      <circle cx="22" cy="39" r="15" fill={c1} />
      <circle cx="50" cy="40" r="14" fill={c1} />
      <circle cx="36" cy="27" r="19" fill={c2} />
      <circle cx="29" cy="21" r="8.5" fill={c3} opacity="0.45" />
      <circle cx="46" cy="35" r="6" fill={c3} opacity="0.25" />
    </svg>
  );
};

const BushRockProp: React.FC<{ palette: ScenicPalette; scale?: number }> = ({ palette, scale = 1 }) => (
  <svg width={62 * scale} height={42 * scale} viewBox="0 0 62 42" fill="none">
    <ellipse cx="31" cy="35" rx="24" ry="6" fill="rgba(2,6,23,0.42)" />
    {/* Pedra lapidada */}
    <path d="M8 33L16 17L28 19L33 33H8Z" fill={palette.rockDark} />
    <path d="M16 17L24 20L21 33H8L16 17Z" fill={palette.rockLight} opacity="0.55" />
    {/* Arbusto */}
    <circle cx="38" cy="26" r="11" fill={palette.treePrimary} />
    <circle cx="48" cy="28" r="8" fill={palette.treeSecondary} />
    <circle cx="36" cy="22" r="4" fill={palette.treeHighlight} opacity="0.4" />
    {/* Pontos florais */}
    <circle cx="44" cy="24" r="2" fill={palette.blossomColor} />
    <circle cx="33" cy="27" r="1.8" fill={palette.lampGlow} />
  </svg>
);

const LampProp: React.FC<{ palette: ScenicPalette; scale?: number }> = ({ palette, scale = 1 }) => (
  <svg width={40 * scale} height={68 * scale} viewBox="0 0 40 68" fill="none">
    <ellipse cx="20" cy="62" rx="10" ry="3.8" fill="rgba(2,6,23,0.48)" />
    <circle cx="20" cy="18" r="18" fill={palette.lampGlow} opacity="0.16" />
    <circle cx="20" cy="18" r="10" fill={palette.lampGlow} opacity="0.34" />
    <rect x="18.5" y="21" width="3" height="39" rx="1.5" fill="#475569" />
    <rect x="15" y="56" width="10" height="5" rx="2" fill="#334155" />
    <circle cx="20" cy="18" r="4.5" fill="#fffbeb" />
  </svg>
);

const CoinPlazaProp: React.FC<{ scale?: number }> = ({ scale = 1 }) => (
  <svg width={88 * scale} height={58 * scale} viewBox="0 0 88 58" fill="none">
    <ellipse cx="44" cy="40" rx="38" ry="15" fill="rgba(2,6,23,0.48)" />
    <ellipse cx="44" cy="36" rx="34" ry="13" fill="#1e3a5f" stroke="#38bdf8" strokeWidth="1.5" strokeOpacity="0.45" />
    <ellipse cx="44" cy="35" rx="26" ry="9" fill="#0f2540" />
    {/* Pilha esquerda */}
    <ellipse cx="34" cy="35" rx="11" ry="4.5" fill="#b45309" />
    <ellipse cx="34" cy="31" rx="11" ry="4.5" fill="#f59e0b" />
    <ellipse cx="34" cy="27" rx="11" ry="4.5" fill="#fde047" />
    {/* Moeda vertical em destaque */}
    <circle cx="52" cy="22" r="12" fill="#d97706" />
    <circle cx="51" cy="21" r="11" fill="#fbbf24" stroke="#fef08a" strokeWidth="1.5" />
    <text x="47" y="25.5" fill="#92400e" fontSize="13" fontWeight="900">$</text>
  </svg>
);

const LandmarkProp: React.FC<{
  iconKey: BiomeMeta['iconKey'];
  palette: ScenicPalette;
  variant: number;
  scale?: number;
}> = ({ iconKey, palette, variant, scale = 1 }) => {
  if (iconKey === 'finance' && variant % 3 === 0) {
    return (
      <svg width={132 * scale} height={116 * scale} viewBox="0 0 132 116" fill="none">
        {/* Praça / pedestal */}
        <ellipse cx="66" cy="99" rx="56" ry="14" fill="rgba(2,6,23,0.52)" />
        <ellipse cx="66" cy="94" rx="50" ry="12" fill="#1b3554" stroke="#fbbf24" strokeOpacity="0.35" strokeWidth="1.5" />
        {/* Degraus */}
        <rect x="22" y="84" width="88" height="10" rx="3" fill="#cbd5e1" />
        <rect x="27" y="77" width="78" height="8" rx="2" fill="#e2e8f0" />
        {/* Corpo */}
        <rect x="31" y="42" width="70" height="36" fill="#1e293b" />
        {[36, 50, 64, 78, 89].map((x) => (
          <rect key={x} x={x} y="43" width="6.5" height="34" rx="1" fill="#f8fafc" />
        ))}
        {/* Portal iluminado */}
        <rect x="59" y="54" width="14" height="23" rx="7" fill="#fbbf24" />
        <rect x="61" y="56" width="10" height="21" rx="5" fill="#fef08a" opacity="0.65" />
        {/* Frontão */}
        <path d="M23 44L66 17L109 44H23Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
        <circle cx="66" cy="33" r="6.5" fill="#f59e0b" />
        {/* Moedas */}
        <ellipse cx="105" cy="87" rx="12" ry="5" fill="#b45309" />
        <ellipse cx="105" cy="82" rx="12" ry="5" fill="#f59e0b" />
        <ellipse cx="105" cy="77" rx="12" ry="5" fill="#fde047" />
        <text x="101.5" y="80" fill="#92400e" fontSize="8" fontWeight="900">$</text>
      </svg>
    );
  }

  if (iconKey === 'finance' && variant % 3 === 1) {
    return (
      <svg width={122 * scale} height={118 * scale} viewBox="0 0 122 118" fill="none">
        <ellipse cx="61" cy="102" rx="48" ry="12" fill="rgba(2,6,23,0.52)" />
        <ellipse cx="61" cy="97" rx="43" ry="10" fill="#17324f" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="1.5" />
        {/* Torre de vidro */}
        <rect x="20" y="20" width="38" height="77" rx="6" fill="#0f294a" stroke="#38bdf8" strokeWidth="1.6" />
        <rect x="24" y="14" width="30" height="8" rx="3" fill="#1e3a5f" />
        {[28, 40, 52, 64, 76].map((y) => (
          <g key={y}>
            <rect x="26" y={y} width="10" height="7" rx="1.5" fill="#7dd3fc" opacity="0.68" />
            <rect x="41" y={y} width="10" height="7" rx="1.5" fill="#fde047" opacity="0.72" />
          </g>
        ))}
        {/* Torre com gráfico ascendente */}
        <rect x="63" y="40" width="38" height="57" rx="6" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.6" />
        <rect x="70" y="74" width="6" height="16" rx="1.5" fill="#34d399" />
        <rect x="79" y="64" width="6" height="26" rx="1.5" fill="#38bdf8" />
        <rect x="88" y="53" width="6" height="37" rx="1.5" fill="#fbbf24" />
        <path d="M69 66L79 58L91 48" stroke="#fef08a" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (iconKey === 'finance' && variant % 3 === 2) {
    return <CoinPlazaProp scale={scale * 1.15} />;
  }

  if (iconKey === 'social') {
    return (
      <svg width={116 * scale} height={110 * scale} viewBox="0 0 116 110" fill="none">
        <ellipse cx="58" cy="95" rx="44" ry="11" fill="rgba(2,6,23,0.5)" />
        <rect x="26" y="44" width="64" height="49" rx="7" fill="#0f2942" stroke="#38bdf8" strokeWidth="1.5" />
        <path d="M58 14L82 25V47C82 64 71 76 58 83C45 76 34 64 34 47V25L58 14Z" fill="#0284c7" stroke="#bae6fd" strokeWidth="2" />
        <path d="M49 49L56 56L70 41" stroke="#fef08a" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  if (iconKey === 'tech') {
    return (
      <svg width={112 * scale} height={116 * scale} viewBox="0 0 112 116" fill="none">
        <ellipse cx="56" cy="100" rx="40" ry="11" fill="rgba(2,6,23,0.52)" />
        <path d="M56 12L82 56L56 96L30 56L56 12Z" fill="#0e7490" stroke="#67e8f9" strokeWidth="2" />
        <path d="M56 12L82 56L56 62V12Z" fill="#22d3ee" opacity="0.55" />
        <circle cx="56" cy="56" r="10" fill="#cffafe" />
      </svg>
    );
  }

  return (
    <svg width={118 * scale} height={112 * scale} viewBox="0 0 118 112" fill="none">
      <ellipse cx="59" cy="98" rx="46" ry="11" fill="rgba(2,6,23,0.5)" />
      <rect x="26" y="48" width="66" height="47" rx="6" fill="#1e293b" stroke={palette.accent} strokeWidth="1.6" />
      <path d="M35 48C35 30 83 30 83 48H35Z" fill={palette.accent} opacity="0.88" />
      <rect x="57" y="16" width="4" height="18" fill="#f8fafc" />
      <path d="M61 17L76 23L61 29V17Z" fill={palette.lampGlow} />
      <rect x="51" y="66" width="16" height="29" rx="8" fill={palette.lampGlow} opacity="0.88" />
      <rect x="34" y="58" width="10" height="13" rx="3" fill="#94a3b8" opacity="0.6" />
      <rect x="74" y="58" width="10" height="13" rx="3" fill="#94a3b8" opacity="0.6" />
    </svg>
  );
};

interface GamifiedMapSceneryProps {
  biome: BiomeMeta;
  canvasHeight: number;
  stageCount: number;
  nodeStepY: number;
  topPad: number;
}

export default function GamifiedMapScenery({
  biome,
  canvasHeight,
  stageCount,
  nodeStepY,
  topPad,
}: GamifiedMapSceneryProps) {
  const palette = useMemo(() => getScenicPalette(biome.iconKey), [biome.iconKey]);

  // Elementos decorativos espalhados por toda a largura da tela (alas desktop + margens mobile)
  const sceneryProps = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'landmark' | 'tree' | 'bush' | 'lamp';
      leftPct: number;
      topPx: number;
      scale: number;
      variant: number;
      desktopOnly?: boolean;
    }> = [];

    const rows = Math.max(4, stageCount);
    for (let i = 0; i < rows; i++) {
      const y = topPad + i * nodeStepY;
      const isEven = i % 2 === 0;

      // === ALAS LARGAS (EXCLUSIVAS DESKTOP >= 1024px) PARA PREENCHER 100% DA TELA ===
      // Monumento alternando entre ala esquerda (9%) e ala direita (91%)
      items.push({
        id: `desk-lm-${i}`,
        kind: 'landmark',
        leftPct: isEven ? 90 : 10,
        topPx: y - 16,
        scale: 0.96,
        variant: i,
        desktopOnly: true,
      });

      // Bosques e rochas nas duas extremidades da tela no desktop
      items.push({
        id: `desk-tr-l-${i}`,
        kind: 'tree',
        leftPct: isEven ? 7 : 15,
        topPx: y + 52,
        scale: 0.95 + (i % 2) * 0.12,
        variant: i % 3,
        desktopOnly: true,
      });

      items.push({
        id: `desk-tr-r-${i}`,
        kind: 'tree',
        leftPct: isEven ? 83 : 93,
        topPx: y + 60,
        scale: 0.92 + ((i + 1) % 2) * 0.14,
        variant: (i + 1) % 3,
        desktopOnly: true,
      });

      items.push({
        id: `desk-bush-${i}`,
        kind: 'bush',
        leftPct: isEven ? 15 : 85,
        topPx: y - 42,
        scale: 0.95,
        variant: i,
        desktopOnly: true,
      });

      // === ELEMENTOS DE BORDA VISÍVEIS TAMBÉM NO MOBILE ===
      items.push({
        id: `edge-tr-${i}`,
        kind: 'tree',
        leftPct: isEven ? 6 : 94,
        topPx: y + 42,
        scale: 0.84 + (i % 2) * 0.1,
        variant: (i + 2) % 3,
        desktopOnly: false,
      });

      items.push({
        id: `edge-lamp-${i}`,
        kind: 'lamp',
        leftPct: isEven ? 12 : 88,
        topPx: y - 22,
        scale: 0.82,
        variant: i,
        desktopOnly: false,
      });

      if (i % 2 === 1) {
        items.push({
          id: `edge-bush-${i}`,
          kind: 'bush',
          leftPct: 8,
          topPx: y + 72,
          scale: 0.8,
          variant: i,
          desktopOnly: false,
        });
      }
    }

    return items;
  }, [stageCount, nodeStepY, topPad]);

  const fireflies = useMemo(
    () =>
      Array.from({ length: Math.min(28, Math.max(14, stageCount * 3)) }).map((_, i) => ({
        id: i,
        left: `${(i * 17 + 5) % 92 + 4}%`,
        top: `${((i * 129) % Math.max(420, canvasHeight - 80)) + 40}px`,
        delay: `${(i % 7) * 0.55}s`,
        size: 3 + (i % 3) * 1.8,
      })),
    [stageCount, canvasHeight]
  );

  return (
    <div className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden select-none">
      {/* CAMADA 1: TERRENO TOPOGRÁFICO EM TERRAÇOS + RIO FULL-BLEED (100% DA LARGURA) */}
      <svg
        viewBox={`0 0 1440 ${canvasHeight}`}
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full"
      >
        <defs>
          <radialGradient id="rkSceneryHaloA" cx="18%" cy="10%" r="55%">
            <stop offset="0%" stopColor={palette.accent} stopOpacity="0.2" />
            <stop offset="100%" stopColor={palette.accent} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="rkSceneryHaloB" cx="84%" cy="74%" r="55%">
            <stop offset="0%" stopColor={palette.accent} stopOpacity="0.16" />
            <stop offset="100%" stopColor={palette.accent} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="rkRiverWaterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.riverOuter} />
            <stop offset="50%" stopColor={palette.riverInner} />
            <stop offset="100%" stopColor={palette.riverOuter} />
          </linearGradient>
        </defs>

        {/* Atmosfera base */}
        <rect width="1440" height={canvasHeight} fill="url(#rkSceneryHaloA)" />
        <rect width="1440" height={canvasHeight} fill="url(#rkSceneryHaloB)" />

        {/* Platô superior orgânico com borda luminosa */}
        <path
          d={`M -40 ${canvasHeight * 0.1} Q 340 ${canvasHeight * 0.03}, 720 ${canvasHeight * 0.14} T 1480 ${canvasHeight * 0.09} L 1480 ${canvasHeight * 0.44} Q 1080 ${canvasHeight * 0.52}, 680 ${canvasHeight * 0.4} T -40 ${canvasHeight * 0.48} Z`}
          fill={palette.plateauA}
          stroke={palette.plateauRim}
          strokeWidth="2"
          opacity="0.65"
        />

        {/* Platô intermediário */}
        <path
          d={`M -40 ${canvasHeight * 0.46} Q 420 ${canvasHeight * 0.38}, 860 ${canvasHeight * 0.52} T 1480 ${canvasHeight * 0.47} L 1480 ${canvasHeight * 0.82} Q 1040 ${canvasHeight * 0.88}, 620 ${canvasHeight * 0.78} T -40 ${canvasHeight * 0.85} Z`}
          fill={palette.plateauB}
          stroke={palette.plateauRim}
          strokeWidth="2"
          opacity="0.52"
        />

        {/* Colina inferior */}
        <path
          d={`M -40 ${canvasHeight * 0.78} Q 460 ${canvasHeight * 0.7}, 920 ${canvasHeight * 0.83} T 1480 ${canvasHeight * 0.76} L 1480 ${canvasHeight + 20} L -40 ${canvasHeight + 20} Z`}
          fill={palette.plateauA}
          stroke={palette.plateauRim}
          strokeWidth="2"
          opacity="0.62"
        />

        {/* Rio sinuoso cortando todo o mapa sem corte nas bordas */}
        <path
          d={`M -100 ${canvasHeight * 0.22} C 360 ${canvasHeight * 0.28}, 420 ${canvasHeight * 0.46}, 760 ${canvasHeight * 0.52} S 1160 ${canvasHeight * 0.7}, 1540 ${canvasHeight * 0.76}`}
          fill="none"
          stroke={palette.riverBed}
          strokeWidth="104"
          strokeLinecap="round"
        />
        <path
          d={`M -100 ${canvasHeight * 0.22} C 360 ${canvasHeight * 0.28}, 420 ${canvasHeight * 0.46}, 760 ${canvasHeight * 0.52} S 1160 ${canvasHeight * 0.7}, 1540 ${canvasHeight * 0.76}`}
          fill="none"
          stroke="rgba(186, 230, 253, 0.2)"
          strokeWidth="80"
          strokeLinecap="round"
        />
        <path
          d={`M -100 ${canvasHeight * 0.22} C 360 ${canvasHeight * 0.28}, 420 ${canvasHeight * 0.46}, 760 ${canvasHeight * 0.52} S 1160 ${canvasHeight * 0.7}, 1540 ${canvasHeight * 0.76}`}
          fill="none"
          stroke="url(#rkRiverWaterGrad)"
          strokeWidth="66"
          strokeLinecap="round"
        />
        <path
          d={`M -100 ${canvasHeight * 0.22} C 360 ${canvasHeight * 0.28}, 420 ${canvasHeight * 0.46}, 760 ${canvasHeight * 0.52} S 1160 ${canvasHeight * 0.7}, 1540 ${canvasHeight * 0.76}`}
          fill="none"
          stroke="rgba(255, 255, 255, 0.28)"
          strokeWidth="6"
          strokeDasharray="28 38"
          strokeLinecap="round"
          className="rk-map-path-flow"
        />
      </svg>

      {/* CAMADA 2: ARQUITETURA, VEGETAÇÃO, PEDRAS E POSTES DE PONTA A PONTA */}
      {sceneryProps.map((item) => (
        <div
          key={item.id}
          className={`absolute -translate-x-1/2 -translate-y-1/2 ${
            item.desktopOnly ? 'hidden lg:block' : 'block'
          }`}
          style={{ left: `${item.leftPct}%`, top: `${item.topPx}px` }}
        >
          {item.kind === 'landmark' ? (
            <LandmarkProp
              iconKey={biome.iconKey}
              palette={palette}
              variant={item.variant}
              scale={item.scale}
            />
          ) : item.kind === 'tree' ? (
            <TreeProp
              palette={palette}
              scale={item.scale}
              variant={item.variant === 0 ? 'lush' : item.variant === 1 ? 'blossom' : 'pine'}
            />
          ) : item.kind === 'bush' ? (
            <BushRockProp palette={palette} scale={item.scale} />
          ) : (
            <LampProp palette={palette} scale={item.scale} />
          )}
        </div>
      ))}

      {/* CAMADA 3: NÉVOA SUTIL + VAGA-LUMES */}
      <div
        className="rk-map-cloud absolute top-10 left-[8%] w-56 h-16 rounded-full bg-white/[0.04] blur-2xl"
      />
      <div
        className="rk-map-cloud absolute top-[42%] right-[12%] w-72 h-20 rounded-full bg-white/[0.035] blur-2xl"
        style={{ animationDelay: '4s' }}
      />

      {fireflies.map((f) => (
        <span
          key={f.id}
          className="rk-map-firefly absolute rounded-full"
          style={{
            left: f.left,
            top: f.top,
            width: `${f.size}px`,
            height: `${f.size}px`,
            backgroundColor: palette.lampGlow,
            boxShadow: `0 0 12px ${palette.lampGlow}`,
            animationDelay: f.delay,
          }}
        />
      ))}
    </div>
  );
}