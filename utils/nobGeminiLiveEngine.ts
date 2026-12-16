import {
  NobTutorContext,
  NobTutorMessage,
  NobTutorMode,
  buildTutorSystemPrompt,
  resolveNobTutorMode,
  stripHtmlForPrompt,
} from './nobQuestionTutor';
import {
  markNativeMicClosed,
  prepareNativeVoiceAudio,
  resetNativeAudioRoute,
  waitForBluetoothPlaybackReady,
} from './nobNativeAudioBridge';
import {
  NobVoiceCapabilities,
  NobVoiceEngine,
  NobVoiceEngineCallbacks,
  NobVoiceEngineKind,
  NobVoiceError,
  NobVoicePreferences,
  NobVoiceState,
  loadNobVoicePreferences,
  previewNobVoice,
  stopNobVoicePreview,
} from './nobVoiceEngine';

const DEFAULT_API_BASE = 'https://rei-study-app.vercel.app';
const TARGET_INPUT_SAMPLE_RATE = 16000;
const DEFAULT_OUTPUT_SAMPLE_RATE = 24000;
const CHUNK_SAMPLES = 1600; // ~100ms a 16kHz (recomendado pela Live API)

function getApiBase(): string {
  return (
    (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_API_URL) ||
    DEFAULT_API_BASE
  );
}

/**
 * Mapeia a preferência de voz do usuário para uma voz pré-definida natural do Gemini Live.
 */
function pickGeminiLiveVoiceName(voiceURI: string): string {
  const lower = (voiceURI || '').toLowerCase();
  if (lower.includes('antonio') || lower.includes('daniel') || lower.includes('ricardo')) {
    return 'Fenrir';
  }
  if (lower.includes('thalita')) {
    return 'Kore';
  }
  return 'Aoede';
}

function downsampleToInt16(input: Float32Array, inputRate: number, outputRate: number): Int16Array {
  if (inputRate === outputRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputRate / outputRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }

  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLen / 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floats;
}

function parseSampleRateFromMime(mimeType?: string): number {
  if (!mimeType) return DEFAULT_OUTPUT_SAMPLE_RATE;
  const match = mimeType.match(/rate=(\d+)/i);
  if (!match) return DEFAULT_OUTPUT_SAMPLE_RATE;
  const parsed = parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 48000
    ? parsed
    : DEFAULT_OUTPUT_SAMPLE_RATE;
}

/**
 * Declara as ferramentas nativas do StudyKing disponíveis na sessão Gemini Live
 * de acordo com o tipo de item atual (Questão, Flashcard ou Revisão de Simulado).
 */
function buildLiveToolDeclarations(ctx: NobTutorContext): any[] {
  const isFlashcard = ctx.itemKind === 'flashcard';
  const isReviewOnly = ctx.sourcePlayer === 'simulado_review';
  const declarations: any[] = [];

  if (!isFlashcard && !isReviewOnly) {
    const validIds = (ctx.options || []).map((o) => String(o.id).toUpperCase());
    const idsHint =
      ctx.itemKind === 'true_false'
        ? '"C" para Certo ou "E" para Errado'
        : validIds.length > 0
        ? `uma das letras: ${validIds.join(', ')}`
        : '"A", "B", "C", "D" ou "E"';

    declarations.push(
      {
        name: 'select_option',
        description:
          'Seleciona/marca uma alternativa na tela da questão atual sem confirmar ainda. Use SOMENTE quando o aluno pedir explicitamente para marcar, escolher ou selecionar uma opção.',
        parameters: {
          type: 'OBJECT',
          properties: {
            optionId: {
              type: 'STRING',
              description: `ID da alternativa a marcar (${idsHint}).`,
            },
          },
          required: ['optionId'],
        },
      },
      {
        name: 'deselect_option',
        description:
          'Desmarca/limpa a alternativa atualmente selecionada na tela antes de confirmar. Use quando o aluno pedir "desmarca", "tira a marcação" ou "limpa".',
        parameters: {
          type: 'OBJECT',
          properties: {},
        },
      },
      {
        name: 'toggle_cross_out',
        description:
          'Usa a tesourinha para descartar/riscar ou restaurar uma alternativa na tela antes de confirmar (ex: "descarta a B", "risca a letra A", "tesourinha na D", "restaura a B").',
        parameters: {
          type: 'OBJECT',
          properties: {
            optionId: {
              type: 'STRING',
              description: `ID da alternativa (${idsHint}).`,
            },
            action: {
              type: 'STRING',
              enum: ['cross', 'restore', 'toggle'],
              description: '"cross" para descartar/riscar, "restore" para desfazer o corte, "toggle" para alternar.',
            },
          },
          required: ['optionId'],
        },
      },
      {
        name: 'confirm_answer',
        description:
          'Confirma/envia a resposta da questão atual na tela e revela o gabarito. Se o aluno pediu para marcar e confirmar de uma vez (ex: "marca e confirma a C" ou "responde errado"), informe optionId. Se pediu para confirmar E já avançar para a próxima questão no mesmo comando, informe também advanceToNext: true.',
        parameters: {
          type: 'OBJECT',
          properties: {
            optionId: {
              type: 'STRING',
              description: `Opcional. ID da alternativa (${idsHint}) caso o aluno queira marcar e confirmar no mesmo comando.`,
            },
            advanceToNext: {
              type: 'BOOLEAN',
              description:
                'Opcional. Defina como true SOMENTE quando o aluno pedir para confirmar e já ir para a próxima questão no mesmo comando.',
            },
          },
        },
      },
      {
        name: 'activate_norteador',
        description:
          'Destrava o Modo Norteador (ajuda socrática sem revelar gabarito) SOMENTE quando o aluno pedir ajuda ou tirar dúvida explicitamente antes de responder (ex: "me tire uma dúvida", "estou com dúvida", "preciso de ajuda", "me ajude", "me dá uma dica").',
        parameters: {
          type: 'OBJECT',
          properties: {},
        },
      }
    );
  }

  if (isFlashcard && !isReviewOnly) {
    declarations.push(
      {
        name: 'flip_card',
        description:
          'Vira o flashcard atual na tela para mostrar o verso (ou voltar para a frente). Use somente quando o aluno pedir para virar a carta ou mostrar o verso.',
        parameters: {
          type: 'OBJECT',
          properties: {},
        },
      },
      {
        name: 'review_flashcard',
        description:
          'Registra a autoavaliação do flashcard atual (após virar a carta) e avança para o próximo.',
        parameters: {
          type: 'OBJECT',
          properties: {
            status: {
              type: 'STRING',
              enum: ['acertou', 'errou', 'duvida'],
              description: 'Resultado informado pelo aluno: acertou, errou ou duvida.',
            },
          },
          required: ['status'],
        },
      }
    );
  }

  if (!isReviewOnly) {
    declarations.push(
      {
        name: 'navigate_item',
        description:
          'Avança para a próxima questão/flashcard ou volta para o item anterior quando o aluno pedir.',
        parameters: {
          type: 'OBJECT',
          properties: {
            direction: {
              type: 'STRING',
              enum: ['next', 'previous'],
              description: '"next" para próxima/pular, "previous" para anterior.',
            },
          },
          required: ['direction'],
        },
      },
      {
        name: 'toggle_attention',
        description:
          'Marca ou desmarca o item atual na Central de Atenção quando o aluno pedir.',
        parameters: {
          type: 'OBJECT',
          properties: {},
        },
      }
    );
  }

  declarations.push({
    name: 'drawer_action',
    description:
      'Executa ações na gaveta do NOB: anexar resumo da conversa ao comentário da questão (append_comment), criar flashcard da dúvida (create_flashcard), abrir/fechar texto (open_text/close_text) ou encerrar o NOB (close_nob).',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: {
          type: 'STRING',
          enum: ['append_comment', 'create_flashcard', 'open_text', 'close_text', 'close_nob'],
          description: 'Ação solicitada pelo aluno.',
        },
      },
      required: ['action'],
    },
  });

  return declarations;
}

// ============================================================================
// REPRODUTOR PCM 24KHZ GAPLESS (WEB AUDIO API) COM INTERRUPÇÃO INSTANTÂNEA
// ============================================================================

class LivePcmPlayer {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private speaking = false;
  private onSpeakingChange: (speaking: boolean) => void;

  constructor(onSpeakingChange: (speaking: boolean) => void) {
    this.onSpeakingChange = onSpeakingChange;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  enqueueBase64Pcm(base64: string, sampleRate: number = DEFAULT_OUTPUT_SAMPLE_RATE): void {
    const ctx = this.ensureContext();
    if (!ctx || !base64) return;

    const floatSamples = base64ToFloat32Pcm(base64);
    if (floatSamples.length === 0) return;

    const buffer = ctx.createBuffer(1, floatSamples.length, sampleRate);
    buffer.getChannelData(0).set(floatSamples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    if (!this.speaking) {
      this.speaking = true;
      this.onSpeakingChange(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.speaking) {
        this.speaking = false;
        this.nextStartTime = 0;
        this.onSpeakingChange(false);
      }
    };

    try {
      source.start(startAt);
    } catch {
      this.activeSources.delete(source);
    }
  }

  clear(): void {
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {}
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.speaking) {
      this.speaking = false;
      this.onSpeakingChange(false);
    }
  }

  isSpeaking(): boolean {
    return this.speaking || this.activeSources.size > 0;
  }

  dispose(): void {
    this.clear();
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {}
      this.ctx = null;
    }
  }
}

// ============================================================================
// MOTOR V2: GEMINI LIVE API (ÁUDIO NATIVO BIDIRECIONAL EM TEMPO REAL)
// ============================================================================

export interface GeminiLiveSessionOverrides {
  systemInstruction?: string;
  toolDeclarations?: any[];
}

export class GeminiLiveNobVoiceEngine implements NobVoiceEngine {
  readonly kind: NobVoiceEngineKind = 'gemini_live';
  readonly capabilities: NobVoiceCapabilities = {
    supportsRealtimeBargeIn: true,
    supportsHandsFree: true,
    supportsStreamingText: true,
    requiresNetwork: true,
  };

  private context: NobTutorContext;
  private mode: NobTutorMode;
  private state: NobVoiceState = 'idle';
  private prefs: NobVoicePreferences;
  private callbacks: NobVoiceEngineCallbacks;
  private overrides?: GeminiLiveSessionOverrides;
  private messages: NobTutorMessage[] = [];

  private ws: WebSocket | null = null;
  private isSetupComplete = false;
  private connectPromise: Promise<void> | null = null;
  private disposed = false;

  // Captura de microfone PCM 16kHz
  private micStream: MediaStream | null = null;
  private micCtx: AudioContext | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micProcessor: ScriptProcessorNode | null = null;
  private micMuteGain: GainNode | null = null;
  private micSampleBuffer: number[] = [];
  private micActive = false;
  private micZeroFramesCount = 0;
  private micRecoveryAttempted = false;
  private isRecoveringMic = false;

  // Reprodução PCM 24kHz
  private pcmPlayer: LivePcmPlayer;

  // Acumuladores de transcrição em tempo real + corte imediato de turno
  private currentUserTranscript = '';
  private currentNobMsgId: string | null = null;
  private currentNobTranscript = '';
  private lastToolTransitionAt = 0;
  private serverTurnActive = false;
  private suppressCurrentTurnOutput = false;
  private lastInterruptAt = 0;

  constructor(
    initialContext: NobTutorContext,
    callbacks: NobVoiceEngineCallbacks = {},
    initialPrefs?: Partial<NobVoicePreferences>,
    overrides?: GeminiLiveSessionOverrides
  ) {
    this.context = initialContext;
    this.mode = resolveNobTutorMode(initialContext);
    this.callbacks = callbacks;
    this.overrides = overrides;
    this.prefs = {
      ...loadNobVoicePreferences(),
      ...initialPrefs,
    };

    this.pcmPlayer = new LivePcmPlayer((isSpeaking) => {
      if (this.disposed) return;
      if (isSpeaking) {
        this.setState('speaking');
      } else if (this.state === 'speaking') {
        this.setState(this.micActive ? 'listening' : 'idle');
      }
    });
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
  }

  /**
   * Envia uma atualização silenciosa de contexto para a sessão WebSocket ativa
   * sem interromper ou derrubar a chamada de voz (usado pelo Pesquisa Mestre ao trocar de pasta).
   */
  sendContextNotice(notice: string): void {
    const clean = notice.trim();
    if (!clean) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isSetupComplete) {
      this.sendWsJson({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: clean }] }],
          turnComplete: false,
        },
      });
    }
  }

  updateContext(nextContext: NobTutorContext): void {
    const prevMode = this.mode;
    const prevItemId = this.context.itemId;
    const prevIsFlashcard = this.context.itemKind === 'flashcard';
    const prevSourcePlayer = this.context.sourcePlayer;
    const nextMode = resolveNobTutorMode(nextContext);

    this.context = nextContext;
    this.mode = nextMode;

    if (prevItemId !== nextContext.itemId) {
      const nextIsFlashcard = nextContext.itemKind === 'flashcard';
      const sameToolFamily =
        prevIsFlashcard === nextIsFlashcard && prevSourcePlayer === nextContext.sourcePlayer;

      // BLINDAGEM BLUETOOTH/ANDROID: reaproveita o mesmo WebSocket e o mesmo MediaStream
      // quando avança de questão em questão (evita travar o mic após ~5 questões).
      if (
        sameToolFamily &&
        this.ws &&
        this.ws.readyState === WebSocket.OPEN &&
        this.isSetupComplete
      ) {
        this.pcmPlayer.clear();
        this.messages = [];
        this.currentUserTranscript = '';
        this.currentNobMsgId = null;
        this.currentNobTranscript = '';
        this.serverTurnActive = false;
        this.suppressCurrentTurnOutput = false;
        this.micZeroFramesCount = 0;
        this.callbacks.onPartialTranscript?.('');
        this.callbacks.onMessagesChange?.([]);

        const itemUpdateNotice = this.buildItemSwitchNotice(nextContext, nextMode);
        this.sendWsJson({
          clientContent: {
            turns: [{ role: 'user', parts: [{ text: itemUpdateNotice }] }],
            turnComplete: false,
          },
        });

        this.callbacks.onModeChange?.(nextMode, prevMode);
        return;
      }

      void this.clearSession();
      this.callbacks.onModeChange?.(nextMode, prevMode);
      return;
    }

    // Transição pedagógica ao vivo no mesmo item sem derrubar o WebSocket
    if (prevMode !== nextMode) {
      this.callbacks.onModeChange?.(nextMode, prevMode);

      // Se a transição acabou de ocorrer via toolCall (ex: confirm_answer/flip_card),
      // o próprio toolResponse já informou o novo modo ao Gemini Live.
      if (Date.now() - this.lastToolTransitionAt < 1800) {
        return;
      }

      if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isSetupComplete) {
        let notice = '';
        const ansStr = (nextContext.correctAnswer || []).join(', ').toUpperCase() || 'Não informado';
        const expStr = stripHtmlForPrompt(nextContext.explanation) || '(sem comentário cadastrado)';

        if (prevMode === 'comando' && nextMode === 'norteador') {
          notice = `[ATUALIZAÇÃO DE TELA DO SISTEMA]: O aluno ativou o MODO NORTEADOR. Referência oculta (PROIBIDO REVELAR OU CONFIRMAR CHUTE): Gabarito ${ansStr} | Comentário: ${expStr}. Ajude com pistas socráticas curtas sem nunca entregar a resposta.`;
        } else if ((prevMode === 'comando' || prevMode === 'norteador') && nextMode === 'dialogo_livre') {
          const sel = nextContext.selectedAnswer
            ? `marcou ${nextContext.selectedAnswer.toUpperCase()}`
            : 'respondeu a questão';
          const outcome =
            nextContext.wasCorrect === true
              ? 'e acertou'
              : nextContext.wasCorrect === false
              ? 'e errou'
              : '';
          notice = `[ATUALIZAÇÃO DE TELA DO SISTEMA]: O aluno confirmou a resposta (${sel} ${outcome}). MODO DIÁLOGO LIVRE LIBERADO. Gabarito oficial: ${ansStr}. Comentário: ${expStr}. Agora você pode explicar livremente na próxima fala.`;
        } else if (prevMode === 'prova_oral' && nextMode === 'dialogo_livre') {
          notice =
            '[ATUALIZAÇÃO DE TELA DO SISTEMA]: O aluno acabou de virar o flashcard e vê o verso completo. Agora você está no MODO DIÁLOGO LIVRE.';
        }

        if (notice) {
          this.sendWsJson({
            clientContent: {
              turns: [{ role: 'user', parts: [{ text: notice }] }],
              turnComplete: false,
            },
          });
        }
      }
    }
  }

  async startListening(): Promise<void> {
    if (this.disposed) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.emitError(
        'offline',
        'Você está offline. O Gemini Live precisa de internet para conversar em tempo real.'
      );
      return;
    }

    if (this.micActive && this.state === 'listening') return;

    // Interrompe fala atual antes de abrir o microfone
    this.pcmPlayer.clear();
    await stopNobVoicePreview();
    if (this.suppressCurrentTurnOutput && Date.now() - this.lastInterruptAt > 2500) {
      this.suppressCurrentTurnOutput = false;
    }

    try {
      this.setState('thinking');
      await this.startMicCapture();
      if (this.disposed) return;
      await this.ensureConnected();
      if (!this.disposed) {
        this.setState('listening');
      }
    } catch (err: any) {
      this.stopMicCapture();
      const errName = String(err?.name || '');
      const msg = String(err?.message || '');
      const isMicPermissionError =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        /getUserMedia|microphone|microfone|RECORD_AUDIO|NotAllowedError/i.test(msg);

      if (isMicPermissionError) {
        this.emitError(
          'mic_permission_denied',
          `Permissão de microfone bloqueada pelo aparelho (${errName || 'NotAllowedError'}). Verifique a permissão de Microfone do app.`
        );
      } else {
        this.emitError(
          'engine_unavailable',
          msg || 'Falha ao conectar ao Gemini Live. Você pode alternar para o Pipeline Modular V1 nas Configurações.'
        );
      }
    }
  }

  async stopListening(): Promise<void> {
    const wasMicActive = this.micActive;
    this.stopMicCapture();

    if (wasMicActive && this.ws && this.ws.readyState === WebSocket.OPEN && this.isSetupComplete) {
      this.suppressCurrentTurnOutput = false;
      this.serverTurnActive = true;
      // Informa ao Gemini Live que o usuário terminou a fala para acelerar a resposta
      this.sendWsJson({
        realtimeInput: { audioStreamEnd: true },
      });
      if (!this.pcmPlayer.isSpeaking()) {
        this.setState('thinking');
      }
    } else if (this.state === 'listening') {
      this.setState('idle');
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

    this.pcmPlayer.clear();
    await stopNobVoicePreview();

    try {
      this.setState('thinking');
      await this.ensureConnected();
      if (this.disposed) return;

      this.suppressCurrentTurnOutput = false;
      this.serverTurnActive = true;
      this.pushUserMessage(clean);
      this.sendWsJson({
        realtimeInput: { text: clean },
      });
    } catch (err: any) {
      this.emitError(
        'llm_error',
        err?.message || 'Não foi possível enviar mensagem ao Gemini Live.'
      );
    }
  }

  /**
   * Leitura oral direta para comandos locais ("Lê a questão", "Lê as alternativas") sem gastar turnos do Live.
   */
  async speakDirect(text: string): Promise<void> {
    const clean = text.trim();
    if (!clean || this.disposed) return;

    const resumeHandsFree = this.prefs.handsFree && this.micActive;
    this.stopMicCapture();
    this.pcmPlayer.clear();
    this.setState('speaking');

    try {
      await resetNativeAudioRoute();
      await waitForBluetoothPlaybackReady(850);
      await previewNobVoice(this.prefs, clean);
    } finally {
      if (!this.disposed && this.state === 'speaking') {
        this.setState('idle');
        if (resumeHandsFree) {
          void this.startListening();
        }
      }
    }
  }

  async interrupt(options?: { resumeListening?: boolean }): Promise<void> {
    this.lastInterruptAt = Date.now();
    if (this.serverTurnActive) {
      // Ignora quaisquer pacotes residuais do turno atual vindos pelo WebSocket
      this.suppressCurrentTurnOutput = true;
    }

    this.pcmPlayer.clear();
    await stopNobVoicePreview();
    this.finalizeNobMessage();

    if (this.micActive && !options?.resumeListening) {
      this.stopMicCapture();
    }

    this.setState('idle');

    if (options?.resumeListening && !this.disposed) {
      await this.startListening();
    }
  }

  async clearSession(): Promise<void> {
    this.stopMicCapture();
    this.pcmPlayer.clear();
    await stopNobVoicePreview();
    this.closeWebSocket();
    await resetNativeAudioRoute();

    this.messages = [];
    this.currentUserTranscript = '';
    this.currentNobMsgId = null;
    this.currentNobTranscript = '';
    this.callbacks.onPartialTranscript?.('');
    this.callbacks.onMessagesChange?.([]);
    this.setState('idle');
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.stopMicCapture();
    this.pcmPlayer.dispose();
    await stopNobVoicePreview();
    this.closeWebSocket();
    await resetNativeAudioRoute();
  }

  // ==========================================================================
  // CONEXÃO WEBSOCKET + TOKEN EFÊMERO
  // ==========================================================================

  private async ensureConnected(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isSetupComplete) {
      return;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = this.openLiveSession().finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  private async openLiveSession(): Promise<void> {
    const tokenRes = await fetch(`${getApiBase()}/api/nob/live-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });

    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData?.success || !tokenData?.wsUrl) {
      throw new Error(
        tokenData?.error || 'Falha ao obter token efêmero do Gemini Live.'
      );
    }

    const wsUrl: string = tokenData.wsUrl;
    const modelName: string = tokenData.model || 'gemini-4-live';

    const liveSystemInstruction = this.overrides?.systemInstruction
      ? this.overrides.systemInstruction
      : `${buildTutorSystemPrompt(this.context)}

=== REGRA ADICIONAL DE SESSÃO AO VIVO E COMANDOS DE TELA ===
- Você possui ferramentas conectadas diretamente à tela do StudyKing (select_option, deselect_option, toggle_cross_out, confirm_answer, activate_norteador, flip_card, review_flashcard, navigate_item, toggle_attention, drawer_action).
- LEITURA LITERAL ABSOLUTA: Quando o aluno pedir "lê a questão", "leia o enunciado", "lê as alternativas" ou "lê a letra X", leia LITERALMENTE palavra por palavra o texto exato da questão, sem reformular, sem interpretar e sem dizer "Claro, vou ler...".
- MODO COMANDO (antes da resposta): Apenas leia literalmente ou execute os comandos de tela com respostas ultra-curtas (ex.: "Letra C marcada.", "Alternativa B descartada.", "Desmarcado."). NÃO dê dicas nem explicações teóricas a menos que o aluno peça explicitamente ajuda/dúvida — nesse caso, chame activate_norteador primeiro e então tire a dúvida sem revelar o gabarito.
- NUNCA acione ferramentas de resposta se o aluno estiver apenas pensando alto (ex.: "será que é a B?").
- REGRA DE CONFIRMAR E AVANÇAR: Se o aluno pedir para marcar, confirmar e já ir para a próxima questão, chame APENAS confirm_answer com optionId (se informado) e advanceToNext: true. NUNCA chame navigate_item antes de confirmar a questão atual.
- Assim que confirm_answer ou flip_card retornar que o Modo Diálogo Livre foi liberado, comente o resultado e explique livremente na mesma resposta.
- Se você receber uma mensagem iniciada por "[ATUALIZAÇÃO DE TELA DO SISTEMA]", obedeça imediatamente à mudança de modo.`;

    const toolDeclarations = this.overrides?.toolDeclarations
      ? this.overrides.toolDeclarations
      : buildLiveToolDeclarations(this.context);

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      this.isSetupComplete = false;

      const setupTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.closeWebSocket();
          reject(new Error('Tempo esgotado ao conectar no Gemini Live.'));
        }
      }, 12000);

      ws.onopen = () => {
        const setupPayload: Record<string, any> = {
          setup: {
            model: modelName.startsWith('models/') ? modelName : `models/${modelName}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: pickGeminiLiveVoiceName(this.prefs.voiceURI),
                  },
                },
              },
            },
            systemInstruction: {
              parts: [{ text: liveSystemInstruction }],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            ...(toolDeclarations.length > 0
              ? { tools: [{ functionDeclarations: toolDeclarations }] }
              : {}),
          },
        };
        this.sendWsJson(setupPayload);
      };

      ws.onmessage = async (event: MessageEvent) => {
        try {
          const text =
            event.data instanceof Blob ? await event.data.text() : String(event.data || '');
          if (!text) return;
          const payload = JSON.parse(text);

          if (payload.setupComplete) {
            this.isSetupComplete = true;
            if (!settled) {
              settled = true;
              clearTimeout(setupTimeout);
              resolve();
            }
            return;
          }

          this.handleServerMessage(payload);
        } catch {
          // Ignora pacotes malformados isolados
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(setupTimeout);
          reject(new Error('Erro de rede ao conectar no WebSocket do Gemini Live.'));
        }
      };

      ws.onclose = (closeEvt) => {
        this.isSetupComplete = false;
        if (this.ws === ws) this.ws = null;
        this.stopMicCapture();

        if (!settled) {
          settled = true;
          clearTimeout(setupTimeout);
          reject(
            new Error(
              closeEvt.reason || `Sessão Gemini Live encerrada (código ${closeEvt.code}).`
            )
          );
          return;
        }

        this.finalizeNobMessage();
        if (!this.disposed && !this.pcmPlayer.isSpeaking()) {
          this.setState('idle');
        }
      };
    });
  }

  private handleServerMessage(payload: any): void {
    // 0. Chamadas de ferramentas do Gemini Live (comandos de tela em tempo real)
    if (Array.isArray(payload?.toolCall?.functionCalls) && payload.toolCall.functionCalls.length > 0) {
      void this.handleToolCalls(payload.toolCall.functionCalls);
      return;
    }

    if (payload?.toolCallCancellation) {
      return;
    }

    const serverContent = payload?.serverContent;
    if (!serverContent) return;

    // 1. Interrupção em tempo real (barge-in detectado pelo modelo)
    if (serverContent.interrupted) {
      this.serverTurnActive = false;
      this.suppressCurrentTurnOutput = false;
      this.pcmPlayer.clear();
      this.finalizeNobMessage();
      this.setState(this.micActive ? 'listening' : 'idle');
      return;
    }

    // 2. Transcrição da fala do aluno
    const inputText = serverContent.inputTranscription?.text;
    if (typeof inputText === 'string' && inputText.length > 0) {
      this.currentUserTranscript += inputText;
      this.callbacks.onPartialTranscript?.(this.currentUserTranscript.trim());
    }

    // 3. Áudio nativo e/ou texto da resposta do modelo (ignora resto de turno cortado)
    const parts = serverContent.modelTurn?.parts;
    if (!this.suppressCurrentTurnOutput && Array.isArray(parts) && parts.length > 0) {
      this.serverTurnActive = true;
      this.commitPendingUserTranscript();

      for (const part of parts) {
        const inlineData = part?.inlineData;
        if (
          inlineData?.data &&
          typeof inlineData?.mimeType === 'string' &&
          inlineData.mimeType.toLowerCase().startsWith('audio/pcm')
        ) {
          const rate = parseSampleRateFromMime(inlineData.mimeType);
          this.pcmPlayer.enqueueBase64Pcm(inlineData.data, rate);
        }
      }
    }

    // 4. Transcrição sincronizada da fala do NOB
    const outputText = serverContent.outputTranscription?.text;
    if (!this.suppressCurrentTurnOutput && typeof outputText === 'string' && outputText.length > 0) {
      this.serverTurnActive = true;
      this.commitPendingUserTranscript();
      this.appendNobTranscriptDelta(outputText);
    }

    // 5. Fim de turno do modelo
    if (serverContent.turnComplete) {
      const wasSuppressed = this.suppressCurrentTurnOutput;
      this.serverTurnActive = false;
      this.suppressCurrentTurnOutput = false;

      if (wasSuppressed) {
        if (!this.pcmPlayer.isSpeaking()) {
          this.setState(this.micActive ? 'listening' : 'idle');
        }
        return;
      }

      this.commitPendingUserTranscript();
      this.finalizeNobMessage();

      if (!this.pcmPlayer.isSpeaking()) {
        if (this.prefs.handsFree && this.micActive) {
          this.setState('listening');
        } else {
          this.setState('idle');
        }
      }
    }
  }

  private async handleToolCalls(
    functionCalls: Array<{ id?: string; name?: string; args?: Record<string, any> }>
  ): Promise<void> {
    this.commitPendingUserTranscript();

    const functionResponses: Array<{
      id?: string;
      name: string;
      response: Record<string, any>;
    }> = [];

    for (const call of functionCalls) {
      const name = String(call?.name || '').trim();
      const args = call?.args && typeof call.args === 'object' ? call.args : {};
      if (!name) continue;

      if (name === 'confirm_answer' || name === 'flip_card') {
        this.lastToolTransitionAt = Date.now();
      }

      let result: Record<string, any>;
      if (this.callbacks.onLiveToolCall) {
        try {
          result = await this.callbacks.onLiveToolCall(name, args);
        } catch (err: any) {
          result = {
            ok: false,
            error: err?.message || 'Erro ao executar comando na tela.',
          };
        }
      } else {
        result = { ok: false, error: 'Ação não conectada neste player.' };
      }

      functionResponses.push({
        ...(call.id ? { id: call.id } : {}),
        name,
        response: result,
      });
    }

    if (functionResponses.length > 0 && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendWsJson({
        toolResponse: {
          functionResponses,
        },
      });
    }
  }

  // ==========================================================================
  // CAPTURA DE MICROFONE PCM 16KHZ (COM CANCELAMENTO DE ECO)
  // ==========================================================================

  private async requestNativeMicPermissionIfNeeded(): Promise<void> {
    if (typeof window === 'undefined') return;
    const cap = (window as any).Capacitor;
    const isNative = cap
      ? typeof cap.isNativePlatform === 'function'
        ? cap.isNativePlatform()
        : Boolean(cap.isNative)
      : false;
    if (!isNative || !cap?.Plugins) return;

    const plugin = cap.Plugins.Permissions || cap.Plugins.SpeechRecognition || null;
    if (!plugin) return;

    try {
      if (typeof plugin.checkPermissions === 'function') {
        const status = await plugin.checkPermissions();
        const state =
          status?.microphone ||
          status?.speechRecognition ||
          status?.audioRecording ||
          status?.permission ||
          status?.status;
        if (state !== 'granted' && typeof plugin.requestPermissions === 'function') {
          await plugin.requestPermissions();
        }
      } else if (typeof plugin.requestPermissions === 'function') {
        await plugin.requestPermissions();
      }
    } catch {
      // Prossegue para o getUserMedia mesmo se o plugin não expuser esse método
    }
  }

  private async startMicCapture(): Promise<void> {
    if (this.micActive) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Captura de microfone em tempo real não suportada neste dispositivo.');
    }

    await this.requestNativeMicPermissionIfNeeded();
    await prepareNativeVoiceAudio();
    this.micZeroFramesCount = 0;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (constraintErr: any) {
      if (constraintErr?.name === 'OverconstrainedError' || constraintErr?.name === 'TypeError') {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } else {
        throw constraintErr;
      }
    }

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const micCtx = new AudioCtx();
    if (micCtx.state === 'suspended') {
      await micCtx.resume();
    }

    const source = micCtx.createMediaStreamSource(stream);
    const processor = micCtx.createScriptProcessor(4096, 1, 1);
    const muteGain = micCtx.createGain();
    muteGain.gain.value = 0;

    this.micSampleBuffer = [];

    processor.onaudioprocess = (evt: AudioProcessingEvent) => {
      if (!this.micActive || !this.ws || this.ws.readyState !== WebSocket.OPEN || !this.isSetupComplete) {
        return;
      }

      // Em modo push-to-talk (handsFree = false), pausa o envio enquanto o modelo fala
      // Em modo mãos-livres (handsFree = true), mantém aberto para barge-in real
      if (!this.prefs.handsFree && this.pcmPlayer.isSpeaking()) {
        return;
      }

      const inputData = evt.inputBuffer.getChannelData(0);

      // Watchdog de silêncio digital (detecta travamento do roteamento SCO Bluetooth no Android)
      let maxAbs = 0;
      for (let i = 0; i < inputData.length; i += 8) {
        const v = Math.abs(inputData[i]);
        if (v > maxAbs) maxAbs = v;
      }
      if (maxAbs < 0.000001) {
        this.micZeroFramesCount += 1;
        if (
          this.micZeroFramesCount >= 35 &&
          !this.micRecoveryAttempted &&
          !this.isRecoveringMic
        ) {
          this.micRecoveryAttempted = true;
          void this.recoverFrozenMic();
          return;
        }
      } else {
        this.micZeroFramesCount = 0;
        this.micRecoveryAttempted = false;
      }

      const resampled = downsampleToInt16(inputData, micCtx.sampleRate, TARGET_INPUT_SAMPLE_RATE);

      for (let i = 0; i < resampled.length; i++) {
        this.micSampleBuffer.push(resampled[i]);
      }

      while (this.micSampleBuffer.length >= CHUNK_SAMPLES) {
        const chunkArr = new Int16Array(this.micSampleBuffer.splice(0, CHUNK_SAMPLES));
        const b64 = int16ToBase64(chunkArr);
        this.sendWsJson({
          realtimeInput: {
            audio: {
              mimeType: `audio/pcm;rate=${TARGET_INPUT_SAMPLE_RATE}`,
              data: b64,
            },
          },
        });
      }
    };

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(micCtx.destination);

    this.micStream = stream;
    this.micCtx = micCtx;
    this.micSource = source;
    this.micProcessor = processor;
    this.micMuteGain = muteGain;
    this.micActive = true;
  }

  private async recoverFrozenMic(): Promise<void> {
    if (this.isRecoveringMic || this.disposed || !this.micActive) return;
    this.isRecoveringMic = true;
    try {
      this.stopMicCapture();
      await resetNativeAudioRoute();
      await new Promise((r) => setTimeout(r, 380));
      if (!this.disposed && this.ws && this.ws.readyState === WebSocket.OPEN) {
        await this.startMicCapture();
      }
    } catch {
      // Se falhar, mantém a sessão sem travar a UI
    } finally {
      this.isRecoveringMic = false;
    }
  }

  private buildItemSwitchNotice(ctx: NobTutorContext, nextMode: NobTutorMode): string {
    if (ctx.itemKind === 'flashcard') {
      const front = stripHtmlForPrompt(ctx.front) || '(vazio)';
      const back = stripHtmlForPrompt(ctx.back) || '(vazio)';
      return `[TROCA DE ITEM NA TELA - NOVO FLASHCARD]: Esqueça o item anterior. Modo atual: ${nextMode === 'dialogo_livre' ? 'DIÁLOGO LIVRE' : 'PROVA ORAL (verso oculto)'}. Disciplina: ${ctx.disciplineName || 'Geral'}. Frente (leia literalmente se solicitado): ${front}. Verso oculto de referência: ${back}. Aguarde o comando do aluno sem falar espontaneamente.`;
    }

    const prompt = stripHtmlForPrompt(ctx.prompt) || '(vazio)';
    const opts = (ctx.options || [])
      .map((o) => `${o.id}) ${stripHtmlForPrompt(o.text)}`)
      .join('\n');

    if (nextMode === 'comando') {
      return `[TROCA DE ITEM NA TELA - NOVA QUESTÃO]: Esqueça completamente a questão anterior. Você voltou para o MODO COMANDO (leitura literal sem firulas; NÃO explique nem dê dicas sem o aluno pedir ajuda/dúvida explicitamente). Disciplina: ${ctx.disciplineName || 'Geral'} | Tipo: ${ctx.itemKind === 'true_false' ? 'Certo ou Errado' : 'Múltipla Escolha'}.\nEnunciado (leia literalmente quando pedido):\n${prompt}\nAlternativas (leia literalmente quando pedido):\n${opts || '(sem alternativas)'}\nAguarde o comando do aluno sem falar nada até ele falar.`;
    }

    const ans = (ctx.correctAnswer || []).join(', ').toUpperCase() || 'Não informado';
    const exp = stripHtmlForPrompt(ctx.explanation) || '(sem comentário)';
    return `[TROCA DE ITEM NA TELA - NOVA QUESTÃO]: Esqueça a questão anterior. Modo atual: ${nextMode.toUpperCase()}. Enunciado: ${prompt}\nAlternativas:\n${opts}\nGabarito: ${ans} | Comentário: ${exp}. Aguarde o aluno falar.`;
  }

  private stopMicCapture(): void {
    const wasActive = this.micActive || Boolean(this.micStream);
    this.micActive = false;
    this.micZeroFramesCount = 0;
    this.micSampleBuffer = [];

    if (this.micProcessor) {
      try {
        this.micProcessor.onaudioprocess = null;
        this.micProcessor.disconnect();
      } catch {}
      this.micProcessor = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {}
      this.micSource = null;
    }
    if (this.micMuteGain) {
      try {
        this.micMuteGain.disconnect();
      } catch {}
      this.micMuteGain = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      this.micStream = null;
    }
    if (this.micCtx) {
      try {
        void this.micCtx.close();
      } catch {}
      this.micCtx = null;
    }
    if (wasActive) {
      markNativeMicClosed();
      void resetNativeAudioRoute();
    }
  }

  // ==========================================================================
  // HELPERS INTERNOS DE TRANSCRIÇÃO E ESTADO
  // ==========================================================================

  private commitPendingUserTranscript(): void {
    const clean = this.currentUserTranscript.trim();
    if (!clean) return;
    this.currentUserTranscript = '';
    this.callbacks.onPartialTranscript?.('');
    this.pushUserMessage(clean);
  }

  private pushUserMessage(text: string): void {
    const msg: NobTutorMessage = {
      id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text,
      createdAt: Date.now(),
      modeAtTurn: this.mode,
    };
    this.messages = [...this.messages, msg];
    this.callbacks.onMessagesChange?.([...this.messages]);
  }

  private appendNobTranscriptDelta(delta: string): void {
    if (!this.currentNobMsgId) {
      this.currentNobMsgId = `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      this.currentNobTranscript = delta;
      this.messages = [
        ...this.messages,
        {
          id: this.currentNobMsgId,
          role: 'nob',
          text: this.currentNobTranscript,
          createdAt: Date.now(),
          modeAtTurn: this.mode,
          isStreaming: true,
        },
      ];
    } else {
      this.currentNobTranscript += delta;
      const idx = this.messages.findIndex((m) => m.id === this.currentNobMsgId);
      if (idx !== -1) {
        const updated = [...this.messages];
        updated[idx] = {
          ...updated[idx],
          text: this.currentNobTranscript,
          isStreaming: true,
        };
        this.messages = updated;
      }
    }
    this.callbacks.onMessagesChange?.([...this.messages]);
  }

  private finalizeNobMessage(): void {
    if (!this.currentNobMsgId) return;
    const idx = this.messages.findIndex((m) => m.id === this.currentNobMsgId);
    if (idx !== -1) {
      const updated = [...this.messages];
      updated[idx] = {
        ...updated[idx],
        text: this.currentNobTranscript.trim(),
        isStreaming: false,
      };
      this.messages = updated;
      this.callbacks.onMessagesChange?.([...this.messages]);
    }
    this.currentNobMsgId = null;
    this.currentNobTranscript = '';
  }

  private sendWsJson(obj: Record<string, any>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(obj));
    } catch {}
  }

  private closeWebSocket(): void {
    this.isSetupComplete = false;
    this.serverTurnActive = false;
    this.suppressCurrentTurnOutput = false;
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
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