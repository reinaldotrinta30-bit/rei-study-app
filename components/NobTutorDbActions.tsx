'use client';

import React, { useState, useEffect, forwardRef, useImperativeHandle } from 'react';
import {
  FilePlus2,
  Zap,
  Loader2,
  Check,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  NobProvider,
  NobTutorContext,
  NobTutorMessage,
} from '../utils/nobQuestionTutor';
import {
  appendNobSummaryToQuestionComment,
  generateDoubtFlashcardSuggestion,
  saveDoubtFlashcardToDb,
} from '../utils/nobTutorActions';

export interface NobTutorDbActionsHandle {
  triggerAppendComment: () => Promise<void>;
  triggerCreateFlashcard: () => Promise<void>;
}

export interface NobTutorDbActionsProps {
  messages: NobTutorMessage[];
  context: NobTutorContext;
  provider: NobProvider;
  isBusy: boolean;
  onExplanationUpdated?: (updatedExplanationHtml: string, itemId: string) => void;
  onFlashcardCreated?: (newCardId: string) => void;
}

const NobTutorDbActions = forwardRef<NobTutorDbActionsHandle, NobTutorDbActionsProps>(
  function NobTutorDbActions(
    {
      messages,
      context,
      provider,
      isBusy,
      onExplanationUpdated,
      onFlashcardCreated,
    },
    ref
  ) {
  const [commentStatus, setCommentStatus] = useState<'idle' | 'loading' | 'saved'>('idle');
  const [fcStatus, setFcStatus] = useState<'idle' | 'generating' | 'editing' | 'saving' | 'saved'>('idle');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  // Reseta estados ao trocar de item
  useEffect(() => {
    setCommentStatus('idle');
    setFcStatus('idle');
    setFcFront('');
    setFcBack('');
    setActionError(null);
  }, [context.itemId]);

  const isQuestion = context.itemKind !== 'flashcard';
  const isDisabledBase = isBusy || commentStatus === 'loading' || fcStatus === 'generating' || fcStatus === 'saving';

  const handleAppendComment = async () => {
    if (!isQuestion || isDisabledBase) return;
    setActionError(null);
    setCommentStatus('loading');

    try {
      const result = await appendNobSummaryToQuestionComment({
        context,
        messages,
        provider,
      });
      setCommentStatus('saved');
      onExplanationUpdated?.(result.updatedExplanation, result.itemId);
      setTimeout(() => {
        setCommentStatus((prev) => (prev === 'saved' ? 'idle' : prev));
      }, 3200);
    } catch (err: any) {
      setCommentStatus('idle');
      setActionError(err?.message || 'Não foi possível anexar ao comentário.');
    }
  };

  const handleStartFlashcardDraft = async () => {
    if (isDisabledBase) return;
    setActionError(null);
    setFcStatus('generating');

    try {
      const draft = await generateDoubtFlashcardSuggestion({
        context,
        messages,
        provider,
      });
      setFcFront(draft.front);
      setFcBack(draft.back);
      setFcStatus('editing');
    } catch (err: any) {
      setFcStatus('idle');
      setActionError(err?.message || 'Não foi possível sugerir o flashcard.');
    }
  };

  const handleConfirmSaveFlashcard = async () => {
    if (!fcFront.trim() || !fcBack.trim() || fcStatus === 'saving') return;
    setActionError(null);
    setFcStatus('saving');

    try {
      const saved = await saveDoubtFlashcardToDb({
        front: fcFront,
        back: fcBack,
        context,
        provider,
      });
      setFcStatus('saved');
      setFcFront('');
      setFcBack('');
      onFlashcardCreated?.(saved.id);
      setTimeout(() => {
        setFcStatus((prev) => (prev === 'saved' ? 'idle' : prev));
      }, 3200);
    } catch (err: any) {
      setFcStatus('editing');
      setActionError(err?.message || 'Erro ao salvar o flashcard.');
    }
  };

  useImperativeHandle(ref, () => ({
    triggerAppendComment: handleAppendComment,
    triggerCreateFlashcard: handleStartFlashcardDraft,
  }));

  const destinationLabel = [context.disciplineName, context.topicName]
    .filter(Boolean)
    .join(' • ');

  return (
    <div className="flex flex-col gap-2">
      {/* Barra de Ações Rápidas */}
      {fcStatus !== 'editing' && fcStatus !== 'saving' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {isQuestion && (
            <button
              type="button"
              onClick={() => void handleAppendComment()}
              disabled={isDisabledBase}
              data-saved={commentStatus === 'saved' ? 'true' : 'false'}
              className={`rk-vt-action-btn flex-1 min-w-[140px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                commentStatus === 'saved'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : 'bg-superficie border-borda text-texto hover:border-[#00a8e1]/60 hover:text-[#00a8e1]'
              }`}
            >
              {commentStatus === 'loading' ? (
                <>
                  <Loader2 size={13} className="animate-spin shrink-0" />
                  <span>Resumindo...</span>
                </>
              ) : commentStatus === 'saved' ? (
                <>
                  <Check size={13} className="shrink-0" />
                  <span>Anexado ao Comentário</span>
                </>
              ) : (
                <>
                  <FilePlus2 size={13} className="shrink-0" />
                  <span>Anexar ao Comentário</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleStartFlashcardDraft()}
            disabled={isDisabledBase}
            data-saved={fcStatus === 'saved' ? 'true' : 'false'}
            className={`rk-vt-action-btn flex-1 min-w-[140px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              fcStatus === 'saved'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-superficie border-borda text-texto hover:border-orange-500/60 hover:text-orange-400'
            }`}
          >
            {fcStatus === 'generating' ? (
              <>
                <Loader2 size={13} className="animate-spin shrink-0" />
                <span>Gerando Card...</span>
              </>
            ) : fcStatus === 'saved' ? (
              <>
                <Check size={13} className="shrink-0" />
                <span>Flashcard Salvo!</span>
              </>
            ) : (
              <>
                <Zap size={13} className="shrink-0" />
                <span>Virar Flashcard</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Mini-Editor Inline de Confirmação/Edição do Flashcard da Dúvida */}
      {(fcStatus === 'editing' || fcStatus === 'saving') && (
        <div className="rk-vt-fc-box rounded-xl border border-borda-forte bg-superficie p-2.5 flex flex-col gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Zap size={13} className="text-orange-400 shrink-0" />
              <span className="text-[11px] font-black text-texto truncate">
                Flashcard da Dúvida
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setFcStatus('idle');
                setActionError(null);
              }}
              disabled={fcStatus === 'saving'}
              aria-label="Cancelar flashcard"
              className="w-6 h-6 rounded-lg text-opaco hover:text-texto hover:bg-hover flex items-center justify-center cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>

          {destinationLabel && (
            <p className="text-[10px] text-opaco font-semibold truncate">
              Destino: <span className="text-texto">{destinationLabel}</span>
            </p>
          )}

          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-opaco">
              Frente
            </label>
            <textarea
              rows={2}
              value={fcFront}
              onChange={(e) => setFcFront(e.target.value)}
              disabled={fcStatus === 'saving'}
              className="rk-vt-input w-full rounded-lg bg-fundo border border-borda px-2.5 py-1.5 text-xs text-texto focus:outline-none focus:border-[#00a8e1] resize-none"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-opaco">
              Verso
            </label>
            <textarea
              rows={3}
              value={fcBack}
              onChange={(e) => setFcBack(e.target.value)}
              disabled={fcStatus === 'saving'}
              className="rk-vt-input w-full rounded-lg bg-fundo border border-borda px-2.5 py-1.5 text-xs text-texto focus:outline-none focus:border-[#00a8e1] resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setFcStatus('idle');
                setActionError(null);
              }}
              disabled={fcStatus === 'saving'}
              className="rk-vt-action-btn px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-borda text-opaco hover:text-texto cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmSaveFlashcard()}
              disabled={!fcFront.trim() || !fcBack.trim() || fcStatus === 'saving'}
              className="rk-vt-fc-save-btn flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-orange-500 text-white hover:brightness-110 transition-all cursor-pointer disabled:opacity-45"
            >
              {fcStatus === 'saving' ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Check size={12} />
                  <span>Salvar Flashcard</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Erro discreto das ações */}
      {actionError && (
        <div className="flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 bg-red-500/10 border border-red-500/25 text-[10px] text-red-400 font-medium">
          <AlertCircle size={12} className="shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}
    </div>
  );
});

export default NobTutorDbActions;