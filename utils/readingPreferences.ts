import { markPreferenceDirty } from './cloudPreferences';

export type FontFamilyKey = 'system' | 'editorial' | 'clean' | 'legible';
export type ItemsBoxStyle = 'card' | 'minimal' | 'clean';
export type TextAlignOption = 'left' | 'justify';

export interface ReadingPreferences {
  fontFamily: FontFamilyKey;
  promptSize: number;          // 13 a 22 (px)
  promptWeight: 400 | 500 | 700;
  promptLineHeight: number;    // 1.5 | 1.75 | 2.0
  promptAlign: TextAlignOption;
  itemsSize: number;           // 13 a 21 (px)
  itemsStyle: ItemsBoxStyle;
  optionSize: number;          // 13 a 20 (px)
  optionWeight: 400 | 500 | 600;
  explanationSize: number;     // 12 a 19 (px)
}

export const STORAGE_KEY = 'reino_reading_prefs_v1';

export const DEFAULT_READING_PREFS: ReadingPreferences = {
  fontFamily: 'system',
  promptSize: 16,
  promptWeight: 400,
  promptLineHeight: 1.75,
  promptAlign: 'left',
  itemsSize: 15,
  itemsStyle: 'card',
  optionSize: 15,
  optionWeight: 400,
  explanationSize: 14,
};

export const READING_PRESETS: Record<
 string,
 { label: string; description: string; prefs: ReadingPreferences }
> = {
  qconcursos: {
    label: 'Padrão QConcursos',
    description: 'Leitura leve, limpa e sem fadiga visual',
    prefs: { ...DEFAULT_READING_PREFS },
  },
  conforto: {
    label: 'Conforto Ampliado',
    description: 'Fontes maiores e entrelinha mais aberta',
    prefs: {
      fontFamily: 'clean',
      promptSize: 18,
      promptWeight: 400,
      promptLineHeight: 1.9,
      promptAlign: 'left',
      itemsSize: 17,
      itemsStyle: 'card',
      optionSize: 17,
      optionWeight: 400,
      explanationSize: 16,
    },
  },
  compacto: {
    label: 'Compacto (Prova)',
    description: 'Mais texto visível por tela sem rolar muito',
    prefs: {
      fontFamily: 'system',
      promptSize: 14,
      promptWeight: 400,
      promptLineHeight: 1.55,
      promptAlign: 'justify',
      itemsSize: 14,
      itemsStyle: 'minimal',
      optionSize: 14,
      optionWeight: 400,
      explanationSize: 13,
    },
  },
  editorial: {
    label: 'Livro / Jurídico',
    description: 'Fonte serifada clássica para textos longos',
    prefs: {
      fontFamily: 'editorial',
      promptSize: 17,
      promptWeight: 400,
      promptLineHeight: 1.8,
      promptAlign: 'justify',
      itemsSize: 16,
      itemsStyle: 'minimal',
      optionSize: 15,
      optionWeight: 400,
      explanationSize: 15,
    },
  },
};

const FONT_STACKS: Record<FontFamilyKey, string> = {
  system: 'var(--font-geist-sans), system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  clean: '"Segoe UI", "Inter", system-ui, -apple-system, sans-serif',
  editorial: 'Georgia, "Cambria", "Times New Roman", serif',
  legible: 'Verdana, "Tahoma", system-ui, sans-serif',
};

export function loadReadingPreferences(): ReadingPreferences {
  if (typeof window === 'undefined') return DEFAULT_READING_PREFS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_READING_PREFS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_READING_PREFS, ...parsed };
  } catch {
    return DEFAULT_READING_PREFS;
  }
}

export function applyReadingPreferences(prefs: ReadingPreferences) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  root.style.setProperty('--rk-font-family', FONT_STACKS[prefs.fontFamily] || FONT_STACKS.system);
  root.style.setProperty('--rk-letter-spacing', prefs.fontFamily === 'legible' ? '0.025em' : '0.01em');

  root.style.setProperty('--rk-prompt-size', `${prefs.promptSize}px`);
  root.style.setProperty('--rk-prompt-weight', String(prefs.promptWeight));
  root.style.setProperty('--rk-prompt-lh', String(prefs.promptLineHeight));
  root.style.setProperty('--rk-prompt-align', prefs.promptAlign);

  root.style.setProperty('--rk-items-size', `${prefs.itemsSize}px`);
  root.style.setProperty('--rk-option-size', `${prefs.optionSize}px`);
  root.style.setProperty('--rk-option-weight', String(prefs.optionWeight));
  root.style.setProperty('--rk-explanation-size', `${prefs.explanationSize}px`);

  root.setAttribute('data-items-style', prefs.itemsStyle);
}

export function saveAndApplyReadingPreferences(prefs: ReadingPreferences) {
 applyReadingPreferences(prefs);

 if (typeof window !== 'undefined') {
  try {
   localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
   markPreferenceDirty('reading');
  } catch {}
 }
}

export function initReadingPreferences() {
  const prefs = loadReadingPreferences();
  applyReadingPreferences(prefs);
  return prefs;
}