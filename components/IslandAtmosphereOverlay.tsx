'use client';

import React, { useMemo } from 'react';
import type { IslandThemeConfig } from '../utils/islandThemes';

interface IslandAtmosphereOverlayProps {
  theme: IslandThemeConfig;
  paused?: boolean;
  staticMode?: boolean;
}

const ATMOSPHERE_KEYFRAMES = `
@keyframes rkAtmoCloudDrift {
  0% { transform: translate3d(-28%, 0, 0); }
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
.rk-atmo-paused .rk-atmo-anim {
  animation-play-state: paused !important;
}
@media (prefers-reduced-motion: reduce) {
  .rk-atmo-anim { animation: none !important; }
}
`;

const SNOW_FLAKES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: ((i * 37 + 11) % 96) + 2,
  size: 2.5 + (i % 4) * 1.15,
  duration: 9 + (i % 6) * 2.1,
  delay: -((i * 1.7) % 14),
}));

const SAND_MOTES = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  top: ((i * 29 + 7) % 88) + 6,
  width: 18 + (i % 4) * 16,
  duration: 7.5 + (i % 5) * 1.8,
  delay: -((i * 1.4) % 10),
}));

const CYBER_PULSES = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  left: ((i * 43 + 5) % 92) + 4,
  height: 28 + (i % 4) * 20,
  duration: 6 + (i % 5) * 1.6,
  delay: -((i * 1.3) % 9),
}));

const AMBIENT_MOTES = Array.from({ length: 10 }, (_, i) => ({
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

// Nuvem com gradiente radial suave (sem filter: blur() que pesa na WebView Android)
const SoftCloudSvg: React.FC<{ width: number; tint?: string; gradId: string }> = ({
  width,
  tint = '#e0f2fe',
  gradId,
}) => (
  <svg width={width} height={Math.round(width * 0.34)} viewBox="0 0 300 102" fill="none">
    <defs>
      <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor={tint} stopOpacity="1" />
        <stop offset="65%" stopColor={tint} stopOpacity="0.45" />
        <stop offset="100%" stopColor={tint} stopOpacity="0" />
      </radialGradient>
    </defs>
    <ellipse cx="95" cy="60" rx="84" ry="32" fill={`url(#${gradId})`} />
    <ellipse cx="160" cy="46" rx="94" ry="40" fill={`url(#${gradId})`} />
    <ellipse cx="222" cy="62" rx="76" ry="30" fill={`url(#${gradId})`} />
  </svg>
);

function IslandAtmosphereOverlayInner({
  theme,
  paused = false,
  staticMode = false,
}: IslandAtmosphereOverlayProps) {
  const mode = theme.terrain.surfaceMode;

  const cloudTint = useMemo(() => {
    if (mode === 'desert_sand') return '#fef3c7';
    if (mode === 'stone_citadel') return '#cbd5e1';
    return '#e0f2fe';
  }, [mode]);

  const showClouds = mode !== 'cyber_grid';

  // No APK: atmosfera leve com poucas partículas 100% GPU (sem nuvens grandes e pausada no arraste)
  if (staticMode) {
    return (
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none overflow-hidden select-none z-20 ${
          paused ? 'rk-atmo-paused' : ''
        }`}
        style={{ contain: 'strict' }}
      >
        <style>{ATMOSPHERE_KEYFRAMES}</style>

        {mode === 'nordic_snow' && (
          <>
            <div
              className="absolute -top-10 inset-x-0 h-52 opacity-30"
              style={{
                background:
                  'radial-gradient(ellipse at 32% 18%, rgba(56, 189, 248, 0.34) 0%, rgba(45, 212, 191, 0.14) 38%, transparent 72%)',
              }}
            />
            {SNOW_FLAKES.slice(0, 8).map((f) => (
              <span
                key={f.id}
                className="rk-atmo-anim absolute top-0 rounded-full bg-white"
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

        {mode === 'desert_sand' && (
          <>
            <div
              className="absolute -top-20 -left-16 w-[460px] h-[380px] rounded-full opacity-25"
              style={{
                background:
                  'radial-gradient(circle, rgba(253, 224, 71, 0.45) 0%, rgba(245, 158, 11, 0.14) 45%, transparent 72%)',
              }}
            />
            {SAND_MOTES.slice(0, 6).map((m) => (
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

        {mode === 'cyber_grid' && (
          <>
            <div
              className="absolute inset-0 opacity-[0.06]"
              style={{
                backgroundImage:
                  'linear-gradient(to bottom, rgba(34, 211, 238, 0.4) 1px, transparent 1px)',
                backgroundSize: '100% 36px',
              }}
            />
            {CYBER_PULSES.slice(0, 6).map((p) => (
              <span
                key={p.id}
                className="rk-atmo-anim absolute top-0 w-[2px] rounded-full"
                style={{
                  left: `${p.left}%`,
                  height: `${p.height}px`,
                  background:
                    'linear-gradient(180deg, transparent, rgba(34, 211, 238, 0.72), transparent)',
                  animation: `rkAtmoDataRise ${p.duration}s linear ${p.delay}s infinite`,
                }}
              />
            ))}
          </>
        )}

        {mode !== 'nordic_snow' && mode !== 'desert_sand' && mode !== 'cyber_grid' && (
          <>
            <div
              className="absolute -top-24 -left-24 w-[440px] h-[340px] rounded-full opacity-16"
              style={{
                background: `radial-gradient(circle, ${theme.palette.pathActive} 0%, transparent 68%)`,
              }}
            />
            {AMBIENT_MOTES.slice(0, 6).map((m) => (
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
                  animation: `rkAtmoFloatMote ${m.duration}s ease-in-out ${m.delay}s infinite`,
                }}
              />
            ))}
          </>
        )}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 pointer-events-none overflow-hidden select-none z-20 ${
        paused ? 'rk-atmo-paused' : ''
      }`}
      style={{ contain: 'strict' }}
    >
      <style>{ATMOSPHERE_KEYFRAMES}</style>

      {/* 1. NUVENS TRANSLÚCIDAS EM ALTA ALTITUDE (GRADIENTE NATIVO ZERO-BLUR) */}
      {showClouds && (
        <div className="absolute inset-0">
          {CLOUD_BANDS.map((c) => (
            <div
              key={c.id}
              className="rk-atmo-anim absolute left-0"
              style={{
                top: `${c.top}%`,
                opacity: mode === 'stone_citadel' ? c.opacity * 1.25 : c.opacity,
                animation: `rkAtmoCloudDrift ${c.duration}s linear ${c.delay}s infinite`,
              }}
            >
              <SoftCloudSvg
                width={c.width}
                tint={cloudTint}
                gradId={`rkCloudGrad-${theme.id}-${c.id}`}
              />
            </div>
          ))}
        </div>
      )}

      {/* 2. FIORDE NÓRDICO: AURORA BOREAL SUTIL + FLOCOS DE NEVE */}
      {mode === 'nordic_snow' && (
        <>
          <div
            className="rk-atmo-anim absolute -top-10 inset-x-0 h-52"
            style={{
              background:
                'radial-gradient(ellipse at 32% 18%, rgba(56, 189, 248, 0.34) 0%, rgba(45, 212, 191, 0.14) 38%, transparent 72%)',
              animation: 'rkAtmoAuroraPulse 11s ease-in-out infinite',
            }}
          />
          {SNOW_FLAKES.map((f) => (
            <span
              key={f.id}
              className="rk-atmo-anim absolute top-0 rounded-full bg-white"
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
            className="absolute -top-20 -left-16 w-[460px] h-[380px] rounded-full opacity-25"
            style={{
              background:
                'radial-gradient(circle, rgba(253, 224, 71, 0.45) 0%, rgba(245, 158, 11, 0.14) 45%, transparent 72%)',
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
            className="absolute -top-24 -left-24 w-[440px] h-[340px] rounded-full opacity-18"
            style={{
              background: `radial-gradient(circle, ${theme.palette.pathActive} 0%, transparent 68%)`,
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