import {
  NobProvider,
  NobTutorContext,
  NobTutorMessage,
  NobTutorMode,
  buildTutorSystemPrompt,
  resolveNobTutorMode,
  stripHtmlForPrompt,
} from './nobQuestionTutor';
import { markPreferenceDirty } from './cloudPreferences';
import { GeminiLiveNobVoiceEngine } from './nobGeminiLiveEngine';
import {
  markNativeMicClosed,
  prepareNativeVoiceAudio,
  requestNativeMediaFocus,
  resetNativeAudioRoute,
  waitForBluetoothPlaybackReady,
  warmUpBluetoothAudioChannel,
} from './nobNativeAudioBridge';

// ============================================================================
// 1. CONTRATO ABSTRATO DO MOTOR DE VOZ (Pronto para troca de motor V1 -> V2)
// ============================================================================

export type NobVoiceEngineKind = 'modular_v1' | 'gemini_live';

export type NobVoiceState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export type NobHeadsetAction =
  | 'toggle_mic_or_interrupt'
  | 'read_item'
  | 'read_options'
  | 'read_full'
  | 'confirm_answer'
  | 'next_item'
  | 'previous_item'
  | 'flip_card'
  | 'activate_norteador'
  | 'none';

export interface NobHeadsetControls {
  playPause: NobHeadsetAction;
  nextTrack: NobHeadsetAction;
  previousTrack: NobHeadsetAction;
}

export const NOB_HEADSET_ACTION_OPTIONS: { id: NobHeadsetAction; label: string }[] = [
  { id: 'toggle_mic_or_interrupt', label: 'Falar / Parar / Interromper NOB' },
  { id: 'read_item', label: 'Ler Enunciado / Frente (Literal)' },
  { id: 'read_options', label: 'Ler Alternativas (Literal)' },
  { id: 'read_full', label: 'Ler Questão Completa (Literal)' },
  { id: 'confirm_answer', label: 'Confirmar Resposta Marcada' },
  { id: 'next_item', label: 'Próxima Questão / Card' },
  { id: 'previous_item', label: 'Questão / Card Anterior' },
  { id: 'flip_card', label: 'Virar Flashcard / Ler Comentário' },
  { id: 'activate_norteador', label: 'Ativar Modo Norteador (Dúvida)' },
  { id: 'none', label: 'Desativado' },
];

export const DEFAULT_NOB_HEADSET_CONTROLS: NobHeadsetControls = {
  playPause: 'toggle_mic_or_interrupt',
  nextTrack: 'next_item',
  previousTrack: 'read_item',
};

export interface NobVoicePreferences {
  engineKind: NobVoiceEngineKind;
  provider: NobProvider;
  speechRate: number; // 0.8 a 1.5
  voiceURI: string;   // '' = seleção automática pt-BR
  handsFree: boolean; // volta a ouvir automaticamente após o NOB terminar de falar
  headsetControls: NobHeadsetControls;
}

export interface NobVoiceCapabilities {
  supportsRealtimeBargeIn: boolean;
  supportsHandsFree: boolean;
  supportsStreamingText: boolean;
  requiresNetwork: boolean;
}

export interface NobVoiceError {
  code:
    | 'offline'
    | 'mic_unsupported'
    | 'mic_permission_denied'
    | 'mic_error'
    | 'llm_error'
    | 'tts_error'
    | 'engine_unavailable';
  message: string;
}

export interface NobVoiceEngineCallbacks {
  onStateChange?: (state: NobVoiceState) => void;
  onPartialTranscript?: (text: string) => void;
  onSpeechFinalized?: (transcript: string) => boolean | void | Promise<boolean | void>;
  onLiveToolCall?: (
    name: string,
    args: Record<string, any>
  ) => Promise<Record<string, any>> | Record<string, any>;
  onMessagesChange?: (messages: NobTutorMessage[]) => void;
  onModeChange?: (mode: NobTutorMode, previousMode: NobTutorMode) => void;
  onAudioActivityChange?: (active: boolean) => void; // true enquanto ouvindo ou falando (para silenciar playPlayerSound)
  onError?: (error: NobVoiceError) => void;
}

export interface NobVoiceEngine {
  readonly kind: NobVoiceEngineKind;
  readonly capabilities: NobVoiceCapabilities;

  getState(): NobVoiceState;
  getMode(): NobTutorMode;
  getMessages(): NobTutorMessage[];
  getPreferences(): NobVoicePreferences;

  startListening(): Promise<void>;
  stopListening(): Promise<void>;
  sendText(text: string): Promise<void>;
  speakDirect(text: string): Promise<void>;
  interrupt(options?: { resumeListening?: boolean }): Promise<void>;

  updateContext(nextContext: NobTutorContext): void;
  updatePreferences(partial: Partial<NobVoicePreferences>): void;

  clearSession(): Promise<void>;
  dispose(): Promise<void>;
}

// ============================================================================
// 2. PREFERÊNCIAS LOCAIS DE VOZ (Persistência + Defaults)
// ============================================================================

export const NOB_VOICE_PREFS_STORAGE_KEY = 'reino_nob_voice_prefs_v1';

export const DEFAULT_NOB_VOICE_PREFS: NobVoicePreferences = {
  engineKind: 'modular_v1',
  provider: 'gemini_lite',
  speechRate: 1.08,
  voiceURI: '',
  handsFree: false,
  headsetControls: { ...DEFAULT_NOB_HEADSET_CONTROLS },
};

const VALID_HEADSET_ACTIONS = new Set<string>(NOB_HEADSET_ACTION_OPTIONS.map((o) => o.id));

function parseHeadsetControls(raw: any): NobHeadsetControls {
  const pick = (val: any, fallback: NobHeadsetAction): NobHeadsetAction =>
    typeof val === 'string' && VALID_HEADSET_ACTIONS.has(val) ? (val as NobHeadsetAction) : fallback;

  return {
    playPause: pick(raw?.playPause, DEFAULT_NOB_HEADSET_CONTROLS.playPause),
    nextTrack: pick(raw?.nextTrack, DEFAULT_NOB_HEADSET_CONTROLS.nextTrack),
    previousTrack: pick(raw?.previousTrack, DEFAULT_NOB_HEADSET_CONTROLS.previousTrack),
  };
}

export function loadNobVoicePreferences(): NobVoicePreferences {
  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_NOB_VOICE_PREFS,
      headsetControls: { ...DEFAULT_NOB_HEADSET_CONTROLS },
    };
  }
  try {
    const raw = localStorage.getItem(NOB_VOICE_PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_NOB_VOICE_PREFS,
        headsetControls: { ...DEFAULT_NOB_HEADSET_CONTROLS },
      };
    }
    const parsed = JSON.parse(raw);
    return {
      engineKind: parsed.engineKind === 'gemini_live' ? 'gemini_live' : 'modular_v1',
      provider: ['gemini', 'gemini_lite', 'openai', 'groq'].includes(parsed.provider)
        ? parsed.provider
        : DEFAULT_NOB_VOICE_PREFS.provider,
      speechRate:
        typeof parsed.speechRate === 'number' && parsed.speechRate >= 0.75 && parsed.speechRate <= 1.6
          ? parsed.speechRate
          : DEFAULT_NOB_VOICE_PREFS.speechRate,
      voiceURI: typeof parsed.voiceURI === 'string' ? parsed.voiceURI : '',
      handsFree: Boolean(parsed.handsFree),
      headsetControls: parseHeadsetControls(parsed.headsetControls),
    };
  } catch {
    return {
      ...DEFAULT_NOB_VOICE_PREFS,
      headsetControls: { ...DEFAULT_NOB_HEADSET_CONTROLS },
    };
  }
}

export function saveNobVoicePreferences(partial: Partial<NobVoicePreferences>): NobVoicePreferences {
  const current = loadNobVoicePreferences();
  const merged: NobVoicePreferences = {
    ...current,
    ...partial,
    headsetControls: parseHeadsetControls({
      ...current.headsetControls,
      ...(partial.headsetControls || {}),
    }),
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(NOB_VOICE_PREFS_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('reino_nob_voice_prefs_updated', { detail: merged }));
      markPreferenceDirty('nobVoice');
    } catch {}
  }
  return merged;
}

// ============================================================================
// 3. CONVERSOR DE TEXTO PARA ORATÓRIA (Jurídico / Acadêmico / pt-BR)
// ============================================================================

const ORDINAL_MASC: Record<number, string> = {
  1: 'primeiro',
  2: 'segundo',
  3: 'terceiro',
  4: 'quarto',
  5: 'quinto',
  6: 'sexto',
  7: 'sétimo',
  8: 'oitavo',
  9: 'nono',
  10: 'décimo',
};

const ORDINAL_FEM: Record<number, string> = {
  1: 'primeira',
  2: 'segunda',
  3: 'terceira',
  4: 'quarta',
  5: 'quinta',
  6: 'sexta',
  7: 'sétima',
  8: 'oitava',
  9: 'nona',
  10: 'décima',
};

function romanToArabic(roman: string): number | null {
  const upper = roman.toUpperCase();
  if (!/^[IVXLCDM]+$/.test(upper)) return null;
  const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < upper.length; i++) {
    const cur = map[upper[i]];
    const next = map[upper[i + 1]] || 0;
    total += cur < next ? -cur : cur;
  }
  return total > 0 && total <= 500 ? total : null;
}

function speakOrdinal(numStr: string, feminine = false): string {
  const n = parseInt(numStr, 10);
  if (Number.isNaN(n)) return numStr;
  const table = feminine ? ORDINAL_FEM : ORDINAL_MASC;
  if (table[n]) return table[n];
  return String(n);
}

/**
 * Converte texto de resposta (com eventual Markdown, HTML ou abreviações jurídicas)
 * em texto natural pronto para leitura por TTS em português do Brasil.
 */
export function formatTextForSpeech(input: string): string {
  if (!input) return '';

  let text = input;

  // 1. Remove blocos de código e HTML
  text = text.replace(/```[\s\S]*?```/g, ' ');
  if (/<[a-z][\s\S]*>/i.test(text)) {
    text = stripHtmlForPrompt(text);
  }

  // 2. Remove Markdown mantendo o texto útil
  text = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/==(.*?)==/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');

  // 3. Converte expressões LaTeX residuais
  text = text
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$\n]+?)\$/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 sobre $2')
    .replace(/\\sqrt\{([^}]+)\}/g, 'raiz quadrada de $1')
    .replace(/\\pm/g, ' mais ou menos ')
    .replace(/\\times|\\cdot/g, ' vezes ')
    .replace(/\\div/g, ' dividido por ')
    .replace(/\\neq/g, ' diferente de ')
    .replace(/\\leq/g, ' menor ou igual a ')
    .replace(/\\geq/g, ' maior ou igual a ')
    .replace(/\\approx/g, ' aproximadamente ')
    .replace(/\\infty/g, ' infinito ');

  // 4. Abreviações jurídicas e acadêmicas brasileiras
  text = text
    // Parágrafo único e parágrafos numerados (§ 1º, §§ 2º e 3º)
    .replace(/§\s*único\b/gi, 'parágrafo único')
    .replace(/§§\s*/g, 'parágrafos ')
    .replace(/§\s*(\d+)\s*[º°]/g, (_, n) => `parágrafo ${speakOrdinal(n)}`)
    .replace(/§\s*(\d+)/g, 'parágrafo $1')
    .replace(/§/g, 'parágrafo')

    // Artigos (arts., art. 37, art. 5º)
    .replace(/\barts?\.\s*(\d+)\s*[º°]/gi, (m, n) => {
      const plural = /^arts/i.test(m);
      return `${plural ? 'artigos' : 'artigo'} ${speakOrdinal(n)}`;
    })
    .replace(/\barts\.\s*/gi, 'artigos ')
    .replace(/\bart\.\s*/gi, 'artigo ')

    // Incisos com algarismo romano (inc. IV, inciso III)
    .replace(/\bincs?\.\s*([IVXLCDM]+)\b/gi, (m, rom) => {
      const n = romanToArabic(rom);
      const plural = /^incs/i.test(m);
      return `${plural ? 'incisos' : 'inciso'} ${n ?? rom}`;
    })
    .replace(/\bincisos?\s+([IVXLCDM]+)\b/gi, (m, rom) => {
      const n = romanToArabic(rom);
      const plural = /^incisos/i.test(m);
      return `${plural ? 'incisos' : 'inciso'} ${n ?? rom}`;
    })
    .replace(/\bincs\.\s*/gi, 'incisos ')
    .replace(/\binc\.\s*/gi, 'inciso ')

    // Capítulos, Títulos, Seções e Livros com romanos
    .replace(/\b(capítulo|título|livro)\s+([IVXLCDM]+)\b/gi, (_, word, rom) => {
      const n = romanToArabic(rom);
      return `${word} ${n ?? rom}`;
    })
    .replace(/\b(seção|subseção)\s+([IVXLCDM]+)\b/gi, (_, word, rom) => {
      const n = romanToArabic(rom);
      return `${word} ${n ? speakOrdinal(String(n), true) : rom}`;
    })

    // Constituição e diplomas comuns
    .replace(/\bCF\s*\/\s*88\b/g, 'Constituição Federal de 88')
    .replace(/\bCRFB\s*\/\s*88\b/g, 'Constituição Federal de 88')
    .replace(/\bc\/c\b/gi, 'combinado com')
    .replace(/\bp\.\s*ex\./gi, 'por exemplo')
    .replace(/\bv\.\s*g\./gi, 'por exemplo')
    .replace(/\bobs\.\s*:?/gi, 'observação:')
    .replace(/\bfls?\.\s*/gi, 'folhas ')
    .replace(/\bn[º°]\s*/gi, 'número ')
    .replace(/\bcap\.\s*/gi, 'capítulo ')
    .replace(/\betc\./gi, 'etcétera')

    // Ordinais soltos (1º a 10º, 1ª a 10ª)
    .replace(/\b([1-9]|10)\s*[º°]\b/g, (_, n) => speakOrdinal(n, false))
    .replace(/\b([1-9]|10)\s*ª\b/g, (_, n) => speakOrdinal(n, true))

    // Símbolos de leitura
    .replace(/(\d+)\s*%/g, '$1 por cento')
    .replace(/\s*->\s*|\s*→\s*/g, ', logo, ')
    .replace(/\s*=>\s*|\s*⇒\s*/g, ', resultando em ')
    .replace(/[•▪◦]/g, ', ');

  // 5. Remove emojis para não serem narrados de forma robótica
  text = text.replace(
    /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu,
    ''
  );

  // 6. Normaliza espaçamento
  text = text
    .replace(/\n+/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return text;
}

// ============================================================================
// 4. FATIADOR DE FRASES EM STREAMING (Evita quebrar em abreviações)
// ============================================================================

const NON_BREAKING_ABBREV =
  /\b(?:art|arts|inc|incs|cap|obs|ex|dr|dra|sr|sra|prof|profa|fl|fls|n|no|nr|etc|v\.g|p\.ex|pag|pág|vol|ed|fig|min|max|seg|tel)$/i;

export class SentenceStreamBuffer {
  private buffer = '';

  push(chunk: string): string[] {
    if (!chunk) return [];
    this.buffer += chunk;
    return this.extractCompleteSentences();
  }

  flush(): string[] {
    const rem = this.buffer.trim();
    this.buffer = '';
    return rem ? [rem] : [];
  }

  reset(): void {
    this.buffer = '';
  }

  private extractCompleteSentences(): string[] {
    const sentences: string[] = [];

    while (true) {
      let cutIndex = -1;

      for (let i = 0; i < this.buffer.length; i++) {
        const ch = this.buffer[i];
        const next = this.buffer[i + 1];

        // Quebra dupla de linha sempre encerra frase
        if (ch === '\n' && next === '\n') {
          cutIndex = i + 1;
          break;
        }

        // Pontuação final seguida de espaço/quebra de linha
        if ((ch === '.' || ch === '!' || ch === '?') && (next === ' ' || next === '\n')) {
          // Não quebra números decimais (ex.: 3.14) ou reticências incompletas
          const prev = i > 0 ? this.buffer[i - 1] : '';
          if (ch === '.' && /\d/.test(prev) && i + 2 < this.buffer.length && /\d/.test(this.buffer[i + 2])) {
            continue;
          }

          // Não quebra em abreviações conhecidas (art., inc., obs., etc.)
          if (ch === '.') {
            const beforeDot = this.buffer.slice(0, i).trim();
            if (NON_BREAKING_ABBREV.test(beforeDot)) {
              continue;
            }
          }

          // Evita fragmentos minúsculos isolados (< 14 chars)
          if (i >= 14) {
            cutIndex = i + 1;
            break;
          }
        }
      }

      if (cutIndex === -1) break;

      const sentence = this.buffer.slice(0, cutIndex).trim();
      this.buffer = this.buffer.slice(cutIndex).trimStart();
      if (sentence) sentences.push(sentence);
    }

    return sentences;
  }
}

// ============================================================================
// 5. ADAPTADORES NATIVO (CAPACITOR) / WEB PARA STT E TTS
// ============================================================================

function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (!cap) return false;
  try {
    return typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : Boolean(cap.isNative);
  } catch {
    return false;
  }
}

function getCapacitorPlugin(name: string): any | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as any).Capacitor;
  if (!cap?.Plugins) return null;
  return cap.Plugins[name] || null;
}

/**
 * Lista vozes pt-BR disponíveis no navegador (ou nativas se suportado), ordenando as mais naturais primeiro.
 */
const DEFAULT_API_BASE = 'https://rei-study-app.vercel.app';
const NEURAL_VOICE_PREFIX = 'neural:';
const DEFAULT_NEURAL_VOICE_ID = 'pt-BR-FranciscaNeural';

export const NEURAL_PT_BR_VOICES = [
  {
    uri: `${NEURAL_VOICE_PREFIX}pt-BR-FranciscaNeural`,
    name: '★ Francisca Neural (Feminina • HD)',
    lang: 'pt-BR',
    local: false,
  },
  {
    uri: `${NEURAL_VOICE_PREFIX}pt-BR-AntonioNeural`,
    name: '★ Antonio Neural (Masculina • HD)',
    lang: 'pt-BR',
    local: false,
  },
  {
    uri: `${NEURAL_VOICE_PREFIX}pt-BR-ThalitaMultilingualNeural`,
    name: '★ Thalita Neural (Feminina • Multilíngue HD)',
    lang: 'pt-BR',
    local: false,
  },
];

function getNobApiBase(): string {
  return (
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) ||
    DEFAULT_API_BASE
  );
}

/**
 * Decide qual voz Neural HD usar:
 * - '' (Automática): usa Francisca Neural HD quando online (com fallback local automático).
 * - 'neural:...': usa a voz Neural HD escolhida.
 * - Qualquer outra string: respeita a voz local explícita do dispositivo.
 */
function resolveNeuralVoiceId(voiceURI: string): string | null {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }
  if (!voiceURI) return DEFAULT_NEURAL_VOICE_ID;
  if (voiceURI.startsWith(NEURAL_VOICE_PREFIX)) {
    return voiceURI.slice(NEURAL_VOICE_PREFIX.length) || DEFAULT_NEURAL_VOICE_ID;
  }
  return null;
}

async function fetchNeuralTtsBlob(
  text: string,
  voiceId: string,
  rate: number,
  externalSignal?: AbortSignal
): Promise<Blob | null> {
  if (externalSignal?.aborted) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 9500);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(`${getNobApiBase()}/api/nob/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        voice: voiceId,
        rate,
      }),
    });

    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('audio')) return null;

    const blob = await response.blob();
    return blob.size > 0 ? blob : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function listAvailablePtBrVoices(): Promise<{ uri: string; name: string; lang: string; local: boolean }[]> {
  if (typeof window === 'undefined') return [...NEURAL_PT_BR_VOICES];

  let deviceVoices: { uri: string; name: string; lang: string; local: boolean }[] = [];

  // 1. Plugin nativo Capacitor TextToSpeech (Android)
  const nativeTts = isCapacitorNative() ? getCapacitorPlugin('TextToSpeech') : null;
  if (nativeTts && typeof nativeTts.getSupportedVoices === 'function') {
    try {
      const res = await nativeTts.getSupportedVoices();
      const voices = Array.isArray(res?.voices) ? res.voices : [];
      deviceVoices = voices
        .filter((v: any) => String(v.lang || '').toLowerCase().startsWith('pt'))
        .map((v: any) => ({
          uri: v.voiceURI || v.name,
          name: v.name || v.voiceURI,
          lang: v.lang || 'pt-BR',
          local: Boolean(v.localService),
        }));
    } catch {}
  } else if ('speechSynthesis' in window) {
    // 2. Web Speech Synthesis (Navegador / Electron)
    const readVoices = () => {
      const all = window.speechSynthesis.getVoices() || [];
      const pt = all.filter((v) => v.lang.toLowerCase().startsWith('pt'));
      pt.sort((a, b) => scoreVoiceQuality(b) - scoreVoiceQuality(a));
      return pt.map((v) => ({
        uri: v.voiceURI,
        name: v.name,
        lang: v.lang,
        local: v.localService,
      }));
    };

    const immediate = readVoices();
    if (immediate.length > 0) {
      deviceVoices = immediate;
    } else {
      deviceVoices = await new Promise((resolve) => {
        const timeout = setTimeout(() => resolve(readVoices()), 600);
        const handler = () => {
          clearTimeout(timeout);
          window.speechSynthesis.removeEventListener('voiceschanged', handler);
          resolve(readVoices());
        };
        window.speechSynthesis.addEventListener('voiceschanged', handler);
      });
    }
  }

  return [...NEURAL_PT_BR_VOICES, ...deviceVoices];
}

function scoreVoiceQuality(voice: SpeechSynthesisVoice): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  let score = 0;
  if (lang === 'pt-br') score += 40;
  else if (lang.startsWith('pt')) score += 15;
  if (name.includes('natural') || name.includes('neural') || name.includes('online')) score += 35;
  if (name.includes('francisca') || name.includes('thalita') || name.includes('antonio') || name.includes('google português')) score += 30;
  if (!voice.localService) score += 10;
  return score;
}

function pickBestWebVoice(preferredURI: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  if (preferredURI) {
    const exact = voices.find((v) => v.voiceURI === preferredURI || v.name === preferredURI);
    if (exact) return exact;
  }

  const ptVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('pt'));
  if (ptVoices.length === 0) return null;
  ptVoices.sort((a, b) => scoreVoiceQuality(b) - scoreVoiceQuality(a));
  return ptVoices[0];
}

// ============================================================================
// 6. FILA DE SÍNTESE DE VOZ (TTS STREAMING POR FRASE)
// ============================================================================

interface QueuedSpeechItem {
  text: string;
  abortController: AbortController;
  neuralBlobPromise: Promise<Blob | null> | null;
}

class SpeechQueue {
  private queue: QueuedSpeechItem[] = [];
  private pumping = false;
  private speaking = false;
  private cancelled = false;
  private generation = 0;
  private prefs: NobVoicePreferences;
  private onSpeakingChange: (speaking: boolean) => void;
  private onQueueEmpty: () => void;

  // Controle de reprodução de áudio HTML5 (Vozes Neurais HD)
  private activeAudio: HTMLAudioElement | null = null;
  private activeAudioUrl: string | null = null;
  private activeAudioResolver: (() => void) | null = null;
  private activeItemAbort: AbortController | null = null;

  constructor(
    prefs: NobVoicePreferences,
    onSpeakingChange: (speaking: boolean) => void,
    onQueueEmpty: () => void
  ) {
    this.prefs = prefs;
    this.onSpeakingChange = onSpeakingChange;
    this.onQueueEmpty = onQueueEmpty;
  }

  updatePreferences(prefs: NobVoicePreferences): void {
    this.prefs = prefs;
  }

  enqueue(rawSentence: string): void {
    const spoken = formatTextForSpeech(rawSentence);
    if (!spoken) return;
    this.cancelled = false;

    const abortController = new AbortController();
    const neuralVoiceId = resolveNeuralVoiceId(this.prefs.voiceURI);

    // Prefetch imediato em paralelo: enquanto a frase atual toca, a próxima já baixa o MP3 HD
    const neuralBlobPromise = neuralVoiceId
      ? fetchNeuralTtsBlob(spoken, neuralVoiceId, this.prefs.speechRate, abortController.signal)
      : null;

    this.queue.push({
      text: spoken,
      abortController,
      neuralBlobPromise,
    });

    if (!this.pumping) {
      void this.pump();
    }
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  hasPending(): boolean {
    return this.pumping || this.speaking || this.queue.length > 0;
  }

  private setAudibleSpeaking(next: boolean): void {
    if (this.speaking === next) return;
    this.speaking = next;
    this.onSpeakingChange(next);
  }

  async cancel(): Promise<void> {
    this.generation += 1;
    this.cancelled = true;

    // Aborta todos os downloads pendentes na fila
    for (const item of this.queue) {
      try {
        item.abortController.abort();
      } catch {}
    }
    this.queue = [];

    if (this.activeItemAbort) {
      try {
        this.activeItemAbort.abort();
      } catch {}
      this.activeItemAbort = null;
    }

    this.stopActiveAudioElement();

    this.pumping = false;
    this.setAudibleSpeaking(false);

    const nativeTts = isCapacitorNative() ? getCapacitorPlugin('TextToSpeech') : null;
    if (nativeTts && typeof nativeTts.stop === 'function') {
      try {
        await nativeTts.stop();
      } catch {}
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }

  private stopActiveAudioElement(): void {
    if (this.activeAudio) {
      try {
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
        this.activeAudio.pause();
        this.activeAudio.removeAttribute('src');
        this.activeAudio.load();
      } catch {}
      this.activeAudio = null;
    }
    if (this.activeAudioUrl) {
      try {
        URL.revokeObjectURL(this.activeAudioUrl);
      } catch {}
      this.activeAudioUrl = null;
    }
    if (this.activeAudioResolver) {
      const resolve = this.activeAudioResolver;
      this.activeAudioResolver = null;
      resolve();
    }
  }

  private async pump(): Promise<void> {
    const myGen = this.generation;
    this.pumping = true;
    await requestNativeMediaFocus();

    let warmedUpForBatch = false;

    while (this.queue.length > 0 && !this.cancelled && myGen === this.generation) {
      const nextItem = this.queue.shift()!;
      this.activeItemAbort = nextItem.abortController;
      try {
        await this.speakItem(nextItem, myGen, !warmedUpForBatch);
        warmedUpForBatch = true;
      } catch {
        // Continua a fila mesmo se uma frase isolada falhar
      } finally {
        if (this.activeItemAbort === nextItem.abortController) {
          this.activeItemAbort = null;
        }
      }
    }

    if (myGen === this.generation) {
      this.pumping = false;
      this.setAudibleSpeaking(false);
      if (!this.cancelled) {
        this.onQueueEmpty();
      }
    }
  }

  private async speakItem(
    item: QueuedSpeechItem,
    expectedGen: number,
    isFirstInBatch: boolean
  ): Promise<void> {
    if (this.cancelled || expectedGen !== this.generation) return;

    // 1. Aguarda o download do MP3 Neural HD (se online) sem mentir "Falando" antes do som sair
    let neuralBlob: Blob | null = null;
    if (item.neuralBlobPromise) {
      neuralBlob = await item.neuralBlobPromise;
      if (this.cancelled || expectedGen !== this.generation) return;
    }

    // 2. Se o microfone fechou agora no Android Bluetooth, aguarda o chaveamento HFP -> A2DP
    //    e aquece o canal silenciosamente para nunca cortar os primeiros segundos da fala.
    if (isFirstInBatch) {
      await waitForBluetoothPlaybackReady(850, item.abortController.signal);
      if (this.cancelled || expectedGen !== this.generation) return;
      await warmUpBluetoothAudioChannel(item.abortController.signal);
      if (this.cancelled || expectedGen !== this.generation) return;
    }

    if (neuralBlob) {
      const played = await this.playAudioBlob(neuralBlob, expectedGen);
      if (played || this.cancelled || expectedGen !== this.generation) {
        return;
      }
    }

    // 3. Fallback automático para TTS local (Capacitor nativo no Android ou Web Speech API)
    this.setAudibleSpeaking(true);
    await this.speakSingleLocal(item.text, expectedGen);
  }

  private async playAudioBlob(blob: Blob, expectedGen: number): Promise<boolean> {
    if (typeof window === 'undefined' || this.cancelled || expectedGen !== this.generation) {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;

      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        if (this.activeAudio === audio) this.activeAudio = null;
        if (this.activeAudioUrl === url) this.activeAudioUrl = null;
        if (this.activeAudioResolver) this.activeAudioResolver = null;
        audio.onplay = null;
        audio.onended = null;
        audio.onerror = null;
        try {
          audio.pause();
        } catch {}
        try {
          URL.revokeObjectURL(url);
        } catch {}
        resolve(ok);
      };

      const safetyTimer = setTimeout(() => finish(true), 45000);

      this.activeAudio = audio;
      this.activeAudioUrl = url;
      this.activeAudioResolver = () => finish(true);

      // Só exibe o ícone "Falando..." quando o áudio realmente começar a tocar
      audio.onplay = () => {
        if (!this.cancelled && expectedGen === this.generation) {
          this.setAudibleSpeaking(true);
        }
      };
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);

      audio.play().catch(() => finish(false));
    });
  }

  private async speakSingleLocal(text: string, expectedGen: number): Promise<void> {
    if (this.cancelled || expectedGen !== this.generation) return;

    const localVoiceURI = this.prefs.voiceURI.startsWith(NEURAL_VOICE_PREFIX)
      ? ''
      : this.prefs.voiceURI;

    // 1. Preferência no Android nativo: plugin @capacitor-community/text-to-speech
    const nativeTts = isCapacitorNative() ? getCapacitorPlugin('TextToSpeech') : null;
    if (nativeTts && typeof nativeTts.speak === 'function') {
      let voiceIndex: number | undefined = undefined;
      if (localVoiceURI && typeof nativeTts.getSupportedVoices === 'function') {
        try {
          const res = await nativeTts.getSupportedVoices();
          const list = Array.isArray(res?.voices) ? res.voices : [];
          const foundIdx = list.findIndex(
            (v: any) => v?.voiceURI === localVoiceURI || v?.name === localVoiceURI
          );
          if (foundIdx >= 0) voiceIndex = foundIdx;
        } catch {}
      }
      await nativeTts.speak({
        text,
        lang: 'pt-BR',
        rate: this.prefs.speechRate,
        pitch: 1.0,
        volume: 1.0,
        category: 'playback',
        ...(voiceIndex !== undefined ? { voice: voiceIndex } : {}),
      });
      return;
    }

    // 2. Navegador / Electron / WebView com Web Speech Synthesis
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    await new Promise<void>((resolve) => {
      if (this.cancelled || expectedGen !== this.generation) {
        resolve();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = this.prefs.speechRate;
      utterance.pitch = 1.0;

      const voice = pickBestWebVoice(localVoiceURI);
      if (voice) utterance.voice = voice;

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        resolve();
      };

      // Timeout de segurança caso o WebView nunca dispare onend
      const estimatedMs = Math.max(8000, Math.round((text.length / 8) * 1000 / Math.max(0.7, this.prefs.speechRate)));
      const safetyTimer = setTimeout(done, estimatedMs);

      utterance.onend = done;
      utterance.onerror = done;

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        done();
      }
    });
  }
}

// ============================================================================
// 7. MOTOR V1 GRATUITO: PIPELINE MODULAR (STT -> /api/nob SSE -> TTS por frase)
// ============================================================================

export class ModularNobVoiceEngine implements NobVoiceEngine {
  readonly kind: NobVoiceEngineKind = 'modular_v1';
  readonly capabilities: NobVoiceCapabilities = {
    supportsRealtimeBargeIn: false,
    supportsHandsFree: true,
    supportsStreamingText: true,
    requiresNetwork: true,
  };

  private context: NobTutorContext;
  private mode: NobTutorMode;
  private state: NobVoiceState = 'idle';
  private prefs: NobVoicePreferences;
  private callbacks: NobVoiceEngineCallbacks;
  private messages: NobTutorMessage[] = [];
  private pendingTransitionNotice: string | null = null;

  private speechQueue: SpeechQueue;
  private streamFinished = true;
  private abortController: AbortController | null = null;

  // Controle de reconhecimento de voz (Web ou Capacitor)
  private webRecognition: any = null;
  private nativeSttListeners: Array<{ remove: () => void | Promise<void> }> = [];
  private nativeSttWatchdog: ReturnType<typeof setTimeout> | null = null;
  private latestPartialTranscript = '';
  private disposed = false;

  constructor(
    initialContext: NobTutorContext,
    callbacks: NobVoiceEngineCallbacks = {},
    initialPrefs?: Partial<NobVoicePreferences>
  ) {
    this.context = initialContext;
    this.mode = resolveNobTutorMode(initialContext);
    this.callbacks = callbacks;
    this.prefs = {
      ...loadNobVoicePreferences(),
      ...initialPrefs,
    };

    this.speechQueue = new SpeechQueue(
      this.prefs,
      (isSpeaking) => {
        if (this.disposed) return;
        if (isSpeaking) {
          this.setState('speaking');
        } else if (this.streamFinished && this.state === 'speaking') {
          this.setState('idle');
        }
      },
      () => {
        if (this.disposed) return;
        if (this.streamFinished) {
          this.setState('idle');
          if (this.prefs.handsFree) {
            setTimeout(() => {
              if (!this.disposed && this.state === 'idle' && this.prefs.handsFree) {
                void this.startListening();
              }
            }, 320);
          }
        }
      }
    );
  }

  getState(): NobVoiceState {
    return this.state;
  }

  getMode(): NobTutorMode {
    return this.mode;
  }

  getMessages(): NobTutorMessage[] {
    return this.messages;
  }

  getPreferences(): NobVoicePreferences {
    return { ...this.prefs };
  }

  updatePreferences(partial: Partial<NobVoicePreferences>): void {
    this.prefs = { ...this.prefs, ...partial };
    this.speechQueue.updatePreferences(this.prefs);
  }

  /**
   * Atualiza o contexto da questão/flashcard ao vivo (ex.: aluno marcou a alternativa
   * ou virou o flashcard com o NOB aberto) preservando 100% do histórico da conversa.
   */
  updateContext(nextContext: NobTutorContext): void {
    const prevMode = this.mode;
    const prevItemId = this.context.itemId;
    const nextMode = resolveNobTutorMode(nextContext);

    this.context = nextContext;
    this.mode = nextMode;

    // Se trocou de questão/flashcard, limpa a sessão automaticamente
    if (prevItemId !== nextContext.itemId) {
      void this.clearSession();
      this.callbacks.onModeChange?.(nextMode, prevMode);
      return;
    }

    // Transição pedagógica ao vivo no mesmo item (Comando -> Norteador -> Livre ou Prova Oral -> Livre)
    if (prevMode !== nextMode) {
      if (prevMode === 'comando' && nextMode === 'norteador') {
        this.pendingTransitionNotice =
          'O aluno pediu explicitamente ajuda/dúvida. Agora você entrou no Modo Norteador (anti-spoiler ativo: ajude a raciocinar sem revelar o gabarito).';
      } else if ((prevMode === 'norteador' || prevMode === 'comando') && nextMode === 'dialogo_livre') {
        const sel = nextContext.selectedAnswer ? `marcou ${nextContext.selectedAnswer.toUpperCase()}` : 'respondeu a questão';
        const outcome =
          nextContext.wasCorrect === true
            ? 'e acertou'
            : nextContext.wasCorrect === false
            ? 'e errou'
            : '';
        this.pendingTransitionNotice = `O aluno acabou de responder a questão na tela (${sel} ${outcome}). Agora você entrou no Modo Diálogo Livre — pode comentar livremente o gabarito e as alternativas na próxima fala.`;
      } else if (prevMode === 'prova_oral' && nextMode === 'dialogo_livre') {
        this.pendingTransitionNotice =
          'O aluno acabou de virar o flashcard na tela e agora vê o verso completo. Você entrou no Modo Diálogo Livre.';
      }
      this.callbacks.onModeChange?.(nextMode, prevMode);
    }
  }

  async startListening(): Promise<void> {
    if (this.disposed) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emitError(
        'offline',
        'Você está offline. O Tutor por Voz do NOB precisa de internet para conversar.'
      );
      return;
    }

    // Barge-in suave: interrompe fala/requisição anterior antes de abrir o microfone
    if (this.state === 'speaking' || this.state === 'thinking') {
      await this.interrupt({ resumeListening: false });
    }
    if (this.state === 'listening') return;

    this.latestPartialTranscript = '';
    this.callbacks.onPartialTranscript?.('');

    // 1. Tenta plugin nativo no Android (@capgo/capacitor-speech-recognition)
    const nativeStt = isCapacitorNative() ? getCapacitorPlugin('SpeechRecognition') : null;
    if (nativeStt && typeof nativeStt.start === 'function') {
      await this.startNativeListening(nativeStt);
      return;
    }

    // 2. Fallback para Web Speech API (Chrome / Edge / Desktop / Android WebView)
    await this.startWebListening();
  }

  async stopListening(): Promise<void> {
    this.clearNativeSttWatchdog();
    const nativeStt = isCapacitorNative() ? getCapacitorPlugin('SpeechRecognition') : null;
    if (nativeStt && typeof nativeStt.stop === 'function') {
      try {
        await nativeStt.stop();
      } catch {}
      await this.cleanupNativeSttListeners();
      markNativeMicClosed();
      await resetNativeAudioRoute();
    }

    if (this.webRecognition) {
      try {
        this.webRecognition.stop();
      } catch {}
    }

    if (this.state === 'listening') {
      this.setState('idle');
    }
  }

  async interrupt(options?: { resumeListening?: boolean }): Promise<void> {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.streamFinished = true;
    await this.speechQueue.cancel();

    // Finaliza flag de streaming na última mensagem do NOB se interrompida no meio
    const last = this.messages[this.messages.length - 1];
    if (last?.role === 'nob' && last.isStreaming) {
      this.messages = [
        ...this.messages.slice(0, -1),
        { ...last, isStreaming: false },
      ];
      this.callbacks.onMessagesChange?.([...this.messages]);
    }

    if (this.state === 'listening') {
      await this.stopListening();
    } else {
      this.setState('idle');
    }

    if (options?.resumeListening && !this.disposed) {
      await this.startListening();
    }
  }

  async sendText(text: string): Promise<void> {
    const clean = text.trim();
    if (!clean || this.disposed) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emitError(
        'offline',
        'Você está offline. Conecte-se à internet para conversar com o NOB.'
      );
      return;
    }

    // Interrompe áudio anterior antes de enviar nova pergunta
    await this.interrupt({ resumeListening: false });

    const userMsg: NobTutorMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
      createdAt: Date.now(),
      modeAtTurn: this.mode,
    };

    const nobMsgId = `n_${Date.now() + 1}`;
    const placeholderNob: NobTutorMessage = {
      id: nobMsgId,
      role: 'nob',
      text: '',
      createdAt: Date.now() + 1,
      modeAtTurn: this.mode,
      isStreaming: true,
    };

    this.messages = [...this.messages, userMsg, placeholderNob];
    this.callbacks.onMessagesChange?.([...this.messages]);

    this.setState('thinking');
    this.streamFinished = false;

    const systemInstruction = buildTutorSystemPrompt(this.context, {
      transitionNotice: this.pendingTransitionNotice,
    });
    // Consome o aviso de transição após enviá-lo neste turno
    this.pendingTransitionNotice = null;

    // Janela deslizante dos últimos 8 turnos (economia de tokens e baixa latência)
    const historyWindow = this.messages
      .slice(0, -1) // exclui placeholder vazio do NOB
      .slice(-8)
      .map((m) => ({
        role: m.role,
        text: m.text,
      }));

    const controller = new AbortController();
    this.abortController = controller;

    const sentenceBuffer = new SentenceStreamBuffer();
    let fullAccumulated = '';

    const updateNobBubble = (textSoFar: string, stillStreaming: boolean) => {
      const idx = this.messages.findIndex((m) => m.id === nobMsgId);
      if (idx === -1) return;
      const updated = [...this.messages];
      updated[idx] = {
        ...updated[idx],
        text: textSoFar,
        isStreaming: stillStreaming,
      };
      this.messages = updated;
      this.callbacks.onMessagesChange?.([...this.messages]);
    };

    try {
      const apiBase =
        (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) || DEFAULT_API_BASE;

      const response = await fetch(`${apiBase}/api/nob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyWindow,
          contextName: this.context.disciplineName || 'Tutor por Voz',
          provider: this.prefs.provider,
          systemInstructionOverride: systemInstruction,
          skipRag: true,
          temperature: this.mode === 'dialogo_livre' ? 0.65 : 0.45,
          maxOutputTokens: this.mode === 'dialogo_livre' ? 420 : 260,
          stream: true,
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(errBody || `Erro HTTP ${response.status}`);
      }

      const contentType = response.headers.get('content-type') || '';

      if (contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let sseBuffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (controller.signal.aborted) break;

          sseBuffer += decoder.decode(value, { stream: true });
          const events = sseBuffer.split('\n\n');
          sseBuffer = events.pop() || '';

          for (const rawEvent of events) {
            const dataLines = rawEvent
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim());

            if (dataLines.length === 0) continue;
            const payloadStr = dataLines.join('\n');
            if (payloadStr === '[DONE]') continue;

            try {
              const evt = JSON.parse(payloadStr);
              if (evt.error) throw new Error(evt.error);
              if (typeof evt.delta === 'string' && evt.delta.length > 0) {
                fullAccumulated += evt.delta;
                updateNobBubble(fullAccumulated, true);

                const readySentences = sentenceBuffer.push(evt.delta);
                for (const s of readySentences) {
                  this.speechQueue.enqueue(s);
                }
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message && !payloadStr.startsWith('{')) {
                // Ignora keepalives ou fragmentos não-JSON
              } else if (parseErr instanceof Error && payloadStr.includes('"error"')) {
                throw parseErr;
              }
            }
          }
        }
      } else {
        // Fallback transparente caso o servidor devolva JSON clássico
        const data = await response.json();
        if (!data.success) {
          throw new Error(data.error || 'Falha ao obter resposta do NOB.');
        }
        fullAccumulated = String(data.text || '').trim();
        updateNobBubble(fullAccumulated, true);
        const readySentences = sentenceBuffer.push(fullAccumulated);
        for (const s of readySentences) {
          this.speechQueue.enqueue(s);
        }
      }

      // Envia eventual resto final do buffer para a fila de TTS
      const tailSentences = sentenceBuffer.flush();
      for (const s of tailSentences) {
        this.speechQueue.enqueue(s);
      }

      this.streamFinished = true;
      updateNobBubble(fullAccumulated.trim(), false);

      if (!this.speechQueue.hasPending() && !controller.signal.aborted) {
        this.setState('idle');
      }
    } catch (err: any) {
      this.streamFinished = true;

      if (err?.name === 'AbortError' || controller.signal.aborted) {
        updateNobBubble(fullAccumulated.trim(), false);
        return;
      }

      // Remove placeholder vazio em caso de erro
      if (!fullAccumulated.trim()) {
        this.messages = this.messages.filter((m) => m.id !== nobMsgId);
        this.callbacks.onMessagesChange?.([...this.messages]);
      } else {
        updateNobBubble(fullAccumulated.trim(), false);
      }

      this.emitError(
        'llm_error',
        err?.message || 'Não consegui falar com o NOB agora. Tente novamente em instantes.'
      );
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
    }
  }

  /**
   * Lê um texto diretamente pela fila de voz (Neural HD ou TTS local) sem chamar o LLM.
   * Usado para comandos locais como "lê a questão", "lê as alternativas" e confirmações curtas.
   */
  async speakDirect(text: string): Promise<void> {
    const clean = text.trim();
    if (!clean || this.disposed) return;

    await this.interrupt({ resumeListening: false });
    this.streamFinished = false;

    const buffer = new SentenceStreamBuffer();
    const sentences = [...buffer.push(clean), ...buffer.flush()];
    for (const s of sentences) {
      this.speechQueue.enqueue(s);
    }

    this.streamFinished = true;
    if (!this.speechQueue.hasPending()) {
      this.setState('idle');
    }
  }

  async clearSession(): Promise<void> {
    await this.interrupt({ resumeListening: false });
    this.messages = [];
    this.pendingTransitionNotice = null;
    this.latestPartialTranscript = '';
    this.callbacks.onPartialTranscript?.('');
    this.callbacks.onMessagesChange?.([]);
    this.setState('idle');
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    await this.interrupt({ resumeListening: false });
    await this.cleanupNativeSttListeners();
    if (this.webRecognition) {
      try {
        this.webRecognition.abort();
      } catch {}
      this.webRecognition = null;
    }
  }

  // ---- Privados: Roteamento de Fala Capturada + STT Nativo e Web ----

  private async handleCapturedTranscript(rawSpoken: string): Promise<void> {
    const spoken = rawSpoken.trim();
    if (this.state === 'listening') {
      this.setState('idle');
    }
    if (!spoken || this.disposed) return;

    if (this.callbacks.onSpeechFinalized) {
      try {
        const handled = await this.callbacks.onSpeechFinalized(spoken);
        if (handled) return;
      } catch {}
    }

    await this.sendText(spoken);
  }

  private clearNativeSttWatchdog(): void {
    if (this.nativeSttWatchdog) {
      clearTimeout(this.nativeSttWatchdog);
      this.nativeSttWatchdog = null;
    }
  }

  private armNativeSttWatchdog(nativeStt: any, ms = 12000): void {
    this.clearNativeSttWatchdog();
    this.nativeSttWatchdog = setTimeout(async () => {
      if (this.disposed || this.state !== 'listening') return;
      const pending = this.latestPartialTranscript.trim();
      this.latestPartialTranscript = '';
      this.callbacks.onPartialTranscript?.('');
      try {
        if (typeof nativeStt.stop === 'function') await nativeStt.stop();
      } catch {}
      await this.cleanupNativeSttListeners();
      markNativeMicClosed();
      await resetNativeAudioRoute();
      if (pending) {
        void this.handleCapturedTranscript(pending);
      } else {
        this.setState('idle');
      }
    }, ms);
  }

  private async startNativeListening(nativeStt: any): Promise<void> {
    try {
      const hasPermission = await ensureAndroidMicPermission(nativeStt);
      if (!hasPermission) {
        this.emitError(
          'mic_permission_denied',
          'Permissão de microfone negada no Android. Verifique nas permissões do app.'
        );
        return;
      }

      // Reset preventivo: impede o SpeechRecognizer do Android de ficar preso após várias questões
      this.clearNativeSttWatchdog();
      if (typeof nativeStt.stop === 'function') {
        try {
          await nativeStt.stop();
        } catch {}
      }
      await this.cleanupNativeSttListeners();
      await prepareNativeVoiceAudio();

      if (typeof nativeStt.addListener === 'function') {
        const partialHandle = await nativeStt.addListener('partialResults', (data: any) => {
          const best = Array.isArray(data?.matches) ? String(data.matches[0] || '') : '';
          if (best) {
            this.latestPartialTranscript = best;
            this.callbacks.onPartialTranscript?.(best);
            this.armNativeSttWatchdog(nativeStt, 9000);
          }
        });
        if (partialHandle) this.nativeSttListeners.push(partialHandle);

        const stateHandle = await nativeStt.addListener('listeningState', (data: any) => {
          if (data?.status === 'stopped' && this.state === 'listening') {
            this.clearNativeSttWatchdog();
            const finalSpoken = this.latestPartialTranscript.trim();
            this.latestPartialTranscript = '';
            this.callbacks.onPartialTranscript?.('');
            markNativeMicClosed();
            void resetNativeAudioRoute().then(() => {
              void this.handleCapturedTranscript(finalSpoken);
            });
          }
        });
        if (stateHandle) this.nativeSttListeners.push(stateHandle);
      }

      this.setState('listening');
      this.armNativeSttWatchdog(nativeStt, 12000);

      const result = await nativeStt.start({
        language: 'pt-BR',
        maxResults: 1,
        partialResults: true,
        popup: false,
      });

      // Alguns dispositivos devolvem o resultado final diretamente na promise do start()
      if (Array.isArray(result?.matches) && result.matches[0] && this.state === 'listening') {
        this.clearNativeSttWatchdog();
        const finalSpoken = String(result.matches[0]).trim();
        this.latestPartialTranscript = '';
        this.callbacks.onPartialTranscript?.('');
        markNativeMicClosed();
        await resetNativeAudioRoute();
        void this.handleCapturedTranscript(finalSpoken);
      }
    } catch (err: any) {
      this.clearNativeSttWatchdog();
      await this.cleanupNativeSttListeners();
      markNativeMicClosed();
      await resetNativeAudioRoute();
      this.emitError(
        'mic_error',
        err?.message || 'Não foi possível iniciar o reconhecimento de voz no aparelho.'
      );
    }
  }

  private async cleanupNativeSttListeners(): Promise<void> {
    this.clearNativeSttWatchdog();
    const list = this.nativeSttListeners;
    this.nativeSttListeners = [];
    for (const handle of list) {
      try {
        await handle.remove();
      } catch {}
    }
  }

  private async startWebListening(): Promise<void> {
    if (typeof window === 'undefined') return;
    const SpeechRecCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      this.emitError(
        'mic_unsupported',
        'Reconhecimento de voz não disponível neste navegador. Você pode digitar na gaveta "Ver texto".'
      );
      return;
    }

    try {
      const recognition = new SpeechRecCtor();
      recognition.lang = 'pt-BR';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      let finalTranscript = '';

      recognition.onstart = () => {
        if (!this.disposed) this.setState('listening');
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += piece + ' ';
          } else {
            interim += piece;
          }
        }
        const combined = (finalTranscript + interim).trim();
        this.latestPartialTranscript = combined;
        this.callbacks.onPartialTranscript?.(combined);
      };

      recognition.onerror = (event: any) => {
        const errCode = event?.error;
        if (errCode === 'aborted' || errCode === 'no-speech') {
          this.callbacks.onPartialTranscript?.('');
          if (this.state === 'listening') this.setState('idle');
          return;
        }
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          this.emitError(
            'mic_permission_denied',
            'Permita o acesso ao microfone para conversar por voz com o NOB.'
          );
          return;
        }
        this.emitError('mic_error', 'Erro ao capturar áudio do microfone.');
      };

      recognition.onend = () => {
        this.webRecognition = null;
        const spoken = (finalTranscript || this.latestPartialTranscript).trim();
        this.latestPartialTranscript = '';
        this.callbacks.onPartialTranscript?.('');

        if (this.disposed) return;

        if (this.state === 'listening') {
          void this.handleCapturedTranscript(spoken);
        }
      };

      this.webRecognition = recognition;
      recognition.start();
    } catch {
      this.emitError('mic_error', 'Não foi possível ativar o microfone.');
    }
  }

  private setState(next: NobVoiceState): void {
    const prev = this.state;
    if (prev === next) return;
    this.state = next;
    this.callbacks.onStateChange?.(next);

    const prevAudio = prev === 'listening' || prev === 'speaking';
    const nextAudio = next === 'listening' || next === 'speaking';
    if (prevAudio !== nextAudio) {
      this.callbacks.onAudioActivityChange?.(nextAudio);
    }
  }

  private emitError(code: NobVoiceError['code'], message: string): void {
    this.setState('error');
    this.callbacks.onError?.({ code, message });
  }
}

// ============================================================================
// 8. FACTORY (Pronta para plugar Gemini Live na V2 sem alterar a UI)
// ============================================================================

export function createNobVoiceEngine(
  initialContext: NobTutorContext,
  callbacks: NobVoiceEngineCallbacks = {},
  initialPrefs?: Partial<NobVoicePreferences>
): NobVoiceEngine {
  const merged = {
    ...loadNobVoicePreferences(),
    ...initialPrefs,
  };

  if (merged.engineKind === 'gemini_live') {
    return new GeminiLiveNobVoiceEngine(initialContext, callbacks, merged);
  }

  return new ModularNobVoiceEngine(initialContext, callbacks, merged);
}

// ============================================================================
// 9. HELPER DE CHAMADA ÚNICA PARA AÇÕES DA GAVETA (Etapa 3: Comentário / Flashcard)
// ============================================================================

export async function requestNobTextCompletion(params: {
  prompt: string;
  provider?: NobProvider;
  contextName?: string;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Você está offline. Conecte-se à internet para usar esta ação do NOB.');
  }

  const apiBase =
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) || DEFAULT_API_BASE;

  const response = await fetch(`${apiBase}/api/nob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', text: params.prompt }],
      contextName: params.contextName || 'NOB Tutor',
      provider: params.provider || loadNobVoicePreferences().provider,
      systemInstructionOverride:
        'Você é o assistente editorial do StudyKing. Siga rigorosamente o formato solicitado pelo usuário sem texto extra.',
      skipRag: true,
      temperature: params.temperature ?? 0.35,
      maxOutputTokens: params.maxOutputTokens ?? 500,
      stream: false,
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Falha ao processar solicitação no NOB.');
  }
  return String(data.text || '').trim();
}

// ============================================================================
// 10. PRÉVIA DE VOZ PARA O SETTINGS MODAL (Oratória real pt-BR)
// ============================================================================

let audioPlaybackUnlocked = false;

/**
 * Libera o canal de reprodução de áudio HTML5 dentro de um gesto real do usuário
 * (evita bloqueio de autoplay em MP3 assíncrono no WebView Android/Safari).
 */
export function unlockNobAudioPlayback(): void {
  if (audioPlaybackUnlocked || typeof window === 'undefined') return;
  try {
    const silentWav =
      'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    const audio = new Audio(silentWav);
    audio.volume = 0.01;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audioPlaybackUnlocked = true;
      }).catch(() => {});
    }
  } catch {}
}

let previewAbortController: AbortController | null = null;
let previewAudio: HTMLAudioElement | null = null;
let previewAudioUrl: string | null = null;
let previewAudioResolver: (() => void) | null = null;

export async function stopNobVoicePreview(): Promise<void> {
  if (previewAbortController) {
    try {
      previewAbortController.abort();
    } catch {}
    previewAbortController = null;
  }
  if (previewAudio) {
    try {
      previewAudio.onended = null;
      previewAudio.onerror = null;
      previewAudio.pause();
      previewAudio.removeAttribute('src');
      previewAudio.load();
    } catch {}
    previewAudio = null;
  }
  if (previewAudioUrl) {
    try {
      URL.revokeObjectURL(previewAudioUrl);
    } catch {}
    previewAudioUrl = null;
  }
  if (previewAudioResolver) {
    const resolve = previewAudioResolver;
    previewAudioResolver = null;
    resolve();
  }

  const nativeTts = isCapacitorNative() ? getCapacitorPlugin('TextToSpeech') : null;
  if (nativeTts && typeof nativeTts.stop === 'function') {
    try {
      await nativeTts.stop();
    } catch {}
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export async function previewNobVoice(
  prefsOverride?: Partial<NobVoicePreferences>,
  sampleRawText: string = 'Conforme o art. 37, § 6º da CF/88, o NOB está pronto para estudar com você.'
): Promise<void> {
  const prefs: NobVoicePreferences = {
    ...loadNobVoicePreferences(),
    ...prefsOverride,
  };
  const spoken = formatTextForSpeech(sampleRawText);
  if (!spoken) return;

  await stopNobVoicePreview();

  // 1. Tenta prévia com Voz Neural HD (quando Automática ou voz Neural selecionada)
  const neuralVoiceId = resolveNeuralVoiceId(prefs.voiceURI);
  if (neuralVoiceId && typeof window !== 'undefined') {
    const controller = new AbortController();
    previewAbortController = controller;

    const blob = await fetchNeuralTtsBlob(spoken, neuralVoiceId, prefs.speechRate, controller.signal);
    if (controller.signal.aborted) return;

    if (blob) {
      const played = await new Promise<boolean>((resolve) => {
        const url = URL.createObjectURL(blob);
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = url;

        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (previewAudio === audio) previewAudio = null;
          if (previewAudioUrl === url) previewAudioUrl = null;
          if (previewAudioResolver) previewAudioResolver = null;
          audio.onended = null;
          audio.onerror = null;
          try {
            URL.revokeObjectURL(url);
          } catch {}
          resolve(ok);
        };

        previewAudio = audio;
        previewAudioUrl = url;
        previewAudioResolver = () => finish(true);

        audio.onended = () => finish(true);
        audio.onerror = () => finish(false);
        audio.play().catch(() => finish(false));
      });

      if (played || controller.signal.aborted) return;
    }
  }

  // 2. Fallback para voz local (Android nativo ou Web Speech Synthesis)
  const localVoiceURI = prefs.voiceURI.startsWith(NEURAL_VOICE_PREFIX) ? '' : prefs.voiceURI;

  const nativeTts = isCapacitorNative() ? getCapacitorPlugin('TextToSpeech') : null;
  if (nativeTts && typeof nativeTts.speak === 'function') {
    let voiceIndex: number | undefined = undefined;
    if (localVoiceURI && typeof nativeTts.getSupportedVoices === 'function') {
      try {
        const res = await nativeTts.getSupportedVoices();
        const list = Array.isArray(res?.voices) ? res.voices : [];
        const foundIdx = list.findIndex(
          (v: any) => v?.voiceURI === localVoiceURI || v?.name === localVoiceURI
        );
        if (foundIdx >= 0) voiceIndex = foundIdx;
      } catch {}
    }
    await nativeTts.speak({
      text: spoken,
      lang: 'pt-BR',
      rate: prefs.speechRate,
      pitch: 1.0,
      volume: 1.0,
      category: 'playback',
      ...(voiceIndex !== undefined ? { voice: voiceIndex } : {}),
    });
    return;
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  await new Promise<void>((resolve) => {
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = 'pt-BR';
    utterance.rate = prefs.speechRate;
    utterance.pitch = 1.0;
    const voice = pickBestWebVoice(localVoiceURI);
    if (voice) utterance.voice = voice;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

function parsePermissionResult(raw: any): 'granted' | 'denied' | 'unknown' {
  if (!raw || typeof raw !== 'object') return 'unknown';

  const candidates = [
    raw.speechRecognition,
    raw.microphone,
    raw.audioRecording,
    raw.permission,
    raw.status,
  ];

  for (const val of candidates) {
    if (val === true) return 'granted';
    if (typeof val === 'string') {
      const lower = val.toLowerCase();
      if (lower === 'granted' || lower === 'authorized' || lower === 'always') return 'granted';
      if (lower === 'denied' || lower === 'restricted') return 'denied';
    }
  }

  return 'unknown';
}

async function ensureAndroidMicPermission(nativeStt: any): Promise<boolean> {
  try {
    if (typeof nativeStt.checkPermissions === 'function') {
      const checkRes = await nativeStt.checkPermissions();
      const checkStatus = parsePermissionResult(checkRes);
      if (checkStatus === 'granted') return true;
    }

    if (typeof nativeStt.requestPermissions === 'function') {
      const reqRes = await nativeStt.requestPermissions();
      const reqStatus = parsePermissionResult(reqRes);
      if (reqStatus === 'denied') return false;
      if (reqStatus === 'granted') return true;
    }

    // Se o plugin não retornou status explícito (ex.: já concedido via sistema/manifesto),
    // deixa prosseguir para nativeStt.start() em vez de travar prematuramente.
    return true;
  } catch {
    return true;
  }
}

// ============================================================================
// 11. ADAPTADORES REUTILIZÁVEIS PARA O PESQUISA MESTRE (TTS HD + STT NATIVO/WEB)
// ============================================================================

export interface NobSpeechSpeaker {
  speakText: (rawText: string) => void;
  stop: () => Promise<void>;
  isSpeaking: () => boolean;
  updatePreferences: (prefs: NobVoicePreferences) => void;
}

export function createNobSpeechSpeaker(callbacks?: {
  onSpeakingChange?: (speaking: boolean) => void;
  onComplete?: () => void;
}): NobSpeechSpeaker {
  const queue = new SpeechQueue(
    loadNobVoicePreferences(),
    (speaking) => callbacks?.onSpeakingChange?.(speaking),
    () => callbacks?.onComplete?.()
  );

  return {
    speakText: (rawText: string) => {
      const clean = String(rawText || '').trim();
      if (!clean) return;
      unlockNobAudioPlayback();
      void queue.cancel().then(() => {
        const splitter = new SentenceStreamBuffer();
        const sentences = [...splitter.push(clean), ...splitter.flush()];
        for (const s of sentences) {
          queue.enqueue(s);
        }
      });
    },
    stop: () => queue.cancel(),
    isSpeaking: () => queue.isSpeaking(),
    updatePreferences: (prefs: NobVoicePreferences) => queue.updatePreferences(prefs),
  };
}

export interface NobMicListener {
  start: () => Promise<void>;
  stop: () => Promise<void>;
  isListening: () => boolean;
  dispose: () => Promise<void>;
}

export function createNobMicListener(callbacks: {
  onListeningChange?: (listening: boolean) => void;
  onPartial?: (text: string) => void;
  onFinal?: (text: string) => void;
  onError?: (message: string) => void;
}): NobMicListener {
  let listening = false;
  let disposed = false;
  let webRecognition: any = null;
  let nativeHandles: Array<{ remove: () => void | Promise<void> }> = [];
  let nativeWatchdog: ReturnType<typeof setTimeout> | null = null;
  let latestPartial = '';

  const clearWatchdog = () => {
    if (nativeWatchdog) {
      clearTimeout(nativeWatchdog);
      nativeWatchdog = null;
    }
  };

  const setListening = (next: boolean) => {
    if (listening === next) return;
    listening = next;
    callbacks.onListeningChange?.(next);
  };

  const cleanupNative = async () => {
    const list = nativeHandles;
    nativeHandles = [];
    for (const h of list) {
      try {
        await h.remove();
      } catch {}
    }
  };

  const start = async () => {
    if (disposed || listening) return;
    unlockNobAudioPlayback();
    latestPartial = '';
    callbacks.onPartial?.('');

    // 1. Android Nativo (@capgo/capacitor-speech-recognition)
    const nativeStt = isCapacitorNative() ? getCapacitorPlugin('SpeechRecognition') : null;
    if (nativeStt && typeof nativeStt.start === 'function') {
      try {
        const hasPermission = await ensureAndroidMicPermission(nativeStt);
        if (!hasPermission) {
          callbacks.onError?.(
            'Permissão de microfone negada no Android. Verifique nas permissões do app.'
          );
          return;
        }

        clearWatchdog();
        if (typeof nativeStt.stop === 'function') {
          try {
            await nativeStt.stop();
          } catch {}
        }
        await cleanupNative();
        await prepareNativeVoiceAudio();

        const armWatchdog = (ms = 12000) => {
          clearWatchdog();
          nativeWatchdog = setTimeout(async () => {
            if (disposed || !listening) return;
            const pending = latestPartial.trim();
            latestPartial = '';
            callbacks.onPartial?.('');
            try {
              if (typeof nativeStt.stop === 'function') await nativeStt.stop();
            } catch {}
            await cleanupNative();
            markNativeMicClosed();
            await resetNativeAudioRoute();
            setListening(false);
            if (pending && !disposed) callbacks.onFinal?.(pending);
          }, ms);
        };

        if (typeof nativeStt.addListener === 'function') {
          const pHandle = await nativeStt.addListener('partialResults', (data: any) => {
            const best = Array.isArray(data?.matches) ? String(data.matches[0] || '') : '';
            if (best) {
              latestPartial = best;
              callbacks.onPartial?.(best);
              armWatchdog(9000);
            }
          });
          if (pHandle) nativeHandles.push(pHandle);

          const sHandle = await nativeStt.addListener('listeningState', (data: any) => {
            if (data?.status === 'stopped' && listening) {
              clearWatchdog();
              const finalSpoken = latestPartial.trim();
              latestPartial = '';
              callbacks.onPartial?.('');
              markNativeMicClosed();
              setListening(false);
              void resetNativeAudioRoute().then(() => {
                if (finalSpoken && !disposed) callbacks.onFinal?.(finalSpoken);
              });
            }
          });
          if (sHandle) nativeHandles.push(sHandle);
        }

        setListening(true);
        armWatchdog(12000);
        const result = await nativeStt.start({
          language: 'pt-BR',
          maxResults: 1,
          partialResults: true,
          popup: false,
        });

        if (Array.isArray(result?.matches) && result.matches[0] && listening) {
          clearWatchdog();
          const finalSpoken = String(result.matches[0]).trim();
          latestPartial = '';
          callbacks.onPartial?.('');
          markNativeMicClosed();
          await resetNativeAudioRoute();
          setListening(false);
          if (finalSpoken && !disposed) callbacks.onFinal?.(finalSpoken);
        }
        return;
      } catch (err: any) {
        clearWatchdog();
        await cleanupNative();
        markNativeMicClosed();
        await resetNativeAudioRoute();
        setListening(false);
        callbacks.onError?.(err?.message || 'Erro ao iniciar reconhecimento de voz no aparelho.');
        return;
      }
    }

    // 2. Navegador / Desktop / WebView (Web Speech API)
    if (typeof window === 'undefined') return;
    const SpeechRecCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecCtor) {
      callbacks.onError?.('Reconhecimento de voz não disponível neste navegador.');
      return;
    }

    try {
      const recognition = new SpeechRecCtor();
      recognition.lang = 'pt-BR';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      let finalTranscript = '';

      recognition.onstart = () => {
        if (!disposed) setListening(true);
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) finalTranscript += piece + ' ';
          else interim += piece;
        }
        const combined = (finalTranscript + interim).trim();
        latestPartial = combined;
        callbacks.onPartial?.(combined);
      };

      recognition.onerror = (event: any) => {
        const code = event?.error;
        callbacks.onPartial?.('');
        setListening(false);
        if (code === 'aborted' || code === 'no-speech') return;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          callbacks.onError?.('Permita o acesso ao microfone para falar com o NOB.');
          return;
        }
        callbacks.onError?.('Erro ao capturar áudio do microfone.');
      };

      recognition.onend = () => {
        webRecognition = null;
        const spoken = (finalTranscript || latestPartial).trim();
        latestPartial = '';
        callbacks.onPartial?.('');
        setListening(false);
        if (!disposed && spoken) callbacks.onFinal?.(spoken);
      };

      webRecognition = recognition;
      recognition.start();
    } catch {
      setListening(false);
      callbacks.onError?.('Não foi possível ativar o microfone.');
    }
  };

  const stop = async () => {
    clearWatchdog();
    const nativeStt = isCapacitorNative() ? getCapacitorPlugin('SpeechRecognition') : null;
    if (nativeStt && typeof nativeStt.stop === 'function') {
      try {
        await nativeStt.stop();
      } catch {}
      await cleanupNative();
      markNativeMicClosed();
      await resetNativeAudioRoute();
    }
    if (webRecognition) {
      try {
        webRecognition.stop();
      } catch {}
    }
    setListening(false);
  };

  const dispose = async () => {
    disposed = true;
    await stop();
    if (webRecognition) {
      try {
        webRecognition.abort();
      } catch {}
      webRecognition = null;
    }
  };

  return {
    start,
    stop,
    isListening: () => listening,
    dispose,
  };
}