let lastMicClosedAt = 0;
let lastBluetoothWarmupAt = 0;

function isNativeAndroidPlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (!cap) return false;
  try {
    return typeof cap.isNativePlatform === 'function' ? cap.isNativePlatform() : Boolean(cap.isNative);
  } catch {
    return false;
  }
}

function getNobAudioPlugin(): any | null {
  if (!isNativeAndroidPlatform()) return null;
  const cap = (window as any).Capacitor;
  return cap?.Plugins?.NobAudio || null;
}

export function markNativeMicClosed(): void {
  lastMicClosedAt = Date.now();
}

export async function resetNativeAudioRoute(): Promise<void> {
  const plugin = getNobAudioPlugin();
  if (!plugin || typeof plugin.resetAudioRoute !== 'function') return;
  try {
    await plugin.resetAudioRoute();
  } catch {}
}

export async function prepareNativeVoiceAudio(): Promise<void> {
  const plugin = getNobAudioPlugin();
  if (!plugin || typeof plugin.prepareVoiceAudio !== 'function') return;
  try {
    await plugin.prepareVoiceAudio();
  } catch {}
}

export async function requestNativeMediaFocus(): Promise<void> {
  const plugin = getNobAudioPlugin();
  if (!plugin || typeof plugin.requestMediaFocus !== 'function') return;
  try {
    await plugin.requestMediaFocus();
  } catch {}
}

export async function abandonNativeAudioFocus(): Promise<void> {
  const plugin = getNobAudioPlugin();
  if (!plugin || typeof plugin.abandonAudioFocus !== 'function') return;
  try {
    await plugin.abandonAudioFocus();
  } catch {}
}

export async function startNativeBackgroundSession(
  title = 'NOB Voz ativo',
  subtitle = 'Treino em andamento • Controle pelo fone Bluetooth'
): Promise<void> {
  const plugin = getNobAudioPlugin();
  if (!plugin || typeof plugin.startBackgroundSession !== 'function') return;
  try {
    await plugin.startBackgroundSession({ title, subtitle });
  } catch {}
}

export async function stopNativeBackgroundSession(): Promise<void> {
  const plugin = getNobAudioPlugin();
  if (!plugin || typeof plugin.stopBackgroundSession !== 'function') return;
  try {
    await plugin.stopBackgroundSession();
  } catch {}
}

/**
 * Após fechar o microfone no Android com fone Bluetooth (perfil HFP/SCO),
 * o fone leva ~0,7s a 1,1s para chavear de volta para A2DP (mídia).
 * Esta espera evita que os primeiros segundos da fala toquem no mudo.
 */
export async function waitForBluetoothPlaybackReady(
  minDelayMs = 850,
  signal?: AbortSignal
): Promise<void> {
  if (!isNativeAndroidPlatform() || lastMicClosedAt === 0) return;

  const elapsed = Date.now() - lastMicClosedAt;
  const remaining = minDelayMs - elapsed;
  if (remaining <= 0) return;

  await new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, remaining);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Emite um curto silêncio de ~240ms para acordar o codec A2DP do fone Bluetooth
 * antes da 1ª sílaba da frase quando houve troca recente de canal.
 */
export async function warmUpBluetoothAudioChannel(signal?: AbortSignal): Promise<void> {
  if (typeof window === 'undefined' || !isNativeAndroidPlatform()) return;
  if (signal?.aborted) return;

  const now = Date.now();
  // Só aquece se o mic fechou recentemente ou ficou mais de 6s sem áudio
  if (now - lastBluetoothWarmupAt < 3500 && now - lastMicClosedAt > 4000) return;
  lastBluetoothWarmupAt = now;

  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    const sampleRate = ctx.sampleRate || 24000;
    const frameCount = Math.round(sampleRate * 0.24);
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    await new Promise<void>((resolve) => {
      const done = () => {
        try {
          void ctx.close();
        } catch {}
        resolve();
      };
      const safety = setTimeout(done, 320);
      src.onended = () => {
        clearTimeout(safety);
        done();
      };
      try {
        src.start();
      } catch {
        clearTimeout(safety);
        done();
      }
    });
  } catch {}
}