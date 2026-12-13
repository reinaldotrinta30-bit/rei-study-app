'use client';

import React, { useMemo } from 'react';
import type { IslandThemeConfig } from '../utils/islandThemes';

interface IslandAtmosphereOverlayProps {
  theme: IslandThemeConfig;
}

const ATMOSPHERE_KEYFRAMES = `
@keyframes rkAtmoCloudDrift {
  0% { transform: translate3d(-26%, 0, 0); }
  100% { transform: translate3d(122%, 0, 0); }
}
@keyframes rkAtmoSnowFall {
  0% { transform: translate3d(0, -10vh, 0); opacity: 0; }
  12% { opacity: 0.82; }
  88% { opacity: 0.72; }
  100% { transform: translate3d(34px, 110vh, 0); opacity: 0; }
}
@keyframes rkAtmoSandDrift {
  0% { transform: translate3d(-8vw, 12px, 0); opacity: 0; }
  18% { opacity: 0.65; }
  82% { opacity: 0.52; }
  100% { transform: translate3d(108vw, -22px, 0); opacity: 0; }
}
@keyframes rkAtmoDataRise {
  0% { transform: translate3d(0, 106vh, 0); opacity: 0; }
  18% { opacity: 0.7; }
  82% { opacity: 0.55; }
  100% { transform: translate3d(0, -14vh, 0); opacity: 0; }
}
@keyframes rkAtmoFloatMote {
  0%, 100% { transform: translate3d(0, 0, 0) scale(0.85); opacity: 0.14; }
  50% { transform: translate3d(16px, -22px, 0) scale(1.15); opacity: 0.52; }
}
@keyframes rkAtmoAuroraPulse {
  0%, 100% { opacity: 0.22; transform: translate3d(-2%, 0, 0) scaleX(1); }
  50% { opacity: 0.42; transform: translate3d(2%, 0, 0) scaleX(1.06); }
}
@media (prefers-reduced-motion: reduce) {
  .rk-atmo-anim { animation: none !important; }
}
`;

// Partículas determinísticas (sem Math.random para evitar qualquer alerta de hidratação SSR no Next.js)
const SNOW_FLAKES = Array.from({ length: 24 }, (_, i) => ({
  id: i,
  left: ((i * 37 + 11) % 96) + 2,
  size: 2.5 + (i % 4) * 1.15,
  duration: 9 + (i % 6) * 2.1,
  delay: -((i * 1.7) % 14),
}));

const SAND_MOTES = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  top: ((i * 29 + 7) % 88) + 6,
  width: 18 + (i % 4) * 16,
  duration: 7.5 + (i % 5) * 1.8,
  delay: -((i * 1.4) % 10),
}));

const CYBER_PULSES = Array.from({ length: 14 }, (_, i) => ({
  id: i,
  left: ((i * 43 + 5) % 92) + 4,
  height: 28 + (i % 4) * 20,
  duration: 6 + (i % 5) * 1.6,
  delay: -((i * 1.3) % 9),
}));

const AMBIENT_MOTES = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  left: ((i * 53 + 9) % 90) + 5,
  top: ((i * 41 + 13) % 82) + 9,
  size: 3 + (i % 3) * 1.4,
  duration: 6 + (i % 4) * 2,
  delay: -((i * 1.1) % 7),
}));

const CLOUD_BANDS = [
  { id: 0, top: 8, width: 320, opacity: 0.085, duration: 64, delay: -12 },
  { id: 1, top: 34, width: 410, opacity: 0.065, duration: 82, delay: -44 },
  { id: 2, top: 68, width: 290, opacity: 0.075, duration: 72, delay: -28 },
];

const SoftCloudSvg: React.FC<{ width: number; tint?: string }> = ({
  width,
  tint = '#e0f2fe',
}) => (
  <svg width={width} height={Math.round(width * 0.34)} viewBox="0 0 300 102" fill="none">
    <ellipse cx="95" cy="60" rx="72" ry="26" fill={tint} />
    <ellipse cx="160" cy="46" rx="82" ry="34" fill={tint} />
    <ellipse cx="222" cy="62" rx="64" ry="24" fill={tint} />
  </svg>
);

function IslandAtmosphereOverlayInner({ theme }: IslandAtmosphereOverlayProps) {
  const mode = theme.terrain.surfaceMode;

  const cloudTint = useMemo(() => {
    if (mode === 'desert_sand') return '#fef3c7';
    if (mode === 'stone_citadel') return '#cbd5e1';
    return '#e0f2fe';
  }, [mode]);

  const showClouds = mode !== 'cyber_grid';

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none overflow-hidden select-none z-20"
    >
      <style>{ATMOSPHERE_KEYFRAMES}</style>

      {/* 1. NUVENS TRANSLÚCIDAS EM ALTA ALTITUDE (EXCETO NÚCLEO CIBERNÉTICO) */}
      {showClouds && (
        <div className="absolute inset-0">
          {CLOUD_BANDS.map((c) => (
            <div
              key={c.id}
              className="rk-atmo-anim absolute left-0 will-change-transform"
              style={{
                top: `${c.top}%`,
                opacity: mode === 'stone_citadel' ? c.opacity * 1.25 : c.opacity,
                animation: `rkAtmoCloudDrift ${c.duration}s linear ${c.delay}s infinite`,
                filter: 'blur(6px)',
              }}
            >
              <SoftCloudSvg width={c.width} tint={cloudTint} />
            </div>
          ))}
        </div>
      )}

      {/* 2. FIORDE NÓRDICO: AURORA BOREAL SUTIL + FLOCOS DE NEVE */}
      {mode === 'nordic_snow' && (
        <>
          <div
            className="rk-atmo-anim absolute -top-12 inset-x-0 h-44"
            style={{
              background:
                'radial-gradient(ellipse at 32% 20%, rgba(56, 189, 248, 0.32) 0%, rgba(45, 212, 191, 0.14) 42%, transparent 72%)',
              filter: 'blur(18px)',
              animation: 'rkAtmoAuroraPulse 11s ease-in-out infinite',
            }}
          />
          {SNOW_FLAKES.map((f) => (
            <span
              key={f.id}
              className="rk-atmo-anim absolute top-0 rounded-full bg-white shadow-[0_0_6px_rgba(224,242,254,0.85)]"
              style={{
                left: `${f.left}%`,
                width: `${f.size}px`,
                height: `${f.size}px`,
                animation: `rkAtmoSnowFall ${f.duration}s linear ${f.delay}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* 3. OÁSIS DOURADO / DESERTO: RAIOS SOLARES + BRISA DOURADA */}
      {mode === 'desert_sand' && (
        <>
          <div
            className="absolute -top-20 -left-16 w-[440px] h-[360px] rounded-full opacity-25"
            style={{
              background:
                'radial-gradient(circle, rgba(253, 224, 71, 0.45) 0%, rgba(245, 158, 11, 0.14) 48%, transparent 74%)',
              filter: 'blur(20px)',
            }}
          />
          {SAND_MOTES.map((m) => (
            <span
              key={m.id}
              className="rk-atmo-anim absolute left-0 h-[1.5px] rounded-full"
              style={{
                top: `${m.top}%`,
                width: `${m.width}px`,
                background:
                  'linear-gradient(90deg, transparent, rgba(254, 243, 199, 0.65), transparent)',
                animation: `rkAtmoSandDrift ${m.duration}s linear ${m.delay}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* 4. INFORMÁTICA: PULSOS DE DADOS VERTICAIS SUTIS */}
      {mode === 'cyber_grid' && (
        <>
          <div
            className="absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'linear-gradient(to bottom, rgba(34, 211, 238, 0.4) 1px, transparent 1px)',
              backgroundSize: '100% 36px',
            }}
          />
          {CYBER_PULSES.map((p) => (
            <span
              key={p.id}
              className="rk-atmo-anim absolute top-0 w-[2px] rounded-full"
              style={{
                left: `${p.left}%`,
                height: `${p.height}px`,
                background:
                  'linear-gradient(180deg, transparent, rgba(34, 211, 238, 0.72), transparent)',
                boxShadow: '0 0 8px rgba(34, 211, 238, 0.45)',
                animation: `rkAtmoDataRise ${p.duration}s linear ${p.delay}s infinite`,
              }}
            />
          ))}
        </>
      )}

      {/* 5. PARTÍCULAS SUTIS DE LUZ SOLAR NOS DEMAIS BIOMAS */}
      {mode !== 'nordic_snow' && mode !== 'desert_sand' && mode !== 'cyber_grid' && (
        <>
          <div
            className="absolute -top-24 -left-24 w-[420px] h-[320px] rounded-full opacity-18"
            style={{
              background: `radial-gradient(circle, ${theme.palette.pathActive} 0%, transparent 70%)`,
              filter: 'blur(26px)',
            }}
          />
          {AMBIENT_MOTES.map((m) => (
            <span
              key={m.id}
              className="rk-atmo-anim absolute rounded-full"
              style={{
                left: `${m.left}%`,
                top: `${m.top}%`,
                width: `${m.size}px`,
                height: `${m.size}px`,
                backgroundColor:
                  mode === 'urban_city' ? '#fef08a' : theme.palette.pathActive,
                boxShadow: `0 0 8px ${theme.palette.primary}`,
                animation: `rkAtmoFloatMote ${m.duration}s ease-in-out ${m.delay}s infinite`,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}

const IslandAtmosphereOverlay = React.memo(IslandAtmosphereOverlayInner);
export default IslandAtmosphereOverlay;