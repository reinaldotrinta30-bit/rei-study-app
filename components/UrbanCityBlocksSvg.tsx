'use client';

import React from 'react';
import { UrbanBlockLayout, UrbanCityLayout } from '../utils/mapLayoutEngine';

interface UrbanCityBlocksSvgProps {
  urbanLayout: UrbanCityLayout;
  clipPathId: string;
  accent: string;
  isCyber: boolean;
}

/**
 * Edifício 2.5D reutilizável: sombra projetada + fachada frontal com janelas + telhado elevado
 */
const Building25D: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  height: number;
  wallColor: string;
  wallShade: string;
  roofColor: string;
  roofAccent?: string;
  windowColor?: string;
  warmWindow?: string;
  doorColor?: string;
  rows?: number;
  cols?: number;
}> = ({
  x,
  y,
  w,
  h,
  height,
  wallColor,
  wallShade,
  roofColor,
  roofAccent,
  windowColor = '#7dd3fc',
  warmWindow = '#fef08a',
  doorColor = '#0f172a',
  rows = 2,
  cols = 3,
}) => {
  const roofY = y - height;
  const frontY = roofY + h;
  const winPadX = Math.max(5, w * 0.12);
  const winGapX = cols > 1 ? (w - winPadX * 2) / cols : w - winPadX * 2;
  const winW = Math.max(4, winGapX * 0.58);
  const winH = Math.max(4, (height - 8) / Math.max(1, rows) - 4);

  return (
    <g>
      {/* Sombra projetada no terreno */}
      <rect
        x={x + 5}
        y={y + 6}
        width={w}
        height={h}
        rx="4"
        fill="rgba(2, 10, 24, 0.34)"
      />
      {/* Fachada frontal 2.5D */}
      <rect
        x={x}
        y={frontY - 2}
        width={w}
        height={height + 2}
        rx="2"
        fill={wallColor}
        stroke="rgba(15,23,42,0.45)"
        strokeWidth="1.2"
      />
      {/* Lateral sombreada na direita para profundidade */}
      <rect
        x={x + w * 0.68}
        y={frontY - 2}
        width={w * 0.32}
        height={height + 2}
        fill={wallShade}
        opacity="0.45"
      />
      {/* Janelas iluminadas na fachada */}
      {Array.from({ length: rows }).map((_, r) =>
        Array.from({ length: cols }).map((__, c) => {
          const wx = x + winPadX + c * winGapX + (winGapX - winW) * 0.25;
          const wy = frontY + 3 + r * (winH + 4);
          if (wy + winH > frontY + height - 2) return null;
          const isWarm = (r + c) % 3 === 1;
          return (
            <rect
              key={`${r}-${c}`}
              x={wx}
              y={wy}
              width={winW}
              height={winH}
              rx="1"
              fill={isWarm ? warmWindow : windowColor}
              opacity={isWarm ? 0.88 : 0.78}
            />
          );
        })
      )}
      {/* Portinha térrea */}
      {w >= 34 && (
        <rect
          x={x + w / 2 - 4}
          y={frontY + height - 9}
          width="8"
          height="9"
          rx="1.5"
          fill={doorColor}
        />
      )}
      {/* Telhado / Cobertura 2.5D elevada */}
      <rect
        x={x - 1}
        y={roofY}
        width={w + 2}
        height={h}
        rx="3"
        fill={roofColor}
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.2"
      />
      {/* Rebaixo interno da cobertura */}
      <rect
        x={x + 5}
        y={roofY + 5}
        width={Math.max(8, w - 10)}
        height={Math.max(8, h - 10)}
        rx="2"
        fill="rgba(15, 23, 42, 0.16)"
      />
      {roofAccent && (
        <rect
          x={x + 4}
          y={roofY + h - 5}
          width={Math.max(8, w - 8)}
          height="3.5"
          rx="1"
          fill={roofAccent}
        />
      )}
    </g>
  );
};

/**
 * Árvore urbana 2.5D com sombra + tronco + copa dupla
 */
const UrbanTree25D: React.FC<{ x: number; y: number; r?: number; tint?: string }> = ({
  x,
  y,
  r = 11,
  tint = '#166534',
}) => (
  <g>
    <ellipse cx={x + 2} cy={y + 4} rx={r * 0.9} ry={r * 0.5} fill="rgba(2, 16, 8, 0.3)" />
    <rect x={x - 1.8} y={y - 3} width="3.6" height="7" rx="1" fill="#78350f" />
    <circle cx={x} cy={y - 7} r={r} fill={tint} />
    <circle cx={x - r * 0.28} cy={y - 7 - r * 0.25} r={r * 0.48} fill="#4ade80" opacity="0.38" />
  </g>
);

const UrbanBlockSvg: React.FC<{
  block: UrbanBlockLayout;
  accent: string;
  isCyber: boolean;
}> = ({ block, accent, isCyber }) => {
  const { x, y, w, h, kind, variant } = block;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const isCompact = w < 220;

  const sidewalkFill = isCyber ? '#172538' : '#d2dbe6';
  const sidewalkStroke = isCyber ? 'rgba(56, 189, 248, 0.55)' : '#8d9cad';
  const innerLotFill = isCyber ? '#0b1320' : '#a7b4c2';

  return (
    <g>
      {/* Sombra suave do quarteirão sobre a rua */}
      <rect x={x} y={y + 5} width={w} height={h} rx="12" fill="rgba(2, 10, 24, 0.28)" />
      {/* Calçada limpa do quarteirão */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="11"
        fill={sidewalkFill}
        stroke={sidewalkStroke}
        strokeWidth="1.6"
      />
      {/* Piso interno do lote */}
      <rect
        x={x + 7}
        y={y + 7}
        width={w - 14}
        height={h - 14}
        rx="7"
        fill={innerLotFill}
        opacity={isCyber ? 0.94 : 0.55}
      />

      {/* 1. SHOPPING CENTER 2.5D (MARCO ÚNICO) */}
      {kind === 'shopping' && (
        <g>
          {/* Estacionamento frontal com carros estacionados */}
          <rect x={x + 14} y={y + h - 38} width={w - 28} height="24" rx="4" fill="#334155" />
          {[0, 1, 2, 3, 4].map((i) => {
            const sx = x + 28 + i * ((w - 64) / 4);
            return (
              <g key={i}>
                <line x1={sx} y1={y + h - 36} x2={sx} y2={y + h - 18} stroke="#e2e8f0" strokeWidth="1.2" opacity="0.55" />
                {i % 2 === 0 && (
                  <rect
                    x={sx + 5}
                    y={y + h - 33}
                    width="13"
                    height="8"
                    rx="2.5"
                    fill={i === 0 ? '#f59e0b' : i === 2 ? '#e2e8f0' : '#38bdf8'}
                  />
                )}
              </g>
            );
          })}
          {/* Corpo 2.5D do Shopping */}
          <Building25D
            x={x + 22}
            y={y + 34}
            w={w - 44}
            h={Math.max(46, h - 84)}
            height={22}
            wallColor="#f1f5f9"
            wallShade="#cbd5e1"
            roofColor="#e2e8f0"
            roofAccent={accent}
            windowColor="#38bdf8"
            rows={1}
            cols={5}
          />
          {/* Claraboia abobadada de vidro */}
          <rect
            x={x + 48}
            y={y + 20}
            width={w - 96}
            height={Math.max(24, h - 108)}
            rx="10"
            fill="#38bdf8"
            opacity="0.72"
            stroke="#0284c7"
            strokeWidth="1.8"
          />
          <line
            x1={x + 56}
            y1={y + 30}
            x2={x + w - 56}
            y2={y + 30}
            stroke="#e0f2fe"
            strokeWidth="2"
            opacity="0.8"
          />
          {/* Letreiro discreto e elegante */}
          <rect x={cx - 42} y={y + h - 58} width="84" height="15" rx="4" fill="#0f172a" stroke={accent} strokeWidth="1.4" />
          <text x={cx} y={y + h - 47.5} textAnchor="middle" fill={accent} fontSize="9.5" fontWeight="900" letterSpacing="2">
            SHOPPING
          </text>
          <UrbanTree25D x={x + 17} y={y + h - 18} r={8.5} />
          <UrbanTree25D x={x + w - 17} y={y + h - 18} r={8.5} />
        </g>
      )}

      {/* 2. CINEMA 2.5D COM MARQUISE LUMINOSA (MARCO ÚNICO) */}
      {kind === 'cinema' && (
        <g>
          {/* Prédio 2.5D do Cinema */}
          <Building25D
            x={x + 32}
            y={y + 36}
            w={w - 64}
            h={Math.max(52, h - 78)}
            height={26}
            wallColor="#312e81"
            wallShade="#1e1b4b"
            roofColor="#4338ca"
            roofAccent="#facc15"
            windowColor="#a5b4fc"
            rows={1}
            cols={4}
          />
          {/* Sala de projeção elevada no teto */}
          <rect
            x={cx - 46}
            y={y + 18}
            width="92"
            height="24"
            rx="4"
            fill="#1e1b4b"
            stroke="#818cf8"
            strokeWidth="1.4"
          />
          {/* Marquise vermelha projetada + tapete vermelho */}
          <rect x={cx - 56} y={y + h - 44} width="112" height="19" rx="4" fill="#dc2626" stroke="#fde047" strokeWidth="1.8" />
          <text x={cx} y={y + h - 31} textAnchor="middle" fill="#fffbeb" fontSize="10.5" fontWeight="900" letterSpacing="2.5">
            CINEMA
          </text>
          <rect x={cx - 12} y={y + h - 25} width="24" height="14" rx="2" fill="#ef4444" />
          <UrbanTree25D x={x + 22} y={y + h - 22} r={9.5} />
          <UrbanTree25D x={x + w - 22} y={y + h - 22} r={9.5} />
        </g>
      )}

      {/* 3. QUADRA POLIESPORTIVA + ARQUIBANCADA 2.5D (MARCO ÚNICO) */}
      {kind === 'sports_court' && (
        <g>
          <rect x={x + 11} y={y + 11} width={w - 22} height={h - 22} rx="6" fill="#4b6858" />
          {/* Arquibancada 2.5D no topo */}
          <rect x={x + 36} y={y + 13} width={w - 72} height="13" rx="3" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.2" />
          <line x1={x + 40} y1={y + 18} x2={x + w - 40} y2={y + 18} stroke="#64748b" strokeWidth="1.2" />
          <line x1={x + 40} y1={y + 22} x2={x + w - 40} y2={y + 22} stroke="#94a3b8" strokeWidth="1.2" />
          {/* Quadra azul oficial */}
          <rect
            x={x + 28}
            y={y + 30}
            width={w - 56}
            height={h - 48}
            rx="4"
            fill="#0284c7"
            stroke="#ffffff"
            strokeWidth="2.2"
          />
          <line x1={cx} y1={y + 30} x2={cx} y2={y + h - 18} stroke="#ffffff" strokeWidth="1.8" />
          <circle cx={cx} cy={y + 30 + (h - 48) / 2} r={Math.min(18, (h - 60) * 0.28)} fill="none" stroke="#ffffff" strokeWidth="1.8" />
          <rect x={x + 28} y={y + 30 + (h - 48) / 2 - 16} width="18" height="32" fill="none" stroke="#ffffff" strokeWidth="1.6" />
          <rect x={x + w - 46} y={y + 30 + (h - 48) / 2 - 16} width="18" height="32" fill="none" stroke="#ffffff" strokeWidth="1.6" />
          <UrbanTree25D x={x + 19} y={y + 28} r={9} />
          <UrbanTree25D x={x + w - 19} y={y + 28} r={9} />
          <UrbanTree25D x={x + 19} y={y + h - 18} r={9} />
          <UrbanTree25D x={x + w - 19} y={y + h - 18} r={9} />
        </g>
      )}

      {/* 4. PARQUE CENTRAL ARBORIZADO 2.5D COM LAGO E CHAFARIZ (MARCO ÚNICO) */}
      {kind === 'central_park' && (
        <g>
          <rect x={x + 10} y={y + 10} width={w - 20} height={h - 20} rx="8" fill="#3e8e55" />
          {/* Pista de caminhada orgânica */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={Math.max(24, w * 0.34)}
            ry={Math.max(18, h * 0.3)}
            fill="none"
            stroke="#e5dcc8"
            strokeWidth="10"
          />
          {/* Lago espelhado com fonte */}
          <ellipse cx={cx} cy={cy} rx={Math.max(20, w * 0.16)} ry={Math.max(12, h * 0.16)} fill="#22b8cf" stroke="#bae6fd" strokeWidth="2.5" />
          <circle cx={cx} cy={cy} r="5.5" fill="#e0f7fa" />
          {/* Bosques 2.5D nos cantos do parque */}
          <UrbanTree25D x={x + 34} y={y + 34} r={14} tint="#14532d" />
          <UrbanTree25D x={x + 56} y={y + 42} r={11} tint="#15803d" />
          <UrbanTree25D x={x + w - 34} y={y + 36} r={14} tint="#15803d" />
          <UrbanTree25D x={x + 36} y={y + h - 22} r={13} tint="#166534" />
          <UrbanTree25D x={x + w - 36} y={y + h - 22} r={14} tint="#14532d" />
          <UrbanTree25D x={x + w - 60} y={y + h - 26} r={10} tint="#16a34a" />
        </g>
      )}

      {/* 5. TORRES CORPORATIVAS 2.5D + HELIPONTO */}
      {kind === 'corporate_towers' && (
        <g>
          {isCompact ? (
            <>
              <Building25D
                x={x + 22}
                y={y + 42}
                w={w - 44}
                h={h - 62}
                height={34}
                wallColor="#1e3a5f"
                wallShade="#0f2540"
                roofColor="#334155"
                roofAccent={accent}
                rows={3}
                cols={3}
              />
              <circle cx={cx} cy={y + 28} r="13" fill="#1e293b" stroke={accent} strokeWidth="2" />
              <text x={cx} y={y + 32.5} textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="900">
                H
              </text>
            </>
          ) : (
            <>
              {/* Praça de entrada arborizada */}
              <rect x={x + 14} y={y + h - 32} width={w - 28} height="18" rx="4" fill="#cbd5e1" opacity="0.65" />
              {/* Torre Alta Esquerda com Heliponto */}
              <Building25D
                x={x + 24}
                y={y + 46}
                w={(w - 64) * 0.5}
                h={Math.max(46, h - 74)}
                height={36}
                wallColor="#1e3a5f"
                wallShade="#0f172a"
                roofColor="#334155"
                roofAccent={accent}
                rows={3}
                cols={4}
              />
              <circle cx={x + 24 + (w - 64) * 0.25} cy={y + 32} r="13" fill="#1e293b" stroke={accent} strokeWidth="2" />
              <text
                x={x + 24 + (w - 64) * 0.25}
                y={y + 36.5}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize="11"
                fontWeight="900"
              >
                H
              </text>
              {/* Torre Espelhada Direita */}
              <Building25D
                x={x + 38 + (w - 64) * 0.5}
                y={y + 48}
                w={(w - 64) * 0.48}
                h={Math.max(44, h - 76)}
                height={26}
                wallColor="#334155"
                wallShade="#1e293b"
                roofColor="#475569"
                roofAccent="#38bdf8"
                rows={2}
                cols={4}
              />
              <UrbanTree25D x={x + 18} y={y + h - 18} r={8.5} />
              <UrbanTree25D x={x + w - 18} y={y + h - 18} r={8.5} />
            </>
          )}
        </g>
      )}

      {/* 6. AGÊNCIA BANCÁRIA 2.5D */}
      {kind === 'bank_branch' && (
        <g>
          <Building25D
            x={x + (isCompact ? 18 : 34)}
            y={y + 40}
            w={w - (isCompact ? 36 : 68)}
            h={Math.max(46, h - 64)}
            height={24}
            wallColor="#334155"
            wallShade="#1e293b"
            roofColor="#475569"
            roofAccent={accent}
            rows={2}
            cols={isCompact ? 2 : 4}
          />
          <circle cx={cx} cy={y + 36} r="14" fill="#92400e" stroke={accent} strokeWidth="2.4" />
          <text x={cx} y={y + 41} textAnchor="middle" fill="#fef08a" fontSize="14" fontWeight="900">
            $
          </text>
          <UrbanTree25D x={x + 18} y={y + h - 20} r={8.5} />
          <UrbanTree25D x={x + w - 18} y={y + h - 20} r={8.5} />
        </g>
      )}

      {/* 7. GALERIA COMERCIAL COM TOLDOS COLORIDOS 2.5D */}
      {kind === 'commercial_plaza' && (
        <g>
          {(isCompact ? [0, 1] : [0, 1, 2]).map((i, _, arr) => {
            const gap = 10;
            const slotW = (w - 32 - gap * (arr.length - 1)) / arr.length;
            const sx = x + 16 + i * (slotW + gap);
            const roofColors = ['#cbd5e1', '#e2e8f0', '#dbeafe'];
            const awnings = ['#dc2626', '#2563eb', '#d97706'];
            const hDiff = i === 1 ? 22 : 16;
            return (
              <g key={i}>
                <Building25D
                  x={sx}
                  y={y + 38}
                  w={slotW}
                  h={Math.max(44, h - 66)}
                  height={hDiff}
                  wallColor="#f8fafc"
                  wallShade="#cbd5e1"
                  roofColor={roofColors[(i + variant) % 3]}
                  roofAccent={awnings[(i + variant) % 3]}
                  windowColor="#38bdf8"
                  rows={1}
                  cols={2}
                />
                {/* Toldo frontal da loja */}
                <rect
                  x={sx + 4}
                  y={y + h - 34}
                  width={slotW - 8}
                  height="7"
                  rx="2"
                  fill={awnings[(i + variant) % 3]}
                />
              </g>
            );
          })}
          <UrbanTree25D x={x + 17} y={y + h - 16} r={8} />
          <UrbanTree25D x={x + w - 17} y={y + h - 16} r={8} />
        </g>
      )}

      {/* 8. CONDOMÍNIO RESIDENCIAL 2.5D COM PISCINA E JARDIM */}
      {kind === 'residential_condo' && (
        <g>
          <rect x={x + 10} y={y + 10} width={w - 20} height={h - 20} rx="7" fill="#518b5d" opacity="0.88" />
          {/* Piscina azul no pátio central */}
          <rect x={cx - 22} y={cy - 18} width="44" height="36" rx="8" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="2.5" />
          <line x1={cx - 12} y1={cy - 6} x2={cx + 12} y2={cy - 6} stroke="#ffffff" strokeWidth="1.6" opacity="0.65" />
          {/* 2 Blocos residenciais 2.5D nas laterais */}
          <Building25D
            x={x + 18}
            y={y + 38}
            w={Math.max(44, (w - 94) / 2)}
            h={Math.max(46, h - 64)}
            height={24}
            wallColor="#f1f5f9"
            wallShade="#cbd5e1"
            roofColor="#e2e8f0"
            roofAccent="#0ea5e9"
            rows={2}
            cols={2}
          />
          <Building25D
            x={x + w - 18 - Math.max(44, (w - 94) / 2)}
            y={y + 38}
            w={Math.max(44, (w - 94) / 2)}
            h={Math.max(46, h - 64)}
            height={20}
            wallColor="#fef3c7"
            wallShade="#d6c298"
            roofColor="#e7e5e4"
            roofAccent="#f59e0b"
            rows={2}
            cols={2}
          />
          <UrbanTree25D x={cx} y={y + h - 16} r={8.5} />
        </g>
      )}

      {/* 9. QUARTEIRÃO MISTO 2.5D (PRÉDIOS ASSIMÉTRICOS + PRACINHA) */}
      {kind === 'mixed_midrise' && (
        <g>
          {isCompact ? (
            <>
              <Building25D
                x={x + 18}
                y={y + 38}
                w={w - 36}
                h={h - 62}
                height={24}
                wallColor="#e2e8f0"
                wallShade="#94a3b8"
                roofColor="#cbd5e1"
                roofAccent={variant % 2 === 0 ? '#0ea5e9' : '#f59e0b'}
                rows={2}
                cols={2}
              />
              <UrbanTree25D x={cx} y={y + h - 16} r={8.5} />
            </>
          ) : (
            <>
              <Building25D
                x={x + 20}
                y={y + 42}
                w={(w - 60) * 0.42}
                h={Math.max(44, h - 68)}
                height={28}
                wallColor="#e2e8f0"
                wallShade="#94a3b8"
                roofColor="#cbd5e1"
                roofAccent="#0284c7"
                rows={3}
                cols={3}
              />
              <Building25D
                x={x + 32 + (w - 60) * 0.42}
                y={y + 40}
                w={(w - 60) * 0.34}
                h={Math.max(38, h - 76)}
                height={18}
                wallColor="#fde68a"
                wallShade="#d97706"
                roofColor="#d97706"
                rows={2}
                cols={2}
              />
              {/* Pequena área verde no canto direito */}
              <rect
                x={x + w - 76}
                y={y + 20}
                width="58"
                height={h - 40}
                rx="6"
                fill="#4a8c5c"
              />
              <UrbanTree25D x={x + w - 47} y={y + 48} r={12} tint="#15803d" />
              <UrbanTree25D x={x + w - 47} y={y + h - 30} r={11} tint="#166534" />
            </>
          )}
        </g>
      )}

      {/* 10. PRAÇA & CAFÉ DE ESQUINA 2.5D */}
      {kind === 'corner_cafe_plaza' && (
        <g>
          <rect x={x + 12} y={y + 12} width={w - 24} height={h - 24} rx="7" fill="#518b5d" opacity="0.85" />
          <rect x={x + 22} y={y + 20} width={w - 44} height={h - 40} rx="5" fill="#d8cfc0" opacity="0.88" />
          <Building25D
            x={x + 28}
            y={y + 38}
            w={isCompact ? w - 56 : w * 0.46}
            h={Math.max(42, h - 68)}
            height={18}
            wallColor="#fffbeb"
            wallShade="#d6c7a9"
            roofColor="#b45309"
            roofAccent="#fde047"
            rows={1}
            cols={isCompact ? 2 : 3}
          />
          {!isCompact && (
            <>
              {/* Mesinhas com guarda-sol na praça */}
              <circle cx={x + w - 64} cy={cy - 10} r="10" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
              <circle cx={x + w - 42} cy={cy + 14} r="9" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
              <UrbanTree25D x={x + w - 40} y={y + 36} r={12} tint="#166534" />
            </>
          )}
          <UrbanTree25D x={x + 24} y={y + h - 20} r={9} />
        </g>
      )}

      {/* 11. DATACENTER CIBERNÉTICO 2.5D (INFORMÁTICA) */}
      {kind === 'cyber_datacenter' && (
        <g>
          <Building25D
            x={x + 22}
            y={y + 38}
            w={w - 44}
            h={Math.max(44, h - 62)}
            height={26}
            wallColor="#0f172a"
            wallShade="#020617"
            roofColor="#164e63"
            roofAccent="#22d3ee"
            windowColor="#22d3ee"
            warmWindow="#38bdf8"
            rows={2}
            cols={isCompact ? 2 : 5}
          />
          <circle cx={cx} cy={y + 34} r="12" fill="#083344" stroke="#22d3ee" strokeWidth="2" />
          <circle cx={cx} cy={y + 34} r="5" fill="#67e8f9" />
        </g>
      )}

      {/* 12. AUTOESCOLA / PISTA CTB (TRÂNSITO) */}
      {kind === 'ctb_driving_school' && (
        <g>
          <rect x={x + 12} y={y + 12} width={w - 24} height={h - 24} rx="6" fill="#334155" stroke="#f8fafc" strokeWidth="1.8" />
          <ellipse cx={cx} cy={cy} rx={(w - 72) * 0.45} ry={(h - 58) * 0.42} fill="none" stroke="#facc15" strokeWidth="3" strokeDasharray="10 8" />
          <ellipse cx={cx} cy={cy} rx="22" ry="13" fill="#4a8c5c" stroke="#cbd5e1" strokeWidth="2" />
          <polygon
            points={`${x + 28},${y + 22} ${x + 36},${y + 22} ${x + 41},${y + 27} ${x + 41},${y + 35} ${x + 36},${y + 40} ${x + 28},${y + 40} ${x + 23},${y + 35} ${x + 23},${y + 27}`}
            fill="#dc2626"
            stroke="#ffffff"
            strokeWidth="1.6"
          />
        </g>
      )}
    </g>
  );
};

export default function UrbanCityBlocksSvg({
  urbanLayout,
  clipPathId,
  accent,
  isCyber,
}: UrbanCityBlocksSvgProps) {
  const {
    ringRoadPath,
    gridRoads,
    intersections,
    blocks,
    boulevardTrees,
    ambientCars,
    roadWidth,
  } = urbanLayout;

  // Ruas secundárias mais suaves e estreitas para destacar a Avenida das Fases!
  const secAsphalt = isCyber ? '#101d2e' : '#3d4a5c';
  const secCurb = isCyber ? 'rgba(56, 189, 248, 0.42)' : '#b4c0ce';
  const secDash = isCyber ? '#0ea5e9' : '#94a3b8';

  const ringClipId = `${clipPathId}-ring-clip`;

  return (
    <g clipPath={`url(#${clipPathId})`}>
      <defs>
        <clipPath id={ringClipId}>
          <path d={ringRoadPath} />
        </clipPath>
      </defs>

      {/* PASSO 1: TODAS AS CALÇADAS/GUIAS JUNTAS (FUNDEM SEM CORTAR O ASFALTO!) */}
      <path
        d={ringRoadPath}
        fill="none"
        stroke={secCurb}
        strokeWidth="36"
        strokeLinejoin="round"
      />
      <g clipPath={`url(#${ringClipId})`}>
        {gridRoads.map((d, idx) => (
          <path
            key={`u-curb-${idx}`}
            d={d}
            fill="none"
            stroke={secCurb}
            strokeWidth={roadWidth + 8}
            strokeLinecap="butt"
          />
        ))}
      </g>

      {/* PASSO 2: ASFALTO + FAIXAS DAS RUAS INTERNAS (RECORTADAS EXATAMENTE NO EIXO DA BEIRA-MAR) */}
      <g clipPath={`url(#${ringClipId})`}>
        {gridRoads.map((d, idx) => (
          <path
            key={`u-asph-${idx}`}
            d={d}
            fill="none"
            stroke={secAsphalt}
            strokeWidth={roadWidth}
            strokeLinecap="butt"
          />
        ))}
        {gridRoads.map((d, idx) => (
          <path
            key={`u-dash-${idx}`}
            d={d}
            fill="none"
            stroke={secDash}
            strokeWidth="1.8"
            strokeDasharray="8 14"
            opacity="0.38"
          />
        ))}
      </g>

      {/* PASSO 3: ASFALTO + FAIXA DA BEIRA-MAR POR CIMA (JUNÇÕES EM T 100% CONTÍNUAS!) */}
      <path
        d={ringRoadPath}
        fill="none"
        stroke={secAsphalt}
        strokeWidth="28"
        strokeLinejoin="round"
      />
      <path
        d={ringRoadPath}
        fill="none"
        stroke={secDash}
        strokeWidth="2"
        strokeDasharray="10 14"
        opacity="0.55"
      />

      {/* 3. CRUZAMENTOS (FAIXAS DE PEDESTRES SOMENTE NA ROTA DAS FASES!) */}
      {intersections.map((inter) => {
        const box = inter.isOnRoute ? 40 : roadWidth + 2;
        const half = box / 2;
        const zebraDist = half + 6;
        return (
          <g key={inter.id}>
            <rect
              x={inter.x - half}
              y={inter.y - half}
              width={box}
              height={box}
              rx="4"
              fill={inter.isOnRoute ? (isCyber ? '#0b1320' : '#1e293b') : secAsphalt}
            />
            {inter.isOnRoute && (
              <>
                {inter.hasNorth && (
                  <g>
                    {[-11, -4, 3, 10].map((dx) => (
                      <rect
                        key={dx}
                        x={inter.x + dx - 1.5}
                        y={inter.y - zebraDist - 9}
                        width="3"
                        height="9"
                        rx="1"
                        fill="#f8fafc"
                        opacity="0.72"
                      />
                    ))}
                  </g>
                )}
                {inter.hasSouth && (
                  <g>
                    {[-11, -4, 3, 10].map((dx) => (
                      <rect
                        key={dx}
                        x={inter.x + dx - 1.5}
                        y={inter.y + zebraDist}
                        width="3"
                        height="9"
                        rx="1"
                        fill="#f8fafc"
                        opacity="0.72"
                      />
                    ))}
                  </g>
                )}
                {inter.hasWest && (
                  <g>
                    {[-11, -4, 3, 10].map((dy) => (
                      <rect
                        key={dy}
                        x={inter.x - zebraDist - 9}
                        y={inter.y + dy - 1.5}
                        width="9"
                        height="3"
                        rx="1"
                        fill="#f8fafc"
                        opacity="0.72"
                      />
                    ))}
                  </g>
                )}
                {inter.hasEast && (
                  <g>
                    {[-11, -4, 3, 10].map((dy) => (
                      <rect
                        key={dy}
                        x={inter.x + zebraDist}
                        y={inter.y + dy - 1.5}
                        width="9"
                        height="3"
                        rx="1"
                        fill="#f8fafc"
                        opacity="0.72"
                      />
                    ))}
                  </g>
                )}
              </>
            )}
          </g>
        );
      })}

      {/* 4. CARROS SUTIS CIRCULANDO PELO BAIRRO */}
      {ambientCars.map((car, idx) => (
        <g key={`car-${idx}`} transform={`translate(${car.x}, ${car.y}) rotate(${car.angleDeg})`}>
          <rect x="-8" y="-3.5" width="16" height="9" rx="3" fill="rgba(2,10,24,0.35)" transform="translate(0, 2)" />
          <rect x="-8" y="-4.5" width="16" height="9" rx="3" fill={car.color} stroke="#1e293b" strokeWidth="0.9" />
          <rect x="-3" y="-3.2" width="7" height="6.4" rx="1.5" fill="#38bdf8" opacity="0.85" />
        </g>
      ))}

      {/* 5. QUARTEIRÕES 2.5D VIVOS (ORDENADOS DE CIMA PARA BAIXO PARA PERSPECTIVA PERFEITA) */}
      {[...blocks]
        .sort((a, b) => a.y - b.y)
        .map((block) => (
          <UrbanBlockSvg key={block.id} block={block} accent={accent} isCyber={isCyber} />
        ))}

      {/* 6. ÁRVORES NA ORLA DA AVENIDA BEIRA-MAR */}
      {!isCyber &&
        boulevardTrees.map((t, idx) => (
          <UrbanTree25D
            key={`bt-${idx}`}
            x={t.x}
            y={t.y}
            r={t.r}
            tint={idx % 2 === 0 ? '#166534' : '#15803d'}
          />
        ))}

      {/* 7. SEMÁFOROS 2.5D APENAS NOS CRUZAMENTOS PRINCIPAIS DA ROTA */}
      {intersections
        .filter((i) => i.hasTrafficLight)
        .map((inter) => {
          const sx = inter.x + 26;
          const sy = inter.y - 24;
          return (
            <g key={`${inter.id}-tl`}>
              <circle cx={sx} cy={sy + 2} r="4" fill="rgba(2,10,24,0.4)" />
              <rect x={sx - 1.3} y={sy - 18} width="2.6" height="20" fill="#334155" />
              <rect
                x={sx - 5}
                y={sy - 29}
                width="10"
                height="16"
                rx="2.5"
                fill="#0f172a"
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <circle cx={sx} cy={sy - 25.5} r="1.7" fill="#ef4444" />
              <circle cx={sx} cy={sy - 21} r="1.7" fill="#facc15" />
              <circle cx={sx} cy={sy - 16.5} r="1.7" fill="#22c55e" />
            </g>
          );
        })}
    </g>
  );
}