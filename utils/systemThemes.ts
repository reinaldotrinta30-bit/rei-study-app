import { syncPlayerSkinWithSystemTheme } from './playerSkins';
import { markPreferenceDirty } from './cloudPreferences';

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
    root.style.removeProperty('background-color');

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
      markPreferenceDirty('systemTheme');
    } catch {}
  }

  return meta;
}

export function initSystemTheme(): SystemThemeMeta {
  const id = loadSystemTheme();
  return applySystemTheme(id);
}

export const MAP_BG_FOLLOW_THEME_STORAGE_KEY = 'reino_map_bg_follow_theme_v1';

export interface MapThemeBackdrop {
  background: string;
  minimapBackground: string;
  swatch: string;
  isLightBackdrop: boolean;
  sunColor: string;
  waveColor: string;
  foamColor: string;
  foamStroke: string;
  routeColor: string;
  routeDotColor: string;
  ringColor: string;
  minimapRectBorder: string;
  minimapRectBg: string;
}

export function loadMapBgFollowTheme(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(MAP_BG_FOLLOW_THEME_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveMapBgFollowTheme(enabled: boolean): void {
 if (typeof window === 'undefined') return;
 try {
 localStorage.setItem(
 MAP_BG_FOLLOW_THEME_STORAGE_KEY,
 enabled ? 'true' : 'false'
 );
 markPreferenceDirty('mapBgFollowTheme');
 } catch {}
}

export function getMapThemeBackdrop(themeId: SystemThemeId): MapThemeBackdrop {
  switch (themeId) {
    case 'gameshow':
      return {
        background:
          'radial-gradient(ellipse at 50% 40%, #fffdf2 0%, #fef3c7 54%, #f2cf66 100%)',
        minimapBackground:
          'radial-gradient(ellipse at 50% 45%, #fffbeb 0%, #fde68a 88%)',
        swatch: 'linear-gradient(135deg, #fffbeb 0%, #facc15 100%)',
        isLightBackdrop: true,
        sunColor: '#ffffff',
        waveColor: 'rgba(146, 64, 14, 0.24)',
        foamColor: 'rgba(255, 255, 255, 0.65)',
        foamStroke: 'rgba(120, 53, 15, 0.36)',
        routeColor: 'rgba(76, 29, 149, 0.42)',
        routeDotColor: '#6d28d9',
        ringColor: 'rgba(120, 53, 15, 0.16)',
        minimapRectBorder: 'rgba(76, 29, 149, 0.9)',
        minimapRectBg: 'rgba(109, 40, 217, 0.12)',
      };

    case 'light':
      return {
        background:
          'radial-gradient(ellipse at 50% 40%, #f8fafc 0%, #e5ecf4 56%, #ccd8e6 100%)',
        minimapBackground:
          'radial-gradient(ellipse at 50% 45%, #f8fafc 0%, #d4e0ee 88%)',
        swatch: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 100%)',
        isLightBackdrop: true,
        sunColor: '#ffffff',
        waveColor: 'rgba(30, 58, 95, 0.2)',
        foamColor: 'rgba(255, 255, 255, 0.72)',
        foamStroke: 'rgba(30, 58, 95, 0.3)',
        routeColor: 'rgba(2, 132, 199, 0.45)',
        routeDotColor: '#0284c7',
        ringColor: 'rgba(15, 23, 42, 0.12)',
        minimapRectBorder: 'rgba(3, 105, 161, 0.92)',
        minimapRectBg: 'rgba(2, 132, 199, 0.14)',
      };

    case 'neopop':
      return {
        background:
          'radial-gradient(ellipse at 50% 40%, #687382 0%, #4d5561 58%, #343b45 100%)',
        minimapBackground:
          'radial-gradient(ellipse at 50% 45%, #646e7c 0%, #373e48 88%)',
        swatch: 'linear-gradient(135deg, #687382 0%, #14b8a6 100%)',
        isLightBackdrop: false,
        sunColor: '#5eead4',
        waveColor: 'rgba(94, 234, 212, 0.34)',
        foamColor: '#ccfbf1',
        foamStroke: '#5eead4',
        routeColor: 'rgba(94, 234, 212, 0.48)',
        routeDotColor: '#2dd4bf',
        ringColor: 'rgba(204, 251, 241, 0.14)',
        minimapRectBorder: 'rgba(45, 212, 191, 0.95)',
        minimapRectBg: 'rgba(20, 184, 166, 0.18)',
      };

    case 'duel':
      return {
        background:
          'radial-gradient(ellipse at 50% 40%, #11404d 0%, #071b22 60%, #041015 100%)',
        minimapBackground:
          'radial-gradient(ellipse at 50% 45%, #123e4a 0%, #06171d 88%)',
        swatch: 'linear-gradient(135deg, #11404d 0%, #2dd475 100%)',
        isLightBackdrop: false,
        sunColor: '#2dd475',
        waveColor: 'rgba(45, 212, 117, 0.3)',
        foamColor: '#a7f3d0',
        foamStroke: '#34d399',
        routeColor: 'rgba(45, 212, 117, 0.42)',
        routeDotColor: '#2dd475',
        ringColor: 'rgba(167, 243, 208, 0.11)',
        minimapRectBorder: 'rgba(45, 212, 117, 0.92)',
        minimapRectBg: 'rgba(45, 212, 117, 0.16)',
      };

    case 'cyber':
      return {
        background:
          'radial-gradient(ellipse at 50% 40%, #0e1e3d 0%, #050814 62%, #02040a 100%)',
        minimapBackground:
          'radial-gradient(ellipse at 50% 45%, #0e1d3a 0%, #040712 88%)',
        swatch: 'linear-gradient(135deg, #0e1e3d 0%, #22d3ee 100%)',
        isLightBackdrop: false,
        sunColor: '#22d3ee',
        waveColor: 'rgba(34, 211, 238, 0.32)',
        foamColor: '#cffafe',
        foamStroke: '#22d3ee',
        routeColor: 'rgba(34, 211, 238, 0.45)',
        routeDotColor: '#22d3ee',
        ringColor: 'rgba(34, 211, 238, 0.14)',
        minimapRectBorder: 'rgba(34, 211, 238, 0.95)',
        minimapRectBg: 'rgba(34, 211, 238, 0.16)',
      };

    case 'dark':
    default:
      return {
        background:
          'radial-gradient(ellipse at 50% 40%, #172a3c 0%, #0f171e 60%, #080e14 100%)',
        minimapBackground:
          'radial-gradient(ellipse at 50% 45%, #172a3c 0%, #0c131a 88%)',
        swatch: 'linear-gradient(135deg, #172a3c 0%, #00a8e1 100%)',
        isLightBackdrop: false,
        sunColor: '#38bdf8',
        waveColor: 'rgba(186, 230, 253, 0.28)',
        foamColor: '#bae6fd',
        foamStroke: '#7dd3fc',
        routeColor: 'rgba(186, 230, 253, 0.38)',
        routeDotColor: '#38bdf8',
        ringColor: 'rgba(186, 230, 253, 0.1)',
        minimapRectBorder: 'rgba(103, 232, 249, 0.9)',
        minimapRectBg: 'rgba(34, 211, 238, 0.14)',
      };
  }
}