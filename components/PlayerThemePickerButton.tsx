'use client';

import React, { useEffect, useState } from 'react';
import { Sun, Moon, Palette, Check } from 'lucide-react';
import {
  SYSTEM_THEMES,
  SystemThemeId,
  loadSystemTheme,
  saveAndApplySystemTheme,
} from '../utils/systemThemes';

interface PlayerThemePickerButtonProps {
  isLight: boolean;
  variant?: 'square' | 'round';
}

export default function PlayerThemePickerButton({
  isLight,
  variant = 'square',
}: PlayerThemePickerButtonProps) {
  const [systemTheme, setSystemTheme] = useState<SystemThemeId>('dark');
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setSystemTheme(loadSystemTheme());

    const onThemeSync = (e: Event) => {
      const detail = (e as CustomEvent<{ systemTheme?: SystemThemeId }>).detail;
      if (detail?.systemTheme) setSystemTheme(detail.systemTheme);
    };
    window.addEventListener('reino_system_theme_updated', onThemeSync);
    return () => window.removeEventListener('reino_system_theme_updated', onThemeSync);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen]);

  const handleSelect = (nextId: SystemThemeId) => {
    const meta = saveAndApplySystemTheme(nextId);
    setSystemTheme(meta.id);
    setIsOpen(false);
  };

  const buttonClasses =
    variant === 'round'
      ? `w-8 h-8 md:w-9 md:h-9 rounded-full transition-colors cursor-pointer flex items-center justify-center shrink-0 shadow-sm border ${
          isOpen
            ? isLight
              ? 'text-sky-600 bg-sky-50 border-sky-300'
              : 'text-[#00a8e1] bg-[#00a8e1]/15 border-[#00a8e1]/40'
            : isLight
            ? 'text-opaco hover:text-sky-600 hover:bg-hover border-transparent hover:border-borda'
            : 'text-[#8197a4] hover:text-[#00a8e1] hover:bg-white/5 border-transparent'
        }`
      : `p-1.5 md:p-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center shadow-sm border ${
          isOpen
            ? isLight
              ? 'text-sky-600 bg-sky-50 border-sky-300'
              : 'text-[#00a8e1] bg-[#00a8e1]/15 border-[#00a8e1]/40'
            : isLight
            ? 'text-opaco hover:text-sky-600 hover:bg-hover border-transparent hover:border-borda'
            : 'text-[#8197a4] hover:text-[#00a8e1] hover:bg-white/5 border-transparent'
        }`;

  return (
    <div className="hidden md:inline-flex relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className={buttonClasses}
        title="Alterar Tema do Sistema"
        aria-label="Alterar Tema do Sistema"
      >
        {systemTheme === 'dark' ? (
          <Sun size={18} className="md:w-5 md:h-5" />
        ) : systemTheme === 'light' ? (
          <Moon size={18} className="md:w-5 md:h-5" />
        ) : (
          <Palette size={18} className="md:w-5 md:h-5" />
        )}
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-[9998]"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
            }}
          />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-full mt-2.5 w-60 rounded-2xl bg-superficie border border-borda shadow-2xl p-2 z-[9999] flex flex-col gap-1 animate-in fade-in zoom-in-95 duration-150"
          >
            <span className="text-[10px] font-black uppercase tracking-widest text-opaco px-2.5 py-1 text-left">
              Tema do Sistema
            </span>
            {SYSTEM_THEMES.map((t) => {
              const active = systemTheme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelect(t.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-hover text-texto'
                      : 'text-opaco hover:bg-hover hover:text-texto'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-5 h-5 rounded-full border border-black/25 shrink-0 flex items-center justify-center overflow-hidden"
                      style={{ background: t.previewBg }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ background: t.previewAccent }}
                      />
                    </span>
                    <span className="truncate">{t.name}</span>
                  </span>
                  {active && <Check size={14} className="shrink-0 text-emerald-500" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}