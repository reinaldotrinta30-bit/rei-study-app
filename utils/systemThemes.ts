import { syncPlayerSkinWithSystemTheme } from './playerSkins';

export type SystemThemeId =
  | 'dark'
  | 'light'
  | 'gameshow'
  | 'duel'
  | 'neopop'
  | 'cyber';

export interface SystemThemeMeta {
  id: SystemThemeId;
  name: string;
  tagline: string;
  badge: string;
  basePolarity: 'dark' | 'light';
  metaThemeColor: string;
  previewBg: string;
  previewSidebar: string;
  previewCard: string;
  previewAccent: string;
}

export const SYSTEM_THEME_STORAGE_KEY = 'reino_system_theme_v1';

export const SYSTEM_THEMES: SystemThemeMeta[] = [
  {
    id: 'dark',
    name: 'StudyKing Escuro',
    tagline: 'Design oficial noturno com contraste suave.',
    badge: 'Padrão',
    basePolarity: 'dark',
    metaThemeColor: '#0f171e',
    previewBg: '#0f171e',
    previewSidebar: '#19222c',
    previewCard: '#19222c',
    previewAccent: '#00a8e1',
  },
  {
    id: 'light',
    name: 'StudyKing Claro',
    tagline: 'Titânio e zinco fosco para ambientes iluminados.',
    badge: 'Clássico',
    basePolarity: 'light',
    metaThemeColor: '#e4e4e7',
    previewBg: '#e4e4e7',
    previewSidebar: '#f4f4f5',
    previewCard: '#ffffff',
    previewAccent: '#0284c7',
  },
  {
    id: 'gameshow',
    name: 'Palco Quiz Show',
    tagline: 'Palco dourado radial, roxo real e cards 3D vibrantes.',
    badge: 'Show',
    basePolarity: 'light',
    metaThemeColor: '#4c1d95',
    previewBg: '#eab308',
    previewSidebar: '#4c1d95',
    previewCard: '#ffffff',
    previewAccent: '#6d28d9',
  },
  {
    id: 'duel',
    name: 'Desafio Arcade',
    tagline: 'Petróleo profundo, toque 3D tátil e energia esmeralda.',
    badge: 'Gamificado',
    basePolarity: 'dark',
    metaThemeColor: '#071b22',
    previewBg: '#071b22',
    previewSidebar: '#0a252e',
    previewCard: '#10323d',
    previewAccent: '#2dd475',
  },
  {
    id: 'neopop',
    name: 'Neo-Pop HQ',
    tagline: 'Contorno marcante, barra turquesa e sombras deslocadas.',
    badge: 'Dinâmico',
    basePolarity: 'light',
    metaThemeColor: '#14b8a6',
    previewBg: '#5b6068',
    previewSidebar: '#14b8a6',
    previewCard: '#ffffff',
    previewAccent: '#6d28d9',
  },
  {
    id: 'cyber',
    name: 'Cyber Focus HUD',
    tagline: 'Obsidiana tática com grade sutil e bordas ciano neon.',
    badge: 'Noturno',
    basePolarity: 'dark',
    metaThemeColor: '#050814',
    previewBg: '#050814',
    previewSidebar: '#080e20',
    previewCard: '#0c1226',
    previewAccent: '#22d3ee',
  },
];

const VALID_IDS = new Set<string>(SYSTEM_THEMES.map((t) => t.id));

export function getSystemThemeMeta(id: SystemThemeId): SystemThemeMeta {
  return SYSTEM_THEMES.find((t) => t.id === id) || SYSTEM_THEMES[0];
}

export function loadSystemTheme(): SystemThemeId {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem(SYSTEM_THEME_STORAGE_KEY);
    if (saved && VALID_IDS.has(saved)) return saved as SystemThemeId;

    // Migração suave para quem já usava reino_theme
    const legacy = localStorage.getItem('reino_theme');
    if (legacy === 'light') return 'light';
    return 'dark';
  } catch {
    return 'dark';
  }
}

export function applySystemTheme(themeId: SystemThemeId): SystemThemeMeta {
  const meta = getSystemThemeMeta(themeId);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-system-theme', meta.id);
    root.setAttribute('data-theme', meta.basePolarity);

    let metaColor = document.querySelector('meta[name="theme-color"]');
    if (!metaColor) {
      metaColor = document.createElement('meta');
      metaColor.setAttribute('name', 'theme-color');
      document.head.appendChild(metaColor);
    }
    metaColor.setAttribute('content', meta.metaThemeColor);
  }

  // Sincroniza o player automaticamente se o usuário estiver no modo "Seguir Tema"
  syncPlayerSkinWithSystemTheme(meta.id);

  return meta;
}

export function saveAndApplySystemTheme(themeId: SystemThemeId): SystemThemeMeta {
  const meta = applySystemTheme(themeId);

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(SYSTEM_THEME_STORAGE_KEY, meta.id);
      localStorage.setItem('reino_theme', meta.basePolarity);
      window.dispatchEvent(
        new CustomEvent('reino_system_theme_updated', {
          detail: { systemTheme: meta.id, basePolarity: meta.basePolarity },
        })
      );
    } catch {}
  }

  return meta;
}

export function initSystemTheme(): SystemThemeMeta {
  const id = loadSystemTheme();
  return applySystemTheme(id);
}