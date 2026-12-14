import { markPreferenceDirty } from './cloudPreferences';
export type PlayerSkinId =
  | 'auto'
  | 'default'
  | 'duel'
  | 'neopop'
  | 'gameshow'
  | 'editorial'
  | 'cyber';

export type ResolvedPlayerSkinId = Exclude<PlayerSkinId, 'auto'>;

export interface PlayerSkinPreferences {
  skin: PlayerSkinId;
  showCompanion: boolean;
  soundEffects: boolean;
}

export interface PlayerSkinMeta {
  id: PlayerSkinId;
  name: string;
  tagline: string;
  badge: string;
  previewBg: string;
  previewCard: string;
  previewAccent: string;
  previewText: string;
  recommendedCompanion: boolean;
}

export const PLAYER_SKIN_STORAGE_KEY = 'reino_player_skin_v1';
const SYSTEM_THEME_KEY_REF = 'reino_system_theme_v1';

export const DEFAULT_PLAYER_SKIN_PREFS: PlayerSkinPreferences = {
  skin: 'auto',
  showCompanion: true,
  soundEffects: false,
};

export const PLAYER_SKINS: PlayerSkinMeta[] = [
  {
    id: 'auto',
    name: 'Seguir Tema do Sistema',
    tagline: 'Adapta o player automaticamente ao tema global ativo.',
    badge: 'Automático',
    previewBg: 'linear-gradient(135deg, #4c1d95 0%, #0f171e 50%, #14b8a6 100%)',
    previewCard: '#ffffff',
    previewAccent: '#facc15',
    previewText: '#0f172a',
    recommendedCompanion: true,
  },
  {
    id: 'default',
    name: 'StudyKing Clássico',
    tagline: 'Visual original do sistema, limpo e direto.',
    badge: 'Clássico',
    previewBg: '#0f171e',
    previewCard: '#19222c',
    previewAccent: '#00a8e1',
    previewText: '#e2e8f0',
    recommendedCompanion: false,
  },
  {
    id: 'duel',
    name: 'Desafio Arcade',
    tagline: 'Petróleo escuro, card creme tátil e feedback esmeralda.',
    badge: 'Gamificado',
    previewBg: '#082028',
    previewCard: '#f7f5ee',
    previewAccent: '#2dd475',
    previewText: '#0f172a',
    recommendedCompanion: true,
  },
  {
    id: 'neopop',
    name: 'Neo-Pop HQ',
    tagline: 'Contorno marcante, sombra turquesa 3D e badges roxos.',
    badge: 'Dinâmico',
    previewBg: '#5b5f66',
    previewCard: '#ffffff',
    previewAccent: '#14b8a6',
    previewText: '#111827',
    recommendedCompanion: true,
  },
  {
    id: 'gameshow',
    name: 'Palco Quiz Show',
    tagline: 'Energia de palco com fundo radial dourado e topo roxo.',
    badge: 'Show',
    previewBg: '#eab308',
    previewCard: '#ffffff',
    previewAccent: '#6d28d9',
    previewText: '#111827',
    recommendedCompanion: true,
  },
  {
    id: 'editorial',
    name: 'Banca Editorial',
    tagline: 'Cartão azul-gelo refinado com grade 2 colunas no PC.',
    badge: 'Prova',
    previewBg: '#eff6ff',
    previewCard: '#ffffff',
    previewAccent: '#1d4ed8',
    previewText: '#0f172a',
    recommendedCompanion: false,
  },
  {
    id: 'cyber',
    name: 'Cyber Focus HUD',
    tagline: 'Obsidiana futurista com brilho ciano e contraste tático.',
    badge: 'Noturno',
    previewBg: '#050814',
    previewCard: '#0c1226',
    previewAccent: '#22d3ee',
    previewText: '#e2e8f0',
    recommendedCompanion: true,
  },
];

export function mapSystemThemeToPlayerSkin(systemThemeId?: string | null): ResolvedPlayerSkinId {
  if (systemThemeId === 'gameshow') return 'gameshow';
  if (systemThemeId === 'duel') return 'duel';
  if (systemThemeId === 'neopop') return 'neopop';
  if (systemThemeId === 'cyber') return 'cyber';
  return 'default';
}

export function resolveEffectivePlayerSkin(
  skin: PlayerSkinId,
  systemThemeOverride?: string | null
): ResolvedPlayerSkinId {
  if (skin && skin !== 'auto') return skin;

  let currentSystemTheme = systemThemeOverride;
  if (!currentSystemTheme && typeof window !== 'undefined') {
    currentSystemTheme =
      document.documentElement.getAttribute('data-system-theme') ||
      localStorage.getItem(SYSTEM_THEME_KEY_REF) ||
      'dark';
  }
  return mapSystemThemeToPlayerSkin(currentSystemTheme);
}

export function loadPlayerSkinPreferences(): PlayerSkinPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_PLAYER_SKIN_PREFS };
  try {
    const raw = localStorage.getItem(PLAYER_SKIN_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_SKIN_PREFS };
    return { ...DEFAULT_PLAYER_SKIN_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PLAYER_SKIN_PREFS };
  }
}

export function applyPlayerSkinPreferences(
  prefs: PlayerSkinPreferences,
  systemThemeOverride?: string | null
) {
  if (typeof document === 'undefined') return;
  const resolved = resolveEffectivePlayerSkin(prefs.skin || 'auto', systemThemeOverride);
  const root = document.documentElement;
  root.setAttribute('data-player-skin', resolved);
  root.setAttribute('data-player-companion', prefs.showCompanion ? 'on' : 'off');
}

export function syncPlayerSkinWithSystemTheme(systemThemeId: string) {
  const prefs = loadPlayerSkinPreferences();
  applyPlayerSkinPreferences(prefs, systemThemeId);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('reino_player_skin_updated', { detail: prefs }));
  }
}

export function saveAndApplyPlayerSkinPreferences(prefs: PlayerSkinPreferences) {
 applyPlayerSkinPreferences(prefs);
 if (typeof window !== 'undefined') {
 try {
 localStorage.setItem(PLAYER_SKIN_STORAGE_KEY, JSON.stringify(prefs));
 window.dispatchEvent(new CustomEvent('reino_player_skin_updated', { detail: prefs }));
 markPreferenceDirty('playerSkin');
 } catch {}
 }
}

export function initPlayerSkinPreferences(): PlayerSkinPreferences {
  const prefs = loadPlayerSkinPreferences();
  applyPlayerSkinPreferences(prefs);
  return prefs;
}

// === FRASES REATIVAS DO COMPANHEIRO ===
const IDLE_MESSAGES = [
  'Bora! Você consegue.',
  'Leia com calma e elimine as pegadinhas.',
  'Foco total nessa questão!',
  'Confie na sua preparação.',
  'Atenção aos detalhes do enunciado.',
];

const CORRECT_MESSAGES = [
  'Acertou! Mandou muito bem!',
  'Na mosca! Ritmo de aprovação!',
  'Excelente leitura! Continue assim.',
  'Brilhou! Mais um passo rumo à vaga.',
];

const STREAK_MESSAGES = [
  'Imparável! Sequência de campeão!',
  'Em chamas! Ninguém segura esse ritmo!',
  'Combo perfeito! Domínio total do assunto!',
];

const WRONG_MESSAGES = [
  'Quase! O erro agora evita o erro na prova.',
  'Sem desanimar — leia o comentário e fixe o detalhe.',
  'Boa tentativa! Essa vai ficar gravada na memória.',
];

export function getCompanionMessage(
  status: 'idle' | 'correct' | 'wrong',
  streak: number,
  seed: number = 0
): string {
  const pick = (arr: string[]) => arr[Math.abs(seed) % arr.length];
  if (status === 'correct') {
    return streak >= 3 ? pick(STREAK_MESSAGES) : pick(CORRECT_MESSAGES);
  }
  if (status === 'wrong') return pick(WRONG_MESSAGES);
  return pick(IDLE_MESSAGES);
}

// === SINTETIZADOR DE SONS TÁTEIS (WEB AUDIO API — 100% OFFLINE) ===
let sharedAudioCtx: AudioContext | null = null;
let voiceTutorAudioMuted = false;

export function setPlayerSoundMutedByVoice(muted: boolean) {
  voiceTutorAudioMuted = Boolean(muted);
}

export function isPlayerSoundMutedByVoice(): boolean {
  return voiceTutorAudioMuted;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playPlayerSound(kind: 'select' | 'correct' | 'wrong' | 'flip', forcePlay: boolean = false) {
  if (!forcePlay) {
    if (voiceTutorAudioMuted) return;
    const prefs = loadPlayerSkinPreferences();
    if (!prefs.soundEffects) return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    const tone = (freq: number, startOffset: number, duration: number, type: OscillatorType, volume: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(volume, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'select') {
      tone(520, 0, 0.06, 'sine', 0.06);
    } else if (kind === 'flip') {
      tone(420, 0, 0.07, 'triangle', 0.05);
      tone(620, 0.04, 0.07, 'triangle', 0.04);
    } else if (kind === 'correct') {
      tone(523.25, 0, 0.14, 'sine', 0.09);
      tone(659.25, 0.07, 0.16, 'sine', 0.09);
      tone(783.99, 0.14, 0.24, 'sine', 0.1);
    } else if (kind === 'wrong') {
      tone(280, 0, 0.14, 'triangle', 0.08);
      tone(210, 0.1, 0.22, 'triangle', 0.08);
    }
  } catch {}
}