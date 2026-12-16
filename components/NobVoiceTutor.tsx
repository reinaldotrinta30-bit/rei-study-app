'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Mic,
  Square,
  Loader2,
  X,
  MessageSquareText,
  ChevronDown,
  Send,
  WifiOff,
  Headphones,
  Sparkles,
  AlertCircle,
  RotateCcw,
  GripVertical,
  Minimize2,
  Maximize2,
  Radio,
} from 'lucide-react';
import {
  NOB_MODE_META,
  NOB_PROVIDER_OPTIONS,
  NobProvider,
  NobTutorContext,
  NobTutorMessage,
  NobTutorMode,
  resolveNobTutorMode,
} from '../utils/nobQuestionTutor';
import {
  NobHeadsetAction,
  NobVoiceEngine,
  NobVoiceEngineKind,
  NobVoiceError,
  NobVoicePreferences,
  NobVoiceState,
  createNobVoiceEngine,
  loadNobVoicePreferences,
  saveNobVoicePreferences,
  unlockNobAudioPlayback,
} from '../utils/nobVoiceEngine';
import {
  NobVoicePlayerActions,
  buildSpokenItemText,
  parseNobVoiceCommand,
} from '../utils/nobVoiceCommands';
import {
  abandonNativeAudioFocus,
  requestNativeMediaFocus,
  startNativeBackgroundSession,
  stopNativeBackgroundSession,
} from '../utils/nobNativeAudioBridge';
import { setPlayerSoundMutedByVoice } from '../utils/playerSkins';
import NobTutorDbActions, { NobTutorDbActionsHandle } from './NobTutorDbActions';

// ============================================================================
// PILHA DE BACK BUTTON (ANDROID / CAPACITOR) COMPARTILHADA COM OS PLAYERS
// ============================================================================

let activeNobBackConsumer: (() => boolean) | null = null;

/**
 * Gera uma URL de áudio WAV silencioso (1s, 8kHz mono PCM) para manter a
 * MediaSession ativa no Android WebView e garantir que toques no fone Bluetooth
 * caiam sempre no NOB (em vez de abrir outro app de música).
 */
function createSilentMediaAnchorUrl(): string | null {
  if (typeof window === 'undefined' || typeof Blob === 'undefined') return null;
  try {
    const sampleRate = 8000;
    const dataSize = sampleRate; // 1 segundo em 8-bit mono
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const writeStr = (offset: number, s: string) => {
      for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);
    new Uint8Array(buffer, 44).fill(128); // silêncio exato em PCM 8-bit unsigned

    return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  } catch {
    return null;
  }
}

/**
 * Permite que os players (Etapa 4) consultem no listener do `@capacitor/app`
 * se o Tutor por Voz do NOB consumiu o gesto/botão Voltar (fechando a gaveta
 * ou o mini-dock antes de fechar o player).
 */
export function consumeNobVoiceBack(): boolean {
  if (!activeNobBackConsumer) return false;
  return activeNobBackConsumer();
}

// ============================================================================
// BOTÃO ULTRA-DISCRETO PARA O CABEÇALHO/TOOLBAR DOS PLAYERS (Usado na Etapa 4)
// ============================================================================

export interface NobVoiceTriggerButtonProps {
  active: boolean;
  onClick: () => void;
  title?: string;
  compact?: boolean;
  className?: string;
}

export function NobVoiceTriggerButton({
  active,
  onClick,
  title = 'Tutor por Voz NOB',
  compact = false,
  className = '',
}: NobVoiceTriggerButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-active={active ? 'true' : 'false'}
      title={title}
      aria-label={title}
      className={`rk-vt-trigger inline-flex items-center justify-center gap-1.5 rounded-lg border transition-all cursor-pointer select-none ${
        compact ? 'h-8 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
      } font-bold ${
        active
          ? 'bg-[#00a8e1]/20 border-[#00a8e1] text-[#00a8e1] shadow-[0_0_12px_rgba(0,168,225,0.28)]'
          : 'bg-fundo/60 border-borda text-opaco hover:text-[#00a8e1] hover:border-[#00a8e1]/45 hover:bg-[#00a8e1]/10'
      } ${className}`}
    >
      <Mic size={14} className={active ? 'animate-pulse' : ''} />
      {!compact && <span className="hidden sm:inline">NOB</span>}
    </button>
  );
}

// ============================================================================
// COMPONENTE PRINCIPAL: ORBE / MINI-DOCK FLUTUANTE + GAVETA SOB DEMANDA
// ============================================================================

export interface NobVoiceDrawerActionsParams {
  messages: NobTutorMessage[];
  context: NobTutorContext;
  provider: NobProvider;
  isBusy: boolean;
}

export interface NobVoiceTutorProps {
  isOpen: boolean;
  onClose: () => void;
  context: NobTutorContext;
  /**
   * Override opcional das ações no rodapé da gaveta.
   * Quando omitido, usa automaticamente NobTutorDbActions (Anexar ao Comentário / Virar Flashcard).
   */
  renderDrawerActions?: (params: NobVoiceDrawerActionsParams) => React.ReactNode;
  playerActions?: NobVoicePlayerActions;
  onExplanationUpdated?: (updatedExplanationHtml: string, itemId: string) => void;
  onFlashcardCreated?: (newCardId: string) => void;
  onAudioActivityChange?: (active: boolean) => void;
}

export default function NobVoiceTutor({
  isOpen,
  onClose,
  context,
  renderDrawerActions,
  playerActions,
  onExplanationUpdated,
  onFlashcardCreated,
  onAudioActivityChange,
}: NobVoiceTutorProps) {
  const engineRef = useRef<NobVoiceEngine | null>(null);
  const activeItemIdRef = useRef<string>(context.itemId);
  const hadGlobalModalRef = useRef<boolean>(false);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  // === POSIÇÃO FLUTUANTE MÓVEL DO MINI-DOCK (ARRASTÁVEL) ===
  const DOCK_POS_STORAGE_KEY = 'reino_nob_voice_dock_pos_v1';
  const dockRef = useRef<HTMLDivElement>(null);
  const dockPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originLeft: number;
    originTop: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);

  const [dockPos, setDockPos] = useState<{ x: number; y: number } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(DOCK_POS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
        return { x: parsed.x, y: parsed.y };
      }
    } catch {}
    return null;
  });
  const [isDraggingDock, setIsDraggingDock] = useState(false);
  const [isOrbOnly, setIsOrbOnly] = useState(false);
  const isOrbOnlyRef = useRef(false);
  const suppressOrbClickRef = useRef(false);

  useEffect(() => {
    dockPosRef.current = dockPos;
  }, [dockPos]);

  useEffect(() => {
    isOrbOnlyRef.current = isOrbOnly;
  }, [isOrbOnly]);

  const clampDockPosition = useCallback((x: number, y: number, w?: number, h?: number) => {
    if (typeof window === 'undefined') return { x, y };
    const margin = 8;
    const rect = dockRef.current?.getBoundingClientRect();
    const width = w ?? rect?.width ?? 280;
    const height = h ?? rect?.height ?? 60;
    const maxX = Math.max(margin, window.innerWidth - width - margin);
    const maxY = Math.max(margin, window.innerHeight - height - margin);
    return {
      x: Math.round(Math.min(Math.max(x, margin), maxX)),
      y: Math.round(Math.min(Math.max(y, margin), maxY)),
    };
  }, []);

  // Reajusta o dock para dentro da tela ao abrir, alternar Só Orbe, redimensionar ou girar o aparelho
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const ensureInsideViewport = () => {
      if (!dockPosRef.current) return;
      const clamped = clampDockPosition(dockPosRef.current.x, dockPosRef.current.y);
      if (clamped.x !== dockPosRef.current.x || clamped.y !== dockPosRef.current.y) {
        setDockPos(clamped);
      }
    };
    const raf = requestAnimationFrame(ensureInsideViewport);
    window.addEventListener('resize', ensureInsideViewport);
    window.addEventListener('orientationchange', ensureInsideViewport);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', ensureInsideViewport);
      window.removeEventListener('orientationchange', ensureInsideViewport);
    };
  }, [isOpen, isOrbOnly, clampDockPosition]);

  const handleDockPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('select, input, textarea')) return;

    const clickedButton = targetEl.closest('button');
    // No modo expandido, os botões não iniciam arraste.
    // No modo "Só Orbe", o próprio Orbe permite toque curto (falar) OU arraste (mover).
    const isDraggableOrb = Boolean(clickedButton?.classList.contains('rk-vt-orb') && isOrbOnlyRef.current);
    if (clickedButton && !isDraggableOrb) return;

    const rect = dockRef.current?.getBoundingClientRect();
    if (!rect) return;

    // Captura imediata fora do botão; no Orbe só captura após cruzar o limiar de arraste
    if (!isDraggableOrb) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }

    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
  }, []);

  const handleDockPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;

      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) {
        drag.moved = true;
        setIsDraggingDock(true);
        try {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        } catch {}
      }

      const next = clampDockPosition(
        drag.originLeft + dx,
        drag.originTop + dy,
        drag.width,
        drag.height
      );
      setDockPos(next);
    },
    [clampDockPosition]
  );

  const handleDockPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (drag.moved) {
      suppressOrbClickRef.current = true;
      setTimeout(() => {
        suppressOrbClickRef.current = false;
      }, 90);

      if (dockPosRef.current && typeof window !== 'undefined') {
        try {
          localStorage.setItem(DOCK_POS_STORAGE_KEY, JSON.stringify(dockPosRef.current));
        } catch {}
      }
    }

    dragStateRef.current = null;
    setIsDraggingDock(false);
  }, []);

  const handleDockResetPosition = useCallback(() => {
    setDockPos(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(DOCK_POS_STORAGE_KEY);
      } catch {}
    }
  }, []);

  // === POSICIONAMENTO ADAPTATIVO DA GAVETA DE TEXTO NO DESKTOP (>= 768px) ===
  const [desktopDrawer, setDesktopDrawer] = useState<{
    style: React.CSSProperties;
    placement: 'above' | 'below';
  } | null>(null);

  const computeDesktopDrawerLayout = useCallback((): {
    style: React.CSSProperties;
    placement: 'above' | 'below';
  } | null => {
    if (typeof window === 'undefined' || window.innerWidth < 768) return null;
    const rect = dockRef.current?.getBoundingClientRect();
    if (!rect) return null;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 12;
    const drawerWidth = Math.min(410, vw - margin * 2);

    const spaceAbove = Math.max(0, rect.top - gap - margin);
    const spaceBelow = Math.max(0, vh - rect.bottom - gap - margin);
    const preferredMaxH = Math.round(vh * 0.68);

    // Prefere abrir acima; se a barra estiver próxima do topo, abre logo abaixo
    const openBelow = spaceAbove < 300 && spaceBelow > spaceAbove;

    const dockCenterX = rect.left + rect.width / 2;
    const left = Math.round(
      Math.min(Math.max(dockCenterX - drawerWidth / 2, margin), vw - drawerWidth - margin)
    );

    if (openBelow) {
      const top = Math.round(rect.bottom + gap);
      const maxHeight = Math.max(180, Math.min(preferredMaxH, spaceBelow));
      return {
        placement: 'below',
        style: {
          position: 'fixed',
          left: `${left}px`,
          top: `${top}px`,
          bottom: 'auto',
          width: `${drawerWidth}px`,
          maxHeight: `${maxHeight}px`,
        },
      };
    }

    const bottom = Math.round(vh - (rect.top - gap));
    const maxHeight = Math.max(180, Math.min(preferredMaxH, spaceAbove));
    return {
      placement: 'above',
      style: {
        position: 'fixed',
        left: `${left}px`,
        bottom: `${bottom}px`,
        top: 'auto',
        width: `${drawerWidth}px`,
        maxHeight: `${maxHeight}px`,
      },
    };
  }, []);

  const [norteadorUnlocked, setNorteadorUnlocked] = useState(false);
  const effectiveContext = React.useMemo<NobTutorContext>(
    () => ({
      ...context,
      norteadorUnlocked: Boolean(context.norteadorUnlocked || norteadorUnlocked),
    }),
    [context, norteadorUnlocked]
  );

  const [voiceState, setVoiceState] = useState<NobVoiceState>('idle');
  const [mode, setMode] = useState<NobTutorMode>(() => resolveNobTutorMode(effectiveContext));
  const [messages, setMessages] = useState<NobTutorMessage[]>([]);
  const [partialTranscript, setPartialTranscript] = useState('');
  const [errorInfo, setErrorInfo] = useState<NobVoiceError | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );

  // Gaveta fechada por padrão (zero poluição visual)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [modeToast, setModeToast] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<NobVoicePreferences>(() => loadNobVoicePreferences());

  // Refs sempre atualizadas para os comandos de voz sem recriar o motor
  const contextRef = useRef<NobTutorContext>(effectiveContext);
  const playerActionsRef = useRef<NobVoicePlayerActions | undefined>(playerActions);
  const messagesRef = useRef<NobTutorMessage[]>(messages);
  const dbActionsRef = useRef<NobTutorDbActionsHandle | null>(null);
  const keepOpenOnNextItemRef = useRef(false);
  const lastConfirmAdvanceAtRef = useRef<number>(0);
  const commandToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    contextRef.current = effectiveContext;
  }, [effectiveContext]);

  useEffect(() => {
    playerActionsRef.current = playerActions;
  }, [playerActions]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const showQuickToast = useCallback((text: string, ms = 2600) => {
    if (commandToastTimerRef.current) clearTimeout(commandToastTimerRef.current);
    setModeToast(text);
    commandToastTimerRef.current = setTimeout(() => {
      setModeToast(null);
      commandToastTimerRef.current = null;
    }, ms);
  }, []);

  const tryExecuteVoiceCommand = useCallback(
    async (rawUtterance: string): Promise<boolean> => {
      const engine = engineRef.current;
      const ctx = contextRef.current;
      const actions = playerActionsRef.current;
      if (!engine || !ctx) return false;

      const match = parseNobVoiceCommand(rawUtterance, ctx);
      if (!match) {
        // No Modo Comando (antes de responder e sem pedido explícito de dúvida),
        // economiza tokens e impede o LLM de dar explicações não solicitadas.
        if (resolveNobTutorMode(ctx) === 'comando') {
          showQuickToast('Modo Comando ativo');
          await engine.speakDirect(
            'Modo comando ativo. Diga ler enunciado, ler alternativas, marcar, descartar ou confirmar. Se precisar de ajuda, diga: estou com dúvida.'
          );
          return true;
        }
        return false;
      }

      showQuickToast(match.label);

      if (match.blockedSpeech) {
        await engine.speakDirect(match.blockedSpeech);
        return true;
      }

      const act = match.action;

      switch (act.type) {
        case 'read_item':
          await engine.speakDirect(buildSpokenItemText(ctx, 'item'));
          return true;

        case 'read_options':
          await engine.speakDirect(buildSpokenItemText(ctx, 'options'));
          return true;

        case 'read_single_option':
          await engine.speakDirect(buildSpokenItemText(ctx, 'single_option', act.optionId));
          return true;

        case 'read_full':
          await engine.speakDirect(buildSpokenItemText(ctx, 'full'));
          return true;

        case 'read_explanation':
          await engine.speakDirect(buildSpokenItemText(ctx, 'explanation'));
          return true;

        case 'read_back':
          await engine.speakDirect(buildSpokenItemText(ctx, 'back'));
          return true;

        case 'select_option':
          if (actions?.onSelectOption) {
            actions.onSelectOption(act.optionId);
            const spokenChoice =
              ctx.itemKind === 'true_false'
                ? act.optionId === 'C'
                  ? 'Marcado como Certo.'
                  : 'Marcado como Errado.'
                : `Letra ${act.optionId} marcada.`;
            await engine.speakDirect(spokenChoice);
            return true;
          }
          return false;

        case 'select_and_confirm':
          if (actions?.onConfirmAnswer) {
            actions.onSelectOption?.(act.optionId);
            const confirmed = await Promise.resolve(actions.onConfirmAnswer(act.optionId));
            if (confirmed === false) {
              await engine.speakDirect('Não foi possível confirmar esta opção.');
              return true;
            }
            const official = String(ctx.correctAnswer?.[0] || '').toUpperCase();
            const feedback =
              official && official === act.optionId
                ? 'Confirmado. Você acertou!'
                : official
                ? `Confirmado. O gabarito é ${ctx.itemKind === 'true_false' ? (official === 'C' ? 'Certo' : 'Errado') : `letra ${official}`}.`
                : 'Resposta confirmada.';
            await engine.speakDirect(feedback);
            return true;
          }
          return false;

        case 'confirm_and_next':
          if (actions?.onConfirmAnswer) {
            const targetOpt = (act.optionId || ctx.selectedAnswer || '').toUpperCase();
            if (!targetOpt) {
              await engine.speakDirect('Escolha uma alternativa primeiro.');
              return true;
            }
            if (act.optionId) {
              actions.onSelectOption?.(targetOpt);
            }
            const confirmed = await Promise.resolve(actions.onConfirmAnswer(targetOpt));
            if (confirmed === false) {
              await engine.speakDirect('Não foi possível confirmar esta opção.');
              return true;
            }

            const official = String(ctx.correctAnswer?.[0] || '').toUpperCase();
            const feedback =
              official && official === targetOpt
                ? 'Acertou! Próxima questão.'
                : official
                ? `Gabarito ${ctx.itemKind === 'true_false' ? (official === 'C' ? 'Certo' : 'Errado') : `letra ${official}`}. Próxima questão.`
                : 'Confirmado. Próxima questão.';

            // Aguarda o React consolidar responses/isAnswered e gravar a tentativa antes de avançar
            await new Promise((r) => setTimeout(r, 280));

            if (playerActionsRef.current?.onNextItem) {
              lastConfirmAdvanceAtRef.current = Date.now();
              keepOpenOnNextItemRef.current = true;
              await engine.interrupt({ resumeListening: false });
              playerActionsRef.current.onNextItem();
              setTimeout(() => {
                void engineRef.current?.speakDirect(feedback);
              }, 240);
            } else {
              await engine.speakDirect(feedback);
            }
            return true;
          }
          return false;

        case 'deselect_option':
          if (actions?.onDeselectOption) {
            actions.onDeselectOption();
            await engine.speakDirect('Desmarcado.');
            return true;
          }
          return false;

        case 'cross_out_option':
          if (actions?.onToggleCrossOut) {
            actions.onToggleCrossOut(act.optionId, true);
            const spoken =
              ctx.itemKind === 'true_false'
                ? `${act.optionId === 'C' ? 'Certo' : 'Errado'} descartado.`
                : `Letra ${act.optionId} descartada.`;
            await engine.speakDirect(spoken);
            return true;
          }
          return false;

        case 'restore_option':
          if (actions?.onToggleCrossOut) {
            actions.onToggleCrossOut(act.optionId, false);
            const spoken =
              ctx.itemKind === 'true_false'
                ? `${act.optionId === 'C' ? 'Certo' : 'Errado'} restaurado.`
                : `Letra ${act.optionId} restaurada.`;
            await engine.speakDirect(spoken);
            return true;
          }
          return false;

        case 'confirm_answer':
          if (actions?.onConfirmAnswer) {
            const chosen = String(ctx.selectedAnswer || '').toUpperCase();
            actions.onConfirmAnswer(chosen || undefined);
            const official = String(ctx.correctAnswer?.[0] || '').toUpperCase();
            const feedback =
              official && chosen && official === chosen
                ? 'Confirmado. Você acertou!'
                : official
                ? `Confirmado. O gabarito é ${ctx.itemKind === 'true_false' ? (official === 'C' ? 'Certo' : 'Errado') : `letra ${official}`}.`
                : 'Resposta confirmada.';
            await engine.speakDirect(feedback);
            return true;
          }
          return false;

        case 'activate_norteador': {
          const unlockedCtx: NobTutorContext = { ...ctx, norteadorUnlocked: true };
          contextRef.current = unlockedCtx;
          setNorteadorUnlocked(true);
          setMode('norteador');
          engine.updateContext(unlockedCtx);

          if (act.followUpText) {
            await engine.sendText(act.followUpText);
          } else {
            await engine.speakDirect('Modo norteador ativado. Qual é a sua dúvida?');
          }
          return true;
        }

        case 'flip_card':
          if (actions?.onFlipCard) {
            const wasFlipped = Boolean(ctx.isCardFlipped);
            actions.onFlipCard();
            await engine.speakDirect(wasFlipped ? 'Mostrando a frente.' : 'Carta virada.');
            return true;
          }
          return false;

        case 'review_flashcard':
          if (actions?.onReviewFlashcard) {
            keepOpenOnNextItemRef.current = true;
            await engine.interrupt({ resumeListening: false });
            actions.onReviewFlashcard(act.status);
            return true;
          }
          return false;

        case 'next_item':
          if (actions?.onNextItem) {
            keepOpenOnNextItemRef.current = true;
            await engine.interrupt({ resumeListening: false });
            actions.onNextItem();
            return true;
          }
          return false;

        case 'previous_item':
          if (actions?.onPreviousItem) {
            keepOpenOnNextItemRef.current = true;
            await engine.interrupt({ resumeListening: false });
            actions.onPreviousItem();
            return true;
          }
          return false;

        case 'toggle_attention':
          if (actions?.onToggleAttention) {
            actions.onToggleAttention();
            await engine.speakDirect('Marcação de atenção atualizada.');
            return true;
          }
          return false;

        case 'append_comment': {
          const hasReply = messagesRef.current.some(
            (m) => m.role === 'nob' && m.text.trim().length > 0
          );
          if (!hasReply) {
            await engine.speakDirect(
              'Converse comigo sobre esta questão primeiro para eu resumir no comentário.'
            );
            return true;
          }
          setIsOrbOnly(false);
          setIsDrawerOpen(true);
          setDesktopDrawer(computeDesktopDrawerLayout());
          setTimeout(() => {
            void dbActionsRef.current?.triggerAppendComment();
          }, 80);
          await engine.speakDirect('Resumindo e anexando ao comentário.');
          return true;
        }

        case 'create_flashcard': {
          const hasReply = messagesRef.current.some(
            (m) => m.role === 'nob' && m.text.trim().length > 0
          );
          if (!hasReply) {
            await engine.speakDirect(
              'Converse comigo sobre sua dúvida primeiro para eu criar o flashcard.'
            );
            return true;
          }
          setIsOrbOnly(false);
          setIsDrawerOpen(true);
          setDesktopDrawer(computeDesktopDrawerLayout());
          setTimeout(() => {
            void dbActionsRef.current?.triggerCreateFlashcard();
          }, 80);
          await engine.speakDirect('Gerando sugestão de flashcard na tela.');
          return true;
        }

        case 'open_text':
          setIsOrbOnly(false);
          setIsDrawerOpen(true);
          setDesktopDrawer(computeDesktopDrawerLayout());
          return true;

        case 'close_text':
          setIsDrawerOpen(false);
          return true;

        case 'close_nob':
          onClose();
          return true;

        default:
          return false;
      }
    },
    [computeDesktopDrawerLayout, onClose, showQuickToast]
  );

  const handleLiveToolCall = useCallback(
    async (name: string, args: Record<string, any>): Promise<Record<string, any>> => {
      const ctx = contextRef.current;
      const actions = playerActionsRef.current;
      if (!ctx) return { ok: false, error: 'Contexto indisponível.' };

      const normalizeOptionId = (raw: any): string => {
        const cleaned = String(raw || '')
          .trim()
          .toUpperCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (ctx.itemKind === 'true_false') {
          if (cleaned === 'C' || cleaned.startsWith('CERT') || cleaned.startsWith('VERD')) return 'C';
          if (cleaned === 'E' || cleaned.startsWith('ERR') || cleaned.startsWith('FALS')) return 'E';
        }
        const match = cleaned.match(/([A-E])\b/);
        return match ? match[1] : cleaned;
      };

      switch (name) {
        case 'select_option': {
          if (ctx.itemKind === 'flashcard') {
            return { ok: false, error: 'O item atual é um flashcard.' };
          }
          if (ctx.isAnswered) {
            return { ok: false, error: 'Esta questão já foi respondida.' };
          }
          const optId = normalizeOptionId(args?.optionId);
          const exists = (ctx.options || []).some(
            (o) => String(o.id).toUpperCase() === optId
          );
          if (!optId || !exists) {
            return {
              ok: false,
              error: `Alternativa "${args?.optionId || ''}" não existe nesta questão.`,
            };
          }
          if (!actions?.onSelectOption) {
            return { ok: false, error: 'Seleção não disponível nesta tela.' };
          }
          actions.onSelectOption(optId);
          showQuickToast(
            ctx.itemKind === 'true_false'
              ? optId === 'C'
                ? 'Marcado: Certo'
                : 'Marcado: Errado'
              : `Letra ${optId} marcada`
          );
          // Aguarda 1 ciclo de render do React para atualizar selectedOption antes de eventual confirm_answer
          await new Promise((r) => setTimeout(r, 110));
          return {
            ok: true,
            selectedOption: optId,
            mode: 'norteador',
            message:
              ctx.itemKind === 'true_false'
                ? `Opção ${optId === 'C' ? 'Certo' : 'Errado'} marcada na tela. Ainda NÃO foi confirmada (continue sem revelar o gabarito).`
                : `Letra ${optId} marcada na tela. Ainda NÃO foi confirmada (continue sem revelar o gabarito).`,
          };
        }

        case 'deselect_option': {
          if (ctx.itemKind === 'flashcard') {
            return { ok: false, error: 'O item atual é um flashcard.' };
          }
          if (ctx.isAnswered) {
            return { ok: false, error: 'Esta questão já foi confirmada.' };
          }
          if (!actions?.onDeselectOption) {
            return { ok: false, error: 'Desmarcar não disponível nesta tela.' };
          }
          actions.onDeselectOption();
          showQuickToast('Desmarcado');
          return { ok: true, message: 'Alternativa desmarcada na tela.' };
        }

        case 'toggle_cross_out': {
          if (ctx.itemKind === 'flashcard') {
            return { ok: false, error: 'Tesourinha disponível apenas em questões.' };
          }
          if (ctx.isAnswered) {
            return { ok: false, error: 'Esta questão já foi respondida.' };
          }
          const optId = normalizeOptionId(args?.optionId);
          const exists = (ctx.options || []).some(
            (o) => String(o.id).toUpperCase() === optId
          );
          if (!optId || !exists) {
            return { ok: false, error: `Alternativa "${args?.optionId || ''}" não existe.` };
          }
          if (!actions?.onToggleCrossOut) {
            return { ok: false, error: 'Tesourinha não disponível nesta tela.' };
          }
          const modeArg = args?.action === 'cross' ? true : args?.action === 'restore' ? false : undefined;
          actions.onToggleCrossOut(optId, modeArg);
          showQuickToast(modeArg === false ? `Restaurada: ${optId}` : `Tesourinha: ${optId}`);
          return {
            ok: true,
            optionId: optId,
            crossedOut: modeArg !== false,
            message:
              modeArg === false
                ? `Alternativa ${optId} restaurada na tela.`
                : `Alternativa ${optId} descartada com a tesourinha.`,
          };
        }

        case 'activate_norteador': {
          if (ctx.itemKind === 'flashcard' || ctx.isAnswered) {
            return { ok: true, mode: resolveNobTutorMode(ctx) };
          }
          const unlockedCtx: NobTutorContext = { ...ctx, norteadorUnlocked: true };
          contextRef.current = unlockedCtx;
          setNorteadorUnlocked(true);
          setMode('norteador');
          showQuickToast('Modo Norteador ativado');
          const official = (ctx.correctAnswer || []).join(', ').toUpperCase() || 'Não informado';
          return {
            ok: true,
            mode: 'norteador',
            hiddenReference: {
              correctAnswer: official,
              explanation: ctx.explanation || '',
            },
            message:
              'Modo Norteador ativado! Agora você pode tirar a dúvida do aluno com pistas socráticas curtas. TRAVA ANTI-SPOILER ATIVA: NUNCA revele o gabarito nem confirme se um chute está certo ou errado.',
          };
        }

        case 'confirm_answer': {
          if (ctx.itemKind === 'flashcard') {
            return { ok: false, error: 'O item atual é um flashcard.' };
          }
          if (ctx.isAnswered) {
            return { ok: false, error: 'A resposta já estava confirmada.' };
          }

          let chosen = ctx.selectedAnswer ? String(ctx.selectedAnswer).toUpperCase() : '';
          if (args?.optionId) {
            const requested = normalizeOptionId(args.optionId);
            const exists = (ctx.options || []).some(
              (o) => String(o.id).toUpperCase() === requested
            );
            if (!exists) {
              return {
                ok: false,
                error: `Alternativa "${args.optionId}" não existe nesta questão.`,
              };
            }
            if (requested !== chosen && actions?.onSelectOption) {
              actions.onSelectOption(requested);
              chosen = requested;
              // Garante que o state selectedOption do player seja atualizado antes de confirmar
              await new Promise((r) => setTimeout(r, 120));
            }
          }

          const latestCtx = contextRef.current;
          const latestActions = playerActionsRef.current;
          const finalSelected = chosen || latestCtx?.selectedAnswer || '';

          if (!finalSelected) {
            return {
              ok: false,
              error: 'Nenhuma alternativa foi marcada ainda. Peça ao aluno qual opção marcar.',
            };
          }
          if (!latestActions?.onConfirmAnswer) {
            return { ok: false, error: 'Confirmação não disponível nesta tela.' };
          }

          const confirmed = await Promise.resolve(
            latestActions.onConfirmAnswer(finalSelected.toUpperCase())
          );
          if (confirmed === false) {
            return { ok: false, error: 'Não foi possível confirmar a alternativa escolhida.' };
          }

          const official = String(latestCtx?.correctAnswer?.[0] || '').toUpperCase();
          const isCorrect = official ? finalSelected.toUpperCase() === official : null;

          showQuickToast(
            isCorrect === true
              ? 'Resposta confirmada ✓'
              : isCorrect === false
              ? 'Resposta confirmada ✗'
              : 'Resposta confirmada'
          );

          // Garante que o React e o WatermelonDB consolidem a confirmação antes de qualquer avanço
          await new Promise((r) => setTimeout(r, 260));

          const shouldAdvance = Boolean(args?.advanceToNext);
          if (shouldAdvance && playerActionsRef.current?.onNextItem) {
            lastConfirmAdvanceAtRef.current = Date.now();
            keepOpenOnNextItemRef.current = true;
            playerActionsRef.current.onNextItem();
            await new Promise((r) => setTimeout(r, 180));

            return {
              ok: true,
              selectedOption: finalSelected.toUpperCase(),
              correctAnswer: official || null,
              isCorrect,
              advancedToNext: true,
              mode: 'comando',
              message:
                'Resposta confirmada e salva com sucesso! O sistema já avançou para a próxima questão. Diga em 1 frase curta se acertou ou qual era o gabarito da anterior e aguarde o comando para a nova questão.',
            };
          }

          return {
            ok: true,
            selectedOption: finalSelected.toUpperCase(),
            correctAnswer: official || null,
            explanation: latestCtx?.explanation || '',
            isCorrect,
            mode: 'dialogo_livre',
            message:
              'Resposta confirmada na tela! Agora você está no MODO DIÁLOGO LIVRE e pode comentar o resultado, o gabarito e a justificativa.',
          };
        }

        case 'flip_card': {
          if (ctx.itemKind !== 'flashcard' || !actions?.onFlipCard) {
            return { ok: false, error: 'Ação disponível apenas em flashcards.' };
          }
          const nextFlipped = !ctx.isCardFlipped;
          actions.onFlipCard();
          showQuickToast(nextFlipped ? 'Carta virada' : 'Frente do card');
          return {
            ok: true,
            isCardFlipped: nextFlipped,
            mode: nextFlipped ? 'dialogo_livre' : 'prova_oral',
            message: nextFlipped
              ? 'Flashcard virado na tela! O verso está visível e você agora está no Modo Diálogo Livre.'
              : 'Flashcard voltou para a frente.',
          };
        }

        case 'review_flashcard': {
          if (ctx.itemKind !== 'flashcard' || !actions?.onReviewFlashcard) {
            return { ok: false, error: 'Ação disponível apenas em flashcards.' };
          }
          const status = args?.status;
          if (status !== 'acertou' && status !== 'errou' && status !== 'duvida') {
            return { ok: false, error: 'Status inválido. Use acertou, errou ou duvida.' };
          }
          showQuickToast(
            status === 'acertou' ? 'Acertei' : status === 'errou' ? 'Errei' : 'Dúvida'
          );
          keepOpenOnNextItemRef.current = true;
          setTimeout(() => {
            playerActionsRef.current?.onReviewFlashcard?.(status);
          }, 90);
          return {
            ok: true,
            status,
            message: `Avaliação "${status}" registrada e avançando para o próximo card.`,
          };
        }

        case 'navigate_item': {
          const dir = args?.direction === 'previous' ? 'previous' : 'next';
          if (dir === 'next' && Date.now() - lastConfirmAdvanceAtRef.current < 1500) {
            return {
              ok: true,
              direction: 'next',
              message: 'Já avançou para a próxima questão logo após confirmar.',
            };
          }
          const fn = dir === 'previous' ? actions?.onPreviousItem : actions?.onNextItem;
          if (!fn) {
            return { ok: false, error: 'Navegação não disponível nesta tela.' };
          }
          showQuickToast(dir === 'previous' ? 'Item anterior' : 'Próximo item');
          keepOpenOnNextItemRef.current = true;
          setTimeout(() => {
            if (dir === 'previous') {
              playerActionsRef.current?.onPreviousItem?.();
            } else {
              playerActionsRef.current?.onNextItem?.();
            }
          }, 90);
          return {
            ok: true,
            direction: dir,
            message:
              dir === 'previous'
                ? 'Voltando para o item anterior.'
                : 'Avançando para o próximo item.',
          };
        }

        case 'toggle_attention': {
          if (!actions?.onToggleAttention) {
            return { ok: false, error: 'Atenção não disponível nesta tela.' };
          }
          actions.onToggleAttention();
          showQuickToast('Atenção atualizada');
          return { ok: true, message: 'Marcação de atenção alternada na tela.' };
        }

        case 'drawer_action': {
          const act = String(args?.action || '');
          if (act === 'open_text') {
            setIsOrbOnly(false);
            setIsDrawerOpen(true);
            setDesktopDrawer(computeDesktopDrawerLayout());
            showQuickToast('Texto aberto');
            return { ok: true, message: 'Gaveta de texto aberta.' };
          }
          if (act === 'close_text') {
            setIsDrawerOpen(false);
            showQuickToast('Texto oculto');
            return { ok: true, message: 'Gaveta de texto fechada.' };
          }
          if (act === 'close_nob') {
            setTimeout(() => onClose(), 120);
            return { ok: true, message: 'Encerrando o Tutor por Voz.' };
          }
          if (act === 'append_comment') {
            if (ctx.itemKind === 'flashcard') {
              return { ok: false, error: 'Anexar ao comentário só está disponível em questões.' };
            }
            const hasReply = messagesRef.current.some(
              (m) => m.role === 'nob' && m.text.trim().length > 0
            );
            if (!hasReply) {
              return {
                ok: false,
                error: 'Ainda não há explicação suficiente na conversa para resumir.',
              };
            }
            setIsOrbOnly(false);
            setIsDrawerOpen(true);
            setDesktopDrawer(computeDesktopDrawerLayout());
            showQuickToast('Anexando ao comentário...');
            setTimeout(() => {
              void dbActionsRef.current?.triggerAppendComment();
            }, 90);
            return { ok: true, message: 'Resumo sendo gerado e anexado ao comentário da questão.' };
          }
          if (act === 'create_flashcard') {
            const hasReply = messagesRef.current.some(
              (m) => m.role === 'nob' && m.text.trim().length > 0
            );
            if (!hasReply) {
              return {
                ok: false,
                error: 'Converse sobre a dúvida primeiro para eu montar o flashcard.',
              };
            }
            setIsOrbOnly(false);
            setIsDrawerOpen(true);
            setDesktopDrawer(computeDesktopDrawerLayout());
            showQuickToast('Gerando flashcard...');
            setTimeout(() => {
              void dbActionsRef.current?.triggerCreateFlashcard();
            }, 90);
            return {
              ok: true,
              message: 'Sugestão de flashcard aberta na gaveta para o aluno revisar e salvar.',
            };
          }
          return { ok: false, error: `Ação desconhecida: ${act}` };
        }

        default:
          return { ok: false, error: `Ferramenta desconhecida: ${name}` };
      }
    },
    [computeDesktopDrawerLayout, onClose, showQuickToast]
  );

  // Ref de estados para o interceptador do botão Voltar sem recriar listeners
  const backStateRef = useRef({ isOpen, isDrawerOpen, onClose });
  useEffect(() => {
    backStateRef.current = { isOpen, isDrawerOpen, onClose };
  }, [isOpen, isDrawerOpen, onClose]);

  // Monitora conectividade online/offline em tempo real
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOffline(false);
      setErrorInfo((prev) => (prev?.code === 'offline' ? null : prev));
    };
    const handleOffline = () => {
      setIsOffline(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Sincroniza preferências salvas no SettingsModal ou na própria gaveta
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePrefsUpdate = (e: Event) => {
      const detail = (e as CustomEvent<NobVoicePreferences>).detail;
      if (!detail) return;
      setPrefs(detail);
      engineRef.current?.updatePreferences(detail);
    };
    window.addEventListener('reino_nob_voice_prefs_updated', handlePrefsUpdate);
    return () => window.removeEventListener('reino_nob_voice_prefs_updated', handlePrefsUpdate);
  }, []);

  // Ciclo de vida do Motor de Voz quando abre/fecha
  useEffect(() => {
    if (!isOpen) {
      if (engineRef.current) {
        void engineRef.current.dispose();
        engineRef.current = null;
      }
      setPlayerSoundMutedByVoice(false);
      onAudioActivityChange?.(false);
      setVoiceState('idle');
      setMessages([]);
      setPartialTranscript('');
      setErrorInfo(null);
      setIsDrawerOpen(false);
      setIsOrbOnly(false);
      setTypedInput('');
      setModeToast(null);
      setNorteadorUnlocked(false);
      return;
    }

    const currentPrefs: NobVoicePreferences = {
      ...loadNobVoicePreferences(),
      engineKind: prefs.engineKind,
    };
    const activeCtx = contextRef.current;
    setVoiceState('idle');
    setPartialTranscript('');
    setErrorInfo(null);
    setMessages([]);
    activeItemIdRef.current = activeCtx.itemId;
    setMode(resolveNobTutorMode(activeCtx));

    const engine = createNobVoiceEngine(
      activeCtx,
      {
        onStateChange: (nextState) => {
          setVoiceState(nextState);
          if (nextState !== 'error') {
            setErrorInfo(null);
          }
        },
        onPartialTranscript: (partial) => {
          setPartialTranscript(partial);
        },
        onSpeechFinalized: (spoken) => tryExecuteVoiceCommand(spoken),
        onLiveToolCall: (name, args) => handleLiveToolCall(name, args),
        onMessagesChange: (nextMessages) => {
          setMessages(nextMessages);
        },
        onModeChange: (nextMode, prevMode) => {
          setMode(nextMode);
          if (prevMode !== nextMode && nextMode === 'dialogo_livre') {
            setModeToast('Diálogo Livre liberado');
            setTimeout(() => setModeToast(null), 2800);
          }
        },
        onAudioActivityChange: (active) => {
          setPlayerSoundMutedByVoice(active);
          onAudioActivityChange?.(active);
        },
        onError: (err) => {
          setErrorInfo(err);
        },
      },
      currentPrefs
    );

    engineRef.current = engine;

    return () => {
      void engine.dispose();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
      setPlayerSoundMutedByVoice(false);
      onAudioActivityChange?.(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, prefs.engineKind]);

  // Atualização ao vivo do contexto (mesmo item) OU encerramento automático (troca de questão/flashcard)
  useEffect(() => {
    if (!isOpen || !engineRef.current) return;

    if (activeItemIdRef.current !== context.itemId) {
      activeItemIdRef.current = context.itemId;

      // Se a troca de questão/card veio de comando de voz ("próxima", "anterior", "acertei"),
      // limpa a conversa anterior e mantém o NOB aberto para continuar no modo mãos-livres.
      setNorteadorUnlocked(false);

      if (keepOpenOnNextItemRef.current) {
        keepOpenOnNextItemRef.current = false;
        setIsDrawerOpen(false);
        const freshCtx: NobTutorContext = { ...context, norteadorUnlocked: false };
        engineRef.current.updateContext(freshCtx);
        showQuickToast(freshCtx.itemKind === 'flashcard' ? 'Novo card pronto' : 'Nova questão pronta');
        if (engineRef.current.getPreferences().handsFree) {
          setTimeout(() => {
            if (engineRef.current && engineRef.current.getState() === 'idle') {
              void engineRef.current.startListening();
            }
          }, 420);
        }
        return;
      }

      void engineRef.current.dispose();
      engineRef.current = null;
      setPlayerSoundMutedByVoice(false);
      onAudioActivityChange?.(false);
      setIsDrawerOpen(false);
      onClose();
      return;
    }

    engineRef.current.updateContext(effectiveContext);
  }, [
    isOpen,
    context,
    effectiveContext,
    context.itemId,
    context.isAnswered,
    context.selectedAnswer,
    context.wasCorrect,
    context.isCardFlipped,
    context.explanation,
    norteadorUnlocked,
    onClose,
    onAudioActivityChange,
    showQuickToast,
  ]);

  // Atualiza a posição da gaveta no Desktop sempre que o dock se mover ou a tela redimensionar
  useEffect(() => {
    if (!isOpen || !isDrawerOpen || typeof window === 'undefined') return;

    const syncLayout = () => {
      setDesktopDrawer(computeDesktopDrawerLayout());
    };

    syncLayout();
    const raf = requestAnimationFrame(syncLayout);
    window.addEventListener('resize', syncLayout);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', syncLayout);
    };
  }, [isOpen, isDrawerOpen, dockPos, computeDesktopDrawerLayout]);

  // Scroll automático da transcrição na gaveta
  useEffect(() => {
    if (isDrawerOpen) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, partialTranscript, isDrawerOpen]);

  // Integração segura com Botão/Gesto Voltar (Android + Browser + Escape)
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    hadGlobalModalRef.current = document.body.classList.contains('global-modal-open');
    if (!hadGlobalModalRef.current) {
      document.body.classList.add('global-modal-open');
    }

    // Empurra um marco discreto para capturar o gesto Voltar sem derrubar o Player abaixo
    window.history.pushState({ nobVoiceLayer: true }, '');

    const consumeLayer = (): boolean => {
      const s = backStateRef.current;
      if (!s.isOpen) return false;
      if (s.isDrawerOpen) {
        setIsDrawerOpen(false);
        return true;
      }
      s.onClose();
      return true;
    };

    activeNobBackConsumer = consumeLayer;

    // Fase de captura (true) intercepta antes do listener popstate do Player
    const handlePopState = (e: PopStateEvent) => {
      const s = backStateRef.current;
      if (!s.isOpen) return;

      e.stopImmediatePropagation();

      if (s.isDrawerOpen) {
        setIsDrawerOpen(false);
        setTimeout(() => {
          if (backStateRef.current.isOpen) {
            window.history.pushState({ nobVoiceLayer: true }, '');
          }
        }, 10);
      } else {
        s.onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (backStateRef.current.isDrawerOpen) {
          e.stopPropagation();
          setIsDrawerOpen(false);
        } else {
          e.stopPropagation();
          backStateRef.current.onClose();
        }
      }
    };

    window.addEventListener('popstate', handlePopState, true);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      if (activeNobBackConsumer === consumeLayer) {
        activeNobBackConsumer = null;
      }
      window.removeEventListener('popstate', handlePopState, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (!hadGlobalModalRef.current) {
        document.body.classList.remove('global-modal-open');
      }
    };
  }, [isOpen]);

  // Ações de interação com o Orbe
  const handleOrbClick = useCallback(async () => {
    if (suppressOrbClickRef.current) {
      suppressOrbClickRef.current = false;
      return;
    }
    unlockNobAudioPlayback();
    const engine = engineRef.current;
    if (!engine) return;

    if (isOffline) {
      setErrorInfo({
        code: 'offline',
        message: 'Sem internet. Conecte-se para conversar por voz com o NOB.',
      });
      return;
    }

    if (voiceState === 'listening') {
      await engine.stopListening();
      return;
    }

    if (voiceState === 'speaking' || voiceState === 'thinking') {
      await engine.interrupt({ resumeListening: false });
      return;
    }

    setErrorInfo(null);
    await engine.startListening();
  }, [voiceState, isOffline]);

  const handleToggleHandsFree = useCallback(() => {
    const updated = saveNobVoicePreferences({ handsFree: !prefs.handsFree });
    setPrefs(updated);
    engineRef.current?.updatePreferences(updated);
  }, [prefs.handsFree]);

  const handleToggleEngineKind = useCallback(() => {
    unlockNobAudioPlayback();
    const nextKind: NobVoiceEngineKind =
      prefs.engineKind === 'gemini_live' ? 'modular_v1' : 'gemini_live';
    const updated = saveNobVoicePreferences({ engineKind: nextKind });
    setPrefs(updated);
    setErrorInfo(null);
    showQuickToast(
      nextKind === 'gemini_live' ? 'Motor: Gemini Live' : 'Motor: V1 HD'
    );
  }, [prefs.engineKind, showQuickToast]);

  const handleChangeProvider = useCallback((nextProvider: NobProvider) => {
    const updated = saveNobVoicePreferences({ provider: nextProvider });
    setPrefs(updated);
    engineRef.current?.updatePreferences(updated);
  }, []);

  const handleSendTyped = useCallback(async () => {
    const clean = typedInput.trim();
    if (!clean || !engineRef.current) return;
    unlockNobAudioPlayback();
    setTypedInput('');
    setErrorInfo(null);

    const handledLocally = await tryExecuteVoiceCommand(clean);
    if (handledLocally) return;

    if (isOffline) {
      setErrorInfo({
        code: 'offline',
        message: 'Você está offline. Conecte-se à internet para conversar com o NOB.',
      });
      return;
    }
    await engineRef.current.sendText(clean);
  }, [typedInput, isOffline, tryExecuteVoiceCommand]);

  const handleResetConversation = useCallback(async () => {
    if (!engineRef.current) return;
    setErrorInfo(null);
    await engineRef.current.clearSession();
  }, []);

  // ========================================================================
  // FONE BLUETOOTH PRO (MEDIASESSION + ÂNCORA SILENCIOSA + AUDIO FOCUS)
  // ========================================================================
  const prefsRef = useRef<NobVoicePreferences>(prefs);
  const handleOrbClickRef = useRef(handleOrbClick);
  const mediaAnchorAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaAnchorUrlRef = useRef<string | null>(null);
  const lastHeadsetEventAtRef = useRef<number>(0);

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  useEffect(() => {
    handleOrbClickRef.current = handleOrbClick;
  }, [handleOrbClick]);

  const executeHeadsetAction = useCallback(
    async (action: NobHeadsetAction) => {
      const now = Date.now();
      if (now - lastHeadsetEventAtRef.current < 320) return;
      lastHeadsetEventAtRef.current = now;

      if (action === 'none') return;

      const engine = engineRef.current;
      const ctx = contextRef.current;
      const actions = playerActionsRef.current;
      if (!engine || !ctx) return;

      unlockNobAudioPlayback();

      switch (action) {
        case 'toggle_mic_or_interrupt':
          await handleOrbClickRef.current();
          return;

        case 'read_item':
          showQuickToast(ctx.itemKind === 'flashcard' ? 'Fone: Lendo frente' : 'Fone: Lendo enunciado');
          await engine.speakDirect(buildSpokenItemText(ctx, 'item'));
          return;

        case 'read_options':
          if (ctx.itemKind === 'flashcard') {
            await engine.speakDirect(buildSpokenItemText(ctx, 'item'));
          } else {
            showQuickToast('Fone: Lendo alternativas');
            await engine.speakDirect(buildSpokenItemText(ctx, 'options'));
          }
          return;

        case 'read_full':
          showQuickToast('Fone: Lendo questão completa');
          await engine.speakDirect(buildSpokenItemText(ctx, 'full'));
          return;

        case 'confirm_answer': {
          if (ctx.itemKind === 'flashcard') return;
          if (ctx.isAnswered) {
            await engine.speakDirect('Resposta já confirmada.');
            return;
          }
          const chosen = String(ctx.selectedAnswer || '').toUpperCase();
          if (!chosen) {
            await engine.speakDirect('Escolha uma alternativa primeiro.');
            return;
          }
          if (actions?.onConfirmAnswer) {
            actions.onConfirmAnswer(chosen);
            const official = String(ctx.correctAnswer?.[0] || '').toUpperCase();
            const feedback =
              official && official === chosen
                ? 'Confirmado. Você acertou!'
                : official
                ? `Confirmado. O gabarito é ${ctx.itemKind === 'true_false' ? (official === 'C' ? 'Certo' : 'Errado') : `letra ${official}`}.`
                : 'Resposta confirmada.';
            showQuickToast('Fone: Confirmado');
            await engine.speakDirect(feedback);
          }
          return;
        }

        case 'next_item':
          if (actions?.onNextItem) {
            showQuickToast('Fone: Próximo item');
            keepOpenOnNextItemRef.current = true;
            await engine.interrupt({ resumeListening: false });
            actions.onNextItem();
          }
          return;

        case 'previous_item':
          if (actions?.onPreviousItem) {
            showQuickToast('Fone: Item anterior');
            keepOpenOnNextItemRef.current = true;
            await engine.interrupt({ resumeListening: false });
            actions.onPreviousItem();
          }
          return;

        case 'flip_card':
          if (ctx.itemKind === 'flashcard' && actions?.onFlipCard) {
            const wasFlipped = Boolean(ctx.isCardFlipped);
            actions.onFlipCard();
            showQuickToast(wasFlipped ? 'Fone: Frente' : 'Fone: Verso');
            await engine.speakDirect(wasFlipped ? 'Mostrando a frente.' : buildSpokenItemText(ctx, 'back'));
          } else if (ctx.itemKind !== 'flashcard' && ctx.isAnswered) {
            showQuickToast('Fone: Lendo comentário');
            await engine.speakDirect(buildSpokenItemText(ctx, 'explanation'));
          }
          return;

        case 'activate_norteador': {
          if (ctx.itemKind === 'flashcard' || ctx.isAnswered) {
            await handleOrbClickRef.current();
            return;
          }
          const unlockedCtx: NobTutorContext = { ...ctx, norteadorUnlocked: true };
          contextRef.current = unlockedCtx;
          setNorteadorUnlocked(true);
          setMode('norteador');
          engine.updateContext(unlockedCtx);
          showQuickToast('Fone: Modo Norteador');
          await engine.speakDirect('Modo norteador ativado. Pode perguntar.');
          return;
        }
      }
    },
    [showQuickToast]
  );

  // Mantém a MediaSession ativa + AudioFocus imune a notificações enquanto o NOB está aberto
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    void requestNativeMediaFocus();
    void startNativeBackgroundSession(
      'NOB Voz ativo',
      'Tela livre • Controle o treino pelo fone Bluetooth'
    );

    // Âncora silenciosa garante que toques no fone Bluetooth sempre caiam no StudyKing
    const anchorUrl = createSilentMediaAnchorUrl();
    if (anchorUrl) {
      const audio = new Audio(anchorUrl);
      audio.loop = true;
      audio.volume = 0.01;
      audio.setAttribute('playsinline', 'true');
      mediaAnchorUrlRef.current = anchorUrl;
      mediaAnchorAudioRef.current = audio;
      void audio.play().catch(() => {});
    }

    const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
    const registerHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      if (!ms) return;
      try {
        ms.setActionHandler(action, handler);
      } catch {}
    };

    const onPlayOrPause = () => {
      void executeHeadsetAction(prefsRef.current.headsetControls.playPause);
    };

    registerHandler('play', onPlayOrPause);
    registerHandler('pause', onPlayOrPause);
    registerHandler('nexttrack', () => {
      void executeHeadsetAction(prefsRef.current.headsetControls.nextTrack);
    });
    registerHandler('previoustrack', () => {
      void executeHeadsetAction(prefsRef.current.headsetControls.previousTrack);
    });
    registerHandler('stop', () => {
      void engineRef.current?.interrupt({ resumeListening: false });
    });

    return () => {
      (['play', 'pause', 'nexttrack', 'previoustrack', 'stop'] as MediaSessionAction[]).forEach(
        (act) => registerHandler(act, null)
      );
      if (ms) {
        try {
          ms.playbackState = 'none';
        } catch {}
      }

      if (mediaAnchorAudioRef.current) {
        try {
          mediaAnchorAudioRef.current.pause();
          mediaAnchorAudioRef.current.removeAttribute('src');
          mediaAnchorAudioRef.current.load();
        } catch {}
        mediaAnchorAudioRef.current = null;
      }
      if (mediaAnchorUrlRef.current) {
        try {
          URL.revokeObjectURL(mediaAnchorUrlRef.current);
        } catch {}
        mediaAnchorUrlRef.current = null;
      }
      void abandonNativeAudioFocus();
      void stopNativeBackgroundSession();
    };
  }, [isOpen, executeHeadsetAction]);

  // Atualiza metadados na notificação/tela bloqueada conforme o modo e disciplina
  useEffect(() => {
    if (!isOpen || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const assetPrefix =
      (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_BASE_PATH) || '';
    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: `NOB · ${NOB_MODE_META[mode].label}`,
          artist:
            voiceState === 'listening'
              ? 'Ouvindo você...'
              : voiceState === 'speaking'
              ? 'Falando...'
              : 'Pronto (toque no fone para comandar)',
          album: effectiveContext.disciplineName || 'StudyKing',
          artwork: [{ src: `${assetPrefix}/logo.png`, sizes: '512x512', type: 'image/png' }],
        });
      }
      ms.playbackState = 'playing';
    } catch {}
  }, [isOpen, mode, voiceState, effectiveContext.disciplineName]);

  if (!isOpen) return null;

  const modeMeta = NOB_MODE_META[mode];
  const isBusy = voiceState === 'thinking' || voiceState === 'speaking';
  const hasNobReply = messages.some((m) => m.role === 'nob' && m.text.trim().length > 0);

  const statusLabel = isOffline
    ? 'Offline'
    : voiceState === 'listening'
    ? 'Ouvindo...'
    : voiceState === 'thinking'
    ? 'Pensando...'
    : voiceState === 'speaking'
    ? 'Falando...'
    : voiceState === 'error'
    ? 'Atenção'
    : 'Pronto';

  const statusSubtitle = isOffline
    ? 'Conecte-se à internet para usar o NOB'
    : errorInfo
    ? errorInfo.message
    : modeToast
    ? modeToast
    : partialTranscript
    ? `"${partialTranscript}"`
    : voiceState === 'listening'
    ? 'Fale sua dúvida agora...'
    : voiceState === 'speaking'
    ? 'Toque no orbe para interromper'
    : voiceState === 'thinking'
    ? 'Formulando resposta oral...'
    : mode === 'comando'
    ? 'Comandos diretos'
    : mode === 'norteador'
    ? 'Toque para tirar sua dúvida (sem spoiler)'
    : mode === 'prova_oral'
    ? 'Explique o que lembra do card'
    : 'Toque para conversar sobre o item';

  return (
    <>
      {/* ================================================================= */}
      {/* GAVETA SOB DEMANDA ("Ver texto") — FECHADA POR PADRÃO             */}
      {/* ================================================================= */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-[95] pointer-events-none flex flex-col justify-end md:items-end md:justify-end md:p-6 md:pb-[92px]">
          {/* Backdrop clicável apenas no mobile para não cobrir o enunciado no desktop */}
          <div
            className="md:hidden fixed inset-0 bg-black/55 backdrop-blur-[2px] pointer-events-auto animate-in fade-in"
            onClick={() => setIsDrawerOpen(false)}
          />

          <section
            role="dialog"
            aria-label="Transcrição do Tutor por Voz NOB"
            style={desktopDrawer?.style}
            className={`rk-vt-drawer pointer-events-auto relative z-10 w-full md:w-[410px] max-h-[76dvh] md:max-h-[68dvh] flex flex-col bg-superficie border-t md:border border-borda-forte rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden animate-in duration-200 ${
              desktopDrawer?.placement === 'below'
                ? 'slide-in-from-bottom-4 md:slide-in-from-top-2'
                : 'slide-in-from-bottom-4 md:slide-in-from-bottom-2'
            }`}
          >
            {/* Cabeçalho da Gaveta */}
            <div className="rk-vt-drawer-head flex items-center justify-between gap-2 px-4 py-3 border-b border-borda bg-fundo/60 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="rk-vt-drawer-icon w-7 h-7 rounded-lg bg-[#00a8e1]/15 text-[#00a8e1] flex items-center justify-center shrink-0">
                  <Sparkles size={14} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-xs font-black text-texto tracking-tight truncate">
                      NOB Tutor
                    </h4>
                    <span
                      data-mode={mode}
                      className={`rk-vt-mode-pill px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                        mode === 'comando'
                          ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                          : mode === 'norteador'
                          ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                          : mode === 'prova_oral'
                          ? 'bg-orange-500/15 text-orange-400 border border-orange-500/30'
                          : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      }`}
                    >
                      {modeMeta.shortLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Troca rápida do modelo de IA do NOB */}
                <select
                  value={prefs.provider}
                  onChange={(e) => handleChangeProvider(e.target.value as NobProvider)}
                  title="Trocar modelo de IA do NOB"
                  aria-label="Modelo de IA do NOB"
                  className="rk-vt-provider-select bg-fundo border border-borda rounded-lg px-2 py-1 text-[11px] font-bold text-texto focus:outline-none focus:border-[#00a8e1] cursor-pointer max-w-[116px]"
                >
                  {NOB_PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-superficie text-texto">
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>

                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetConversation}
                    title="Limpar conversa desta questão"
                    aria-label="Limpar conversa"
                    className="rk-vt-icon-btn w-7 h-7 rounded-lg text-opaco hover:text-texto hover:bg-hover flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <RotateCcw size={13} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  title="Recolher texto"
                  aria-label="Recolher texto"
                  className="rk-vt-icon-btn w-7 h-7 rounded-lg text-opaco hover:text-texto hover:bg-hover flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronDown size={16} />
                </button>
              </div>
            </div>

            {/* Banner Offline na Gaveta */}
            {isOffline && (
              <div className="rk-vt-offline-bar px-4 py-2 bg-red-500/10 border-b border-red-500/20 flex items-center gap-2 text-xs text-red-400 font-semibold shrink-0">
                <WifiOff size={14} className="shrink-0" />
                <span>Aparelho offline. Conecte-se para conversar com o NOB.</span>
              </div>
            )}

            {/* Transcrição da Conversa */}
            <div className="rk-gm-scroll flex-1 overflow-y-auto px-4 py-3.5 flex flex-col gap-3 min-h-[170px]">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-center py-6 px-3 gap-2">
                  <div className="rk-vt-empty-icon w-10 h-10 rounded-2xl bg-[#00a8e1]/12 text-[#00a8e1] flex items-center justify-center">
                    <Mic size={18} />
                  </div>
                  <p className="text-xs font-extrabold text-texto">{modeMeta.label}</p>
                  <p className="text-[11px] text-opaco leading-relaxed max-w-[270px]">
                    {mode === 'comando'
                      ? 'Leitura literal e comandos diretos (ler, marcar, descartar, desmarcar, confirmar). Diga "estou com dúvida" se quiser ativar o Norteador.'
                      : mode === 'norteador'
                      ? 'Peça uma pista ou teste seu raciocínio falando. O NOB guia você sem revelar o gabarito.'
                      : mode === 'prova_oral'
                      ? 'Explique em voz alta o que você lembra antes de virar a carta. O NOB compara com o verso e dá feedback rápido.'
                      : 'Discuta livremente o gabarito, pegadinhas das alternativas, macetes ou peça exemplos práticos.'}
                  </p>

                  {/* Atalhos rápidos de comandos de voz (1 clique ou fale) */}
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2 max-w-[320px]">
                    {(context.itemKind === 'flashcard'
                      ? ['Lê a frente', 'Virar carta', 'Próxima']
                      : context.sourcePlayer === 'simulado_review'
                      ? ['Lê a questão', 'Lê o comentário']
                      : mode === 'comando'
                      ? ['Lê o enunciado', 'Lê as alternativas', 'Estou com dúvida', 'Próxima']
                      : ['Lê o enunciado', 'Lê as alternativas', 'Próxima']
                    ).map((cmdPhrase) => (
                      <button
                        key={cmdPhrase}
                        type="button"
                        onClick={() => {
                          unlockNobAudioPlayback();
                          void tryExecuteVoiceCommand(cmdPhrase);
                        }}
                        className="rk-vt-action-btn px-2.5 py-1 rounded-full text-[10px] font-bold bg-fundo border border-borda text-opaco hover:text-texto hover:border-[#00a8e1]/50 transition-all cursor-pointer"
                      >
                        “{cmdPhrase}”
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex w-full ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'rk-vt-bubble-user bg-[#00a8e1] text-white rounded-br-sm font-medium'
                          : 'rk-vt-bubble-nob bg-fundo border border-borda text-texto rounded-bl-sm'
                      }`}
                    >
                      {msg.text ? (
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-opaco">
                          <Loader2 size={12} className="animate-spin" /> Pensando...
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}

              {partialTranscript && (
                <div className="flex justify-end">
                  <div className="rk-vt-bubble-partial max-w-[86%] rounded-2xl rounded-br-sm px-3.5 py-2 text-xs italic bg-[#00a8e1]/15 border border-[#00a8e1]/30 text-texto">
                    {partialTranscript}...
                  </div>
                </div>
              )}

              {errorInfo && !isOffline && (
                <div className="flex items-start gap-2 rounded-xl px-3 py-2 bg-red-500/10 border border-red-500/25 text-[11px] text-red-400 font-medium">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{errorInfo.message}</span>
                </div>
              )}

              <div ref={transcriptEndRef} />
            </div>

            {/* Ações integradas ao WatermelonDB (Anexar ao Comentário / Virar Flashcard da Dúvida) */}
            {hasNobReply && (
              <div className="rk-vt-actions-slot px-3.5 py-2.5 border-t border-borda bg-fundo/45 shrink-0">
                {renderDrawerActions ? (
                  renderDrawerActions({
                    messages,
                    context,
                    provider: prefs.provider,
                    isBusy,
                  })
                ) : (
                  <NobTutorDbActions
                    ref={dbActionsRef}
                    messages={messages}
                    context={context}
                    provider={prefs.provider}
                    isBusy={isBusy}
                    onExplanationUpdated={onExplanationUpdated}
                    onFlashcardCreated={onFlashcardCreated}
                  />
                )}
              </div>
            )}

            {/* Campo discreto de texto (fallback silencioso / teclado) */}
            <div className="rk-vt-composer flex items-center gap-2 px-3 py-2.5 border-t border-borda bg-fundo/80 shrink-0">
              <input
                type="text"
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendTyped();
                  }
                }}
                disabled={isOffline || voiceState === 'thinking'}
                placeholder={isOffline ? 'Offline...' : 'Ou escreva sua dúvida...'}
                className="rk-vt-input flex-1 bg-superficie border border-borda rounded-xl px-3 py-2 text-xs text-texto placeholder:text-opaco focus:outline-none focus:border-[#00a8e1] disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => void handleSendTyped()}
                disabled={!typedInput.trim() || isOffline || voiceState === 'thinking'}
                title="Enviar texto"
                aria-label="Enviar texto"
                className="rk-vt-send-btn w-8 h-8 rounded-xl bg-[#00a8e1] text-white flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:brightness-110"
              >
                <Send size={14} />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* ORBE / MINI-DOCK FLUTUANTE MÓVEL (ARRASTÁVEL PELA TELA)           */}
      {/* ================================================================= */}
      <div
        ref={dockRef}
        style={
          dockPos
            ? {
                left: `${dockPos.x}px`,
                top: `${dockPos.y}px`,
                right: 'auto',
                bottom: 'auto',
              }
            : undefined
        }
        className={`fixed z-[96] pointer-events-none flex justify-end max-w-[calc(100vw-16px)] ${
          dockPos ? '' : 'bottom-[76px] md:bottom-5 right-3 md:right-6'
        }`}
      >
        <div
          data-state={isOffline ? 'offline' : voiceState}
          data-dragging={isDraggingDock ? 'true' : 'false'}
          data-compact={isOrbOnly ? 'true' : 'false'}
          onPointerDown={handleDockPointerDown}
          onPointerMove={handleDockPointerMove}
          onPointerUp={handleDockPointerUp}
          onPointerCancel={handleDockPointerUp}
          style={{ touchAction: 'none' }}
          className={`rk-vt-dock pointer-events-auto flex items-center rounded-full bg-superficie/95 backdrop-blur-xl border border-borda-forte shadow-[0_12px_36px_rgba(0,0,0,0.45)] max-w-full select-none ${
            isOrbOnly ? 'gap-1.5 p-1.5 pr-2' : 'gap-2 pl-2 pr-2.5 py-2'
          } ${
            isDraggingDock ? 'cursor-grabbing scale-[1.02] shadow-2xl' : 'cursor-grab transition-shadow'
          }`}
        >
          {/* Alça discreta de arraste no modo expandido (duplo clique restaura posição padrão) */}
          {!isOrbOnly && (
            <div
              onDoubleClick={handleDockResetPosition}
              title="Arraste para mover • Clique 2x para restaurar posição padrão"
              className="rk-vt-grip flex items-center justify-center pl-0.5 text-opaco/70 hover:text-texto shrink-0"
            >
              <GripVertical size={14} />
            </div>
          )}
          {/* ORBE INTERATIVO PRINCIPAL */}
          <button
            type="button"
            onClick={() => void handleOrbClick()}
            data-state={isOffline ? 'offline' : voiceState}
            title={
              voiceState === 'listening'
                ? 'Parar de ouvir'
                : isBusy
                ? 'Interromper fala do NOB'
                : 'Toque para falar com o NOB'
            }
            aria-label={statusLabel}
            className={`rk-vt-orb relative w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer select-none ${
              isOffline
                ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                : voiceState === 'listening'
                ? 'bg-red-500 text-white shadow-[0_0_20px_rgba(239,68,68,0.55)]'
                : voiceState === 'thinking'
                ? 'bg-purple-600 text-white shadow-[0_0_18px_rgba(147,51,234,0.45)]'
                : voiceState === 'speaking'
                ? 'bg-emerald-500 text-white shadow-[0_0_20px_rgba(16,185,129,0.5)]'
                : voiceState === 'error'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-[#00a8e1] text-white shadow-[0_0_18px_rgba(0,168,225,0.4)] hover:scale-105 active:scale-95'
            }`}
          >
            {voiceState === 'listening' && (
              <span className="rk-vt-orb-ring absolute inset-0 rounded-full pointer-events-none" />
            )}

            {isOffline ? (
              <WifiOff size={18} />
            ) : voiceState === 'listening' ? (
              <Square size={15} className="fill-current" />
            ) : voiceState === 'thinking' ? (
              <Loader2 size={18} className="animate-spin" />
            ) : voiceState === 'speaking' ? (
              <span className="rk-vt-wave flex items-center gap-[3px] h-4" aria-hidden="true">
                <span className="rk-vt-wave-bar" />
                <span className="rk-vt-wave-bar" />
                <span className="rk-vt-wave-bar" />
                <span className="rk-vt-wave-bar" />
              </span>
            ) : voiceState === 'error' ? (
              <AlertCircle size={18} />
            ) : (
              <Mic size={19} />
            )}
          </button>

          {isOrbOnly ? (
            /* CONTROLE COMPACTO NO MODO "SÓ ORBE" */
            <button
              type="button"
              onClick={() => setIsOrbOnly(false)}
              onDoubleClick={handleDockResetPosition}
              title={`Expandir barra NOB (${modeMeta.shortLabel} • ${statusLabel})`}
              aria-label="Expandir barra do Tutor por Voz"
              className="rk-vt-text-btn relative w-7 h-7 rounded-full flex items-center justify-center bg-fundo/70 border border-borda text-opaco hover:text-texto transition-all cursor-pointer shrink-0"
            >
              <Maximize2 size={12} />
              {messages.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#00a8e1] ring-2 ring-superficie" />
              )}
            </button>
          ) : (
            <>
              {/* STATUS + TAG DISCRETA DO MODO + PRÉVIA CURTA */}
              <div className="flex flex-col min-w-0 max-w-[165px] sm:max-w-[215px]">
                <div className="flex items-center gap-1.5">
                  <span className="rk-vt-status text-[11px] font-black text-texto leading-none truncate">
                    {statusLabel}
                  </span>
                  <span
                    data-mode={mode}
                    className={`rk-vt-mode-pill px-1.5 py-[2px] rounded-full text-[9px] font-extrabold uppercase tracking-wider leading-none shrink-0 ${
  mode === 'comando'
    ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
    : mode === 'norteador'
    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
    : mode === 'prova_oral'
    ? 'bg-orange-500/15 text-orange-400 border border-orange-500/30'
    : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
}`}
                  >
                    {modeMeta.shortLabel}
                  </span>
                </div>
                <span className="rk-vt-sub text-[10px] text-opaco truncate mt-1 leading-tight">
                  {statusSubtitle}
                </span>
              </div>

              {/* CONTROLES DISCRETOS DO DOCK */}
              <div className="flex items-center gap-1 pl-1 border-l border-borda shrink-0">
                {/* Alternar Motor: V1 HD <-> Gemini Live */}
                <button
                  type="button"
                  onClick={handleToggleEngineKind}
                  data-active={prefs.engineKind === 'gemini_live' ? 'true' : 'false'}
                  title={
                    prefs.engineKind === 'gemini_live'
                      ? 'Motor: Gemini Live (toque para alternar para V1 HD)'
                      : 'Motor: V1 HD (toque para alternar para Gemini Live)'
                  }
                  aria-label="Alternar motor entre V1 HD e Gemini Live"
                  className={`rk-vt-dock-btn w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    prefs.engineKind === 'gemini_live'
                      ? 'bg-purple-500/20 text-purple-400 border border-purple-500/45'
                      : 'text-opaco hover:text-texto hover:bg-hover'
                  }`}
                >
                  {prefs.engineKind === 'gemini_live' ? (
                    <Radio size={14} />
                  ) : (
                    <span className="text-[10px] font-black tracking-tighter leading-none">V1</span>
                  )}
                </button>

                {/* Modo Contínuo / Mãos-livres */}
                <button
                  type="button"
                  onClick={handleToggleHandsFree}
                  data-active={prefs.handsFree ? 'true' : 'false'}
                  title={
                    prefs.handsFree
                      ? 'Modo contínuo (mãos-livres) ativado'
                      : 'Ativar modo contínuo (mãos-livres)'
                  }
                  aria-label="Modo contínuo mãos-livres"
                  className={`rk-vt-dock-btn w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                    prefs.handsFree
                      ? 'bg-[#00a8e1]/20 text-[#00a8e1] border border-[#00a8e1]/45'
                      : 'text-opaco hover:text-texto hover:bg-hover'
                  }`}
                >
                  <Headphones size={14} />
                </button>

                {/* Botão discreto "Ver texto" */}
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen((prev) => {
                      const next = !prev;
                      if (next) setDesktopDrawer(computeDesktopDrawerLayout());
                      return next;
                    });
                  }}
                  data-active={isDrawerOpen ? 'true' : 'false'}
                  title={isDrawerOpen ? 'Ocultar texto' : 'Ver texto'}
                  className={`rk-vt-text-btn relative h-8 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-bold transition-all cursor-pointer ${
                    isDrawerOpen
                      ? 'bg-[#00a8e1] text-white'
                      : 'bg-fundo/70 border border-borda text-texto hover:border-[#00a8e1]/50'
                  }`}
                >
                  <MessageSquareText size={13} />
                  <span className="hidden sm:inline">Ver texto</span>
                  {messages.length > 0 && !isDrawerOpen && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#00a8e1] shrink-0" />
                  )}
                </button>

                {/* Recolher para Modo "Só Orbe" */}
                <button
                  type="button"
                  onClick={() => {
                    setIsDrawerOpen(false);
                    setIsOrbOnly(true);
                  }}
                  title="Recolher para Modo Só Orbe"
                  aria-label="Recolher para Modo Só Orbe"
                  className="rk-vt-dock-btn w-8 h-8 rounded-full text-opaco hover:text-texto hover:bg-hover flex items-center justify-center transition-all cursor-pointer"
                >
                  <Minimize2 size={14} />
                </button>

                {/* Encerrar sessão */}
                <button
                  type="button"
                  onClick={onClose}
                  title="Encerrar Tutor por Voz"
                  aria-label="Encerrar Tutor por Voz"
                  className="rk-vt-close-btn w-8 h-8 rounded-full text-opaco hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-all cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}