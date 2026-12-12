'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface PlayerJumpBarProps {
  currentIndex: number;
  totalItems: number;
  itemLabel?: string;
  isLight: boolean;
  accent?: 'sky' | 'orange';
  onJump: (targetIndex: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}

export default function PlayerJumpBar({
  currentIndex,
  totalItems,
  itemLabel = 'questão',
  isLight,
  accent = 'sky',
  onJump,
  onPrevious,
  onNext,
  onClose,
}: PlayerJumpBarProps) {
  const [isInputMode, setIsInputMode] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [hasError, setHasError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isInputMode) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isInputMode]);

  const handleConfirmJump = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const num = parseInt(inputValue.trim(), 10);
    if (isNaN(num) || num < 1 || num > totalItems) {
      setHasError(true);
      setTimeout(() => setHasError(false), 600);
      return;
    }
    onJump(num - 1);
    setInputValue('');
    setIsInputMode(false);
    onClose();
  };

  const accentBtnClass =
    accent === 'orange'
      ? isLight
        ? 'bg-orange-600 hover:bg-orange-700 text-white'
        : 'bg-orange-500 hover:bg-orange-400 text-white'
      : isLight
      ? 'bg-sky-700 hover:bg-sky-800 text-white'
      : 'bg-[#0284c7] hover:bg-[#0369a1] text-white';

  const focusBorderClass =
    accent === 'orange'
      ? 'focus:border-orange-500'
      : isLight
      ? 'focus:border-sky-600'
      : 'focus:border-[#00a8e1]';

  if (isInputMode) {
    return (
      <form
        onSubmit={handleConfirmJump}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
        className="rk-jump-bar w-full flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200"
      >
        <input
          ref={inputRef}
          type="number"
          inputMode="numeric"
          min={1}
          max={totalItems}
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            if (hasError) setHasError(false);
          }}
          placeholder={`Nº (1 a ${totalItems})`}
          className={`rk-jump-input flex-1 min-w-0 h-11 md:h-11 px-4 rounded-xl border text-sm font-bold focus:outline-none transition-colors ${
            hasError
              ? 'border-red-500 bg-red-500/10 text-red-500'
              : isLight
              ? `bg-fundo border-borda text-texto ${focusBorderClass}`
              : `bg-[#0f171e] border-white/15 text-white ${focusBorderClass}`
          }`}
        />

        <button
          type="submit"
          className={`rk-jump-btn-primary h-11 px-4 md:px-5 rounded-xl font-black text-xs md:text-sm whitespace-nowrap transition-all cursor-pointer shadow-md active:scale-95 ${accentBtnClass}`}
        >
          Ir para {itemLabel}
        </button>

        <button
          type="button"
          onClick={() => setIsInputMode(false)}
          className={`rk-jump-btn-sec h-11 w-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            isLight
              ? 'bg-fundo border-borda text-opaco hover:text-texto'
              : 'bg-white/5 border-white/10 text-opaco hover:text-white'
          }`}
          title="Voltar"
        >
          <X size={16} />
        </button>
      </form>
    );
  }

  return (
    <div className="rk-jump-bar w-full flex items-center justify-between md:justify-center md:gap-2.5 gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
      <button
        type="button"
        onClick={onPrevious}
        disabled={currentIndex <= 0}
        title="Anterior"
        aria-label="Anterior"
        className={`rk-jump-btn-sec h-11 px-3 md:px-0 md:w-11 rounded-xl font-bold text-xs md:text-sm flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed md:border md:shadow-sm ${
          isLight
            ? 'text-texto hover:bg-hover md:bg-white md:border-borda-forte md:hover:bg-fundo'
            : 'text-white/90 hover:bg-white/10 md:bg-[#0f171e] md:border-white/15 md:hover:border-white/35'
        }`}
      >
        <ChevronLeft size={18} /> <span className="md:hidden">Anterior</span>
      </button>

      <button
        type="button"
        onClick={() => setIsInputMode(true)}
        className={`rk-jump-btn-center h-11 px-4 md:px-6 rounded-xl border font-black text-xs md:text-sm whitespace-nowrap transition-all cursor-pointer shadow-sm active:scale-95 ${
          isLight
            ? 'bg-white border-borda-forte text-texto hover:bg-fundo'
            : 'bg-[#0f171e] border-white/20 text-white hover:border-white/40'
        }`}
      >
        Ir para {itemLabel}
      </button>

      <button
        type="button"
        onClick={onNext}
        disabled={currentIndex >= totalItems - 1}
        title="Próximo"
        aria-label="Próximo"
        className={`rk-jump-btn-sec h-11 px-3 md:px-0 md:w-11 rounded-xl font-bold text-xs md:text-sm flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed md:border md:shadow-sm ${
          isLight
            ? 'text-texto hover:bg-hover md:bg-white md:border-borda-forte md:hover:bg-fundo'
            : 'text-white/90 hover:bg-white/10 md:bg-[#0f171e] md:border-white/15 md:hover:border-white/35'
        }`}
      >
        <span className="md:hidden">Próximo</span> <ChevronRight size={18} />
      </button>
    </div>
  );
}