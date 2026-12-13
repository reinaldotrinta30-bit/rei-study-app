'use client';

import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  useCallback,
} from 'react';
import {
  Crown,
  Star,
  Trophy,
  Compass,
  ChevronRight,
  Map as MapIcon,
  ZoomIn,
  ZoomOut,
  Move,
} from 'lucide-react';
import { ComputedWorld, BiomeMeta } from '../utils/gamificationEngine';
import { detectIslandTheme, getIslandThemeById } from '../utils/islandThemes';
import { MiniIslandSilhouetteSvg } from './NeighborIslandsLayer';
import type { MapThemeBackdrop } from '../utils/systemThemes';

interface GamifiedArchipelagoMapProps {
  worlds: ComputedWorld[];
  trackBiome: BiomeMeta;
  trackName?: string;
  themeBackdrop?: MapThemeBackdrop | null;
  onSelectWorld: (disciplineId: string) => void;
}

interface PointerPos {
  x: number;
  y: number;
}

interface DragState {
  x: number;
  y: number;
  camX: number;
  camY: number;
}

interface PinchState {
  dist: number;
  scale: number;
  midX: number;
  midY: number;
  camX: number;
  camY: number;
}

const MIN_SCALE = 0.36;
const MAX_SCALE = 1.45;

/**
 * Ilha Central da Trilha (Hub Náutico Monumental no centro do arquipélago)
 */
const CentralTrackHubSvg: React.FC<{
  primary: string;
  secondary: string;
  accentFoam: string;
}> = ({ primary, secondary, accentFoam }) => (
  <svg
    width="340"
    height="226"
    viewBox="0 0 340 226"
    fill="none"
  >
    {/* Aura náutica + anel de bússola no oceano */}
    <ellipse cx="170" cy="122" rx="156" ry="90" fill={primary} opacity="0.14" />
    <ellipse
      cx="170"
      cy="120"
      rx="144"
      ry="80"
      fill="none"
      stroke={accentFoam}
      strokeWidth="1.6"
      strokeDasharray="6 10"
      opacity="0.38"
    />
    <ellipse
      cx="170"
      cy="120"
      rx="126"
      ry="68"
      fill="none"
      stroke="#fbbf24"
      strokeWidth="2"
      strokeDasharray="14 10"
      opacity="0.55"
    />

    {/* Sombra projetada e paredão 2.5D da ilha central */}
    <path
      d="M 56 118 C 60 68, 114 48, 170 48 C 226 48, 280 68, 284 118 C 280 166, 224 184, 170 184 C 116 184, 60 166, 56 118 Z"
      fill="rgba(2, 8, 22, 0.58)"
      transform="translate(0, 18)"
    />
    <path
      d="M 56 118 C 60 68, 114 48, 170 48 C 226 48, 280 68, 284 118 C 280 166, 224 184, 170 184 C 116 184, 60 166, 56 118 Z"
      fill="#334155"
      transform="translate(0, 10)"
    />
    <path
      d="M 56 118 C 60 68, 114 48, 170 48 C 226 48, 280 68, 284 118 C 280 166, 224 184, 170 184 C 116 184, 60 166, 56 118 Z"
      fill="#e7d9bc"
      transform="translate(0, 4)"
    />

    {/* Platô base verde/pedra nobre */}
    <path
      d="M 62 116 C 66 72, 118 54, 170 54 C 222 54, 274 72, 278 116 C 274 160, 222 178, 170 178 C 118 178, 66 160, 62 116 Z"
      fill="#1e3a52"
      stroke="rgba(255,255,255,0.22)"
      strokeWidth="2"
    />

    {/* Terraço central de mármore / cidadela */}
    <ellipse cx="170" cy="112" rx="84" ry="44" fill="#334155" transform="translate(0, 7)" />
    <ellipse
      cx="170"
      cy="110"
      rx="84"
      ry="44"
      fill="#cbd5e1"
      stroke="#fbbf24"
      strokeWidth="2.2"
    />
    <ellipse cx="170" cy="110" rx="68" ry="34" fill="#0f172a" opacity="0.16" />

    {/* Estrela da Rosa dos Ventos gravada no pátio */}
    <path d="M 170 80 L 177 104 L 204 110 L 177 116 L 170 140 L 163 116 L 136 110 L 163 104 Z" fill="#f8fafc" opacity="0.82" />

    {/* Monumento Farol / Torre Central da Trilha */}
    <ellipse cx="170" cy="114" rx="34" ry="13" fill="rgba(2, 10, 24, 0.36)" />
    <rect x="144" y="96" width="52" height="16" rx="4" fill="#f1f5f9" stroke="#64748b" strokeWidth="1.4" />
    <path d="M 152 96 L 158 50 H 182 L 188 96 Z" fill={secondary} stroke="#e2e8f0" strokeWidth="1.5" />
    <path d="M 170 50 H 182 L 188 96 H 170 Z" fill="#0f172a" opacity="0.26" />
    <rect x="150" y="44" width="40" height="8" rx="3" fill="#f8fafc" stroke="#64748b" strokeWidth="1.2" />
    {/* Cúpula luminosa no topo */}
    <circle cx="170" cy="34" r="18" fill={primary} opacity="0.32" />
    <path d="M 156 44 C 156 26, 184 26, 184 44 Z" fill={primary} stroke="#fef08a" strokeWidth="1.8" />
    <polygon points="170,12 177,26 170,38 163,26" fill="#fde047" stroke="#fffbeb" strokeWidth="1.4" />

    {/* Pequenos píeres radiais nos 4 pontos cardeais da ilha central */}
    <rect x="165" y="168" width="10" height="18" rx="2.5" fill="#b45309" stroke="#451a03" strokeWidth="1.2" />
    <rect x="165" y="38" width="10" height="16" rx="2.5" fill="#b45309" stroke="#451a03" strokeWidth="1.2" />
    <rect x="44" y="112" width="18" height="10" rx="2.5" fill="#b45309" stroke="#451a03" strokeWidth="1.2" />
    <rect x="278" y="112" width="18" height="10" rx="2.5" fill="#b45309" stroke="#451a03" strokeWidth="1.2" />

    {/* Vegetação nobre lateral */}
    <circle cx="96" cy="116" r="11" fill="#15803d" />
    <circle cx="108" cy="126" r="8" fill="#166534" />
    <circle cx="244" cy="116" r="11" fill="#15803d" />
    <circle cx="232" cy="126" r="8" fill="#166534" />
  </svg>
);

export default function GamifiedArchipelagoMap({
 worlds,
 trackBiome,
 trackName,
 onSelectWorld,
 themeBackdrop = null,
}: GamifiedArchipelagoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackTheme = useMemo(
    () =>
      getIslandThemeById(trackBiome.themeId) ||
      detectIslandTheme(trackName || trackBiome.label),
    [trackBiome.themeId, trackName, trackBiome.label]
  );

  // Calcula layout radial equilibrado com a Ilha Central da Trilha no meio
  const constellation = useMemo(() => {
    const count = worlds.length;
    if (count === 0) {
      return {
        mapWidth: 1200,
        mapHeight: 820,
        centerX: 600,
        centerY: 410,
        ringGuides: [] as Array<{ rx: number; ry: number }>,
        islands: [] as Array<{
          world: ComputedWorld;
          idx: number;
          x: number;
          y: number;
          angle: number;
          hubAnchorX: number;
          hubAnchorY: number;
          islandAnchorX: number;
          islandAnchorY: number;
          theme: ReturnType<typeof detectIslandTheme>;
        }>,
      };
    }

    const rawPlacements: Array<{
      world: ComputedWorld;
      idx: number;
      dx: number;
      dy: number;
      angle: number;
    }> = [];
    const ringGuides: Array<{ rx: number; ry: number }> = [];

    if (count <= 8) {
      // 1 anel radial espaçoso e proporcional à quantidade de disciplinas
      const rx =
        count <= 2
          ? 470
          : count <= 4
          ? 500
          : count <= 5
          ? 590
          : count <= 6
          ? 620
          : 710;
      const ry =
        count <= 2
          ? 280
          : count <= 4
          ? 370
          : count <= 5
          ? 435
          : count <= 6
          ? 470
          : 545;

      ringGuides.push({ rx, ry });

      const startAngle =
        count === 1
          ? 0
          : count === 2
          ? Math.PI
          : count === 4
          ? -Math.PI * 0.75
          : -Math.PI / 2;

      for (let i = 0; i < count; i++) {
        const angle = startAngle + (i / count) * Math.PI * 2;
        rawPlacements.push({
          world: worlds[i],
          idx: i,
          dx: Math.cos(angle) * rx,
          dy: Math.sin(angle) * ry,
          angle,
        });
      }
    } else {
      // 2 anéis concêntricos alternados quando a trilha tiver 9+ disciplinas
      const innerCount = 6;
      const outerCount = count - innerCount;
      const rx1 = 600;
      const ry1 = 450;
      const rx2 = 1040;
      const ry2 = 770;
      ringGuides.push({ rx: rx1, ry: ry1 }, { rx: rx2, ry: ry2 });

      for (let i = 0; i < innerCount; i++) {
        const angle = -Math.PI / 2 + (i / innerCount) * Math.PI * 2;
        rawPlacements.push({
          world: worlds[i],
          idx: i,
          dx: Math.cos(angle) * rx1,
          dy: Math.sin(angle) * ry1,
          angle,
        });
      }
      for (let j = 0; j < outerCount; j++) {
        const angle = -Math.PI / 2 + ((j + 0.5) / outerCount) * Math.PI * 2;
        rawPlacements.push({
          world: worlds[innerCount + j],
          idx: innerCount + j,
          dx: Math.cos(angle) * rx2,
          dy: Math.sin(angle) * ry2,
          angle,
        });
      }
    }

    const maxAbsX = Math.max(460, ...rawPlacements.map((p) => Math.abs(p.dx)));
    const maxAbsY = Math.max(320, ...rawPlacements.map((p) => Math.abs(p.dy)));

    const padX = 300;
    const padY = 270;
    const mapWidth = Math.round((maxAbsX + padX) * 2);
    const mapHeight = Math.round((maxAbsY + padY) * 2);
    const centerX = Math.round(mapWidth / 2);
    const centerY = Math.round(mapHeight / 2);

    const islands = rawPlacements.map((p) => {
      const x = Math.round(centerX + p.dx);
      const y = Math.round(centerY + p.dy);
      const theme =
        getIslandThemeById(p.world.biome.themeId) ||
        detectIslandTheme(p.world.name, p.idx);

      const hubAnchorX = Math.round(centerX + Math.cos(p.angle) * 142);
      const hubAnchorY = Math.round(centerY + Math.sin(p.angle) * 86);
      const islandAnchorX = Math.round(x - Math.cos(p.angle) * 126);
      const islandAnchorY = Math.round(y - Math.sin(p.angle) * 76);

      return {
        world: p.world,
        idx: p.idx,
        x,
        y,
        angle: p.angle,
        hubAnchorX,
        hubAnchorY,
        islandAnchorX,
        islandAnchorY,
        theme,
      };
    });

    return { mapWidth, mapHeight, centerX, centerY, ringGuides, islands };
  }, [worlds]);

  const totalStagesAll = useMemo(
    () => worlds.reduce((s, w) => s + w.totalStages, 0),
    [worlds]
  );
  const completedStagesAll = useMemo(
    () => worlds.reduce((s, w) => s + w.completedStages, 0),
    [worlds]
  );
  const overallPercent =
    totalStagesAll > 0 ? Math.round((completedStagesAll / totalStagesAll) * 100) : 0;

  const [cam, setCam] = useState({ x: 0, y: 0, scale: 0.85 });
  const [isReady, setIsReady] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [enteringWorld, setEnteringWorld] = useState<{ id: string; name: string } | null>(
    null
  );

  const [isLowOverheadDevice, setIsLowOverheadDevice] = useState(false);

  const worldLayerRef = useRef<HTMLDivElement | null>(null);
  const camRef = useRef(cam);
  const rafCamRef = useRef<number | null>(null);
  const wheelSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pointersRef = useRef(new Map<number, PointerPos>());
  const dragStartRef = useRef<DragState | null>(null);
  const pinchStartRef = useRef<PinchState | null>(null);
  const didDragRef = useRef(false);
  const enterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useLayoutEffect(() => {
    const isNative = Boolean(
      typeof window !== 'undefined' &&
        (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
          .Capacitor?.isNativePlatform?.()
    );
    const isTouchMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 1024);
    setIsLowOverheadDevice(isNative || isTouchMobile);
  }, []);

  const writeTransformNow = useCallback((c: { x: number; y: number; scale: number }) => {
    const el = worldLayerRef.current;
    if (!el) return;
    el.style.transform = `translate(${Math.round(c.x)}px, ${Math.round(c.y)}px) scale(${
      Math.round(c.scale * 1000) / 1000
    })`;
  }, []);

  const applyLiveTransform = useCallback(
    (next: { x: number; y: number; scale: number }) => {
      camRef.current = next;
      if (rafCamRef.current !== null) return;
      rafCamRef.current = requestAnimationFrame(() => {
        rafCamRef.current = null;
        writeTransformNow(camRef.current);
      });
    },
    [writeTransformNow]
  );

  useLayoutEffect(() => {
    writeTransformNow(cam);
  }, [cam, writeTransformNow]);

  useEffect(() => {
    return () => {
      if (enterTimerRef.current) clearTimeout(enterTimerRef.current);
      if (rafCamRef.current !== null) cancelAnimationFrame(rafCamRef.current);
      if (wheelSyncTimerRef.current) clearTimeout(wheelSyncTimerRef.current);
    };
  }, []);

  const centerOnArchipelago = useCallback(
    (animate = false) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) return;

      const fitScale = Math.max(
        MIN_SCALE,
        Math.min(
          0.95,
          Math.min(
            (rect.width - 44) / constellation.mapWidth,
            (rect.height - 44) / constellation.mapHeight
          )
        )
      );

      const nextCam = {
        scale: fitScale,
        x: Math.round((rect.width - constellation.mapWidth * fitScale) / 2),
        y: Math.round((rect.height - constellation.mapHeight * fitScale) / 2),
      };
      camRef.current = nextCam;
      if (worldLayerRef.current) {
        worldLayerRef.current.style.transition = animate
          ? 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)'
          : 'none';
      }
      writeTransformNow(nextCam);
      setIsAnimating(animate);
      setCam(nextCam);
      setIsReady(true);
    },
    [constellation.mapWidth, constellation.mapHeight, writeTransformNow]
  );

  useLayoutEffect(() => {
    centerOnArchipelago(false);
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!didDragRef.current) centerOnArchipelago(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [centerOnArchipelago]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      if (worldLayerRef.current) {
        worldLayerRef.current.style.transition = 'none';
      }
      setIsAnimating(false);
      const prev = camRef.current;
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      applyLiveTransform({
        scale: nextScale,
        x: mx - (mx - prev.x) * ratio,
        y: my - (my - prev.y) * ratio,
      });
      if (wheelSyncTimerRef.current) clearTimeout(wheelSyncTimerRef.current);
      wheelSyncTimerRef.current = setTimeout(() => {
        setCam({ ...camRef.current });
      }, 95);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyLiveTransform]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-map-control="true"]')) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (worldLayerRef.current) {
        worldLayerRef.current.style.transition = 'none';
      }
    setIsAnimating(false);

    const cur = camRef.current;
    if (pointersRef.current.size === 1) {
      didDragRef.current = false;
      dragStartRef.current = { x: e.clientX, y: e.clientY, camX: cur.x, camY: cur.y };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const rect = containerRef.current?.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - (rect?.left || 0);
      const midY = (pts[0].y + pts[1].y) / 2 - (rect?.top || 0);
      pinchStartRef.current = {
        dist,
        scale: cur.scale,
        midX,
        midY,
        camX: cur.x,
        camY: cur.y,
      };
      dragStartRef.current = null;
      didDragRef.current = true;
      setIsDragging(true);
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
      applyLiveTransform({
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
        setIsDragging(true);
      }
      if (didDragRef.current) {
        applyLiveTransform({
          scale: camRef.current.scale,
          x: dragStartRef.current.camX + dx,
          y: dragStartRef.current.camY + dy,
        });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      const cur = camRef.current;
      dragStartRef.current = { x: remaining.x, y: remaining.y, camX: cur.x, camY: cur.y };
      pinchStartRef.current = null;
      return;
    }
    if (pointersRef.current.size === 0) {
      if (rafCamRef.current !== null) {
        cancelAnimationFrame(rafCamRef.current);
        rafCamRef.current = null;
      }
      setIsDragging(false);
      dragStartRef.current = null;
      pinchStartRef.current = null;
      if (didDragRef.current) {
        setCam({
          scale: Math.round(camRef.current.scale * 1000) / 1000,
          x: Math.round(camRef.current.x),
          y: Math.round(camRef.current.y),
        });
      }
    }
  };

  const handleZoomStep = (delta: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    if (worldLayerRef.current) {
      worldLayerRef.current.style.transition =
        'transform 0.36s cubic-bezier(0.22, 1, 0.36, 1)';
    }
    setIsAnimating(true);
    const prev = camRef.current;
    const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale + delta));
    const ratio = nextScale / prev.scale;
    const nextCam = {
      scale: nextScale,
      x: Math.round(cx - (cx - prev.x) * ratio),
      y: Math.round(cy - (cy - prev.y) * ratio),
    };
    camRef.current = nextCam;
    setCam(nextCam);
  };

  // Zoom suave direto na ilha clicada antes de entrar no mapa dela
  const handleEnterIsland = (world: ComputedWorld, ix: number, iy: number) => {
    if (enteringWorld) return;
    const el = containerRef.current;
    setEnteringWorld({ id: world.disciplineId, name: world.name });

    if (el) {
      const rect = el.getBoundingClientRect();
      const targetScale = Math.min(MAX_SCALE, Math.max(1.25, camRef.current.scale * 1.5));
      const nextCam = {
        scale: targetScale,
        x: Math.round(rect.width / 2 - ix * targetScale),
        y: Math.round(rect.height / 2 - iy * targetScale),
      };
      camRef.current = nextCam;
      if (worldLayerRef.current) {
        worldLayerRef.current.style.transition =
          'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease-out';
      }
      setIsAnimating(true);
      setCam(nextCam);
    }

    enterTimerRef.current = setTimeout(() => {
      onSelectWorld(world.disciplineId);
    }, 340);
  };

  if (worlds.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400">
        <MapIcon size={42} className="opacity-40 mb-3" />
        <h3 className="text-base font-black text-white">Nenhuma ilha disponível</h3>
        <p className="text-xs max-w-sm mt-1">
          Crie disciplinas com questões ou flashcards nesta trilha para gerar as ilhas do mapa.
        </p>
      </div>
    );
  }

  const hubTitle = (trackName || trackBiome.label).trim();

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
      style={{
        background: themeBackdrop
          ? themeBackdrop.background
          : `radial-gradient(ellipse at 50% 44%, ${trackTheme.palette.oceanShallow} 0%, ${trackTheme.palette.oceanDeep} 58%, #041020 100%)`,
      }}
    >
      <style>{`
        .rk-arch-static-fx .rk-ocean-wave,
        .rk-arch-static-fx .rk-map-path-flow {
          animation: none !important;
        }
        .rk-arch-interacting .rk-ocean-wave,
        .rk-arch-interacting .rk-map-path-flow,
        .rk-arch-interacting .rk-map-float {
          animation-play-state: paused !important;
        }
      `}</style>

      <div
        ref={worldLayerRef}
        className={`absolute top-0 left-0 origin-top-left ${
          isLowOverheadDevice ? 'rk-arch-static-fx' : ''
        } ${isDragging ? 'rk-arch-interacting' : ''}`}
        style={{
          width: `${constellation.mapWidth}px`,
          height: `${constellation.mapHeight}px`,
          visibility: isReady ? 'visible' : 'hidden',
          opacity: enteringWorld ? 0.35 : undefined,
        }}
      >
        {/* CAMADA 1: CARTA NÁUTICA, ONDAS SUAVES E ROTAS RADIAIS SAINDO DA ILHA CENTRAL */}
        <svg
          width={constellation.mapWidth}
          height={constellation.mapHeight}
          viewBox={`0 0 ${constellation.mapWidth} ${constellation.mapHeight}`}
          className="absolute inset-0 pointer-events-none"
        >
          <defs>
            <radialGradient id="rkArchOceanSun" cx="50%" cy="46%" r="52%">
              <stop offset="0%" stopColor={trackTheme.palette.primary} stopOpacity="0.16" />
              <stop offset="65%" stopColor="#38bdf8" stopOpacity="0.04" />
              <stop offset="100%" stopColor="#041020" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Brilho oceânico central */}
          <ellipse
            cx={constellation.centerX}
            cy={constellation.centerY}
            rx={constellation.mapWidth * 0.46}
            ry={constellation.mapHeight * 0.46}
            fill="url(#rkArchOceanSun)"
          />

          {/* Anéis orbitais sutis de carta náutica */}
          {constellation.ringGuides.map((rg, idx) => (
            <ellipse
              key={`ring-${idx}`}
              cx={constellation.centerX}
              cy={constellation.centerY}
              rx={rg.rx}
              ry={rg.ry}
              fill="none"
              stroke={themeBackdrop ? themeBackdrop.ringColor : 'rgba(186, 230, 253, 0.09)'}
              strokeWidth="2"
              strokeDasharray="6 14"
            />
          ))}

          {/* Linhas sutis de latitude/longitude da bússola central */}
<line
 x1={constellation.centerX - constellation.mapWidth * 0.42}
 y1={constellation.centerY}
 x2={constellation.centerX + constellation.mapWidth * 0.42}
 y2={constellation.centerY}
 stroke={themeBackdrop ? themeBackdrop.ringColor : 'rgba(186, 230, 253, 0.06)'}
 strokeWidth="1.5"
/>
<line
 x1={constellation.centerX}
 y1={constellation.centerY - constellation.mapHeight * 0.42}
 x2={constellation.centerX}
 y2={constellation.centerY + constellation.mapHeight * 0.42}
 stroke={themeBackdrop ? themeBackdrop.ringColor : 'rgba(186, 230, 253, 0.06)'}
 strokeWidth="1.5"
/>

          {/* Ondas animadas no oceano */}
          <g opacity={themeBackdrop?.isLightBackdrop ? '0.48' : '0.22'}>
            {Array.from({ length: 16 }).map((_, i) => {
              const wx = 100 + ((i * 293) % Math.max(400, constellation.mapWidth - 220));
              const wy = 90 + ((i * 199) % Math.max(300, constellation.mapHeight - 180));
              return (
                <path
                  key={`wave-${i}`}
                  d={`M ${wx} ${wy} Q ${wx + 18} ${wy - 5}, ${wx + 36} ${wy} T ${wx + 72} ${wy}`}
                  fill="none"
                  stroke={themeBackdrop ? themeBackdrop.waveColor : '#bae6fd'}
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="rk-ocean-wave"
                  style={{ animationDelay: `${(i % 6) * 0.6}s` }}
                />
              );
            })}
          </g>

          {/* Rotas marítimas radiais: Ilha Central da Trilha -> Cada Ilha de Disciplina */}
          {constellation.islands.map((item) => {
            const isDone =
              item.world.totalStages > 0 &&
              item.world.completedStages === item.world.totalStages;
            const isSpec = item.world.isWorldSpecialist;
            const isActiveTarget = enteringWorld?.id === item.world.disciplineId;

            const midX = (item.hubAnchorX + item.islandAnchorX) / 2;
            const midY = (item.hubAnchorY + item.islandAnchorY) / 2;
            // Curva orgânica suave perpendicular ao raio
            const bendSign = item.idx % 2 === 0 ? 1 : -1;
            const ctrlX = midX - (item.islandAnchorY - item.hubAnchorY) * 0.11 * bendSign;
            const ctrlY = midY + (item.islandAnchorX - item.hubAnchorX) * 0.11 * bendSign;

            const pathD = `M ${item.hubAnchorX} ${item.hubAnchorY} Q ${ctrlX} ${ctrlY}, ${item.islandAnchorX} ${item.islandAnchorY}`;

            const strokeColor = isActiveTarget
              ? '#38bdf8'
              : isSpec
              ? '#fbbf24'
              : isDone
              ? '#34d399'
              : 'rgba(186, 230, 253, 0.36)';

            return (
              <g key={`hub-route-${item.world.disciplineId}`}>
                {/* Sombra da rota marítima */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={themeBackdrop?.isLightBackdrop ? 'rgba(15, 23, 42, 0.14)' : 'rgba(2, 8, 22, 0.45)'}
                  strokeWidth="9"
                  strokeLinecap="round"
                  transform="translate(0, 4)"
                />
                {/* Linha tracejada náutica animada */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isActiveTarget ? 5 : 3.5}
                  strokeDasharray="11 13"
                  strokeLinecap="round"
                  className="rk-map-path-flow"
                />
                {/* Pontos de atracação no Hub e na Ilha */}
                <circle cx={item.hubAnchorX} cy={item.hubAnchorY} r="5.5" fill={strokeColor} />
                <circle
                  cx={item.islandAnchorX}
                  cy={item.islandAnchorY}
                  r="5.5"
                  fill={item.theme.palette.primary}
                  stroke="#081526"
                  strokeWidth="2"
                />
              </g>
            );
          })}
        </svg>

        {/* CAMADA 2: ILHA CENTRAL DA TRILHA (HUB PRINCIPAL) */}
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center pointer-events-none"
          style={{ left: `${constellation.centerX}px`, top: `${constellation.centerY}px` }}
        >
          <CentralTrackHubSvg
            primary={trackTheme.palette.primary}
            secondary={trackTheme.palette.secondary}
            accentFoam={trackTheme.palette.oceanFoam}
          />

          {/* Placa nobre da Trilha ancorada na base da Ilha Central */}
          <div className="-mt-8 px-5 py-2.5 rounded-2xl bg-[#071324]/95 border border-amber-300/40 shadow-[0_14px_30px_rgba(0,0,0,0.62)] text-center min-w-[230px] max-w-[310px]">
            <span className="inline-flex items-center gap-1.5 text-[9.5px] font-black uppercase tracking-[0.18em] text-amber-300">
              <Compass size={11} /> Arquipélago da Trilha
            </span>
            <h2 className="text-lg font-black text-white tracking-tight leading-tight truncate mt-0.5">
              {hubTitle}
            </h2>
            <p className="text-[10.5px] font-bold text-slate-300/85 mt-1">
              {worlds.length} {worlds.length === 1 ? 'ilha' : 'ilhas'} • {overallPercent}% concluído
            </p>
          </div>
        </div>

        {/* CAMADA 3: ILHAS 2.5D DAS DISCIPLINAS CONECTADAS AO HUB */}
        {constellation.islands.map(({ world, idx, x, y, theme }) => {
          const isEntering = enteringWorld?.id === world.disciplineId;
          const nextStage =
            world.stages.find((s) => s.status === 'in_progress') ||
            world.stages.find((s) => s.status === 'available') ||
            world.bossStage;

          return (
            <div
              key={world.disciplineId}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
              style={{ left: `${x}px`, top: `${y}px` }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (didDragRef.current) return;
                  handleEnterIsland(world, x, y);
                }}
                className={`group relative flex flex-col items-center cursor-pointer transition-transform duration-300 focus:outline-none ${
                  isEntering ? 'scale-110' : 'hover:-translate-y-2 hover:scale-[1.03] active:scale-[0.98]'
                }`}
                title={`Explorar ${world.name}`}
              >

                {/* Coroa flutuante se a ilha for 100% Especialista */}
                {world.isWorldSpecialist && (
                  <div className="rk-map-float absolute -top-5 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
                    <Crown
                      size={28}
                      className="text-amber-300 fill-amber-400 drop-shadow-[0_0_14px_rgba(251,191,36,0.95)]"
                    />
                  </div>
                )}

                {/* Miniatura 2.5D real da ilha da disciplina */}
                <MiniIslandSilhouetteSvg
                  theme={theme}
                  isSpecialist={world.isWorldSpecialist}
                  width={320}
                  height={208}
                />

                {/* Placa Premium de Progresso ancorada na borda inferior da ilha */}
                <div
                  className={`-mt-7 w-[312px] rounded-2xl border shadow-[0_14px_28px_rgba(0,0,0,0.58)] p-3.5 text-left transition-colors ${
                    isEntering
                      ? 'bg-[#08192e]/96 border-cyan-300 ring-2 ring-cyan-400/50'
                      : world.isWorldSpecialist
                      ? 'bg-[#081526]/95 border-amber-400/65 group-hover:border-amber-300'
                      : 'bg-[#081526]/95 border-white/18 group-hover:border-cyan-300/75 group-hover:bg-[#0b1c33]/96'
                  }`}
                >
                  {/* Cabeçalho da placa: Ilha + Selo + Estrelas */}
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span
                      className="text-[9.5px] font-black uppercase tracking-[0.15em] truncate"
                      style={{ color: theme.palette.pathActive }}
                    >
                      ILHA {String(idx + 1).padStart(2, '0')} • {theme.badge}
                    </span>
                    <span className="shrink-0 flex items-center gap-1 text-[11px] font-black text-amber-300 tabular-nums">
                      <Star size={11} className="fill-amber-300" />
                      {world.earnedStars}/{world.maxStars}
                    </span>
                  </div>

                  {/* Nome da Disciplina */}
                  <h3 className="text-[14.5px] font-black text-white leading-snug truncate">
                    {world.name}
                  </h3>

                  {/* Mini-trilha de progresso de fases + troféu do Boss */}
                  <div className="mt-2 flex items-center gap-1">
                    {world.stages.slice(0, 10).map((st) => (
                      <span
                        key={st.stageKey}
                        className={`h-1.5 flex-1 rounded-full ${
                          st.status === 'specialist'
                            ? 'bg-amber-400'
                            : st.status === 'completed'
                            ? 'bg-emerald-400'
                            : st.status === 'in_progress'
                            ? 'bg-sky-400 animate-pulse'
                            : st.status === 'available'
                            ? 'bg-white/55'
                            : 'bg-white/15'
                        }`}
                      />
                    ))}
                    {world.bossStage && (
                      <Trophy
                        size={12}
                        className={
                          world.bossStage.status === 'completed' ||
                          world.bossStage.status === 'specialist'
                            ? 'text-amber-400 shrink-0 ml-0.5'
                            : 'text-white/30 shrink-0 ml-0.5'
                        }
                      />
                    )}
                  </div>

                  {/* Barra fina de percentual + resumo numérico */}
                  <div className="mt-2 flex items-center gap-2.5">
                    <div className="flex-1 h-1.5 rounded-full bg-black/50 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${world.progressPercent}%`,
                          background: `linear-gradient(90deg, ${theme.palette.primary}, #34d399)`,
                        }}
                      />
                    </div>
                    <span className="text-[10.5px] font-black text-slate-200 tabular-nums shrink-0">
                      {world.completedStages}/{world.totalStages} ({world.progressPercent}%)
                    </span>
                  </div>

                  {/* Rodapé elegante: próxima fase + Explorar */}
                  <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-300/80 font-medium truncate">
                      {nextStage ? nextStage.title : 'Ilha dominada!'}
                    </span>
                    <span className="shrink-0 font-black text-cyan-300 flex items-center gap-0.5 group-hover:translate-x-1 transition-transform">
                      {isEntering ? 'Entrando...' : 'Explorar'}
                      <ChevronRight size={13} />
                    </span>
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {/* Banner discreto durante o voo de entrada na ilha */}
      {enteringWorld && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-4 py-2 rounded-full bg-[#071526]/92 border border-cyan-400/50 text-cyan-200 text-xs font-black tracking-wide shadow-[0_10px_28px_rgba(0,0,0,0.55)] backdrop-blur-xl pointer-events-none animate-in fade-in duration-150">
          <Compass size={14} className="animate-spin text-amber-300" />
          Abrindo {enteringWorld.name}...
        </div>
      )}

      {/* Controles de Zoom do Arquipélago */}
<div
 data-map-control="true"
 data-map-hud="zoom-group"
 onPointerDown={(e) => e.stopPropagation()}
 className="absolute bottom-4 right-4 z-30 flex items-center bg-[#091526]/88 border border-white/15 rounded-full p-1 backdrop-blur-xl shadow-xl"
>
        <button
          type="button"
          onClick={() => handleZoomStep(-0.14)}
          className="w-8 h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          title="Afastar zoom"
        >
          <ZoomOut size={15} />
        </button>
        <button
          type="button"
          onClick={() => centerOnArchipelago(true)}
          className="text-[10px] font-black text-slate-300 px-2 cursor-pointer tabular-nums hover:text-white transition-colors"
          title="Centralizar arquipélago"
        >
          {Math.round(cam.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(0.14)}
          className="w-8 h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          title="Aproximar zoom"
        >
          <ZoomIn size={15} />
        </button>
      </div>

      <div
 data-map-hud="islands"
 className="hidden sm:flex absolute bottom-4 left-4 z-30 items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#091526]/75 border border-white/10 text-[10px] font-bold text-slate-300/80 backdrop-blur-md pointer-events-none"
>
 <Move size={12} className="text-cyan-400" /> Arraste o oceano para explorar • Clique em uma ilha para navegar
</div>
    </div>
  );
}