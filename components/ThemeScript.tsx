'use client';

import { useRef } from 'react';
import { useServerInsertedHTML } from 'next/navigation';

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('reino_system_theme_v1');var l=localStorage.getItem('reino_theme');var t=s||(l==='light'?'light':'dark');var lightSet={light:1,gameshow:1,neopop:1};var bgMap={dark:'#0f171e',light:'#e8edf5',gameshow:'#eab308',duel:'#071b22',neopop:'#5b6068',cyber:'#050814'};var root=document.documentElement;root.setAttribute('data-system-theme',t);root.setAttribute('data-theme',lightSet[t]?'light':'dark');root.style.backgroundColor=bgMap[t]||'#0f171e';}catch(e){}})();`;

export default function ThemeScript() {
  const inserted = useRef(false);

  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return (
      <script
        id="reino-theme-init"
        dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
      />
    );
  });

  return null;
}