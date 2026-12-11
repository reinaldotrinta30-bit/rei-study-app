import { database } from '../database';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';

export const BACKUP_TABLES = [
  'tracks',
  'notebooks',
  'user_stats',
  'disciplines',
  'topics',
  'questions',
  'flashcards',
  'notebook_items',
  'planner_tasks',
  'study_plans',
  'flashcard_reviews',
  'question_attempts',
  'user_behavior_metrics',
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];
export type AutoBackupFrequency = 'off' | 'daily' | 'weekly' | 'monthly';

export interface AutoBackupConfig {
  frequency: AutoBackupFrequency;
  autoDownloadFile: boolean;
  lastBackupAt: number | null;
  lastBackupFilename?: string;
  lastBackupRecords?: number;
}

export interface StudyKingBackupPayload {
  app: 'StudyKing';
  version: 1;
  exportedAt: string;
  totalRecords: number;
  counts: Record<string, number>;
  preferences: {
    theme: string | null;
    pinnedTrackId: string | null;
    readingPrefs: string | null;
  };
  tables: Record<string, any[]>;
}

const AUTO_BACKUP_CONFIG_KEY = 'reino_auto_backup_config_v1';
const SNAPSHOT_DB_NAME = 'StudyKingAutoBackupDB';
const SNAPSHOT_STORE_NAME = 'snapshots';
const SNAPSHOT_KEY = 'latest_auto_backup';

const R2_PUBLIC_URL =
  process.env.NEXT_PUBLIC_R2_PUBLIC_URL ||
  'https://pub-4cd589c61505404389499a94f2745719.r2.dev';

const FREQUENCY_MS: Record<Exclude<AutoBackupFrequency, 'off'>, number> = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
};

const DEFAULT_AUTO_BACKUP_CONFIG: AutoBackupConfig = {
  frequency: 'off',
  autoDownloadFile: true,
  lastBackupAt: null,
};

const restoreR2Urls = (str: string) =>
  str.replace(
    /(?:https?:\/\/localhost|capacitor:\/\/localhost)[^\s"'>\\]*\/reino_cache\/([^\s"'>\\]+)/g,
    `${R2_PUBLIC_URL}/$1`
  );

function buildBackupFilename(prefix: 'studyking-backup' | 'studyking-auto') {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(
    now.getHours()
  )}-${pad(now.getMinutes())}`;
  return `${prefix}-${stamp}.json`;
}

// === CONFIGURAÇÃO DE PERIODICIDADE (localStorage) ===
export function loadAutoBackupConfig(): AutoBackupConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_AUTO_BACKUP_CONFIG };
  try {
    const raw = localStorage.getItem(AUTO_BACKUP_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_AUTO_BACKUP_CONFIG };
    return { ...DEFAULT_AUTO_BACKUP_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_AUTO_BACKUP_CONFIG };
  }
}

export function saveAutoBackupConfig(config: AutoBackupConfig) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUTO_BACKUP_CONFIG_KEY, JSON.stringify(config));
  } catch {}
}

// === COFRE ISOLADO DE SNAPSHOT (IndexedDB separado do WatermelonDB) ===
function openSnapshotDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SNAPSHOT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE_NAME)) {
        db.createObjectStore(SNAPSHOT_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveInternalSnapshot(jsonString: string, filename: string, totalRecords: number) {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openSnapshotDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOT_STORE_NAME, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE_NAME).put(
        { jsonString, filename, totalRecords, savedAt: Date.now() },
        SNAPSHOT_KEY
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[BACKUP] Não foi possível salvar snapshot interno:', err);
  }
}

export async function getInternalSnapshotMeta(): Promise<{
  filename: string;
  totalRecords: number;
  savedAt: number;
} | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openSnapshotDB();
    const record: any = await new Promise((resolve, reject) => {
      const tx = db.transaction(SNAPSHOT_STORE_NAME, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE_NAME).get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record) return null;
    return {
      filename: record.filename,
      totalRecords: record.totalRecords,
      savedAt: record.savedAt,
    };
  } catch {
    return null;
  }
}

export async function downloadInternalSnapshot(): Promise<string> {
  const db = await openSnapshotDB();
  const record: any = await new Promise((resolve, reject) => {
    const tx = db.transaction(SNAPSHOT_STORE_NAME, 'readonly');
    const req = tx.objectStore(SNAPSHOT_STORE_NAME).get(SNAPSHOT_KEY);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  db.close();

  if (!record?.jsonString) {
    throw new Error('Nenhum snapshot automático encontrado neste dispositivo.');
  }
  await persistBackupFile(record.jsonString, record.filename || buildBackupFilename('studyking-auto'));
  return record.filename;
}

// === MONTAGEM DO BACKUP COMPLETO ===
export async function generateBackupPayload(): Promise<StudyKingBackupPayload> {
  const tables: Record<string, any[]> = {};
  const counts: Record<string, number> = {};
  let totalRecords = 0;

  for (const tableName of BACKUP_TABLES) {
    const records = await database.get(tableName).query().fetch();
    const cleanRows = records.map((r: any) => {
      const copy: Record<string, any> = { ...r._raw };
      delete copy._status;
      delete copy._changed;

      // Garante portabilidade de imagens entre Android <-> PC/Web
      if (typeof copy.content === 'string') {
        copy.content = restoreR2Urls(copy.content);
      }
      return copy;
    });

    tables[tableName] = cleanRows;
    counts[tableName] = cleanRows.length;
    totalRecords += cleanRows.length;
  }

  return {
    app: 'StudyKing',
    version: 1,
    exportedAt: new Date().toISOString(),
    totalRecords,
    counts,
    preferences: {
      theme: typeof window !== 'undefined' ? localStorage.getItem('reino_theme') : null,
      pinnedTrackId: typeof window !== 'undefined' ? localStorage.getItem('reino_pinned_track_id') : null,
      readingPrefs: typeof window !== 'undefined' ? localStorage.getItem('reino_reading_prefs_v1') : null,
    },
    tables,
  };
}

// === GRAVAÇÃO DO ARQUIVO (ANDROID CAPACITOR OU WEB / ELECTRON) ===
async function persistBackupFile(jsonString: string, filename: string): Promise<{ location: string }> {
  if (Capacitor.isNativePlatform()) {
    try {
      const folderPath = 'StudyKing_Backups';
      const filePath = `${folderPath}/${filename}`;
      await Filesystem.writeFile({
        path: filePath,
        data: jsonString,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      return { location: `Documentos/${filePath}` };
    } catch {
      // Fallback para área de dados do app caso permissão de Documentos seja negada
      const filePath = `StudyKing_Backups/${filename}`;
      await Filesystem.writeFile({
        path: filePath,
        data: jsonString,
        directory: Directory.Data,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      return { location: `Armazenamento interno (${filePath})` };
    }
  }

  // Web / GitHub Pages / Windows Electron (.exe)
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return { location: `Pasta de Downloads (${filename})` };
}

// === EXPORTAÇÃO MANUAL ===
export async function exportLocalBackup(): Promise<{
  filename: string;
  totalRecords: number;
  location: string;
}> {
  const payload = await generateBackupPayload();
  const filename = buildBackupFilename('studyking-backup');
  const jsonString = JSON.stringify(payload, null, 2);

  const { location } = await persistBackupFile(jsonString, filename);
  await saveInternalSnapshot(jsonString, filename, payload.totalRecords);

  const currentCfg = loadAutoBackupConfig();
  saveAutoBackupConfig({
    ...currentCfg,
    lastBackupAt: Date.now(),
    lastBackupFilename: filename,
    lastBackupRecords: payload.totalRecords,
  });

  return { filename, totalRecords: payload.totalRecords, location };
}

// === VALIDAÇÃO DO ARQUIVO ANTES DE RESTAURAR ===
export function parseAndValidateBackup(rawText: string): StudyKingBackupPayload {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Arquivo inválido: o conteúdo não é um JSON válido.');
  }

  if (!parsed || parsed.app !== 'StudyKing' || !parsed.tables || typeof parsed.tables !== 'object') {
    throw new Error('Este arquivo não é um backup oficial do StudyKing.');
  }

  const hasAnyValidTable = BACKUP_TABLES.some((t) => Array.isArray(parsed.tables[t]));
  if (!hasAnyValidTable) {
    throw new Error('O arquivo de backup não contém nenhuma tabela reconhecida.');
  }

  return parsed as StudyKingBackupPayload;
}

// === RESTAURAÇÃO COMPLETA DA BASE LOCAL ===
export async function restoreLocalBackup(payload: StudyKingBackupPayload): Promise<{
  totalRestored: number;
}> {
  const TIMESTAMP_FIELDS = new Set(['created_at', 'updated_at', 'last_review', 'next_review']);
  const JSON_STRING_FIELDS = new Set(['content', 'metadata', 'weekly_plan']);
  const BATCH_SIZE = 250;

  let totalRestored = 0;

  // 1. Limpa completamente o banco local (remove inclusive registros soft-deleted para evitar conflito de ID)
  await database.write(async () => {
    await database.unsafeResetDatabase();
  });

  // 2. Reinsere todas as tabelas na ordem correta em lotes seguros
  for (const tableName of BACKUP_TABLES) {
    const rows = Array.isArray(payload.tables[tableName]) ? payload.tables[tableName] : [];
    if (rows.length === 0) continue;

    const collection = database.get(tableName);

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const slice = rows.slice(i, i + BATCH_SIZE);

      await database.write(async () => {
        const prepared = slice.map((row: Record<string, any>) =>
          collection.prepareCreate((record: any) => {
            if (row.id) {
              record._raw.id = String(row.id);
            }

            // Copia apenas as colunas válidas do schema atual do WatermelonDB
            const validColumns = Object.keys(record._raw);
            for (const col of validColumns) {
              if (col === 'id' || col === '_status' || col === '_changed') continue;
              if (!(col in row)) continue;

              let val = row[col];

              if (val === undefined) continue;

              if (TIMESTAMP_FIELDS.has(col) && typeof val === 'string') {
                const parsedTs = Date.parse(val);
                val = Number.isNaN(parsedTs) ? Date.now() : parsedTs;
              } else if (JSON_STRING_FIELDS.has(col) && val !== null && typeof val === 'object') {
                val = JSON.stringify(val);
              }

              record._raw[col] = val;
            }
          })
        );

        await database.batch(prepared);
      });

      totalRestored += slice.length;
    }
  }

  // 3. Restaura preferências de interface/leitura se existirem no backup
  if (typeof window !== 'undefined' && payload.preferences) {
    if (payload.preferences.theme) {
      localStorage.setItem('reino_theme', payload.preferences.theme);
    }
    if (payload.preferences.pinnedTrackId) {
      localStorage.setItem('reino_pinned_track_id', payload.preferences.pinnedTrackId);
    }
    if (payload.preferences.readingPrefs) {
      localStorage.setItem('reino_reading_prefs_v1', payload.preferences.readingPrefs);
    }
  }

  return { totalRestored };
}

// === AGENDADOR DE BACKUP AUTOMÁTICO (DIÁRIO / SEMANAL / MENSAL) ===
export async function checkAndRunAutoBackup(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const cfg = loadAutoBackupConfig();
  if (cfg.frequency === 'off') return false;

  const interval = FREQUENCY_MS[cfg.frequency];
  const elapsed = cfg.lastBackupAt ? Date.now() - cfg.lastBackupAt : Infinity;
  if (elapsed < interval) return false;

  try {
    // Proteção sênior: nunca faz backup automático se o banco local estiver vazio (ex: recém-instalado)
    const [tracksCount, questionsCount] = await Promise.all([
      database.get('tracks').query().fetchCount(),
      database.get('questions').query().fetchCount(),
    ]);
    if (tracksCount === 0 && questionsCount === 0) return false;

    const payload = await generateBackupPayload();
    const filename = buildBackupFilename('studyking-auto');
    const jsonString = JSON.stringify(payload);

    // Sempre guarda o snapshot interno isolado
    await saveInternalSnapshot(jsonString, filename, payload.totalRecords);

    // No Android salva direto em Documentos; no PC/Web baixa o .json se a opção estiver ativa
    if (Capacitor.isNativePlatform() || cfg.autoDownloadFile) {
      await persistBackupFile(jsonString, filename);
    }

    saveAutoBackupConfig({
      ...cfg,
      lastBackupAt: Date.now(),
      lastBackupFilename: filename,
      lastBackupRecords: payload.totalRecords,
    });

    console.log(`[AUTO-BACKUP] Concluído (${cfg.frequency}): ${payload.totalRecords} registros salvos.`);
    return true;
  } catch (err) {
    console.error('[AUTO-BACKUP] Erro ao executar backup automático:', err);
    return false;
  }
}