'use client';

import React, { useState, useEffect } from 'react';
import { Smartphone } from 'lucide-react';

export default function OrientationLock() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, []);

  const isLight = theme === 'light';

  return (
    <div className={`hidden max-md:portrait:flex fixed inset-0 z-[999999] flex-col items-center justify-center p-8 text-center transition-colors duration-300 backdrop-blur-xl ${isLight ? 'bg-fundo/95 text-texto' : 'bg-[#0f171e]/95 text-white'}`}>
      
      <div className={`w-24 h-24 mb-8 rounded-full flex items-center justify-center border shadow-2xl relative ${isLight ? 'bg-white border-borda shadow-[0_20px_50px_rgba(0,0,0,0.1)]' : 'bg-superficie border-white/10'}`}>
        <Smartphone 
          size={48} 
          className={`animate-[spin_2s_ease-in-out_infinite] ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} 
          strokeWidth={1.5}
        />
        <div className={`absolute -right-2 -bottom-2 w-8 h-8 rounded-full flex items-center justify-center border-2 font-black shadow-md ${isLight ? 'bg-sky-100 border-white text-sky-600' : 'bg-[#00a8e1]/20 border-[#19222c] text-[#00a8e1]'}`}>
          ↻
        </div>
      </div>

      <h2 className="text-2xl font-black mb-3 drop-shadow-sm tracking-tight transition-colors">Gire o seu celular</h2>
      <p className={`text-base font-medium max-w-[280px] leading-relaxed transition-colors ${isLight ? 'text-opaco' : 'text-[#8197a4]'}`}>
        Para acessar esta ferramenta com o máximo de performance, use o dispositivo no modo paisagem.
      </p>
      
    </div>
  );
}