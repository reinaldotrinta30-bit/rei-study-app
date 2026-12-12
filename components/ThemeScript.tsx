'use client';

import { useRef } from 'react';
import { useServerInsertedHTML } from 'next/navigation';

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('reino_system_theme_v1');var l=localStorage.getItem('reino_theme');var t=s||(l==='light'?'light':'dark');var lightSet={light:1,gameshow:1,neopop:1};document.documentElement.setAttribute('data-system-theme',t);document.documentElement.setAttribute('data-theme',lightSet[t]?'light':'dark');}catch(e){}})();`;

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