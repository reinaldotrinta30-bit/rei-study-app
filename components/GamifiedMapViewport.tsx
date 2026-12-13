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
  Lock,
  Check,
  Trophy,
  Flame,
  Target,
  Zap,
  Navigation,
  ZoomIn,
  ZoomOut,
  Move,
  ChevronLeft,
  ChevronRight,
  Compass,
} from 'lucide-react';
import { ComputedWorld, ComputedStage } from '../utils/gamificationEngine';
import { computeIslandLayout } from '../utils/mapLayoutEngine';
import {
  detectIslandTheme,
  getIslandThemeById,
  type RoadStyle,
} from '../utils/islandThemes';
import GamifiedIslandArt from './GamifiedIslandArt';
import GamifiedMapMinimap from './GamifiedMapMinimap';
import NeighborIslandsLayer from './NeighborIslandsLayer';
import IslandAtmosphereOverlay from './IslandAtmosphereOverlay';
import type { MapThemeBackdrop } from '../utils/systemThemes';

interface GamifiedMapViewportProps {
  world: ComputedWorld;
  stages: ComputedStage[];
  selectedStageKey: string | null;
  onSelectStage: (stageKey: string) => void;
  allWorlds?: ComputedWorld[];
  onSwitchWorld?: (disciplineId: string) => void;
  onLaunchStage?: (stage: ComputedStage) => void;  
  disableKeyboardNav?: boolean;
  themeBackdrop?: MapThemeBackdrop | null;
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

const MIN_SCALE = 0.16;
const MAX_SCALE = 1.85;

const ExplorerPawnMarker: React.FC<{ isBoss?: boolean; isSubStage?: boolean }> = ({
  isBoss = false,
  isSubStage = false,
}) => (
  <div
    className={`rk-map-float absolute left-1/2 -translate-x-1/2 pointer-events-none flex flex-col items-center z-20 ${
      isSubStage ? '-top-[74px]' : '-top-[84px]'
    }`}
  >
    <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-cyan-300 to-sky-400 text-slate-950 text-[8.5px] font-black uppercase tracking-[0.12em] whitespace-nowrap shadow-[0_6px_18px_rgba(34,211,238,0.65)] border border-white/60">
      Você está aqui
    </span>

    <svg
      width={isSubStage ? 34 : 40}
      height={isSubStage ? 44 : 52}
      viewBox="0 0 44 56"
      fill="none"
      className="mt-0.5 drop-shadow-[0_10px_14px_rgba(2,10,24,0.65)]"
    >
      {/* Aura luminosa atrás do peão */}
      <circle cx="22" cy="24" r="18" fill={isBoss ? '#fbbf24' : '#38bdf8'} opacity="0.22" />

      {/* Coroa dourada no topo se a fase atual for o Boss */}
      {isBoss && (
        <path
          d="M15 9 L17 3 L22 6.5 L27 3 L29 9 Z"
          fill="#fde047"
          stroke="#92400e"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      )}

      {/* Sombra projetada da base do peão */}
      <ellipse cx="22" cy="51" rx="13" ry="3.5" fill="rgba(2, 10, 24, 0.55)" />

      {/* Pedestal 2.5D */}
      <ellipse cx="22" cy="46.5" rx="13.5" ry="5" fill="#075985" stroke="#0c4a6e" strokeWidth="1.2" />
      <ellipse cx="22" cy="44.5" rx="12.5" ry="4.4" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.2" />

      {/* Corpo esculpido do peão */}
      <path
        d="M13 43 C14 33, 17 27, 18.5 23 H25.5 C27 27, 30 33, 31 43 Z"
        fill="url(#rkPawnBodyGrad)"
        stroke="#e0f2fe"
        strokeWidth="1.2"
      />
      {/* Sombra lateral direita para volume 2.5D */}
      <path
        d="M22 23 H25.5 C27 27, 30 33, 31 43 H22 Z"
        fill="#0369a1"
        opacity="0.45"
      />

      {/* Colarinho metálico dourado */}
      <ellipse cx="22" cy="23.5" rx="6.5" ry="2.4" fill="#fbbf24" stroke="#92400e" strokeWidth="1" />

      {/* Cabeça esférica 2.5D do explorador */}
      <circle cx="22" cy="15.5" r="7.5" fill="url(#rkPawnHeadGrad)" stroke="#e0f2fe" strokeWidth="1.3" />
      <ellipse cx="19.5" cy="13" rx="2.6" ry="1.8" fill="#ffffff" opacity="0.65" transform="rotate(-24 19.5 13)" />

      {/* Estrela da bússola no peito do peão */}
      <path d="M22 29 L23.4 33 L27 34.4 L23.4 35.8 L22 39.5 L20.6 35.8 L17 34.4 L20.6 33 Z" fill="#fef08a" />

      <defs>
        <linearGradient id="rkPawnBodyGrad" x1="12" y1="22" x2="32" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="55%" stopColor="#0ea5e9" />
          <stop offset="100%" stopColor="#0369a1" />
        </linearGradient>
        <radialGradient id="rkPawnHeadGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="48%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </radialGradient>
      </defs>
    </svg>
  </div>
);

export default function GamifiedMapViewport({
  world,
  stages,
  selectedStageKey,
  onSelectStage,
  allWorlds = [],
  onSwitchWorld,
  onLaunchStage,
  disableKeyboardNav = false,
  themeBackdrop = null,
}: GamifiedMapViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const islandTheme = useMemo(
    () =>
      getIslandThemeById(world.biome.themeId) ||
      detectIslandTheme(world.name),
    [world.biome.themeId, world.name]
  );

  const layout = useMemo(
    () =>
      computeIslandLayout(stages, world.disciplineId || world.name, {
        theme: islandTheme,
        disciplineName: world.name,
      }),
    [stages, world.disciplineId, world.name, islandTheme]
  );

  const roadVisual = useMemo(() => {
    const rs: RoadStyle = layout.terrain.roadStyle;
    const pal = islandTheme.palette;
    if (rs === 'asphalt_road') {
      return {
        border: '#dbe4ee',
        surface: '#1e293b',
        dash: pal.roadStripe || '#facc15',
        dashArray: '11 11',
        bridgeDeck: '#334155',
        bridgeInner: '#475569',
        bridgeRail: '#e2e8f0',
      };
    }
    if (rs === 'neon_circuit') {
      return {
        border: 'rgba(34, 211, 238, 0.65)',
        surface: '#0f172a',
        dash: '#22d3ee',
        dashArray: '8 10',
        bridgeDeck: '#1e293b',
        bridgeInner: '#0f172a',
        bridgeRail: '#38bdf8',
      };
    }
    if (rs === 'marble_avenue') {
      return {
        border: 'rgba(203, 213, 225, 0.8)',
        surface: '#d6d3d1',
        dash: pal.roadStripe || '#a78bfa',
        dashArray: '4 12',
        bridgeDeck: '#94a3b8',
        bridgeInner: '#f1f5f9',
        bridgeRail: '#f8fafc',
      };
    }
    if (rs === 'sand_track') {
      return {
        border: 'rgba(254, 243, 199, 0.68)',
        surface: '#9a6b35',
        dash: '#fef3c7',
        dashArray: '2 14',
        bridgeDeck: '#78350f',
        bridgeInner: '#d4a36a',
        bridgeRail: '#f3d5a5',
      };
    }
    if (rs === 'snow_path') {
      return {
        border: 'rgba(224, 242, 254, 0.78)',
        surface: '#64748b',
        dash: '#f8fafc',
        dashArray: '3 13',
        bridgeDeck: '#475569',
        bridgeInner: '#cbd5e1',
        bridgeRail: '#e0f2fe',
      };
    }
    return {
      border: 'rgba(235, 220, 186, 0.62)',
      surface: '#6b6356',
      dash: 'rgba(254, 243, 199, 0.75)',
      dashArray: '2 14',
      bridgeDeck: '#64748b',
      bridgeInner: '#cbd5e1',
      bridgeRail: '#f1f5f9',
    };
  }, [layout.terrain.roadStyle, islandTheme.palette]);

  const [cam, setCam] = useState({ x: 0, y: 0, scale: 1 });
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [focusedStageKey, setFocusedStageKey] = useState<string | null>(null);
  const [travelingWorld, setTravelingWorld] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isTravelFadeOut, setIsTravelFadeOut] = useState(false);

  const [isLowOverheadDevice, setIsLowOverheadDevice] = useState(false);

  const worldLayerRef = useRef<HTMLDivElement | null>(null);
  const camRef = useRef(cam);
  const rafCamRef = useRef<number | null>(null);
  const flyAnimRafRef = useRef<number | null>(null);
  const wheelSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pointersRef = useRef(new Map<number, PointerPos>());
  const dragStartRef = useRef<DragState | null>(null);
  const pinchStartRef = useRef<PinchState | null>(null);
  const didDragRef = useRef(false);
  const userInteractedRef = useRef(false);
  const travelTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  // Detecta APK Capacitor / dispositivos touch para evitar repintura de tela cheia na WebView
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
    const rx = Math.round(c.x);
    const ry = Math.round(c.y);
    const rs = Math.round(c.scale * 1000) / 1000;
    el.style.transform = `translate(${rx}px, ${ry}px) scale(${rs})`;
  }, []);

  // Aplica o movimento via rAF sem re-render e sem estourar textura de GPU na WebView Android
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

  const cancelFlyAnimation = useCallback(() => {
    if (flyAnimRafRef.current !== null) {
      cancelAnimationFrame(flyAnimRafRef.current);
      flyAnimRafRef.current = null;
    }
  }, []);

  // Interpolação suave via rAF (evita 100% a piscada de transição CSS na WebView Android)
  const animateCameraTo = useCallback(
    (target: { x: number; y: number; scale: number }, durationMs = 340) => {
      cancelFlyAnimation();
      const start = { ...camRef.current };

      if (durationMs <= 0) {
        camRef.current = target;
        writeTransformNow(target);
        setCam(target);
        return;
      }

      const startTime = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const ease = 1 - Math.pow(1 - t, 3); // cubic ease-out

        const cur = {
          x: start.x + (target.x - start.x) * ease,
          y: start.y + (target.y - start.y) * ease,
          scale: start.scale + (target.scale - start.scale) * ease,
        };
        camRef.current = cur;
        writeTransformNow(cur);

        if (t < 1) {
          flyAnimRafRef.current = requestAnimationFrame(step);
        } else {
          flyAnimRafRef.current = null;
          setCam({
            x: Math.round(target.x),
            y: Math.round(target.y),
            scale: Math.round(target.scale * 1000) / 1000,
          });
        }
      };

      flyAnimRafRef.current = requestAnimationFrame(step);
    },
    [cancelFlyAnimation, writeTransformNow]
  );

  useEffect(() => {
    return () => cancelFlyAnimation();
  }, [cancelFlyAnimation]);

  // Mantém o DOM sincronizado sempre que a câmera muda por programação
  useLayoutEffect(() => {
    writeTransformNow(cam);
  }, [cam, writeTransformNow]);

  useEffect(() => {
    return () => {
      if (rafCamRef.current !== null) cancelAnimationFrame(rafCamRef.current);
      if (wheelSyncTimerRef.current) clearTimeout(wheelSyncTimerRef.current);
    };
  }, []);

  const neighborWorlds = useMemo(
    () => allWorlds.filter((w) => w.disciplineId !== world.disciplineId),
    [allWorlds, world.disciplineId]
  );

  // Limpa timers pendentes ao desmontar
  useEffect(() => {
    return () => {
      for (const t of travelTimersRef.current) clearTimeout(t);
      travelTimersRef.current = [];
    };
  }, []);

  const firstCurrentIdx = useMemo(
    () => stages.findIndex((s) => s.status === 'in_progress' || s.status === 'available'),
    [stages]
  );

  // Mede o container antes da primeira pintura na tela (evita flash/salto brusco no Mobile)
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width >= 50 && rect.height >= 50) {
        setViewportSize((prev) =>
          Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height }
        );
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Voo suave para qualquer coordenada do mundo
  const flyToPoint = useCallback(
    (
      worldX: number,
      worldY: number,
      targetScale?: number,
      animate = true,
      verticalAnchor = 0.5
    ): boolean => {
      const el = containerRef.current;
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) return false;

      // Zoom confortável e nítido na fase atual (adaptado para Mobile e Desktop)
      const defaultScale =
        rect.width < 640
          ? Math.min(0.95, Math.max(0.76, (rect.width - 28) / 348))
          : rect.width < 1100
          ? 0.96
          : 1.06;

      const clampedScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, targetScale ?? defaultScale)
      );

      const nextCam = {
        scale: clampedScale,
        x: Math.round(rect.width / 2 - worldX * clampedScale),
        y: Math.round(rect.height * verticalAnchor - worldY * clampedScale),
      };
      animateCameraTo(nextCam, animate ? 360 : 0);
      return true;
    },
    [animateCameraTo]
  );

  const focusOnNode = useCallback(
    (nodeIdx: number, animate = true): boolean => {
      const targetNode = layout.nodes[nodeIdx] || layout.nodes[0];
      if (!targetNode) return false;
      const labelOnRight = targetNode.isBranch
        ? targetNode.branchSide === 'right'
        : targetNode.branchSide === 'left';
      const offset = 116;
      const visualCenterX = targetNode.x + (labelOnRight ? offset : -offset);
      return flyToPoint(visualCenterX, targetNode.y, undefined, animate, 0.5);
    },
    [layout.nodes, flyToPoint]
  );

  const initialFocusKeyRef = useRef('');

  // Sincroniza foco quando o pai altera a fase selecionada
  useEffect(() => {
    if (selectedStageKey) {
      setFocusedStageKey(selectedStageKey);
    }
  }, [selectedStageKey]);

  // Ao trocar de disciplina ou de tema visual, prepara a câmera já enquadrada sem salto visível
  useLayoutEffect(() => {
    for (const t of travelTimersRef.current) clearTimeout(t);
    travelTimersRef.current = [];
    userInteractedRef.current = false;
    initialFocusKeyRef.current = '';
    setFocusedStageKey(null);
    setTravelingWorld(null);
    setIsTravelFadeOut(false);
    setIsCameraReady(false);
  }, [world.disciplineId, islandTheme.id]);

  // Voo com zoom suave na miniatura vizinha -> carrega a nova disciplina
  const handleSelectNeighborWorld = useCallback(
    (targetWorld: ComputedWorld, pos: { x: number; y: number }) => {
      if (!onSwitchWorld || travelingWorld) return;
      userInteractedRef.current = true;
      setTravelingWorld({ id: targetWorld.disciplineId, name: targetWorld.name });

      // Zoom suave aproximando na miniatura clicada
      flyToPoint(pos.x, pos.y, 1.42, true, 0.5);

      const t1 = setTimeout(() => {
        setIsTravelFadeOut(true);
      }, 360);

      const t2 = setTimeout(() => {
        onSwitchWorld(targetWorld.disciplineId);
      }, 520);

      travelTimersRef.current = [t1, t2];
    },
    [onSwitchWorld, travelingWorld, flyToPoint]
  );

  // Enquadra diretamente na fase atual ANTES de exibir o mapa (zero mudança brusca)
  useLayoutEffect(() => {
    if (viewportSize.width < 50 || viewportSize.height < 50) return;

    if (layout.nodes.length === 0) {
      setIsCameraReady(true);
      return;
    }

    const targetStageKey =
      firstCurrentIdx >= 0 ? stages[firstCurrentIdx]?.stageKey : stages[0]?.stageKey;
    const nodeIdx = Math.max(
      0,
      layout.nodes.findIndex((n) => n.stage.stageKey === targetStageKey)
    );

    const focusKey = `${world.disciplineId}:${targetStageKey || ''}:${layout.nodes.length}:${Math.round(viewportSize.width)}x${Math.round(viewportSize.height)}`;
    if (initialFocusKeyRef.current === focusKey) {
      setIsCameraReady(true);
      return;
    }
    if (
      userInteractedRef.current &&
      initialFocusKeyRef.current.startsWith(`${world.disciplineId}:`)
    ) {
      setIsCameraReady(true);
      return;
    }

    if (focusOnNode(nodeIdx, false)) {
      initialFocusKeyRef.current = focusKey;
      setIsCameraReady(true);
    }
  }, [
    world.disciplineId,
    stages,
    layout.nodes,
    firstCurrentIdx,
    viewportSize.width,
    viewportSize.height,
    focusOnNode,
  ]);

  // Índice de referência para navegação sequencial com setas (parte da última fase clicada ou da fase atual)
  const activeFocusIdx = useMemo(() => {
    if (layout.nodes.length === 0) return -1;
    if (focusedStageKey) {
      const idx = layout.nodes.findIndex((n) => n.stage.stageKey === focusedStageKey);
      if (idx >= 0) return idx;
    }
    if (selectedStageKey) {
      const idx = layout.nodes.findIndex((n) => n.stage.stageKey === selectedStageKey);
      if (idx >= 0) return idx;
    }
    const curKey =
      firstCurrentIdx >= 0 ? stages[firstCurrentIdx]?.stageKey : stages[0]?.stageKey;
    const curIdx = layout.nodes.findIndex((n) => n.stage.stageKey === curKey);
    return curIdx >= 0 ? curIdx : 0;
  }, [layout.nodes, focusedStageKey, selectedStageKey, firstCurrentIdx, stages]);

  // Navega entre fases (setas do teclado no Desktop ou botões de seta no Mobile)
  const stepStageNavigation = useCallback(
    (delta: -1 | 1, source: 'keyboard' | 'mobile_button') => {
      if (layout.nodes.length === 0) return;
      const baseIdx = activeFocusIdx >= 0 ? activeFocusIdx : 0;
      const nextIdx = Math.max(0, Math.min(layout.nodes.length - 1, baseIdx + delta));
      const nextNode = layout.nodes[nextIdx];
      if (!nextNode) return;

      userInteractedRef.current = true;
      setFocusedStageKey(nextNode.stage.stageKey);
      focusOnNode(nextIdx, true);

      // No Desktop (painel lateral), sincroniza a seleção; no Mobile, mantém o modal fechado até o usuário clicar na fase
      if (source === 'keyboard' && viewportSize.width >= 1024) {
        onSelectStage(nextNode.stage.stageKey);
      }
    },
    [layout.nodes, activeFocusIdx, focusOnNode, viewportSize.width, onSelectStage]
  );

  // Atalhos do teclado (→ / ↑ avança | ← / ↓ volta | Enter inicia a fase focada)
  useEffect(() => {
    if (disableKeyboardNav) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (target && target.tagName === 'BUTTON') target.blur();
        stepStageNavigation(1, 'keyboard');
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (target && target.tagName === 'BUTTON') target.blur();
        stepStageNavigation(-1, 'keyboard');
      } else if (e.key === 'Enter' && onLaunchStage) {
        const inControlOrHeader =
          target &&
          (target.tagName === 'A' ||
            Boolean(target.closest('header')) ||
            Boolean(target.closest('[data-map-control="true"]')) ||
            Boolean(target.closest('aside')));
        if (inControlOrHeader) return;

        const targetNode = layout.nodes[activeFocusIdx];
        if (!targetNode || targetNode.stage.status === 'locked') return;
        e.preventDefault();
        onLaunchStage(targetNode.stage);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    disableKeyboardNav,
    stepStageNavigation,
    onLaunchStage,
    layout.nodes,
    activeFocusIdx,
  ]);

  // Zoom no cursor via scroll (GPU direta + sync leve)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;

      userInteractedRef.current = true;
      if (worldLayerRef.current) {
        worldLayerRef.current.style.transition = 'none';
      }
      setIsAnimating(false);

      const prev = camRef.current;
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      applyLiveTransform({
        scale: nextScale,
        x: mouseX - (mouseX - prev.x) * ratio,
        y: mouseY - (mouseY - prev.y) * ratio,
      });

      if (wheelSyncTimerRef.current) clearTimeout(wheelSyncTimerRef.current);
      wheelSyncTimerRef.current = setTimeout(() => {
        setCam({ ...camRef.current });
      }, 95);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [applyLiveTransform]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-map-control="true"]')) return;

    cancelFlyAnimation();
    userInteractedRef.current = true;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (worldLayerRef.current) {
        worldLayerRef.current.style.transition = 'none';
      }
    setIsAnimating(false);

    const cur = camRef.current;
    if (pointersRef.current.size === 1) {
      didDragRef.current = false;
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        camX: cur.x,
        camY: cur.y,
      };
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
        try {
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        } catch {}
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
    try {
      if ((e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      }
    } catch {}
    pointersRef.current.delete(e.pointerId);

    // Se soltou apenas 1 dos 2 dedos da pinça, continua arrastando sem pulo
    if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      const cur = camRef.current;
      dragStartRef.current = {
        x: remaining.x,
        y: remaining.y,
        camX: cur.x,
        camY: cur.y,
      };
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
    userInteractedRef.current = true;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const prev = camRef.current;
    const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale + delta));
    const ratio = nextScale / prev.scale;
    animateCameraTo(
      {
        scale: nextScale,
        x: Math.round(cx - (cx - prev.x) * ratio),
        y: Math.round(cy - (cy - prev.y) * ratio),
      },
      260
    );
  };

  const handleCenterCurrent = () => {
    const curKey =
      firstCurrentIdx >= 0 ? stages[firstCurrentIdx]?.stageKey : stages[0]?.stageKey;
    const nodeIdx = Math.max(
      0,
      layout.nodes.findIndex((n) => n.stage.stageKey === curKey)
    );
    if (curKey) setFocusedStageKey(curKey);
    focusOnNode(nodeIdx, true);
  };

  const fitWholeIsland = useCallback(() => {
    userInteractedRef.current = true;
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const hasNeighbors = neighborWorlds.length > 0 && Boolean(onSwitchWorld);
    const spanW = hasNeighbors ? layout.worldWidth + 1150 : layout.worldWidth;
    const spanH = hasNeighbors ? layout.worldHeight + 920 : layout.worldHeight;

    const fitScale = Math.max(
      MIN_SCALE,
      Math.min(
        0.92,
        Math.min((rect.width - 36) / spanW, (rect.height - 36) / spanH)
      )
    );
    const nextCam = {
      scale: fitScale,
      x: Math.round((rect.width - layout.worldWidth * fitScale) / 2),
      y: Math.round((rect.height - layout.worldHeight * fitScale) / 2),
    };
    animateCameraTo(nextCam, 360);
  }, [
    layout.worldWidth,
    layout.worldHeight,
    neighborWorlds.length,
    onSwitchWorld,
    animateCameraTo,
  ]);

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
          : `radial-gradient(ellipse at 50% 38%, ${islandTheme.palette.oceanShallow} 0%, ${islandTheme.palette.oceanDeep} 60%, #041122 100%)`,
      }}
    >
      {/* Pausa animações pesadas de tela cheia no APK/Mobile e durante arraste (zero flicker na WebView) */}
      <style>{`
        .rk-apk-static-fx .rk-ocean-wave,
        .rk-apk-static-fx .rk-map-path-flow,
        .rk-apk-static-fx .rk-shore-foam {
          animation: none !important;
        }
        .rk-map-interacting .rk-ocean-wave,
        .rk-map-interacting .rk-map-path-flow,
        .rk-map-interacting .rk-shore-foam,
        .rk-map-interacting .rk-waterfall-flow,
        .rk-map-interacting .rk-boat-bob,
        .rk-map-interacting .rk-map-node-pulse,
        .rk-map-interacting .rk-map-float {
          animation-play-state: paused !important;
        }
      `}</style>

      {/* MUNDO 2D (transform controlado 100% via ref — zero conflito com React e zero flash na WebView) */}
      <div
        ref={worldLayerRef}
        className={`absolute top-0 left-0 origin-top-left ${
          isLowOverheadDevice ? 'rk-apk-static-fx' : ''
        } ${isDragging ? 'rk-map-interacting' : ''}`}
        style={{
          width: `${layout.worldWidth}px`,
          height: `${layout.worldHeight}px`,
          visibility: isCameraReady ? 'visible' : 'hidden',
          opacity: isTravelFadeOut ? 0 : undefined,
        }}
      >
        {/* CAMADA 1: ARTE 2.5D DA ILHA, RELEVO, CACHOEIRA, RIACHO E MONUMENTOS */}
        <GamifiedIslandArt
          biome={world.biome}
          layout={layout}
          disciplineName={world.name}
          themeBackdrop={themeBackdrop}
        />

        {/* CAMADA 1B: MINIATURAS DE ILHAS VIZINHAS NO OCEANO (NAVEGAÇÃO FLUIDA ENTRE DISCIPLINAS) */}
        {neighborWorlds.length > 0 && onSwitchWorld && (
          <NeighborIslandsLayer
            neighborWorlds={neighborWorlds}
            worldWidth={layout.worldWidth}
            worldHeight={layout.worldHeight}
            islandCx={layout.terrain.cx}
            islandCy={layout.terrain.cy}
            islandRx={layout.terrain.rx}
            islandRy={layout.terrain.ry}
            themeBackdrop={themeBackdrop}
            travelingWorldId={travelingWorld?.id || null}
            didDragRef={didDragRef}
            onSelectNeighbor={handleSelectNeighborWorld}
          />
        )}

        {/* CAMADA 2: PONTES DE PEDRA + TRILHAS PRINCIPAIS & BIFURCAÇÕES */}
        <svg
          width={layout.worldWidth}
          height={layout.worldHeight}
          viewBox={`0 0 ${layout.worldWidth} ${layout.worldHeight}`}
          className="absolute inset-0 pointer-events-none z-10"
        >
          <defs />

          {/* BASE DAS PONTES (ADAPTADAS AO ESTILO DA VIA) */}
          {layout.bridges.map((br) => (
            <g
              key={`${br.id}-deck`}
              transform={`translate(${br.x}, ${br.y}) rotate(${br.angleDeg})`}
            >
              <rect
                x="-48"
                y="-22"
                width="96"
                height="48"
                rx="10"
                fill="rgba(2, 10, 24, 0.5)"
                transform="translate(0, 8)"
              />
              <rect
                x="-48"
                y="-24"
                width="96"
                height="48"
                rx="9"
                fill={roadVisual.bridgeDeck}
                stroke="#334155"
                strokeWidth="2"
              />
              <rect x="-44" y="-19" width="88" height="38" rx="6" fill={roadVisual.bridgeInner} />
            </g>
          ))}

          {/* TRILHAS / AVENIDAS / CIRCUITOS */}
          {layout.edges.map((edge) => {
            const isUrbanStreet = Boolean(layout.terrain.urbanLayout);

            // Setas direcionais discretas no asfalto urbano para mostrar claramente o sentido da próxima fase
            const directionChevrons: Array<{ x: number; y: number; angle: number }> = [];
            if (isUrbanStreet && edge.samplePoints.length >= 6) {
              const pts = edge.samplePoints;
              const fractions = pts.length >= 16 ? [0.34, 0.66] : [0.5];
              for (const frac of fractions) {
                const idx = Math.max(1, Math.min(pts.length - 2, Math.floor(pts.length * frac)));
                const pPrev = pts[idx - 1];
                const pCur = pts[idx];
                const pNext = pts[idx + 1];
                const angle = (Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x) * 180) / Math.PI;
                directionChevrons.push({ x: pCur.x, y: pCur.y, angle });
              }
            }

            return (
              <g key={edge.id}>
                {!isUrbanStreet && (
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke="rgba(2, 10, 22, 0.46)"
                    strokeWidth={edge.isBranch ? 24 : 34}
                    strokeLinecap="butt"
                    strokeLinejoin="round"
                    transform="translate(0, 7)"
                  />
                )}
                <path
                  d={edge.pathD}
                  fill="none"
                  stroke={
                    edge.isDone
                      ? edge.isSpecialist
                        ? 'rgba(253, 224, 71, 0.85)'
                        : 'rgba(110, 231, 183, 0.78)'
                      : edge.isBranch
                      ? 'rgba(216, 180, 254, 0.6)'
                      : isUrbanStreet
                      ? '#f1f5f9'
                      : roadVisual.border
                  }
                  strokeWidth={edge.isBranch ? 20 : isUrbanStreet ? 34 : 27}
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                />
                <path
                  d={edge.pathD}
                  fill="none"
                  stroke={
                    edge.isDone
                      ? edge.isSpecialist
                        ? '#b45309'
                        : '#0f766e'
                      : isUrbanStreet
                      ? '#131c2e'
                      : roadVisual.surface
                  }
                  strokeWidth={edge.isBranch ? 14 : isUrbanStreet ? 26 : 19}
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                />
                {edge.isDone ? (
                  <>
                    <path
                      d={edge.pathD}
                      fill="none"
                      stroke={edge.isSpecialist ? '#fde047' : '#34d399'}
                      strokeWidth={edge.isBranch ? 12 : isUrbanStreet ? 18 : 16}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.28"
                    />
                    <path
                      d={edge.pathD}
                      fill="none"
                      stroke={edge.isSpecialist ? '#fde047' : '#34d399'}
                      strokeWidth={edge.isBranch ? 6 : isUrbanStreet ? 10 : 9}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {edge.isActive && (
                      <path
                        d={edge.pathD}
                        fill="none"
                        stroke="#fffbeb"
                        strokeWidth={3.5}
                        strokeDasharray="10 16"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="rk-map-path-flow"
                      />
                    )}
                  </>
                ) : (
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke={
                      edge.isBranch
                        ? 'rgba(243, 232, 255, 0.78)'
                        : roadVisual.dash
                    }
                    strokeWidth={edge.isBranch ? 4 : isUrbanStreet ? 4.5 : 5}
                    strokeDasharray={roadVisual.dashArray}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Setas direcionais discretas indicando a ordem da trilha na avenida */}
                {directionChevrons.map((ch, idx) => (
                  <g
                    key={`ch-${edge.id}-${idx}`}
                    transform={`translate(${ch.x}, ${ch.y}) rotate(${ch.angle})`}
                  >
                    <circle
                      cx="0"
                      cy="0"
                      r="9.5"
                      fill={
                        edge.isDone
                          ? edge.isSpecialist
                            ? '#92400e'
                            : '#065f46'
                          : '#0f172a'
                      }
                      stroke={
                        edge.isDone
                          ? edge.isSpecialist
                            ? '#fde047'
                            : '#6ee7b7'
                          : roadVisual.dash
                      }
                      strokeWidth="1.6"
                    />
                    <path
                      d="M -2.5 -4 L 3.5 0 L -2.5 4"
                      fill="none"
                      stroke={edge.isDone ? '#fffbeb' : roadVisual.dash}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                ))}
              </g>
            );
          })}

          {/* ESCADARIAS VERTICAIS NO PAREDÃO + PASSARELAS DE BORDA (ESTILO SUPER MARIO WORLD) */}
          {layout.stairs.map((st) => {
            if (st.kind === 'stone_pass') {
              // Passarela de madeira/pedra nas saídas traseiras (norte) dos platôs
              return (
                <g
                  key={st.id}
                  transform={`translate(${st.top.x}, ${st.top.y}) rotate(${st.angleDeg})`}
                >
                  <rect
                    x="-24"
                    y="-16"
                    width="48"
                    height="36"
                    rx="5"
                    fill="rgba(2, 10, 22, 0.35)"
                    transform="translate(0, 5)"
                  />
                  <rect
                    x="-24"
                    y="-16"
                    width="48"
                    height="32"
                    rx="4"
                    fill="#785233"
                    stroke="#3f2715"
                    strokeWidth="1.6"
                  />
                  {[-18, -10, -2, 6, 14].map((px) => (
                    <rect
                      key={px}
                      x={px}
                      y="-13"
                      width="6"
                      height="26"
                      rx="1"
                      fill="#b88456"
                      stroke="#5c3a21"
                      strokeWidth="0.9"
                    />
                  ))}
                  {st.isDone && (
                    <line
                      x1="-22"
                      y1="0"
                      x2="22"
                      y2="0"
                      stroke={st.isSpecialist ? '#fde047' : '#34d399'}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      opacity="0.72"
                    />
                  )}
                  <rect x="-24" y="-19" width="48" height="4.5" rx="2" fill="#d9b282" stroke="#5c3a21" strokeWidth="1" />
                  <rect x="-24" y="14.5" width="48" height="4.5" rx="2" fill="#c99e6b" stroke="#5c3a21" strokeWidth="1" />
                </g>
              );
            }

            // ESCADARIA 2.5D VERTICAL ENCAIXADA NO PAREDÃO MARROM (EXATO AO RASCUNHO!)
            const hw = st.isBranch ? 9.5 : 13.5;
            const TL = { x: st.top.x - st.tau.x * hw, y: st.top.y - st.tau.y * hw };
            const TR = { x: st.top.x + st.tau.x * hw, y: st.top.y + st.tau.y * hw };
            const BL = { x: TL.x, y: TL.y + st.cliffH };
            const BR = { x: TR.x, y: TR.y + st.cliffH };

            const stepsCount = st.cliffH >= 25 ? 5 : 4;

            return (
              <g key={st.id}>
                {/* Sombra suave no sopé da escadaria apoiada na grama */}
                <polygon
                  points={`${BL.x - 1},${BL.y + 1} ${BR.x + 1},${BR.y + 1} ${BR.x + 1},${BR.y + 7} ${BL.x - 1},${BL.y + 7}`}
                  fill="rgba(2, 10, 22, 0.36)"
                />

                {/* Corpo da escada acompanhando 100% da queda vertical da falésia */}
                <polygon
                  points={`${TL.x},${TL.y} ${TR.x},${TR.y} ${BR.x},${BR.y} ${BL.x},${BL.y}`}
                  fill="#6e6559"
                  stroke="#3b342c"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />

                {/* Degraus individuais PARALELOS à curva da borda do platô */}
                {Array.from({ length: stepsCount }).map((_, idx) => {
                  const y0 = (idx / stepsCount) * st.cliffH;
                  const yMid = ((idx + 0.56) / stepsCount) * st.cliffH;
                  const y1 = ((idx + 1) / stepsCount) * st.cliffH;

                  const treadColor =
                    idx === 0 ? '#ebe2d0' : idx < stepsCount - 1 ? '#d8ceba' : '#c2b6a1';

                  return (
                    <g key={idx}>
                      {/* Piso iluminado do degrau */}
                      <polygon
                        points={`${TL.x},${TL.y + y0} ${TR.x},${TR.y + y0} ${TR.x},${TR.y + yMid} ${TL.x},${TL.y + yMid}`}
                        fill={treadColor}
                      />
                      {/* Espelho sombreado do degrau (dá profundidade real de descida) */}
                      <polygon
                        points={`${TL.x},${TL.y + yMid} ${TR.x},${TR.y + yMid} ${TR.x},${TR.y + y1} ${TL.x},${TL.y + y1}`}
                        fill="#786e61"
                      />
                      <line
                        x1={TL.x}
                        y1={TL.y + y1}
                        x2={TR.x}
                        y2={TR.y + y1}
                        stroke="#423a31"
                        strokeWidth="1.15"
                      />
                    </g>
                  );
                })}

                {/* Linha de luz subindo os degraus quando o trecho já está conquistado */}
                {st.isDone && (
                  <line
                    x1={st.top.x}
                    y1={st.top.y + 1}
                    x2={st.bottom.x}
                    y2={st.bottom.y - 1}
                    stroke={st.isSpecialist ? '#fde047' : '#34d399'}
                    strokeWidth={st.isBranch ? 4.5 : 6.5}
                    strokeLinecap="round"
                    opacity="0.72"
                  />
                )}

                {/* Laterais verticais de cantaria unindo o meio-fio de cima ao de baixo */}
                <line
                  x1={TL.x}
                  y1={TL.y}
                  x2={BL.x}
                  y2={BL.y}
                  stroke="#3b342c"
                  strokeWidth="5.2"
                  strokeLinecap="round"
                />
                <line
                  x1={TL.x}
                  y1={TL.y}
                  x2={BL.x}
                  y2={BL.y}
                  stroke="#ebdcba"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <line
                  x1={TR.x}
                  y1={TR.y}
                  x2={BR.x}
                  y2={BR.y}
                  stroke="#3b342c"
                  strokeWidth="5.2"
                  strokeLinecap="round"
                />
                <line
                  x1={TR.x}
                  y1={TR.y}
                  x2={BR.x}
                  y2={BR.y}
                  stroke="#ebdcba"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              </g>
            );
          })}

          {/* PARAPEITOS E PILARES DAS PONTES */}
          {layout.bridges.map((br) => (
            <g
              key={`${br.id}-rails`}
              transform={`translate(${br.x}, ${br.y}) rotate(${br.angleDeg})`}
            >
              <rect
                x="-46"
                y="-27"
                width="92"
                height="8"
                rx="3.5"
                fill="#f1f5f9"
                stroke="#64748b"
                strokeWidth="1.5"
              />
              <rect
                x="-46"
                y="19"
                width="92"
                height="8"
                rx="3.5"
                fill="#e2e8f0"
                stroke="#64748b"
                strokeWidth="1.5"
              />
              <rect
                x="-48"
                y="-29"
                width="11"
                height="12"
                rx="3"
                fill="#fef3c7"
                stroke="#64748b"
                strokeWidth="1.5"
              />
              <rect
                x="37"
                y="-29"
                width="11"
                height="12"
                rx="3"
                fill="#fef3c7"
                stroke="#64748b"
                strokeWidth="1.5"
              />
              <rect
                x="-48"
                y="17"
                width="11"
                height="12"
                rx="3"
                fill="#fef3c7"
                stroke="#64748b"
                strokeWidth="1.5"
              />
              <rect
                x="37"
                y="17"
                width="11"
                height="12"
                rx="3"
                fill="#fef3c7"
                stroke="#64748b"
                strokeWidth="1.5"
              />
            </g>
          ))}
        </svg>

        {/* CAMADA 3: NÓS 2.5D INTERATIVOS (MÓDULOS GRANDES + SUBFASES MENORES) + CARDS PROGRESSIVOS */}
        {layout.nodes.map((node) => {
          const {
            stage,
            index,
            x,
            y,
            isBranch,
            isSubStage,
            branchSide,
            parentLabel,
            shortTitle,
          } = node;
          const isSelected = selectedStageKey === stage.stageKey;
          const isFocused = focusedStageKey === stage.stageKey;
          const isHighlighted = isFocused || (!focusedStageKey && isSelected);
          const isCurrentTarget = index === firstCurrentIdx;
          const isLocked = stage.status === 'locked';
          const isCompleted = stage.status === 'completed';
          const isSpecialist = stage.status === 'specialist';
          const isInProgress = stage.status === 'in_progress';
          const nodeNumber = String(index + 1).padStart(2, '0');
          const depthPx = isSubStage ? 5 : 8;

          const labelOnRight = isBranch ? branchSide === 'right' : branchSide === 'left';

          let diskStyle: React.CSSProperties = {
            background: 'linear-gradient(180deg, #64748b 0%, #334155 100%)',
            boxShadow: `0 ${depthPx}px 0 #1e293b, 0 12px 22px rgba(0,0,0,0.52)`,
            borderColor: 'rgba(255,255,255,0.22)',
          };

          if (isSpecialist) {
            diskStyle = {
              background: 'linear-gradient(180deg, #fef08a 0%, #f59e0b 100%)',
              boxShadow: `0 ${depthPx}px 0 #92400e, 0 0 28px rgba(251, 191, 36, 0.72)`,
              borderColor: '#fef9c3',
            };
          } else if (isCompleted) {
            diskStyle = {
              background: 'linear-gradient(180deg, #4ade80 0%, #059669 100%)',
              boxShadow: `0 ${depthPx}px 0 #065f46, 0 0 24px rgba(16, 185, 129, 0.58)`,
              borderColor: '#bbf7d0',
            };
          } else if (isInProgress || isCurrentTarget) {
            diskStyle = {
              background: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)',
              boxShadow: `0 ${depthPx}px 0 #075985, 0 0 34px rgba(56, 189, 248, 0.8)`,
              borderColor: '#e0f2fe',
            };
          } else if (stage.isBoss && !isLocked) {
            diskStyle = {
              background: 'linear-gradient(180deg, #c084fc 0%, #6d28d9 100%)',
              boxShadow: `0 ${depthPx}px 0 #4c1d95, 0 0 28px rgba(168, 85, 247, 0.65)`,
              borderColor: '#f3e8ff',
            };
          } else if (!isLocked) {
            diskStyle = {
              background: `linear-gradient(180deg, ${world.biome.primary} 0%, ${world.biome.secondary} 100%)`,
              boxShadow: `0 ${depthPx}px 0 #0f172a, 0 10px 20px rgba(0,0,0,0.45)`,
              borderColor: 'rgba(255,255,255,0.45)',
            };
          }

          const handleNodeClick = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (didDragRef.current) return;
            userInteractedRef.current = true;
            setFocusedStageKey(stage.stageKey);
            const targetNodeIdx = layout.nodes.findIndex(
              (n) => n.stage.stageKey === stage.stageKey
            );
            if (targetNodeIdx >= 0) {
              focusOnNode(targetNodeIdx, true);
            }
            onSelectStage(stage.stageKey);
          };

          const showCard = isHighlighted || isCurrentTarget;

          return (
            <div
              key={stage.stageKey}
              className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                isHighlighted ? 'z-30' : isCurrentTarget ? 'z-[25]' : 'z-20'
              }`}
              style={{ left: `${x}px`, top: `${y}px` }}
            >
              <div
                className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-black/48 blur-[2px] pointer-events-none ${
                  isSubStage ? '-bottom-2 w-[54px] h-3.5' : '-bottom-3 w-[78px] h-5'
                }`}
              />

              {(isCurrentTarget || isInProgress) && (
                <span
                  className={`rk-map-node-pulse absolute rounded-full pointer-events-none ${
                    isSubStage ? '-inset-2.5' : '-inset-3.5'
                  }`}
                />
              )}

              {isInProgress && (
                <svg
                  viewBox="0 0 92 92"
                  className={`absolute -rotate-90 pointer-events-none ${
                    isSubStage
                      ? '-inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)]'
                      : '-inset-3 w-[calc(100%+24px)] h-[calc(100%+24px)]'
                  }`}
                >
                  <circle
                    cx="46"
                    cy="46"
                    r="42"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth={isSubStage ? '5.5' : '4.5'}
                  />
                  <circle
                    cx="46"
                    cy="46"
                    r="42"
                    fill="none"
                    stroke="#7dd3fc"
                    strokeWidth={isSubStage ? '6' : '5'}
                    strokeLinecap="round"
                    strokeDasharray={`${2 * Math.PI * 42}`}
                    strokeDashoffset={`${2 * Math.PI * 42 * (1 - stage.progressPercent / 100)}`}
                  />
                </svg>
              )}

              {isCurrentTarget ? (
                <ExplorerPawnMarker isBoss={stage.isBoss} isSubStage={isSubStage} />
              ) : isSpecialist || stage.isBoss ? (
                <div
                  className={`rk-map-float absolute left-1/2 -translate-x-1/2 pointer-events-none ${
                    isSubStage ? '-top-7' : '-top-9'
                  }`}
                >
                  {stage.isBoss ? (
                    <Trophy
                      size={28}
                      className={
                        isLocked
                          ? 'text-slate-400/65'
                          : 'text-amber-300 fill-amber-400/40 drop-shadow-[0_0_14px_rgba(251,191,36,0.9)]'
                      }
                    />
                  ) : (
                    <Crown
                      size={isSubStage ? 18 : 25}
                      className="text-amber-300 fill-amber-400 drop-shadow-[0_0_14px_rgba(251,191,36,0.95)]"
                    />
                  )}
                </div>
              ) : null}

              {/* Disco 2.5D (68px Módulo Principal | 46px Subfase/Divisão) */}
              <button
                type="button"
                data-map-node="true"
                onClick={handleNodeClick}
                className={`relative rounded-full border-2 flex flex-col items-center justify-center transition-transform cursor-pointer active:translate-y-1 ${
                  isSubStage ? 'w-[46px] h-[46px]' : 'w-[68px] h-[68px]'
                } ${isHighlighted ? 'scale-110 ring-4 ring-white/85' : 'hover:scale-105'}`}
                style={diskStyle}
                title={stage.title}
              >
                <span
                  className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-white/30 blur-[1px] pointer-events-none ${
                    isSubStage ? 'top-1 w-5 h-1.5' : 'top-1.5 w-8 h-2.5'
                  }`}
                />

                {isLocked ? (
                  <Lock size={isSubStage ? 15 : 21} className="text-slate-200/80" />
                ) : isCompleted || isSpecialist ? (
                  <Check
                    size={isSubStage ? 19 : 26}
                    strokeWidth={3.2}
                    className={isSpecialist ? 'text-slate-950' : 'text-white'}
                  />
                ) : stage.isBoss ? (
                  <Flame size={24} className="text-white" />
                ) : (
                  <span
                    className={`font-black text-white tracking-tight drop-shadow ${
                      isSubStage ? 'text-xs' : 'text-lg'
                    }`}
                  >
                    {nodeNumber}
                  </span>
                )}

                {!isLocked && (
                  <div
                    className={`absolute left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-full bg-[#091322]/95 border border-white/20 shadow-lg ${
                      isSubStage ? '-bottom-2.5 px-1.5 py-0.5' : '-bottom-3.5 px-2 py-0.5'
                    }`}
                  >
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        size={isSubStage ? 8 : 10}
                        className={
                          s <= stage.stars
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-400/55'
                        }
                      />
                    ))}
                  </div>
                )}
              </button>

              {/* Card sempre visível apenas na fase atual; demais fases só ao clicar */}
              {showCard && (
                <button
                  type="button"
                  data-map-node="true"
                  onClick={handleNodeClick}
                  className={`absolute top-1/2 -translate-y-1/2 w-[235px] text-left px-3.5 py-2.5 rounded-2xl border shadow-[0_14px_28px_rgba(0,0,0,0.5)] transition-colors cursor-pointer ${
                    labelOnRight ? 'left-[calc(100%+16px)]' : 'right-[calc(100%+16px)]'
                  } ${
                    isHighlighted
                      ? 'bg-[#081526]/95 border-cyan-400/90 ring-1 ring-cyan-400/40'
                      : isLocked
                      ? 'bg-[#091322]/82 border-white/12 opacity-90 hover:opacity-100'
                      : 'bg-[#091628]/92 border-white/25 hover:border-white/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-0.5">
                    <span
                      className={`text-[9px] font-black uppercase tracking-[0.14em] ${
                        stage.isBoss
                          ? 'text-amber-300'
                          : isBranch
                          ? 'text-purple-300'
                          : isSubStage
                          ? 'text-sky-300'
                          : 'text-cyan-300'
                      }`}
                    >
                      {stage.isBoss
                        ? 'DESAFIO BOSS'
                        : isBranch
                        ? `ROTA EXTRA • ${nodeNumber}`
                        : isSubStage
                        ? `SUBFASE • ${nodeNumber}`
                        : `FASE ${nodeNumber}`}
                    </span>
                    {isInProgress && (
                      <span className="text-[10px] font-black text-sky-300 tabular-nums">
                        {stage.progressPercent}%
                      </span>
                    )}
                    {isCompleted && stage.bestAccuracy > 0 && (
                      <span className="text-[10px] font-black text-emerald-400 tabular-nums">
                        {stage.bestAccuracy}%
                      </span>
                    )}
                    {isSpecialist && (
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-300 text-[9px] font-black">
                        ESP
                      </span>
                    )}
                  </div>

                  {parentLabel && (
                    <p className="text-[10px] font-semibold text-slate-400 truncate mb-0.5">
                      {parentLabel}
                    </p>
                  )}

                  <p className="text-xs font-bold text-white leading-snug line-clamp-2">
                    {shortTitle}
                  </p>

                  {isInProgress && (
                    <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden mt-1.5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300"
                        style={{ width: `${stage.progressPercent}%` }}
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px] text-slate-300/80 font-semibold">
                    <div className="flex items-center gap-2.5">
                      {stage.totalQuestions > 0 && (
                        <span className="flex items-center gap-1">
                          <Target size={10} className="text-sky-400" />
                          {isInProgress
                            ? `${stage.answeredQuestions}/${stage.totalQuestions}Q`
                            : `${stage.totalQuestions}Q`}
                        </span>
                      )}
                      {stage.totalFlashcards > 0 && (
                        <span className="flex items-center gap-1">
                          <Zap size={10} className="text-orange-400" />
                          {isInProgress
                            ? `${stage.reviewedFlashcards}/${stage.totalFlashcards}F`
                            : `${stage.totalFlashcards}F`}
                        </span>
                      )}
                    </div>
                    {!isLocked && onLaunchStage && (
                      <span className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/15 text-[8.5px] font-black text-cyan-200 tracking-wide">
                        Enter ↵
                      </span>
                    )}
                  </div>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* ATMOSFERA LEVE POR BIOMA (ESTÁTICA E ZERO-FLICKER NO APK, ANIMADA NO DESKTOP) */}
      <IslandAtmosphereOverlay
        theme={islandTheme}
        paused={isDragging}
        staticMode={isLowOverheadDevice}
      />

      {/* MINIMAPA RADAR VIVO E CLICÁVEL (DESKTOP) */}
      <GamifiedMapMinimap
        layout={layout}
        cam={cam}
        themeBackdrop={themeBackdrop}
        viewportSize={{
          width: viewportSize.width || 960,
          height: viewportSize.height || 700,
        }}
        firstCurrentIdx={firstCurrentIdx}
        accentColor={world.biome.primary}
        onJumpToWorldPoint={(wx, wy) => flyToPoint(wx, wy, cam.scale, true, 0.5)}
      />

      {/* CONTROLES DE CÂMERA (MOBILE: ZOOM À ESQ, SETAS AO CENTRO, FASE ATUAL À DIR | DESKTOP: DIREITA) */}
      <div
        data-map-control="true"
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 inset-x-3 sm:inset-x-auto sm:right-4 z-30 flex items-center justify-between sm:justify-end gap-2 pointer-events-none"
      >
        {/* Controle de Zoom */}
        <div data-map-hud="zoom-group" className="pointer-events-auto flex items-center bg-[#091526]/88 border border-white/15 rounded-full p-1 backdrop-blur-xl shadow-xl">
          <button
            type="button"
            onClick={() => handleZoomStep(-0.18)}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            title="Afastar zoom"
          >
            <ZoomOut size={15} />
          </button>
          <span className="text-[10px] font-black text-slate-300 px-1 sm:px-1.5 tabular-nums">
            {Math.round(cam.scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomStep(0.18)}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            title="Aproximar zoom"
          >
            <ZoomIn size={15} />
          </button>
        </div>

        {/* Setas sutis de navegação entre fases no centro inferior (Mobile < 640px) */}
        {layout.nodes.length > 1 && (
          <div data-map-hud="zoom-group" className="pointer-events-auto flex sm:hidden items-center bg-[#091526]/88 border border-white/15 rounded-full p-1 backdrop-blur-xl shadow-xl">
            <button
              type="button"
              onClick={() => stepStageNavigation(-1, 'mobile_button')}
              disabled={activeFocusIdx <= 0}
              className="w-7 h-7 rounded-full hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              title="Fase anterior"
              aria-label="Fase anterior"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-[10px] font-black text-slate-300 px-1.5 tabular-nums">
              {String(Math.max(0, activeFocusIdx) + 1).padStart(2, '0')}/{layout.nodes.length}
            </span>
            <button
              type="button"
              onClick={() => stepStageNavigation(1, 'mobile_button')}
              disabled={activeFocusIdx >= layout.nodes.length - 1}
              className="w-7 h-7 rounded-full hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
              title="Próxima fase"
              aria-label="Próxima fase"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}

        {/* Botão Fase Atual */}
        {firstCurrentIdx >= 0 && (
          <button
            type="button"
            data-map-hud="current-stage"
            onClick={handleCenterCurrent}
            className="pointer-events-auto h-9 sm:h-10 px-3 sm:px-3.5 rounded-full bg-[#091526]/90 hover:bg-[#0e213b] border border-cyan-400/40 text-cyan-300 text-xs font-bold flex items-center gap-1.5 shadow-xl backdrop-blur-xl cursor-pointer transition-all"
            title="Focar na fase atual"
          >
            <Navigation size={13} className="fill-cyan-300/20" />
            <span className="hidden sm:inline">Fase atual</span>
          </button>
        )}
      </div>

      {/* Setas sutis no centro inferior para Tablets (640px a 1023px) */}
      {layout.nodes.length > 1 && (
        <div
          data-map-control="true"
          data-map-hud="zoom-group"
          onPointerDown={(e) => e.stopPropagation()}
          className="hidden sm:flex lg:hidden absolute bottom-4 left-1/2 -translate-x-1/2 z-30 items-center bg-[#091526]/88 border border-white/15 rounded-full p-1 backdrop-blur-xl shadow-xl"
        >
          <button
            type="button"
            onClick={() => stepStageNavigation(-1, 'mobile_button')}
            disabled={activeFocusIdx <= 0}
            className="w-8 h-8 rounded-full hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            title="Fase anterior"
            aria-label="Fase anterior"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-[10px] font-black text-slate-300 px-2 tabular-nums">
            {String(Math.max(0, activeFocusIdx) + 1).padStart(2, '0')}/{layout.nodes.length}
          </span>
          <button
            type="button"
            onClick={() => stepStageNavigation(1, 'mobile_button')}
            disabled={activeFocusIdx >= layout.nodes.length - 1}
            className="w-8 h-8 rounded-full hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            title="Próxima fase"
            aria-label="Próxima fase"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* ROSA DOS VENTOS CLICÁVEL (VISÃO PANORÂMICA DA ILHA) */}
      <button
        type="button"
        data-map-control="true"
        data-map-hud="compass"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={fitWholeIsland}
        className="hidden sm:flex absolute bottom-14 left-4 z-30 w-16 h-16 rounded-full overflow-hidden p-0 items-center justify-center bg-[#071324] hover:bg-[#0b1d36] border-2 border-[#111827] shadow-[0_10px_28px_rgba(0,0,0,0.55)] cursor-pointer transition-transform hover:scale-105 active:scale-95"
        title="Ver ilha inteira (Panorama)"
      >
        <svg width="100%" height="100%" viewBox="0 0 64 64" fill="none">
          {/* Anel circular externo preto de alto contraste */}
          <circle cx="32" cy="32" r="26" stroke="#111827" strokeWidth="12" />
          {/* Filete dourado interno separando o anel preto do mostrador */}
          <circle cx="32" cy="32" r="20" stroke="#f59e0b" strokeWidth="1.1" strokeOpacity="0.85" />
          {/* Trilha pontilhada discreta no mostrador */}
          <circle
            cx="32"
            cy="32"
            r="15.2"
            stroke="currentColor"
            strokeWidth="0.85"
            strokeDasharray="2.4 2.4"
            strokeOpacity="0.24"
          />

          {/* Marcadores colaterais sutis (NE, SE, SO, NO) no anel preto */}
          <circle cx="50.4" cy="13.6" r="1.1" fill="#fbbf24" opacity="0.72" />
          <circle cx="50.4" cy="50.4" r="1.1" fill="#fbbf24" opacity="0.72" />
          <circle cx="13.6" cy="50.4" r="1.1" fill="#fbbf24" opacity="0.72" />
          <circle cx="13.6" cy="13.6" r="1.1" fill="#fbbf24" opacity="0.72" />

          {/* Pontas colaterais da Rosa dos Ventos */}
          <path d="M32 32 L40.5 23.5 L34.8 32 Z" fill="#92400e" />
          <path d="M32 32 L40.5 40.5 L32 34.8 Z" fill="#92400e" />
          <path d="M32 32 L23.5 40.5 L29.2 32 Z" fill="#92400e" />
          <path d="M32 32 L23.5 23.5 L32 29.2 Z" fill="#92400e" />

          {/* Pontas cardeais douradas (cor original preservada + contorno sutil) */}
          <path
            d="M32 13.2 L35.6 28.4 L32 32 L28.4 28.4 Z"
            fill="#fde047"
            stroke="#92400e"
            strokeWidth="0.65"
            strokeLinejoin="round"
          />
          <path
            d="M32 50.8 L35.6 35.6 L32 32 L28.4 35.6 Z"
            fill="#b45309"
            stroke="#78350f"
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <path
            d="M50.8 32 L35.6 35.6 L32 32 L35.6 28.4 Z"
            fill="#f59e0b"
            stroke="#92400e"
            strokeWidth="0.55"
            strokeLinejoin="round"
          />
          <path
            d="M13.2 32 L28.4 35.6 L32 32 L28.4 28.4 Z"
            fill="#d97706"
            stroke="#92400e"
            strokeWidth="0.55"
            strokeLinejoin="round"
          />

          {/* Eixo central */}
          <circle cx="32" cy="32" r="2.8" fill="#fffbeb" stroke="#78350f" strokeWidth="1.1" />

          {/* Pontos cardeais cravados no anel preto */}
          <text
            x="32"
            y="6.4"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#fde047"
            fontSize="7.5"
            fontWeight="900"
          >
            N
          </text>
          <text
            x="32"
            y="58.2"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#f8fafc"
            fontSize="7"
            fontWeight="800"
          >
            S
          </text>
          <text
            x="58"
            y="32.2"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#f8fafc"
            fontSize="7"
            fontWeight="800"
          >
            L
          </text>
          <text
            x="6"
            y="32.2"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#f8fafc"
            fontSize="7"
            fontWeight="800"
          >
            O
          </text>
        </svg>
      </button>

      {/* Banner discreto durante o voo suave para uma ilha vizinha */}
      {travelingWorld && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-4 py-2 rounded-full bg-[#071526]/92 border border-cyan-400/50 text-cyan-200 text-xs font-black tracking-wide shadow-[0_10px_28px_rgba(0,0,0,0.55)] backdrop-blur-xl pointer-events-none animate-in fade-in duration-150">
          <Compass size={14} className="animate-spin text-amber-300" />
          Navegando para {travelingWorld.name}...
        </div>
      )}

      {/* Botão Panorama no Mobile (mostra a ilha inteira + miniaturas das ilhas vizinhas) */}
      <button
        type="button"
        data-map-control="true"
        data-map-hud="islands"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={fitWholeIsland}
        className="flex sm:hidden absolute top-3.5 left-3 z-30 h-9 px-3 rounded-full items-center gap-1.5 bg-[#071324]/85 hover:bg-[#0b1d36]/95 border border-amber-300/35 text-amber-200 text-[11px] font-black backdrop-blur-md shadow-lg cursor-pointer active:scale-95"
        title="Ver arquipélago e ilhas vizinhas"
      >
        <Compass size={14} className="text-amber-300" />
        <span>{neighborWorlds.length > 0 ? 'Ilhas' : 'Mapa'}</span>
      </button>

    </div>
  );
}