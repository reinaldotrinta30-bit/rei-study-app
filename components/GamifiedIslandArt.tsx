'use client';

import React, { useMemo } from 'react';
import { BiomeMeta } from '../utils/gamificationEngine';
import { IslandMapLayout } from '../utils/mapLayoutEngine';
import UrbanCityBlocksSvg from './UrbanCityBlocksSvg';
import type { MapThemeBackdrop } from '../utils/systemThemes';
import {
  detectIslandTheme,
  getIslandThemeById,
  type IslandArchetype,
  type IslandThemeConfig,
  type MonumentKind,
  type SurfaceMode,
  type VegetationStyle,
} from '../utils/islandThemes';

interface GamifiedIslandArtProps {
  themeBackdrop?: MapThemeBackdrop | null;
  biome: BiomeMeta;
  layout: IslandMapLayout;
  disciplineName?: string;
}

interface IslandArtTheme {
  reefGlow: string;
  sandRim: string;
  cliffDark: string;
  cliffMid: string;
  cliffLight: string;
  grassBase: string;
  grassMid: string;
  grassHigh: string;
  riverDeep: string;
  riverMid: string;
  riverHighlight: string;
  treeDark: string;
  treeMid: string;
  treeLight: string;
  blossomDark: string;
  blossomLight: string;
  roofColor: string;
  accent: string;
  roadBase: string;
  roadBorder: string;
  roadStripe: string;
  oceanFoam: string;
  surfaceMode: SurfaceMode;
  isSnow: boolean;
  isDesert: boolean;
  isCyber: boolean;
  isMaranhao: boolean;
  isUrban: boolean;
}

function buildIslandArtTheme(theme: IslandThemeConfig): IslandArtTheme {
  const p = theme.palette;
  const veg = theme.terrain.vegetation;
  const surfaceMode = theme.terrain.surfaceMode;
  const isSnow = surfaceMode === 'nordic_snow';
  const isDesert = surfaceMode === 'desert_sand';
  const isCyber = surfaceMode === 'cyber_grid';
  const isUrban = surfaceMode === 'urban_city';
  const isMaranhao = theme.id === 'maranhao_history';

  let treeDark = '#14532d';
  let treeMid = '#217a48';
  let treeLight = '#86efac';
  let blossomDark = p.secondary;
  let blossomLight = p.pathActive;

  if (veg === 'nordic_spruce') {
    treeDark = '#1e3a4c';
    treeMid = '#2c556e';
    treeLight = '#e0f2fe';
    blossomDark = '#0284c7';
    blossomLight = '#bae6fd';
  } else if (veg === 'desert_oasis') {
    treeDark = '#1f5c3a';
    treeMid = '#2f8252';
    treeLight = '#a3e635';
    blossomDark = '#d97706';
    blossomLight = '#fde68a';
  } else if (veg === 'cypress_olive') {
    treeDark = '#1b4d3e';
    treeMid = '#2f6e57';
    treeLight = '#a7f3d0';
  } else if (veg === 'urban_trees') {
    treeDark = isCyber ? '#0f4c5c' : '#166534';
    treeMid = isCyber ? '#157a8c' : '#228b4e';
    treeLight = isCyber ? '#67e8f9' : '#86efac';
  } else if (veg === 'babassu_colonial') {
    treeDark = '#14532d';
    treeMid = '#1e7a42';
    treeLight = '#86efac';
    blossomDark = '#be123c';
    blossomLight = '#fda4af';
  }

  return {
    reefGlow: isDesert ? '#2dd4bf' : isCyber ? '#22d3ee' : p.waterInner,
    sandRim: p.shoreSand,
    cliffDark: p.cliffDark,
    cliffMid: p.cliffLight,
    cliffLight: isSnow ? '#9db0c4' : p.cliffLight,
    grassBase: p.landBase,
    grassMid: p.landMid,
    grassHigh: p.landHigh,
    riverDeep: isCyber ? '#0b4f6c' : p.oceanShallow,
    riverMid: p.waterInner,
    riverHighlight: isCyber ? '#67e8f9' : p.oceanFoam,
    treeDark,
    treeMid,
    treeLight,
    blossomDark,
    blossomLight,
    roofColor: p.roofAccent,
    accent: p.primary,
    roadBase: p.roadBase,
    roadBorder: p.roadBorder,
    roadStripe: p.roadStripe,
    oceanFoam: p.oceanFoam,
    surfaceMode,
    isSnow,
    isDesert,
    isCyber,
    isMaranhao,
    isUrban,
  };
}

const FacetedBoulderSvg: React.FC<{
  x: number;
  y: number;
  scale?: number;
  art: IslandArtTheme;
}> = ({ x, y, scale = 1, art }) => (
  <g transform={`translate(${x}, ${y}) scale(${scale})`}>
    <ellipse cx="0" cy="8" rx="14" ry="5" fill="rgba(2, 12, 22, 0.35)" />
    <path d="M-12 7 L-8 -5 L2 -8 L12 -2 L13 7 Z" fill={art.cliffDark} />
    <path d="M-12 7 L-8 -5 L2 -8 L1 7 Z" fill={art.cliffMid} />
    <path
      d="M-8 -5 L2 -8 L6 -1 L-4 1 Z"
      fill={art.isSnow ? '#f8fafc' : art.cliffLight}
      opacity="0.88"
    />
  </g>
);

// === PROPS COSTEIROS E MARÍTIMOS ===

const SailboatProp: React.FC<{ flip?: boolean; scale?: number; accent?: string }> = ({
  flip = false,
  scale = 1,
  accent = '#f59e0b',
}) => (
  <svg
    width={96 * scale}
    height={86 * scale}
    viewBox="0 0 88 78"
    fill="none"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    className="rk-boat-bob"
  >
    <ellipse cx="44" cy="64" rx="31" ry="8" fill="rgba(2,12,28,0.35)" />
    <path d="M12 65 Q30 71 50 65 T80 65" stroke="rgba(186,230,253,0.52)" strokeWidth="2" fill="none" />
    <path d="M16 52 H72 L64 63 H24 L16 52 Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1.5" />
    <path d="M21 58 H67 L64 63 H24 L21 58 Z" fill="#1e3a5f" />
    <rect x="42" y="10" width="2.8" height="42" fill="#78350f" />
    <path d="M44 12 L68 48 H44 V12 Z" fill="#fffbeb" stroke="#e2e8f0" strokeWidth="1.2" />
    <path d="M41 18 L23 47 H41 V18 Z" fill="#e0f2fe" stroke="#cbd5e1" strokeWidth="1.2" />
    <path d="M44 10 L54 13 L44 16 V10 Z" fill={accent} />
  </svg>
);

const HarborDockProp: React.FC<{ archetype: IslandArchetype; art: IslandArtTheme }> = ({
  archetype,
  art,
}) => {
  if (archetype === 'metropolis') {
    return (
      <svg width="174" height="118" viewBox="0 0 174 118" fill="none">
        <ellipse cx="86" cy="82" rx="66" ry="20" fill="rgba(2,12,26,0.42)" />
        {[34, 66, 98, 130].map((x) => (
          <rect key={x} x={x} y="52" width="8" height="32" rx="2" fill="#334155" />
        ))}
        <path d="M20 62 L138 30 L158 48 L40 80 Z" fill="#94a3b8" stroke="#334155" strokeWidth="2" />
        <path d="M25 63 L137 33 L151 46 L39 76 Z" fill="#cbd5e1" />
        <line x1="36" y1="68" x2="140" y2="40" stroke={art.accent} strokeWidth="2.5" strokeDasharray="8 6" />
        <path d="M104 34 L132 26 L142 36 L114 44 Z" fill="#1e293b" />
        <path d="M104 20 L132 12 L142 22 L114 30 Z" fill="#38bdf8" opacity="0.85" />
        <rect x="112" y="24" width="18" height="14" fill="#0f172a" />
        <rect x="115" y="27" width="12" height="7" fill="#7dd3fc" />
        <circle cx="42" cy="60" r="10" fill={art.accent} opacity="0.28" />
        <rect x="40.5" y="44" width="3" height="20" fill="#1e293b" />
        <circle cx="42" cy="44" r="3.5" fill={art.accent} />
      </svg>
    );
  }

  if (archetype === 'fortress') {
    return (
      <svg width="166" height="112" viewBox="0 0 166 112" fill="none">
        <ellipse cx="82" cy="78" rx="60" ry="18" fill="rgba(2,12,26,0.42)" />
        <path d="M24 60 L130 34 L148 50 L42 76 Z" fill="#475569" stroke="#1e293b" strokeWidth="2" />
        <path d="M28 57 L128 32 L142 45 L42 70 Z" fill="#94a3b8" />
        <rect x="108" y="20" width="22" height="24" rx="2" fill="#64748b" stroke="#1e293b" strokeWidth="1.5" />
        <path d="M105 20 H133 V25 H105 Z" fill="#334155" />
        <rect x="116" y="28" width="6" height="10" rx="3" fill="#0f172a" />
        <rect x="40" y="46" width="3" height="18" fill="#1e293b" />
        <path d="M43 46 L57 50 L43 54 Z" fill={art.accent} />
      </svg>
    );
  }

  return (
    <svg width="160" height="110" viewBox="0 0 160 110" fill="none">
      <ellipse cx="78" cy="76" rx="58" ry="18" fill="rgba(2,12,26,0.38)" />
      {[34, 62, 90, 118].map((x) => (
        <g key={x}>
          <rect x={x} y="46" width="6" height="32" rx="2" fill="#451a03" />
          <rect x={x} y="66" width="6" height="14" rx="2" fill="#78350f" opacity="0.6" />
        </g>
      ))}
      <path d="M24 58 L128 32 L144 46 L40 72 Z" fill="#92400e" stroke="#451a03" strokeWidth="1.8" />
      {[36, 52, 68, 84, 100, 116].map((x, idx) => (
        <line
          key={x}
          x1={x}
          y1={56 - idx * 4.2}
          x2={x + 15}
          y2={69 - idx * 4.2}
          stroke="#451a03"
          strokeWidth="1.4"
          opacity="0.6"
        />
      ))}
      <ellipse cx="116" cy="40" rx="6" ry="7" fill="#b45309" stroke="#451a03" strokeWidth="1.2" />
      <circle cx="38" cy="56" r="11" fill="#fde047" opacity="0.28" />
      <rect x="36.5" y="42" width="3" height="18" fill="#334155" />
      <circle cx="38" cy="42" r="3.5" fill="#fef08a" />
    </svg>
  );
};

const LighthouseProp: React.FC<{
  archetype: IslandArchetype;
  art: IslandArtTheme;
  uid: string;
  scale?: number;
}> = ({ archetype, art, uid, scale = 1 }) => {
  if (archetype === 'metropolis') {
    return (
      <svg width={104 * scale} height={150 * scale} viewBox="0 0 96 138" fill="none">
        <path d="M48 28 L96 10 L96 46 Z" fill={`url(#rk25dLightBeam-${uid})`} opacity="0.58" />
        <ellipse cx="48" cy="122" rx="32" ry="10" fill="rgba(2,10,24,0.48)" />
        <rect x="36" y="42" width="24" height="78" rx="4" fill="#334155" stroke="#94a3b8" strokeWidth="1.4" />
        <rect x="42" y="50" width="12" height="62" rx="2" fill="#0f172a" />
        {[56, 70, 84, 98].map((y) => (
          <rect key={y} x="44" y={y} width="8" height="6" rx="1" fill={art.accent} opacity="0.85" />
        ))}
        <path d="M26 42 L34 24 H62 L70 42 Z" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.4" />
        <rect x="35" y="28" width="26" height="9" rx="2" fill={art.isCyber ? '#22d3ee' : '#fef08a'} />
        <line x1="48" y1="8" x2="48" y2="24" stroke="#cbd5e1" strokeWidth="2.4" />
        <circle cx="48" cy="8" r="3.5" fill={art.accent} />
      </svg>
    );
  }

  if (art.isDesert) {
    return (
      <svg width={102 * scale} height={148 * scale} viewBox="0 0 96 138" fill="none">
        <ellipse cx="48" cy="122" rx="30" ry="10" fill="rgba(2,10,24,0.45)" />
        <rect x="26" y="106" width="44" height="14" rx="2" fill="#92400e" />
        <path d="M36 108 L42 26 H54 L60 108 Z" fill="#e5b870" stroke="#92400e" strokeWidth="1.4" />
        <path d="M48 26 H54 L60 108 H48 Z" fill="#c79148" />
        <path d="M42 26 L48 12 L54 26 Z" fill="#fde047" />
        <circle cx="48" cy="18" r="14" fill="#fde047" opacity="0.3" />
      </svg>
    );
  }

  const stripeColor = art.isMaranhao ? '#1d4ed8' : '#dc2626';
  return (
    <svg width={108 * scale} height={152 * scale} viewBox="0 0 96 138" fill="none">
      <path d="M48 30 L96 12 L96 48 Z" fill={`url(#rk25dLightBeam-${uid})`} opacity="0.62" />
      <ellipse cx="48" cy="122" rx="34" ry="11" fill="rgba(2,10,24,0.48)" />
      <path d="M16 120 L28 96 L68 96 L80 120 Z" fill="#57534e" />
      <path d="M28 96 L48 102 L40 120 H16 L28 96 Z" fill="#78716c" />
      <rect x="19" y="88" width="26" height="18" rx="2" fill="#f1f5f9" />
      <path d="M16 89 L32 78 L48 89 H16 Z" fill={stripeColor} />
      <path d="M39 36 H57 L62 104 H34 L39 36 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.2" />
      <path d="M38 49 H58 L59 61 H37 L38 49 Z" fill={stripeColor} />
      <path d="M36 74 H60 L61 87 H35 L36 74 Z" fill={stripeColor} />
      <rect x="36" y="34" width="24" height="4" rx="1.5" fill="#1e293b" />
      <rect x="41" y="22" width="14" height="12" rx="2" fill="#fef08a" />
      <circle cx="48" cy="28" r="15" fill="#fde047" opacity="0.32" />
      <path d="M38 22 Q48 10 58 22 Z" fill={stripeColor} />
      <circle cx="48" cy="12" r="2.5" fill="#fbbf24" />
    </svg>
  );
};

// === QUARTEIRÕES URBANOS 2.5D (SUBSTITUEM O "MATO" NAS ILHAS METRÓPOLE!) ===

const UrbanCityBlockProp: React.FC<{
  art: IslandArtTheme;
  variant: number;
  scale?: number;
}> = ({ art, variant, scale = 1 }) => {
  const v = variant % 4;

  // V0: Quarteirão com 2 torres comerciais espelhadas sobre calçada
  if (v === 0) {
    return (
      <svg width={144 * scale} height={126 * scale} viewBox="0 0 144 126" fill="none">
        <rect x="10" y="76" width="124" height="40" rx="8" fill="rgba(2,10,24,0.34)" transform="translate(0, 6)" />
        <rect x="10" y="74" width="124" height="40" rx="7" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.6" />
        <rect x="16" y="79" width="112" height="30" rx="4" fill="#94a3b8" opacity="0.45" />
        {/* Torre Esquerda */}
        <rect x="22" y="24" width="44" height="78" rx="3" fill="#1e3a5f" stroke="#475569" strokeWidth="1.5" />
        <rect x="46" y="24" width="20" height="78" fill="#0f2540" />
        {[32, 46, 60, 74, 88].map((y) => (
          <g key={y}>
            <rect x="27" y={y} width="14" height="7" rx="1" fill="#7dd3fc" opacity="0.82" />
            <rect x="50" y={y} width="11" height="7" rx="1" fill="#fef08a" opacity="0.72" />
          </g>
        ))}
        {/* Torre Direita */}
        <rect x="74" y="42" width="46" height="60" rx="3" fill="#334155" stroke="#64748b" strokeWidth="1.5" />
        <rect x="98" y="42" width="22" height="60" fill="#1e293b" />
        {[50, 64, 78].map((y) => (
          <g key={y}>
            <rect x="80" y={y} width="13" height="7" rx="1" fill="#fde047" opacity="0.8" />
            <rect x="103" y={y} width="12" height="7" rx="1" fill="#38bdf8" opacity="0.75" />
          </g>
        ))}
        <rect x="24" y="18" width="40" height="6" rx="1.5" fill={art.accent} />
      </svg>
    );
  }

  // V1: Quarteirão Residencial / Comercial Moderno com fachada clara e marquise
  if (v === 1) {
    return (
      <svg width={138 * scale} height={116 * scale} viewBox="0 0 138 116" fill="none">
        <rect x="10" y="70" width="118" height="36" rx="7" fill="rgba(2,10,24,0.32)" transform="translate(0, 6)" />
        <rect x="10" y="68" width="118" height="36" rx="6" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.5" />
        <rect x="20" y="34" width="52" height="60" rx="3" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.4" />
        <rect x="52" y="34" width="20" height="60" fill="#cbd5e1" />
        {[42, 56, 70].map((y) => (
          <g key={y}>
            <rect x="26" y={y} width="10" height="8" rx="1.5" fill="#1e3a5f" />
            <rect x="40" y={y} width="9" height="8" rx="1.5" fill="#38bdf8" opacity="0.85" />
          </g>
        ))}
        <rect x="76" y="48" width="42" height="46" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="1.4" />
        <rect x="82" y="56" width="30" height="10" rx="2" fill="#7dd3fc" opacity="0.82" />
        <rect x="82" y="72" width="30" height="10" rx="2" fill={art.accent} opacity="0.8" />
        <circle cx="114" cy="94" r="7" fill="#228b4e" />
      </svg>
    );
  }

  // V2: Praça Urbana de Concreto com Chafariz e 2 Árvores Podadas (Parque de Bairro)
  if (v === 2) {
    return (
      <svg width={136 * scale} height={112 * scale} viewBox="0 0 136 112" fill="none">
        <rect x="12" y="62" width="112" height="38" rx="8" fill="rgba(2,10,24,0.3)" transform="translate(0, 6)" />
        <rect x="12" y="60" width="112" height="38" rx="7" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.5" />
        <rect x="19" y="66" width="98" height="26" rx="5" fill="#4a8c5c" />
        {/* Chafariz central */}
        <ellipse cx="68" cy="79" rx="18" ry="10" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.4" />
        <ellipse cx="68" cy="79" rx="12" ry="6" fill="#38bdf8" />
        <circle cx="68" cy="77" r="3" fill="#e0f2fe" />
        {/* 2 árvores simétricas */}
        <circle cx="34" cy="72" r="12" fill="#166534" />
        <circle cx="32" cy="69" r="6" fill="#4ade80" opacity="0.45" />
        <circle cx="102" cy="72" r="12" fill="#166534" />
        <circle cx="100" cy="69" r="6" fill="#4ade80" opacity="0.45" />
      </svg>
    );
  }

  // V3: Estacionamento / Centro Empresarial com Heliponto
  return (
    <svg width={140 * scale} height={122 * scale} viewBox="0 0 140 122" fill="none">
      <rect x="12" y="72" width="116" height="38" rx="7" fill="rgba(2,10,24,0.32)" transform="translate(0, 6)" />
      <rect x="12" y="70" width="116" height="38" rx="6" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.5" />
      <rect x="24" y="30" width="92" height="68" rx="4" fill="#1e293b" stroke="#64748b" strokeWidth="1.6" />
      <rect x="28" y="34" width="84" height="22" rx="3" fill="#475569" />
      {/* Heliponto no teto */}
      <circle cx="70" cy="45" r="9" fill="none" stroke={art.accent} strokeWidth="2" />
      <path d="M66 41 V49 M74 41 V49 M66 45 H74" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
      {[64, 78].map((y) => (
        <g key={y}>
          <rect x="34" y={y} width="18" height="7" rx="1.5" fill="#7dd3fc" opacity="0.82" />
          <rect x="60" y={y} width="18" height="7" rx="1.5" fill="#fef08a" opacity="0.8" />
          <rect x="86" y={y} width="18" height="7" rx="1.5" fill="#38bdf8" opacity="0.78" />
        </g>
      ))}
    </svg>
  );
};

// === MÓDULOS CIBERNÉTICOS 2.5D (INFORMÁTICA — ZERO MATO!) ===

const CyberBlockProp: React.FC<{ variant: number; scale?: number }> = ({
  variant,
  scale = 1,
}) => {
  const v = variant % 3;
  if (v === 0) {
    return (
      <svg width={126 * scale} height={114 * scale} viewBox="0 0 126 114" fill="none">
        <rect x="16" y="72" width="94" height="30" rx="5" fill="#0b1320" stroke="#22d3ee" strokeWidth="1.5" />
        <rect x="28" y="28" width="28" height="66" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
        <rect x="68" y="42" width="30" height="52" rx="3" fill="#0f172a" stroke="#06b6d4" strokeWidth="1.5" />
        {[38, 50, 62, 74].map((y) => (
          <rect key={y} x="34" y={y} width="16" height="4" rx="1" fill="#22d3ee" opacity="0.88" />
        ))}
        {[52, 64, 76].map((y) => (
          <rect key={y} x="74" y={y} width="18" height="4" rx="1" fill="#38bdf8" opacity="0.82" />
        ))}
      </svg>
    );
  }
  if (v === 1) {
    return (
      <svg width={120 * scale} height={106 * scale} viewBox="0 0 120 106" fill="none">
        <rect x="20" y="54" width="80" height="38" rx="6" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.6" />
        <rect x="34" y="62" width="52" height="22" rx="3" fill="#164e63" stroke="#67e8f9" strokeWidth="1.2" />
        <circle cx="60" cy="73" r="6" fill="#22d3ee" />
        {[26, 40, 54, 68, 82].map((x) => (
          <g key={x}>
            <line x1={x} y1="46" x2={x} y2="54" stroke="#38bdf8" strokeWidth="2.5" />
            <line x1={x} y1="92" x2={x} y2="100" stroke="#38bdf8" strokeWidth="2.5" />
          </g>
        ))}
      </svg>
    );
  }
  return (
    <svg width={116 * scale} height={116 * scale} viewBox="0 0 116 116" fill="none">
      <ellipse cx="58" cy="96" rx="36" ry="11" fill="rgba(6,182,212,0.22)" />
      <rect x="44" y="42" width="28" height="54" rx="4" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.6" />
      <circle cx="58" cy="28" r="14" fill="none" stroke="#22d3ee" strokeWidth="2" strokeDasharray="5 4" />
      <circle cx="58" cy="28" r="6" fill="#67e8f9" />
      <line x1="58" y1="34" x2="58" y2="44" stroke="#38bdf8" strokeWidth="2.5" />
    </svg>
  );
};

// === RELEVOS / SKYLINE DE FUNDO ===

const MountainRangeProp: React.FC<{
  archetype: IslandArchetype;
  art: IslandArtTheme;
  scale?: number;
}> = ({ archetype, art, scale = 1 }) => {
  if (archetype === 'metropolis') {
    return (
      <svg width={200 * scale} height={152 * scale} viewBox="0 0 200 152" fill="none">
        <ellipse cx="100" cy="134" rx="84" ry="15" fill="rgba(2,10,24,0.42)" />
        <rect x="26" y="64" width="42" height="68" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
        <rect x="48" y="64" width="20" height="68" fill="#0f172a" />
        {[74, 88, 102, 116].map((y) => (
          <g key={y}>
            <rect x="32" y={y} width="10" height="6" rx="1" fill="#7dd3fc" opacity="0.75" />
            <rect x="52" y={y} width="10" height="6" rx="1" fill={art.accent} opacity="0.65" />
          </g>
        ))}
        <rect x="74" y="28" width="52" height="106" rx="3" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
        <rect x="102" y="28" width="24" height="106" fill="#1e293b" />
        <rect x="98" y="10" width="4" height="20" fill="#cbd5e1" />
        <circle cx="100" cy="10" r="3" fill={art.accent} />
        {[40, 54, 68, 82, 96, 110].map((y) => (
          <g key={y}>
            <rect x="81" y={y} width="14" height="7" rx="1" fill={art.isCyber ? '#22d3ee' : '#fef08a'} opacity="0.82" />
            <rect x="106" y={y} width="13" height="7" rx="1" fill="#38bdf8" opacity="0.65" />
          </g>
        ))}
        <rect x="132" y="54" width="42" height="78" rx="3" fill="#1e3a5f" stroke="#64748b" strokeWidth="1.4" />
        <rect x="154" y="54" width="20" height="78" fill="#0f2540" />
        {[64, 78, 92, 106].map((y) => (
          <rect key={y} x="138" y={y} width="12" height="6" rx="1" fill="#bae6fd" opacity="0.78" />
        ))}
      </svg>
    );
  }

  if (art.isDesert) {
    return (
      <svg width={210 * scale} height={145 * scale} viewBox="0 0 210 145" fill="none">
        <ellipse cx="105" cy="128" rx="92" ry="15" fill="rgba(40,22,4,0.32)" />
        <path d="M12 126 Q60 54 116 126 Z" fill="#c78d48" />
        <path d="M62 84 Q88 94 116 126 H62 Z" fill="#eab96e" opacity="0.78" />
        <path d="M88 126 L124 58 H164 L198 126 Z" fill="#9c622d" />
        <path d="M124 58 H164 L178 126 H134 Z" fill="#d99f57" opacity="0.75" />
        <path d="M44 128 Q106 72 168 128 Z" fill="#dfa95d" />
      </svg>
    );
  }

  return (
    <svg width={210 * scale} height={145 * scale} viewBox="0 0 210 145" fill="none">
      <ellipse cx="105" cy="128" rx="92" ry="15" fill="rgba(2,10,24,0.38)" />
      <path d="M14 126 L62 42 L112 126 Z" fill={art.cliffDark} />
      <path d="M62 42 L86 126 H62 Z" fill={art.cliffLight} opacity="0.62" />
      <path
        d="M52 60 L62 42 L73 61 L64 55 L58 62 Z"
        fill="#f8fafc"
        opacity={art.isSnow ? 0.96 : 0.72}
      />
      <path d="M98 126 L150 32 L198 126 Z" fill={art.cliffMid} />
      <path d="M150 32 L176 126 H150 Z" fill={art.cliffLight} opacity="0.58" />
      <path
        d="M139 52 L150 32 L162 54 L152 47 L145 55 Z"
        fill="#f8fafc"
        opacity={art.isSnow ? 0.96 : 0.78}
      />
      <path d="M56 128 L104 64 L152 128 Z" fill={art.cliffDark} />
      <path d="M104 64 L128 128 H104 Z" fill={art.cliffMid} opacity="0.82" />
      {[34, 88, 134, 174].map((x) => (
        <path key={x} d={`M${x} 108 L${x + 10} 128 H${x - 10} Z`} fill={art.treeDark} />
      ))}
    </svg>
  );
};

// === VEGETAÇÃO / QUARTEIRÕES DE PREENCHIMENTO ===

const ForestGroveProp: React.FC<{
  vegetation: VegetationStyle;
  art: IslandArtTheme;
  variant: number;
  scale?: number;
}> = ({ vegetation, art, variant, scale = 1 }) => {
  if (art.isCyber) {
    return <CyberBlockProp variant={variant} scale={scale} />;
  }
  if (art.isUrban) {
    return <UrbanCityBlockProp art={art} variant={variant} scale={scale} />;
  }

  // Cidadelas de pedra alternam entre pátios/barricadas de pedra e poucos pinheiros
  if (art.surfaceMode === 'stone_citadel' && variant % 2 === 0) {
    return (
      <svg width={120 * scale} height={102 * scale} viewBox="0 0 120 102" fill="none">
        <rect x="16" y="64" width="88" height="26" rx="5" fill="#475569" stroke="#1e293b" strokeWidth="1.5" />
        <rect x="28" y="42" width="32" height="40" rx="2" fill="#64748b" stroke="#1e293b" strokeWidth="1.4" />
        <rect x="64" y="50" width="28" height="32" rx="2" fill="#334155" stroke="#1e293b" strokeWidth="1.4" />
        <rect x="38" y="52" width="12" height="10" rx="2" fill={art.accent} opacity="0.8" />
      </svg>
    );
  }

  // Praças de Mármore alternam entre colunatas/estátuas e ciprestes
  if (art.surfaceMode === 'marble_plaza' && variant === 0) {
    return (
      <svg width={126 * scale} height={104 * scale} viewBox="0 0 126 104" fill="none">
        <ellipse cx="63" cy="84" rx="44" ry="12" fill="rgba(2,10,22,0.28)" />
        <rect x="22" y="70" width="82" height="16" rx="3" fill="#e7e5e4" stroke="#a8a29e" strokeWidth="1.4" />
        {[32, 48, 64, 80, 92].map((x) => (
          <rect key={x} x={x} y="42" width="6" height="30" rx="1" fill="#f5f5f4" stroke="#a8a29e" strokeWidth="1" />
        ))}
        <rect x="26" y="36" width="76" height="7" rx="2" fill="#d6d3d1" stroke="#78716c" strokeWidth="1.2" />
      </svg>
    );
  }

  // Palmeiras Tropicais / Babaçu Maranhense / Oásis
  if (
    vegetation === 'tropical_palm' ||
    vegetation === 'babassu_colonial' ||
    vegetation === 'desert_oasis'
  ) {
    const isBabassu = vegetation === 'babassu_colonial';
    const trunkColor = vegetation === 'desert_oasis' ? '#854d0e' : '#78350f';
    return (
      <svg width={128 * scale} height={116 * scale} viewBox="0 0 128 116" fill="none">
        <ellipse cx="64" cy="100" rx="44" ry="12" fill="rgba(2,10,22,0.34)" />
        {[
          { x: 42, y: 94, lean: -10, h: isBabassu ? 58 : 46, s: 1.0 },
          { x: 82, y: 96, lean: 12, h: isBabassu ? 52 : 42, s: 0.92 },
        ].map((p, idx) => {
          const tx = p.x + p.lean;
          const ty = p.y - p.h;
          return (
            <g key={idx}>
              <path
                d={`M ${p.x} ${p.y} Q ${p.x + p.lean * 0.35} ${p.y - p.h * 0.55}, ${tx} ${ty}`}
                stroke={trunkColor}
                strokeWidth={isBabassu ? 6 : 7}
                strokeLinecap="round"
                fill="none"
              />
              {[-68, -32, 0, 32, 68].map((ang) => {
                const rad = ((ang - 90) * Math.PI) / 180;
                const fx = tx + Math.cos(rad) * (isBabassu ? 26 : 24) * p.s;
                const fy = ty + Math.sin(rad) * (isBabassu ? 24 : 18) * p.s;
                const cx1 = tx + Math.cos(rad) * 14;
                const cy1 = ty + Math.sin(rad) * 14 - 7;
                return (
                  <path
                    key={ang}
                    d={`M ${tx} ${ty} Q ${cx1} ${cy1}, ${fx} ${fy + 6}`}
                    stroke={ang % 2 === 0 ? art.treeMid : art.treeDark}
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    fill="none"
                  />
                );
              })}
              <circle cx={tx} cy={ty + 3} r="3.5" fill="#854d0e" />
            </g>
          );
        })}
        {vegetation === 'desert_oasis' ? (
          <path d="M52 98 L62 84 L74 88 L78 98 Z" fill="#b45309" opacity="0.8" />
        ) : (
          <circle cx="62" cy="90" r="11" fill={art.treeMid} />
        )}
      </svg>
    );
  }

  if (vegetation === 'nordic_spruce') {
    return (
      <svg width={128 * scale} height={114 * scale} viewBox="0 0 128 114" fill="none">
        <ellipse cx="64" cy="98" rx="48" ry="13" fill="rgba(2,10,24,0.36)" />
        {[
          { cx: 36, cy: 70, s: 0.92 },
          { cx: 90, cy: 72, s: 0.88 },
          { cx: 60, cy: 78, s: 1.16 },
        ].map((t, idx) => (
          <g key={idx} transform={`translate(${t.cx}, ${t.cy}) scale(${t.s})`}>
            <rect x="-3.5" y="0" width="7" height="14" rx="1.5" fill="#475569" />
            <path d="M0 -42 L18 -14 H-18 Z" fill={art.treeDark} />
            <path d="M0 -42 L10 -25 H-10 Z" fill="#f8fafc" opacity="0.92" />
            <path d="M0 -30 L21 -2 H-21 Z" fill={art.treeMid} />
            <path d="M0 -28 L13 -14 H-13 Z" fill="#e2e8f0" opacity="0.72" />
            <path d="M0 -18 L23 8 H-23 Z" fill={art.treeDark} />
          </g>
        ))}
      </svg>
    );
  }

  if (vegetation === 'cypress_olive') {
    return (
      <svg width={126 * scale} height={112 * scale} viewBox="0 0 126 112" fill="none">
        <ellipse cx="63" cy="96" rx="44" ry="12" fill="rgba(2,10,22,0.36)" />
        {[
          { cx: 36, ry: 30, rx: 9 },
          { cx: 56, ry: 36, rx: 10 },
          { cx: 88, ry: 28, rx: 9 },
        ].map((c, idx) => (
          <g key={idx}>
            <rect x={c.cx - 2.5} y="76" width="5" height="16" fill="#5c3a21" />
            <ellipse cx={c.cx} cy={78 - c.ry} rx={c.rx} ry={c.ry} fill={idx === 1 ? art.treeMid : art.treeDark} />
            <ellipse cx={c.cx - 2} cy={72 - c.ry} rx={c.rx * 0.45} ry={c.ry * 0.55} fill={art.treeLight} opacity="0.25" />
          </g>
        ))}
        <circle cx="74" cy="80" r="14" fill={art.treeMid} />
        <circle cx="72" cy="76" r="7" fill={art.treeLight} opacity="0.35" />
      </svg>
    );
  }

  if (variant === 0) {
    return (
      <svg width={128 * scale} height={112 * scale} viewBox="0 0 128 112" fill="none">
        <ellipse cx="64" cy="96" rx="48" ry="13" fill="rgba(2,10,22,0.4)" />
        {[
          { cx: 34, cy: 68, s: 0.92 },
          { cx: 92, cy: 70, s: 0.88 },
          { cx: 56, cy: 76, s: 1.15 },
          { cx: 78, cy: 80, s: 0.96 },
        ].map((t, idx) => (
          <g key={idx} transform={`translate(${t.cx}, ${t.cy}) scale(${t.s})`}>
            <rect x="-3.5" y="0" width="7" height="14" rx="1.5" fill="#5c3a21" />
            <path d="M0 -42 L18 -14 H-18 Z" fill={art.treeDark} />
            <path d="M0 -30 L21 -2 H-21 Z" fill={art.treeMid} />
            <path d="M0 -18 L23 8 H-23 Z" fill={art.treeDark} />
            <path d="M0 -42 L9 -14 H0 Z" fill={art.treeLight} opacity="0.28" />
          </g>
        ))}
      </svg>
    );
  }

  if (variant === 1) {
    return (
      <svg width={118 * scale} height={106 * scale} viewBox="0 0 118 106" fill="none">
        <ellipse cx="59" cy="92" rx="42" ry="12" fill="rgba(2,10,22,0.4)" />
        <path d="M46 60 H58 L62 88 H42 Z" fill="#6b4423" />
        <circle cx="34" cy="50" r="19" fill={art.blossomDark} />
        <circle cx="70" cy="52" r="18" fill={art.blossomDark} />
        <circle cx="52" cy="34" r="24" fill={art.blossomLight} />
        <circle cx="44" cy="26" r="11" fill="#ffffff" opacity="0.35" />
        <circle cx="86" cy="76" r="15" fill={art.treeMid} />
        <circle cx="98" cy="80" r="11" fill={art.treeDark} />
      </svg>
    );
  }

  return (
    <svg width={126 * scale} height={108 * scale} viewBox="0 0 126 108" fill="none">
      <ellipse cx="63" cy="93" rx="46" ry="12" fill="rgba(2,10,22,0.4)" />
      <path d="M38 60 H48 L51 88 H35 Z" fill="#6b4423" />
      <circle cx="26" cy="54" r="18" fill={art.treeDark} />
      <circle cx="58" cy="50" r="20" fill={art.treeDark} />
      <circle cx="44" cy="34" r="23" fill={art.treeMid} />
      <circle cx="36" cy="26" r="10" fill={art.treeLight} opacity="0.42" />
      <path d="M74 88 L86 64 L103 68 L112 88 Z" fill={art.cliffDark} />
      <path d="M86 64 L97 68 L93 88 H74 Z" fill={art.cliffLight} opacity="0.68" />
      <circle cx="72" cy="81" r="13" fill={art.treeMid} />
    </svg>
  );
};

// === MONUMENTOS DO CUME ===

const SummitMonumentProp: React.FC<{
  monument: MonumentKind;
  art: IslandArtTheme;
}> = ({ monument, art }) => {
  if (monument === 'maranhao_tiles_fort') {
    return (
      <svg width="260" height="204" viewBox="0 0 220 176" fill="none">
        <ellipse cx="110" cy="150" rx="86" ry="20" fill="rgba(2,10,24,0.5)" />
        <rect x="34" y="130" width="152" height="16" rx="4" fill="#94a3b8" stroke="#475569" strokeWidth="1.5" />
        <rect x="44" y="64" width="132" height="68" rx="3" fill="#f8fafc" stroke="#1d4ed8" strokeWidth="2" />
        {[52, 68, 84, 100, 116, 132, 148, 160].map((x) => (
          <g key={x}>
            <rect x={x} y="68" width="10" height="10" fill="#2563eb" opacity="0.32" />
            <rect x={x} y="88" width="10" height="10" fill="#1d4ed8" opacity="0.22" />
            <rect x={x} y="108" width="10" height="10" fill="#2563eb" opacity="0.28" />
          </g>
        ))}
        {[58, 92, 126, 152].map((x, idx) => (
          <g key={x}>
            <rect x={x} y={idx === 1 || idx === 2 ? 76 : 80} width="14" height="24" rx="7" fill="#1e3a8a" />
            <rect x={x + 2.5} y={idx === 1 || idx === 2 ? 79 : 83} width="9" height="18" rx="4.5" fill="#fef08a" opacity="0.82" />
            <rect x={x - 3} y="102" width="20" height="4" rx="1" fill="#0f172a" />
          </g>
        ))}
        <rect x="97" y="104" width="26" height="28" rx="13" fill="#7c2d12" />
        <rect x="101" y="108" width="18" height="24" rx="9" fill="#f59e0b" opacity="0.75" />
        <path d="M36 66 L110 34 L184 66 Z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="2" />
        <path d="M68 52 L110 26 L152 52 Z" fill="#dc2626" />
        <rect x="108.5" y="10" width="3" height="22" fill="#e2e8f0" />
        <rect x="111.5" y="10" width="24" height="14" rx="1.5" fill="#1d4ed8" />
        <rect x="119.5" y="10" width="16" height="4.5" fill="#dc2626" />
        <rect x="119.5" y="19.5" width="16" height="4.5" fill="#0f172a" />
        <circle cx="115.5" cy="17" r="2.2" fill="#f8fafc" />
      </svg>
    );
  }

  if (monument === 'bank_vault' || monument === 'exchange_tower' || monument === 'finance_tower') {
    return (
      <svg width="256" height="202" viewBox="0 0 216 174" fill="none">
        <ellipse cx="108" cy="148" rx="84" ry="19" fill="rgba(2,10,24,0.52)" />
        <rect x="28" y="54" width="38" height="86" rx="3" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
        <rect x="150" y="46" width="38" height="94" rx="3" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
        {[64, 78, 92, 106].map((y) => (
          <g key={y}>
            <rect x="34" y={y} width="11" height="6" rx="1" fill="#fde047" opacity="0.72" />
            <rect x="156" y={y - 6} width="11" height="6" rx="1" fill="#7dd3fc" opacity="0.78" />
          </g>
        ))}
        <rect x="52" y="128" width="112" height="14" rx="3" fill="#cbd5e1" />
        <rect x="60" y="74" width="96" height="54" fill="#334155" stroke="#94a3b8" strokeWidth="1.6" />
        {[68, 82, 124, 138].map((x) => (
          <rect key={x} x={x} y="76" width="7" height="50" rx="1" fill="#f8fafc" />
        ))}
        <circle cx="108" cy="103" r="19" fill="#92400e" stroke="#fbbf24" strokeWidth="3.5" />
        <circle cx="108" cy="103" r="12" fill="#f59e0b" />
        <line x1="108" y1="93" x2="108" y2="113" stroke="#fef3c7" strokeWidth="2.5" />
        <line x1="98" y1="103" x2="118" y2="103" stroke="#fef3c7" strokeWidth="2.5" />
        <circle cx="108" cy="103" r="3.5" fill="#fffbeb" />
        <path d="M52 76 L108 46 L164 76 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.8" />
        <path d="M84 52 C84 26 132 26 132 52 Z" fill={art.accent} />
        <rect x="106" y="14" width="4" height="18" fill="#fde047" />
        {monument === 'exchange_tower' && (
          <path d="M74 42 L94 32 L110 38 L138 18" stroke="#4ade80" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    );
  }

  if (monument === 'cyber_core') {
    return (
      <svg width="256" height="202" viewBox="0 0 216 174" fill="none">
        <ellipse cx="108" cy="148" rx="82" ry="18" fill="rgba(2,10,24,0.58)" />
        <ellipse cx="108" cy="142" rx="72" ry="15" fill="#0e7490" opacity="0.35" />
        <rect x="34" y="72" width="32" height="68" rx="4" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.6" />
        <rect x="150" y="72" width="32" height="68" rx="4" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.6" />
        {[82, 94, 106, 118].map((y) => (
          <g key={y}>
            <rect x="40" y={y} width="20" height="4" rx="1" fill="#22d3ee" opacity="0.85" />
            <rect x="156" y={y} width="20" height="4" rx="1" fill="#22d3ee" opacity="0.85" />
          </g>
        ))}
        <path d="M68 62 L108 44 L148 62 V136 L108 150 L68 136 Z" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" />
        <path d="M108 44 L148 62 V136 L108 150 Z" fill="#1e293b" />
        <ellipse cx="108" cy="40" rx="34" ry="10" stroke="#22d3ee" strokeWidth="2" opacity="0.7" />
        <path d="M108 14 L126 36 L108 58 L90 36 Z" fill="#06b6d4" stroke="#cffafe" strokeWidth="2" />
        <circle cx="108" cy="36" r="18" fill="#22d3ee" opacity="0.28" />
        <rect x="96" y="102" width="24" height="36" rx="4" fill="#06b6d4" opacity="0.75" />
        <rect x="102" y="108" width="12" height="30" rx="2" fill="#ecfeff" opacity="0.8" />
      </svg>
    );
  }

  if (monument === 'traffic_tower') {
    return (
      <svg width="256" height="200" viewBox="0 0 216 174" fill="none">
        <ellipse cx="108" cy="148" rx="84" ry="18" fill="rgba(2,10,24,0.48)" />
        <ellipse cx="108" cy="136" rx="74" ry="18" fill="#334155" stroke="#f8fafc" strokeWidth="2" />
        <ellipse cx="108" cy="136" rx="56" ry="12" fill="none" stroke="#facc15" strokeWidth="2.5" strokeDasharray="8 6" />
        <rect x="64" y="64" width="88" height="68" rx="6" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.8" />
        <rect x="74" y="76" width="68" height="22" rx="4" fill="#38bdf8" opacity="0.85" />
        <rect x="94" y="106" width="28" height="26" rx="3" fill="#facc15" />
        <rect x="94" y="14" width="28" height="52" rx="8" fill="#0f172a" stroke="#cbd5e1" strokeWidth="2" />
        <circle cx="108" cy="26" r="6" fill="#ef4444" />
        <circle cx="108" cy="40" r="6" fill="#facc15" />
        <circle cx="108" cy="54" r="6" fill="#22c55e" />
        <polygon points="44,98 54,98 60,104 60,114 54,120 44,120 38,114 38,104" fill="#dc2626" stroke="#ffffff" strokeWidth="2" />
        <rect x="47.5" y="120" width="3" height="18" fill="#cbd5e1" />
      </svg>
    );
  }

  if (
    monument === 'shield_citadel' ||
    monument === 'justice_fortress' ||
    monument === 'tactical_hq'
  ) {
    return (
      <svg width="258" height="202" viewBox="0 0 218 174" fill="none">
        <ellipse cx="109" cy="148" rx="86" ry="19" fill="rgba(2,10,24,0.54)" />
        <rect x="34" y="56" width="36" height="86" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="2" />
        <rect x="148" y="56" width="36" height="86" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="2" />
        {[34, 46, 58, 148, 160, 172].map((x) => (
          <rect key={x} x={x} y="46" width="10" height="12" rx="1" fill="#64748b" stroke="#1e293b" strokeWidth="1.2" />
        ))}
        <rect x="66" y="70" width="86" height="72" fill="#334155" stroke="#1e293b" strokeWidth="2" />
        <rect x="82" y="34" width="54" height="50" rx="3" fill="#64748b" stroke="#1e293b" strokeWidth="2" />
        <path d="M78 36 L109 14 L140 36 Z" fill={art.roofColor} />
        <path d="M92 142 V108 A17 17 0 0 1 126 108 V142 Z" fill="#0f172a" stroke="#94a3b8" strokeWidth="2" />
        {[98, 106, 114, 120].map((x) => (
          <line key={x} x1={x} y1="98" x2={x} y2="142" stroke="#64748b" strokeWidth="2" />
        ))}
        <path
          d="M109 42 L125 49 V63 C125 73 116 80 109 83 C102 80 93 73 93 63 V49 Z"
          fill={art.accent}
          stroke="#f8fafc"
          strokeWidth="2"
        />
        <circle cx="109" cy="61" r="6" fill="#fef08a" />
      </svg>
    );
  }

  if (
    monument === 'physics_coil' ||
    monument === 'alchemy_lab' ||
    monument === 'math_observatory' ||
    monument === 'logic_labyrinth'
  ) {
    return (
      <svg width="256" height="200" viewBox="0 0 216 174" fill="none">
        <ellipse cx="108" cy="148" rx="82" ry="18" fill="rgba(2,10,24,0.5)" />
        <rect x="44" y="126" width="128" height="16" rx="5" fill="#94a3b8" />
        <rect x="56" y="76" width="104" height="52" rx="6" fill="#1e293b" stroke={art.accent} strokeWidth="2" />
        <path d="M62 78 C62 34 154 34 154 78 Z" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />
        <path d="M84 78 C84 44 132 44 132 78 Z" fill={art.accent} opacity="0.72" />
        {monument === 'physics_coil' && (
          <g>
            <rect x="103" y="20" width="10" height="32" rx="3" fill="#64748b" />
            <ellipse cx="108" cy="20" rx="18" ry="8" fill="#60a5fa" stroke="#e0f2fe" strokeWidth="2" />
            <path d="M74 28 L90 22 L84 34 M142 28 L126 22 L132 34" stroke="#93c5fd" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        )}
        {monument === 'alchemy_lab' && (
          <g>
            <path d="M98 16 H118 L128 46 H88 Z" fill="#14b8a6" stroke="#ccfbf1" strokeWidth="2" />
            <circle cx="104" cy="36" r="3" fill="#f0fdfa" />
            <circle cx="114" cy="28" r="2.5" fill="#f0fdfa" />
            <circle cx="108" cy="10" r="4" fill="#5eead4" opacity="0.75" />
          </g>
        )}
        {monument === 'math_observatory' && (
          <g>
            <rect x="106" y="16" width="38" height="9" rx="4" fill="#f97316" transform="rotate(-32 106 20)" />
            <circle cx="108" cy="40" r="10" fill="#fde047" opacity="0.85" />
          </g>
        )}
        {monument === 'logic_labyrinth' && (
          <g>
            <polygon points="108,10 128,32 108,54 88,32" fill="#a855f7" stroke="#f3e8ff" strokeWidth="2" />
            <polygon points="108,20 118,32 108,44 98,32" fill="#e9d5ff" />
          </g>
        )}
        <rect x="94" y="96" width="28" height="32" rx="14" fill={art.accent} />
        <rect x="68" y="92" width="14" height="16" rx="3" fill="#fef08a" opacity="0.85" />
        <rect x="134" y="92" width="14" height="16" rx="3" fill="#fef08a" opacity="0.85" />
      </svg>
    );
  }

  if (monument === 'desert_pyramid') {
    return (
      <svg width="258" height="202" viewBox="0 0 218 174" fill="none">
        <ellipse cx="109" cy="148" rx="88" ry="20" fill="rgba(40,20,4,0.45)" />
        <path d="M24 142 L109 24 L194 142 Z" fill="#c78b3e" stroke="#78350f" strokeWidth="2" />
        <path d="M109 24 L194 142 L118 148 Z" fill="#925b1f" />
        {[58, 82, 106, 128].map((y, idx) => (
          <line
            key={y}
            x1={109 - (idx + 1) * 19}
            y1={y}
            x2={109 + (idx + 1) * 19}
            y2={y}
            stroke="#78350f"
            strokeWidth="1.5"
            opacity="0.45"
          />
        ))}
        <path d="M93 46 L109 24 L125 46 Z" fill="#fde047" />
        <circle cx="109" cy="30" r="18" fill="#fde047" opacity="0.28" />
        <rect x="96" y="114" width="26" height="30" rx="3" fill="#451a03" stroke="#fbbf24" strokeWidth="2" />
      </svg>
    );
  }

  if (monument === 'nordic_citadel') {
    return (
      <svg width="256" height="202" viewBox="0 0 216 174" fill="none">
        <path d="M14 142 L68 38 L120 142 Z" fill="#475569" />
        <path d="M96 142 L152 28 L202 142 Z" fill="#64748b" />
        <path d="M56 58 L68 38 L80 59 Z" fill="#f8fafc" />
        <path d="M138 52 L152 28 L166 53 Z" fill="#f8fafc" />
        <ellipse cx="108" cy="148" rx="80" ry="18" fill="rgba(2,10,24,0.48)" />
        <rect x="52" y="92" width="112" height="48" rx="3" fill="#334155" stroke="#cbd5e1" strokeWidth="1.8" />
        <path d="M40 94 L108 42 L176 94 Z" fill="#0369a1" stroke="#e0f2fe" strokeWidth="2.5" />
        <path d="M62 84 L108 48 L154 84 Z" fill="#f8fafc" opacity="0.88" />
        <polygon points="108,14 120,34 108,52 96,34" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="2" />
        <rect x="94" y="106" width="28" height="34" rx="14" fill="#0ea5e9" />
        <rect x="99" y="111" width="18" height="29" rx="9" fill="#e0f2fe" opacity="0.7" />
      </svg>
    );
  }

  const showScales =
    monument === 'constitution_temple' ||
    monument === 'law_scales_sanctuary' ||
    monument === 'agora_plaza';
  const showClock = monument === 'clock_bridge';
  const showGlobe = monument === 'cartography_lighthouse' || monument === 'world_acropolis';

  return (
    <svg width="248" height="196" viewBox="0 0 210 170" fill="none">
      {!art.isUrban && (
        <>
          <path d="M12 138 L66 36 L118 138 Z" fill={art.cliffDark} />
          <path d="M66 36 L94 138 H66 Z" fill={art.cliffLight} opacity="0.55" />
          <path d="M90 138 L148 26 L202 138 Z" fill={art.cliffMid} />
          <path d="M148 26 L176 138 H148 Z" fill={art.cliffLight} opacity="0.48" />
          <path d="M56 55 L66 36 L77 56 L68 50 L62 57 Z" fill="#f8fafc" opacity="0.82" />
          <path d="M137 47 L148 26 L160 49 L150 43 L143 50 Z" fill="#f8fafc" opacity="0.85" />
        </>
      )}
      <ellipse cx="105" cy="144" rx="78" ry="19" fill="rgba(2,10,24,0.5)" />
      <rect x="44" y="126" width="122" height="13" rx="4" fill="#cbd5e1" />
      <rect x="52" y="116" width="106" height="11" rx="3" fill="#f1f5f9" />
      <rect x="58" y="72" width="94" height="45" fill="#1e293b" />
      {[64, 78, 92, 106, 120, 134, 144].map((x) => (
        <rect key={x} x={x} y="73" width="6" height="43" rx="1" fill="#f8fafc" />
      ))}
      <rect x="94" y="85" width="22" height="32" rx="11" fill={art.accent} />
      <rect x="97" y="88" width="16" height="29" rx="8" fill="#fef08a" opacity="0.78" />
      <path
        d="M48 74 L105 42 L162 74 H48 Z"
        fill={monument === 'grand_library' || monument === 'colonial_mansion' ? art.roofColor : '#e2e8f0'}
        stroke="#94a3b8"
        strokeWidth="2"
      />
      <circle cx="105" cy="61" r="8" fill={art.accent} />
      {showScales ? (
        <g transform="translate(105, 28)">
          <rect x="-2" y="-14" width="4" height="26" fill="#fbbf24" />
          <rect x="-18" y="-11" width="36" height="3" rx="1.5" fill="#fde047" />
          <path d="M-16 -8 L-22 4 H-10 Z" fill="#f59e0b" />
          <path d="M16 -8 L10 4 H22 Z" fill="#f59e0b" />
        </g>
      ) : showClock ? (
        <g transform="translate(105, 27)">
          <circle cx="0" cy="0" r="14" fill="#fef9c3" stroke="#1e40af" strokeWidth="2.5" />
          <line x1="0" y1="0" x2="0" y2="-8" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="0" y1="0" x2="6" y2="3" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : showGlobe ? (
        <g transform="translate(105, 27)">
          <circle cx="0" cy="0" r="14" fill="#0284c7" stroke="#fde047" strokeWidth="2.2" />
          <ellipse cx="0" cy="0" rx="6" ry="14" stroke="#bae6fd" strokeWidth="1.2" fill="none" />
          <line x1="-14" y1="0" x2="14" y2="0" stroke="#bae6fd" strokeWidth="1.2" />
        </g>
      ) : (
        <g transform="translate(105, 29)">
          <circle cx="0" cy="0" r="14" fill={art.accent} opacity="0.35" />
          <path d="M-12 8 L-9 -7 L0 0 L9 -7 L12 8 Z" fill="#fde047" stroke="#b45309" strokeWidth="1.5" />
        </g>
      )}
    </svg>
  );
};

// === CONSTRUÇÕES DE DISTRITO (SEM CASAS RURAIS NAS METRÓPOLES!) ===

const DistrictLandmarkProp: React.FC<{
  theme: IslandThemeConfig;
  art: IslandArtTheme;
  variant: number;
}> = ({ theme, art, variant }) => {
  const v = variant % 4;

  if (art.isCyber) {
    return <CyberBlockProp variant={v} scale={1.32} />;
  }

  if (theme.id === 'maranhao_history' && (v === 0 || v === 2)) {
    return (
      <svg width="188" height="148" viewBox="0 0 160 126" fill="none">
        <ellipse cx="80" cy="108" rx="64" ry="15" fill="rgba(2,10,24,0.42)" />
        <rect x="26" y="48" width="52" height="54" rx="2" fill="#f8fafc" stroke="#1d4ed8" strokeWidth="1.6" />
        {[32, 46, 60].map((x) => (
          <rect key={x} x={x} y="54" width="9" height="14" rx="4.5" fill="#1e3a8a" />
        ))}
        <path d="M22 50 L52 28 L82 50 Z" fill="#b91c1c" />
        <rect x="78" y="56" width="52" height="46" rx="2" fill="#e0f2fe" stroke="#2563eb" strokeWidth="1.6" />
        {[86, 102, 116].map((x) => (
          <rect key={x} x={x} y="64" width="8" height="14" rx="4" fill="#1e40af" />
        ))}
        <path d="M74 58 L104 38 L134 58 Z" fill="#c2410c" />
        <rect x="46" y="78" width="12" height="24" rx="6" fill="#7c2d12" />
        <rect x="98" y="82" width="12" height="20" rx="6" fill="#7c2d12" />
      </svg>
    );
  }

  if (theme.id === 'traffic_law' && v === 1) {
    return (
      <svg width="176" height="142" viewBox="0 0 144 118" fill="none">
        <ellipse cx="72" cy="96" rx="58" ry="16" fill="rgba(2,10,24,0.42)" />
        <ellipse cx="72" cy="90" rx="52" ry="16" fill="#1e293b" stroke="#f8fafc" strokeWidth="2" />
        <ellipse cx="72" cy="90" rx="34" ry="10" fill="none" stroke="#facc15" strokeWidth="2" strokeDasharray="7 5" />
        <ellipse cx="72" cy="90" rx="18" ry="6" fill="#4a8c5c" />
        <rect x="70" y="34" width="4" height="56" fill="#1e293b" />
        <rect x="61" y="18" width="22" height="38" rx="6" fill="#0f172a" stroke="#cbd5e1" strokeWidth="1.5" />
        <circle cx="72" cy="27" r="4" fill="#ef4444" />
        <circle cx="72" cy="37" r="4" fill="#facc15" />
        <circle cx="72" cy="47" r="4" fill="#22c55e" />
      </svg>
    );
  }

  if (theme.archetype === 'fortress' && (v === 0 || v === 3)) {
    return (
      <svg width="166" height="156" viewBox="0 0 140 132" fill="none">
        <ellipse cx="70" cy="114" rx="50" ry="13" fill="rgba(2,10,24,0.48)" />
        <rect x="44" y="42" width="52" height="72" rx="3" fill="#475569" stroke="#1e293b" strokeWidth="1.8" />
        <rect x="38" y="32" width="64" height="14" rx="2" fill="#64748b" stroke="#1e293b" strokeWidth="1.6" />
        {[40, 54, 68, 82].map((x) => (
          <rect key={x} x={x} y="24" width="10" height="9" fill="#94a3b8" stroke="#1e293b" strokeWidth="1.2" />
        ))}
        <rect x="61" y="84" width="18" height="30" rx="9" fill="#0f172a" />
        <rect x="52" y="54" width="10" height="14" rx="3" fill={art.accent} opacity="0.85" />
        <rect x="78" y="54" width="10" height="14" rx="3" fill={art.accent} opacity="0.85" />
      </svg>
    );
  }

  if (art.isDesert && v % 2 === 0) {
    return (
      <svg width="174" height="144" viewBox="0 0 144 120" fill="none">
        <ellipse cx="72" cy="102" rx="56" ry="14" fill="rgba(40,20,4,0.4)" />
        <rect x="30" y="64" width="84" height="36" rx="3" fill="#f3d5a5" stroke="#92400e" strokeWidth="1.6" />
        <path d="M24 66 Q72 24 120 66 Z" fill="#d97706" stroke="#78350f" strokeWidth="1.6" />
        <path d="M46 66 Q72 34 98 66 Z" fill="#fef3c7" opacity="0.45" />
        <rect x="60" y="76" width="24" height="24" rx="12" fill="#451a03" />
      </svg>
    );
  }

  // Nas Metrópoles: v === 2 vira Complexo de Arranha-Céus (nunca casinha rural!)
  if (art.isUrban && v === 2) {
    return <UrbanCityBlockProp art={art} variant={0} scale={1.24} />;
  }

  if (v === 0) {
    return (
      <svg width="184" height="156" viewBox="0 0 144 122" fill="none">
        <ellipse cx="72" cy="105" rx="60" ry="15" fill="rgba(2,10,24,0.48)" />
        <ellipse cx="72" cy="100" rx="54" ry="13" fill="#e2e8f0" opacity="0.24" />
        <path d="M24 34 L72 18 L120 34 V96 L72 110 L24 96 Z" fill="#1e3a5f" />
        <path d="M72 18 L120 34 V96 L72 110 Z" fill="#0f2540" />
        <path d="M24 34 L72 18 L120 34 L72 48 Z" fill="#cbd5e1" />
        {[46, 61, 76].map((y) => (
          <g key={y}>
            <rect x="33" y={y} width="12" height="8.5" rx="1.5" fill="#7dd3fc" opacity="0.85" />
            <rect x="51" y={y + 4} width="12" height="8.5" rx="1.5" fill="#fef08a" opacity="0.88" />
            <rect x="81" y={y + 4} width="12" height="8.5" rx="1.5" fill="#38bdf8" opacity="0.72" />
            <rect x="99" y={y} width="12" height="8.5" rx="1.5" fill="#fde047" opacity="0.78" />
          </g>
        ))}
        <circle cx="72" cy="33" r="8" fill={art.accent} />
      </svg>
    );
  }

  if (v === 1) {
    return (
      <svg width="178" height="148" viewBox="0 0 136 114" fill="none">
        <ellipse cx="68" cy="98" rx="58" ry="14" fill="rgba(2,10,24,0.48)" />
        <rect x="20" y="82" width="96" height="11" rx="3.5" fill="#cbd5e1" />
        <rect x="26" y="45" width="84" height="38" rx="4" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.5" />
        {[34, 49, 64, 79, 94].map((x) => (
          <rect key={x} x={x} y="53" width="8.5" height="24" rx="4" fill="#334155" />
        ))}
        <path d="M20 46 L68 20 L116 46 H20 Z" fill={art.accent} opacity="0.92" />
        <path d="M34 46 L68 27 L102 46 H34 Z" fill="#fef08a" opacity="0.38" />
        {theme.legacyBiomeId === 'finance' && (
          <g>
            <ellipse cx="112" cy="89" rx="12" ry="5" fill="#b45309" />
            <ellipse cx="112" cy="84" rx="12" ry="5" fill="#fbbf24" />
            <ellipse cx="112" cy="79" rx="12" ry="5" fill="#fde047" />
          </g>
        )}
      </svg>
    );
  }

  if (v === 2) {
    return (
      <svg width="192" height="148" viewBox="0 0 160 124" fill="none">
        <ellipse cx="80" cy="105" rx="68" ry="16" fill="rgba(2,10,24,0.44)" />
        <ellipse cx="80" cy="98" rx="60" ry="14" fill="#d6c7a9" opacity="0.6" />
        <rect x="24" y="56" width="38" height="38" rx="2" fill="#f1f5f9" stroke="#cbd5e1" />
        <path d="M20 57 L43 38 L66 57 H20 Z" fill={art.roofColor} />
        <rect x="37" y="72" width="12" height="22" rx="6" fill="#78350f" />
        <rect x="29" y="62" width="7" height="7" rx="1" fill="#fef08a" />
        <rect x="58" y="42" width="46" height="54" rx="2" fill="#f8fafc" stroke="#cbd5e1" />
        <path d="M53 43 L81 20 L109 43 H53 Z" fill={art.roofColor} />
        <rect x="74" y="68" width="14" height="28" rx="7" fill="#451a03" />
        <rect x="65" y="51" width="9" height="9" rx="1.5" fill="#fde047" />
        <rect x="88" y="51" width="9" height="9" rx="1.5" fill="#7dd3fc" />
        <rect x="102" y="52" width="34" height="44" rx="2" fill="#e2e8f0" stroke="#94a3b8" />
        <path d="M98 53 L119 34 L140 53 H98 Z" fill={art.accent} />
        <rect x="114" y="63" width="10" height="12" rx="5" fill="#1e293b" />
        <circle cx="136" cy="84" r="12" fill={art.treeMid} />
        <circle cx="24" cy="86" r="11" fill={art.treeDark} />
      </svg>
    );
  }

  return (
    <svg width="168" height="162" viewBox="0 0 140 136" fill="none">
      <ellipse cx="70" cy="118" rx="52" ry="13" fill="rgba(2,10,24,0.48)" />
      <rect x="30" y="96" width="80" height="16" rx="4" fill="#94a3b8" />
      <rect x="42" y="46" width="56" height="54" rx="4" fill="#1e293b" stroke={art.accent} strokeWidth="1.8" />
      <path d="M36 48 C36 24 104 24 104 48 H36 Z" fill={art.accent} />
      <path d="M52 48 C52 32 88 32 88 48 H52 Z" fill="#fef08a" opacity="0.35" />
      <rect x="68" y="10" width="4" height="20" fill="#f8fafc" />
      <path d="M72 11 L92 17 L72 23 V11 Z" fill="#fde047" />
      <rect x="59" y="72" width="22" height="28" rx="11" fill={art.accent} />
      <rect x="48" y="56" width="10" height="13" rx="3" fill="#7dd3fc" opacity="0.85" />
      <rect x="82" y="56" width="10" height="13" rx="3" fill="#7dd3fc" opacity="0.85" />
    </svg>
  );
};

function GamifiedIslandArtInner({ biome, layout, disciplineName, themeBackdrop }: GamifiedIslandArtProps) {
  const theme = useMemo(
    () =>
      getIslandThemeById(layout.themeId) ||
      getIslandThemeById(biome.themeId) ||
      detectIslandTheme(disciplineName || biome.label),
    [layout.themeId, biome.themeId, disciplineName, biome.label]
  );

  const art = useMemo(() => buildIslandArtTheme(theme), [theme]);
  const uid = theme.id;
  const { terrain } = layout;
  const { cx, cy, rx, ry, summitCy, riverMouth, lagoonCenter } = terrain;

  const safeProps = useMemo(() => {
    if (terrain.urbanLayout) return [];
    const items: Array<{
      id: string;
      kind: 'landmark' | 'mountain' | 'grove';
      x: number;
      y: number;
      scale: number;
      variant: number;
    }> = [];

    const distToFeatures = (px: number, py: number) => {
      let minNode = Infinity;
      for (const n of layout.nodes) {
        const d = Math.hypot(px - n.x, py - n.y);
        if (d < minNode) minNode = d;
        const labelOnRight = n.isBranch ? n.branchSide === 'right' : n.branchSide === 'left';
        const lx = n.x + (labelOnRight ? 135 : -135);
        if (Math.abs(px - lx) < 125 && Math.abs(py - n.y) < 62) {
          return { minNode: 0, minRoad: 0, minRiver: 0 };
        }
      }

      let minRoad = Infinity;
      for (const e of layout.edges) {
        for (const sp of e.samplePoints) {
          const d = Math.hypot(px - sp.x, py - sp.y);
          if (d < minRoad) minRoad = d;
        }
      }

      let minRiver = Infinity;
      for (const rp of layout.riverPoints) {
        const d = Math.hypot(px - rp.x, py - rp.y);
        if (d < minRiver) minRiver = d;
      }

      for (const st of layout.stairs) {
        const sx = (st.top.x + st.bottom.x) / 2;
        const sy = (st.top.y + st.bottom.y) / 2;
        if (Math.hypot(px - sx, py - sy) < 105) {
          return { minNode: 0, minRoad: 0, minRiver: 0 };
        }
      }

      return { minNode, minRoad, minRiver };
    };

    const isInsideSafeLand = (px: number, py: number, marginFactor = 0.85) => {
      const nx = (px - cx) / (rx * marginFactor);
      const ny = (py - cy) / (ry * marginFactor);
      if (nx * nx + ny * ny > 1) return false;
      if (Math.abs(px - cx) < 255 && Math.abs(py - (summitCy - 95)) < 175) return false;
      if (terrain.hasAlpineLake && Math.hypot(px - lagoonCenter.x, py - lagoonCenter.y) < 145) {
        return false;
      }
      if (terrain.hasWaterfall && Math.hypot(px - layout.waterfall.x, py - layout.waterfall.bottomY) < 110) {
        return false;
      }
      if (riverMouth && Math.hypot(px - riverMouth.x, py - riverMouth.y) < 130) return false;
      if (Math.hypot(px - terrain.lighthousePos.x, py - terrain.lighthousePos.y) < 125) return false;
      return true;
    };

    const mountainCandidates = [
      { x: cx - 560, y: summitCy + 65, scale: 1.05 },
      { x: cx + 560, y: summitCy + 80, scale: 1.0 },
      { x: cx - 780, y: cy - ry * 0.28, scale: 0.92 },
    ];
    for (let i = 0; i < mountainCandidates.length; i++) {
      const m = mountainCandidates[i];
      if (!isInsideSafeLand(m.x, m.y, 0.9)) continue;
      const f = distToFeatures(m.x, m.y);
      if (f.minNode >= 155 && f.minRoad >= 95 && f.minRiver >= 105) {
        items.push({ id: `mnt-${i}`, kind: 'mountain', x: m.x, y: m.y, scale: m.scale, variant: i });
      }
    }

    const landmarkPool: Array<{ x: number; y: number; score: number }> = [];
    for (let x = cx - rx * 0.8; x <= cx + rx * 0.8; x += 110) {
      for (let y = summitCy + 190; y <= cy + ry * 0.78; y += 110) {
        if (!isInsideSafeLand(x, y, 0.84)) continue;
        const f = distToFeatures(x, y);
        if (f.minNode >= 165 && f.minRoad >= 100 && f.minRiver >= 105) {
          const score = Math.min(f.minNode, f.minRoad * 1.45, f.minRiver * 1.3);
          landmarkPool.push({ x, y, score });
        }
      }
    }
    landmarkPool.sort((a, b) => b.score - a.score);

    const targetLandmarks = Math.min(8, Math.max(5, Math.ceil(layout.nodes.length / 2.4)));
    let lmCount = 0;
    for (const cand of landmarkPool) {
      if (lmCount >= targetLandmarks) break;
      const tooClosePlaced = items.some((it) => Math.hypot(it.x - cand.x, it.y - cand.y) < 330);
      if (tooClosePlaced) continue;
      items.push({
        id: `dlm-${lmCount}`,
        kind: 'landmark',
        x: cand.x,
        y: cand.y,
        scale: 1,
        variant: lmCount,
      });
      lmCount += 1;
    }

    let seed = 137 + theme.order * 47;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const isDenseCity = art.isUrban || art.isCyber;
    const attempts = Math.min(260, Math.max(130, layout.nodes.length * 14));
    for (let i = 0; i < attempts; i++) {
      const x = cx - rx * 0.88 + rand() * (rx * 1.76);
      const y = cy - ry * 0.84 + rand() * (ry * 1.68);
      if (!isInsideSafeLand(x, y, 0.88)) continue;

      const f = distToFeatures(x, y);
      if (f.minNode < 138 || f.minRoad < (isDenseCity ? 86 : 78) || f.minRiver < 82) continue;

      const tooCloseProp = items.some((it) => {
        const minGap = it.kind === 'grove' ? (isDenseCity ? 148 : 114) : 178;
        return Math.hypot(it.x - x, it.y - y) < minGap;
      });
      if (tooCloseProp) continue;

      items.push({
        id: `grv-${i}`,
        kind: 'grove',
        x,
        y,
        scale: isDenseCity ? 0.9 + rand() * 0.2 : 0.84 + rand() * 0.34,
        variant: Math.floor(rand() * 4),
      });
    }

    return items.sort((a, b) => a.y - b.y);
  }, [layout, terrain, cx, cy, rx, ry, summitCy, riverMouth, lagoonCenter, theme.order, art.isUrban, art.isCyber]);

  const mouthRocks = useMemo(() => {
    if (!riverMouth) return null;
    const px = -riverMouth.dy;
    const py = riverMouth.dx;
    return {
      left: { x: riverMouth.x + px * 22, y: riverMouth.y + py * 22 },
      right: { x: riverMouth.x - px * 22, y: riverMouth.y - py * 22 },
    };
  }, [riverMouth]);

  const isUrbanCanal = terrain.riverVariant === 'urban_canal';

  return (
    <div className="absolute inset-0 pointer-events-none select-none">
      <svg
        width={layout.worldWidth}
        height={layout.worldHeight}
        viewBox={`0 0 ${layout.worldWidth} ${layout.worldHeight}`}
        className="absolute inset-0"
      >
        <defs>
          <radialGradient id={`rk25dSunGlow-${uid}`} cx="35%" cy="22%" r="60%">
            <stop
              offset="0%"
              stopColor={
                themeBackdrop
                  ? themeBackdrop.sunColor
                  : art.isCyber
                  ? '#22d3ee'
                  : '#fef08a'
              }
              stopOpacity={themeBackdrop?.isLightBackdrop ? '0.32' : '0.18'}
            />
            <stop
              offset="100%"
              stopColor={
                themeBackdrop
                  ? themeBackdrop.sunColor
                  : art.isCyber
                  ? '#22d3ee'
                  : '#fef08a'
              }
              stopOpacity="0"
            />
          </radialGradient>

          <linearGradient id={`rk25dLandLight-${uid}`} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.1" />
            <stop offset="55%" stopColor="#000000" stopOpacity="0" />
            <stop offset="100%" stopColor="#021020" stopOpacity="0.2" />
          </linearGradient>

          <linearGradient id={`rk25dCliffWall-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={art.cliffLight} />
            <stop offset="48%" stopColor={art.cliffMid} />
            <stop offset="100%" stopColor={art.cliffDark} />
          </linearGradient>

          <linearGradient id={`rk25dLagoonSurface-${uid}`} x1="30%" y1="0%" x2="60%" y2="100%">
            <stop offset="0%" stopColor={art.riverHighlight} />
            <stop offset="55%" stopColor={art.riverMid} />
            <stop offset="100%" stopColor={art.riverMid} />
          </linearGradient>

          <linearGradient id={`rk25dRiverBlend-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={art.riverMid} />
            <stop offset="60%" stopColor={art.riverDeep} />
            <stop offset="100%" stopColor={theme.palette.oceanShallow} />
          </linearGradient>

          <linearGradient id={`rk25dSummitFall-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={art.riverMid} />
            <stop offset="32%" stopColor={art.riverHighlight} />
            <stop offset="72%" stopColor="#e0f7fa" stopOpacity="0.92" />
            <stop offset="100%" stopColor={art.riverMid} stopOpacity="0.25" />
          </linearGradient>

          <linearGradient id={`rk25dCoastFall-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={theme.palette.oceanShallow} />
            <stop offset="32%" stopColor={art.riverMid} />
            <stop offset="70%" stopColor={art.oceanFoam} stopOpacity="0.78" />
            <stop offset="100%" stopColor={art.reefGlow} stopOpacity="0" />
          </linearGradient>

          <radialGradient id={`rk25dMistPool-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e0f7fa" stopOpacity="0.62" />
            <stop offset="45%" stopColor={art.riverHighlight} stopOpacity="0.34" />
            <stop offset="100%" stopColor={art.riverMid} stopOpacity="0" />
          </radialGradient>

          <radialGradient id={`rk25dCoastMist-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#dff7fa" stopOpacity="0.58" />
            <stop offset="45%" stopColor={art.reefGlow} stopOpacity="0.34" />
            <stop offset="100%" stopColor={art.reefGlow} stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`rk25dLightBeam-${uid}`} x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor={art.isCyber ? '#22d3ee' : '#fef08a'} stopOpacity="0.82" />
            <stop offset="100%" stopColor={art.isCyber ? '#22d3ee' : '#fef08a'} stopOpacity="0" />
          </linearGradient>

          <clipPath id={`rk25dShoreClip-${uid}`}>
            <path d={terrain.shorePath} />
          </clipPath>

          <clipPath id={`rk25dInnerClip-${uid}`}>
            <path d={terrain.innerGrassPath} />
          </clipPath>

          {/* TEXTURA DE SOLO EXCLUSIVA PARA CADA SUPERFÍCIE */}
          <pattern id={`rk25dGrassTex-${uid}`} width="84" height="84" patternUnits="userSpaceOnUse">
            {art.surfaceMode === 'urban_city' ? (
              /* Lajotas arquitetônicas sutis de concreto urbano */
              <>
                <path d="M0 42 H84 M42 0 V84" stroke="#ffffff" strokeWidth="0.9" opacity="0.09" />
                <path d="M0 84 H84 M84 0 V84" stroke="#0f172a" strokeWidth="1" opacity="0.14" />
                <rect x="6" y="6" width="30" height="30" rx="2" fill="#ffffff" opacity="0.03" />
                <rect x="48" y="48" width="30" height="30" rx="2" fill="#0f172a" opacity="0.04" />
              </>
            ) : art.surfaceMode === 'cyber_grid' ? (
              /* Trilhas de placa-mãe PCB neon */
              <>
                <path d="M0 42 H28 L42 28 H84 M42 0 V28 M56 42 V84" stroke="#22d3ee" strokeWidth="1.1" opacity="0.18" fill="none" />
                <circle cx="42" cy="28" r="2.2" fill="#22d3ee" opacity="0.35" />
                <circle cx="56" cy="42" r="2" fill="#38bdf8" opacity="0.3" />
              </>
            ) : art.surfaceMode === 'stone_citadel' || art.surfaceMode === 'colonial_stone' ? (
              /* Calçamento de paralelepípedos / pedra histórica */
              <>
                <path d="M0 28 H84 M0 56 H84 M28 0 V28 M70 0 V28 M14 28 V56 M56 28 V56 M42 56 V84" stroke="#0f172a" strokeWidth="1" opacity="0.14" />
                <rect x="4" y="4" width="20" height="20" rx="2" fill="#ffffff" opacity="0.04" />
                <rect x="46" y="60" width="24" height="18" rx="2" fill="#ffffff" opacity="0.04" />
              </>
            ) : art.surfaceMode === 'marble_plaza' ? (
              /* Ladrilhos geométricos de mármore / travertino */
              <>
                <path d="M0 42 H84 M42 0 V84" stroke="#ffffff" strokeWidth="1.2" opacity="0.16" />
                <path d="M21 21 L42 42 L21 63 L0 42 Z" fill="#ffffff" opacity="0.04" />
              </>
            ) : art.surfaceMode === 'desert_sand' ? (
              <>
                <path d="M8 24 Q24 18 42 24 T78 24" stroke="#fffbeb" strokeWidth="1.3" opacity="0.2" fill="none" />
                <path d="M4 62 Q22 56 40 62 T76 62" stroke="#92400e" strokeWidth="1.1" opacity="0.14" fill="none" />
              </>
            ) : art.surfaceMode === 'nordic_snow' ? (
              <>
                <circle cx="16" cy="20" r="1.8" fill="#ffffff" opacity="0.38" />
                <circle cx="54" cy="48" r="1.5" fill="#ffffff" opacity="0.3" />
                <circle cx="36" cy="68" r="1.2" fill="#38bdf8" opacity="0.22" />
              </>
            ) : (
              /* Textura orgânica apenas nos mapas naturais */
              <>
                <circle cx="14" cy="18" r="1.4" fill="#ffffff" opacity="0.08" />
                <circle cx="52" cy="30" r="1.2" fill="#000000" opacity="0.12" />
                <circle cx="34" cy="60" r="1.4" fill={art.blossomLight} opacity="0.2" />
                <path
                  d="M58 60 Q61 54 64 60 M60 60 Q63 55 66 59"
                  stroke={art.treeLight}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  opacity="0.2"
                  fill="none"
                />
              </>
            )}
          </pattern>

          </defs>

        {/* 1. BRILHO SOLAR + ONDAS NO OCEANO */}
        <ellipse
          cx={cx}
          cy={cy - 180}
          rx={layout.worldWidth * 0.48}
          ry={layout.worldHeight * 0.44}
          fill={`url(#rk25dSunGlow-${uid})`}
        />
        <g opacity={themeBackdrop?.isLightBackdrop ? '0.52' : '0.26'}>
          {Array.from({ length: 18 }).map((_, i) => {
            const wx = 70 + ((i * 317) % (layout.worldWidth - 180));
            const wy = 70 + ((i * 211) % (layout.worldHeight - 140));
            return (
              <path
                key={i}
                d={`M ${wx} ${wy} Q ${wx + 20} ${wy - 6}, ${wx + 40} ${wy} T ${wx + 80} ${wy}`}
                fill="none"
                stroke={themeBackdrop ? themeBackdrop.waveColor : art.oceanFoam}
                strokeWidth="2.2"
                strokeLinecap="round"
                className="rk-ocean-wave"
                style={{ animationDelay: `${(i % 6) * 0.6}s` }}
              />
            );
          })}
        </g>

        {/* 2. ILHOTAS ASSIMÉTRICAS */}
        {terrain.islets.map((isl, idx) => (
          <g key={`isl-${idx}`}>
            <path
              d={isl.path}
              fill={art.reefGlow}
              opacity="0.22"
              transform="scale(1.16)"
              style={{ transformOrigin: `${isl.x}px ${isl.y}px` }}
            />
            <path d={isl.path} fill={art.cliffDark} transform="translate(0, 14)" />
            <path
              d={isl.path}
              fill={art.grassBase}
              stroke={isl.hasSand ? art.sandRim : art.cliffLight}
              strokeWidth={isl.hasSand ? '5' : '3'}
            />
            {art.isUrban || art.isCyber ? (
              <rect
                x={isl.x - 16}
                y={isl.y - 16}
                width="32"
                height="22"
                rx="3"
                fill={art.isCyber ? '#0f172a' : '#334155'}
                stroke={art.accent}
                strokeWidth="1.5"
              />
            ) : (
              <>
                <circle cx={isl.x - 18} cy={isl.y - 6} r="18" fill={art.treeMid} />
                {isl.trees >= 2 && <circle cx={isl.x + 14} cy={isl.y - 2} r="15" fill={art.treeDark} />}
              </>
            )}
          </g>
        ))}

        {/* 3. LAGOA TURQUESA + ESPUMA COSTEIRA */}
        <path
          d={terrain.deepLagoonPath}
          fill={art.reefGlow}
          opacity={themeBackdrop?.isLightBackdrop ? '0.09' : '0.14'}
        />
        <path
          d={terrain.reefPath}
          fill={art.reefGlow}
          opacity={themeBackdrop?.isLightBackdrop ? '0.16' : '0.25'}
        />
        <path
          d={terrain.foamPath}
          fill={themeBackdrop ? themeBackdrop.foamColor : art.oceanFoam}
          opacity={themeBackdrop?.isLightBackdrop ? '0.45' : '0.26'}
          className="rk-shore-foam"
        />
        <path
          d={terrain.foamPath}
          fill="none"
          stroke={themeBackdrop ? themeBackdrop.foamStroke : art.oceanFoam}
          strokeOpacity={themeBackdrop?.isLightBackdrop ? '0.62' : '0.52'}
          strokeWidth="3.5"
          strokeDasharray="24 16"
          className="rk-map-path-flow"
        />

        {/* 4. RELEVO BASE (COSTA / ORLA URBANA / PAREDÃO) */}
        <path
          d={terrain.shorePath}
          fill={themeBackdrop?.isLightBackdrop ? 'rgba(15, 23, 42, 0.24)' : 'rgba(2, 8, 22, 0.58)'}
          transform="translate(0, 46)"
        />
        <path
          d={terrain.shorePath}
          fill={`url(#rk25dCliffWall-${uid})`}
          stroke="rgba(0,0,0,0.3)"
          strokeWidth="2.5"
          transform="translate(0, 26)"
        />
        <path d={terrain.shorePath} fill={art.isUrban ? '#cbd5e1' : art.cliffLight} />
        {!art.isUrban && !art.isCyber && (
          <g clipPath={`url(#rk25dShoreClip-${uid})`}>
            <ellipse cx={cx - rx * 0.28} cy={cy + ry * 0.94} rx={rx * 0.55} ry={145} fill={art.sandRim} />
            <ellipse cx={cx + rx * 0.68} cy={cy + ry * 0.52} rx={210} ry={ry * 0.42} fill={art.sandRim} />
            <ellipse cx={cx - rx * 0.92} cy={cy + ry * 0.12} rx={135} ry={220} fill={art.sandRim} />
          </g>
        )}
        <path
          d={terrain.innerGrassPath}
          fill={art.grassBase}
          stroke={art.isCyber ? 'rgba(34,211,238,0.38)' : 'rgba(255,255,255,0.18)'}
          strokeWidth="3"
        />
        <path d={terrain.innerGrassPath} fill={`url(#rk25dGrassTex-${uid})`} />
        <path d={terrain.innerGrassPath} fill={`url(#rk25dLandLight-${uid})`} />

        {/* 4B. CIDADE 2.5D EM QUARTEIRÕES, CRUZAMENTOS, FAIXAS DE PEDESTRES E SEMÁFOROS */}
        {terrain.urbanLayout && (
          <UrbanCityBlocksSvg
            urbanLayout={terrain.urbanLayout}
            clipPathId={`rk25dInnerClip-${uid}`}
            accent={art.accent}
            isCyber={art.isCyber}
          />
        )}

        {/* 5. RELEVO INTERMEDIÁRIO: 2 PLATÔS INDEPENDENTES (SOMBRA VETORIAL LEVE PARA GPU MOBILE) */}
        {terrain.hasSidePlateaus && terrain.westHighlandPath && (
          <g>
            <path
              d={terrain.westHighlandPath}
              fill="rgba(2, 8, 20, 0.2)"
              transform={`translate(0, ${terrain.westCliffH + 18})`}
            />
            <path
              d={terrain.westHighlandPath}
              fill="rgba(2, 8, 20, 0.34)"
              transform={`translate(0, ${terrain.westCliffH + 8})`}
            />
            <path
              d={terrain.westHighlandPath}
              fill={`url(#rk25dCliffWall-${uid})`}
              transform={`translate(0, ${terrain.westCliffH})`}
            />
            <path
              d={terrain.westHighlandPath}
              fill={art.grassMid}
              stroke={art.isCyber ? 'rgba(56,189,248,0.45)' : 'rgba(255,255,255,0.22)'}
              strokeWidth="2.4"
            />
            <path d={terrain.westHighlandPath} fill={`url(#rk25dGrassTex-${uid})`} />
          </g>
        )}

        {terrain.hasSidePlateaus && terrain.eastRidgePath && (
          <g>
            <path
              d={terrain.eastRidgePath}
              fill="rgba(2, 8, 20, 0.2)"
              transform={`translate(0, ${terrain.eastCliffH + 18})`}
            />
            <path
              d={terrain.eastRidgePath}
              fill="rgba(2, 8, 20, 0.34)"
              transform={`translate(0, ${terrain.eastCliffH + 8})`}
            />
            <path
              d={terrain.eastRidgePath}
              fill={`url(#rk25dCliffWall-${uid})`}
              transform={`translate(0, ${terrain.eastCliffH})`}
            />
            <path
              d={terrain.eastRidgePath}
              fill={art.grassMid}
              stroke={art.isCyber ? 'rgba(56,189,248,0.45)' : 'rgba(255,255,255,0.2)'}
              strokeWidth="2.4"
            />
            <path d={terrain.eastRidgePath} fill={`url(#rk25dGrassTex-${uid})`} />
          </g>
        )}

        {/* 6. RELEVO DO PICO NORTE (ACRÓPOLE / CENTRO FINANCEIRO DO BOSS) */}
        <g>
          <path
            d={terrain.summitPlateauPath}
            fill="rgba(2, 8, 20, 0.22)"
            transform={`translate(0, ${terrain.summitCliffH + 22})`}
          />
          <path
            d={terrain.summitPlateauPath}
            fill="rgba(2, 8, 20, 0.36)"
            transform={`translate(0, ${terrain.summitCliffH + 10})`}
          />
          <path
            d={terrain.summitPlateauPath}
            fill={`url(#rk25dCliffWall-${uid})`}
            transform={`translate(0, ${terrain.summitCliffH})`}
          />
          <path
            d={terrain.summitPlateauPath}
            fill={art.grassHigh}
            stroke={art.isCyber ? 'rgba(34,211,238,0.62)' : 'rgba(254, 240, 138, 0.36)'}
            strokeWidth="2.6"
          />
          <path d={terrain.summitPlateauPath} fill={`url(#rk25dGrassTex-${uid})`} />
        </g>

        {/* 6B. MURALHAS PERIMETRAIS 2.5D (FORTALEZAS & FORTES HISTÓRICOS) */}
        {terrain.hasFortWalls && terrain.fortWallPath && (
          <g>
            <path
              d={terrain.fortWallPath}
              fill="none"
              stroke="rgba(2, 10, 22, 0.42)"
              strokeWidth="16"
              transform="translate(0, 6)"
            />
            <path
              d={terrain.fortWallPath}
              fill="none"
              stroke={art.isMaranhao ? '#e2e8f0' : '#64748b'}
              strokeWidth="11"
              strokeLinejoin="round"
            />
            <path
              d={terrain.fortWallPath}
              fill="none"
              stroke={art.isMaranhao ? '#1d4ed8' : '#cbd5e1'}
              strokeWidth="4"
              strokeDasharray="12 10"
              strokeLinejoin="round"
              opacity="0.88"
            />
          </g>
        )}

        {/* 7. HIDROGRAFIA CONDICIONAL (SÓ RENDERIZA QUANDO O MAPA TEM RIO/CANAL!) */}
        {terrain.hasRiver && layout.riverPath && (
          <g>
            {/* 7A. LAGOA ALPINA (APENAS QUANDO EXISTE LAGOA REAL) */}
            {terrain.hasAlpineLake && terrain.lagoonWithOutletPath && (
              <>
                <path
                  d={terrain.lagoonWithOutletPath}
                  fill="rgba(20, 56, 40, 0.35)"
                  stroke="rgba(24, 62, 44, 0.45)"
                  strokeWidth="12"
                  strokeLinejoin="round"
                />
                <path
                  d={terrain.lagoonWithOutletPath}
                  fill={art.sandRim}
                  stroke={art.sandRim}
                  strokeWidth="4.5"
                  strokeLinejoin="round"
                  opacity="0.45"
                />
                <path d={terrain.lagoonWithOutletPath} fill={`url(#rk25dLagoonSurface-${uid})`} />
                <path d={terrain.lagoonDeepPath} fill={art.riverDeep} opacity="0.72" />
                <path
                  d={`M ${lagoonCenter.x - 32} ${lagoonCenter.y - 16} Q ${lagoonCenter.x + 8} ${lagoonCenter.y - 26}, ${lagoonCenter.x + 42} ${lagoonCenter.y - 10}`}
                  fill="none"
                  stroke="#e0f7fa"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  opacity="0.42"
                />
                <FacetedBoulderSvg x={lagoonCenter.x + 68} y={lagoonCenter.y - 34} scale={1.15} art={art} />
                <FacetedBoulderSvg x={lagoonCenter.x - 62} y={lagoonCenter.y - 30} scale={0.9} art={art} />
              </>
            )}

            {/* 7B. RIO NATURAL OU CANAL URBANO DE CONCRETO */}
            <g clipPath={`url(#rk25dShoreClip-${uid})`}>
              {isUrbanCanal ? (
                <>
                  {/* Dique / Bacia retangular de concreto na cabeceira do canal urbano */}
                  <rect
                    x={layout.waterfall.x - 34}
                    y={layout.waterfall.bottomY - 26}
                    width="68"
                    height="52"
                    rx="10"
                    fill="#cbd5e1"
                    stroke="#334155"
                    strokeWidth="3"
                  />
                  <rect
                    x={layout.waterfall.x - 24}
                    y={layout.waterfall.bottomY - 16}
                    width="48"
                    height="32"
                    rx="6"
                    fill={art.riverMid}
                  />
                  {/* Margens de concreto do canal urbano */}
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke="#334155"
                    strokeWidth="50"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke="#cbd5e1"
                    strokeWidth="44"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke={`url(#rk25dRiverBlend-${uid})`}
                    strokeWidth="32"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke="#e0f7fa"
                    strokeWidth="2.4"
                    strokeDasharray="16 26"
                    strokeLinecap="round"
                    opacity="0.4"
                    className="rk-map-path-flow"
                  />
                </>
              ) : (
                <>
                  {terrain.hasWaterfall && (
                    <>
                      <ellipse
                        cx={layout.waterfall.x}
                        cy={layout.waterfall.bottomY + 4}
                        rx="38"
                        ry="19"
                        fill="rgba(10, 34, 28, 0.3)"
                      />
                      <ellipse
                        cx={layout.waterfall.x}
                        cy={layout.waterfall.bottomY + 3}
                        rx="31"
                        ry="15"
                        fill={art.riverMid}
                      />
                    </>
                  )}
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke="rgba(10, 34, 28, 0.34)"
                    strokeWidth="44"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke={`url(#rk25dRiverBlend-${uid})`}
                    strokeWidth="34"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke={art.riverHighlight}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.38"
                  />
                  <path
                    d={layout.riverPath}
                    fill="none"
                    stroke="#e0f7fa"
                    strokeWidth="2.6"
                    strokeDasharray="14 28"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.38"
                    className="rk-map-path-flow"
                  />
                </>
              )}
            </g>

            {/* 7C. CACHOEIRA DO CUME (SOMENTE EM RIOS NATURAIS COM CACHOEIRA) */}
            {terrain.hasWaterfall && (
              <g>
                <path
                  d={`M ${layout.waterfall.x - 13} ${layout.waterfall.topY}
                      C ${layout.waterfall.x - 14} ${layout.waterfall.topY + 12},
                        ${layout.waterfall.x - 17} ${layout.waterfall.bottomY - 6},
                        ${layout.waterfall.x - 16} ${layout.waterfall.bottomY + 3}
                      L ${layout.waterfall.x + 16} ${layout.waterfall.bottomY + 3}
                      C ${layout.waterfall.x + 17} ${layout.waterfall.bottomY - 6},
                        ${layout.waterfall.x + 14} ${layout.waterfall.topY + 12},
                        ${layout.waterfall.x + 13} ${layout.waterfall.topY} Z`}
                  fill={`url(#rk25dSummitFall-${uid})`}
                />
                <line
                  x1={layout.waterfall.x - 6}
                  y1={layout.waterfall.topY + 2}
                  x2={layout.waterfall.x - 7}
                  y2={layout.waterfall.bottomY + 1}
                  stroke="#e0f7fa"
                  strokeWidth="2.3"
                  strokeDasharray="7 8"
                  strokeLinecap="round"
                  opacity="0.58"
                  className="rk-waterfall-flow"
                />
                <line
                  x1={layout.waterfall.x + 7}
                  y1={layout.waterfall.topY + 3}
                  x2={layout.waterfall.x + 8}
                  y2={layout.waterfall.bottomY + 1}
                  stroke="#e0f7fa"
                  strokeWidth="2.1"
                  strokeDasharray="6 9"
                  strokeLinecap="round"
                  opacity="0.52"
                  className="rk-waterfall-flow"
                />
                <ellipse
                  cx={layout.waterfall.x}
                  cy={layout.waterfall.bottomY + 4}
                  rx="34"
                  ry="14"
                  fill={`url(#rk25dMistPool-${uid})`}
                  className="rk-shore-foam"
                />
                <FacetedBoulderSvg x={layout.waterfall.x - 19} y={layout.waterfall.topY - 2} scale={0.85} art={art} />
                <FacetedBoulderSvg x={layout.waterfall.x + 19} y={layout.waterfall.topY - 2} scale={0.85} art={art} />
              </g>
            )}

            {/* 7D. FOZ COSTEIRA */}
            {riverMouth && mouthRocks && (
              <g>
                <ellipse
                  cx={riverMouth.x + riverMouth.dx * 15}
                  cy={riverMouth.y + 30}
                  rx="56"
                  ry="22"
                  fill={`url(#rk25dCoastMist-${uid})`}
                  className="rk-shore-foam"
                />
                <path
                  d={`M ${riverMouth.x - 16} ${riverMouth.y - 2}
                      C ${riverMouth.x - 13 + riverMouth.dx * 8} ${riverMouth.y + 10},
                        ${riverMouth.x - 12 + riverMouth.dx * 15} ${riverMouth.y + 20},
                        ${riverMouth.x - 13 + riverMouth.dx * 18} ${riverMouth.y + 30}
                      L ${riverMouth.x + 16 + riverMouth.dx * 18} ${riverMouth.y + 30}
                      C ${riverMouth.x + 15 + riverMouth.dx * 15} ${riverMouth.y + 20},
                        ${riverMouth.x + 16 + riverMouth.dx * 8} ${riverMouth.y + 10},
                        ${riverMouth.x + 16} ${riverMouth.y - 2} Z`}
                  fill={`url(#rk25dCoastFall-${uid})`}
                />
                {!isUrbanCanal && (
                  <>
                    <FacetedBoulderSvg x={mouthRocks.left.x} y={mouthRocks.left.y} scale={0.95} art={art} />
                    <FacetedBoulderSvg x={mouthRocks.right.x} y={mouthRocks.right.y} scale={0.95} art={art} />
                  </>
                )}
              </g>
            )}
          </g>
        )}
      </svg>

      {/* MONUMENTO PRINCIPAL DO CUME */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${cx}px`, top: `${Math.max(175, summitCy - 115)}px` }}
      >
        <SummitMonumentProp monument={theme.monument} art={art} />
      </div>

      {/* CAIS / PORTO COSTEIRO */}
      {terrain.hasHarbor && (
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${layout.harborPos.x}px`, top: `${layout.harborPos.y}px` }}
        >
          <HarborDockProp archetype={terrain.archetype} art={art} />
        </div>
      )}

      {/* FAROL / TORRE DE CONTROLE / OBELISCO COSTEIRO */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${terrain.lighthousePos.x}px`, top: `${terrain.lighthousePos.y}px` }}
      >
        <LighthouseProp archetype={terrain.archetype} art={art} uid={uid} scale={0.96} />
      </div>

      {/* VELEIROS SEMPRE EM MAR ABERTO */}
      {terrain.boats.map((b, idx) => (
        <div
          key={`boat-${idx}`}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${b.x}px`, top: `${b.y}px` }}
        >
          <SailboatProp flip={b.flip} scale={b.scale} accent={art.accent} />
        </div>
      ))}

      {/* SKYLINE/MONTANHAS, MONUMENTOS DE DISTRITO E QUARTEIRÕES/VEGETAÇÃO */}
      {safeProps.map((prop) => (
        <div
          key={prop.id}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${prop.x}px`, top: `${prop.y}px` }}
        >
          {prop.kind === 'mountain' ? (
            <MountainRangeProp archetype={terrain.archetype} art={art} scale={prop.scale} />
          ) : prop.kind === 'landmark' ? (
            <DistrictLandmarkProp theme={theme} art={art} variant={prop.variant} />
          ) : (
            <ForestGroveProp
              vegetation={theme.terrain.vegetation}
              art={art}
              variant={prop.variant}
              scale={prop.scale}
            />
          )}
        </div>
      ))}
    </div>
  );
}

const GamifiedIslandArt = React.memo(GamifiedIslandArtInner);
export default GamifiedIslandArt;