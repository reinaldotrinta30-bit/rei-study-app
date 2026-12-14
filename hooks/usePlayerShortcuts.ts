'use client';

import { useEffect, useRef } from 'react';

export interface PlayerShortcutsConfig {
  enabled: boolean;
  mode: 'question' | 'flashcard';
  isJumpBarOpen?: boolean;
  isNotebookModalOpen?: boolean;

  // Navegação
  onPrevious: () => void;
  onNext: () => void;
  onJumpPrevious?: () => void;
  onJumpNext?: () => void;

  // Ações compartilhadas
  onToggleNotebook?: () => void;
  onCloseNotebook?: () => void;
  onToggleAttention?: () => void;
  onQuickEdit?: () => void;

  // Modo Questão
  availableOptionIds?: string[];
  selectedOption?: string | null;
  isAnswered?: boolean;
  onSelectOption?: (optId: string) => void;
  onConfirmAnswer?: () => void;
  onCrossOutSelected?: () => void;

  // Modo Flashcard
  onFlipCard?: () => void;
  onReviewFlashcard?: (status: 'acertou' | 'errou' | 'duvida') => void;
}

export function usePlayerShortcuts(config: PlayerShortcutsConfig) {
  const configRef = useRef(config);
  configRef.current = config;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const cfg = configRef.current;
      if (!cfg.enabled) return;

      // Não intercepta teclas enquanto o usuário digita em inputs, selects, editores
      // ou interage com o Tutor por Voz do NOB (gaveta aberta ou foco no dock)
      const isEditableOrVoiceTarget = (el: HTMLElement | null) => {
        if (!el) return false;
        const tag = el.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          el.isContentEditable
        ) {
          return true;
        }
        if (typeof el.closest === 'function' && el.closest('.rk-vt-drawer, .rk-vt-dock')) {
          return true;
        }
        return false;
      };

      const target = e.target as HTMLElement | null;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        isEditableOrVoiceTarget(target) ||
        isEditableOrVoiceTarget(activeEl) ||
        document.querySelector('.rk-vt-drawer')
      ) {
        return;
      }

      const keyLower = e.key.toLowerCase();
      const isSpace = e.code === 'Space' || e.key === ' ';

      // Com o modal de Cadernos aberto, apenas N ou Esc fecha o modal
      if (cfg.isNotebookModalOpen) {
        if ((keyLower === 'n' || e.key === 'Escape') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          cfg.onCloseNotebook?.();
        }
        return;
      }

      // 1. CTRL + ESPAÇO -> Edição rápida do item atual
      if (e.ctrlKey && !e.altKey && !e.metaKey && isSpace) {
        if (cfg.onQuickEdit) {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) cfg.onQuickEdit();
        }
        return;
      }

      // Mantém atalhos nativos (Ctrl+C, Ctrl+R, Alt+Tab, etc.) intactos
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // 2. SETAS <- / -> (funciona no modo normal e com a barra 2x aberta)
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (cfg.isJumpBarOpen && cfg.onJumpPrevious) {
          cfg.onJumpPrevious();
        } else {
          cfg.onPrevious();
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (cfg.isJumpBarOpen && cfg.onJumpNext) {
          cfg.onJumpNext();
        } else {
          cfg.onNext();
        }
        return;
      }

      // Evita disparos repetidos ao manter a tecla pressionada
      if (e.repeat) return;

      // 3. TECLA N -> Salvar em Cadernos
      if (keyLower === 'n') {
        if (cfg.onToggleNotebook) {
          e.preventDefault();
          cfg.onToggleNotebook();
        }
        return;
      }

      // 4. TECLA M -> Central de Atenção
      if (keyLower === 'm') {
        if (cfg.onToggleAttention) {
          e.preventDefault();
          cfg.onToggleAttention();
        }
        return;
      }

      // =========================================================
      // ATALHOS DE QUESTÕES
      // =========================================================
      if (cfg.mode === 'question') {
        const upper = e.key.toUpperCase();
        if (['A', 'B', 'C', 'D', 'E'].includes(upper)) {
          const matchedId = cfg.availableOptionIds?.find(
            (id) => String(id).toUpperCase() === upper
          );
          if (!cfg.isAnswered && matchedId) {
            e.preventDefault();
            cfg.onSelectOption?.(matchedId);
          }
          return;
        }

        if (e.key === 'Enter') {
          if (!cfg.isAnswered && cfg.selectedOption) {
            e.preventDefault();
            cfg.onConfirmAnswer?.();
          } else if (cfg.isAnswered) {
            e.preventDefault();
            cfg.onNext();
          }
          return;
        }

        if (isSpace) {
          if (!cfg.isAnswered && cfg.selectedOption) {
            e.preventDefault();
            cfg.onCrossOutSelected?.();
          }
          return;
        }
      }

      // =========================================================
      // ATALHOS DE FLASHCARDS
      // =========================================================
      if (cfg.mode === 'flashcard') {
        if (isSpace) {
          e.preventDefault();
          cfg.onFlipCard?.();
          return;
        }

        if (keyLower === 'c') {
          e.preventDefault();
          cfg.onReviewFlashcard?.('acertou');
          return;
        }

        if (keyLower === 'e') {
          e.preventDefault();
          cfg.onReviewFlashcard?.('errou');
          return;
        }

        if (keyLower === 'd') {
          e.preventDefault();
          cfg.onReviewFlashcard?.('duvida');
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}