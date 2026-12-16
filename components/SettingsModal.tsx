'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X, Type, Palette, Database, ShieldAlert, Sun, Moon, RotateCcw,
  UploadCloud, RefreshCw, AlertTriangle, Check, AlignLeft, AlignJustify,
  Sparkles, Loader2, Sliders, Download, Upload, HardDrive, Clock, Gamepad2, Volume2, VolumeX, Crown, Mic, Headphones, Play, Square, Cpu
} from 'lucide-react';
import {
  AutoBackupConfig,
  AutoBackupFrequency,
  loadAutoBackupConfig,
  saveAutoBackupConfig,
  exportLocalBackup,
  parseAndValidateBackup,
  restoreLocalBackup,
  getInternalSnapshotMeta,
  downloadInternalSnapshot,
} from '../utils/localBackup';

import {
  PLAYER_SKINS,
  PlayerSkinId,
  PlayerSkinPreferences,
  loadPlayerSkinPreferences,
  saveAndApplyPlayerSkinPreferences,
  playPlayerSound,
  resolveEffectivePlayerSkin,
} from '../utils/playerSkins';
import {
  SYSTEM_THEMES,
  SystemThemeId,
  loadSystemTheme,
  saveAndApplySystemTheme,
} from '../utils/systemThemes';

import { database } from '../database';
import {
  ReadingPreferences,
  DEFAULT_READING_PREFS,
  READING_PRESETS,
  loadReadingPreferences,
  saveAndApplyReadingPreferences,
  FontFamilyKey,
  ItemsBoxStyle,
} from '../utils/readingPreferences';
import {
  NOB_PROVIDER_OPTIONS,
  NobProvider,
} from '../utils/nobQuestionTutor';
import {
  DEFAULT_NOB_HEADSET_CONTROLS,
  DEFAULT_NOB_VOICE_PREFS,
  NOB_HEADSET_ACTION_OPTIONS,
  NobHeadsetAction,
  NobHeadsetControls,
  NobVoiceEngineKind,
  NobVoicePreferences,
  listAvailablePtBrVoices,
  loadNobVoicePreferences,
  previewNobVoice,
  saveNobVoicePreferences,
  stopNobVoicePreview,
} from '../utils/nobVoiceEngine';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
  onSetTheme: (theme: 'dark' | 'light') => void;
  systemTheme?: SystemThemeId;
  onSetSystemTheme?: (theme: SystemThemeId) => void;
}

type SettingsTab = 'typography' | 'appearance' | 'voice' | 'sync' | 'danger';

export default function SettingsModal({
  isOpen,
  onClose,
  theme,
  onSetTheme,
  systemTheme,
  onSetSystemTheme,
}: SettingsModalProps) {
  const isLight = theme === 'light';
  const [activeTab, setActiveTab] = useState<SettingsTab>('typography');
  const [prefs, setPrefs] = useState<ReadingPreferences>(DEFAULT_READING_PREFS);
  const [localSystemTheme, setLocalSystemTheme] = useState<SystemThemeId>(() => systemTheme || loadSystemTheme());
  const [skinPrefs, setSkinPrefs] = useState<PlayerSkinPreferences>(() => loadPlayerSkinPreferences());
  const [previewPick, setPreviewPick] = useState<'A' | 'B' | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [backupCfg, setBackupCfg] = useState<AutoBackupConfig>(() => loadAutoBackupConfig());
  const [snapshotMeta, setSnapshotMeta] = useState<{ filename: string; totalRecords: number; savedAt: number } | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  // === PREFERÊNCIAS DO NOB TUTOR POR VOZ ===
  const [voicePrefs, setVoicePrefs] = useState<NobVoicePreferences>(() => loadNobVoicePreferences());
  const [availableVoices, setAvailableVoices] = useState<{ uri: string; name: string; lang: string; local: boolean }[]>([]);
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  const activeSystemTheme = systemTheme || localSystemTheme;

  const handlePickSystemTheme = (id: SystemThemeId) => {
    setLocalSystemTheme(id);
    if (onSetSystemTheme) {
      onSetSystemTheme(id);
    } else {
      const meta = saveAndApplySystemTheme(id);
      onSetTheme(meta.basePolarity);
    }
    setPreviewPick(null);
  };

  const effectivePlayerSkin = resolveEffectivePlayerSkin(skinPrefs.skin, activeSystemTheme);
  const effectivePlayerSkinMeta =
    PLAYER_SKINS.find((s) => s.id === effectivePlayerSkin) || PLAYER_SKINS[1];

  useEffect(() => {
    if (isOpen) {
      setPrefs(loadReadingPreferences());
      setLocalSystemTheme(systemTheme || loadSystemTheme());
      setBackupCfg(loadAutoBackupConfig());
      setFeedback(null);
      getInternalSnapshotMeta().then(setSnapshotMeta).catch(() => {});
      setSkinPrefs(loadPlayerSkinPreferences());
      setPreviewPick(null);
      setVoicePrefs(loadNobVoicePreferences());
      listAvailablePtBrVoices().then(setAvailableVoices).catch(() => {});
    } else {
      void stopNobVoicePreview();
      setIsTestingVoice(false);
    }
  }, [isOpen, systemTheme]);

  const handleSafeClose = useCallback(() => {
    document.body.classList.remove('global-modal-open');
    onClose();
  }, [onClose]);

  // Intercepta botão voltar (Web + Android Hardware)
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('global-modal-open');

    const handlePopState = () => handleSafeClose();
    window.addEventListener('popstate', handlePopState);

    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => handleSafeClose());
      } catch {}
    };
    setupNativeBack();

    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) nativeListener.remove();
    };
  }, [isOpen, handleSafeClose]);

  const updatePref = <K extends keyof ReadingPreferences>(key: K, value: ReadingPreferences[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      saveAndApplyReadingPreferences(next);
      return next;
    });
  };

  const applyPreset = (presetKey: string) => {
    const preset = READING_PRESETS[presetKey];
    if (!preset) return;
    const next = { ...preset.prefs };
    setPrefs(next);
    saveAndApplyReadingPreferences(next);
  };

  const handleResetTypography = () => {
    setPrefs({ ...DEFAULT_READING_PREFS });
    saveAndApplyReadingPreferences({ ...DEFAULT_READING_PREFS });
  };

  const handleSelectPlayerSkin = (skinId: PlayerSkinId) => {
    const meta = PLAYER_SKINS.find((s) => s.id === skinId);
    const next: PlayerSkinPreferences = {
      ...skinPrefs,
      skin: skinId,
      showCompanion: meta ? meta.recommendedCompanion : skinPrefs.showCompanion,
    };
    setSkinPrefs(next);
    setPreviewPick(null);
    saveAndApplyPlayerSkinPreferences(next);
    if (next.soundEffects) playPlayerSound('select', true);
  };

  const handleToggleCompanion = () => {
    const next: PlayerSkinPreferences = { ...skinPrefs, showCompanion: !skinPrefs.showCompanion };
    setSkinPrefs(next);
    saveAndApplyPlayerSkinPreferences(next);
  };

  const handleToggleSounds = () => {
    const next: PlayerSkinPreferences = { ...skinPrefs, soundEffects: !skinPrefs.soundEffects };
    setSkinPrefs(next);
    saveAndApplyPlayerSkinPreferences(next);
    if (next.soundEffects) playPlayerSound('correct', true);
  };

  // === HANDLERS DO NOB TUTOR POR VOZ ===
  const updateVoicePref = <K extends keyof NobVoicePreferences>(
    key: K,
    value: NobVoicePreferences[K]
  ) => {
    const saved = saveNobVoicePreferences({ [key]: value } as Partial<NobVoicePreferences>);
    setVoicePrefs(saved);
  };

  const updateHeadsetControl = (
    button: keyof NobHeadsetControls,
    action: NobHeadsetAction
  ) => {
    const saved = saveNobVoicePreferences({
      headsetControls: {
        ...voicePrefs.headsetControls,
        [button]: action,
      },
    });
    setVoicePrefs(saved);
  };

  const handleResetVoicePrefs = () => {
    void stopNobVoicePreview();
    setIsTestingVoice(false);
    const saved = saveNobVoicePreferences({
      ...DEFAULT_NOB_VOICE_PREFS,
      headsetControls: { ...DEFAULT_NOB_HEADSET_CONTROLS },
    });
    setVoicePrefs(saved);
  };

  const handleTestVoice = async () => {
    if (isTestingVoice) {
      await stopNobVoicePreview();
      setIsTestingVoice(false);
      return;
    }
    setIsTestingVoice(true);
    try {
      await previewNobVoice(voicePrefs);
    } finally {
      setIsTestingVoice(false);
    }
  };

  // === AÇÕES DE SINCRONIZAÇÃO E DADOS ===
  const handleNormalSync = async () => {
    setBusyAction('sync');
    setFeedback(null);
    try {
      const { syncDatabase } = await import('../database/sync');
      await syncDatabase();
      setFeedback({ type: 'success', msg: 'Sincronização concluída com sucesso!' });
    } catch (err: any) {
      setFeedback({ type: 'error', msg: 'Erro ao sincronizar: ' + err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleFullPull = async () => {
    setBusyAction('full_pull');
    setFeedback(null);
    try {
      const { forceFullPullFromCloud } = await import('../database/sync');
      await forceFullPullFromCloud();
      setFeedback({
        type: 'success',
        msg: 'Ressincronização completa finalizada! Recarregando para atualizar a tela...',
      });
      setTimeout(() => window.location.reload(), 900);
    } catch (err: any) {
      setFeedback({ type: 'error', msg: 'Erro ao baixar dados da nuvem: ' + err.message });
      setBusyAction(null);
    }
  };

  // === BACKUP LOCAL: EXPORTAR, IMPORTAR E AGENDAMENTO ===
  const handleExportLocalBackup = async () => {
    setBusyAction('export_backup');
    setFeedback(null);
    try {
      const result = await exportLocalBackup();
      setBackupCfg(loadAutoBackupConfig());
      getInternalSnapshotMeta().then(setSnapshotMeta).catch(() => {});
      setFeedback({
        type: 'success',
        msg: `Backup criado com ${result.totalRecords} registros! Salvo em: ${result.location}`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', msg: 'Erro ao gerar backup local: ' + err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportBackupFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;

    setBusyAction('import_backup');
    setFeedback(null);
    try {
      const text = await file.text();
      const payload = parseAndValidateBackup(text);

      const exportedDate = new Date(payload.exportedAt).toLocaleString('pt-BR');
      const tracksQty = payload.counts?.tracks ?? payload.tables?.tracks?.length ?? 0;
      const questionsQty = payload.counts?.questions ?? payload.tables?.questions?.length ?? 0;
      const tasksQty = payload.counts?.planner_tasks ?? payload.tables?.planner_tasks?.length ?? 0;

      const confirmed = window.confirm(
        `Restaurar backup de ${exportedDate}?\n\n` +
        `• Trilhas: ${tracksQty}\n` +
        `• Questões / Flashcards / Notas / Mapas: ${questionsQty}\n` +
        `• Tarefas da Agenda: ${tasksQty}\n` +
        `• Total geral: ${payload.totalRecords} registros\n\n` +
        `A base local deste aparelho será substituída por este backup. Continuar?`
      );

      if (!confirmed) {
        setBusyAction(null);
        return;
      }

      const { totalRestored } = await restoreLocalBackup(payload);
      setFeedback({
        type: 'success',
        msg: `Backup restaurado com sucesso (${totalRestored} registros)! Recarregando o StudyKing...`,
      });
      setTimeout(() => window.location.reload(), 1200);
    } catch (err: any) {
      setFeedback({ type: 'error', msg: 'Erro ao importar backup: ' + err.message });
      setBusyAction(null);
    }
  };

  const handleUpdateBackupFrequency = (frequency: AutoBackupFrequency) => {
    const next: AutoBackupConfig = { ...backupCfg, frequency };
    setBackupCfg(next);
    saveAutoBackupConfig(next);
  };

  const handleToggleAutoDownload = () => {
    const next: AutoBackupConfig = { ...backupCfg, autoDownloadFile: !backupCfg.autoDownloadFile };
    setBackupCfg(next);
    saveAutoBackupConfig(next);
  };

  const handleDownloadLatestSnapshot = async () => {
    setBusyAction('download_snapshot');
    setFeedback(null);
    try {
      const filename = await downloadInternalSnapshot();
      setFeedback({ type: 'success', msg: `Snapshot exportado: ${filename}` });
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleForcePush = async () => {
    if (
      !window.confirm(
        'Isso vai enviar TODOS os dados salvos neste aparelho para a nuvem (Supabase), recuperando itens que ficaram presos offline. Continuar?'
      )
    ) {
      return;
    }
    setBusyAction('force_push');
    setFeedback(null);
    try {
      const { forcePushAllLocalToCloud } = await import('../database/sync');
      const total = await forcePushAllLocalToCloud();
      setFeedback({
        type: 'success',
        msg: `Resgate concluído! ${total} registros foram enviados para a nuvem.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', msg: 'Erro no resgate: ' + err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetStats = async () => {
    if (
      !window.confirm(
        'Isso vai zerar TODAS as suas estatísticas, ELO e painéis. Suas trilhas, pastas e questões serão mantidas. Deseja continuar?'
      )
    ) {
      return;
    }
    setBusyAction('reset_stats');
    try {
      await database.write(async () => {
        const stats = await database.get('user_stats').query().fetch();
        for (const s of stats) {
          await s.update((r: any) => {
            r.globalElo = 1000;
            r.totalQuestionsAnswered = 0;
            r.totalFlashcardsReviewed = 0;
          });
        }

        const attempts = await database.get('question_attempts').query().fetch();
        for (const a of attempts) await a.markAsDeleted();

        const reviews = await database.get('flashcard_reviews').query().fetch();
        for (const r of reviews) await r.markAsDeleted();

        const metrics = await database.get('user_behavior_metrics').query().fetch();
        for (const m of metrics) await m.markAsDeleted();

        const gamProgress = await database.get('gamification_progress').query().fetch();
        for (const gp of gamProgress) await gp.markAsDeleted();
      });
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith('reino_gamified_seen_medals_'))
          .forEach((k) => localStorage.removeItem(k));
      } catch {}
      window.location.reload();
    } catch (err: any) {
      alert('Erro ao resetar estatísticas: ' + err.message);
      setBusyAction(null);
    }
  };

  const handleWipeSystem = async () => {
    if (
      !window.confirm(
        'ATENÇÃO EXTREMA: Isso vai apagar TODO O SEU SISTEMA. Estatísticas, Trilhas, Cadernos, Pastas e Arquivos. É irreversível. Deseja iniciar do zero?'
      )
    ) {
      return;
    }
    setBusyAction('wipe_all');
    try {
      await database.write(async () => {
        const tables = [
          'tracks', 'disciplines', 'topics', 'notebooks', 'notebook_items',
          'questions', 'planner_tasks', 'study_plans',
          'gamification_progress', 'gamification_journeys',
          'question_attempts', 'flashcard_reviews', 'user_stats', 'user_behavior_metrics',
        ];
        for (const table of tables) {
          const records = await database.get(table).query().fetch();
          for (const r of records) await r.markAsDeleted();
        }
      });
      sessionStorage.clear();
      window.location.reload();
    } catch (err: any) {
      alert('Erro ao zerar sistema: ' + err.message);
      setBusyAction(null);
    }
  };

  if (!isOpen) return null;

  const tabs: { id: SettingsTab; label: string; shortLabel: string; icon: any; danger?: boolean }[] = [
    { id: 'typography', label: 'Leitura & Fonte', shortLabel: 'Leitura', icon: Type },
    { id: 'appearance', label: 'Aparência', shortLabel: 'Tema', icon: Palette },
    { id: 'voice', label: 'NOB Voz', shortLabel: 'Voz', icon: Mic },
    { id: 'sync', label: 'Nuvem & Dados', shortLabel: 'Dados', icon: Database },
    { id: 'danger', label: 'Zona de Perigo', shortLabel: 'Perigo', icon: ShieldAlert, danger: true },
  ];

  const isPresetActive = (presetPrefs: ReadingPreferences) =>
    JSON.stringify(presetPrefs) === JSON.stringify(prefs);

  return (
    <div className="fixed inset-0 z-[99999] flex justify-center items-end md:items-center">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
        onClick={handleSafeClose}
      />

      <div className="rk-modal-shell rk-gm-shell rk-st-modal relative w-full h-[100dvh] md:h-[88vh] md:max-w-[1040px] bg-superficie shadow-[0_25px_70px_rgba(0,0,0,0.45)] md:border border-borda rounded-none md:rounded-3xl flex flex-col overflow-hidden animate-in slide-in-from-bottom md:zoom-in-95 duration-250 transition-colors">

        {/* HEADER */}
        <header
          className={`rk-modal-header rk-gm-header shrink-0 px-5 py-4 md:px-8 md:py-5 border-b flex items-center justify-between gap-3 transition-colors ${
            isLight
              ? 'bg-gradient-to-r from-sky-100/70 to-transparent border-borda'
              : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent border-borda'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`rk-gm-header-icon w-10 h-10 md:w-11 md:h-11 rounded-2xl flex items-center justify-center shrink-0 border transition-colors ${
                isLight
                  ? 'bg-white text-sky-600 border-borda shadow-sm'
                  : 'bg-[#00a8e1]/10 text-[#00a8e1] border-[#00a8e1]/20'
              }`}
            >
              <Sliders size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="rk-gm-header-title text-lg md:text-2xl font-black text-texto leading-tight truncate">
                Configurações
              </h2>
              <p className="rk-gm-header-sub text-xs text-opaco font-medium hidden sm:block truncate">
                Personalize sua leitura, aparência e gerenciamento da base
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSafeClose}
            className="rk-modal-close rk-gm-close w-9 h-9 rounded-xl bg-hover hover:bg-borda text-opaco hover:text-texto flex items-center justify-center transition-all cursor-pointer shrink-0"
            title="Fechar"
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </header>

        {/* ABAS MOBILE (Horizontal Segmentada sem scrollbar visível) */}
        <div className="md:hidden rk-gm-tabs-bar rk-hide-scroll flex items-center gap-1.5 px-4 py-2.5 border-b border-borda bg-fundo overflow-x-auto touch-pan-x shrink-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-active={active ? 'true' : 'false'}
                data-danger={tab.danger ? 'true' : 'false'}
                onClick={() => { setActiveTab(tab.id); setFeedback(null); }}
                className={`rk-gm-tab rk-st-mobile-tab flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer border shrink-0 ${
                  active
                    ? tab.danger
                      ? isLight
                        ? 'bg-red-50 text-red-600 border-red-200'
                        : 'bg-red-500/15 text-red-400 border-red-500/30'
                      : isLight
                      ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                      : 'bg-[#00a8e1] text-white border-[#00a8e1] shadow-sm'
                    : 'bg-superficie text-opaco border-borda hover:text-texto'
                }`}
              >
                <Icon size={14} />
                {tab.shortLabel}
              </button>
            );
          })}
        </div>

        {/* CORPO PRINCIPAL: SIDEBAR DESKTOP + CONTEÚDO */}
        <div className="flex-1 flex overflow-hidden">
          {/* Sidebar Desktop */}
          <aside className="rk-modal-sidebar rk-st-sidebar hidden md:flex w-[240px] shrink-0 flex-col gap-2 p-4 border-r border-borda bg-fundo/60">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  data-danger={tab.danger ? 'true' : 'false'}
                  onClick={() => { setActiveTab(tab.id); setFeedback(null); }}
                  className={`rk-st-nav-btn flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all cursor-pointer text-left border ${
                    active
                      ? tab.danger
                        ? isLight
                          ? 'bg-red-50 text-red-600 border-red-200 shadow-sm'
                          : 'bg-red-500/10 text-red-400 border-red-500/30'
                        : isLight
                        ? 'bg-white text-sky-700 border-sky-200 shadow-sm'
                        : 'bg-[#00a8e1]/15 text-[#00a8e1] border-[#00a8e1]/30'
                      : 'border-transparent text-opaco hover:bg-hover hover:text-texto'
                  }`}
                >
                  <Icon size={17} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Área de Conteúdo Rolável (scrollbar invisível no mobile, slim no desktop) */}
          <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-5 md:p-8 bg-superficie">
            {/* ======================================================= */}
            {/* ABA 1: LEITURA & TIPOGRAFIA                             */}
            {/* ======================================================= */}
            {activeTab === 'typography' && (
              <div className="flex flex-col gap-6 max-w-3xl mx-auto pb-8 animate-in fade-in">
                {/* Cabeçalho + Restaurar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base md:text-lg font-black text-texto">Tipografia dos Players</h3>
                    <p className="text-xs text-opaco mt-0.5">
                      Aplicado automaticamente em Questões, Mix Diário, Simulados e Comentários.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetTypography}
                    className={`rk-gm-btn-ghost w-fit flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      isLight
                        ? 'bg-white border-borda text-opaco hover:text-sky-600 hover:border-sky-300 shadow-sm'
                        : 'bg-fundo border-borda text-opaco hover:text-[#00a8e1] hover:border-[#00a8e1]/40'
                    }`}
                  >
                    <RotateCcw size={13} /> Restaurar Padrão
                  </button>
                </div>

                {/* PRÉVIA AO VIVO (WYSIWYG REAL) */}
                <div className="rk-st-preview-box rounded-2xl border border-borda bg-fundo p-4 md:p-5 shadow-inner">
                  <div className="rk-st-preview-head flex items-center justify-between mb-3 pb-2.5 border-b border-borda">
                    <span className="text-[10px] font-black uppercase tracking-widest text-opaco flex items-center gap-1.5">
                      <Sparkles size={12} className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                      Prévia em Tempo Real
                    </span>
                    <span className="text-[10px] font-bold text-opaco">
                      Enunciado {prefs.promptSize}px · Alternativas {prefs.optionSize}px
                    </span>
                  </div>

                  {/* Enunciado + Itens */}
                  <div className="question-content">
                    <p>
                      Analise os itens a seguir considerando os princípios da <strong>Administração Pública</strong>:
                    </p>
                    <div className="q-items-box">
                      <div className="q-item-row">
                        <span className="q-item-badge">I</span>
                        <div className="q-item-text">Impessoalidade e legalidade estrita.</div>
                      </div>
                      <div className="q-item-row">
                        <span className="q-item-badge">II</span>
                        <div className="q-item-text">Publicidade e eficiência dos atos administrativos.</div>
                      </div>
                    </div>
                    <p className="q-closing-command">Assinale a alternativa correta:</p>
                  </div>

                  {/* Alternativa de Exemplo */}
                  <div className="mt-3 flex flex-col gap-2">
                    <div
                      className={`rk-st-preview-opt p-3 rounded-xl border flex items-start gap-3 ${
                        isLight ? 'bg-white border-borda' : 'bg-superficie border-borda'
                      }`}
                    >
                      <span
                        className={`rk-st-preview-badge w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 border ${
                          isLight
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-[#00a8e1] text-white border-[#00a8e1]'
                        }`}
                      >
                        A
                      </span>
                      <span className="question-option-text text-texto">
                        Apenas os itens I e II estão em conformidade com o art. 37 da Constituição Federal.
                      </span>
                    </div>
                  </div>

                  {/* Comentário de Exemplo */}
                  <div className="mt-3 pt-3 border-t border-borda question-explanation opacity-90">
                    <strong>Comentário:</strong> Ambos os itens reproduzem os princípios expressos no caput do art. 37.
                  </div>
                </div>

                {/* PRESETS RÁPIDOS */}
                <div className="flex flex-col gap-2.5">
                  <span className="rk-st-kicker text-[11px] font-bold uppercase tracking-wider text-opaco">
                    Perfis Rápidos
                  </span>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {Object.entries(READING_PRESETS).map(([key, preset]) => {
                      const active = isPresetActive(preset.prefs);
                      return (
                        <button
                          key={key}
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          onClick={() => applyPreset(key)}
                          className={`rk-st-choice p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                            active
                              ? isLight
                                ? 'bg-sky-50 border-sky-500 shadow-sm'
                                : 'bg-[#00a8e1]/15 border-[#00a8e1]'
                              : isLight
                              ? 'bg-white border-borda hover:border-sky-300'
                              : 'bg-fundo border-borda hover:border-borda-forte'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-texto truncate">{preset.label}</span>
                            {active && (
                              <Check
                                size={13}
                                className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}
                              />
                            )}
                          </div>
                          <span className="text-[10px] text-opaco leading-snug">{preset.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* FAMÍLIA DA FONTE */}
                <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-3">
                  <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">Família da Fonte</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'system', label: 'Padrão', sample: 'Aa', font: 'system-ui, sans-serif' },
                        { id: 'clean', label: 'Moderna', sample: 'Aa', font: '"Segoe UI", sans-serif' },
                        { id: 'editorial', label: 'Editorial', sample: 'Aa', font: 'Georgia, serif' },
                        { id: 'legible', label: 'Ampla', sample: 'Aa', font: 'Verdana, sans-serif' },
                      ] as { id: FontFamilyKey; label: string; sample: string; font: string }[]
                    ).map((f) => {
                      const active = prefs.fontFamily === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          onClick={() => updatePref('fontFamily', f.id)}
                          className={`rk-st-font-btn p-3 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                            active
                              ? isLight
                                ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                                : 'bg-[#00a8e1] text-white border-[#00a8e1]'
                              : isLight
                              ? 'bg-white border-borda text-texto hover:border-sky-300'
                              : 'bg-superficie border-borda text-texto hover:border-borda-forte'
                          }`}
                        >
                          <span className="text-lg font-bold" style={{ fontFamily: f.font }}>
                            {f.sample}
                          </span>
                          <span className="text-[11px] font-bold">{f.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ENUNCIADO */}
                <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-4">
                  <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">Enunciado da Questão</span>

                  {/* Slider Tamanho */}
                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-texto">Tamanho do texto</span>
                      <span className={`rk-st-accent-text font-black tabular-nums ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                        {prefs.promptSize}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={13}
                      max={22}
                      step={1}
                      value={prefs.promptSize}
                      onChange={(e) => updatePref('promptSize', Number(e.target.value))}
                      className={`rk-st-range w-full cursor-pointer ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`}
                    />
                  </div>

                  {/* Peso + Alinhamento + Entrelinha */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-semibold text-opaco">Peso da fonte</span>
                      <div className="rk-st-seg-wrap grid grid-cols-3 gap-1 bg-superficie p-1 rounded-xl border border-borda">
                        {(
                          [
                            { val: 400, label: 'Normal' },
                            { val: 500, label: 'Médio' },
                            { val: 700, label: 'Negrito' },
                          ] as const
                        ).map((w) => (
                          <button
                            key={w.val}
                            type="button"
                            data-active={prefs.promptWeight === w.val ? 'true' : 'false'}
                            onClick={() => updatePref('promptWeight', w.val)}
                            className={`rk-st-seg-btn py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              prefs.promptWeight === w.val
                                ? isLight
                                  ? 'bg-sky-600 text-white shadow-sm'
                                  : 'bg-[#00a8e1] text-white'
                                : 'text-opaco hover:text-texto'
                            }`}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-semibold text-opaco">Entrelinha</span>
                      <div className="rk-st-seg-wrap grid grid-cols-3 gap-1 bg-superficie p-1 rounded-xl border border-borda">
                        {[
                          { val: 1.5, label: 'Compacta' },
                          { val: 1.75, label: 'Padrão' },
                          { val: 2.0, label: 'Ampla' },
                        ].map((lh) => (
                          <button
                            key={lh.val}
                            type="button"
                            data-active={prefs.promptLineHeight === lh.val ? 'true' : 'false'}
                            onClick={() => updatePref('promptLineHeight', lh.val)}
                            className={`rk-st-seg-btn py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              prefs.promptLineHeight === lh.val
                                ? isLight
                                  ? 'bg-sky-600 text-white shadow-sm'
                                  : 'bg-[#00a8e1] text-white'
                                : 'text-opaco hover:text-texto'
                            }`}
                          >
                            {lh.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-semibold text-opaco">Alinhamento</span>
                      <div className="rk-st-seg-wrap grid grid-cols-2 gap-1 bg-superficie p-1 rounded-xl border border-borda">
                        <button
                          type="button"
                          data-active={prefs.promptAlign === 'left' ? 'true' : 'false'}
                          onClick={() => updatePref('promptAlign', 'left')}
                          className={`rk-st-seg-btn py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                            prefs.promptAlign === 'left'
                              ? isLight
                                ? 'bg-sky-600 text-white shadow-sm'
                                : 'bg-[#00a8e1] text-white'
                              : 'text-opaco hover:text-texto'
                          }`}
                        >
                          <AlignLeft size={13} /> Esquerda
                        </button>
                        <button
                          type="button"
                          data-active={prefs.promptAlign === 'justify' ? 'true' : 'false'}
                          onClick={() => updatePref('promptAlign', 'justify')}
                          className={`rk-st-seg-btn py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                            prefs.promptAlign === 'justify'
                              ? isLight
                                ? 'bg-sky-600 text-white shadow-sm'
                                : 'bg-[#00a8e1] text-white'
                              : 'text-opaco hover:text-texto'
                          }`}
                        >
                          <AlignJustify size={13} /> Justificado
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* BLOCOS DE ITENS (I a V) */}
                <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-4">
                  <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">
                    Blocos de Itens (I a V, V/F e Assertivas)
                  </span>

                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-texto">Tamanho dos itens</span>
                      <span className={`rk-st-accent-text font-black tabular-nums ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                        {prefs.itemsSize}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={13}
                      max={21}
                      step={1}
                      value={prefs.itemsSize}
                      onChange={(e) => updatePref('itemsSize', Number(e.target.value))}
                      className={`rk-st-range w-full cursor-pointer ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-semibold text-opaco">Estilo de destaque</span>
                    <div className="rk-st-seg-wrap grid grid-cols-3 gap-1.5 bg-superficie p-1 rounded-xl border border-borda">
                      {(
                        [
                          { id: 'card', label: 'Card Elegante' },
                          { id: 'minimal', label: 'Filete Sutil' },
                          { id: 'clean', label: 'Sem Caixa' },
                        ] as { id: ItemsBoxStyle; label: string }[]
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          data-active={prefs.itemsStyle === st.id ? 'true' : 'false'}
                          onClick={() => updatePref('itemsStyle', st.id)}
                          className={`rk-st-seg-btn py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            prefs.itemsStyle === st.id
                              ? isLight
                                ? 'bg-sky-600 text-white shadow-sm'
                                : 'bg-[#00a8e1] text-white'
                              : 'text-opaco hover:text-texto'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* ALTERNATIVAS E COMENTÁRIOS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-4">
                    <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">Alternativas</span>
                    <div className="flex flex-col gap-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-texto">Tamanho</span>
                        <span className={`rk-st-accent-text font-black tabular-nums ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                          {prefs.optionSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={13}
                        max={20}
                        step={1}
                        value={prefs.optionSize}
                        onChange={(e) => updatePref('optionSize', Number(e.target.value))}
                        className={`rk-st-range w-full cursor-pointer ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-semibold text-opaco">Peso</span>
                      <div className="rk-st-seg-wrap grid grid-cols-3 gap-1 bg-superficie p-1 rounded-xl border border-borda">
                        {(
                          [
                            { val: 400, label: 'Normal' },
                            { val: 500, label: 'Médio' },
                            { val: 600, label: 'Forte' },
                          ] as const
                        ).map((w) => (
                          <button
                            key={w.val}
                            type="button"
                            data-active={prefs.optionWeight === w.val ? 'true' : 'false'}
                            onClick={() => updatePref('optionWeight', w.val)}
                            className={`rk-st-seg-btn py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              prefs.optionWeight === w.val
                                ? isLight
                                  ? 'bg-sky-600 text-white shadow-sm'
                                  : 'bg-[#00a8e1] text-white'
                                : 'text-opaco hover:text-texto'
                            }`}
                          >
                            {w.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-4">
                    <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">
                      Comentários & Gabarito
                    </span>
                    <div className="flex flex-col gap-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-semibold text-texto">Tamanho</span>
                        <span className={`rk-st-accent-text font-black tabular-nums ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                          {prefs.explanationSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={12}
                        max={19}
                        step={1}
                        value={prefs.explanationSize}
                        onChange={(e) => updatePref('explanationSize', Number(e.target.value))}
                        className={`rk-st-range w-full cursor-pointer ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`}
                      />
                    </div>
                    <p className="text-[11px] text-opaco leading-relaxed mt-auto">
                      Ajusta o conforto visual dos comentários após responder e na revisão de erros dos simulados.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ======================================================= */}
            {/* ABA 2: APARÊNCIA                                        */}
            {/* ======================================================= */}
            {activeTab === 'appearance' && (
              <div className="flex flex-col gap-6 max-w-3xl mx-auto pb-8 animate-in fade-in">
                {/* GALERIA DE TEMAS GLOBAIS DO SISTEMA */}
                <div>
                  <h3 className="text-base md:text-lg font-black text-texto flex items-center gap-2">
                    <Palette size={20} className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                    Tema Global do Sistema
                  </h3>
                  <p className="text-xs text-opaco mt-0.5">
                    Transforma toda a interface do StudyKing (QG Real, menu lateral, pastas, desempenho e modais).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {SYSTEM_THEMES.map((t) => {
                    const active = activeSystemTheme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        onClick={() => handlePickSystemTheme(t.id)}
                        className={`rk-st-choice p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2.5 ${
                          active
                            ? isLight
                              ? 'bg-sky-50 border-sky-500 shadow-md'
                              : 'bg-[#00a8e1]/15 border-[#00a8e1] shadow-md'
                            : 'bg-fundo border-borda hover:border-borda-forte'
                        }`}
                      >
                        {/* Miniatura Sidebar + Palco + Cards */}
                        <div
                          className="rk-st-mini-mockup w-full h-14 rounded-xl border border-black/20 overflow-hidden flex"
                          style={{ background: t.previewBg }}
                        >
                          <div
                            className="w-6 h-full flex flex-col gap-1 p-1.5 shrink-0 border-r border-black/20"
                            style={{ background: t.previewSidebar }}
                          >
                            <span className="h-1.5 w-full rounded-full" style={{ background: t.previewAccent }} />
                            <span className="h-1 w-full rounded-full bg-white/40" />
                            <span className="h-1 w-3/4 rounded-full bg-white/30" />
                          </div>
                          <div className="flex-1 p-2 flex flex-col justify-between">
                            <span
                              className="h-2.5 w-3/5 rounded-full"
                              style={{ background: t.previewAccent }}
                            />
                            <div className="flex gap-1.5">
                              <span
                                className="h-5 flex-1 rounded-md border border-black/15"
                                style={{ background: t.previewCard }}
                              />
                              <span
                                className="h-5 flex-1 rounded-md border border-black/15"
                                style={{ background: t.previewCard }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-black text-texto truncate">{t.name}</span>
                            {active ? (
                              <span
                                className={`rk-st-active-pill text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                                  isLight ? 'bg-sky-600 text-white' : 'bg-[#00a8e1] text-white'
                                }`}
                              >
                                Ativo
                              </span>
                            ) : (
                              <span className="rk-st-tag-pill text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-superficie border border-borda text-opaco shrink-0">
                                {t.badge}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-opaco leading-snug">{t.tagline}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="h-px bg-borda my-1" />

                {/* SELETOR DE SKINS DOS PLAYERS */}
                <div>
                  <h3 className="text-base md:text-lg font-black text-texto flex items-center gap-2">
                    <Gamepad2 size={20} className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                    Estilo dos Players (Questões & Simulados)
                  </h3>
                  <p className="text-xs text-opaco mt-0.5">
                    Independente do tema global. Em <strong>Seguir Tema</strong>, os players acompanham automaticamente o visual ativo ({effectivePlayerSkinMeta.name}).
                  </p>
                </div>

                {/* GALERIA DE 6 SKINS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {PLAYER_SKINS.map((skin) => {
                    const active = skinPrefs.skin === skin.id;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        onClick={() => handleSelectPlayerSkin(skin.id)}
                        className={`rk-st-choice p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2.5 group ${
                          active
                            ? isLight
                              ? 'bg-sky-50 border-sky-500 shadow-md'
                              : 'bg-[#00a8e1]/15 border-[#00a8e1] shadow-md'
                            : 'bg-fundo border-borda hover:border-borda-forte'
                        }`}
                      >
                        {/* Mini Mockup da Paleta */}
                        <div
                          className="rk-st-mini-mockup w-full h-14 rounded-xl p-2 flex flex-col justify-between border border-black/15 overflow-hidden relative"
                          style={{ background: skin.previewBg }}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className="h-2 w-14 rounded-full opacity-90"
                              style={{ background: skin.previewCard }}
                            />
                            <span
                              className="h-3.5 w-3.5 rounded-full"
                              style={{ background: skin.previewAccent }}
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <span
                              className="h-4 flex-1 rounded-md"
                              style={{ background: skin.previewCard, opacity: 0.95 }}
                            />
                            <span
                              className="h-4 w-8 rounded-md"
                              style={{ background: skin.previewAccent }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-black text-texto truncate">{skin.name}</span>
                            {active ? (
                              <Check
                                size={14}
                                className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}
                              />
                            ) : (
                              <span className="rk-st-tag-pill text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-superficie border border-borda text-opaco shrink-0">
                                {skin.badge}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-opaco leading-snug">{skin.tagline}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* PRÉVIA INTERATIVA AO VIVO DA SKIN SELECIONADA */}
                <div className="rk-st-live-frame rounded-2xl border border-borda overflow-hidden shadow-md">
                  <div className="rk-st-live-head px-4 py-2.5 bg-fundo border-b border-borda flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-opaco flex items-center gap-1.5">
                      <Sparkles size={12} className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                      Prévia Interativa — clique em uma alternativa para testar
                    </span>
                    {previewPick && (
                      <button
                        type="button"
                        onClick={() => setPreviewPick(null)}
                        className="text-[10px] font-bold text-opaco hover:text-texto cursor-pointer shrink-0"
                      >
                        Resetar teste
                      </button>
                    )}
                  </div>

                  <div className="rk-player-root p-4 md:p-5 transition-all duration-300">
                    {effectivePlayerSkin !== 'default' && skinPrefs.showCompanion && (
                      <div
                        className={`rk-companion-row ${
                          previewPick === 'A'
                            ? 'rk-companion-correct'
                            : previewPick === 'B'
                            ? 'rk-companion-wrong'
                            : 'rk-companion-idle'
                        }`}
                      >
                        <div className="rk-companion-avatar">
                          <Crown size={20} />
                        </div>
                        <div className="rk-companion-bubble">
                          <span className="text-xs font-bold block">
                            {previewPick === 'A'
                              ? 'Acertou! Mandou muito bem! +XP'
                              : previewPick === 'B'
                              ? 'Quase! O erro agora evita o erro na prova.'
                              : 'Bora! Você consegue.'}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="rk-question-card p-4 mb-3 bg-superficie border border-borda rounded-2xl">
                      <div className="question-content text-sm">
                        Qual princípio constitucional exige atuação impessoal da <strong>Administração Pública</strong>?
                      </div>
                    </div>

                    <div className="rk-options-grid rk-options-compact flex flex-col gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewPick('A');
                          if (skinPrefs.soundEffects) playPlayerSound('correct', true);
                        }}
                        className={`rk-option-btn w-full text-left p-3 rounded-xl border border-borda bg-superficie flex items-center gap-3 cursor-pointer ${
                          previewPick === 'A' ? 'rk-option-correct' : ''
                        }`}
                      >
                        <span className="rk-option-badge w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border border-borda shrink-0">
                          A
                        </span>
                        <span className="question-option-text text-xs md:text-sm">Impessoalidade</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPreviewPick('B');
                          if (skinPrefs.soundEffects) playPlayerSound('wrong', true);
                        }}
                        className={`rk-option-btn w-full text-left p-3 rounded-xl border border-borda bg-superficie flex items-center gap-3 cursor-pointer ${
                          previewPick === 'B' ? 'rk-option-wrong' : ''
                        }`}
                      >
                        <span className="rk-option-badge w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border border-borda shrink-0">
                          B
                        </span>
                        <span className="question-option-text text-xs md:text-sm">Pessoalidade</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* EXTRAS INTERATIVOS: COMPANHEIRO + SONS TÁTEIS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    data-active={skinPrefs.showCompanion && effectivePlayerSkin !== 'default' ? 'true' : 'false'}
                    onClick={handleToggleCompanion}
                    disabled={effectivePlayerSkin === 'default'}
                    className={`rk-st-toggle-card p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      skinPrefs.showCompanion && effectivePlayerSkin !== 'default'
                        ? isLight
                          ? 'bg-sky-50 border-sky-400'
                          : 'bg-[#00a8e1]/10 border-[#00a8e1]/50'
                        : 'bg-fundo border-borda'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-texto block">Companheiro & Combo (Streak)</span>
                      <span className="text-[11px] text-opaco block mt-0.5">
                        Frases de incentivo e contador de acertos seguidos nos modos dinâmicos.
                      </span>
                    </div>
                    <span
                      data-on={skinPrefs.showCompanion && effectivePlayerSkin !== 'default' ? 'true' : 'false'}
                      className={`rk-gm-status-pill px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                        skinPrefs.showCompanion && effectivePlayerSkin !== 'default'
                          ? isLight
                            ? 'bg-sky-600 text-white'
                            : 'bg-[#00a8e1] text-white'
                          : 'bg-superficie border border-borda text-opaco'
                      }`}
                    >
                      {skinPrefs.showCompanion && effectivePlayerSkin !== 'default' ? 'Ativo' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-active={skinPrefs.soundEffects ? 'true' : 'false'}
                    onClick={handleToggleSounds}
                    className={`rk-st-toggle-card p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
                      skinPrefs.soundEffects
                        ? isLight
                          ? 'bg-sky-50 border-sky-400'
                          : 'bg-[#00a8e1]/10 border-[#00a8e1]/50'
                        : 'bg-fundo border-borda'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="mt-0.5 text-opaco shrink-0">
                        {skinPrefs.soundEffects ? (
                          <Volume2 size={16} className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                        ) : (
                          <VolumeX size={16} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-texto block">Sons Táteis nos Players</span>
                        <span className="text-[11px] text-opaco block mt-0.5">
                          Efeitos suaves de acerto, erro e virar flashcard (100% offline).
                        </span>
                      </div>
                    </div>
                    <span
                      data-on={skinPrefs.soundEffects ? 'true' : 'false'}
                      className={`rk-gm-status-pill px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                        skinPrefs.soundEffects
                          ? isLight
                            ? 'bg-sky-600 text-white'
                            : 'bg-[#00a8e1] text-white'
                          : 'bg-superficie border border-borda text-opaco'
                      }`}
                    >
                      {skinPrefs.soundEffects ? 'Ativo' : 'Off'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* ======================================================= */}
            {/* ABA 2.5: NOB TUTOR POR VOZ                              */}
            {/* ======================================================= */}
            {activeTab === 'voice' && (
              <div className="flex flex-col gap-6 max-w-3xl mx-auto pb-8 animate-in fade-in">
                {/* Cabeçalho + Restaurar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base md:text-lg font-black text-texto flex items-center gap-2">
                      <Mic size={20} className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                      Tutor por Voz do NOB
                    </h3>
                    <p className="text-xs text-opaco mt-0.5">
                      Sincronizado na nuvem entre seus dispositivos. Ativo em Questões, Flashcards, Mix e Revisão de Simulados.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetVoicePrefs}
                    className={`rk-gm-btn-ghost w-fit flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      isLight
                        ? 'bg-white border-borda text-opaco hover:text-sky-600 hover:border-sky-300 shadow-sm'
                        : 'bg-fundo border-borda text-opaco hover:text-[#00a8e1] hover:border-[#00a8e1]/40'
                    }`}
                  >
                    <RotateCcw size={13} /> Restaurar Padrão
                  </button>
                </div>

                {/* MODELO PADRÃO DO TUTOR */}
                <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">
                      Modelo Padrão do Tutor (IA)
                    </span>
                    <span className="text-[10px] font-semibold text-opaco">
                      Reaproveita o motor do Pesquisa Mestre
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {NOB_PROVIDER_OPTIONS.map((opt) => {
                      const active = voicePrefs.provider === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          onClick={() => updateVoicePref('provider', opt.id as NobProvider)}
                          className={`rk-st-choice p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? isLight
                                ? 'bg-sky-50 border-sky-500 shadow-sm'
                                : 'bg-[#00a8e1]/15 border-[#00a8e1]'
                              : isLight
                              ? 'bg-white border-borda hover:border-sky-300'
                              : 'bg-superficie border-borda hover:border-borda-forte'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-black text-texto block truncate">
                              {opt.label}
                            </span>
                            <span className="text-[10px] text-opaco block mt-0.5">
                              {opt.id === 'gemini_lite'
                                ? 'Menor latência para diálogo oral rápido'
                                : opt.id === 'gemini'
                                ? 'Equilíbrio entre velocidade e profundidade'
                                : opt.id === 'groq'
                                ? 'Alta velocidade em explicações objetivas'
                                : 'Raciocínio refinado com GPT'}
                            </span>
                          </div>
                          {active ? (
                            <Check
                              size={15}
                              className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}
                            />
                          ) : (
                            <span className="rk-st-tag-pill text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-fundo border border-borda text-opaco shrink-0">
                              {opt.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* VELOCIDADE DA FALA + VOZ PREFERIDA + TESTE AO VIVO */}
                <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">
                      Oratória & Síntese de Voz (pt-BR)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleTestVoice()}
                      className={`rk-gm-btn-primary w-fit px-3.5 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 transition-all cursor-pointer shadow-sm ${
                        isTestingVoice
                          ? 'bg-red-500 hover:bg-red-600'
                          : isLight
                          ? 'bg-sky-600 hover:bg-sky-700'
                          : 'bg-[#00a8e1] hover:bg-sky-400'
                      }`}
                    >
                      {isTestingVoice ? (
                        <>
                          <Square size={12} className="fill-current" /> Parar Teste
                        </>
                      ) : (
                        <>
                          <Play size={12} className="fill-current" /> Testar Voz
                        </>
                      )}
                    </button>
                  </div>

                  {/* Slider Velocidade */}
                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-texto">Velocidade da leitura</span>
                      <span className={`rk-st-accent-text font-black tabular-nums ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                        {voicePrefs.speechRate.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={1.45}
                      step={0.05}
                      value={voicePrefs.speechRate}
                      onChange={(e) => updateVoicePref('speechRate', Number(e.target.value))}
                      className={`rk-st-range w-full cursor-pointer ${isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'}`}
                    />
                    <div className="flex justify-between text-[10px] text-opaco font-semibold">
                      <span>0.80x (Calmo)</span>
                      <span>1.08x (Natural)</span>
                      <span>1.45x (Acelerado)</span>
                    </div>
                  </div>

                  {/* Voz Preferida */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-semibold text-opaco">
                      Voz preferida instalada no dispositivo
                    </label>
                    <select
                      value={voicePrefs.voiceURI}
                      onChange={(e) => updateVoicePref('voiceURI', e.target.value)}
                      className="rk-gm-input w-full bg-superficie border border-borda rounded-xl px-3 py-2.5 text-xs font-bold text-texto focus:outline-none cursor-pointer"
                    >
                      <option value="" className="bg-superficie text-texto">
                        Automática (Melhor voz pt-BR disponível)
                      </option>
                      {availableVoices.map((v) => (
                        <option key={v.uri} value={v.uri} className="bg-superficie text-texto">
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-opaco">
                      Abreviações jurídicas como <strong>art. 37, § 6º da CF/88</strong> são convertidas automaticamente para fala natural.
                    </p>
                  </div>
                </div>

                {/* MODO MÃOS-LIVRES */}
                <button
                  type="button"
                  data-active={voicePrefs.handsFree ? 'true' : 'false'}
                  onClick={() => updateVoicePref('handsFree', !voicePrefs.handsFree)}
                  className={`rk-st-toggle-card p-4 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
                    voicePrefs.handsFree
                      ? isLight
                        ? 'bg-sky-50 border-sky-400'
                        : 'bg-[#00a8e1]/10 border-[#00a8e1]/50'
                      : 'bg-fundo border-borda'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 text-opaco shrink-0">
                      <Headphones
                        size={17}
                        className={voicePrefs.handsFree ? `rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}` : ''}
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-texto block">
                        Modo Contínuo (Mãos-Livres)
                      </span>
                      <span className="text-[11px] text-opaco block mt-0.5">
                        Reabre o microfone automaticamente logo após o NOB terminar de falar, ideal para revisão com fones.
                      </span>
                    </div>
                  </div>
                  <span
                    data-on={voicePrefs.handsFree ? 'true' : 'false'}
                    className={`rk-gm-status-pill px-2.5 py-1 rounded-lg text-[10px] font-black uppercase shrink-0 ${
                      voicePrefs.handsFree
                        ? isLight
                          ? 'bg-sky-600 text-white'
                          : 'bg-[#00a8e1] text-white'
                        : 'bg-superficie border border-borda text-opaco'
                    }`}
                  >
                    {voicePrefs.handsFree ? 'Ativo' : 'Off'}
                  </span>
                </button>

                {/* CONTROLES PERSONALIZÁVEIS DO FONE BLUETOOTH (AVRCP / MEDIASESSION) */}
                <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Headphones size={15} className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                      <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">
                        Botões do Fone Bluetooth
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-opaco">
                      Ativo nos Players
                    </span>
                  </div>

                  <p className="text-[11px] text-opaco leading-relaxed">
                    Escolha o que cada comando multimídia do fone dispara durante o treino com o NOB aberto (ex.: no QCY T13: 1 toque = Play/Pause, 2 toques direito = Próxima, 2 toques esquerdo = Anterior).
                  </p>

                  <div className="flex flex-col gap-3">
                    {(
                      [
                        {
                          key: 'playPause' as keyof NobHeadsetControls,
                          label: 'Play / Pause',
                          hint: '1 toque no fone (também interrompe o NOB no modo V1)',
                        },
                        {
                          key: 'nextTrack' as keyof NobHeadsetControls,
                          label: 'Próxima Faixa',
                          hint: '2 toques no lado direito',
                        },
                        {
                          key: 'previousTrack' as keyof NobHeadsetControls,
                          label: 'Faixa Anterior',
                          hint: '2 toques no lado esquerdo',
                        },
                      ]
                    ).map((slot) => (
                      <div
                        key={slot.key}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-superficie border border-borda"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-black text-texto block">{slot.label}</span>
                          <span className="text-[10px] text-opaco block">{slot.hint}</span>
                        </div>
                        <select
                          value={voicePrefs.headsetControls?.[slot.key] || DEFAULT_NOB_HEADSET_CONTROLS[slot.key]}
                          onChange={(e) => updateHeadsetControl(slot.key, e.target.value as NobHeadsetAction)}
                          className="rk-gm-input w-full sm:w-[235px] bg-fundo border border-borda rounded-xl px-3 py-2 text-xs font-bold text-texto focus:outline-none cursor-pointer shrink-0"
                        >
                          {NOB_HEADSET_ACTION_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id} className="bg-superficie text-texto">
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  <p className="text-[10px] text-opaco leading-relaxed">
                    Gestos de volume do fone (como 3 toques) são tratados diretamente pelo aparelho e controlam o volume da voz do NOB automaticamente.
                  </p>
                </div>

                {/* ARQUITETURA DE MOTOR DE VOZ (V1 Modular vs V2 Gemini Live) */}
                <div className="rk-st-card p-4 md:p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <Cpu size={15} className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                    <span className="rk-st-kicker text-xs font-bold uppercase tracking-wider text-opaco">
                      Motor de Voz (Arquitetura Modular)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          id: 'modular_v1' as NobVoiceEngineKind,
                          title: 'Pipeline Modular V1',
                          badge: 'Gratuito',
                          desc: 'Microfone nativo → LLM do NOB em streaming → Voz Neural HD + comandos mãos-livres.',
                        },
                        {
                          id: 'gemini_live' as NobVoiceEngineKind,
                          title: 'Gemini Live (Tempo Real)',
                          badge: 'Gratuito',
                          desc: 'Áudio bidirecional nativo via WebSocket com interrupção instantânea (chave gratuita Gemini).',
                        },
                      ]
                    ).map((eng) => {
                      const active = voicePrefs.engineKind === eng.id;
                      return (
                        <button
                          key={eng.id}
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          onClick={() => updateVoicePref('engineKind', eng.id)}
                          className={`rk-st-choice p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                            active
                              ? isLight
                                ? 'bg-sky-50 border-sky-500 shadow-sm'
                                : 'bg-[#00a8e1]/15 border-[#00a8e1]'
                              : isLight
                              ? 'bg-white border-borda hover:border-sky-300'
                              : 'bg-superficie border-borda hover:border-borda-forte'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-texto">{eng.title}</span>
                            <span
                              className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                                active
                                  ? `rk-st-active-pill ${isLight ? 'bg-sky-600 text-white' : 'bg-[#00a8e1] text-white'}`
                                  : 'rk-st-tag-pill bg-fundo border border-borda text-opaco'
                              }`}
                            >
                              {active ? 'Ativo' : eng.badge}
                            </span>
                          </div>
                          <span className="text-[11px] text-opaco leading-snug">{eng.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                  {voicePrefs.engineKind === 'gemini_live' && (
                    <p className="text-[11px] text-opaco leading-relaxed">
                      Usa token efêmero seguro gerado pela sua chave gratuita Gemini. Com o modo <strong>Mãos-Livres</strong> ligado, você pode interromper o NOB falando por cima em tempo real; caso a cota gratuita oscile, basta voltar ao <strong>Pipeline Modular V1</strong> aqui.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ======================================================= */}
            {/* ABA 3: NUVEM & DADOS                                    */}
            {/* ======================================================= */}
            {activeTab === 'sync' && (
              <div className="flex flex-col gap-5 max-w-2xl mx-auto pb-8 animate-in fade-in">
                <div>
                  <h3 className="text-base md:text-lg font-black text-texto">Sincronização & Resgate de Dados</h3>
                  <p className="text-xs text-opaco mt-0.5">
                    Gerencie a comunicação entre o banco offline deste dispositivo e o Supabase.
                  </p>
                </div>

                {feedback && (
                  <div
                    className={`rk-st-feedback p-4 rounded-2xl border text-xs md:text-sm font-bold animate-in fade-in ${
                      feedback.type === 'success'
                        ? isLight
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : isLight
                        ? 'bg-red-50 border-red-200 text-red-600'
                        : 'bg-red-500/10 border-red-500/30 text-red-400'
                    }`}
                  >
                    {feedback.msg}
                  </div>
                )}

                <div className="rk-st-card p-5 rounded-2xl border border-borda bg-fundo flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`rk-st-card-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isLight
                          ? 'bg-white border-borda text-sky-600 shadow-sm'
                          : 'bg-[#00a8e1]/10 border-[#00a8e1]/20 text-[#00a8e1]'
                      }`}
                    >
                      <RefreshCw size={18} className={busyAction === 'sync' ? 'animate-spin' : ''} />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-texto">Sincronizar Agora</h4>
                      <p className="text-xs text-opaco mt-0.5 leading-relaxed">
                        Envia alterações pendentes deste aparelho e baixa atualizações feitas em outros dispositivos.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleNormalSync}
                    disabled={!!busyAction}
                    className={`rk-gm-btn-ghost w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 disabled:opacity-50 ${
                      isLight
                        ? 'bg-white border-borda text-texto hover:border-sky-400 hover:text-sky-600 shadow-sm'
                        : 'bg-superficie border-borda text-texto hover:border-[#00a8e1]/50 hover:text-[#00a8e1]'
                    }`}
                  >
                    {busyAction === 'sync' ? 'Sincronizando...' : 'Sincronizar'}
                  </button>
                </div>

                <div className="rk-st-card p-5 rounded-2xl border border-borda bg-fundo flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`rk-st-card-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isLight
                          ? 'bg-white border-borda text-sky-600 shadow-sm'
                          : 'bg-[#00a8e1]/10 border-[#00a8e1]/20 text-[#00a8e1]'
                      }`}
                    >
                      <Database size={18} />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-texto">Baixar Tudo da Nuvem</h4>
                      <p className="text-xs text-opaco mt-0.5 leading-relaxed">
                        Refaz o download completo e paginado de todas as questões, pastas e agenda do Supabase, corrigindo itens faltantes neste aparelho.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleFullPull}
                    disabled={!!busyAction}
                    className={`rk-gm-btn-ghost w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 disabled:opacity-50 ${
                      isLight
                        ? 'bg-white border-borda text-texto hover:border-sky-400 hover:text-sky-600 shadow-sm'
                        : 'bg-superficie border-borda text-texto hover:border-[#00a8e1]/50 hover:text-[#00a8e1]'
                    }`}
                  >
                    {busyAction === 'full_pull' ? 'Baixando...' : 'Baixar Tudo'}
                  </button>
                </div>

                <div className="rk-st-card p-5 rounded-2xl border border-borda bg-fundo flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`rk-st-card-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isLight
                          ? 'bg-white border-borda text-sky-600 shadow-sm'
                          : 'bg-[#00a8e1]/10 border-[#00a8e1]/20 text-[#00a8e1]'
                      }`}
                    >
                      <UploadCloud size={18} />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-texto">Forçar Envio para Nuvem</h4>
                      <p className="text-xs text-opaco mt-0.5 leading-relaxed">
                        Faz varredura completa do banco local e envia todos os registros para o Supabase, recuperando dados que ficaram presos offline.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleForcePush}
                    disabled={!!busyAction}
                    className={`rk-gm-btn-primary w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 shadow-sm disabled:opacity-50 ${
                      isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'
                    }`}
                  >
                    {busyAction === 'force_push' ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
                    {busyAction === 'force_push' ? 'Enviando...' : 'Forçar Envio'}
                  </button>
                </div>

                {/* =================================================== */}
                {/* SEÇÃO: BACKUP LOCAL & PERIODICIDADE AUTOMÁTICA       */}
                {/* =================================================== */}
                <div className="h-px bg-borda my-1" />

                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleImportBackupFileChange}
                />

                <div>
                  <h3 className="text-base md:text-lg font-black text-texto flex items-center gap-2">
                    <HardDrive size={18} className={`rk-st-accent-icon ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                    Backup Local (Arquivo Offline)
                  </h3>
                  <p className="text-xs text-opaco mt-0.5">
                    Salve ou restaure um arquivo completo com todas as suas trilhas, pastas, questões, desempenho, agenda, planos e configurações — independente da nuvem.
                  </p>
                </div>

                {/* AÇÕES MANUAIS: EXPORTAR E IMPORTAR */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="rk-st-card p-5 rounded-2xl border border-borda bg-fundo flex flex-col justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div
                        className={`rk-st-card-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          isLight
                            ? 'bg-white border-borda text-sky-600 shadow-sm'
                            : 'bg-[#00a8e1]/10 border-[#00a8e1]/20 text-[#00a8e1]'
                        }`}
                      >
                        <Download size={18} />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-texto">Baixar Backup Local</h4>
                        <p className="text-xs text-opaco mt-0.5 leading-relaxed">
                          Gera um arquivo <code className="font-mono">.json</code> completo com toda a sua base atual.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportLocalBackup}
                      disabled={!!busyAction}
                      className={`rk-gm-btn-primary w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-50 ${
                        isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'
                      }`}
                    >
                      {busyAction === 'export_backup' ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Download size={14} />
                      )}
                      {busyAction === 'export_backup' ? 'Gerando Arquivo...' : 'Baixar Backup'}
                    </button>
                  </div>

                  <div className="rk-st-card p-5 rounded-2xl border border-borda bg-fundo flex flex-col justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div
                        className={`rk-st-card-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                          isLight
                            ? 'bg-white border-borda text-sky-600 shadow-sm'
                            : 'bg-[#00a8e1]/10 border-[#00a8e1]/20 text-[#00a8e1]'
                        }`}
                      >
                        <Upload size={18} />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-texto">Importar Backup Local</h4>
                        <p className="text-xs text-opaco mt-0.5 leading-relaxed">
                          Restaura o StudyKing exatamente ao estado salvo em um arquivo de backup.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => backupFileInputRef.current?.click()}
                      disabled={!!busyAction}
                      className={`rk-gm-btn-ghost w-full py-2.5 px-4 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                        isLight
                          ? 'bg-white border-borda text-texto hover:border-sky-400 hover:text-sky-600 shadow-sm'
                          : 'bg-superficie border-borda text-texto hover:border-[#00a8e1]/50 hover:text-[#00a8e1]'
                      }`}
                    >
                      {busyAction === 'import_backup' ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Upload size={14} />
                      )}
                      {busyAction === 'import_backup' ? 'Restaurando...' : 'Importar Backup'}
                    </button>
                  </div>
                </div>

                {/* AGENDAMENTO DE BACKUP AUTOMÁTICO */}
                <div className="rk-st-card p-5 rounded-2xl border border-borda bg-fundo flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Clock size={16} className={`rk-st-accent-icon shrink-0 ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                      <div>
                        <h4 className="font-bold text-sm text-texto">Backup Automático Periódico</h4>
                        <p className="text-[11px] text-opaco">
                          Quando o prazo vencer, o app cria automaticamente uma cópia de segurança ao abrir.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Seletor de Frequência */}
                  <div className="rk-st-seg-wrap grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-superficie p-1.5 rounded-xl border border-borda">
                    {(
                      [
                        { id: 'off', label: 'Desativado' },
                        { id: 'daily', label: 'Diário' },
                        { id: 'weekly', label: 'Semanal' },
                        { id: 'monthly', label: 'Mensal' },
                      ] as { id: AutoBackupFrequency; label: string }[]
                    ).map((opt) => {
                      const active = backupCfg.frequency === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          onClick={() => handleUpdateBackupFrequency(opt.id)}
                          className={`rk-st-seg-btn py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            active
                              ? isLight
                                ? 'bg-sky-600 text-white shadow-sm'
                                : 'bg-[#00a8e1] text-white'
                              : 'text-opaco hover:text-texto'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Opção de Download Automático + Status do Último Backup */}
                  {backupCfg.frequency !== 'off' && (
                    <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
                      <span className="text-xs text-opaco leading-snug">
                        Baixar arquivo <code className="font-mono text-texto">.json</code> automaticamente ao vencer o período (no Android salva em <span className="text-texto font-semibold">Documentos/StudyKing_Backups</span>)
                      </span>
                      <input
                        type="checkbox"
                        checked={backupCfg.autoDownloadFile}
                        onChange={handleToggleAutoDownload}
                        className={`rk-st-range w-4 h-4 rounded shrink-0 cursor-pointer ${
                          isLight ? 'accent-sky-600' : 'accent-[#00a8e1]'
                        }`}
                      />
                    </label>
                  )}

                  {/* Rodapé informativo do último backup / snapshot interno */}
                  <div className="pt-3 border-t border-borda flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-opaco">
                    <div>
                      {backupCfg.lastBackupAt ? (
                        <span>
                          Último backup:{' '}
                          <strong className="text-texto">
                            {new Date(backupCfg.lastBackupAt).toLocaleString('pt-BR')}
                          </strong>
                          {backupCfg.lastBackupRecords ? ` (${backupCfg.lastBackupRecords} registros)` : ''}
                        </span>
                      ) : (
                        <span>Nenhum backup local realizado ainda neste dispositivo.</span>
                      )}
                    </div>

                    {snapshotMeta && (
                      <button
                        type="button"
                        onClick={handleDownloadLatestSnapshot}
                        disabled={!!busyAction}
                        className={`rk-st-accent-text w-fit text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                          isLight ? 'text-sky-600 hover:text-sky-700' : 'text-[#00a8e1] hover:text-sky-300'
                        }`}
                      >
                        <Download size={12} /> Baixar último snapshot ({snapshotMeta.totalRecords})
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ======================================================= */}
            {/* ABA 4: ZONA DE PERIGO                                   */}
            {/* ======================================================= */}
            {activeTab === 'danger' && (
              <div className="flex flex-col gap-5 max-w-2xl mx-auto pb-8 animate-in fade-in">
                <div>
                  <h3 className="text-base md:text-lg font-black text-texto">Zona de Perigo Global</h3>
                  <p className="text-xs text-opaco mt-0.5">
                    Ações destrutivas que alteram permanentemente seu histórico ou toda a sua base.
                  </p>
                </div>

                <div className="rk-st-card p-5 rounded-2xl border border-borda bg-fundo flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="rk-st-card-icon w-10 h-10 rounded-xl bg-superficie border border-borda text-opaco flex items-center justify-center shrink-0">
                      <RefreshCw size={18} />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-texto">Resetar Estatísticas</h4>
                      <p className="text-xs text-opaco mt-0.5 leading-relaxed">
                        Zera ELO, histórico de acertos/erros e revisões FSRS. Suas trilhas, pastas, questões e notas são preservadas.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetStats}
                    disabled={!!busyAction}
                    className={`rk-st-btn-danger-outline w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 disabled:opacity-50 ${
                      isLight
                        ? 'bg-white border-borda text-opaco hover:text-red-600 hover:border-red-200 hover:bg-red-50 shadow-sm'
                        : 'bg-superficie border-borda text-opaco hover:text-red-400 hover:border-red-500/30 hover:bg-red-500/10'
                    }`}
                  >
                    {busyAction === 'reset_stats' ? 'Resetando...' : 'Resetar Estatísticas'}
                  </button>
                </div>

                <div
                  className={`rk-st-danger-card p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isLight
                      ? 'bg-red-50/60 border-red-200'
                      : 'bg-red-500/5 border-red-500/25'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`rk-st-danger-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isLight
                          ? 'bg-white border-red-200 text-red-600'
                          : 'bg-red-500/10 border-red-500/30 text-red-400'
                      }`}
                    >
                      <AlertTriangle size={18} />
                    </div>
                    <div>
                      <h4 className={`font-bold text-sm ${isLight ? 'text-red-700' : 'text-red-400'}`}>
                        Zerar Sistema Inteiro
                      </h4>
                      <p className="text-xs text-opaco mt-0.5 leading-relaxed">
                        Apaga permanentemente todas as trilhas, cadernos, pastas, questões, flashcards, agenda e estatísticas. Irreversível.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleWipeSystem}
                    disabled={!!busyAction}
                    className={`rk-st-btn-danger w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold text-white transition-all cursor-pointer shrink-0 shadow-sm disabled:opacity-50 ${
                      isLight ? 'bg-red-600 hover:bg-red-700' : 'bg-red-600/90 hover:bg-red-500'
                    }`}
                  >
                    {busyAction === 'wipe_all' ? 'Apagando...' : 'Zerar Tudo'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}