'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Headphones,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  RotateCcw,
  Mic,
  Volume2,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Radio,
  Sparkles,
  AlertCircle,
  Zap,
  Target,
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';
import { calculateElo, calculateNextReview } from '../utils/algorithms';
import { getDueFlashcardsQueue, getErrorNotebookQueue } from '../utils/studyQueueEngine';
import { NobProvider, stripHtmlForPrompt } from '../utils/nobQuestionTutor';
import {
  NobMicListener,
  NobSpeechSpeaker,
  NobVoicePreferences,
  createNobMicListener,
  createNobSpeechSpeaker,
  loadNobVoicePreferences,
  requestNobTextCompletion,
  saveNobVoicePreferences,
  unlockNobAudioPlayback,
} from '../utils/nobVoiceEngine';
import {
  NobContextData,
  extractJsonObjectFromLlm,
  normalizeSearchKey,
} from '../utils/nobAgentCore';
import {
  abandonNativeAudioFocus,
  requestNativeMediaFocus,
  startNativeBackgroundSession,
  stopNativeBackgroundSession,
} from '../utils/nobNativeAudioBridge';

export type AudioReviewSource = 'mixed_due' | 'due_flashcards' | 'error_notebook' | 'folder';
export type AudioReviewMode = 'interactive' | 'podcast';

export interface AudioReviewConfig {
  source: AudioReviewSource;
  mode: AudioReviewMode;
  qty?: number;
  context?: NobContextData;
  provider?: NobProvider;
}

interface AudioQueueItem {
  id: string;
  type: 'multiple_choice' | 'true_false' | 'flashcard';
  prompt: string;
  options: Array<{ id: string; text: string }>;
  correctAnswer: string;
  explanation: string;
  front: string;
  back: string;
}

type AudioPhase =
  | 'loading'
  | 'empty'
  | 'ready'
  | 'reading_prompt'
  | 'listening_user'
  | 'thinking_pause'
  | 'evaluating'
  | 'speaking_feedback'
  | 'paused'
  | 'finished';

interface NobAudioReviewModalProps {
  config: AudioReviewConfig;
  theme?: 'dark' | 'light';
  onExit: () => void;
}

const SOURCE_LABELS: Record<AudioReviewSource, string> = {
  mixed_due: 'Mix Auditivo (FSRS + Erros)',
  due_flashcards: 'Revisão Espaçada (FSRS)',
  error_notebook: 'Caderno de Erros',
  folder: 'Pasta Atual',
};

const SPEED_STEPS = [0.95, 1.08, 1.2, 1.35];

function safeParseContent(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  let parsed: any = raw;
  try {
    parsed = JSON.parse(parsed);
  } catch {
    return {};
  }
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return {};
    }
  }
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function mapRecordToAudioItem(rec: any): AudioQueueItem {
  const c = safeParseContent(rec.content ?? rec._raw?.content);
  const type: AudioQueueItem['type'] =
    rec.type === 'flashcard'
      ? 'flashcard'
      : rec.type === 'true_false'
      ? 'true_false'
      : 'multiple_choice';

  return {
    id: rec.id,
    type,
    prompt: stripHtmlForPrompt(c.prompt || ''),
    options: Array.isArray(c.options)
      ? c.options.map((o: any) => ({
          id: String(o.id || '').toUpperCase(),
          text: stripHtmlForPrompt(o.text || ''),
        }))
      : [],
    correctAnswer: String(c.correct_answer?.[0] || '').toUpperCase(),
    explanation: stripHtmlForPrompt(c.explanation || ''),
    front: stripHtmlForPrompt(c.front || ''),
    back: stripHtmlForPrompt(c.back || ''),
  };
}

function buildSpokenPrompt(item: AudioQueueItem, idx: number, total: number): string {
  const intro = `Item ${idx + 1} de ${total}.`;
  if (item.type === 'flashcard') {
    return `${intro} Flashcard. ${item.front || 'Frente sem texto.'}`;
  }
  if (item.type === 'true_false') {
    return `${intro} Julgue como Certo ou Errado. ${item.prompt}`;
  }
  const opts = item.options.map((o) => `Letra ${o.id}: ${o.text}.`).join(' ');
  return `${intro} ${item.prompt}. Alternativas. ${opts}`;
}

function buildSpokenAnswerReveal(item: AudioQueueItem): string {
  if (item.type === 'flashcard') {
    return `Resposta: ${item.back || 'Verso sem texto.'}`;
  }
  if (item.type === 'true_false') {
    const label = item.correctAnswer === 'C' ? 'Certo' : 'Errado';
    const exp = item.explanation ? ` ${item.explanation.slice(0, 420)}` : '';
    return `Gabarito: ${label}.${exp}`;
  }
  const matched = item.options.find((o) => o.id === item.correctAnswer);
  const optText = matched ? `, ${matched.text}` : '';
  const exp = item.explanation ? ` ${item.explanation.slice(0, 420)}` : '';
  return `Gabarito: letra ${item.correctAnswer}${optText}.${exp}`;
}

export default function NobAudioReviewModal({
  config,
  theme = 'dark',
  onExit,
}: NobAudioReviewModalProps) {
  const isLight = theme === 'light';
  const [source, setSource] = useState<AudioReviewSource>(config.source);
  const [mode, setMode] = useState<AudioReviewMode>(config.mode);
  const [voicePrefs, setVoicePrefs] = useState<NobVoicePreferences>(() => loadNobVoicePreferences());
  const [showText, setShowText] = useState(false);

  const [items, setItems] = useState<AudioQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [phase, setPhase] = useState<AudioPhase>('loading');
  const [pauseCountdown, setPauseCountdown] = useState(0);
  const [partialSpeech, setPartialSpeech] = useState('');
  const [lastUserSpeech, setLastUserSpeech] = useState('');
  const [lastFeedback, setLastFeedback] = useState<{
    status?: 'acertou' | 'duvida' | 'errou';
    text: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [stats, setStats] = useState({ acertou: 0, duvida: 0, errou: 0, pulou: 0 });

  // Refs de controle para evitar closures antigas ou áudio sobreposto
  const speakerRef = useRef<NobSpeechSpeaker | null>(null);
  const micRef = useRef<NobMicListener | null>(null);
  const wakeLockRef = useRef<any>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runTokenRef = useRef(0);
  const phaseRef = useRef<AudioPhase>('loading');
  const modeRef = useRef<AudioReviewMode>(mode);
  const itemsRef = useRef<AudioQueueItem[]>([]);
  const indexRef = useRef(0);
  const mountedRef = useRef(true);
  const itemStartTimeRef = useRef<number>(Date.now());

  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => { indexRef.current = currentIndex; }, [currentIndex]);

  const clearTimers = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setPauseCountdown(0);
  }, []);

  const stopAudioNow = useCallback(async () => {
    runTokenRef.current += 1;
    clearTimers();
    setPartialSpeech('');
    await micRef.current?.stop();
    await speakerRef.current?.stop();
  }, [clearTimers]);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {}
      wakeLockRef.current = null;
    }
    void abandonNativeAudioFocus();
    void stopNativeBackgroundSession();
  }, []);

  const acquireWakeLock = useCallback(async () => {
    void requestNativeMediaFocus();
    void startNativeBackgroundSession(
      'Revisão Auditiva NOB',
      modeRef.current === 'podcast'
        ? 'Modo Podcast ativo • Controle pelo fone'
        : 'Prova Oral ativa • Controle pelo fone'
    );
    try {
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (nav?.wakeLock && !wakeLockRef.current) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {}
  }, []);

  const handleSafeExit = useCallback(() => {
    void stopAudioNow();
    void releaseWakeLock();
    onExit();
  }, [onExit, releaseWakeLock, stopAudioNow]);

  // Intercepta botão voltar nativo (Android) e Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleSafeExit();
      }
    };
    window.addEventListener('keydown', onKey, true);

    let nativeHandle: any = null;
    (async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeHandle = await App.addListener('backButton', () => {
          handleSafeExit();
        });
      } catch {}
    })();

    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (nativeHandle) nativeHandle.remove();
    };
  }, [handleSafeExit]);

  // Gravação real no WatermelonDB (ELO para questões / FSRS para flashcards)
  const persistReviewOutcome = useCallback(
    async (item: AudioQueueItem, status: 'acertou' | 'duvida' | 'errou') => {
      const timeSpentMs = Math.max(1000, Date.now() - itemStartTimeRef.current);
      try {
        await database.write(async () => {
          const uDataArray = await database.get('user_stats').query().fetch();
          let uRecord = uDataArray.length > 0 ? uDataArray[0] : null;
          if (!uRecord) {
            uRecord = await database.get('user_stats').create((u: any) => {
              u._raw.id = 'bc881719-36c0-461a-ba94-111ae3a8b43a';
              u.globalElo = 1000;
              u.totalQuestionsAnswered = 0;
              u.totalFlashcardsReviewed = 0;
            });
          }

          if (item.type === 'flashcard') {
            const reviewsArray = await database
              .get('flashcard_reviews')
              .query(Q.where('item_id', item.id))
              .fetch();
            const reviewRecord = reviewsArray.length > 0 ? reviewsArray[0] : null;

            const currentStability = (reviewRecord as any)?.stability || 0;
            const currentDifficulty = (reviewRecord as any)?.difficulty || 0;
            const currentReps = (reviewRecord as any)?.reps || 0;
            const currentLapses = (reviewRecord as any)?.lapses || 0;

            const { newStability, newDifficulty, nextReview } = calculateNextReview(
              status,
              currentStability,
              currentDifficulty,
              currentReps
            );

            const nextReviewTime = new Date(nextReview).getTime();

            if (reviewRecord) {
              await reviewRecord.update((r: any) => {
                r.difficulty = newDifficulty;
                r.stability = newStability;
                r.reps = currentReps + 1;
                r.lapses = status === 'errou' ? currentLapses + 1 : currentLapses;
                r.lastReview = Date.now();
                r.nextReview = nextReviewTime;
              });
            } else {
              await database.get('flashcard_reviews').create((r: any) => {
                r.itemId = item.id;
                r.difficulty = newDifficulty;
                r.stability = newStability;
                r.reps = 1;
                r.lapses = status === 'errou' ? 1 : 0;
                r.lastReview = Date.now();
                r.nextReview = nextReviewTime;
              });
            }

            await uRecord.update((u: any) => {
              u.totalFlashcardsReviewed = (u.totalFlashcardsReviewed || 0) + 1;
            });
          } else {
            const isCorrect = status === 'acertou';
            const qRecord = await database.get('questions').find(item.id).catch(() => null);
            if (qRecord) {
              const qElo = (qRecord as any).eloRating || 1000;
              const uElo = (uRecord as any).globalElo || 1000;
              const { newUserElo, newQuestionElo } = calculateElo(uElo, qElo, isCorrect);

              await qRecord.update((record: any) => {
                record.eloRating = newQuestionElo;
              });
              await uRecord.update((record: any) => {
                record.globalElo = newUserElo;
                record.totalQuestionsAnswered = (record.totalQuestionsAnswered || 0) + 1;
              });
              await database.get('question_attempts').create((a: any) => {
                a.itemId = item.id;
                a.isCorrect = isCorrect;
                a.timeSpentMs = timeSpentMs;
              });
            }
          }
        });
      } catch (err) {
        console.error('[NOB Audio Review] Erro ao salvar resultado:', err);
      }
    },
    []
  );

  // Ref para encadear funções da máquina de estados sem dependência circular
  const playItemAtRef = useRef<(idx: number) => void>(() => {});
  const startListeningForAnswerRef = useRef<() => void>(() => {});
  const startThinkingCountdownRef = useRef<(item: AudioQueueItem, token: number) => void>(() => {});
  const handleSpokenAnswerRef = useRef<(spoken: string) => Promise<void>>(async () => {});

  const speakWithToken = useCallback((text: string, nextPhase: AudioPhase) => {
    const token = runTokenRef.current;
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
    setErrorMsg(null);
    if (!speakerRef.current) return;
    speakerRef.current.speakText(text);
    // Token permanece vinculado ao turno atual
    void token;
  }, []);

  const advanceToNext = useCallback(() => {
    const nextIdx = indexRef.current + 1;
    if (nextIdx >= itemsRef.current.length) {
      void stopAudioNow();
      void releaseWakeLock();
      setPhase('finished');
      speakerRef.current?.speakText('Revisão auditiva concluída! Excelente treino.');
      return;
    }
    playItemAtRef.current(nextIdx);
  }, [releaseWakeLock, stopAudioNow]);

  const finishItemWithFeedback = useCallback(
    async (
      item: AudioQueueItem,
      status: 'acertou' | 'duvida' | 'errou' | null,
      spokenFeedback: string,
      recordInDb: boolean
    ) => {
      if (!mountedRef.current) return;
      if (status) {
        setStats((prev) => ({ ...prev, [status]: prev[status] + 1 }));
        if (recordInDb) {
          await persistReviewOutcome(item, status);
        }
      }
      setLastFeedback({ status: status || undefined, text: spokenFeedback });
      speakWithToken(spokenFeedback, 'speaking_feedback');
    },
    [persistReviewOutcome, speakWithToken]
  );

  const playItemAt = useCallback(
    (idx: number) => {
      const list = itemsRef.current;
      if (idx < 0 || idx >= list.length) return;

      runTokenRef.current += 1;
      clearTimers();
      void micRef.current?.stop();
      void speakerRef.current?.stop();
      void acquireWakeLock();

      indexRef.current = idx;
      setCurrentIndex(idx);
      setLastUserSpeech('');
      setLastFeedback(null);
      setPartialSpeech('');
      setErrorMsg(null);
      itemStartTimeRef.current = Date.now();

      const item = list[idx];
      const promptSpeech = buildSpokenPrompt(item, idx, list.length);
      speakWithToken(promptSpeech, 'reading_prompt');
    },
    [acquireWakeLock, clearTimers, speakWithToken]
  );

  const startThinkingCountdown = useCallback(
    (item: AudioQueueItem, expectedToken: number) => {
      clearTimers();
      let remaining = 5;
      setPauseCountdown(remaining);
      phaseRef.current = 'thinking_pause';
      setPhase('thinking_pause');

      countdownTimerRef.current = setInterval(() => {
        if (!mountedRef.current || runTokenRef.current !== expectedToken) {
          clearTimers();
          return;
        }
        remaining -= 1;
        setPauseCountdown(remaining);
        if (remaining <= 0) {
          clearTimers();
          const reveal = buildSpokenAnswerReveal(item);
          setLastFeedback({ text: reveal });
          speakWithToken(reveal, 'speaking_feedback');
        }
      }, 1000);
    },
    [clearTimers, speakWithToken]
  );

  const startListeningForAnswer = useCallback(() => {
    if (!mountedRef.current) return;
    setPartialSpeech('');
    setErrorMsg(null);
    phaseRef.current = 'listening_user';
    setPhase('listening_user');
    void micRef.current?.start();
  }, []);

  // Avalia a resposta falada no modo Interativo (comandos rápidos -> determinístico -> LLM)
  const handleSpokenAnswer = useCallback(
    async (rawSpoken: string) => {
      const spoken = rawSpoken.trim();
      if (!spoken || !mountedRef.current) return;

      const item = itemsRef.current[indexRef.current];
      if (!item) return;

      setLastUserSpeech(spoken);
      const norm = normalizeSearchKey(spoken);

      // 1. Comandos de controle rápido por voz
      if (/^(repete|repetir|le de novo|ler de novo|nao ouvi)$/.test(norm)) {
        playItemAt(indexRef.current);
        return;
      }
      if (/^(pula|pular|proxima|proximo|avancar|passar)$/.test(norm)) {
        setStats((prev) => ({ ...prev, pulou: prev.pulou + 1 }));
        advanceToNext();
        return;
      }
      if (/^(pausa|pausar|parar|espera)$/.test(norm)) {
        await stopAudioNow();
        setPhase('paused');
        return;
      }
      if (/^(sair|fechar|encerrar|terminar|tchau)$/.test(norm)) {
        handleSafeExit();
        return;
      }
      if (/^(acertei|acerto)$/.test(norm)) {
        await finishItemWithFeedback(item, 'acertou', 'Anotado como acerto.', true);
        return;
      }
      if (/^(errei|erro|nao sei|nao lembro|esqueci)$/.test(norm)) {
        const reveal = buildSpokenAnswerReveal(item);
        await finishItemWithFeedback(item, 'errou', `Sem problemas, vamos fixar agora. ${reveal}`, true);
        return;
      }
      if (/^(duvida|fiquei em duvida|mais ou menos)$/.test(norm)) {
        const reveal = buildSpokenAnswerReveal(item);
        await finishItemWithFeedback(item, 'duvida', `Marcado como dúvida. ${reveal}`, true);
        return;
      }

      // 2. Avaliação determinística instantânea (0 tokens) para Certo/Errado
      if (item.type === 'true_false' && norm.split(' ').length <= 5) {
        const saidTrue = /\b(certo|certa|verdadeiro|verdadeira|correto|correta)\b/.test(norm);
        const saidFalse = /\b(errado|errada|falso|falsa|incorreto|incorreta)\b/.test(norm);
        if (saidTrue !== saidFalse) {
          const chosen = saidTrue ? 'C' : 'E';
          const isHit = chosen === item.correctAnswer;
          const reveal = buildSpokenAnswerReveal(item);
          const prefix = isHit ? 'Na mosca, acertou!' : 'Quase, dessa vez foi diferente.';
          await finishItemWithFeedback(
            item,
            isHit ? 'acertou' : 'errou',
            `${prefix} ${reveal}`,
            true
          );
          return;
        }
      }

      // 3. Avaliação determinística instantânea (0 tokens) para Múltipla Escolha
      if (item.type === 'multiple_choice' && norm.split(' ').length <= 6) {
        const letterMatch = norm.match(
          /^(?:e\s+a\s+|eu\s+acho\s+(?:que\s+e\s+)?|marca\s+(?:a\s+)?)?(?:(?:letra|alternativa|opcao)\s+)?([a-e])$/
        );
        if (letterMatch) {
          const chosen = letterMatch[1].toUpperCase();
          const isHit = chosen === item.correctAnswer;
          const reveal = buildSpokenAnswerReveal(item);
          const prefix = isHit
            ? `Acertou, letra ${chosen}!`
            : `Você disse letra ${chosen}, mas o gabarito é outro.`;
          await finishItemWithFeedback(
            item,
            isHit ? 'acertou' : 'errou',
            `${prefix} ${reveal}`,
            true
          );
          return;
        }
      }

      // 4. Avaliação oral inteligente via NOB (Flashcards e respostas conceituais abertas)
      phaseRef.current = 'evaluating';
      setPhase('evaluating');

      try {
        const refAnswer =
          item.type === 'flashcard'
            ? `Frente: ${item.front}\nVerso oficial: ${item.back}`
            : `Enunciado: ${item.prompt}\nGabarito oficial: ${item.correctAnswer}\nComentário: ${item.explanation}`;

        const evalPrompt = `Você é o NOB avaliando uma resposta FALADA do aluno em uma revisão auditiva (modo fone de ouvido).
Compare a resposta do aluno com o gabarito oficial e devolva EXCLUSIVAMENTE um JSON válido:
{"status":"acertou|duvida|errou","feedback":"Feedback oral natural, direto e encorajador em no máximo 2 frases curtas (sem Markdown, sem LaTeX, pronto para fala)."}

Regras:
- "acertou": acertou o núcleo conceitual ou o gabarito.
- "duvida": acertou parcialmente ou faltou um detalhe importante (complete o detalhe no feedback).
- "errou": errou o conceito ou o gabarito (diga brevemente a resposta certa no feedback).

Referência oficial:
${refAnswer}

Resposta falada do aluno:
"${spoken}"`;

        const raw = await requestNobTextCompletion({
          prompt: evalPrompt,
          provider: config.provider || voicePrefs.provider,
          contextName: 'Revisão Auditiva NOB',
          temperature: 0.25,
          maxOutputTokens: 220,
        });

        const parsed = extractJsonObjectFromLlm(raw);
        const status: 'acertou' | 'duvida' | 'errou' =
          parsed?.status === 'acertou' || parsed?.status === 'duvida' || parsed?.status === 'errou'
            ? parsed.status
            : 'duvida';
        const feedback =
          typeof parsed?.feedback === 'string' && parsed.feedback.trim()
            ? parsed.feedback.trim()
            : buildSpokenAnswerReveal(item);

        await finishItemWithFeedback(item, status, feedback, true);
      } catch {
        // Fallback offline/erro de rede: revela a resposta oficial e segue o fluxo
        const reveal = buildSpokenAnswerReveal(item);
        await finishItemWithFeedback(
          item,
          'duvida',
          `Não consegui avaliar online agora, confira o gabarito. ${reveal}`,
          false
        );
      }
    },
    [advanceToNext, config.provider, finishItemWithFeedback, handleSafeExit, playItemAt, stopAudioNow, voicePrefs.provider]
  );

  playItemAtRef.current = playItemAt;
  startListeningForAnswerRef.current = startListeningForAnswer;
  startThinkingCountdownRef.current = startThinkingCountdown;
  handleSpokenAnswerRef.current = handleSpokenAnswer;

  // Inicializa adaptadores de TTS HD e Mic uma única vez
  useEffect(() => {
    mountedRef.current = true;

    const speaker = createNobSpeechSpeaker({
      onComplete: () => {
        if (!mountedRef.current) return;
        const currentPhase = phaseRef.current;
        const token = runTokenRef.current;
        const curItem = itemsRef.current[indexRef.current];

        if (currentPhase === 'reading_prompt' && curItem) {
          if (modeRef.current === 'podcast') {
            startThinkingCountdownRef.current(curItem, token);
          } else {
            autoAdvanceTimerRef.current = setTimeout(() => {
              if (mountedRef.current && runTokenRef.current === token) {
                startListeningForAnswerRef.current();
              }
            }, 350);
          }
        } else if (currentPhase === 'speaking_feedback') {
          autoAdvanceTimerRef.current = setTimeout(() => {
            if (mountedRef.current && runTokenRef.current === token) {
              advanceToNext();
            }
          }, 900);
        }
      },
    });

    const mic = createNobMicListener({
      onPartial: (p) => setPartialSpeech(p),
      onFinal: (spoken) => {
        setPartialSpeech('');
        if (!mountedRef.current || phaseRef.current !== 'listening_user') return;
        if (!spoken.trim()) {
          setPhase('paused');
          return;
        }
        void handleSpokenAnswerRef.current(spoken);
      },
      onError: (msg) => {
        if (!mountedRef.current) return;
        setErrorMsg(msg);
        setPhase('paused');
      },
    });

    speakerRef.current = speaker;
    micRef.current = mic;

    return () => {
      mountedRef.current = false;
      clearTimers();
      void mic.dispose();
      void speaker.stop();
      void releaseWakeLock();
    };
  }, [advanceToNext, clearTimers, releaseWakeLock]);

  // Carrega a fila de estudo conforme a fonte selecionada
  useEffect(() => {
    let cancelled = false;
    const loadQueue = async () => {
      await stopAudioNow();
      setPhase('loading');
      setErrorMsg(null);
      setStats({ acertou: 0, duvida: 0, errou: 0, pulou: 0 });
      setCurrentIndex(0);
      setLastFeedback(null);
      setLastUserSpeech('');

      const limit = Math.max(1, Math.min(Number(config.qty) || 15, 40));

      try {
        let records: any[] = [];

        if (source === 'due_flashcards') {
          const res = await getDueFlashcardsQueue({ limit });
          records = res.items;
        } else if (source === 'error_notebook') {
          const res = await getErrorNotebookQueue({ limit });
          records = res.items;
        } else if (source === 'folder' && config.context && config.context.type !== 'livre') {
          const ctx = config.context;
          const allowed = ['multiple_choice', 'true_false', 'flashcard'];
          if (ctx.type === 'notebook') {
            const links = await database
              .get('notebook_items')
              .query(Q.where('notebook_id', ctx.id))
              .fetch();
            const ids = links.map((l: any) => l.itemId || l._raw?.item_id).filter(Boolean);
            if (ids.length > 0) {
              records = await database
                .get('questions')
                .query(Q.where('id', Q.oneOf(ids)), Q.where('type', Q.oneOf(allowed)))
                .fetch();
            }
          } else if (ctx.type === 'topic') {
            records = await database
              .get('questions')
              .query(Q.where('topic_id', ctx.id), Q.where('type', Q.oneOf(allowed)))
              .fetch();
          } else if (ctx.type === 'discipline') {
            records = await database
              .get('questions')
              .query(Q.where('discipline_id', ctx.id), Q.where('type', Q.oneOf(allowed)))
              .fetch();
          } else if (ctx.type === 'track') {
            const discs = await database
              .get('disciplines')
              .query(Q.where('track_id', ctx.id))
              .fetch();
            const dIds = discs.map((d: any) => d.id);
            if (dIds.length > 0) {
              records = await database
                .get('questions')
                .query(Q.where('discipline_id', Q.oneOf(dIds)), Q.where('type', Q.oneOf(allowed)))
                .fetch();
            }
          }
          records = [...records].sort(() => Math.random() - 0.5).slice(0, limit);
        } else {
          // mixed_due: combina FSRS vencidos + Caderno de Erros
          const half = Math.max(5, Math.ceil(limit / 2));
          const [dueRes, errRes] = await Promise.all([
            getDueFlashcardsQueue({ limit: half }),
            getErrorNotebookQueue({ limit: half }),
          ]);
          const seen = new Set<string>();
          for (const rec of [...dueRes.items, ...errRes.items]) {
            if (!seen.has(rec.id)) {
              seen.add(rec.id);
              records.push(rec);
            }
          }
          records = records.slice(0, limit);
        }

        if (cancelled) return;
        const mapped = records.map(mapRecordToAudioItem);
        setItems(mapped);
        itemsRef.current = mapped;
        setPhase(mapped.length > 0 ? 'ready' : 'empty');
      } catch (err: any) {
        if (cancelled) return;
        setErrorMsg(err?.message || 'Erro ao carregar itens para revisão auditiva.');
        setPhase('empty');
      }
    };

    void loadQueue();
    return () => {
      cancelled = true;
    };
  }, [source, config.context, config.qty, stopAudioNow]);

  const handlePrimaryOrbAction = async () => {
    unlockNobAudioPlayback();
    if (items.length === 0) return;

    if (phase === 'ready') {
      playItemAt(0);
      return;
    }
    if (phase === 'paused') {
      playItemAt(currentIndex);
      return;
    }
    if (phase === 'listening_user') {
      await micRef.current?.stop();
      return;
    }
    if (phase === 'reading_prompt' || phase === 'thinking_pause' || phase === 'speaking_feedback') {
      await stopAudioNow();
      setPhase('paused');
      return;
    }
    if (phase === 'finished') {
      setStats({ acertou: 0, duvida: 0, errou: 0, pulou: 0 });
      playItemAt(0);
    }
  };

  const handleCycleSpeed = () => {
    const curIdx = SPEED_STEPS.findIndex((s) => Math.abs(s - voicePrefs.speechRate) < 0.04);
    const nextRate = SPEED_STEPS[(curIdx + 1) % SPEED_STEPS.length];
    const updated = saveNobVoicePreferences({ speechRate: nextRate });
    setVoicePrefs(updated);
    speakerRef.current?.updatePreferences(updated);
  };

  const handleManualRate = async (status: 'acertou' | 'duvida' | 'errou') => {
    const item = items[currentIndex];
    if (!item) return;
    await stopAudioNow();
    const label =
      status === 'acertou'
        ? 'Acerto registrado.'
        : status === 'duvida'
        ? 'Marcado como dúvida.'
        : 'Marcado para reforço.';
    await finishItemWithFeedback(item, status, label, true);
  };

  const currentItem = items[currentIndex] || null;
  const progressPct = items.length > 0 ? Math.round(((currentIndex + 1) / items.length) * 100) : 0;

  // Integração com Fone Bluetooth e Tela Bloqueada (MediaSession API)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const registerHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignora ações não suportadas em WebViews específicas
      }
    };

    registerHandler('play', () => {
      unlockNobAudioPlayback();
      const curPhase = phaseRef.current;
      if (curPhase === 'ready' || curPhase === 'finished') {
        playItemAtRef.current(0);
      } else if (curPhase === 'paused') {
        playItemAtRef.current(indexRef.current);
      }
    });

    registerHandler('pause', () => {
      void stopAudioNow().then(() => {
        if (mountedRef.current) setPhase('paused');
      });
    });

    registerHandler('stop', () => {
      handleSafeExit();
    });

    registerHandler('nexttrack', () => {
      if (itemsRef.current.length === 0) return;
      setStats((prev) => ({ ...prev, pulou: prev.pulou + 1 }));
      advanceToNext();
    });

    registerHandler('previoustrack', () => {
      if (itemsRef.current.length === 0) return;
      const target = indexRef.current > 0 ? indexRef.current - 1 : 0;
      playItemAtRef.current(target);
    });

    registerHandler('seekbackward', () => {
      if (itemsRef.current.length === 0) return;
      playItemAtRef.current(indexRef.current);
    });

    return () => {
      const actions: MediaSessionAction[] = [
        'play',
        'pause',
        'stop',
        'nexttrack',
        'previoustrack',
        'seekbackward',
      ];
      actions.forEach((act) => registerHandler(act, null));
      try {
        ms.playbackState = 'none';
      } catch {}
    };
  }, [advanceToNext, handleSafeExit, stopAudioNow]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const kindLabel = !currentItem
      ? 'Revisão Auditiva NOB'
      : currentItem.type === 'flashcard'
      ? 'Flashcard'
      : currentItem.type === 'true_false'
      ? 'Certo / Errado'
      : 'Múltipla Escolha';

    const title =
      items.length > 0 && phase !== 'finished'
        ? `${kindLabel} · Item ${currentIndex + 1}/${items.length}`
        : 'Revisão Auditiva NOB';

    const album =
      source === 'folder' && config.context?.name
        ? config.context.name
        : SOURCE_LABELS[source];

    const assetPrefix =
      (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_BASE_PATH) || '';

    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title,
          artist: mode === 'podcast' ? 'NOB · Modo Podcast' : 'NOB · Prova Oral',
          album,
          artwork: [
            { src: `${assetPrefix}/logo.png`, sizes: '512x512', type: 'image/png' },
          ],
        });
      }

      if (
        phase === 'reading_prompt' ||
        phase === 'speaking_feedback' ||
        phase === 'thinking_pause' ||
        phase === 'listening_user' ||
        phase === 'evaluating'
      ) {
        ms.playbackState = 'playing';
      } else if (phase === 'paused' || phase === 'ready') {
        ms.playbackState = 'paused';
      } else {
        ms.playbackState = 'none';
      }
    } catch {}
  }, [currentItem, currentIndex, items.length, phase, source, mode, config.context?.name]);

  const phaseTitle =
    phase === 'loading'
      ? 'Preparando trilha auditiva...'
      : phase === 'empty'
      ? 'Nenhum item pendente'
      : phase === 'ready'
      ? `${items.length} ${items.length === 1 ? 'item pronto' : 'itens prontos'}`
      : phase === 'reading_prompt'
      ? 'Lendo item...'
      : phase === 'listening_user'
      ? 'Sua vez — fale sua resposta'
      : phase === 'thinking_pause'
      ? `Pense na resposta (${pauseCountdown}s)...`
      : phase === 'evaluating'
      ? 'Avaliando sua resposta...'
      : phase === 'speaking_feedback'
      ? 'Feedback do NOB'
      : phase === 'paused'
      ? 'Sessão pausada'
      : 'Revisão concluída!';

  const hasFolderContext = Boolean(config.context && config.context.type !== 'livre');

  return (
    <div className="rk-cast-modal fixed inset-0 z-[999999] flex flex-col h-[100dvh] w-screen bg-fundo text-texto font-sans overflow-hidden animate-in fade-in duration-200">
      {/* CABEÇALHO */}
      <header className="rk-page-header px-4 py-3.5 md:px-8 md:py-4 border-b border-borda bg-superficie/90 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`rk-gm-header-icon rk-cast-hdr-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isLight ? 'bg-sky-100 text-sky-600' : 'bg-[#00a8e1]/15 text-[#00a8e1]'
            }`}
          >
            <Headphones size={19} />
          </div>
          <div className="min-w-0">
            <h2 className="rk-gm-header-title text-sm md:text-base font-black text-texto leading-tight truncate">
              Revisão Auditiva NOB
            </h2>
            <p className="rk-gm-header-sub text-[11px] text-opaco font-semibold truncate">
              {source === 'folder' && config.context?.name
                ? config.context.name
                : SOURCE_LABELS[source]}
              {items.length > 0 && phase !== 'finished' ? ` · ${currentIndex + 1}/${items.length}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCycleSpeed}
            title="Alterar velocidade da voz"
            className="rk-cast-hdr-btn px-2.5 h-8 rounded-xl text-xs font-black text-texto transition-all cursor-pointer tabular-nums"
          >
            {voicePrefs.speechRate.toFixed(2)}x
          </button>

          <button
            type="button"
            data-active={showText ? 'true' : 'false'}
            onClick={() => setShowText((prev) => !prev)}
            title={showText ? 'Ocultar texto (modo sem tela)' : 'Mostrar texto do item'}
            className="rk-cast-hdr-btn w-8 h-8 rounded-xl flex items-center justify-center text-texto transition-all cursor-pointer"
          >
            {showText ? <Eye size={15} /> : <EyeOff size={15} />}
          </button>

          <button
            type="button"
            onClick={handleSafeExit}
            aria-label="Fechar Revisão Auditiva"
            className="rk-cast-hdr-btn w-8 h-8 rounded-xl flex items-center justify-center text-texto transition-all cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      {/* BARRA DE PROGRESSO */}
      <div className="rk-cast-progress-track h-1 w-full bg-superficie shrink-0">
        <div
          className={`rk-cast-progress-fill h-full transition-all duration-500 ${isLight ? 'bg-sky-600' : 'bg-[#00a8e1]'}`}
          style={{ width: `${phase === 'finished' ? 100 : progressPct}%` }}
        />
      </div>

      {/* SELETORES RÁPIDOS (FONTE + RITMO) */}
      <div className="rk-cast-subbar px-4 py-2.5 border-b border-borda/60 bg-superficie/40 flex flex-wrap items-center justify-center gap-2 shrink-0">
        <div className="rk-cast-seg-wrap flex items-center p-0.5 rounded-xl bg-fundo border border-borda gap-0.5">
          <button
            type="button"
            data-active={mode === 'interactive' ? 'true' : 'false'}
            data-mode="interactive"
            onClick={() => setMode('interactive')}
            className={`rk-cast-seg-btn px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              mode === 'interactive'
                ? isLight
                  ? 'bg-sky-600 text-white'
                  : 'bg-[#00a8e1] text-white'
                : 'text-opaco hover:text-texto'
            }`}
          >
            <Mic size={12} /> Interativo
          </button>
          <button
            type="button"
            data-active={mode === 'podcast' ? 'true' : 'false'}
            data-mode="podcast"
            onClick={() => setMode('podcast')}
            className={`rk-cast-seg-btn px-3 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              mode === 'podcast'
                ? 'bg-purple-600 text-white'
                : 'text-opaco hover:text-texto'
            }`}
          >
            <Radio size={12} /> Podcast (Só Ouvir)
          </button>
        </div>

        <select
          value={source}
          onChange={(e) => setSource(e.target.value as AudioReviewSource)}
          className="rk-cast-select bg-fundo border border-borda rounded-xl px-3 py-1.5 text-[11px] font-bold text-texto focus:outline-none cursor-pointer"
        >
          <option value="mixed_due" className="bg-superficie text-texto">
            Mix Auditivo (FSRS + Erros)
          </option>
          <option value="due_flashcards" className="bg-superficie text-texto">
            Revisão Espaçada (FSRS)
          </option>
          <option value="error_notebook" className="bg-superficie text-texto">
            Caderno de Erros
          </option>
          {hasFolderContext && (
            <option value="folder" className="bg-superficie text-texto">
              Pasta Atual: {config.context?.name}
            </option>
          )}
        </select>
      </div>

      {/* PALCO CENTRAL */}
      <main className="rk-page rk-cast-stage rk-gm-scroll flex-1 overflow-y-auto flex flex-col items-center justify-center px-5 py-6 gap-6">
        {phase === 'loading' ? (
          <div className="rk-cast-loading flex flex-col items-center gap-3 text-opaco">
            <Loader2 size={40} className="rk-cast-spinner animate-spin text-[#00a8e1]" />
            <p className="rk-cast-status-title text-sm font-bold">Montando fila de áudio...</p>
          </div>
        ) : phase === 'empty' ? (
          <div className="rk-cast-empty-card max-w-sm w-full text-center flex flex-col items-center gap-3 p-6 rounded-3xl">
            <div className="rk-cast-empty-icon w-16 h-16 rounded-2xl bg-superficie border border-borda flex items-center justify-center text-opaco">
              <AlertCircle size={30} />
            </div>
            <h3 className="text-lg font-black text-texto">Nada pendente nesta fonte</h3>
            <p className="text-xs text-opaco leading-relaxed">
              {errorMsg ||
                'Não encontrei flashcards vencidos ou questões erradas nesta seleção. Troque a fonte no topo para ouvir outra pasta.'}
            </p>
          </div>
        ) : phase === 'finished' ? (
          <div className="rk-card rk-res-card w-full max-w-md rounded-3xl border border-borda bg-superficie p-6 text-center flex flex-col gap-5 shadow-xl animate-in zoom-in-95">
            <div className="flex flex-col items-center gap-2">
              <div className="rk-res-section-icon w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <Sparkles size={28} />
              </div>
              <h3 className="text-xl font-black text-texto">Treino Auditivo Concluído!</h3>
              <p className="text-xs text-opaco">
                {items.length} {items.length === 1 ? 'item revisado' : 'itens revisados'} em modo{' '}
                {mode === 'interactive' ? 'Interativo (FSRS/ELO atualizado)' : 'Podcast'}.
              </p>
            </div>

            {mode === 'interactive' && (
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rk-res-kpi p-3 rounded-2xl bg-fundo border border-borda flex flex-col items-center">
                  <CheckCircle2 size={18} className="text-emerald-500 mb-1" />
                  <span className="text-xl font-black text-emerald-500 tabular-nums">{stats.acertou}</span>
                  <span className="text-[10px] font-bold uppercase text-opaco">Acertos</span>
                </div>
                <div className="rk-res-kpi p-3 rounded-2xl bg-fundo border border-borda flex flex-col items-center">
                  <HelpCircle size={18} className="text-amber-500 mb-1" />
                  <span className="text-xl font-black text-amber-500 tabular-nums">{stats.duvida}</span>
                  <span className="text-[10px] font-bold uppercase text-opaco">Dúvidas</span>
                </div>
                <div className="rk-res-kpi p-3 rounded-2xl bg-fundo border border-borda flex flex-col items-center">
                  <XCircle size={18} className="text-red-500 mb-1" />
                  <span className="text-xl font-black text-red-500 tabular-nums">{stats.errou}</span>
                  <span className="text-[10px] font-bold uppercase text-opaco">Erros</span>
                </div>
              </div>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => void handlePrimaryOrbAction()}
                className="rk-res-btn-sec flex-1 py-3 rounded-xl border border-borda bg-fundo text-xs font-bold text-texto hover:bg-hover transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RotateCcw size={14} /> Ouvir Novamente
              </button>
              <button
                type="button"
                onClick={handleSafeExit}
                className={`rk-res-btn-primary flex-1 py-3 rounded-xl text-xs font-black text-white transition-all cursor-pointer ${
                  isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'
                }`}
              >
                Concluir
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-lg flex flex-col items-center gap-5 text-center">
            {/* TAG DO TIPO DE ITEM */}
            {currentItem && (
              <span
                data-kind={currentItem.type === 'flashcard' ? 'flashcard' : 'question'}
                className={`rk-cast-kind-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border ${
                  currentItem.type === 'flashcard'
                    ? 'bg-orange-500/10 text-orange-400 border-orange-500/30'
                    : 'bg-[#00a8e1]/10 text-[#00a8e1] border-[#00a8e1]/30'
                }`}
              >
                {currentItem.type === 'flashcard' ? <Zap size={12} /> : <Target size={12} />}
                {currentItem.type === 'flashcard'
                  ? 'Flashcard'
                  : currentItem.type === 'true_false'
                  ? 'Certo / Errado'
                  : 'Múltipla Escolha'}
              </span>
            )}

            {/* ORBE GIGANTE DE ÁUDIO */}
            <button
              type="button"
              data-phase={phase}
              onClick={() => void handlePrimaryOrbAction()}
              className={`rk-vt-orb rk-cast-orb relative w-32 h-32 md:w-36 md:h-36 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-2xl active:scale-95 ${
                phase === 'listening_user'
                  ? 'bg-red-500 text-white shadow-[0_0_45px_rgba(239,68,68,0.5)]'
                  : phase === 'reading_prompt' || phase === 'speaking_feedback'
                  ? 'bg-emerald-500 text-white shadow-[0_0_45px_rgba(16,185,129,0.45)]'
                  : phase === 'evaluating'
                  ? 'bg-purple-600 text-white shadow-[0_0_40px_rgba(147,51,234,0.45)]'
                  : phase === 'thinking_pause'
                  ? 'bg-amber-500 text-slate-950 shadow-[0_0_35px_rgba(245,158,11,0.4)]'
                  : isLight
                  ? 'bg-sky-600 text-white shadow-[0_0_35px_rgba(2,132,199,0.35)] hover:scale-105'
                  : 'bg-[#00a8e1] text-white shadow-[0_0_35px_rgba(0,168,225,0.4)] hover:scale-105'
              }`}
              aria-label={phaseTitle}
            >
              {phase === 'listening_user' && (
                <span className="rk-vt-orb-ring absolute inset-0 rounded-full pointer-events-none" />
              )}

              {phase === 'evaluating' ? (
                <Loader2 size={44} className="animate-spin" />
              ) : phase === 'listening_user' ? (
                <Mic size={46} className="animate-pulse" />
              ) : phase === 'thinking_pause' ? (
                <span className="text-4xl font-black tabular-nums">{pauseCountdown}</span>
              ) : phase === 'reading_prompt' || phase === 'speaking_feedback' ? (
                <Volume2 size={46} className="animate-pulse" />
              ) : (
                <Play size={48} className="fill-current ml-1.5" />
              )}
            </button>

            {/* STATUS + TRANSCRIÇÃO AO VIVO */}
            <div className="flex flex-col items-center gap-1.5 max-w-md">
              <h3 className="rk-cast-status-title text-lg md:text-xl font-black text-texto">{phaseTitle}</h3>
              <p className="rk-cast-status-sub text-xs text-opaco leading-relaxed min-h-[2rem]">
                {errorMsg
                  ? errorMsg
                  : partialSpeech
                  ? `"${partialSpeech}"`
                  : lastFeedback
                  ? lastFeedback.text
                  : lastUserSpeech
                  ? `Você disse: "${lastUserSpeech}"`
                  : phase === 'ready'
                  ? 'Toque no Orbe para iniciar. Você pode bloquear o olhar e estudar só pelo áudio.'
                  : mode === 'interactive'
                  ? 'Diga sua resposta ou comande: "repetir", "pular", "pausar" ou "encerrar".'
                  : 'Modo Podcast ativo — toque no Orbe a qualquer momento para pausar.'}
              </p>
            </div>

            {/* CARTÃO DE TEXTO OPCIONAL (Oculto por padrão para foco auditivo) */}
            {showText && currentItem && (
              <div className="rk-card w-full rounded-2xl border border-borda bg-superficie p-4 text-left text-xs md:text-sm leading-relaxed max-h-[24vh] overflow-y-auto rk-gm-scroll animate-in fade-in">
                <p className="font-bold text-texto">
                  {currentItem.type === 'flashcard' ? currentItem.front : currentItem.prompt}
                </p>
                {currentItem.type === 'multiple_choice' && currentItem.options.length > 0 && (
                  <ul className="mt-2.5 space-y-1 text-opaco text-xs">
                    {currentItem.options.map((o) => (
                      <li key={o.id}>
                        <strong className="text-texto">{o.id})</strong> {o.text}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* CONTROLES INFERIORES DE TRANSPORTE E AUTOAVALIAÇÃO RÁPIDA */}
      {items.length > 0 && phase !== 'loading' && phase !== 'empty' && phase !== 'finished' && (
        <footer className="rk-cast-footer px-4 py-4 border-t border-borda bg-superficie/90 backdrop-blur-xl flex flex-col items-center gap-3 shrink-0 pb-safe">
          {mode === 'interactive' && phase !== 'ready' && (
            <div className="flex items-center justify-center gap-2 w-full max-w-md">
              <button
                type="button"
                data-rate="errou"
                onClick={() => void handleManualRate('errou')}
                className="rk-cast-rate-btn flex-1 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-bold hover:bg-red-500/20 transition-all cursor-pointer"
              >
                Errei
              </button>
              <button
                type="button"
                data-rate="duvida"
                onClick={() => void handleManualRate('duvida')}
                className="rk-cast-rate-btn flex-1 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400 text-xs font-bold hover:bg-amber-500/20 transition-all cursor-pointer"
              >
                Dúvida
              </button>
              <button
                type="button"
                data-rate="acertou"
                onClick={() => void handleManualRate('acertou')}
                className="rk-cast-rate-btn flex-1 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-xs font-bold hover:bg-emerald-500/20 transition-all cursor-pointer"
              >
                Acertei
              </button>
            </div>
          )}

          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => playItemAt(currentIndex - 1)}
              title="Item anterior"
              className="rk-cast-transport-btn w-11 h-11 rounded-full bg-fundo border border-borda text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer disabled:opacity-35"
            >
              <SkipBack size={18} />
            </button>

            <button
              type="button"
              onClick={() => playItemAt(currentIndex)}
              title="Repetir leitura"
              className="rk-cast-transport-btn w-11 h-11 rounded-full bg-fundo border border-borda text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer"
            >
              <RotateCcw size={17} />
            </button>

            <button
              type="button"
              onClick={() => void handlePrimaryOrbAction()}
              title={phase === 'paused' || phase === 'ready' ? 'Iniciar / Continuar' : 'Pausar'}
              className={`rk-cast-play-btn w-12 h-12 rounded-full text-white flex items-center justify-center shadow-md transition-all cursor-pointer ${
                isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'
              }`}
            >
              {phase === 'paused' || phase === 'ready' ? (
                <Play size={20} className="fill-current ml-0.5" />
              ) : (
                <Pause size={20} />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setStats((prev) => ({ ...prev, pulou: prev.pulou + 1 }));
                advanceToNext();
              }}
              title="Pular para o próximo"
              className="rk-cast-transport-btn w-11 h-11 rounded-full bg-fundo border border-borda text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer"
            >
              <SkipForward size={18} />
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}