'use client';

import React, { useState, useEffect } from 'react';
import { Smartphone } from 'lucide-react';

export default function OrientationLock() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
    if (savedTheme) setTheme(savedTheme);

    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    window.addEventListener('reino_system_theme_updated', handleThemeEvent);
    return () => window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
  }, []);

  const isLight = theme === 'light';

  return (
    <div
      className={`rk-orient-overlay hidden max-md:portrait:flex fixed inset-0 z-[999999] flex-col items-center justify-center p-6 text-center transition-colors duration-300 backdrop-blur-xl ${
        isLight ? 'bg-fundo/95 text-texto' : 'bg-[#0f171e]/95 text-white'
      }`}
    >
      <div className="rk-orient-card w-full max-w-[320px] rounded-3xl p-7 flex flex-col items-center">
        <div
          className={`rk-orient-circle w-24 h-24 mb-7 rounded-full flex items-center justify-center border shadow-2xl relative ${
            isLight
              ? 'bg-white border-borda shadow-[0_20px_50px_rgba(0,0,0,0.1)]'
              : 'bg-superficie border-white/10'
          }`}
        >
          <Smartphone
            size={48}
            className={`rk-orient-icon animate-[spin_2s_ease-in-out_infinite] ${
              isLight ? 'text-sky-600' : 'text-[#00a8e1]'
            }`}
            strokeWidth={1.5}
          />
          <div
            className={`rk-orient-badge absolute -right-2 -bottom-2 w-8 h-8 rounded-full flex items-center justify-center border-2 font-black shadow-md ${
              isLight
                ? 'bg-sky-100 border-white text-sky-600'
                : 'bg-[#00a8e1]/20 border-[#19222c] text-[#00a8e1]'
            }`}
          >
            ↻
          </div>
        </div>

        <h2 className="text-2xl font-black mb-2.5 tracking-tight transition-colors">
          Gire o seu celular
        </h2>
        <p
          className={`text-sm font-medium leading-relaxed transition-colors ${
            isLight ? 'text-opaco' : 'text-[#8197a4]'
          }`}
        >
          Para acessar esta ferramenta com o máximo de performance, use o dispositivo no modo paisagem.
        </p>
      </div>
    </div>
  );
}