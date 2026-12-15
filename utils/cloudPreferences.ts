import { supabase } from '../lib/supabase';

export type PreferenceDomain =
  | 'systemTheme'
  | 'playerSkin'
  | 'mapBgFollowTheme'
  | 'reading'
  | 'pinnedTrackId'
  | 'nobVoice'
  | 'nobProfile'
  | 'nobProvider';

interface DomainEnvelope<T = any> {
  updatedAt: number;
  data: T;
}

interface CloudPreferencesPayload {
  version: number;
  domains: Partial<Record<PreferenceDomain, DomainEnvelope>>;
}

interface LocalPrefsMeta {
  updatedAt: Partial<Record<PreferenceDomain, number>>;
  dirty: boolean;
}

const PROFILE_ROW_ID = 'default_profile';
const META_STORAGE_KEY = 'reino_cloud_prefs_meta_v1';
const DEBOUNCE_MS = 1200;

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let isSyncingPrefs = false;
let isApplyingFromCloud = false;
let onlineListenerAttached = false;

function readMeta(): LocalPrefsMeta {
  if (typeof window === 'undefined') return { updatedAt: {}, dirty: false };
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return { updatedAt: {}, dirty: false };
    const parsed = JSON.parse(raw);
    return {
      updatedAt: parsed?.updatedAt || {},
      dirty: Boolean(parsed?.dirty),
    };
  } catch {
    return { updatedAt: {}, dirty: false };
  }
}

function writeMeta(meta: LocalPrefsMeta) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {}
}

function readLocalDomainValue(domain: PreferenceDomain): any {
  if (typeof window === 'undefined') return undefined;
  try {
    switch (domain) {
      case 'systemTheme':
        return localStorage.getItem('reino_system_theme_v1') || localStorage.getItem('reino_theme') || undefined;
      case 'playerSkin': {
        const raw = localStorage.getItem('reino_player_skin_v1');
        return raw ? JSON.parse(raw) : undefined;
      }
      case 'mapBgFollowTheme': {
        const raw = localStorage.getItem('reino_map_bg_follow_theme_v1');
        return raw === null ? undefined : raw === 'true';
      }
      case 'reading': {
        const raw = localStorage.getItem('reino_reading_prefs_v1');
        return raw ? JSON.parse(raw) : undefined;
      }
      case 'pinnedTrackId': {
        const raw = localStorage.getItem('reino_pinned_track_id');
        return raw === null ? null : raw;
      }
      case 'nobVoice': {
        const raw = localStorage.getItem('reino_nob_voice_prefs_v1');
        return raw ? JSON.parse(raw) : undefined;
      }
      case 'nobProfile': {
        const raw = localStorage.getItem('nob_learning_profile');
        return raw === null ? undefined : raw;
      }
      case 'nobProvider': {
        const raw = localStorage.getItem('reino_nob_provider_v1');
        return raw === null ? undefined : raw;
      }
    }
  } catch {
    return undefined;
  }
}

async function applyRemoteDomain(domain: PreferenceDomain, data: any) {
  if (typeof window === 'undefined' || data === undefined) return;

  isApplyingFromCloud = true;
  try {
    if (domain === 'systemTheme' && typeof data === 'string') {
      const { applySystemTheme } = await import('./systemThemes');
      const meta = applySystemTheme(data as any);
      localStorage.setItem('reino_system_theme_v1', meta.id);
      localStorage.setItem('reino_theme', meta.basePolarity);
      window.dispatchEvent(
        new CustomEvent('reino_system_theme_updated', {
          detail: { systemTheme: meta.id, basePolarity: meta.basePolarity },
        })
      );
    } else if (domain === 'playerSkin' && data && typeof data === 'object') {
      const { applyPlayerSkinPreferences, DEFAULT_PLAYER_SKIN_PREFS } = await import('./playerSkins');
      const merged = { ...DEFAULT_PLAYER_SKIN_PREFS, ...data };
      localStorage.setItem('reino_player_skin_v1', JSON.stringify(merged));
      applyPlayerSkinPreferences(merged);
      window.dispatchEvent(new CustomEvent('reino_player_skin_updated', { detail: merged }));
    } else if (domain === 'mapBgFollowTheme' && typeof data === 'boolean') {
      localStorage.setItem('reino_map_bg_follow_theme_v1', data ? 'true' : 'false');
      window.dispatchEvent(new CustomEvent('reino_map_bg_follow_updated', { detail: data }));
    } else if (domain === 'reading' && data && typeof data === 'object') {
      const { applyReadingPreferences, DEFAULT_READING_PREFS } = await import('./readingPreferences');
      const merged = { ...DEFAULT_READING_PREFS, ...data };
      localStorage.setItem('reino_reading_prefs_v1', JSON.stringify(merged));
      applyReadingPreferences(merged);
      window.dispatchEvent(new CustomEvent('reino_reading_prefs_updated', { detail: merged }));
    } else if (domain === 'pinnedTrackId') {
      if (typeof data === 'string' && data.trim()) {
        localStorage.setItem('reino_pinned_track_id', data);
      } else {
        localStorage.removeItem('reino_pinned_track_id');
      }
      window.dispatchEvent(new CustomEvent('reino_pinned_track_updated', { detail: data || null }));
    } else if (domain === 'nobVoice' && data && typeof data === 'object') {
      const { DEFAULT_NOB_VOICE_PREFS, NOB_VOICE_PREFS_STORAGE_KEY } = await import('./nobVoiceEngine');
      const merged = { ...DEFAULT_NOB_VOICE_PREFS, ...data };
      localStorage.setItem(NOB_VOICE_PREFS_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('reino_nob_voice_prefs_updated', { detail: merged }));
    } else if (domain === 'nobProfile' && typeof data === 'string') {
      localStorage.setItem('nob_learning_profile', data);
      window.dispatchEvent(new CustomEvent('reino_nob_profile_updated', { detail: data }));
    } else if (
      domain === 'nobProvider' &&
      typeof data === 'string' &&
      ['gemini', 'gemini_lite', 'openai', 'groq'].includes(data)
    ) {
      localStorage.setItem('reino_nob_provider_v1', data);
      window.dispatchEvent(new CustomEvent('reino_nob_provider_updated', { detail: data }));
    }
  } finally {
    isApplyingFromCloud = false;
  }
}

function ensureOnlineFlushListener() {
  if (typeof window === 'undefined' || onlineListenerAttached) return;
  onlineListenerAttached = true;
  window.addEventListener('online', () => {
    const meta = readMeta();
    if (meta.dirty) {
      syncCloudPreferences().catch(() => {});
    }
  });
}

/**
 * Chamado sempre que o usuário altera uma preferência localmente.
 * Grava timestamp do domínio e agenda envio único (debounced) para o Supabase.
 */
export function markPreferenceDirty(domain: PreferenceDomain) {
  if (typeof window === 'undefined' || isApplyingFromCloud) return;

  ensureOnlineFlushListener();

  const meta = readMeta();
  meta.updatedAt[domain] = Date.now();
  meta.dirty = true;
  writeMeta(meta);

  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    syncCloudPreferences().catch(() => {});
  }, DEBOUNCE_MS);
}

const ALL_DOMAINS: PreferenceDomain[] = [
  'systemTheme',
  'playerSkin',
  'mapBgFollowTheme',
  'reading',
  'pinnedTrackId',
  'nobVoice',
  'nobProfile',
  'nobProvider',
];

/**
 * Sincronização bidirecional inteligente (Merge por Domínio):
 * - Reinstalação / aparelho novo: baixa 100% da nuvem e aplica ao vivo.
 * - Edições em aparelhos diferentes: mantém a alteração mais recente de cada domínio.
 * - Offline: preserva flag `dirty` e envia assim que a conexão voltar.
 */
export async function syncCloudPreferences(options?: {
  forcePull?: boolean;
  forcePush?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined' || isSyncingPrefs) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  ensureOnlineFlushListener();
  isSyncingPrefs = true;

  try {
    const meta = readMeta();
    const isVirginLocal = Object.keys(meta.updatedAt).length === 0;

    // 1. Busca o envelope atual na nuvem
    const { data: row, error: fetchError } = await supabase
      .from('user_preferences')
      .select('payload, updated_at')
      .eq('id', PROFILE_ROW_ID)
      .maybeSingle();

    if (fetchError) {
      console.warn('[PREFS SYNC] Falha ao ler nuvem:', fetchError.message);
      return;
    }

    const remotePayload: CloudPreferencesPayload =
      row?.payload && typeof row.payload === 'object'
        ? (row.payload as CloudPreferencesPayload)
        : { version: 1, domains: {} };

    const remoteDomains = remotePayload.domains || {};
    const mergedDomains: Partial<Record<PreferenceDomain, DomainEnvelope>> = {};
    let needsPush = Boolean(options?.forcePush || meta.dirty);

    // 2. Reconciliação domínio a domínio
    for (const domain of ALL_DOMAINS) {
      const localVal = readLocalDomainValue(domain);
      const localTs = meta.updatedAt[domain] || (localVal !== undefined && !isVirginLocal ? 1 : 0);
      const remoteEntry = remoteDomains[domain];
      const remoteTs = remoteEntry?.updatedAt || 0;

      if (options?.forcePush && localVal !== undefined) {
        const ts = Math.max(localTs, remoteTs + 1, Date.now());
        mergedDomains[domain] = { updatedAt: ts, data: localVal };
        meta.updatedAt[domain] = ts;
        needsPush = true;
        continue;
      }

      if (options?.forcePull && remoteEntry !== undefined) {
        mergedDomains[domain] = remoteEntry;
        meta.updatedAt[domain] = remoteEntry.updatedAt;
        await applyRemoteDomain(domain, remoteEntry.data);
        continue;
      }

      // Aparelho novo / reinstalado: nuvem vence imediatamente
      if (isVirginLocal && remoteEntry !== undefined) {
        mergedDomains[domain] = remoteEntry;
        meta.updatedAt[domain] = remoteEntry.updatedAt;
        await applyRemoteDomain(domain, remoteEntry.data);
        continue;
      }

      // Merge normal por timestamp
      if (remoteEntry !== undefined && remoteTs > localTs) {
        mergedDomains[domain] = remoteEntry;
        meta.updatedAt[domain] = remoteTs;
        await applyRemoteDomain(domain, remoteEntry.data);
      } else if (localVal !== undefined && (localTs > remoteTs || (!remoteEntry && localVal !== null))) {
        const ts = localTs || Date.now();
        mergedDomains[domain] = { updatedAt: ts, data: localVal };
        meta.updatedAt[domain] = ts;
        needsPush = true;
      } else if (remoteEntry !== undefined) {
        mergedDomains[domain] = remoteEntry;
      }
    }

    // 3. Se houve alteração local mais nova (ou primeiro upload), sobe para o Supabase
    if (needsPush && Object.keys(mergedDomains).length > 0) {
      const finalPayload: CloudPreferencesPayload = {
        version: 1,
        domains: mergedDomains,
      };

      const { error: upsertError } = await supabase.from('user_preferences').upsert(
        {
          id: PROFILE_ROW_ID,
          payload: finalPayload,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

      if (upsertError) {
        console.warn('[PREFS SYNC] Falha ao salvar na nuvem:', upsertError.message);
        return;
      }
    }

    meta.dirty = false;
    writeMeta(meta);
  } catch (err) {
    console.warn('[PREFS SYNC] Erro silencioso:', err);
  } finally {
    isSyncingPrefs = false;
  }
}