'use client';

import React, { useState, useEffect, useRef, startTransition } from 'react';
import { Crown, Play, History, Target, Zap, Timer, Network, Search, User, ChevronRight, Loader2, FolderOpen, ArrowLeft, PlusCircle, UploadCloud, Folder, GripVertical, Settings2, Plus, FolderPlus, X, FileText, MoreVertical, Trash2, Edit2, PencilLine, LayoutGrid, List, ArrowDownAZ, ArrowUpZA, Clock, Copy, ArrowRightLeft, CheckSquare, Square, MapPin, CalendarDays, BarChart2, BookOpen, AlertCircle, Sun, Moon, Filter, BrainCircuit, Pin, Palette, Check, Gamepad2, Headphones } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Q } from '@nozbe/watermelondb'; // MÁGICA: O motor de busca offline
import { database } from '../database'; // MÁGICA: O banco local
import TrackPlannerModal from './TrackPlannerModal';
import TrackPerformancePanel from './TrackPerformancePanel';
import NotebookPerformancePanel from './NotebookPerformancePanel'; // <--- NOVO 
import MindMapViewer from './MindMapViewer';
import NotesViewer from './NotesViewer';
import SettingsModal from './SettingsModal';
import HomePerformanceDashboard from './HomePerformanceDashboard';
import { initReadingPreferences } from '../utils/readingPreferences';
import { initPlayerSkinPreferences } from '../utils/playerSkins';
import GamifiedTrackMap from './GamifiedTrackMap';
import NobAudioReviewModal, { AudioReviewConfig } from './NobAudioReviewModal';
import { markPreferenceDirty } from '../utils/cloudPreferences';
import {
  SYSTEM_THEMES,
  SystemThemeId,
  loadSystemTheme,
  saveAndApplySystemTheme,
  initSystemTheme,
} from '../utils/systemThemes';
import { SystemEngines } from '../utils/systemEngines'; 
import { getDueFlashcardsQueue, getErrorNotebookQueue } from '../utils/studyQueueEngine'; 
import { AlertTriangle, RefreshCw } from 'lucide-react'; 

interface DashboardProps {
  activeTrack: string | null;
  onSelectTrack: (trackId: string | null) => void;
  onOpenModule: (module: string, context?: any) => void;
  onQuickStart: (module: string, folderType: string, folderId: string, extraConfig?: any) => void;
}

type FolderNode = { id: string; name: string; type: 'discipline' | 'topic' | 'subtopic' | 'notebook'; discipline_id?: string };

const stripFormat = (text: string | undefined | null) => {
  if (!text) return '';
  return text
    .replace(/<[^>]*>?/gm, '')    
    .replace(/(\*\*|~~|__)/g, '') 
    .trim();
};

// =========================================================================
// CONTROLES PRÁTICOS DO CABEÇALHO "QG REAL" (APENAS MOBILE)
// Ajuste os valores abaixo para calibrar altura, posição e foco das fotos:
// =========================================================================
const MOBILE_HERO_CONFIG = {
  alturaMinimaPx: 290,               // antes: 330 (reduz a folga acima da tag em telas menores)
  alturaIdealTelaVh: 38,             // antes: 42  (aproxima a tag do relógio proporcionalmente)
  alturaMaximaPx: 335,               // antes: 410 (evita excesso de espaço no topo em telas altas)
  distanciaXpDaBordaInferiorPx: 22,  // mantém a distância exata abaixo dos ícones de XP
  distanciaMinimaDoTopoPx: 56,       // antes: 72  (trava mínima logo abaixo do relógio, que termina em ~48px)
  focoImagemMobile: '64% 20%',
};

export default function Dashboard({ activeTrack, onSelectTrack, onOpenModule, onQuickStart }: DashboardProps) {
  
  const [isMounted, setIsMounted] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [systemTheme, setSystemTheme] = useState<SystemThemeId>('dark');
const [isThemePickerOpen, setIsThemePickerOpen] = useState(false);

const handleSelectSystemTheme = (nextId: SystemThemeId) => {
  const meta = saveAndApplySystemTheme(nextId);
  setSystemTheme(meta.id);
  setTheme(meta.basePolarity);
  setIsThemePickerOpen(false);
};
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'map'>(() => {
    if (typeof window !== 'undefined') return (sessionStorage.getItem('reino_viewMode') as 'grid' | 'list' | 'map') || 'grid';
    return 'grid';
  });
  const [folderPath, setFolderPath] = useState<FolderNode[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem('reino_folderPath');
      if (saved) {
        try { return JSON.parse(saved); } catch(e) { return []; }
      }
    }
    return [];
  });
  
  const [searchFilters, setSearchFilters] = useState<string[]>(['multiple_choice', 'true_false', 'flashcard', 'mindmap', 'note']);
  const [isSearchFilterOpen, setIsSearchFilterOpen] = useState(false);

  // Refs de Estado para o Botão "Voltar" Nativo Funcionar Perfeitamente
  const activeTrackRef = useRef(activeTrack);
  const folderPathRef = useRef(folderPath);

  useEffect(() => { activeTrackRef.current = activeTrack; }, [activeTrack]);

  // MÁGICA: Escuta de Navegação Externa (Ex: Clicks no Bottom Menu da Agenda)
  useEffect(() => {
    const processNavigation = (dest: string) => {
      // MÁGICA: Limpeza rigorosa do Módulo de Itens (selectedCategory)
      const resetCategory = () => { setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); };

      if (dest === 'home') {
        setIsGlobalPerformanceMode(false);
        onSelectTrack(null); setFolderPath([]); setIsAttentionMode(false); setIsNotebookMode(false);
        sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); resetCategory();
      } else if (dest === 'notebooks') {
        setIsGlobalPerformanceMode(false);
        onSelectTrack(null); setFolderPath([]); setIsAttentionMode(false); setIsNotebookMode(true);
        sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); resetCategory();
      } else if (dest === 'attention') {
        setIsGlobalPerformanceMode(false);
        onSelectTrack(null); setFolderPath([]); setIsNotebookMode(false); setIsAttentionMode(true);
        sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); resetCategory();
      } else if (dest === 'create') {
        setIsAddMenuOpen(true);
      } else if (dest === 'import') {
        onOpenModule('importer_mass');
      } else if (dest === 'play') {
        // Futura ação secreta do botão Play
      }
    };

    const handleExternalNavigation = (e: any) => processNavigation(e.detail);
    window.addEventListener('reino_navigation', handleExternalNavigation);

    // === MÁGICA: ESCUTA O GRITO DO NOB PARA TELETRANSPORTE (IMAGENS PENDENTES) ===
    const handleForceImporter = () => onOpenModule('importer_mass');
    window.addEventListener('reino_force_open_importer', handleForceImporter);

    // O SEGREDO DA FLUIDEZ: Lê o correio deixado pela Agenda caso o Dashboard estivesse desmontado
    const pendingNav = sessionStorage.getItem('reino_pending_navigation');
    if (pendingNav) {
      sessionStorage.removeItem('reino_pending_navigation');
      setTimeout(() => processNavigation(pendingNav), 10); // setTimeout garante a montagem antes do re-render
    }

    return () => {
      window.removeEventListener('reino_navigation', handleExternalNavigation);
      window.removeEventListener('reino_force_open_importer', handleForceImporter);
    };
  }, [onSelectTrack, onOpenModule]);

  useEffect(() => { folderPathRef.current = folderPath; }, [folderPath]);

  useEffect(() => {
    setIsMounted(true);
    const activeMeta = initSystemTheme();
    setSystemTheme(activeMeta.id);
    setTheme(activeMeta.basePolarity);
    const savedPinned = localStorage.getItem('reino_pinned_track_id');
    if (savedPinned) setPinnedTrackId(savedPinned);
    initReadingPreferences();
    initPlayerSkinPreferences();

    // ⚓ MÁGICA: FORÇA O RETRATO VIA HARDWARE SEMPRE QUE O DASHBOARD MONTAR (SILENCIOSAMENTE)
    const forcePortrait = async () => {
      try {
        const { ScreenOrientation } = await import('@capacitor/screen-orientation');
        await ScreenOrientation.lock({ orientation: 'portrait' });
      } catch(e) {}
    };
    forcePortrait();
  }, []);

  useEffect(() => {
    const onThemeSync = (e: Event) => {
      const detail = (e as CustomEvent<{ systemTheme?: SystemThemeId; basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.systemTheme) setSystemTheme(detail.systemTheme);
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    const onPinnedSync = (e: Event) => {
      const nextPinned = (e as CustomEvent<string | null>).detail;
      setPinnedTrackId(nextPinned || null);
    };
    window.addEventListener('reino_system_theme_updated', onThemeSync);
    window.addEventListener('reino_pinned_track_updated', onPinnedSync);
    return () => {
      window.removeEventListener('reino_system_theme_updated', onThemeSync);
      window.removeEventListener('reino_pinned_track_updated', onPinnedSync);
    };
  }, []);

  // === AGENDADOR DE BACKUP LOCAL AUTOMÁTICO ===
  useEffect(() => {
    const timer = setTimeout(() => {
      import('../utils/localBackup')
        .then(({ checkAndRunAutoBackup }) => checkAndRunAutoBackup())
        .catch(() => {});
    }, 6000); // Aguarda 6s após abrir o app para não disputar com o carregamento inicial
    return () => clearTimeout(timer);
  }, []);

  // INJEÇÃO METATAGS PWA (TELA CHEIA & STATUS BAR) E NATIVO
  useEffect(() => {
    if (!isMounted) return; 
        
    const addMeta = (name: string, content: string) => {
      let meta = document.querySelector(`meta[name="${name}"]`);
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', name);
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', content);
    };

    addMeta('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=0, viewport-fit=cover');
    addMeta('apple-mobile-web-app-capable', 'yes');
    addMeta('apple-mobile-web-app-status-bar-style', 'black-translucent');
    // O motor systemThemes.ts já cuida de data-theme, data-system-theme e theme-color
    // === COMANDO NATIVO PARA TELA CHEIA (EDGE-TO-EDGE) ===
    const configureNativeStatusBar = async () => {
      try {
        const { StatusBar } = await import('@capacitor/status-bar');
        await StatusBar.setOverlaysWebView({ overlay: true });
        await StatusBar.hide();
      } catch (err) { }
    };
    configureNativeStatusBar();
  }, [theme, isMounted]);

  const assetPrefix = process.env.NEXT_PUBLIC_BASE_PATH || '';
const bgImages = [
  `${assetPrefix}/bg-dashboard.jpg`,
  `${assetPrefix}/bg-dashboard-2.jpg`,
  `${assetPrefix}/bg-dashboard-3.jpg`,
  `${assetPrefix}/bg-dashboard-4.jpg`,
  `${assetPrefix}/bg-dashboard-5.jpg`,
  `${assetPrefix}/bg-dashboard-6.jpg`
];
  const [bgIndex, setBgIndex] = useState(0);

  useEffect(() => {
    if (bgImages.length <= 1) return;
    const interval = setInterval(() => { setBgIndex(prev => (prev + 1) % bgImages.length); }, 60000); 
    return () => clearInterval(interval);
  }, []);

  const [clock, setClock] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [tracks, setTracks] = useState<any[]>([]);

  const [pinnedTrackId, setPinnedTrackId] = useState<string | null>(null);
  const [plannerRefreshKey, setPlannerRefreshKey] = useState(0);
  const tracksCarouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePlannerUpdated = () => setPlannerRefreshKey(prev => prev + 1);
    window.addEventListener('reino_planner_updated', handlePlannerUpdated);
    return () => window.removeEventListener('reino_planner_updated', handlePlannerUpdated);
  }, []);

  const [currentFolders, setCurrentFolders] = useState<any[]>([]);
  const [currentFiles, setCurrentFiles] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isOrganizeMenuOpen, setIsOrganizeMenuOpen] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isNewFolderModalOpen, setIsNewFolderModalOpen] = useState(false);
  const [promptConfig, setPromptConfig] = useState<{isOpen: boolean, title: string, placeholder: string, value: string, onConfirm: (val: string) => void}>({isOpen: false, title: '', placeholder: '', value: '', onConfirm: () => {}});
  const [newFolderName, setNewFolderName] = useState('');
  const [isTrackPlannerOpen, setIsTrackPlannerOpen] = useState(() => {
    if (typeof window !== 'undefined') return sessionStorage.getItem('reino_isTrackPlannerOpen') === 'true';
    return false;
  }); 
  const [isPerformanceModalOpen, setIsPerformanceModalOpen] = useState(() => {
    if (typeof window !== 'undefined') return sessionStorage.getItem('reino_isPerformanceModalOpen') === 'true';
    return false;
  });
  const [isNotebookPerformanceModalOpen, setIsNotebookPerformanceModalOpen] = useState(() => {
    if (typeof window !== 'undefined') return sessionStorage.getItem('reino_isNotebookPerformanceModalOpen') === 'true';
    return false;
  });

  useEffect(() => { sessionStorage.setItem('reino_isTrackPlannerOpen', String(isTrackPlannerOpen)); }, [isTrackPlannerOpen]);
  useEffect(() => { sessionStorage.setItem('reino_isPerformanceModalOpen', String(isPerformanceModalOpen)); }, [isPerformanceModalOpen]);
  useEffect(() => { sessionStorage.setItem('reino_isNotebookPerformanceModalOpen', String(isNotebookPerformanceModalOpen)); }, [isNotebookPerformanceModalOpen]);
  const [mindmapViewerConfig, setMindmapViewerConfig] = useState<{ itemIds: string[] } | null>(null);
  const [noteViewerConfig, setNoteViewerConfig] = useState<{ itemIds: string[] } | null>(null);
  const [audioReviewConfig, setAudioReviewConfig] = useState<AudioReviewConfig | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isDangerMenuOpen, setIsDangerMenuOpen] = useState(false);

  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'az' | 'za'>('az');
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<'question' | 'flashcard' | 'mindmap' | 'note' | null>(() => {
    if (typeof window !== 'undefined') {
      return sessionStorage.getItem('reino_selectedCategory') as any || null;
    }
    return null;
  });
  
  const [isAttentionMode, setIsAttentionMode] = useState(() => typeof window !== 'undefined' ? (sessionStorage.getItem('reino_pending_navigation') === 'attention' || sessionStorage.getItem('reino_isAttentionMode') === 'true') : false);
  const [isNotebookMode, setIsNotebookMode] = useState(() => typeof window !== 'undefined' ? (sessionStorage.getItem('reino_pending_navigation') === 'notebooks' || sessionStorage.getItem('reino_isNotebookMode') === 'true') : false);

  const isAttentionModeRef = useRef(isAttentionMode);
  const isNotebookModeRef = useRef(isNotebookMode);
  
  useEffect(() => { 
    isAttentionModeRef.current = isAttentionMode; 
    sessionStorage.setItem('reino_isAttentionMode', String(isAttentionMode));
  }, [isAttentionMode]);
  
  useEffect(() => { 
    isNotebookModeRef.current = isNotebookMode; 
    sessionStorage.setItem('reino_isNotebookMode', String(isNotebookMode));
  }, [isNotebookMode]);

  const breadcrumbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = breadcrumbRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    });
  }, [folderPath, activeTrack, isNotebookMode, isAttentionMode]);

  const [isGlobalPerformanceMode, setIsGlobalPerformanceMode] = useState(() =>
    typeof window !== 'undefined' ? sessionStorage.getItem('reino_isGlobalPerformanceMode') === 'true' : false
  );

  useEffect(() => {
    sessionStorage.setItem('reino_isGlobalPerformanceMode', String(isGlobalPerformanceMode));
  }, [isGlobalPerformanceMode]);

  // A MÁGICA: Restaura a trilha instantaneamente, independentemente da profundidade da pasta
  useEffect(() => {
    if (!activeTrack && !isNotebookMode && !isAttentionMode && !isGlobalPerformanceMode) {
      const savedTrack = sessionStorage.getItem('reino_activeTrack');
      if (savedTrack) onSelectTrack(savedTrack);
    } else if (activeTrack) {
      sessionStorage.setItem('reino_activeTrack', activeTrack);
    }
  }, [activeTrack, isNotebookMode, isAttentionMode, isGlobalPerformanceMode, onSelectTrack]);

  const [moveCopyModal, setMoveCopyModal] = useState<{isOpen: boolean, action: 'move'|'copy', items: any[]}>({isOpen: false, action: 'move', items: []});
  // === ESTADO DE CONTROLE DE DESTINO ===
  const [destMode, setDestMode] = useState<'tracks' | 'notebooks'>('tracks'); 
  const [destPath, setDestPath] = useState<any[]>([]); 
  const [destFolders, setDestFolders] = useState<any[]>([]);
  const [destLoading, setDestLoading] = useState(false);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  const [userProfile, setUserProfile] = useState<{ elo: number; questions: number; flashcards: number; patenta: string } | null>(null);

  const statesRef = useRef({
 moveCopyModal, isNewFolderModalOpen, promptConfig, activeMenu, isAddMenuOpen, 
 isOrganizeMenuOpen, isSelectionMode, isUserMenuOpen, isDangerMenuOpen,
 isTrackPlannerOpen, isPerformanceModalOpen, isNotebookPerformanceModalOpen, mindmapViewerConfig, isGlobalPerformanceMode, noteViewerConfig, audioReviewConfig, folderPath, selectedCategory, searchQuery, viewMode
 });

 useEffect(() => {
 statesRef.current = {
 moveCopyModal, isNewFolderModalOpen, promptConfig, activeMenu, isAddMenuOpen, 
 isOrganizeMenuOpen, isSelectionMode, isUserMenuOpen, isDangerMenuOpen,
 isTrackPlannerOpen, isPerformanceModalOpen, isNotebookPerformanceModalOpen, mindmapViewerConfig, isGlobalPerformanceMode, noteViewerConfig, audioReviewConfig, folderPath, selectedCategory, searchQuery, viewMode
 };
 });

  useEffect(() => {
    window.history.pushState({ noBackExitsApp: true }, '');
    let isComponentMounted = true; 
    
    const closeLayers = () => {
      if (document.body.classList.contains('global-modal-open')) return true;
      const s = statesRef.current;
      
      if (s.moveCopyModal.isOpen) { setMoveCopyModal({ ...s.moveCopyModal, isOpen: false }); return true; }
      if (s.isNewFolderModalOpen) { setIsNewFolderModalOpen(false); return true; }
      if (s.promptConfig.isOpen) { setPromptConfig({ ...s.promptConfig, isOpen: false }); return true; }
      if (s.activeMenu) { setActiveMenu(null); return true; }
      if (s.isAddMenuOpen) { setIsAddMenuOpen(false); return true; }
      if (s.isOrganizeMenuOpen) { setIsOrganizeMenuOpen(false); return true; }
      if (s.isSelectionMode) { setIsSelectionMode(false); setSelectedIds([]); return true; }
      if (s.isUserMenuOpen) { setIsUserMenuOpen(false); return true; }
      if (s.isDangerMenuOpen) { setIsDangerMenuOpen(false); return true; }
      if (s.isTrackPlannerOpen) { setIsTrackPlannerOpen(false); return true; }
      if (s.isPerformanceModalOpen) { setIsPerformanceModalOpen(false); return true; }
      if (s.isNotebookPerformanceModalOpen) { setIsNotebookPerformanceModalOpen(false); return true; }
      if (s.mindmapViewerConfig) { setMindmapViewerConfig(null); return true; }
      if (s.noteViewerConfig) { setNoteViewerConfig(null); return true; }
      if (s.audioReviewConfig) { setAudioReviewConfig(null); return true; }
      if (s.isGlobalPerformanceMode) { setIsGlobalPerformanceMode(false); return true; }
      
      if (s.viewMode === 'map') { setViewMode('grid'); return true; }
      
      // === PROTEÇÃO DE ROTA NATIVA (Limpa Abas e Pesquisas) ===
      if (s.searchQuery) { setSearchQuery(''); return true; }
      
      if (s.selectedCategory) {
        setSelectedCategory(null);
        sessionStorage.removeItem('reino_selectedCategory');
        return true;
      }
      
      if (s.folderPath.length > 0) { setFolderPath(prev => prev.slice(0, -1)); return true; }
      return false;
    };

    const handlePopState = (e: PopStateEvent) => {
      let handled = closeLayers();
      setTimeout(() => {
        if (!handled) {
          if (activeTrackRef.current || isAttentionModeRef.current || isNotebookModeRef.current) {
            onSelectTrack(null);
            setIsAttentionMode(false);
            setIsNotebookMode(false);
            // CRÍTICO: Limpa a memória para o sistema não forçar a volta na renderização seguinte!
            sessionStorage.removeItem('reino_activeTrack');
            sessionStorage.removeItem('reino_folderPath');
            handled = true;
          }
        }
        if (handled) {
          window.history.pushState({ noBackExitsApp: true }, '');
        } else {
          window.history.back(); 
        }
      }, 10);
    };
    
    window.addEventListener('popstate', handlePopState);

    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        const listener = await App.addListener('backButton', () => {
          let handled = closeLayers();
          setTimeout(() => {
            if (!handled) {
              if (activeTrackRef.current || isAttentionModeRef.current || isNotebookModeRef.current) {
                onSelectTrack(null);
                setIsAttentionMode(false);
                setIsNotebookMode(false);
                // CRÍTICO: Limpa a memória para o sistema não forçar a volta na renderização seguinte!
                sessionStorage.removeItem('reino_activeTrack');
                sessionStorage.removeItem('reino_folderPath');
                handled = true;
              }
            }
            if (!handled) {
              App.exitApp();
            }
          }, 10);
        });

        if (!isComponentMounted) {
          listener.remove();
        } else {
          nativeListener = listener;
        }
      } catch (err) { }
    };
    setupNativeBack();

    return () => {
      isComponentMounted = false; 
      window.removeEventListener('popstate', handlePopState);
      if (nativeListener) {
        nativeListener.remove();
      }
    };
  }, [onSelectTrack]);

  // =======================================================
  // MOTOR DE SINCRONIZAÇÃO AUTOMÁTICA EM SEGUNDO PLANO
  // =======================================================
  useEffect(() => {
    let syncInterval: NodeJS.Timeout;

    const runBackgroundSync = async () => {
      try {
        const { syncDatabase } = await import('../database/sync');
        await syncDatabase();
        console.log("Auto-Sync executado silenciosamente.");
      } catch (err) {
        console.error("Falha no Auto-Sync em segundo plano:", err);
      }
    };

    // 1. Sincroniza imediatamente quando o Dashboard abre
    runBackgroundSync();

    // 2. Continua sincronizando a cada 3 minutos (180.000 ms) silenciosamente
    syncInterval = setInterval(runBackgroundSync, 180000);

    // 3. Sincroniza sempre que o usuário voltar pro app (minimizar e abrir)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runBackgroundSync();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(syncInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);


  // === CIRURGIA 1: Lendo Status do Usuário do SQLite ===
  useEffect(() => {
    async function fetchUserStats() {
      try {
        const dataArray = await database.get('user_stats').query().fetch();
        const data = dataArray.length > 0 ? dataArray[0] : null;

        if (data) {
          const elo = (data as any).globalElo || 1000;
          let patente = 'Iniciante';
          if (elo >= 1200) patente = 'Intermediário';
          if (elo >= 1400) patente = 'Avançado';
          if (elo >= 1600) patente = 'Mestre';
          if (elo >= 1800) patente = 'Grão-Mestre';

          setUserProfile({
            elo: elo,
            questions: (data as any).totalQuestionsAnswered || 0,
            flashcards: (data as any).totalFlashcardsReviewed || 0,
            patenta: patente
          });
        }
      } catch (err) {
        console.error("Erro ao buscar estatísticas do usuário local:", err);
      }
    }
    fetchUserStats();
  }, [activeTrack, plannerRefreshKey]);

  const [dailyMissions, setDailyMissions] = useState({
    dueFlashcards: 0,
    missedQuestions: 0,
    recommendedMindmaps: 0,
    recommendedMindmapIds: [] as string[],
    recommendedNotes: 0,
    recommendedNoteIds: [] as string[],
    topicsForToday: [] as string[]
  });

  // === CIRURGIA 4: Lendo Missões Diárias do SQLite ===
  useEffect(() => {
    async function fetchDailyMissions() {
      try {
        const now = new Date();
        const nowTime = now.getTime();
        now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
        const todayStr = now.toISOString().split('T')[0];

        // 0. Identificando trilhas com plano pausado
        const allPlans = await database.get('study_plans').query().fetch();
        const pausedTrackIds = new Set<string>();
        allPlans.forEach((p: any) => {
          try {
            const wp = typeof p.weeklyPlan === 'string' ? JSON.parse(p.weeklyPlan) : p.weeklyPlan;
            if (wp?._paused && p.trackId) pausedTrackIds.add(p.trackId);
          } catch {}
        });

        // 1. Buscando Tarefas de Hoje (ignorando trilhas pausadas)
        let plannerConditions = [
          Q.where('scheduled_date', todayStr),
          Q.where('is_completed', false)
        ];
        if (activeTrack) plannerConditions.push(Q.where('track_id', activeTrack));
        const rawTodaysTasks = await database.get('planner_tasks').query(...plannerConditions).fetch();
        const todaysTasks = rawTodaysTasks.filter((t: any) => !t.trackId || !pausedTrackIds.has(t.trackId));
        let topicsToday = todaysTasks.map((t: any) => t.topicId).filter(Boolean);

        // 2. Buscando Flashcards Atrasados (via Motor Oficial FSRS)
        const { totalDue: fCount } = await getDueFlashcardsQueue({ trackId: activeTrack });

        // 3. Buscando Caderno de Erros Local (via Motor Oficial com Quitação Automática)
        const { items: wrongQuestions } = await getErrorNotebookQueue({ trackId: activeTrack });
        const errorIds = wrongQuestions.map((q: any) => q.id);
        const weakFolders = new Set<string>();

        wrongQuestions.forEach((q: any) => {
          weakFolders.add(`${q.disciplineId || 'null'}|${q.topicId || 'null'}`);
        });

        // 4. Buscando Tarefas Atrasadas da Agenda Local
        let delayedConditions = [
          Q.where('is_completed', false),
          Q.where('scheduled_date', Q.lt(todayStr))
        ];
        if (activeTrack) delayedConditions.push(Q.where('track_id', activeTrack));
        const rawDelayedTasks = await database.get('planner_tasks').query(...delayedConditions).fetch();
        const delayedTasks = rawDelayedTasks.filter((t: any) => !t.trackId || !pausedTrackIds.has(t.trackId));
        const delayedTopics = delayedTasks.map((t: any) => t.topicId).filter(Boolean);

        let mCount = 0; let mindmapIds: string[] = [];
        let nCount = 0; let noteIds: string[] = [];

        if (weakFolders.size > 0 || delayedTopics.length > 0) {
           const allMindmaps = await database.get('questions').query(Q.where('type', 'mindmap')).fetch();
           const recommendedMindmaps = allMindmaps.filter((m: any) => {
              const mapSignature = `${m.disciplineId || 'null'}|${m.topicId || 'null'}`;
              return weakFolders.has(mapSignature) || (m.topicId && delayedTopics.includes(m.topicId));
           });
           mindmapIds = recommendedMindmaps.map((m: any) => m.id);
           mCount = mindmapIds.length;

           const allNotes = await database.get('questions').query(Q.where('type', 'note')).fetch();
           const recommendedTheoryNotes = allNotes.filter((n: any) => {
              const noteSignature = `${n.disciplineId || 'null'}|${n.topicId || 'null'}`;
              return weakFolders.has(noteSignature) || (n.topicId && delayedTopics.includes(n.topicId));
           });
           noteIds = recommendedTheoryNotes.map((n: any) => n.id);
           nCount = noteIds.length;
        }

        setDailyMissions({ 
          dueFlashcards: fCount, missedQuestions: errorIds.length, 
          recommendedMindmaps: mCount, recommendedMindmapIds: mindmapIds, 
          recommendedNotes: nCount, recommendedNoteIds: noteIds,
          topicsForToday: topicsToday 
        });

      } catch (err) { console.error("Erro ao buscar missões diárias offline", err); }
    }
    fetchDailyMissions();
  }, [activeTrack, plannerRefreshKey]);

  // === CIRURGIA 3: Smart Play Lendo do Banco Offline ===
  const handleSmartPlay = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setIsLoading(true);

    try {
      const now = new Date();
      now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      const todayStr = now.toISOString().split('T')[0];
      
      let conditions = [Q.where('scheduled_date', todayStr), Q.where('is_completed', false)];
      if (activeTrack) conditions.push(Q.where('track_id', activeTrack));
      
      const allPlans = await database.get('study_plans').query().fetch();
      const pausedTrackIds = new Set<string>();
      allPlans.forEach((p: any) => {
        try {
          const wp = typeof p.weeklyPlan === 'string' ? JSON.parse(p.weeklyPlan) : p.weeklyPlan;
          if (wp?._paused && p.trackId) pausedTrackIds.add(p.trackId);
        } catch {}
      });

      const rawTasks = await database.get('planner_tasks').query(...conditions).fetch();
      const tasks = rawTasks.filter((t: any) => !t.trackId || !pausedTrackIds.has(t.trackId));
      
      const discMap = new Map();
      
      // Mágica para pegar o nome da disciplina no offline
      for (const t of (tasks as any[])) {
         if (!t.disciplineId) continue;
         if (!discMap.has(t.disciplineId)) {
            // Consulta manual do nome (Já que o join é diferente no Watermelon)
            const dRecord = await database.get('disciplines').find(t.disciplineId).catch(() => null);
            discMap.set(t.disciplineId, { discId: t.disciplineId, discName: (dRecord as any)?.name || 'Geral', taskIds: [], topicIds: [] });
         }
         const d = discMap.get(t.disciplineId);
         d.taskIds.push(t.id);
         if (t.topicId) d.topicIds.push(t.topicId);
      }

      const queue = Array.from(discMap.values());
      
      if (queue.length > 0) {
         onQuickStart('simulado_misto', 'smart_mix', JSON.stringify({ queue, currentIndex: 0 }));
      } else {
         if (dailyMissions.dueFlashcards > 0 || dailyMissions.missedQuestions > 0) {
            onQuickStart('simulado_misto', 'smart_mix', JSON.stringify({ 
               queue: [{ discId: 'geral', discName: 'Revisões e Erros Pendentes', taskIds: [], topicIds: [], isFallback: true }], 
               currentIndex: 0 
            }));
         } else {
            alert("Sua grade está limpa por hoje e não há revisões atrasadas! Aproveite para descansar ou adiantar matérias na Agenda.");
         }
      }
    } catch (err) { console.error("Erro ao gerar Smart Mix offline:", err); }
    setIsLoading(false);
  };


  useEffect(() => { sessionStorage.setItem('reino_viewMode', viewMode); }, [viewMode]);
  useEffect(() => { sessionStorage.setItem('reino_folderPath', JSON.stringify(folderPath)); }, [folderPath]);

  useEffect(() => { 
    // MÁGICA: Se o NOB deixou um bilhete pedindo para abrir um módulo, nós abrimos!
    const pendingCategory = sessionStorage.getItem('reino_pending_category');
    if (pendingCategory) {
      setSelectedCategory(pendingCategory as 'question' | 'flashcard' | 'mindmap' | 'note');
      sessionStorage.setItem('reino_selectedCategory', pendingCategory);
      sessionStorage.removeItem('reino_pending_category');
    } else {
      // Modificação crítica: Garante que a tela reflita exatamente o que está ou não no cache!
      const savedCat = sessionStorage.getItem('reino_selectedCategory');
      if (savedCat) {
        setSelectedCategory(savedCat as any);
      } else {
        setSelectedCategory(null);
      }
    }
    
    setIsSelectionMode(false);
    setSelectedIds([]);
  }, [folderPath]);

  // Grava na sessão toda vez que o usuário alternar manualmente de aba
  useEffect(() => {
    if (selectedCategory) {
      sessionStorage.setItem('reino_selectedCategory', selectedCategory);
    } else {
      sessionStorage.removeItem('reino_selectedCategory');
    }
  }, [selectedCategory]);

  useEffect(() => {
    const closeMenus = () => { setActiveMenu(null); };
    if (activeMenu) { document.addEventListener('click', closeMenus); }
    return () => document.removeEventListener('click', closeMenus);
  }, [activeMenu]);

  useEffect(() => {
    const updateClock = () => setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    updateClock();
    const interval = setInterval(updateClock, 60000);
    return () => clearInterval(interval);
  }, []);

  // === CIRURGIA 5: Buscando as Trilhas Raiz ===
  useEffect(() => {
    async function fetchTracks() {
      try {
        const tData = await database.get('tracks').query(Q.sortBy('created_at', Q.asc)).fetch();
        setTracks(tData.map((t: any) => ({ id: t.id, name: t.name, created_at: t.createdAt })));
      } catch (error) { console.error("Erro Tracks Offline", error); }
    }
    fetchTracks();
  }, [plannerRefreshKey]);

  // === CIRURGIA 6: O Core do Diretório Híbrido Lendo do Offline ===
  useEffect(() => {
    async function fetchFolderContents() {
      // O NOSSO DESEMBALADOR A VÁCUO
      const parseContent = (c: any) => {
        if (!c) return null;
        try { return typeof c === 'string' ? JSON.parse(c) : c; } catch(e) { return null; }
      };

      // MÁGICA: Puxador de Datas Universal (Suporta o modelo ORM ou o Raw do WatermelonDB)
      const getCreationTime = (item: any) => item.createdAt || item._raw?.created_at || item.created_at || new Date().toISOString();

      if (isAttentionMode) {
        setIsLoading(true);
        try {
          const questions = await database.get('questions').query(Q.where('is_attention', true)).fetch();
          const formatted = questions.map((q: any) => ({ 
             id: q.id, type: q.type, content: parseContent(q.content), name: q.name, discipline_id: q.disciplineId, topic_id: q.topicId,
             created_at: getCreationTime(q),
             _itemType: q.type === 'mindmap' ? 'mindmap' : q.type === 'note' ? 'note' : q.type === 'flashcard' ? 'flashcard' : 'question' 
          }));
          setCurrentFolders([]); setCurrentFiles(formatted);
        } catch(err) { console.error(err); }
        setIsLoading(false);
        return;
      }

      if (isNotebookMode) {
        setIsLoading(true);
        try {
          if (folderPath.length === 0) {
            const notebooks = await database.get('notebooks').query(Q.where('parent_id', null), Q.sortBy('name', Q.asc)).fetch();
            setCurrentFolders(notebooks.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook', created_at: getCreationTime(d) })));
            setCurrentFiles([]);
          } else {
            const currentFolder = folderPath[folderPath.length - 1];
            const subFolders = await database.get('notebooks').query(Q.where('parent_id', currentFolder.id), Q.sortBy('name', Q.asc)).fetch();
            setCurrentFolders(subFolders.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook', created_at: getCreationTime(d) })));

            const nItems = await database.get('notebook_items').query(Q.where('notebook_id', currentFolder.id)).fetch();
            const itemIds = nItems.map((ni: any) => ni.itemId);
            
            if (itemIds.length > 0) {
               const linkedQuestions = await database.get('questions').query(Q.where('id', Q.oneOf(itemIds))).fetch();
               const formattedFiles = linkedQuestions.map((q: any) => {
                  const linkRef = nItems.find((ni: any) => ni.itemId === q.id);
                  return {
                     id: q.id, type: q.type, content: parseContent(q.content), name: q.name,
                     created_at: getCreationTime(linkRef || q), // Usa a data que o item foi colocado no caderno
                     _notebookLinkId: linkRef?.id, 
                     _itemType: q.type === 'mindmap' ? 'mindmap' : q.type === 'note' ? 'note' : q.type === 'flashcard' ? 'flashcard' : 'question'
                  };
               });
               setCurrentFiles(formattedFiles);
            } else {
               setCurrentFiles([]);
            }
          }
        } catch (err) { console.error(err); }
        setIsLoading(false);
        return;
      }

      if (!activeTrack) return;
      setIsLoading(true);
      try {
        if (folderPath.length === 0) {
          const disciplines = await database.get('disciplines').query(Q.where('track_id', activeTrack)).fetch();
          setCurrentFolders(disciplines.map((d: any) => ({ id: d.id, name: d.name, type: 'discipline', discipline_id: d.id, created_at: getCreationTime(d) })));
          setCurrentFiles([]); 
        } else {
          const currentFolder = folderPath[folderPath.length - 1];
          const disciplineId = currentFolder.type === 'discipline' ? currentFolder.id : currentFolder.discipline_id;
          
          let folderConditions = currentFolder.type === 'discipline' 
            ? [Q.where('discipline_id', currentFolder.id), Q.where('parent_id', null)]
            : [Q.where('parent_id', currentFolder.id)];
            
          const folders = await database.get('topics').query(...folderConditions, Q.sortBy('name', Q.asc)).fetch();
          setCurrentFolders(folders.map((t: any) => ({ id: t.id, name: t.name, type: 'topic', discipline_id: disciplineId, created_at: getCreationTime(t) })));

          let fileConditions = currentFolder.type === 'discipline'
             ? [Q.where('discipline_id', disciplineId as string), Q.where('topic_id', null)]
             : [Q.where('topic_id', currentFolder.id)];
             
          const filesQ = await database.get('questions').query(...fileConditions, Q.where('type', Q.notEq('flashcard'))).fetch();
          const filesF = await database.get('questions').query(...fileConditions, Q.where('type', 'flashcard')).fetch();

          const formattedQ = filesQ.map((q: any) => ({ id: q.id, type: q.type, content: parseContent(q.content), name: q.name, created_at: getCreationTime(q), _itemType: q.type === 'mindmap' ? 'mindmap' : q.type === 'note' ? 'note' : 'question' }));
          const formattedF = filesF.map((f: any) => ({ id: f.id, type: f.type, content: parseContent(f.content), name: f.name, created_at: getCreationTime(f), _itemType: 'flashcard' }));
          
          setCurrentFiles([...formattedQ, ...formattedF]);
        }
      } catch (error: any) { console.error(error); } 
      finally { setIsLoading(false); }
    }
    fetchFolderContents();
  }, [activeTrack, folderPath, isAttentionMode, isNotebookMode, plannerRefreshKey]);

  const sortItems = (items: any[]) => {
    return [...items].sort((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      
      const nameA = stripFormat(a.name || a.content?.prompt || a.content?.front || a.prompt || a.front || '').toLowerCase();
      const nameB = stripFormat(b.name || b.content?.prompt || b.content?.front || b.prompt || b.front || '').toLowerCase();

      if (sortBy === 'newest') return timeB - timeA;
      if (sortBy === 'oldest') return timeA - timeB;
      
      // MÁGICA: Adicionando inteligência 'numeric' para reconhecer que 10 é maior que 2
      if (sortBy === 'az') return nameA.localeCompare(nameB, undefined, { numeric: true, sensitivity: 'base' });
      if (sortBy === 'za') return nameB.localeCompare(nameA, undefined, { numeric: true, sensitivity: 'base' });
      return 0;
    });
  };

  const sortedFolders = sortItems(currentFolders);

  // === MÁGICA 5: Filtra os itens da pasta em tempo real conforme os checkboxes marcados ===
  const filteredCurrentFiles = currentFiles.filter(f => {
    const actualType = f.type || f._itemType;
    const filterType = actualType === 'flashcard' ? 'flashcard' : actualType === 'mindmap' ? 'mindmap' : actualType === 'note' ? 'note' : (actualType === 'true_false' ? 'true_false' : 'multiple_choice');
    return searchFilters.includes(filterType);
  });

  const sortedFiles = sortItems(filteredCurrentFiles);

  const toggleSelection = (id: string) => setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);

  // === MÁGICA: DRAG-TO-SELECT (SELEÇÃO DESLIZANTE NATIVA NO MOBILE) ===
  const dragTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingRef = useRef(false);
  const lastToggledIdRef = useRef<string | null>(null);
  const justFinishedDragRef = useRef(false);

  // Blindagem: limpa qualquer timer ou seleção pendente ao trocar de tela/trilha/aba
  useEffect(() => {
    if (dragTimerRef.current) {
      clearTimeout(dragTimerRef.current);
      dragTimerRef.current = null;
    }
    isDraggingRef.current = false;
    setIsSelectionMode(false);
    setSelectedIds([]);
  }, [activeTrack, isAttentionMode, isNotebookMode, isGlobalPerformanceMode, selectedCategory, viewMode]);

  useEffect(() => {
    return () => {
      if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    };
  }, []);

  const handleItemTouchStart = (e: React.TouchEvent, id: string) => {
    // Ignora toques nas bordas laterais (28px) reservados ao gesto Voltar do Android
    const touchX = e.touches?.[0]?.clientX ?? 100;
    const screenW = typeof window !== 'undefined' ? window.innerWidth : 400;
    if (touchX < 28 || touchX > screenW - 28) return;

    if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    dragTimerRef.current = setTimeout(() => {
      setIsSelectionMode(true);
      isDraggingRef.current = true;
      setSelectedIds(prev => prev.includes(id) ? prev : [...prev, id]);
      lastToggledIdRef.current = id;
      if (typeof window !== 'undefined' && navigator.vibrate) navigator.vibrate(50);
    }, 400);
  };

  const handleItemTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingRef.current) {
      if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
      return;
    }
    
    // Bloqueia o scroll da tela enquanto o dedo escorrega selecionando itens
    if (e.cancelable) e.preventDefault();

    const touch = e.touches[0];
    const element = document.elementFromPoint(touch.clientX, touch.clientY);
    const id = element?.closest('[data-item-id]')?.getAttribute('data-item-id');
    
    if (id && id !== lastToggledIdRef.current) {
      setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
      lastToggledIdRef.current = id;
      if (typeof window !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
    }
  };

  const handleItemTouchEnd = () => {
    if (dragTimerRef.current) clearTimeout(dragTimerRef.current);
    if (isDraggingRef.current) {
      justFinishedDragRef.current = true;
      setTimeout(() => justFinishedDragRef.current = false, 300); // Impede que o clique final desative a pasta sem querer
    }
    isDraggingRef.current = false;
    lastToggledIdRef.current = null;
  };

  const handleSelectAll = () => {
    if (searchQuery.trim().length >= 2) {
      const allIds = searchResults.map(f => f.id);
      if (selectedIds.length === allIds.length && allIds.length > 0) setSelectedIds([]);
      else setSelectedIds(allIds);
      return;
    }
    const filesToConsider = selectedCategory ? sortedFiles.filter(f => f._itemType === selectedCategory) : sortedFiles;
    const allIds = [...sortedFolders.map(f => f.id), ...filesToConsider.map(f => f.id)];
    if (selectedIds.length === allIds.length && allIds.length > 0) setSelectedIds([]);
    else setSelectedIds(allIds);
  };

  // === CIRURGIA 7: Mutação de Trilhas no SQLite ===
  const handleCreateTrack = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPromptConfig({
      isOpen: true,
      title: 'Nova Trilha',
      placeholder: 'Nome da nova Trilha de Estudos...',
      value: '',
      onConfirm: async (val) => {
        try {
          await database.write(async () => {
             const newTrack = await database.get('tracks').create((t: any) => {
                t.name = val.trim();
             });
             setTracks(prev => [...prev, { id: newTrack.id, name: (newTrack as any).name }]);
          });
        } catch (err: any) { alert(`Erro ao criar Trilha localmente: ${err.message}`); }
      }
    });
  };

  const handleRenameTrack = (e: React.MouseEvent, id: string, currentName: string) => {
    e.stopPropagation();
    setPromptConfig({
      isOpen: true,
      title: 'Renomear Trilha',
      placeholder: 'Novo nome da Trilha...',
      value: currentName,
      onConfirm: async (val) => {
        if (val.trim() === currentName) return;
        try {
          await database.write(async () => {
             const track = await database.get('tracks').find(id);
             await track.update((t: any) => { t.name = val.trim(); });
          });
          setTracks(prev => prev.map(t => t.id === id ? { ...t, name: val.trim() } : t));
        } catch (err: any) { alert(`Erro ao renomear localmente: ${err.message}`); }
      }
    });
  };

  const handleTogglePinTrack = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const nextPinned = pinnedTrackId === id ? null : id;
    setPinnedTrackId(nextPinned);
    if (nextPinned) {
      localStorage.setItem('reino_pinned_track_id', nextPinned);
      tracksCarouselRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      localStorage.removeItem('reino_pinned_track_id');
    }
    markPreferenceDirty('pinnedTrackId');
  };

  const handleDeleteTrack = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!window.confirm("CUIDADO: Tem certeza que deseja apagar esta Trilha permanentemente do celular?")) return;
    try {
      await database.write(async () => {
         const track = await database.get('tracks').find(id);
         await track.markAsDeleted();
      });
      setTracks(prev => prev.filter(t => t.id !== id));
      if (pinnedTrackId === id) {
        setPinnedTrackId(null);
        localStorage.removeItem('reino_pinned_track_id');
      }
      if (activeTrack === id) { onSelectTrack(null); sessionStorage.removeItem('reino_activeTrack'); }
    } catch (err: any) { alert(`Erro ao excluir Trilha local: ${err.message}`); }
  };

// === NOVO MOTOR CIRÚRGICO: DEEP FOLDER PLAY ===
  // Garante que o clique na pasta abra estritamente o conteúdo DELA e de suas subpastas diretas.
  const handleDeepFolderPlay = async (e: React.MouseEvent, moduleTarget: string, folderItem: any) => {
    e.stopPropagation();
    setIsLoading(true);
    try {
      let targetItemIds: string[] = [];

      if (isNotebookMode) {
        // Varredura rigorosa para Cadernos
        const allNotebooks = await database.get('notebooks').query().fetch();
        const allLinks = await database.get('notebook_items').query().fetch();
        
        const getSubNbIds = (nbId: string): string[] => {
          // CORREÇÃO: (n as any) para burlar a tipagem estrita do Model do WatermelonDB
          const children = allNotebooks.filter(n => (n as any).parentId === nbId || (n as any)._raw?.parent_id === nbId).map(n => n.id);
          let descendants = [...children];
          children.forEach(c => descendants.push(...getSubNbIds(c)));
          return descendants;
        };

        const idsToScan = [folderItem.id, ...getSubNbIds(folderItem.id)];
        targetItemIds = allLinks.filter((l: any) => idsToScan.includes(l.notebookId || l._raw?.notebook_id)).map((l: any) => l.itemId || l._raw?.item_id).filter(Boolean);

      } else {
        // Varredura rigorosa para Trilhas (Disciplinas e Tópicos)
        const allTopics = await database.get('topics').query().fetch();
        
        const getSubTopIds = (topId: string): string[] => {
          // CORREÇÃO: (t as any) para burlar a tipagem estrita do Model do WatermelonDB
          const children = allTopics.filter(t => (t as any).parentId === topId || (t as any)._raw?.parent_id === topId).map(t => t.id);
          let descendants = [...children];
          children.forEach(c => descendants.push(...getSubTopIds(c)));
          return descendants;
        };

        let idsToScan: string[] = [];
        let conditions = [];

        if (folderItem.type === 'discipline') {
           // CORREÇÃO: (t as any) na busca por disciplineId
           const subTops = allTopics.filter(t => (t as any).disciplineId === folderItem.id || (t as any)._raw?.discipline_id === folderItem.id).map(t => t.id);
           idsToScan = subTops;
           conditions.push(Q.where('discipline_id', folderItem.id));
        } else {
           idsToScan = [folderItem.id, ...getSubTopIds(folderItem.id)];
           conditions.push(Q.where('topic_id', Q.oneOf(idsToScan)));
        }

        const files = await database.get('questions').query(...conditions).fetch();
        targetItemIds = files.map(f => f.id);
      }

      if (targetItemIds.length === 0) {
        setIsLoading(false);
        return alert("Esta pasta e suas subpastas não possuem itens deste tipo para exibir.");
      }

      // Converte os IDs em uma lista segura de strings e envia pro player via custom_list
      const cleanIds = Array.from(new Set(targetItemIds)).join(',');

      // Roteamento inteligente: O MixPlayer (simulados) espera a propriedade "simulado_misto", os outros seus respectivos módulos.
      if (moduleTarget === 'simulados') {
        const mixPayload = JSON.stringify({
          currentIndex: 0,
          queue: [{ isAvulso: true, itemIds: cleanIds, discName: folderItem.name }]
        });
        onQuickStart('simulado_misto', 'smart_mix', mixPayload);
      } else {
        onQuickStart(moduleTarget, 'custom_list', cleanIds);
      }

    } catch(err: any) { console.error("Erro no Deep Play:", err); }
    setIsLoading(false);
  };
  // === FIM DO MOTOR DEEP PLAY ===

  // === CIRURGIA 8: Pastas e Arquivos Lendo do Banco Offline ===
  const handleCreateFolder = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!newFolderName.trim()) return;
    setIsNewFolderModalOpen(false);
    setIsLoading(true); 
    try {
      await database.write(async () => {
        if (isNotebookMode) {
          const parentId = folderPath.length === 0 ? null : folderPath[folderPath.length - 1].id;
          const novo = await database.get('notebooks').create((n: any) => {
             n.name = newFolderName;
             n.parentId = parentId;
          });
          setCurrentFolders(prev => [...prev, { id: novo.id, name: (novo as any).name, type: 'notebook' }].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
        } else {
          if (folderPath.length === 0) {
            const novaDisc = await database.get('disciplines').create((d: any) => {
               d.name = newFolderName;
               d.trackId = activeTrack;
            });
            setCurrentFolders(prev => [...prev, { id: novaDisc.id, name: (novaDisc as any).name, type: 'discipline', discipline_id: novaDisc.id }].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
          } else {
            const currentFolder = folderPath[folderPath.length - 1];
            const novoTopico = await database.get('topics').create((t: any) => {
               t.name = newFolderName;
               t.disciplineId = currentFolder.type === 'discipline' ? currentFolder.id : currentFolder.discipline_id;
               t.parentId = currentFolder.type === 'discipline' ? null : currentFolder.id;
            });
            setCurrentFolders(prev => [...prev, { id: novoTopico.id, name: (novoTopico as any).name, type: 'topic', discipline_id: (novoTopico as any).disciplineId }].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
          }
        }
      });
    } catch (err: any) { alert(`Houve um erro local ao criar a pasta: ${err.message}`); } 
    finally { setNewFolderName(''); setIsLoading(false); }
  };

  const handleDelete = async (e: React.MouseEvent, id: string, type: string, fileItemType?: string) => {
    e.stopPropagation();
    setActiveMenu(null); 
    
    if (type === 'file' && isNotebookMode) {
      if (!window.confirm("Retirar este item do caderno?")) return;
      try {
        const linkId =
          currentFiles.find(f => f.id === id)?._notebookLinkId ||
          searchResults.find(f => f.id === id)?._notebookLinkId;
        if (linkId) {
          await database.write(async () => {
             const link = await database.get('notebook_items').find(linkId);
             await link.markAsDeleted();
          });
          setCurrentFiles(prev => prev.filter(item => item.id !== id));
          setSearchResults(prev => prev.filter(item => item.id !== id));
        }
      } catch (err: any) { alert(`Erro local: ${err.message}`); }
      return;
    }

    if (!window.confirm("Excluir item permanentemente?")) return;
    try {
      await database.write(async () => {
        let table = type === 'discipline' ? 'disciplines' : type === 'topic' ? 'topics' : type === 'notebook' ? 'notebooks' : 'questions';
        const record = await database.get(table).find(id);
        await record.markAsDeleted();
      });
      if (type === 'discipline' || type === 'topic' || type === 'notebook') {
        setCurrentFolders(prev => prev.filter(item => item.id !== id));
      } else {
        setCurrentFiles(prev => prev.filter(item => item.id !== id));
        setSearchResults(prev => prev.filter(item => item.id !== id));
      }
    } catch (err: any) { alert(`Erro na base local: ${err.message}`); }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`ATENÇÃO: Deseja excluir permanentemente ${selectedIds.length} item(ns)?`)) return;
    setIsProcessingAction(true);
    
    try {
      const filesToDel = currentFiles.filter(f => selectedIds.includes(f.id)).map(f => f.id);
      const foldersToDel = currentFolders.filter(f => selectedIds.includes(f.id));

      await database.write(async () => {
         if (isNotebookMode && filesToDel.length > 0) {
            const linkIds = currentFiles.filter(f => selectedIds.includes(f.id)).map(f => f._notebookLinkId).filter(Boolean);
            for (const lid of linkIds) {
               const l = await database.get('notebook_items').find(lid);
               await l.markAsDeleted();
            }
         } else if (filesToDel.length > 0) {
            for (const fid of filesToDel) {
               const q = await database.get('questions').find(fid);
               await q.markAsDeleted();
            }
         }
         
         for (const f of foldersToDel) {
            let table = f.type === 'discipline' ? 'disciplines' : f.type === 'topic' ? 'topics' : 'notebooks';
            const record = await database.get(table).find(f.id);
            await record.markAsDeleted();
         }
      });

      setCurrentFolders(prev => prev.filter(item => !selectedIds.includes(item.id)));
      setCurrentFiles(prev => prev.filter(item => !selectedIds.includes(item.id)));
      setIsSelectionMode(false); setSelectedIds([]);
    } catch (err: any) { alert(`Falha local: ${err.message}`); } 
    finally { setIsProcessingAction(false); }
  };

  // === CIRURGIA: MOTOR DE ABERTURA DA SELEÇÃO GLOBAL ===
  const handlePlaySelected = () => {
    if (selectedIds.length === 0) return;

    // Busca os arquivos selecionados mesclando a visualização atual com os resultados da pesquisa
    // Ignorando pastas (que não possuem _itemType válido para leitura direta)
    const selectedFileObjects = [...currentFiles, ...searchResults].filter(f => selectedIds.includes(f.id) && f._itemType);
    
    // Remove duplicatas caso existam
    const uniqueFiles = Array.from(new Map(selectedFileObjects.map(f => [f.id, f])).values());

    if (uniqueFiles.length === 0) {
      return alert("Nenhum arquivo válido selecionado para abrir. Certifique-se de selecionar arquivos, não apenas pastas.");
    }

    const types = new Set(uniqueFiles.map(f => f._itemType));
    
    const hasMindmap = types.has('mindmap');
    const hasNote = types.has('note');
    const hasQuestion = types.has('question');
    const hasFlashcard = types.has('flashcard');

    // MÁGICA: Validações rigorosas de cruzamento conforme as regras de negócio
    if (hasMindmap && (hasNote || hasQuestion || hasFlashcard)) {
      return alert("Seleção Proibida: Mapas Mentais só podem ser abertos em conjunto com outros Mapas Mentais na mesma seleção.");
    }

    if (hasNote && (hasMindmap || hasQuestion || hasFlashcard)) {
      return alert("Seleção Proibida: Notas de Estudo só podem ser abertas em conjunto com outras Notas de Estudo na mesma seleção.");
    }

    const idsStr = uniqueFiles.map(f => f.id).join(',');

    // Roteamento Dinâmico Inteligente
    if (hasMindmap) {
      onQuickStart('mindmap_viewer', 'custom_list', idsStr);
    } else if (hasNote) {
      onQuickStart('notes_viewer', 'custom_list', idsStr);
    } else {
      // É uma seleção de Questões, Flashcards ou Misto dos dois!
      // Usamos a engenharia do NOB para abrir o MixPlayer no modo Avulso (sob demanda)
      const mixPayload = JSON.stringify({
        currentIndex: 0,
        queue: [{
          isAvulso: true,
          itemIds: idsStr,
          discName: 'Treino da Seleção'
        }]
      });
      // O Roteador mapeia 'simulado_misto' + 'smart_mix' direto para o MixPlayer
      onQuickStart('simulado_misto', 'smart_mix', mixPayload);
    }
    
    // Limpa a seleção e fecha a barra inferior
    setIsSelectionMode(false);
    setSelectedIds([]);
  };

  const handleRenameFolder = (e: React.MouseEvent, id: string, type: string, currentName: string) => {
    e.stopPropagation();
    setActiveMenu(null); 
    setPromptConfig({
      isOpen: true,
      title: 'Renomear Pasta',
      placeholder: 'Novo nome...',
      value: currentName,
      onConfirm: async (val) => {
        if (val.trim() === currentName) return;
        try {
          await database.write(async () => {
             const table = type === 'discipline' ? 'disciplines' : type === 'notebook' ? 'notebooks' : 'topics';
             const record = await database.get(table).find(id);
             await record.update((r: any) => { r.name = val.trim(); });
          });
          setCurrentFolders(prev => prev.map(f => f.id === id ? { ...f, name: val.trim() } : f));
        } catch (err: any) { alert(`Erro local: ${err.message}`); }
      }
    });
  };

  // === CIRURGIA 9: Lógica Simplificada de Destino para Move/Copy ===
  const openMoveCopyModal = (e: React.MouseEvent, action: 'move'|'copy', singleItem?: any) => {
    e.stopPropagation();
    setActiveMenu(null);
    let itemsToProcess = [];
    
    if (singleItem) {
      itemsToProcess = [singleItem];
    } else {
      if (selectedIds.length === 0) return;
      itemsToProcess = [
        ...currentFolders.filter(f => selectedIds.includes(f.id) && (f.type === 'topic' || f.type === 'discipline' || f.type === 'notebook')),
        ...currentFiles.filter(f => selectedIds.includes(f.id))
      ];
      if (itemsToProcess.length === 0) return alert("Selecione itens válidos.");
    }

    setDestMode(isNotebookMode ? 'notebooks' : 'tracks');
    setDestPath([]); 
    setMoveCopyModal({ isOpen: true, action, items: itemsToProcess });
  };

  const executeMoveCopy = async () => {
    // 1. Validações Iniciais
    if (destMode === 'tracks' && destPath.length === 0) {
      return alert("Navegue e selecione uma Trilha, Disciplina ou Assunto de destino.");
    }

    const isCrossEnvironment = (isNotebookMode && destMode === 'tracks') || (!isNotebookMode && destMode === 'notebooks');

    setIsProcessingAction(true);
    
    try {
      await database.write(async () => {
         const targetFolder = destPath.length > 0 ? destPath[destPath.length - 1] : null;

         // =================================================================
         // 🚀 SUPER MOTOR IN-MEMORY PRO (VELOCIDADE ABSOLUTA & ANTI-CONFLITO)
         // =================================================================
         const executarCopiaEmLote = async (rootId: string, rootType: 'discipline' | 'topic' | 'notebook', rootName: string, isMoveAction: boolean = false) => {
            // 1. LEITURA EM MASSA (Traz a árvore inteira para a RAM de uma só vez)
            let allSourceFolders: any[] = [];
            let allSourceFiles: any[] = [];
            let allSourceLinks: any[] = [];

            if (rootType === 'notebook') {
               allSourceFolders = await database.get('notebooks').query().fetch();
               allSourceLinks = await database.get('notebook_items').query().fetch();
               allSourceFiles = await database.get('questions').query().fetch();
            } else {
               let discId = rootId;
               if (rootType === 'topic') {
                   const t = await database.get('topics').find(rootId);
                   discId = (t as any).disciplineId || (t as any)._raw?.discipline_id;
               }
               allSourceFolders = await database.get('topics').query(Q.where('discipline_id', discId)).fetch();
               allSourceFiles = await database.get('questions').query(Q.where('discipline_id', discId)).fetch();
            }

            const batchPrepared: any[] = [];

            // 2. RECURSIVIDADE DE ALTA PERFORMANCE NA RAM (Mapeamento Hierárquico Blindado)
            const mapearEmMemoria = (
               sourceId: string, 
               sourceType: 'discipline' | 'topic' | 'notebook', 
               sourceName: string, 
               targetEnv: 'tracks' | 'notebooks',
               targetParentId: string | null,
               targetDisciplineId: string | null
            ) => {
               let currentFolderId = '';
               let currentTrackDiscId = targetDisciplineId;

               // A. Cria a casca da pasta respeitando rigidamente as tabelas do Supabase
               if (targetEnv === 'notebooks') {
                  const record = database.get('notebooks').prepareCreate((n: any) => {
                     n.name = sourceName;
                     n.parentId = targetParentId;
                  });
                  currentFolderId = record.id;
                  batchPrepared.push(record);
               } else {
                  // Destino é TRILHAS: Verifica se deve virar Disciplina (disciplines) ou Tópico (topics)
                  if (targetParentId === null && !targetDisciplineId) {
                     // HIERARQUIA: Raiz da Trilha obrigatoriamente vira uma Disciplina autônoma
                     const record = database.get('disciplines').prepareCreate((d: any) => {
                        d.name = sourceName;
                        d.trackId = destPath.length > 0 ? destPath[0].id : activeTrack;
                     });
                     currentFolderId = record.id;
                     currentTrackDiscId = record.id; // Esta nova disciplina passa a ser a mãe dos tópicos filhos
                     batchPrepared.push(record);
                  } else {
                     // HIERARQUIA: Subpastas em trilhas viram Tópicos. disciplineId NUNCA pode ser null!
                     const record = database.get('topics').prepareCreate((t: any) => {
                        t.name = sourceName;
                        t.disciplineId = targetDisciplineId || ''; // Fallback para string vazia acalma o TypeScript
                        t.parentId = targetParentId;
                     });
                     currentFolderId = record.id;
                     batchPrepared.push(record);
                  }
               }

               // B. FILTRO DE ARQUIVOS HÍBRIDO (RAM)
               let folderFiles = [];
               if (sourceType === 'notebook') {
                  const myLinks = allSourceLinks.filter(l => (l.notebookId === sourceId || l._raw?.notebook_id === sourceId));
                  const myItemIds = myLinks.map(l => l.itemId || l._raw?.item_id);
                  folderFiles = allSourceFiles.filter(f => myItemIds.includes(f.id));
               } else if (sourceType === 'discipline') {
                  folderFiles = allSourceFiles.filter(f => (f.disciplineId === sourceId || f._raw?.discipline_id === sourceId) && !(f.topicId || f._raw?.topic_id));
               } else {
                  folderFiles = allSourceFiles.filter(f => (f.topicId === sourceId || f._raw?.topic_id === sourceId));
               }

               // Clonagem, Vínculo ou Transmutação dos arquivos filhos
               for (const f of folderFiles) {
                  if (targetEnv === 'notebooks') {
                     if (isMoveAction && !isNotebookMode) {
                        const qUpdate = f.prepareUpdate((q: any) => {
                           q.disciplineId = null; (q as any)._raw.discipline_id = null;
                           q.topicId = null; (q as any)._raw.topic_id = null;
                        });
                        batchPrepared.push(qUpdate);
                     }
                     const link = database.get('notebook_items').prepareCreate((ni: any) => {
                        ni.notebookId = currentFolderId;
                        ni.itemId = f.id;
                     });
                     batchPrepared.push(link);
                  } else {
                     if (isMoveAction && isNotebookMode) {
                        const qUpdate = f.prepareUpdate((q: any) => {
                           q.disciplineId = currentTrackDiscId || ''; (q as any)._raw.discipline_id = currentTrackDiscId || '';
                           q.topicId = (targetParentId === null && !targetDisciplineId) ? null : currentFolderId;
                           (q as any)._raw.topic_id = (targetParentId === null && !targetDisciplineId) ? null : currentFolderId;
                        });
                        batchPrepared.push(qUpdate);
                        const oldLinks = allSourceLinks.filter(l => l.itemId === f.id || l._raw?.item_id === f.id);
                        for (const ol of oldLinks) batchPrepared.push(ol.prepareMarkAsDeleted());
                     } else {
                        const q = database.get('questions').prepareCreate((q: any) => {
                           q.type = f.type || f._raw?.type;
                           q.content = f._raw?.content || (typeof f.content === 'object' ? JSON.stringify(f.content) : f.content);
                           q.name = f.name || f._raw?.name;
                           q.metadata = f._raw?.metadata || (typeof f.metadata === 'object' ? JSON.stringify(f.metadata) : f.metadata);
                           q.disciplineId = currentTrackDiscId || ''; 
                           q.topicId = (targetParentId === null && !targetDisciplineId) ? null : currentFolderId;
                        });
                        batchPrepared.push(q);
                     }
                  }
               }

               // C. FILTRO DE SUBPASTAS HÍBRIDO (Recursividade)
               let subFolders = [];
               if (sourceType === 'notebook') {
                  subFolders = allSourceFolders.filter(n => (n.parentId === sourceId || n._raw?.parent_id === sourceId));
               } else if (sourceType === 'discipline') {
                  subFolders = allSourceFolders.filter(t => (t.disciplineId === sourceId || t._raw?.discipline_id === sourceId) && !(t.parentId || t._raw?.parent_id));
               } else {
                  subFolders = allSourceFolders.filter(t => (t.parentId === sourceId || t._raw?.parent_id === sourceId));
               }

               for (const sf of subFolders) {
                  // MÁGICA DE INTEGRIDADE HIERÁRQUICA: Define quem será o pai da próxima subpasta!
                  let nextParentId = null;
                  let nextDiscId = null;

                  if (targetEnv === 'notebooks') {
                     // Nos cadernos, a hierarquia é infinita e direta: o pai é sempre a pasta que acabou de ser criada
                     nextParentId = currentFolderId;
                  } else {
                     // Nas trilhas, precisamos respeitar a regra: Disciplina -> Tópico -> Subtópico
                     const justCreatedDiscipline = (targetParentId === null && !targetDisciplineId);
                     nextParentId = justCreatedDiscipline ? null : currentFolderId;
                     nextDiscId = justCreatedDiscipline ? currentFolderId : currentTrackDiscId;
                  }

                  mapearEmMemoria(
                     sf.id, 
                     sourceType === 'notebook' ? 'notebook' : 'topic', 
                     sf.name || sf._raw?.name || '', 
                     targetEnv, 
                     nextParentId, 
                     nextDiscId
                  );
               }
            };

            // 3. START DO CRONOGRAMA DE OPERAÇÃO
            let targetParentId: string | null = null;
            let targetDiscId: string | null = null;

            if (destMode === 'notebooks') {
               targetParentId = targetFolder ? targetFolder.id : null;
            } else {
               const isRootTrack = targetFolder?.type === 'track';
               const isRootDiscipline = targetFolder?.type === 'discipline';
               
               targetParentId = (targetFolder && !isRootTrack && !isRootDiscipline) ? targetFolder.id : null;
               targetDiscId = isRootDiscipline ? targetFolder.id : (targetFolder?.discipline_id || null);
            }
            
            mapearEmMemoria(rootId, rootType, rootName, destMode, targetParentId, targetDiscId);

            // MÁGICA 3: O Toque Final (Destrói a árvore de pastas original apenas no MOVE)
            if (isMoveAction) {
                const getAllDescendants = (id: string, type: string): any[] => {
                    let res: any[] = [];
                    const children = allSourceFolders.filter(sf => {
                        if (type === 'notebook') return sf.parentId === id || sf._raw?.parent_id === id;
                        if (type === 'discipline') return (sf.disciplineId === id || sf._raw?.discipline_id === id) && !(sf.parentId || sf._raw?.parent_id);
                        return sf.parentId === id || sf._raw?.parent_id === id;
                    });
                    for (const child of children) {
                        res.push(child);
                        res = res.concat(getAllDescendants(child.id, type === 'notebook' ? 'notebook' : 'topic'));
                    }
                    return res;
                };
                
                const tableStr = rootType === 'discipline' ? 'disciplines' : rootType === 'topic' ? 'topics' : 'notebooks';
                const originalRoot = await database.get(tableStr).find(rootId);
                const foldersToDestroy = [originalRoot, ...getAllDescendants(rootId, rootType)];
                
                for (const fToDel of foldersToDestroy) {
                    batchPrepared.push(fToDel.prepareMarkAsDeleted());
                }
            }

            // 4. GRAVAÇÃO EM LOTE RESTRITA (Evita estouro de pilha)
            if (batchPrepared.length > 0) {
               await database.batch(batchPrepared);
            }
         };

         // =========================================================
         // MOTOR DE DEEP MOVE (Atualiza o DNA de todos os filhos)
         // =========================================================
         const deepMoveTopic = async (topicId: string, newDisciplineId: string | null) => {
            const files = await database.get('questions').query(Q.where('topic_id', topicId)).fetch();
            for (const f of files) { 
                await f.update((q: any) => { q.disciplineId = newDisciplineId; }); 
            }
            const subTopics = await database.get('topics').query(Q.where('parent_id', topicId)).fetch();
            for (const st of subTopics) {
                await st.update((t: any) => { t.disciplineId = newDisciplineId; });
                await deepMoveTopic(st.id, newDisciplineId);
            }
         };

         // =========================================================
         // PROCESSAMENTO DOS ITENS SELECIONADOS PELO USUÁRIO
         // =========================================================
         for (const item of moveCopyModal.items) {
           const isFolder = ['discipline', 'topic', 'notebook'].includes(item.type);
           const targetDiscId = targetFolder?.type === 'discipline' ? targetFolder.id : targetFolder?.discipline_id;
           const targetTopId = targetFolder?.type === 'topic' ? targetFolder.id : null;
           
           if (moveCopyModal.action === 'copy') {
             if (!isFolder) {
               // COPIAR ARQUIVO SOLTO
               if (destMode === 'notebooks') {
                  const targetNotebookId = targetFolder ? targetFolder.id : null;
                  if (targetNotebookId) {
                     const existingLinks = await database.get('notebook_items').query(Q.where('notebook_id', targetNotebookId), Q.where('item_id', item.id)).fetch();
                     if (existingLinks.length === 0) {
                        await database.get('notebook_items').create((ni: any) => { ni.notebookId = targetNotebookId; (ni as any)._raw.notebook_id = targetNotebookId; ni.itemId = item.id; (ni as any)._raw.item_id = item.id; });
                     }
                  }
               } else {
                  if (targetFolder?.type === 'track') throw new Error("Você precisa entrar em uma Disciplina ou Assunto para colar o arquivo.");
                  const original = await database.get('questions').find(item.id).catch(()=>null);
                  if (original) {
                      await database.get('questions').create((q: any) => {
                         q.type = (original as any)._raw.type; (q as any)._raw.type = (original as any)._raw.type;
                         q.content = (original as any)._raw.content; (q as any)._raw.content = (original as any)._raw.content;
                         q.name = (original as any)._raw.name; (q as any)._raw.name = (original as any)._raw.name;
                         q.metadata = (original as any)._raw.metadata; (q as any)._raw.metadata = (original as any)._raw.metadata;
                         q.disciplineId = targetDiscId; (q as any)._raw.discipline_id = targetDiscId;
                         q.topicId = targetTopId; (q as any)._raw.topic_id = targetTopId;
                      });
                  }
               }
             } else {
               // COPIAR PASTA INTEIRA (Mapeamento in-memory super otimizado)
               await executarCopiaEmLote(item.id, item.type, item.name);
             }
           } 
           else if (moveCopyModal.action === 'move') {
             if (!isFolder) {
               // MOVER ARQUIVO SOLTO
               if (destMode === 'notebooks') {
                  if (isNotebookMode && item._notebookLinkId) {
                      const link = await database.get('notebook_items').find(item._notebookLinkId);
                      await link.update((l: any) => { l.notebookId = targetFolder?.id; (l as any)._raw.notebook_id = targetFolder?.id; });
                  } else if (targetFolder) {
                      const q = await database.get('questions').find(item.id);
                      await q.update((r: any) => { r.disciplineId = null; (r as any)._raw.discipline_id = null; r.topicId = null; (r as any)._raw.topic_id = null; });
                      await database.get('notebook_items').create((ni: any) => { ni.notebookId = targetFolder.id; (ni as any)._raw.notebook_id = targetFolder.id; ni.itemId = item.id; (ni as any)._raw.item_id = item.id; });
                  }
               } else {
                  if (targetFolder?.type === 'track') throw new Error("Você precisa entrar em uma Disciplina ou Assunto para soltar o arquivo.");
                  if (isNotebookMode && item._notebookLinkId) {
                      const link = await database.get('notebook_items').find(item._notebookLinkId);
                      await link.markAsDeleted();
                  }
                  const q = await database.get('questions').find(item.id);
                  await q.update((r: any) => { r.disciplineId = targetDiscId; (r as any)._raw.discipline_id = targetDiscId; r.topicId = targetTopId; (r as any)._raw.topic_id = targetTopId; });
               }
             } else {
               // MOVER PASTA INTEIRA
               if (isCrossEnvironment) {
                   // A Metamorfose acontece aqui! (passando "true" para isMoveAction)
                   await executarCopiaEmLote(item.id, item.type, item.name, true);
               } else {
                   if (destMode === 'notebooks' && isNotebookMode) {
                      const nb = await database.get('notebooks').find(item.id);
                      await nb.update((r: any) => { r.parentId = targetFolder ? targetFolder.id : null; (r as any)._raw.parent_id = targetFolder ? targetFolder.id : null; });
                   } else if (destMode === 'tracks' && !isNotebookMode) {
                      if (item.type === 'topic') {
                         if (targetFolder?.type === 'track') throw new Error("Um Assunto não pode ser solto na raiz da Trilha. Selecione uma Disciplina.");
                         const topic = await database.get('topics').find(item.id);
                         await topic.update((r: any) => { 
                             r.disciplineId = targetDiscId; (r as any)._raw.discipline_id = targetDiscId;
                             r.parentId = targetTopId; (r as any)._raw.parent_id = targetTopId;
                         });
                         
                         // === A MÁGICA DO DEEP MOVE ===
                         // Se você moveu a pasta para outra Disciplina, atualizamos a disciplina de TODOS os arquivos e subpastas internos!
                         await deepMoveTopic(item.id, targetDiscId);
                         
                      } else if (item.type === 'discipline') {
                         throw new Error("Não é possível mover uma Disciplina inteira, apenas copiá-la.");
                      }
                   }
               }
             }
           }
         }
      });

      // MÁGICA: Em vez de recarregar a página e perder a navegação, 
      // nós apenas removemos os itens movidos da visão atual instantaneamente!
      if (moveCopyModal.action === 'move') {
         const movedIds = moveCopyModal.items.map(i => i.id);
         setCurrentFiles(prev => prev.filter(f => !movedIds.includes(f.id)));
         setCurrentFolders(prev => prev.filter(f => !movedIds.includes(f.id)));
      }
      // Se for 'copy', os itens continuam na tela atual normalmente, pois a cópia foi para o destino em background.
      
      // FEEDBACK VISUAL DE VITÓRIA
      alert(`Operação de ${moveCopyModal.action === 'copy' ? 'Cópia' : 'Movimentação'} concluída com sucesso!`);
      
    } catch (err: any) {
      alert("Erro na operação: " + err.message);
    } finally {
      setIsProcessingAction(false);
      setMoveCopyModal({isOpen: false, action: 'move', items: []});
      setIsSelectionMode(false); setSelectedIds([]);
    }
  };

  useEffect(() => {
    async function fetchDestinations() {
      if (!moveCopyModal.isOpen) return;
      setDestLoading(true);
      try {
        let mappedFolders: any[] = [];

        if (destMode === 'notebooks') {
          if (destPath.length === 0) {
            const data = await database.get('notebooks').query(Q.where('parent_id', null)).fetch();
            mappedFolders = data.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook' }));
          } else {
            const current = destPath[destPath.length - 1];
            const data = await database.get('notebooks').query(Q.where('parent_id', current.id)).fetch();
            mappedFolders = data.map((d: any) => ({ id: d.id, name: d.name, type: 'notebook' }));
          }
        } else {
          if (destPath.length === 0) {
            const data = await database.get('tracks').query().fetch();
            mappedFolders = data.map((t: any) => ({ id: t.id, name: t.name, type: 'track' }));
          } else {
            const current = destPath[destPath.length - 1];
            if (current.type === 'track') {
              const data = await database.get('disciplines').query(Q.where('track_id', current.id)).fetch();
              mappedFolders = data.map((d: any) => ({ id: d.id, name: d.name, type: 'discipline', track_id: current.id }));
            } else if (current.type === 'discipline') {
              const data = await database.get('topics').query(Q.where('discipline_id', current.id), Q.where('parent_id', null)).fetch();
              mappedFolders = data.map((t: any) => ({ id: t.id, name: t.name, type: 'topic', discipline_id: current.id }));
            } else if (current.type === 'topic') {
              const data = await database.get('topics').query(Q.where('parent_id', current.id)).fetch();
              mappedFolders = data.map((t: any) => ({ id: t.id, name: t.name, type: 'topic', discipline_id: current.discipline_id }));
            }
          }
        }

        // === MÁGICA 6: Organização Alfanumérica Natural (ex: 1, 2, 10) ===
        mappedFolders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
        
        setDestFolders(mappedFolders);

      } catch (error) { console.error("Erro ao buscar destinos:", error); } 
      finally { setDestLoading(false); }
    }
    fetchDestinations();
  }, [moveCopyModal.isOpen, destPath, destMode]);

  const handleOpenFolder = (item: any) => {
    if (isSelectionMode) { toggleSelection(item.id); return; }
    if (activeMenu) return;
    setFolderPath([...folderPath, { id: item.id, name: item.name, type: item.type, discipline_id: item.discipline_id }]);
  };

  const handleBack = () => {
    setSearchQuery('');
    setSearchFilters(['multiple_choice', 'true_false', 'flashcard', 'mindmap', 'note']);
    
    if (selectedCategory) {
      setSelectedCategory(null);
      sessionStorage.removeItem('reino_selectedCategory'); // <--- ESSA É A ÚNICA LINHA NOVA!
    } else if (folderPath.length > 0) {
      setFolderPath(folderPath.slice(0, -1));
    } else { 
      onSelectTrack(null); 
      sessionStorage.removeItem('reino_activeTrack'); 
      setIsAttentionMode(false);
      setIsNotebookMode(false); // Retorna pra visão geral ao zerar tudo
    }
    
    setIsSelectionMode(false); 
    setSelectedIds([]);
  };

  const handleNavigateToCrumb = (index: number) => {
    setSearchQuery('');
    setSearchFilters(['multiple_choice', 'true_false', 'flashcard', 'mindmap', 'note']);
    setFolderPath(folderPath.slice(0, index + 1));
    setSelectedCategory(null);
    sessionStorage.removeItem('reino_selectedCategory');
  };

  const handleCreateContextual = (e: React.MouseEvent, type: 'question' | 'flashcard' | 'mindmap' | 'note') => {
    e.stopPropagation();
    setIsAddMenuOpen(false);
    const disciplineNode = folderPath.find(f => f.type === 'discipline');
    const topicNode = folderPath[folderPath.length - 1]?.type === 'topic' ? folderPath[folderPath.length - 1] : null;
    onOpenModule('studio', { 
      type: type, 
      trackId: activeTrack,
      disciplineId: disciplineNode ? disciplineNode.id : null, 
      topicId: topicNode ? topicNode.id : null 
    });
  };

  const orderedTracks = [...tracks].sort((a, b) => {
    if (a.id === pinnedTrackId) return -1;
    if (b.id === pinnedTrackId) return 1;
    return 0;
  });

  const activeTrackObj = tracks.find(t => t.id === activeTrack);
  const qCount = currentFiles.filter(f => f._itemType === 'question').length;
  const fCount = currentFiles.filter(f => f._itemType === 'flashcard').length;
  const mCount = currentFiles.filter(f => f._itemType === 'mindmap').length; 
  const nCount = currentFiles.filter(f => f._itemType === 'note').length;
  const currentFolderId = folderPath.length > 0 ? folderPath[folderPath.length - 1].id : (isAttentionMode ? 'attention' : '');
  const filesToRender = selectedCategory ? sortedFiles.filter(f => f._itemType === selectedCategory) : sortedFiles;

  // === CIRURGIA 10: Busca Local na Lupa e Localização (Trilhas, Cadernos e Atenção) ===
  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 2) {
       setSearchResults([]);
       return;
    }
    const timer = setTimeout(async () => {
       setIsLoading(true);
       const parseContent = (c: any) => {
         if (!c) return null;
         try { return typeof c === 'string' ? JSON.parse(c) : c; } catch(e) { return null; }
       };
       const normalize = (s: string) =>
         s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

       try {
          let qDataRes: any[] = [];
          const notebookLinkMap = new Map<string, { linkId: string; notebookId: string }>();

          if (isAttentionMode) {
            qDataRes = await database.get('questions').query(Q.where('is_attention', true)).fetch();
          } else if (isNotebookMode) {
            const allNotebooks = await database.get('notebooks').query().fetch();
            let targetNotebookIds: string[] = [];

            if (folderPath.length === 0) {
              targetNotebookIds = allNotebooks.map((n: any) => n.id);
            } else {
              const currentNbId = folderPath[folderPath.length - 1].id;
              const visited = new Set<string>([currentNbId]);
              const getSubNbIds = (parentId: string): string[] => {
                const children = allNotebooks
                  .filter((n: any) => (n.parentId || n._raw?.parent_id) === parentId)
                  .map((n: any) => n.id)
                  .filter((cid) => !visited.has(cid));
                let descendants: string[] = [];
                children.forEach((cid) => {
                  visited.add(cid);
                  descendants.push(cid);
                  descendants = descendants.concat(getSubNbIds(cid));
                });
                return descendants;
              };
              targetNotebookIds = [currentNbId, ...getSubNbIds(currentNbId)];
            }

            if (targetNotebookIds.length > 0) {
              const links = await database
                .get('notebook_items')
                .query(Q.where('notebook_id', Q.oneOf(targetNotebookIds)))
                .fetch();

              const itemIds: string[] = [];
              links.forEach((l: any) => {
                const iId = l.itemId || l._raw?.item_id;
                const nbId = l.notebookId || l._raw?.notebook_id;
                if (iId && !notebookLinkMap.has(iId)) {
                  notebookLinkMap.set(iId, { linkId: l.id, notebookId: nbId });
                  itemIds.push(iId);
                }
              });

              if (itemIds.length > 0) {
                qDataRes = await database.get('questions').query(Q.where('id', Q.oneOf(itemIds))).fetch();
              }
            }
          } else if (activeTrack) {
            if (folderPath.length === 0) {
              // Raiz da Trilha: busca em todas as disciplinas e subpastas da trilha
              const disciplines = await database.get('disciplines').query(Q.where('track_id', activeTrack)).fetch();
              const dIds = disciplines.map(d => d.id);
              if (dIds.length > 0) {
                qDataRes = await database.get('questions').query(Q.where('discipline_id', Q.oneOf(dIds))).fetch();
              }
            } else {
              const currentFolder = folderPath[folderPath.length - 1];

              if (currentFolder.type === 'discipline') {
                // Dentro de uma Disciplina: busca na disciplina atual + todos os seus tópicos/subtópicos
                const discTopics = await database
                  .get('topics')
                  .query(Q.where('discipline_id', currentFolder.id))
                  .fetch();
                const discTopicIds = discTopics.map((t: any) => t.id);

                qDataRes =
                  discTopicIds.length > 0
                    ? await database
                        .get('questions')
                        .query(
                          Q.or(
                            Q.where('discipline_id', currentFolder.id),
                            Q.where('topic_id', Q.oneOf(discTopicIds))
                          )
                        )
                        .fetch()
                    : await database
                        .get('questions')
                        .query(Q.where('discipline_id', currentFolder.id))
                        .fetch();
              } else {
                // Dentro de um Tópico/Subtópico: busca APENAS nele e em suas subpastas descendentes
                const allTopics = await database.get('topics').query().fetch();
                const visited = new Set<string>([currentFolder.id]);

                const getSubTopicIds = (parentId: string): string[] => {
                  const children = allTopics
                    .filter((t: any) => (t.parentId || t._raw?.parent_id) === parentId)
                    .map((t: any) => t.id)
                    .filter((cid) => !visited.has(cid));
                  let descendants: string[] = [];
                  children.forEach((cid) => {
                    visited.add(cid);
                    descendants.push(cid);
                    descendants = descendants.concat(getSubTopicIds(cid));
                  });
                  return descendants;
                };

                const targetTopicIds = [currentFolder.id, ...getSubTopicIds(currentFolder.id)];
                qDataRes = await database
                  .get('questions')
                  .query(Q.where('topic_id', Q.oneOf(targetTopicIds)))
                  .fetch();
              }
            }
          }

          const term = normalize(searchQuery.trim());
          const filtered = qDataRes.filter((q: any) => {
             const filterType = q.type === 'flashcard' ? 'flashcard' : q.type === 'mindmap' ? 'mindmap' : q.type === 'note' ? 'note' : (q.type === 'true_false' ? 'true_false' : 'multiple_choice');
             if (!searchFilters.includes(filterType)) return false;

             const contentObj = parseContent(q.content) || {};
             const prompt = normalize(stripFormat(contentObj.prompt || ''));
             const front = normalize(stripFormat(contentObj.front || ''));
             const back = normalize(stripFormat(contentObj.back || ''));
             const title = normalize(stripFormat(contentObj.title || ''));
             const rawText = normalize(stripFormat(contentObj.rawText || ''));
             const name = normalize(stripFormat(q.name || ''));
             return (
               prompt.includes(term) ||
               front.includes(term) ||
               back.includes(term) ||
               name.includes(term) ||
               title.includes(term) ||
               rawText.includes(term)
             );
          }).map((q: any) => {
             const nbRef = notebookLinkMap.get(q.id);
             return {
               id: q.id,
               type: q.type,
               content: parseContent(q.content),
               name: q.name,
               discipline_id: q.disciplineId,
               topic_id: q.topicId,
               ...(nbRef ? { _notebookLinkId: nbRef.linkId, _notebookId: nbRef.notebookId } : {}),
               _itemType: q.type === 'flashcard' ? 'flashcard' : q.type === 'mindmap' ? 'mindmap' : q.type === 'note' ? 'note' : 'question'
             };
          });
          setSearchResults(filtered);

       } catch(err) { console.error(err); }
       setIsLoading(false);
    }, 450); 
    return () => clearTimeout(timer);
  }, [searchQuery, activeTrack, searchFilters, isAttentionMode, isNotebookMode, folderPath]);

  const handleLocate = async (e: React.MouseEvent, item: any) => {
    e.stopPropagation();
    setIsLoading(true);
    try {
       if (isNotebookMode && item._notebookId) {
          const nbChain: FolderNode[] = [];
          let curId: string | null = item._notebookId;
          let guard = 0;
          while (curId && guard < 12) {
            guard++;
            const nb: any = await database.get('notebooks').find(curId).catch(() => null);
            if (!nb) break;
            nbChain.unshift({ id: nb.id, name: nb.name, type: 'notebook' });
            curId = nb.parentId || nb._raw?.parent_id || null;
          }
          if (nbChain.length > 0) {
            setFolderPath(nbChain);
          }
       } else if (item.discipline_id) {
          const dData = await database.get('disciplines').find(item.discipline_id) as any;
          const newPath: FolderNode[] = [{ id: dData.id, name: dData.name, type: 'discipline', discipline_id: dData.id }];
          
          if (item.topic_id) {
            const topicChain: FolderNode[] = [];
            let curTopicId: string | null = item.topic_id;
            let guard = 0;
            while (curTopicId && guard < 12) {
              guard++;
              const tData: any = await database.get('topics').find(curTopicId).catch(() => null);
              if (!tData) break;
              topicChain.unshift({ id: tData.id, name: tData.name, type: 'topic', discipline_id: item.discipline_id });
              curTopicId = tData.parentId || tData._raw?.parent_id || null;
            }
            newPath.push(...topicChain);
          }
          setFolderPath(newPath);
       }
       
       setSearchQuery('');     
       setSearchResults([]);
       setActiveMenu(null);
    } catch (err) { console.error(err); }
    setIsLoading(false);
  };

  if (!isMounted) return <div className="rk-main-area flex h-[100dvh] w-screen bg-fundo" />;

  return (
    <div className="flex fixed inset-0 min-h-screen w-screen bg-fundo text-texto overflow-hidden font-sans transition-colors duration-300">
      
      <style dangerouslySetInnerHTML={{__html: `
        @media (min-width: 768px) {
          .custom-scrollbar::-webkit-scrollbar { width: 8px; height: 8px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--color-superficie); border-radius: 4px; border: 1px solid var(--color-borda); }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--color-opaco); }
        }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}} />

      {/* MODAL DE MOVER / COPIAR (Compacto e Centralizado com Múltiplos Ambientes) */}
      {moveCopyModal.isOpen && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setMoveCopyModal({isOpen: false, action: 'move', items: []})} />
          <div className="bg-superficie border border-borda p-5 md:p-6 rounded-[2rem] shadow-2xl z-10 w-[92vw] md:w-full max-w-md flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 transition-colors">
            
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg md:text-xl font-bold flex items-center gap-2 md:gap-3 text-texto transition-colors">
                {moveCopyModal.action === 'move' ? <ArrowRightLeft className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'} size={20} /> : <Copy className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'} size={20} />}
                {moveCopyModal.action === 'move' ? 'Mover para...' : 'Copiar para...'}
              </h3>
              <button onClick={() => setMoveCopyModal({isOpen: false, action: 'move', items: []})} className="text-opaco hover:text-texto transition bg-hover p-1.5 rounded-full"><X size={20} /></button>
            </div>
            
            {/* TOGGLE MODO: Trilhas ou Cadernos */}
            <div className={`flex p-1 rounded-xl border mb-3 transition-colors shrink-0 ${theme === 'light' ? 'bg-fundo border-borda' : 'bg-[#0f171e] border-white/5'}`}>
               <button 
                 onClick={() => { setDestMode('tracks'); setDestPath([]); }} 
                 className={`flex-1 flex justify-center items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${destMode === 'tracks' ? (theme === 'light' ? 'bg-sky-600 text-white shadow-sm' : 'bg-[#00a8e1] text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'}`}
               >
                 <Crown size={14} /> Trilhas
               </button>
               <button 
                 onClick={() => { setDestMode('notebooks'); setDestPath([]); }} 
                 className={`flex-1 flex justify-center items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${destMode === 'notebooks' ? (theme === 'light' ? 'bg-purple-600 text-white shadow-sm' : 'bg-purple-500 text-white shadow-sm') : 'text-opaco hover:text-texto hover:bg-hover'}`}
               >
                 <BookOpen size={14} /> Cadernos
               </button>
            </div>

            <div className="flex gap-2 bg-fundo border border-borda p-3 rounded-xl overflow-x-auto mb-4 items-center shrink-0 hide-scrollbar transition-colors">
               <button onClick={() => setDestPath([])} className={`p-1 rounded transition text-opaco cursor-pointer ${theme === 'light' ? 'hover:bg-sky-100 hover:text-sky-600' : 'hover:bg-white/10 hover:text-[#00a8e1]'}`}>
                 {destMode === 'tracks' ? <Crown size={16}/> : <BookOpen size={16}/>}
               </button>
               {destPath.map((p, i) => (
                  <React.Fragment key={p.id}>
                    <ChevronRight size={16} className="text-opaco shrink-0 transition-colors" />
                    <button onClick={() => setDestPath(destPath.slice(0, i+1))} className={`whitespace-nowrap text-sm font-bold text-texto transition cursor-pointer ${theme === 'light' ? 'hover:text-sky-600' : 'hover:text-[#00a8e1]'}`}>{p.name}</button>
                  </React.Fragment>
               ))}
            </div>

            <div className="flex-1 overflow-y-auto bg-fundo rounded-xl border border-borda p-2 hide-scrollbar md:custom-scrollbar relative transition-colors shadow-inner">
               {destLoading ? (
                 <div className="absolute inset-0 flex items-center justify-center"><Loader2 className={`animate-spin ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`} size={32} /></div>
               ) : (
                  destFolders.length === 0 ? <p className="text-center mt-10 text-opaco text-sm transition-colors">Nenhuma subpasta aqui. Salve os arquivos neste nível.</p> :
                  destFolders.map(f => (
                     <button key={f.id} onClick={() => setDestPath([...destPath, f])} className={`w-full text-left p-3 rounded-lg flex items-center justify-between group transition-colors cursor-pointer border-b border-borda last:border-0 ${theme === 'light' ? 'hover:bg-sky-50' : 'hover:bg-[#00a8e1]/10'}`}>
                        <div className="flex items-center gap-3">
                          {f.type === 'track' ? <Crown size={18} className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}/> : f.type === 'notebook' ? <BookOpen size={18} className={theme === 'light' ? 'text-purple-500' : 'text-purple-400'}/> : f.type === 'discipline' ? <Folder size={18} className={theme === 'light' ? 'text-sky-500' : 'text-[#00a8e1]/80'}/> : <FolderOpen size={18} className="text-opaco"/>}
                          <span className={`font-bold text-sm text-texto transition-colors line-clamp-1 ${theme === 'light' ? 'group-hover:text-sky-600' : 'group-hover:text-[#00a8e1]'}`}>{f.name}</span>
                        </div>
                        <ChevronRight size={16} className={`text-opaco transition-colors ${theme === 'light' ? 'group-hover:text-sky-600' : 'group-hover:text-[#00a8e1]'}`} />
                     </button>
                  ))
               )}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-borda shrink-0 mt-4 transition-colors">
              <button onClick={() => setMoveCopyModal({isOpen: false, action: 'move', items: []})} className={`px-4 py-2.5 md:px-5 rounded-xl text-sm font-bold transition-colors cursor-pointer shadow-sm ${theme === 'light' ? 'bg-white border border-borda text-opaco hover:text-texto hover:bg-hover' : 'bg-transparent border border-transparent text-opaco hover:text-texto hover:border-borda hover:bg-hover'}`}>Cancelar</button>
              <button 
                onClick={executeMoveCopy} 
                disabled={destLoading || isProcessingAction} 
                className={`px-5 py-2.5 md:px-6 rounded-xl text-sm font-bold text-white transition-all cursor-pointer disabled:opacity-50 flex items-center gap-2 shadow-md ${theme === 'light' ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_0_20px_rgba(0,168,225,0.4)]'}`}
              >
                {isProcessingAction ? <Loader2 size={16} className="animate-spin" /> : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE ENTRADA DE TEXTO (Substituto do Window.Prompt) */}
      {promptConfig.isOpen && (
        <div className="fixed inset-0 z-[1000] max-md:z-[90] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setPromptConfig({...promptConfig, isOpen: false})} />
          <div className="bg-superficie border-borda p-5 md:p-6 shadow-2xl z-10 w-full max-w-md md:rounded-[2rem] md:border max-md:rounded-t-3xl max-md:rounded-b-none max-md:pb-24 max-md:pt-5 max-md:border-t animate-in max-md:slide-in-from-bottom md:zoom-in-95 duration-200 transition-colors">
            <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-5" />
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg md:text-xl font-bold flex items-center gap-2 text-texto transition-colors"><Edit2 className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'} /> {promptConfig.title}</h3>
              <button onClick={() => setPromptConfig({...promptConfig, isOpen: false})} className="text-opaco hover:text-texto transition cursor-pointer bg-hover p-1.5 rounded-full"><X size={20} /></button>
            </div>
            <input 
              type="text" placeholder={promptConfig.placeholder} value={promptConfig.value}
              onChange={(e) => setPromptConfig({...promptConfig, value: e.target.value})} 
              onKeyDown={(e) => {
                if (e.key === 'Enter' && promptConfig.value.trim()) {
                  promptConfig.onConfirm(promptConfig.value);
                  setPromptConfig({...promptConfig, isOpen: false});
                }
              }} 
              className={`w-full bg-fundo border border-borda rounded-xl p-4 text-sm md:text-base text-texto focus:outline-none transition-colors mb-6 shadow-inner ${theme === 'light' ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} autoFocus
            />
            <div className="flex justify-end gap-3">
              <button onClick={() => setPromptConfig({...promptConfig, isOpen: false})} className={`px-4 py-2.5 md:px-5 rounded-xl text-sm font-bold transition-colors cursor-pointer shadow-sm ${theme === 'light' ? 'bg-white border border-borda text-opaco hover:text-texto hover:bg-hover' : 'bg-transparent border border-transparent text-opaco hover:text-texto hover:border-borda hover:bg-hover'}`}>Cancelar</button>
              <button 
                onClick={() => { promptConfig.onConfirm(promptConfig.value); setPromptConfig({...promptConfig, isOpen: false}); }} 
                disabled={!promptConfig.value.trim()} 
                className={`px-5 py-2.5 md:px-6 rounded-xl text-sm font-bold text-white transition-all cursor-pointer disabled:opacity-50 shadow-md ${theme === 'light' ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_0_20px_rgba(0,168,225,0.4)]'}`}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {isNewFolderModalOpen && (
        <div className="fixed inset-0 z-[1000] max-md:z-[90] flex items-center justify-center p-4 max-md:p-0 max-md:items-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsNewFolderModalOpen(false)} />
          <div className="bg-superficie border-borda p-5 md:p-6 shadow-2xl z-10 w-full max-w-md md:rounded-[2rem] md:border max-md:rounded-t-3xl max-md:rounded-b-none max-md:pb-24 max-md:pt-5 max-md:border-t animate-in max-md:slide-in-from-bottom md:zoom-in-95 duration-200 transition-colors">
            <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-5" />
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg md:text-xl font-bold flex items-center gap-2 text-texto transition-colors"><FolderPlus className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'} /> Criar Nova Pasta</h3>
              <button onClick={() => setIsNewFolderModalOpen(false)} className="text-opaco hover:text-texto transition cursor-pointer bg-hover p-1.5 rounded-full"><X size={20} /></button>
            </div>
            <p className="text-[11px] md:text-sm text-opaco mb-4 transition-colors">Esta pasta será criada no diretório atual.</p>
            <input 
              type="text" placeholder="Nome da Pasta..." value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()} 
              className={`w-full bg-fundo border border-borda rounded-xl p-4 text-sm md:text-base text-texto focus:outline-none transition-colors mb-6 shadow-inner ${theme === 'light' ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`} autoFocus
            />
            <div className="flex justify-end gap-3">
              <button onClick={() => setIsNewFolderModalOpen(false)} className={`px-4 py-2.5 md:px-5 rounded-xl text-sm font-bold transition-colors cursor-pointer shadow-sm ${theme === 'light' ? 'bg-white border border-borda text-opaco hover:text-texto hover:bg-hover' : 'bg-transparent border border-transparent text-opaco hover:text-texto hover:border-borda hover:bg-hover'}`}>Cancelar</button>
              <button onClick={(e) => handleCreateFolder(e)} disabled={!newFolderName.trim()} className={`px-5 py-2.5 md:px-6 rounded-xl text-sm font-bold text-white transition-all cursor-pointer disabled:opacity-50 shadow-md ${theme === 'light' ? 'bg-sky-600 hover:bg-sky-700 shadow-sky-600/30' : 'bg-[#00a8e1] hover:bg-sky-400 shadow-[0_0_20px_rgba(0,168,225,0.4)]'}`}>Criar Pasta</button>
            </div>
          </div>
        </div>
      )}

      {/* SIDEBAR PC (Oculto no Mobile) */}
      <aside className="w-[270px] rk-sidebar bg-superficie hidden md:flex flex-col shadow-[2px_0_15px_rgba(0,0,0,0.1)] z-[100] border-r border-borda relative transition-colors duration-400">
        
        <div className="pt-8 pb-6 px-6 border-b border-borda mb-4 flex justify-center items-center relative transition-colors">
          <img src={`${assetPrefix}/logo.png`} alt="Logo" className="h-40 w-auto max-w-[200px] object-contain drop-shadow-xl" />
        </div>

        <nav className="flex flex-col flex-1 overflow-y-auto pb-5 custom-scrollbar">
          
          <button onClick={() => { setIsGlobalPerformanceMode(false); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); onSelectTrack(null); setFolderPath([]); sessionStorage.removeItem('reino_activeTrack'); setIsAttentionMode(false); setIsNotebookMode(false); }} className={`py-3.5 px-6 flex items-center gap-3 text-sm font-bold transition-colors border-l-4 w-full text-left cursor-pointer ${!isGlobalPerformanceMode && !activeTrack && !isAttentionMode && !isNotebookMode ? (theme === 'light' ? 'border-sky-600 bg-sky-50 text-sky-700' : 'border-[#00a8e1] bg-[#00a8e1]/10 text-texto') : 'border-transparent text-opaco hover:bg-hover hover:text-texto'}`}>
             <LayoutGrid size={18} /> Visão Geral
          </button>

          <div className="flex items-center justify-between mt-6 mb-2 px-6">
            <span className="text-[11px] uppercase text-opaco font-bold tracking-widest transition-colors">Suas Trilhas</span>
            <button onClick={handleCreateTrack} className={`transition-colors p-1 rounded cursor-pointer ${theme === 'light' ? 'text-sky-600 hover:bg-sky-100' : 'text-[#00a8e1] hover:bg-[#00a8e1]/10'}`} title="Nova Trilha"><Plus size={16} /></button>
          </div>
          
          {orderedTracks.map(track => {
            const isPinned = pinnedTrackId === track.id;
            const isTrackActive = !isGlobalPerformanceMode && activeTrack === track.id && !isAttentionMode && !isNotebookMode;
            return (
              <div key={track.id} data-active={isTrackActive ? 'true' : 'false'} className="rk-sidebar-track-row relative group">
                <button onClick={() => { setIsGlobalPerformanceMode(false); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); onSelectTrack(track.id); setFolderPath([]); setIsAttentionMode(false); setIsNotebookMode(false); }} className={`py-3.5 px-6 pr-24 flex items-center text-sm font-bold transition-colors border-l-4 w-full text-left cursor-pointer ${isTrackActive ? (theme === 'light' ? 'border-sky-600 bg-sky-50 text-sky-700' : 'border-[#00a8e1] bg-[#00a8e1]/10 text-texto') : 'border-transparent text-opaco hover:bg-hover hover:text-texto'}`}>
                  <span className="truncate">{track.name}</span>
                </button>
                <div className="rk-sidebar-track-actions absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    data-pinned={isPinned ? 'true' : 'false'}
                    onClick={(e) => handleTogglePinTrack(e, track.id)}
                    className={`rk-sidebar-track-act-btn p-1.5 rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-sky-600' : 'text-opaco hover:text-[#00a8e1]'}`}
                    title={isPinned ? 'Desafixar' : 'Colocar em 1º lugar'}
                  >
                    <Pin size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleRenameTrack(e, track.id, track.name)}
                    className={`rk-sidebar-track-act-btn p-1.5 rounded-lg transition-colors cursor-pointer ${theme === 'light' ? 'text-opaco hover:text-sky-600' : 'text-opaco hover:text-[#00a8e1]'}`}
                    title="Renomear"
                  >
                    <PencilLine size={14} />
                  </button>
                  <button
                    type="button"
                    data-danger="true"
                    onClick={(e) => handleDeleteTrack(e, track.id)}
                    className="rk-sidebar-track-act-btn p-1.5 rounded-lg text-opaco hover:text-red-500 transition-colors cursor-pointer"
                    title="Excluir"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}

          {/* === A NOVA ABA: MEUS CADERNOS === */}
          <div className="flex items-center justify-between mt-6 mb-2 px-6">
            <span className="text-[11px] uppercase text-opaco font-bold tracking-widest transition-colors">Sua Biblioteca</span>
          </div>
          <button 
            onClick={() => { setIsGlobalPerformanceMode(false); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); setIsNotebookMode(true); setFolderPath([]); onSelectTrack(null); setIsAttentionMode(false); sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); }} 
            className={`py-3.5 px-6 flex items-center gap-3 text-sm font-bold transition-colors w-full text-left cursor-pointer border-l-4 ${!isGlobalPerformanceMode && isNotebookMode ? (theme === 'light' ? 'border-purple-600 bg-purple-50 text-purple-700' : 'border-purple-500 bg-purple-500/10 text-purple-400') : 'border-transparent text-opaco hover:bg-hover hover:text-texto'}`}
          >
            <FolderOpen size={18} className={!isGlobalPerformanceMode && isNotebookMode ? (theme === 'light' ? 'text-purple-600' : 'text-purple-400') : 'text-opaco'} /> Meus Cadernos
          </button>

          <span className="mt-8 mb-2 px-6 text-[11px] uppercase text-opaco font-bold tracking-widest opacity-50 transition-colors">Ferramentas</span>

          <button onClick={() => onOpenModule('planner')} className="py-3.5 px-6 flex items-center gap-3 text-sm font-bold border-l-4 border-transparent text-opaco hover:bg-hover hover:text-texto transition-colors w-full text-left cursor-pointer">
             <CalendarDays size={18} /> Agenda (Planner)
          </button>

          <button onClick={(e) => { e.stopPropagation(); onOpenModule('studio'); }} className="py-3.5 px-6 flex items-center gap-3 text-sm font-bold border-l-4 border-transparent text-opaco hover:bg-hover hover:text-texto transition-colors w-full text-left cursor-pointer">
             <PlusCircle size={18} /> Stúdio de Criação
          </button>
          
          <button onClick={(e) => { e.stopPropagation(); onOpenModule('importer_mass'); }} className="py-3.5 px-6 flex items-center gap-3 text-sm font-bold border-l-4 border-transparent text-opaco hover:bg-hover hover:text-texto transition-colors w-full text-left cursor-pointer">
            <FileText size={18} /> Import. Inteligente
          </button>
          
          <button 
            onClick={() => { setIsGlobalPerformanceMode(false); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); setIsAttentionMode(true); setFolderPath([]); onSelectTrack(null); setIsNotebookMode(false); sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); }} 
            className={`py-3.5 px-6 flex items-center gap-3 text-sm font-bold transition-colors w-full text-left cursor-pointer border-l-4 ${!isGlobalPerformanceMode && isAttentionMode ? (theme === 'light' ? 'border-red-600 bg-red-50 text-red-700' : 'border-red-500 bg-red-500/10 text-red-500') : 'border-transparent text-opaco hover:bg-hover hover:text-texto'}`}
          >
            <AlertCircle size={18} className={!isGlobalPerformanceMode && isAttentionMode ? (theme === 'light' ? 'text-red-600' : 'text-red-500') : 'text-opaco'} /> Central de Atenção
          </button>
        </nav>
      </aside>

      {/* BOTTOM TAB BAR (MOBILE) - ELEGANTE & SLIM (Efeito Vidro com Linha Azul) */}
      <nav 
        className="md:hidden fixed bottom-0 rk-bottom-nav left-0 right-0 rounded-t-3xl bg-superficie/80 backdrop-blur-2xl border-t z-[100] transition-colors duration-300 pb-2 pt-1" 
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))', borderColor: theme === 'light' ? 'rgba(2, 132, 199, 0.3)' : 'rgba(0, 168, 225, 0.3)' }}
      >
         
         {/* BOTÃO PLAY FIXO NO CENTRO (COM RECORTE DE ENCAIXE SUTIL) */}
         <div className="absolute left-1/2 -translate-x-1/2 -top-5 z-20 pointer-events-auto p-1 bg-fundo/80 backdrop-blur-xl rounded-full shadow-sm">
            <button 
              onClick={handleSmartPlay} 
              className={`rk-play-fab w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform hover:scale-105 cursor-pointer ${theme === 'light' ? 'bg-sky-600 text-white' : 'bg-[#00a8e1] text-white'}`}
              title="Iniciar Mix Diário"
            >
               <Play size={24} className="fill-current ml-1" />
            </button>
         </div>

         {/* CARROSSEL INTELIGENTE (Contínuo com lacunas fantasma alinhadas ao centro) */}
         <div className="flex w-full overflow-x-auto hide-scrollbar snap-x snap-mandatory relative z-10 pointer-events-auto">
           
           <button onClick={() => startTransition(() => { setIsGlobalPerformanceMode(false); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); onSelectTrack(null); setFolderPath([]); setIsAttentionMode(false); setIsNotebookMode(false); sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); })} className={`w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 transition-colors ${!isGlobalPerformanceMode && !activeTrack && !isAttentionMode && !isNotebookMode ? (theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]') : 'text-opaco hover:text-texto'}`}>
              <LayoutGrid size={20} />
              <span className="text-[9px] font-bold">Início</span>
           </button>
           
           <button onClick={() => startTransition(() => onOpenModule('planner'))} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 text-opaco hover:text-texto transition-colors">
              <CalendarDays size={20} />
              <span className="text-[9px] font-bold">Agenda</span>
           </button>
           
           {/* ESPAÇADOR FANTASMA 1 (Centro da View 1) */}
           <div className="w-[20%] shrink-0 snap-center pointer-events-none opacity-0"></div>
           
           <button onClick={() => startTransition(() => { setIsGlobalPerformanceMode(false); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); setIsNotebookMode(true); setFolderPath([]); onSelectTrack(null); setIsAttentionMode(false); sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); })} className={`w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 transition-colors ${!isGlobalPerformanceMode && isNotebookMode ? (theme === 'light' ? 'text-purple-600' : 'text-purple-500') : 'text-opaco hover:text-texto'}`}>
              <FolderOpen size={20} />
              <span className="text-[9px] font-bold">Cadernos</span>
           </button>

           <button onClick={() => startTransition(() => { setIsGlobalPerformanceMode(false); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); setIsAttentionMode(true); setFolderPath([]); onSelectTrack(null); setIsNotebookMode(false); sessionStorage.removeItem('reino_activeTrack'); sessionStorage.removeItem('reino_folderPath'); })} className={`w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 transition-colors ${!isGlobalPerformanceMode && isAttentionMode ? (theme === 'light' ? 'text-red-600' : 'text-red-500') : 'text-opaco hover:text-texto'}`}>
              <AlertCircle size={20} />
              <span className="text-[9px] font-bold">Atenção</span>
           </button>

           {/* ESPAÇADOR FANTASMA 2 (Centro da View 2) */}
           <div className="w-[20%] shrink-0 snap-center pointer-events-none opacity-0"></div>

           <button onClick={(e) => { e.stopPropagation(); startTransition(() => onOpenModule('studio')); }} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 text-opaco hover:text-texto transition-colors cursor-pointer">
              <Plus size={20} />
              <span className="text-[9px] font-bold">Criar</span>
           </button>

           <button onClick={() => startTransition(() => onOpenModule('importer_mass'))} className="w-[20%] shrink-0 flex flex-col items-center gap-1 p-2 text-opaco hover:text-texto transition-colors cursor-pointer">
              <FileText size={20} />
              <span className="text-[9px] font-bold">Importar</span>
           </button>

         </div>
      </nav>

      {/* ÁREA PRINCIPAL */}
      <main className="rk-main-area flex-1 flex flex-col min-h-screen w-full max-w-[100vw] overflow-y-auto overflow-x-hidden relative bg-fundo hide-scrollbar md:custom-scrollbar transition-colors duration-300 pb-32 md:pb-0">
        
        {/* HEADER FLUTUANTE (Apenas Ferramentas de Sistema) */}
        <div className="absolute top-4 right-4 md:top-6 md:right-8 flex justify-end items-center z-[90] pointer-events-none transition-colors duration-300 w-auto">
          
          <div className="flex items-center justify-end gap-1.5 md:gap-3 pointer-events-auto w-auto">
            
            {/* RELÓGIO */}
            <div className={`rk-header-pill backdrop-blur-xl border px-3 py-1.5 md:px-4 md:py-2 rounded-full flex items-center shadow-lg transition-colors shrink-0 ${theme === 'light' ? 'bg-white/80 border-white/40 text-texto' : 'bg-[#0f171e]/80 border-white/10 text-white'}`}>
              <span className="text-[10px] md:text-sm font-bold tracking-widest">{clock}</span>
            </div>

            {/* DESEMPENHO */}
            <button
              onClick={(e) => { e.stopPropagation(); setIsGlobalPerformanceMode(prev => !prev); }}
              className={`rk-header-pill backdrop-blur-xl border w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center shadow-lg transition-colors cursor-pointer shrink-0 ${
                isGlobalPerformanceMode
                  ? (theme === 'light' ? 'bg-sky-600 border-sky-600 text-white' : 'bg-[#00a8e1] border-[#00a8e1] text-white')
                  : (theme === 'light' ? 'bg-white/80 border-white/40 text-sky-600 hover:bg-white' : 'bg-[#0f171e]/80 border-white/10 text-[#00a8e1] hover:bg-[#19222c]')
              }`}
              title={isGlobalPerformanceMode ? 'Fechar Desempenho' : 'Meu Desempenho'}
            >
              <BarChart2 size={14} className="md:w-5 md:h-5" />
            </button>
            
            {/* SELETOR RÁPIDO DE TEMA GLOBAL */}
            <div className="relative shrink-0">
              <button
                onClick={(e) => { e.stopPropagation(); setIsThemePickerOpen(prev => !prev); }}
                className={`rk-header-pill backdrop-blur-xl border w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center shadow-lg transition-colors cursor-pointer shrink-0 ${theme === 'light' ? 'bg-white/80 border-white/40 text-sky-600 hover:bg-white' : 'bg-[#0f171e]/80 border-white/10 text-[#00a8e1] hover:bg-[#19222c]'}`}
                title="Alterar Tema do Sistema"
              >
                {systemTheme === 'dark' ? (
                  <Sun size={14} className="md:w-5 md:h-5" />
                ) : systemTheme === 'light' ? (
                  <Moon size={14} className="md:w-5 md:h-5" />
                ) : (
                  <Palette size={14} className="md:w-5 md:h-5" />
                )}
              </button>

              {isThemePickerOpen && (
                <>
                  <div
                    className="fixed inset-0 z-[9998]"
                    onClick={(e) => { e.stopPropagation(); setIsThemePickerOpen(false); }}
                  />
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-full mt-2.5 w-60 rounded-2xl bg-superficie border border-borda shadow-2xl p-2 z-[9999] flex flex-col gap-1 animate-in fade-in zoom-in-95 duration-150"
                  >
                    <span className="text-[10px] font-black uppercase tracking-widest text-opaco px-2.5 py-1">
                      Tema do Sistema
                    </span>
                    {SYSTEM_THEMES.map((t) => {
                      const active = systemTheme === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => handleSelectSystemTheme(t.id)}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-hover text-texto'
                              : 'text-opaco hover:bg-hover hover:text-texto'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-5 h-5 rounded-full border border-black/25 shrink-0 flex items-center justify-center overflow-hidden"
                              style={{ background: t.previewBg }}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ background: t.previewAccent }}
                              />
                            </span>
                            <span className="truncate">{t.name}</span>
                          </span>
                          {active && <Check size={14} className="shrink-0 text-emerald-500" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* BOTÃO DE SINCRONIZAÇÃO NUVEM <-> LOCAL */}
            <button 
              onClick={async (e) => { 
                e.stopPropagation(); 
                const btn = e.currentTarget;
                btn.classList.add('animate-spin'); // Gira o botão enquanto baixa
                try {
                  const { syncDatabase } = await import('../database/sync');
                  await syncDatabase();
                  setPlannerRefreshKey((prev) => prev + 1); // Recarrega a tela para mostrar as pastas novas
                } catch(err: any) {
                  alert("Erro ao sincronizar: " + err.message);
                } finally {
                  btn.classList.remove('animate-spin');
                }
              }} 
              className={`rk-header-pill backdrop-blur-xl border w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center shadow-lg transition-colors cursor-pointer shrink-0 ${theme === 'light' ? 'bg-white/80 border-white/40 text-sky-600 hover:bg-sky-50' : 'bg-[#0f171e]/80 border-white/10 text-[#00a8e1] hover:bg-[#19222c]'}`}
              title="Sincronizar com a Nuvem"
            >
              <RefreshCw size={14} className="md:w-5 md:h-5" />
            </button>

          </div>

          {/* BOTÃO CONFIGURAÇÕES (USUÁRIO) */}
          <div className="relative shrink-0 pointer-events-auto ml-1.5 md:ml-3">
            <button
              onClick={(e) => { e.stopPropagation(); setIsUserMenuOpen(true); }}
              className={`rk-header-pill backdrop-blur-xl border w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center shadow-lg transition-colors cursor-pointer ${theme === 'light' ? 'bg-white/80 border-white/40 text-sky-600 hover:bg-white' : 'bg-[#0f171e]/80 border-white/10 text-[#00a8e1] hover:bg-[#19222c]'}`}
              title="Configurações"
            >
              <User size={14} className="md:w-5 md:h-5" />
            </button>
          </div>
        </div>

        {isGlobalPerformanceMode ? (
          <HomePerformanceDashboard
            theme={theme}
            tracks={orderedTracks}
            pinnedTrackId={pinnedTrackId}
            refreshTrigger={plannerRefreshKey}
            onBack={() => setIsGlobalPerformanceMode(false)}
            onOpenModule={onOpenModule}
            onQuickStart={onQuickStart}
          />
        ) : !activeTrack && !isAttentionMode && !isNotebookMode ? (
          <div className="flex flex-col pb-20">
            {/* PAINEL DE PERFIL GAMIFICADO (BANNER) */}
            <div
              className={`rk-hero-banner relative overflow-hidden w-full max-md:min-h-[var(--hero-mobile-min-h)] max-md:pt-[var(--hero-mobile-pt)] max-md:pb-[var(--hero-mobile-pb)] max-md:items-end md:h-[45vh] md:min-h-[350px] md:pt-8 md:pb-4 md:items-center flex px-6 md:px-16 transition-all duration-300 ${
                systemTheme === 'dark' ? 'border-b-0' : 'border-b border-borda'
              }`}
              style={
                {
                  '--hero-mobile-min-h': `clamp(${MOBILE_HERO_CONFIG.alturaMinimaPx}px, ${MOBILE_HERO_CONFIG.alturaIdealTelaVh}svh, ${MOBILE_HERO_CONFIG.alturaMaximaPx}px)`,
                  '--hero-mobile-pt': `${MOBILE_HERO_CONFIG.distanciaMinimaDoTopoPx}px`,
                  '--hero-mobile-pb': `${MOBILE_HERO_CONFIG.distanciaXpDaBordaInferiorPx}px`,
                  '--hero-mobile-bg-pos': MOBILE_HERO_CONFIG.focoImagemMobile,
                } as React.CSSProperties
              }
            >
              
              {bgImages.map((img, index) => (
                <div 
                  key={img}
                  className={`rk-hero-bg-photo absolute inset-0 z-0 transition-opacity duration-1000 ease-in-out max-md:[background-position:var(--hero-mobile-bg-pos)] md:[background-position:center_20%] ${index === bgIndex ? 'opacity-100' : 'opacity-0'}`} 
                  style={{
                    backgroundImage: `linear-gradient(to right, var(--color-fundo) 22%, transparent 96%), url('${img}')`,
                    backgroundSize: 'cover',
                    backgroundRepeat: 'no-repeat',
                  }}
                />
              ))}
              <div
                className="rk-hero-fade absolute -bottom-px inset-x-0 h-[155px] md:h-[180px] z-10 pointer-events-none transition-colors duration-300"
                style={{
                  background:
                    'linear-gradient(to top, var(--color-fundo) 0%, var(--color-fundo) 14%, transparent 100%)',
                }}
              />
              
              <div className="w-full flex flex-col md:flex-row items-start md:items-center justify-between z-20 gap-8">
                
                <div className="max-w-[600px] mt-2 md:mt-0">
                  <div className={`text-white font-bold text-[10px] uppercase px-3 py-1.5 rounded-full tracking-widest inline-flex items-center gap-2 mb-4 shadow-lg ${theme === 'light' ? 'bg-sky-600 shadow-sky-600/20' : 'bg-[#00a8e1] shadow-[#00a8e1]/20'}`}>
                    <Crown size={14} /> Nível {userProfile?.patenta || 'Iniciante'}
                  </div>
                  <h1 className="text-3xl md:text-5xl font-black mb-3 text-texto drop-shadow-sm tracking-tight transition-colors duration-300 flex items-center gap-3 md:gap-4">
  <Crown className="w-8 h-8 md:w-12 md:h-12 text-texto" strokeWidth={2.5} />
  QG Real
</h1>
                  <p className="text-base md:text-lg text-opaco font-medium leading-relaxed max-w-[450px] transition-colors duration-300">Selecione uma Trilha no menu ou acesse uma das suas ferramentas para continuar evoluindo.</p>
                  
                  {/* PÍLULAS DE ESTATÍSTICAS E BOTÃO SMART MIX DESKTOP */}
                  <div className="flex items-center flex-wrap gap-2 md:gap-3 mt-6 md:mt-8">
                    <div className={`backdrop-blur-xl border px-3 py-1.5 md:px-4 md:py-2 rounded-full flex items-center gap-1.5 shadow-sm transition-colors cursor-default ${theme === 'light' ? 'bg-white/80 border-white/40 text-texto' : 'bg-[#0f171e]/80 border-white/10 text-white'}`} title={`Nível ${userProfile?.patenta || 'Iniciante'}`}>
                      <ArrowUpZA size={14} className="text-emerald-500 rotate-180 md:w-4 md:h-4" />
                      <span className="text-xs md:text-sm font-bold tracking-widest">{userProfile?.elo || 1000} <span className="text-opaco font-medium">XP</span></span>
                    </div>
                    
                    <div className={`backdrop-blur-xl border px-3 py-1.5 md:px-4 md:py-2 rounded-full flex items-center gap-1.5 shadow-sm transition-colors cursor-default ${theme === 'light' ? 'bg-white/80 border-white/40 text-texto' : 'bg-[#0f171e]/80 border-white/10 text-white'}`} title="Questões Resolvidas">
                      <Target size={14} className={`md:w-4 md:h-4 ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
                      <span className="text-xs md:text-sm font-bold tracking-widest">{userProfile?.questions || 0}</span>
                    </div>
                    
                    <div className={`backdrop-blur-xl border px-3 py-1.5 md:px-4 md:py-2 rounded-full flex items-center gap-1.5 shadow-sm transition-colors cursor-default ${theme === 'light' ? 'bg-white/80 border-white/40 text-texto' : 'bg-[#0f171e]/80 border-white/10 text-white'}`} title="Flashcards Revisados">
                      <Zap size={14} className={`md:w-4 md:h-4 ${theme === 'light' ? 'text-orange-600' : 'text-orange-500'}`} />
                      <span className="text-xs md:text-sm font-bold tracking-widest">{userProfile?.flashcards || 0}</span>
                    </div>

                    {/* BOTÃO SMART MIX (Exclusivo Desktop - Aparece após as estatísticas) */}
                    <button 
                      onClick={handleSmartPlay}
                      className={`rk-play-fab hidden md:flex items-center gap-2 px-5 py-2 rounded-full font-black text-xs uppercase tracking-widest shadow-lg transition-all cursor-pointer hover:scale-105 hover:-translate-y-0.5 md:ml-2 ${theme === 'light' ? 'bg-gradient-to-r from-sky-600 to-sky-500 text-white shadow-sky-600/30' : 'bg-gradient-to-r from-[#00a8e1] to-sky-400 text-white shadow-[0_0_20px_rgba(0,168,225,0.4)]'}`}
                      title="Iniciar Mix Diário"
                    >
                      <Play size={16} className="fill-current" /> Play Hard
                    </button>

                    {/* ATALHO 1 TOQUE: MODO PODCAST / REVISÃO AUDITIVA */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAudioReviewConfig({
                          source: 'mixed_due',
                          mode: 'interactive',
                          qty: 15,
                        });
                      }}
                      className={`backdrop-blur-xl border px-3.5 py-1.5 md:px-4 md:py-2 rounded-full flex items-center gap-1.5 font-black text-[11px] md:text-xs uppercase tracking-wider shadow-lg transition-all cursor-pointer hover:scale-105 hover:-translate-y-0.5 ${
                        theme === 'light'
                          ? 'bg-white/90 border-sky-300 text-sky-700 hover:bg-sky-600 hover:text-white hover:border-sky-600'
                          : 'bg-[#0f171e]/85 border-[#00a8e1]/40 text-[#00a8e1] hover:bg-[#00a8e1] hover:text-white'
                      }`}
                      title="Iniciar Revisão Auditiva / Modo Podcast"
                    >
                      <Headphones size={14} className="md:w-4 md:h-4" />
                      <span>Podcast</span>
                    </button>
                  </div>

                </div>

                {/* Mantendo o espaçamento invisível para equilibrar o layout no desktop */}
                <div className="hidden md:flex w-[280px]"></div>

              </div>
            </div>

            {/* CARROSSEL DE TRILHAS EM LISTA (APENAS MOBILE) */}
            <div className="md:hidden px-6 mt-6 z-20 relative animate-in fade-in w-full overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] uppercase text-opaco font-bold tracking-widest transition-colors">Suas Trilhas</span>
              </div>
              <div ref={tracksCarouselRef} className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-4 hide-scrollbar w-full">
                
                {/* Trilhas Criadas (Formato de Lista Horizontal - Fixada sempre em 1º) */}
                {orderedTracks.map(track => {
                  const isPinned = pinnedTrackId === track.id;
                  return (
                    <div 
                      key={track.id}
                      onClick={() => { setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory'); onSelectTrack(track.id); setFolderPath([]); setIsAttentionMode(false); setIsNotebookMode(false); }}
                      className={`rk-track-pill-card shrink-0 snap-center w-full p-3 rounded-2xl border transition-all cursor-pointer flex flex-row items-center justify-between shadow-sm relative group ${activeTrack === track.id && !isAttentionMode && !isNotebookMode ? (theme === 'light' ? 'bg-sky-50 border-sky-500 text-sky-700' : 'bg-[#00a8e1]/10 border-[#00a8e1] text-texto') : (theme === 'light' ? 'bg-white border-borda text-opaco hover:border-sky-300' : 'bg-superficie border-borda text-white hover:border-[#00a8e1]/50')}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${activeTrack === track.id ? (theme === 'light' ? 'bg-sky-600 text-white shadow-sm' : 'bg-[#00a8e1] text-white shadow-[0_0_10px_rgba(0,168,225,0.3)]') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda' : 'bg-fundo text-white border border-borda')}`}>
                          <Crown size={18} />
                        </div>
                        <span className={`font-bold text-sm truncate ${activeTrack === track.id ? 'text-texto' : ''}`}>{track.name}</span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-2 relative z-20">
                        <button
                          onClick={(e) => handleTogglePinTrack(e, track.id)}
                          className={`p-2 rounded-xl transition-colors cursor-pointer ${theme === 'light' ? 'hover:bg-sky-100 hover:text-sky-600 text-opaco' : 'hover:bg-white/10 hover:text-[#00a8e1] text-white'}`}
                          title={isPinned ? 'Desafixar' : 'Colocar em 1º lugar'}
                        >
                          <Pin size={16} />
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); handleRenameTrack(e, track.id, track.name); }} className={`p-2 rounded-xl transition-colors cursor-pointer ${theme === 'light' ? 'hover:bg-sky-100 hover:text-sky-600 text-opaco' : 'hover:bg-white/10 hover:text-[#00a8e1] text-white'}`} title="Renomear"><PencilLine size={16}/></button>
                        <button onClick={(e) => { e.stopPropagation(); handleDeleteTrack(e, track.id); }} className={`p-2 rounded-xl transition-colors cursor-pointer ${theme === 'light' ? 'hover:bg-red-100 hover:text-red-600 text-opaco' : 'hover:bg-white/10 hover:text-red-500 text-white'}`} title="Excluir"><Trash2 size={16}/></button>
                      </div>
                    </div>
                  );
                })}

                {/* Botão de Adicionar Nova Trilha (Mesmo Formato) */}
                <div 
                  onClick={handleCreateTrack}
                  className={`shrink-0 snap-center w-full p-3 rounded-2xl border border-dashed transition-all cursor-pointer flex flex-row items-center gap-3 shadow-sm ${theme === 'light' ? 'bg-fundo border-borda text-opaco hover:text-sky-600 hover:border-sky-300' : 'bg-superficie border-white/20 text-white hover:text-[#00a8e1] hover:border-[#00a8e1]/50'}`}
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${theme === 'light' ? 'bg-white border border-borda shadow-sm' : 'bg-fundo border border-white/20'}`}>
                    <Plus size={20}/>
                  </div>
                  <span className="font-bold text-sm">Criar Nova Trilha</span>
                </div>
              </div>
            </div>

            {/* BOTÕES DE ATALHO RÁPIDO */}
            <div className="px-6 md:px-16 mt-4 md:-mt-8 z-20 relative w-full overflow-visible">
              <div className="grid grid-cols-3 md:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4">
                
                <div onClick={() => onOpenModule('questions')} className={`rk-shortcut-card bg-superficie border rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1.5 transition-all cursor-pointer group flex flex-col items-center text-center ${theme === 'light' ? 'border-sky-300 shadow-md' : 'border-borda hover:border-[#00a8e1]/50 hover:shadow-xl'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 md:mb-3 transition-all duration-300 ${theme === 'light' ? 'bg-sky-100 text-sky-600 group-hover:bg-sky-600 group-hover:text-white' : 'bg-[#00a8e1]/10 text-[#00a8e1] group-hover:bg-[#00a8e1] group-hover:text-white'}`}><Target size={20} /></div>
                  <h3 className="text-texto font-bold text-[11px] md:text-sm transition-colors duration-300 leading-tight">Banco de Questões</h3>
                </div>
                
                <div onClick={() => onOpenModule('flashcards')} className={`rk-shortcut-card bg-superficie border rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1.5 transition-all cursor-pointer group flex flex-col items-center text-center ${theme === 'light' ? 'border-orange-300 shadow-md' : 'border-borda hover:border-orange-500/50 hover:shadow-xl'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 md:mb-3 transition-all duration-300 ${theme === 'light' ? 'bg-orange-100 text-orange-600 group-hover:bg-orange-600 group-hover:text-white' : 'bg-orange-500/10 text-orange-500 group-hover:bg-orange-500 group-hover:text-white'}`}><Zap size={20} /></div>
                  <h3 className="text-texto font-bold text-[11px] md:text-sm transition-colors duration-300 leading-tight">Flashcards</h3>
                </div>

                <div onClick={() => onOpenModule('mindmap')} className={`rk-shortcut-card bg-superficie border rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1.5 transition-all cursor-pointer group flex flex-col items-center text-center ${theme === 'light' ? 'border-amber-300 shadow-md' : 'border-borda hover:border-yellow-500/50 hover:shadow-xl'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 md:mb-3 transition-all duration-300 ${theme === 'light' ? 'bg-amber-100 text-amber-600 group-hover:bg-amber-500 group-hover:text-white' : 'bg-yellow-500/10 text-yellow-500 group-hover:bg-yellow-500 group-hover:text-white'}`}><Network size={20} /></div>
                  <h3 className="text-texto font-bold text-[11px] md:text-sm transition-colors duration-300 leading-tight">Mapas Mentais</h3>
                </div>

                <div onClick={() => onOpenModule('notes')} className={`rk-shortcut-card bg-superficie border rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1.5 transition-all cursor-pointer group flex flex-col items-center text-center ${theme === 'light' ? 'border-emerald-300 shadow-md' : 'border-borda hover:border-emerald-500/50 hover:shadow-xl'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 md:mb-3 transition-all duration-300 ${theme === 'light' ? 'bg-emerald-100 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white' : 'bg-emerald-500/10 text-emerald-500 group-hover:bg-emerald-500 group-hover:text-white'}`}><BookOpen size={20} /></div>
                  <h3 className="text-texto font-bold text-[11px] md:text-sm transition-colors duration-300 leading-tight">Notas de Estudo</h3>
                </div>
                
                <div onClick={() => onOpenModule('simulados')} className={`rk-shortcut-card bg-superficie border rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1.5 transition-all cursor-pointer group flex flex-col items-center text-center ${theme === 'light' ? 'border-purple-300 shadow-md' : 'border-borda hover:border-purple-500/50 hover:shadow-xl'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 md:mb-3 transition-all duration-300 ${theme === 'light' ? 'bg-purple-100 text-purple-600 group-hover:bg-purple-600 group-hover:text-white' : 'bg-purple-500/10 text-purple-500 group-hover:bg-purple-500 group-hover:text-white'}`}><Timer size={20} /></div>
                  <h3 className="text-texto font-bold text-[11px] md:text-sm transition-colors duration-300 leading-tight">Simulados</h3>
                </div>
                
                <div onClick={() => onOpenModule('pesquisa_mestre')} className={`rk-shortcut-card bg-superficie border rounded-2xl p-4 md:p-5 shadow-sm hover:-translate-y-1.5 transition-all cursor-pointer group flex flex-col items-center text-center ${theme === 'light' ? 'border-sky-300 shadow-md' : 'border-borda hover:border-[#00a8e1]/50 hover:shadow-xl'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 md:mb-3 transition-all duration-300 ${theme === 'light' ? 'bg-sky-600 text-white shadow-md shadow-sky-600/20 group-hover:bg-sky-700' : 'bg-[#00a8e1] text-white shadow-[0_0_15px_rgba(0,168,225,0.4)] group-hover:bg-sky-400'}`}><BrainCircuit size={20} /></div>
                  <h3 className={`font-bold text-[11px] md:text-sm transition-colors duration-300 leading-tight ${theme === 'light' ? 'text-sky-700' : 'text-[#00a8e1]'}`}>Assistente NOB</h3>
                </div>

              </div>
            </div>

            {/* CENTRAL DE MISSÕES DIÁRIAS */}
            <div className="mt-12 z-20 relative animate-in fade-in slide-in-from-bottom-8 w-full overflow-visible md:px-16">
              <div className="flex items-center justify-between mb-2 md:mb-6 px-6 md:px-0 w-full">
                <h2 className="rk-section-title text-xl md:text-2xl font-black text-texto flex items-center gap-2 md:gap-3 drop-shadow-sm transition-colors duration-300">
                  <Target className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'} size={24} /> Suas Missões
                </h2>
              </div>

              {/* SNAP CAROUSEL MOBILE / GRID DESKTOP */}
              <div className="flex overflow-x-auto snap-x snap-mandatory gap-4 md:grid md:grid-cols-2 xl:grid-cols-5 md:gap-5 pt-4 pb-8 md:py-4 hide-scrollbar px-6 md:px-0 w-full">
                
                {/* MISSÃO 1: FLASHCARDS */}
                <div className={`rk-mission-card w-[85vw] md:w-auto shrink-0 snap-center bg-superficie border rounded-2xl p-5 md:p-6 flex flex-col group relative overflow-hidden transition-all duration-300 hover:-translate-y-1.5 shadow-sm hover:shadow-lg ${theme === 'light' ? 'border-borda border-orange-400' : 'border-borda hover:border-orange-500/50 hover:shadow-xl'}`}>
                  <div className={`absolute -right-4 -top-4 w-24 h-24 rounded-full blur-2xl transition-all pointer-events-none ${theme === 'light' ? 'bg-orange-100 group-hover:bg-orange-200' : 'bg-orange-500/5 group-hover:bg-orange-500/10'}`}></div>
                  <div className="flex items-center gap-3 mb-4 relative z-10">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${theme === 'light' ? 'bg-orange-100 text-orange-600' : 'bg-orange-500/10 text-orange-500'}`}><Zap size={20} /></div>
                    <div className="min-w-0">
                      <h3 className="text-texto font-bold text-base md:text-lg leading-tight truncate transition-colors duration-300">Revisão Espaçada</h3>
                      <span className={`text-[9px] md:text-[10px] font-bold uppercase tracking-widest truncate block ${theme === 'light' ? 'text-orange-600' : 'text-orange-500'}`}>FSRS Ativo</span>
                    </div>
                  </div>
                  <p className="text-opaco text-xs md:text-sm mb-6 flex-1 transition-colors duration-300 relative z-10 whitespace-normal">
                    {dailyMissions.dueFlashcards > 0 
                      ? <span>Você tem <strong className="text-texto">{dailyMissions.dueFlashcards} flashcards</strong> agendados para hoje pela curva de esquecimento.</span> 
                      : <span>Tudo limpo! Você não tem flashcards pendentes para revisar hoje.</span>}
                  </p>
                  <button
 type="button"
 data-state={dailyMissions.dueFlashcards > 0 ? 'active' : 'done'}
 data-tone="orange"
 onClick={() => dailyMissions.dueFlashcards > 0 ? onQuickStart('flashcards', 'daily_review', 'fsrs') : alert("Você já revisou tudo por hoje!")}
 className={`rk-mission-btn w-full py-2.5 md:py-3 rounded-xl text-xs md:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer relative z-10 shadow-sm ${dailyMissions.dueFlashcards > 0 ? (theme === 'light' ? 'bg-orange-600 text-white hover:bg-orange-700' : 'bg-orange-500 text-white hover:bg-orange-600') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda hover:bg-white' : 'bg-fundo text-opaco border border-borda')}`}>
                    {dailyMissions.dueFlashcards > 0 ? <><Play size={16} className="fill-current" /> Revisar Agora</> : <><CheckSquare size={16} /> Tudo Feito</>}
                  </button>
                </div>

                {/* MISSÃO 2: CADERNO DE ERROS */}
                <div className={`rk-mission-card w-[85vw] md:w-auto shrink-0 snap-center bg-superficie border rounded-2xl p-5 md:p-6 flex flex-col group relative overflow-hidden transition-all duration-300 hover:-translate-y-1.5 shadow-sm hover:shadow-lg ${theme === 'light' ? 'border-borda border-sky-400' : 'border-borda hover:border-[#00a8e1]/50 hover:shadow-xl'}`}>
                  <div className={`absolute -right-4 -top-4 w-24 h-24 rounded-full blur-2xl transition-all pointer-events-none ${theme === 'light' ? 'bg-sky-100 group-hover:bg-sky-200' : 'bg-[#00a8e1]/5 group-hover:bg-[#00a8e1]/10'}`}></div>
                  <div className="flex items-center gap-3 mb-4 relative z-10">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${theme === 'light' ? 'bg-sky-100 text-sky-600' : 'bg-[#00a8e1]/10 text-[#00a8e1]'}`}><CheckSquare size={20} /></div>
                    <div className="min-w-0">
                      <h3 className="text-texto font-bold text-base md:text-lg leading-tight truncate transition-colors duration-300">Caderno de Erros</h3>
                      <span className={`text-[9px] md:text-[10px] font-bold uppercase tracking-widest truncate block ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}>Atenção Necessária</span>
                    </div>
                  </div>
                  <p className="text-opaco text-xs md:text-sm mb-6 flex-1 transition-colors duration-300 relative z-10 whitespace-normal">
                    {dailyMissions.missedQuestions > 0 
                      ? <span>O sistema separou <strong className="text-texto">{dailyMissions.missedQuestions} questões</strong> recentes que você errou para refazer.</span>
                      : <span>Mandou bem! Você não tem questões pendentes no caderno de erros.</span>}
                  </p>
                  <button
 type="button"
 data-state={dailyMissions.missedQuestions > 0 ? 'active' : 'done'}
 data-tone="sky"
 onClick={() => dailyMissions.missedQuestions > 0 ? onQuickStart('questions', 'error_notebook', 'errors') : alert("Seu caderno de erros está vazio!")}
 className={`rk-mission-btn w-full py-2.5 md:py-3 rounded-xl text-xs md:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer relative z-10 shadow-sm ${dailyMissions.missedQuestions > 0 ? (theme === 'light' ? 'bg-sky-600 text-white hover:bg-sky-700' : 'bg-[#00a8e1] text-white hover:bg-sky-500') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda hover:bg-white' : 'bg-fundo text-opaco border border-borda')}`}>
                    {dailyMissions.missedQuestions > 0 ? <><Play size={16} className="fill-current" /> Refazer Questões</> : <><CheckSquare size={16} /> Sem Erros</>}
                  </button>
                </div>

                {/* MISSÃO 3: REFORÇO MAPEADO */}
                <div className={`rk-mission-card w-[85vw] md:w-auto shrink-0 snap-center bg-superficie border rounded-2xl p-5 md:p-6 flex flex-col group relative overflow-hidden transition-all duration-300 hover:-translate-y-1.5 shadow-sm hover:shadow-lg ${theme === 'light' ? 'border-amber-300 shadow-md' : 'border-borda hover:border-yellow-500/50 hover:shadow-xl'}`}>
                  <div className={`absolute -right-4 -top-4 w-24 h-24 rounded-full blur-2xl transition-all pointer-events-none ${theme === 'light' ? 'bg-amber-100 group-hover:bg-amber-200' : 'bg-yellow-500/5 group-hover:bg-yellow-500/10'}`}></div>
                  <div className="flex items-center gap-3 mb-4 relative z-10">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${theme === 'light' ? 'bg-amber-100 text-amber-600' : 'bg-yellow-500/10 text-yellow-500'}`}><Network size={20} /></div>
                    <div className="min-w-0">
                      <h3 className="text-texto font-bold text-base md:text-lg leading-tight truncate transition-colors duration-300">Reforço Mapeado</h3>
                      <span className={`text-[9px] md:text-[10px] font-bold uppercase tracking-widest truncate block ${theme === 'light' ? 'text-amber-600' : 'text-yellow-500'}`}>Baseado no ELO</span>
                    </div>
                  </div>
                  <p className="text-opaco text-xs md:text-sm mb-6 flex-1 transition-colors duration-300 relative z-10 whitespace-normal">
                    {dailyMissions.recommendedMindmaps > 0 
                      ? <span>Identificamos fraquezas! Veja <strong className="text-texto">{dailyMissions.recommendedMindmaps} mapas mentais</strong> recomendados para a sua base teórica.</span>
                      : <span>Sua base está sólida! Nenhuma recomendação de teoria pendente.</span>}
                  </p>
                  <button
 type="button"
 data-state={dailyMissions.recommendedMindmaps > 0 ? 'active' : 'done'}
 data-tone="amber"
 onClick={() => dailyMissions.recommendedMindmaps > 0 ? setMindmapViewerConfig({ itemIds: dailyMissions.recommendedMindmapIds }) : alert("Sua base teórica está em dia!")}
 className={`rk-mission-btn w-full py-2.5 md:py-3 rounded-xl text-xs md:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer relative z-10 shadow-sm ${dailyMissions.recommendedMindmaps > 0 ? (theme === 'light' ? 'bg-fundo border border-amber-300 text-amber-700 hover:bg-amber-600 hover:text-white' : 'bg-superficie border border-yellow-500/50 text-yellow-500 hover:bg-yellow-500 hover:text-white') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda hover:bg-white' : 'bg-fundo text-opaco border border-borda')}`}>
                    {dailyMissions.recommendedMindmaps > 0 ? <><Play size={16} className="fill-current" /> Ver Recomendação</> : <><CheckSquare size={16} /> Base Sólida</>}
                  </button>
                </div>

                {/* MISSÃO 4: NOTAS DE REFORÇO */}
                <div className={`rk-mission-card w-[85vw] md:w-auto shrink-0 snap-center bg-superficie border rounded-2xl p-5 md:p-6 flex flex-col group relative overflow-hidden transition-all duration-300 hover:-translate-y-1.5 shadow-sm hover:shadow-lg ${theme === 'light' ? 'border-borda border-emerald-400' : 'border-borda hover:border-emerald-500/50 hover:shadow-xl'}`}>
                  <div className={`absolute -right-4 -top-4 w-24 h-24 rounded-full blur-2xl transition-all pointer-events-none ${theme === 'light' ? 'bg-emerald-100 group-hover:bg-emerald-200' : 'bg-emerald-500/5 group-hover:bg-emerald-500/10'}`}></div>
                  <div className="flex items-center gap-3 mb-4 relative z-10">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${theme === 'light' ? 'bg-emerald-100 text-emerald-600' : 'bg-emerald-500/10 text-emerald-500'}`}><BookOpen size={20} /></div>
                    <div className="min-w-0">
                      <h3 className="text-texto font-bold text-base md:text-lg leading-tight truncate transition-colors duration-300">Notas de Reforço</h3>
                      <span className={`text-[9px] md:text-[10px] font-bold uppercase tracking-widest truncate block ${theme === 'light' ? 'text-emerald-600' : 'text-emerald-500'}`}>Baseado nos Erros</span>
                    </div>
                  </div>
                  <p className="text-opaco text-xs md:text-sm mb-6 flex-1 transition-colors duration-300 relative z-10 whitespace-normal">
                    {dailyMissions.recommendedNotes > 0 
                      ? <span>Identificamos fraquezas! Leia <strong className="text-texto">{dailyMissions.recommendedNotes} notas de estudo</strong> sugeridas para reforçar sua base.</span>
                      : <span>Sua teoria está em dia! Nenhuma nota pendente sugerida.</span>}
                  </p>
                  <button
 type="button"
 data-state={dailyMissions.recommendedNotes > 0 ? 'active' : 'done'}
 data-tone="emerald"
 onClick={() => dailyMissions.recommendedNotes > 0 ? setNoteViewerConfig({ itemIds: dailyMissions.recommendedNoteIds }) : alert("Suas anotações estão em dia!")}
 className={`rk-mission-btn w-full py-2.5 md:py-3 rounded-xl text-xs md:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer relative z-10 shadow-sm ${dailyMissions.recommendedNotes > 0 ? (theme === 'light' ? 'bg-fundo border border-emerald-300 text-emerald-700 hover:bg-emerald-600 hover:text-white' : 'bg-superficie border border-emerald-500/50 text-emerald-500 hover:bg-emerald-500 hover:text-white') : (theme === 'light' ? 'bg-fundo text-opaco border border-borda hover:bg-white' : 'bg-fundo text-opaco border border-borda')}`}>
                    {dailyMissions.recommendedNotes > 0 ? <><Play size={16} className="fill-current" /> Ler Anotações</> : <><CheckSquare size={16} /> Base Sólida</>}
                  </button>
                </div>

                {/* MISSÃO 5: DESAFIO DIÁRIO */}
                <div className={`rk-mission-card w-[85vw] md:w-auto shrink-0 snap-center bg-superficie border rounded-2xl p-5 md:p-6 flex flex-col group relative overflow-hidden transition-all duration-300 hover:-translate-y-1.5 shadow-sm hover:shadow-lg ${theme === 'light' ? 'border-borda border-purple-400' : 'border-borda hover:border-purple-500/50 hover:shadow-xl'}`}>
                  <div className={`absolute -right-4 -top-4 w-24 h-24 rounded-full blur-2xl transition-all pointer-events-none ${theme === 'light' ? 'bg-purple-100 group-hover:bg-purple-200' : 'bg-purple-500/5 group-hover:bg-purple-500/10'}`}></div>
                  <div className="flex items-center gap-3 mb-4 relative z-10">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 ${theme === 'light' ? 'bg-purple-100 text-purple-600' : 'bg-purple-500/10 text-purple-500'}`}><Timer size={20} /></div>
                    <div className="min-w-0">
                      <h3 className="text-texto font-bold text-base md:text-lg leading-tight truncate transition-colors duration-300">Desafio Diário</h3>
                      <span className={`text-[9px] md:text-[10px] font-bold uppercase tracking-widest truncate block ${theme === 'light' ? 'text-purple-600' : 'text-purple-500'}`}>Simulado Inteligente</span>
                    </div>
                  </div>
                  <p className="text-opaco text-xs md:text-sm mb-6 flex-1 transition-colors duration-300 relative z-10 whitespace-normal">Um mix perfeito de <strong className="text-texto">questões e flashcards</strong> gerado especialmente para o seu treino de hoje.</p>
                  <button
 type="button"
 data-state="active"
 data-tone="purple"
 onClick={() => onQuickStart(
  'simulado_misto',
  dailyMissions.topicsForToday.length > 0 ? 'topic' : 'daily_challenge',
  dailyMissions.topicsForToday.length > 0 ? dailyMissions.topicsForToday.join(',') : 'mix'
 )}
 className={`rk-mission-btn w-full py-2.5 md:py-3 rounded-xl text-xs md:text-sm font-black flex items-center justify-center gap-2 transition-all cursor-pointer relative z-10 shadow-sm ${theme === 'light' ? 'bg-fundo border border-purple-300 text-purple-700 hover:bg-purple-600 hover:text-white' : 'bg-superficie border border-purple-500/50 text-purple-500 hover:bg-purple-500 hover:text-white'}`}>
                    <Play size={16} className="fill-current" /> Iniciar Desafio
                  </button>
                </div>

              </div>
            </div>

          </div>
        ) : (
       <div className="relative pt-16 md:pt-24 px-6 md:px-16 pb-32 md:pb-16 flex flex-col flex-1 w-full max-w-[100vw] z-20 animate-in fade-in duration-300">

         {/* BOTÃO VOLTAR FLUTUANTE (ALINHADO VERTICALMENTE À FAIXA DO TOPO) */}
         <button
           onClick={handleBack}
           className={`rk-back-top absolute top-4 left-6 md:fixed md:top-6 md:left-[294px] z-[25] flex items-center gap-1.5 h-8 md:h-10 px-3 md:px-4 rounded-full border shadow-lg transition-colors cursor-pointer font-bold text-xs md:text-sm ${theme === 'light' ? 'bg-white/85 border-white/40 text-texto hover:bg-white' : 'bg-[#0f171e]/85 border-white/10 text-white hover:bg-[#19222c]'}`}
         >
           <ArrowLeft size={15} className="md:w-4 md:h-4" /> <span>Voltar</span>
         </button>

         {/* CABEÇALHO DA TRILHA */}
         <div className="rk-directory-header flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6 pb-4 border-b border-borda transition-colors duration-300 w-full relative z-30">
           <div className="flex flex-col gap-2 flex-1 min-w-0 md:pr-4">
                <div
                  ref={breadcrumbRef}
                  onWheel={(e) => {
                    if (
                      e.deltaY !== 0 &&
                      breadcrumbRef.current &&
                      breadcrumbRef.current.scrollWidth > breadcrumbRef.current.clientWidth
                    ) {
                      e.preventDefault();
                      breadcrumbRef.current.scrollLeft += e.deltaY;
                    }
                  }}
                  className="rk-breadcrumb-pill flex items-center gap-2 text-lg md:text-xl font-bold text-texto transition-colors duration-300 w-fit max-w-full overflow-x-auto flex-nowrap max-md:hide-scrollbar"
                >
                  {isAttentionMode ? (
                    <span className="text-texto flex items-center gap-3 shrink-0"><div className="w-8 h-8 md:w-10 md:h-10 rounded-xl bg-red-500/10 flex items-center justify-center border border-red-500/20"><AlertCircle size={20} className="text-red-500"/></div> <span className="font-black drop-shadow-md">CENTRAL DE ATENÇÃO</span></span>
                  ) : isNotebookMode ? (
                    <span className="text-texto flex items-center gap-3 shrink-0"><div className="w-8 h-8 md:w-10 md:h-10 rounded-xl bg-purple-500/10 flex items-center justify-center border border-purple-500/20"><FolderOpen size={20} className="text-purple-500"/></div> <span className="font-black drop-shadow-md text-texto">MEUS CADERNOS</span></span>
                  ) : (
                    <span className={`cursor-pointer hover:underline transition-colors duration-300 shrink-0 ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`} onClick={() => {setFolderPath([]); setSelectedCategory(null); sessionStorage.removeItem('reino_selectedCategory');}}>{activeTrackObj?.name || 'Trilha'}</span>
                  )}
                  {folderPath.map((folder, index) => (
                    <React.Fragment key={folder.id}>
                      <ChevronRight className="text-opaco shrink-0" size={18} />
                      <span className={`cursor-pointer hover:underline transition-colors duration-300 whitespace-nowrap shrink-0 ${index === folderPath.length - 1 ? 'text-texto font-black' : 'text-opaco'}`} onClick={() => handleNavigateToCrumb(index)}>{folder.name}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
              
              <div className="flex flex-col md:flex-row md:items-center justify-end gap-3 md:gap-3 relative z-30 w-full md:w-auto shrink-0">
                
                

                {/* Bloco principal de controles: Mobile (Linha 1: Busca + Filtro + Lixeira | Linha 2: Botões proporcionais) • Desktop intacto */}
                <div className="flex items-center gap-y-2 gap-x-1.5 md:gap-2 flex-wrap md:flex-nowrap justify-start w-full md:w-auto">
                  
                  {/* === LINHA 1 MOBILE (order-1): BARRA DE BUSCA + FILTRO === */}
                  <div className="order-1 relative flex items-center gap-1.5 z-50 flex-1 min-w-0 md:flex-none md:w-56">
                     <div className="relative flex-1 min-w-0">
                       <input 
                         type="text" placeholder="Pesquisar..." value={searchQuery}
                         onChange={(e) => setSearchQuery(e.target.value)}
                         className={`w-full h-[36px] md:h-auto bg-superficie border border-borda rounded-lg pl-8 pr-7 py-1.5 md:pl-9 md:pr-8 md:py-2 text-xs md:text-sm text-texto focus:outline-none transition-colors duration-300 shadow-sm ${theme === 'light' ? 'focus:border-sky-500' : 'focus:border-[#00a8e1]'}`}
                       />
                       <Search className="absolute left-2.5 top-[11px] md:top-3 text-opaco" size={14} />
                       {searchQuery && <button onClick={() => setSearchQuery('')} className="absolute right-2.5 top-[11px] md:top-3 text-opaco hover:text-texto cursor-pointer transition-colors"><X size={12}/></button>}
                     </div>
                     
                     <div className="relative shrink-0">
                       <button onClick={(e) => { e.stopPropagation(); setIsSearchFilterOpen(!isSearchFilterOpen); setIsOrganizeMenuOpen(false); setIsDangerMenuOpen(false); setIsAddMenuOpen(false); }} className={`flex items-center justify-center w-[36px] h-[36px] md:w-auto md:h-auto md:p-2 rounded-lg border shadow-sm transition-colors cursor-pointer ${isSearchFilterOpen ? (theme === 'light' ? 'bg-sky-600 text-white border-sky-600' : 'bg-[#00a8e1] text-white border-[#00a8e1]') : 'bg-superficie border-borda text-opaco hover:text-texto'}`} title="Filtrar Busca"><Filter size={15} className="md:w-4 md:h-4"/></button>
                       {isSearchFilterOpen && (
                         <>
                           <div className="fixed inset-0 max-md:bg-black/60 bg-transparent max-md:z-[90] z-[99998] cursor-default" onTouchEnd={(e) => { e.stopPropagation(); setIsSearchFilterOpen(false); }} onMouseDown={(e) => { e.stopPropagation(); setIsSearchFilterOpen(false); }} onClick={(e) => { e.stopPropagation(); setIsSearchFilterOpen(false); }} />
                           <div className="absolute right-0 mt-3 w-48 bg-superficie border border-borda rounded-2xl shadow-[0_10px_50px_rgba(0,0,0,0.5)] z-[99999] max-md:z-[95] overflow-hidden p-2 max-md:p-4 flex flex-col gap-1 transition-all duration-300 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:w-full max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-[85px] max-md:pt-5 max-md:px-4 max-md:animate-in max-md:slide-in-from-bottom max-md:border-t max-md:border-borda" onClick={(e) => e.stopPropagation()}>
                             <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-4 shrink-0" />
                             <span className="md:hidden text-xs uppercase font-bold text-opaco tracking-widest flex items-center gap-2 mb-3 pl-2"><Filter size={16}/> Filtrar Busca</span>
                             <span className="hidden md:block text-[10px] font-bold uppercase tracking-widest text-opaco mb-1 px-1.5">Filtrar por:</span>
                             {[
                               { id: 'multiple_choice', label: 'Múltipla Escolha', icon: Target }, { id: 'true_false', label: 'Certo/Errado', icon: Target },
                               { id: 'flashcard', label: 'Flashcards', icon: Zap }, { id: 'mindmap', label: 'Mapas Mentais', icon: Network }, 
                               { id: 'note', label: 'Notas', icon: BookOpen }
                             ].map(item => (
                               <label key={item.id} onClick={(e) => e.stopPropagation()} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 text-sm font-bold text-texto cursor-pointer hover:bg-hover rounded-xl md:rounded-lg transition-colors">
                                 <input 
                                   type="checkbox" 
                                   checked={searchFilters.includes(item.id)} 
                                   onChange={(e) => { 
                                     e.stopPropagation(); 
                                     setSearchFilters(prev => prev.includes(item.id) ? prev.filter(f => f !== item.id) : [...prev, item.id]); 
                                   }} 
                                   className="rounded text-[#00a8e1] focus:ring-[#00a8e1] cursor-pointer" 
                                 />
                                 <item.icon size={16} className="text-opaco" /> {item.label}
                               </label>
                             ))}
                           </div>
                         </>
                       )}
                     </div>
                  </div>

                  {/* === LIXEIRA: LOGO APÓS O FILTRO NO MOBILE (order-2) E NO FINAL NO DESKTOP (md:order-3) === */}
                  {(!isAttentionMode && (activeTrack || (isNotebookMode && folderPath.length > 0))) && (
                    <div className="order-2 md:order-3 relative z-50 shrink-0">
                      <button 
                        onClick={(e) => { e.stopPropagation(); setIsDangerMenuOpen(!isDangerMenuOpen); setIsOrganizeMenuOpen(false); setIsAddMenuOpen(false); setIsSearchFilterOpen(false); }} 
                        className={`flex items-center justify-center w-[36px] h-[36px] md:w-10 md:h-10 rounded-lg transition-colors cursor-pointer border shadow-sm ${isDangerMenuOpen ? 'bg-red-50 text-red-600 border-red-200' : 'bg-superficie text-opaco border-borda hover:text-texto hover:border-borda-forte'}`}
                        title="Zona de Perigo"
                      >
                        <Trash2 size={15} className="md:w-4 md:h-4"/>
                      </button>

                      {isDangerMenuOpen && (
                        <>
                          <div className="fixed inset-0 max-md:bg-black/60 bg-transparent max-md:z-[90] z-[99998] cursor-default" onTouchEnd={(e) => { e.stopPropagation(); setIsDangerMenuOpen(false); }} onMouseDown={(e) => { e.stopPropagation(); setIsDangerMenuOpen(false); }} onClick={(e) => { e.stopPropagation(); setIsDangerMenuOpen(false); }} />
                          <div className="absolute right-0 mt-3 w-60 bg-superficie border border-borda rounded-xl shadow-[0_10px_50px_rgba(0,0,0,0.5)] z-[99999] max-md:z-[95] overflow-hidden p-2 max-md:p-4 transition-all duration-300 max-md:fixed max-md:inset-x-0 max-md:bottom-[45px] max-md:top-auto max-md:w-full max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-10 max-md:pt-5 max-md:px-4 max-md:animate-in max-md:slide-in-from-bottom max-md:border-t max-md:border-borda" onClick={e => e.stopPropagation()}>
                            <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-4 shrink-0" />
                            <div className="flex flex-col gap-1 w-full">
                              <span className="text-[10px] uppercase text-red-500 font-bold tracking-widest pl-2 mb-2 block mt-1">Apagar {isNotebookMode ? 'este Caderno' : 'esta Trilha'}</span>
                              <button onClick={async () => { 
                                const targetId = isNotebookMode ? folderPath[folderPath.length - 1].id : activeTrack;
                                if (!targetId) return; 
                                if (window.confirm(`Zerar as estatísticas, ELO e painéis d${isNotebookMode ? 'este CADERNO' : 'esta TRILHA'}? Os arquivos serão mantidos.`)) { 
                                  try {
                                    await database.write(async () => {
                                       let itemIds: string[] = [];
                                       if (isNotebookMode) {
                                          const links = await database.get('notebook_items').query(Q.where('notebook_id', targetId)).fetch();
                                          itemIds = links.map((l: any) => l.itemId);
                                       } else {
                                          const discs = await database.get('disciplines').query(Q.where('track_id', targetId)).fetch();
                                          const discIds = discs.map((d: any) => d.id);
                                          if (discIds.length > 0) {
                                             const qs = await database.get('questions').query(Q.where('discipline_id', Q.oneOf(discIds))).fetch();
                                             itemIds = qs.map((q: any) => q.id);
                                          }
                                       }
                                       if (itemIds.length > 0) {
                                          const attempts = await database.get('question_attempts').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
                                          for (const a of attempts) await a.markAsDeleted();
                                          const reviews = await database.get('flashcard_reviews').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
                                          for (const r of reviews) await r.markAsDeleted();
                                       }
                                       if (!isNotebookMode) {
                                          const journeys = await database.get('gamification_journeys').query(Q.where('track_id', targetId)).fetch();
                                          const journeyIds = journeys.map((j: any) => j.id);
                                          if (journeyIds.length > 0) {
                                             const gProg = await database.get('gamification_progress').query(Q.where('journey_id', Q.oneOf(journeyIds))).fetch();
                                             for (const gp of gProg) await gp.markAsDeleted();
                                          }
                                       }
                                    });
                                    window.location.reload(); 
                                  } catch (err: any) { alert("Erro: " + err.message); }
                                } 
                              }} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left cursor-pointer"><RefreshCw size={16}/> Resetar Estatísticas</button>
                              
                              <div className="h-px bg-borda my-1" />
                              
                              <button onClick={async () => { 
                                const targetId = isNotebookMode ? folderPath[folderPath.length - 1].id : activeTrack;
                                if (!targetId) return; 
                                if (window.confirm(`ATENÇÃO: Apagar TODOS os arquivos e estatísticas d${isNotebookMode ? 'este CADERNO' : 'esta TRILHA'}? Ação irreversível.`)) { 
                                  try {
                                    await database.write(async () => {
                                       if (isNotebookMode) {
                                          const links = await database.get('notebook_items').query(Q.where('notebook_id', targetId)).fetch();
                                          const itemIds = links.map((l: any) => l.itemId);
                                          for (const l of links) await l.markAsDeleted();
                                          if (itemIds.length > 0) {
                                             const qs = await database.get('questions').query(Q.where('id', Q.oneOf(itemIds))).fetch();
                                             for (const q of qs) await q.markAsDeleted();
                                             const attempts = await database.get('question_attempts').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
                                             for (const a of attempts) await a.markAsDeleted();
                                             const reviews = await database.get('flashcard_reviews').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
                                             for (const r of reviews) await r.markAsDeleted();
                                          }
                                          const nb = await database.get('notebooks').find(targetId);
                                          await nb.markAsDeleted();
                                       } else {
                                          const discs = await database.get('disciplines').query(Q.where('track_id', targetId)).fetch();
                                          const discIds = discs.map((d: any) => d.id);
                                          if (discIds.length > 0) {
                                             const topics = await database.get('topics').query(Q.where('discipline_id', Q.oneOf(discIds))).fetch();
                                             for (const t of topics) await t.markAsDeleted();
                                             const qs = await database.get('questions').query(Q.where('discipline_id', Q.oneOf(discIds))).fetch();
                                             const itemIds = qs.map((q: any) => q.id);
                                             for (const q of qs) await q.markAsDeleted();
                                             if (itemIds.length > 0) {
                                                const attempts = await database.get('question_attempts').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
                                                for (const a of attempts) await a.markAsDeleted();
                                                const reviews = await database.get('flashcard_reviews').query(Q.where('item_id', Q.oneOf(itemIds))).fetch();
                                                for (const r of reviews) await r.markAsDeleted();
                                             }
                                          }
                                          for (const d of discs) await d.markAsDeleted();
                                          const plans = await database.get('study_plans').query(Q.where('track_id', targetId)).fetch();
                                          for (const p of plans) await p.markAsDeleted();
                                          const tasks = await database.get('planner_tasks').query(Q.where('track_id', targetId)).fetch();
                                          for (const t of tasks) await t.markAsDeleted();
                                          const journeys = await database.get('gamification_journeys').query(Q.where('track_id', targetId)).fetch();
                                          const journeyIds = journeys.map((j: any) => j.id);
                                          if (journeyIds.length > 0) {
                                             const gProg = await database.get('gamification_progress').query(Q.where('journey_id', Q.oneOf(journeyIds))).fetch();
                                             for (const gp of gProg) await gp.markAsDeleted();
                                          }
                                          for (const j of journeys) await j.markAsDeleted();
                                          const track = await database.get('tracks').find(targetId);
                                          await track.markAsDeleted();
                                       }
                                    });
                                    sessionStorage.removeItem('reino_activeTrack');
                                    sessionStorage.removeItem('reino_folderPath');
                                    window.location.reload(); 
                                  } catch (err: any) { alert("Erro: " + err.message); }
                                } 
                              }} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-red-50 text-sm text-red-600 rounded-xl md:rounded-lg transition-colors text-left cursor-pointer font-bold"><AlertTriangle size={16}/> ZERAR {isNotebookMode ? 'CADERNO' : 'TRILHA'}</button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* === LINHA 2 MOBILE (order-3 / md:order-2): BOTÕES PROPORCIONAIS E ALINHADOS === */}
                  <div className="order-3 md:order-2 flex items-center gap-1.5 md:gap-2 z-40 overflow-visible w-full md:w-auto shrink-0">
                    
                    {/* Grade / Lista / Modo Gamificado (Mapa) */}
                    <div className={`rk-view-toggle flex items-center bg-superficie p-0.5 rounded-lg border border-borda shadow-sm transition-colors duration-300 h-[36px] md:h-[38px] min-w-0 ${!isAttentionMode && !isNotebookMode ? 'flex-[3] md:flex-none' : 'shrink-0'}`}>
                      <button onClick={(e) => { e.stopPropagation(); setViewMode('grid'); }} className={`h-full rounded-md flex items-center justify-center transition-colors cursor-pointer ${!isAttentionMode && !isNotebookMode ? 'flex-1 md:flex-none md:px-2' : 'px-2.5 md:px-2'} ${viewMode === 'grid' ? (theme === 'light' ? 'bg-sky-600 text-white shadow' : 'bg-[#00a8e1] text-white shadow') : 'text-opaco hover:text-texto'}`} title="Grade"><LayoutGrid size={15} className="md:w-4 md:h-4"/></button>
                      <button onClick={(e) => { e.stopPropagation(); setViewMode('list'); }} className={`h-full rounded-md flex items-center justify-center transition-colors cursor-pointer ${!isAttentionMode && !isNotebookMode ? 'flex-1 md:flex-none md:px-2' : 'px-2.5 md:px-2'} ${viewMode === 'list' ? (theme === 'light' ? 'bg-sky-600 text-white shadow' : 'bg-[#00a8e1] text-white shadow') : 'text-opaco hover:text-texto'}`} title="Lista"><List size={15} className="md:w-4 md:h-4"/></button>
                      {!isAttentionMode && !isNotebookMode && !!activeTrack && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const openDisciplineId =
                              folderPath.find((f) => f.type === 'discipline')?.id ||
                              folderPath[folderPath.length - 1]?.discipline_id ||
                              null;
                            if (typeof window !== 'undefined') {
                              const storageKey = `reino_gamified_world_${activeTrack}`;
                              if (openDisciplineId) {
                                sessionStorage.setItem(storageKey, openDisciplineId);
                              } else {
                                sessionStorage.removeItem(storageKey);
                              }
                            }
                            setViewMode('map');
                          }}
                          className={`h-full flex-1 md:flex-none md:px-2 rounded-md flex items-center justify-center transition-colors cursor-pointer ${viewMode === 'map' ? (theme === 'light' ? 'bg-amber-500 text-white shadow' : 'bg-amber-500 text-slate-950 shadow') : 'text-opaco hover:text-amber-500'}`}
                          title="Modo Gamificado (Mapa da Trilha)"
                        >
                          <Gamepad2 size={15} className="md:w-4 md:h-4" />
                        </button>
                      )}
                    </div>

                    {/* Selecionar */}
                    <button onClick={() => { if (isSelectionMode) { setIsSelectionMode(false); setSelectedIds([]); } else { setIsSelectionMode(true); } }} className={`flex items-center justify-center h-[36px] md:h-auto md:w-auto md:px-3 md:py-2 rounded-lg font-bold text-xs md:text-sm transition-colors cursor-pointer border min-w-0 ${!isAttentionMode && !isNotebookMode ? 'flex-1 md:flex-none' : 'w-[36px] shrink-0'} ${isSelectionMode ? (theme === 'light' ? 'bg-sky-600 text-white border-sky-600 shadow-sm' : 'bg-[#00a8e1] text-white border-[#00a8e1]') : 'bg-superficie text-opaco border-borda hover:text-texto shadow-sm'}`} title="Selecionar Itens">
                      <CheckSquare size={15} className="md:w-4 md:h-4"/> <span className="hidden md:inline ml-2">Selecionar</span>
                    </button>

                    {/* Organizar */}
                    <div className={`relative z-40 min-w-0 ${!isAttentionMode && !isNotebookMode ? 'flex-1 md:flex-none' : 'shrink-0'}`}>
                      <button onClick={(e) => { e.stopPropagation(); setIsOrganizeMenuOpen(!isOrganizeMenuOpen); setIsAddMenuOpen(false); setIsDangerMenuOpen(false); setIsSearchFilterOpen(false); }} className={`flex items-center justify-center h-[36px] md:h-auto md:w-auto md:px-3 md:py-2 rounded-lg font-bold text-xs md:text-sm transition-colors cursor-pointer border shadow-sm ${!isAttentionMode && !isNotebookMode ? 'w-full' : 'w-[36px]'} ${isOrganizeMenuOpen ? (theme === 'light' ? 'bg-sky-600 text-white border-sky-600' : 'bg-[#00a8e1] text-white border-[#00a8e1]') : 'bg-superficie text-opaco border-borda hover:text-texto'}`} title="Organizar">
                        <Settings2 size={15} className="md:w-4 md:h-4"/> <span className="hidden md:inline ml-2">Organizar</span>
                      </button>
                      {isOrganizeMenuOpen && (
                        <>
                          <div className="fixed inset-0 max-md:bg-black/60 bg-transparent max-md:z-[90] z-[99998] cursor-default" onTouchEnd={(e) => { e.stopPropagation(); setIsOrganizeMenuOpen(false); }} onMouseDown={(e) => { e.stopPropagation(); setIsOrganizeMenuOpen(false); }} onClick={(e) => { e.stopPropagation(); setIsOrganizeMenuOpen(false); }} />
                          <div className="absolute right-0 mt-3 w-52 bg-superficie border border-borda rounded-2xl shadow-[0_10px_50px_rgba(0,0,0,0.5)] z-[99999] max-md:z-[95] overflow-hidden p-2 max-md:p-4 flex flex-col gap-1 transition-all duration-300 max-md:fixed max-md:inset-x-0 max-md:bottom-[45px] max-md:top-auto max-md:w-full max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-10 max-md:pt-5 max-md:px-4 max-md:animate-in max-md:slide-in-from-bottom max-md:border-t max-md:border-borda" onClick={e => e.stopPropagation()}>
                            <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-4 shrink-0" />
                            <div className="flex flex-col gap-1 w-full">
                              <button onClick={() => {setSortBy('az'); setIsOrganizeMenuOpen(false);}} className={`w-full flex items-center gap-3 p-3.5 md:p-3 rounded-xl text-sm font-bold transition-colors cursor-pointer ${sortBy === 'az' ? (theme === 'light' ? 'bg-sky-100 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : 'text-opaco hover:bg-hover hover:text-texto'}`}><ArrowDownAZ size={16}/> A-Z (Alfabética)</button>
                              <button onClick={() => {setSortBy('za'); setIsOrganizeMenuOpen(false);}} className={`w-full flex items-center gap-3 p-3.5 md:p-3 rounded-xl text-sm font-bold transition-colors cursor-pointer ${sortBy === 'za' ? (theme === 'light' ? 'bg-sky-100 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : 'text-opaco hover:bg-hover hover:text-texto'}`}><ArrowUpZA size={16}/> Z-A</button>
                              <button onClick={() => {setSortBy('newest'); setIsOrganizeMenuOpen(false);}} className={`w-full flex items-center gap-3 p-3.5 md:p-3 rounded-xl text-sm font-bold transition-colors cursor-pointer ${sortBy === 'newest' ? (theme === 'light' ? 'bg-sky-100 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : 'text-opaco hover:bg-hover hover:text-texto'}`}><Clock size={16}/> Mais Recentes</button>
                              <button onClick={() => {setSortBy('oldest'); setIsOrganizeMenuOpen(false);}} className={`w-full flex items-center gap-3 p-3.5 md:p-3 rounded-xl text-sm font-bold transition-colors cursor-pointer ${sortBy === 'oldest' ? (theme === 'light' ? 'bg-sky-100 text-sky-700' : 'bg-[#00a8e1]/10 text-[#00a8e1]') : 'text-opaco hover:bg-hover hover:text-texto'}`}><History size={16}/> Mais Antigos</button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Botão ADICIONAR */}
                    {!isAttentionMode && (
                      <div className={`relative z-50 min-w-0 ${!isNotebookMode ? 'flex-1 md:flex-none' : 'shrink-0'}`}>
                        <button 
                          onClick={(e) => { e.stopPropagation(); setIsAddMenuOpen(!isAddMenuOpen); setIsOrganizeMenuOpen(false); setIsDangerMenuOpen(false); setIsSearchFilterOpen(false); }} 
                          className={`flex items-center justify-center h-[36px] md:h-auto md:w-auto md:px-4 md:py-2 rounded-lg font-bold text-xs md:text-sm text-white transition-colors cursor-pointer shadow-sm ${!isNotebookMode ? 'w-full' : 'w-[36px]'} ${theme === 'light' ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'}`}
                          title="Adicionar Novo"
                        >
                          <Plus size={16} className="md:w-[18px] md:h-[18px]"/> <span className="hidden md:inline ml-1.5">Criar</span>
                        </button>
                        {isAddMenuOpen && (
                          <>
                            <div className="fixed inset-0 max-md:bg-black/60 bg-transparent max-md:z-[90] z-[99998] cursor-default" onTouchEnd={(e) => { e.stopPropagation(); setIsAddMenuOpen(false); }} onMouseDown={(e) => { e.stopPropagation(); setIsAddMenuOpen(false); }} onClick={(e) => { e.stopPropagation(); setIsAddMenuOpen(false); }} />
                            <div className="absolute right-0 mt-3 w-56 bg-superficie border border-borda rounded-2xl shadow-[0_10px_50px_rgba(0,0,0,0.5)] z-[99999] max-md:z-[95] overflow-hidden p-2 max-md:p-4 transition-all duration-300 max-md:fixed max-md:inset-x-0 max-md:bottom-[45px] max-md:top-auto max-md:w-full max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-10 max-md:pt-5 max-md:px-4 max-md:animate-in max-md:slide-in-from-bottom max-md:border-t max-md:border-borda" onClick={e => e.stopPropagation()}>
                              <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-4 shrink-0" />
                              <div className="flex flex-col gap-1 w-full">
                                <button onClick={(e) => { e.stopPropagation(); setIsAddMenuOpen(false); setIsNewFolderModalOpen(true); }} className="w-full flex items-center gap-3 p-3.5 md:p-3 hover:bg-hover text-sm font-bold text-texto rounded-xl transition-colors cursor-pointer"><FolderPlus className="text-opaco" size={16}/> Nova Pasta</button>
                                <div className="h-px bg-borda my-1 mx-2" />
                                <button onClick={(e) => { setIsAddMenuOpen(false); handleCreateContextual(e, 'question'); }} className="w-full flex items-center gap-3 p-3.5 md:p-3 hover:bg-hover text-sm font-bold text-texto rounded-xl transition-colors cursor-pointer"><Target className={theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'} size={16}/> Nova Questão</button>
                                <button onClick={(e) => { setIsAddMenuOpen(false); handleCreateContextual(e, 'flashcard'); }} className="w-full flex items-center gap-3 p-3.5 md:p-3 hover:bg-hover text-sm font-bold text-texto rounded-xl transition-colors cursor-pointer"><Zap className={theme === 'light' ? 'text-orange-600' : 'text-orange-500'} size={16}/> Novo Flashcard</button>
                                <button onClick={(e) => { setIsAddMenuOpen(false); handleCreateContextual(e, 'note'); }} className="w-full flex items-center gap-3 p-3.5 md:p-3 hover:bg-hover text-sm font-bold text-texto rounded-xl transition-colors cursor-pointer"><BookOpen className={theme === 'light' ? 'text-emerald-600' : 'text-emerald-500'} size={16}/> Nova Nota</button>
                                <button onClick={(e) => { setIsAddMenuOpen(false); handleCreateContextual(e, 'mindmap'); }} className="w-full flex items-center gap-3 p-3.5 md:p-3 hover:bg-hover text-sm font-bold text-texto rounded-xl transition-colors cursor-pointer"><Network className={theme === 'light' ? 'text-amber-500' : 'text-yellow-500'} size={16}/> Novo Mapa Mental</button>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* PLANO DE ESTUDOS (Apenas Trilhas) */}
                    {!isAttentionMode && !isNotebookMode && (
                      <button
                        onClick={() => setIsTrackPlannerOpen(true)}
                        className={`flex-1 md:flex-none flex items-center justify-center h-[36px] md:h-auto md:w-auto md:px-3 md:py-2 rounded-lg font-bold text-xs md:text-sm transition-colors cursor-pointer border shadow-sm min-w-0 ${theme === 'light' ? 'bg-white border-borda text-sky-700 hover:text-white hover:bg-sky-600' : 'bg-superficie border-[#00a8e1]/40 text-[#00a8e1] hover:text-white hover:bg-[#00a8e1]/20'}`}
                        title="Plano de Estudos"
                      >
                        <CalendarDays size={15} className="md:w-[18px] md:h-[18px]"/>
                        <span className="hidden md:inline ml-1.5">Plano</span>
                      </button>
                    )}

                    {/* ESTATÍSTICAS / DESEMPENHO (Trilhas e Cadernos em qualquer nível) */}
                    {!isAttentionMode && (
                      <button 
                        onClick={() => isNotebookMode ? setIsNotebookPerformanceModalOpen(true) : setIsPerformanceModalOpen(true)}
                        className={`flex items-center justify-center h-[36px] md:h-auto md:w-auto md:px-3 md:py-2 rounded-lg font-bold text-xs md:text-sm transition-colors cursor-pointer border shadow-sm min-w-0 ${!isNotebookMode ? 'flex-1 md:flex-none' : 'w-[36px] shrink-0'} ${theme === 'light' ? 'bg-white border-borda text-purple-700 hover:text-white hover:bg-purple-600' : 'bg-superficie border-purple-500/40 text-purple-400 hover:text-white hover:bg-purple-500/20'}`}
                        title="Estatísticas e Desempenho"
                      >
                        <BarChart2 size={15} className="md:w-[18px] md:h-[18px]"/>
                        <span className="hidden md:inline ml-1.5">Estatísticas</span>
                      </button>
                    )}

                  </div>
                </div>

              </div>
            </div>

            {isLoading ? (
              <div className={`flex items-center justify-center py-10 gap-3 font-medium ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}><Loader2 className="animate-spin" size={24} /> Atualizando diretório...</div>
            ) : (
              <div className="flex flex-col gap-6 relative z-10 w-full overflow-visible">
                
                {searchQuery.trim().length >= 2 ? (
                  <div className="mt-2 animate-in fade-in">
                    <h3 className={`text-xs font-bold uppercase tracking-widest mb-4 flex items-center gap-2 transition-colors duration-300 ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
                      <Search size={14}/> Resultados em {folderPath.length > 0 ? `"${folderPath[folderPath.length - 1].name}"` : isNotebookMode ? 'Meus Cadernos' : isAttentionMode ? 'Central de Atenção' : `"${activeTrackObj?.name || 'Trilha'}"`} ({searchResults.length})
                    </h3>
                    
                    {searchResults.length === 0 ? (
                      <div className="text-center py-10 text-opaco text-sm bg-superficie border border-dashed border-borda rounded-xl shadow-sm transition-colors duration-300">Nenhum item encontrado com "{searchQuery}".</div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {searchResults.map(file => {
                          const actualType = file.type || file._itemType;
                          const isFlashcard = actualType === 'flashcard';
                          const isMindmap = actualType === 'mindmap';
                          const isNote = actualType === 'note'; 
                          const rawTitle = isFlashcard ? (file.content?.front || file.front || 'Flashcard sem pergunta') : isMindmap ? (file.name || 'Mapa Mental') : isNote ? (file.name || file.content?.title || 'Nota de Estudo') : (file.content?.prompt || file.prompt || 'Questão sem enunciado');
                          const cardTitle = stripFormat(rawTitle);
                          
                          const isSelected = selectedIds.includes(file.id);
                          
                          return (
                            <div key={file.id} data-item-id={file.id}
                              onTouchStart={(e) => handleItemTouchStart(e, file.id)}
                              onTouchMove={handleItemTouchMove}
                              onTouchEnd={handleItemTouchEnd}
                              onTouchCancel={handleItemTouchEnd}
                              onClick={() => { if (justFinishedDragRef.current) return; isSelectionMode && toggleSelection(file.id); }} 
                              className={`rk-file-card bg-superficie border flex relative group transition-all duration-300 overflow-visible cursor-pointer flex-row items-center justify-between p-3 pl-4 rounded-xl shadow-sm border-l-[4px] select-none ${isFlashcard ? (theme === 'light' ? 'border-borda border-l-orange-500 hover:border-orange-300' : 'border-borda border-l-orange-500/50 hover:border-orange-500') : isMindmap ? (theme === 'light' ? 'border-borda border-l-amber-500 hover:border-amber-300' : 'border-borda border-l-yellow-500/50 hover:border-yellow-500') : isNote ? (theme === 'light' ? 'border-borda border-l-emerald-500 hover:border-emerald-300' : 'border-borda border-l-emerald-500/50 hover:border-emerald-500') : (theme === 'light' ? 'border-borda border-l-sky-500 hover:border-sky-300' : 'border-borda border-l-[#00a8e1]/50 hover:border-[#00a8e1]')} ${isSelected ? (theme === 'light' ? 'bg-sky-50 border-sky-300 border-l-sky-600' : 'bg-[#00a8e1]/5 border-[#00a8e1]/30 border-l-[#00a8e1]') : ''} ${activeMenu === file.id ? 'z-50' : 'z-10'}`}>
                              
                              {isSelectionMode && (
                                <div className={`absolute z-30 flex items-center justify-center rounded border transition-colors left-4 w-5 h-5 ${isSelected ? (theme === 'light' ? 'bg-sky-600 border-sky-600 text-white' : 'bg-[#00a8e1] border-[#00a8e1] text-white') : 'border-borda-forte bg-black/5 group-hover:border-opaco'}`}>
                                  {isSelected && <CheckSquare size={14} />}
                                </div>
                              )}
                              
                              <div className={`flex items-start gap-3 md:gap-4 flex-1 min-w-0 relative z-10 pl-2 items-center ${isSelectionMode ? 'pl-10' : ''}`}>
                                <div className={`w-8 h-8 md:w-9 md:h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${isFlashcard ? (theme === 'light' ? 'bg-orange-100 text-orange-600' : 'bg-orange-500/10 text-orange-500') : isMindmap ? (theme === 'light' ? 'bg-amber-100 text-amber-600' : 'bg-yellow-500/10 text-yellow-500') : isNote ? (theme === 'light' ? 'bg-emerald-100 text-emerald-600' : 'bg-emerald-500/10 text-emerald-500') : (theme === 'light' ? 'bg-sky-100 text-sky-600' : 'bg-[#00a8e1]/10 text-[#00a8e1]')}`}>
                                  {isFlashcard ? <Zap size={16} /> : isMindmap ? <Network size={16} /> : isNote ? <BookOpen size={16} /> : <Target size={16} />}
                                </div>
                                <div className="flex-1 min-w-0 pr-4">
                                  <h4 className="text-texto font-bold leading-relaxed text-[13px] md:text-[14px] truncate block w-full transition-colors">{cardTitle}</h4>
                                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider mt-1.5 inline-block transition-colors ${isFlashcard ? (theme === 'light' ? 'text-orange-700 bg-orange-50 border border-orange-200' : 'text-orange-500 bg-orange-500/10') : isMindmap ? (theme === 'light' ? 'text-amber-700 bg-amber-50 border border-amber-200' : 'text-yellow-500 bg-yellow-500/10') : isNote ? (theme === 'light' ? 'text-emerald-700 bg-emerald-50 border border-emerald-200' : 'text-emerald-500 bg-emerald-500/10') : (theme === 'light' ? 'text-sky-700 bg-sky-50 border border-sky-200' : 'text-[#00a8e1] bg-[#00a8e1]/10')}`}>
                                    {isFlashcard ? 'Flashcard' : isMindmap ? 'Mapa Mental' : isNote ? 'Nota de Estudo' : 'Questão'}
                                  </span>
                                </div>
                              </div>
                              <div className={`flex items-center gap-1 shrink-0 relative z-20 ${activeMenu === file.id ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'} transition-opacity`}>
                                {!isSelectionMode && (
                                  <button onClick={(e) => {e.stopPropagation(); onQuickStart(isFlashcard ? 'flashcards' : isMindmap ? 'mindmap_viewer' : isNote ? 'notes_viewer' : 'questions', 'file', file.id);}} className={`px-3 md:px-4 py-2 text-white rounded-lg font-bold text-[10px] md:text-xs flex items-center gap-2 shadow-sm cursor-pointer mr-0 md:mr-2 transition-colors ${isFlashcard ? (theme === 'light' ? 'bg-orange-600 hover:bg-orange-700' : 'bg-orange-500 hover:bg-orange-400') : isMindmap ? (theme === 'light' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-yellow-500 hover:bg-yellow-400') : isNote ? (theme === 'light' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-500 hover:bg-emerald-400') : (theme === 'light' ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400')}`}>
                                    <Play size={14} className="fill-current" /> <span className="hidden md:inline">{isFlashcard ? 'Estudar' : isMindmap ? 'Visualizar' : isNote ? 'Ler Nota' : 'Resolver'}</span>
                                  </button>
                                )}
                                
                                {!isSelectionMode && (
                                  <>
                                    <button onClick={(e) => openMoveCopyModal(e, "move", file)} className="p-2 hidden md:block bg-fundo border border-borda text-opaco hover:text-texto rounded-lg transition-colors cursor-pointer" title="Mover"><ArrowRightLeft size={16}/></button>
                                    <button onClick={(e) => openMoveCopyModal(e, "copy", file)} className="p-2 hidden md:block bg-fundo border border-borda text-opaco hover:text-texto rounded-lg transition-colors cursor-pointer" title="Copiar"><Copy size={16}/></button>
                                  </>
                                )}
                                
                                <div className="relative">
                                  <button onClick={(e) => { e.stopPropagation(); setActiveMenu(activeMenu === file.id ? null : file.id); }} className="p-1.5 text-opaco hover:text-texto rounded-lg hover:bg-hover transition-colors cursor-pointer"><MoreVertical size={16} /></button>
                                  {activeMenu === file.id && (
                                    <>
                                      <div className="fixed inset-0 bg-black/60 z-[99998] md:hidden" onClick={(e) => {e.stopPropagation(); setActiveMenu(null);}} />
                                      <div className={`absolute right-0 top-full mt-2 w-48 bg-superficie border border-borda rounded-2xl shadow-[0_10px_50px_rgba(0,0,0,0.5)] z-[99999] overflow-hidden p-1 transition-all duration-300 max-md:fixed max-md:inset-x-0 max-md:bottom-[45px] max-md:top-auto max-md:w-full max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-10 max-md:pt-5 max-md:px-4 max-md:animate-in max-md:slide-in-from-bottom max-md:border-t max-md:border-borda`} onClick={e => e.stopPropagation()}>
                                        <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-4" />
                                        <button onClick={(e) => handleLocate(e, file)} className={`w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm font-bold hover:text-texto rounded-xl md:rounded-lg transition-colors text-left cursor-pointer ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}><MapPin size={16} /> Ir para a Pasta</button>
                                        <div className="h-px bg-borda my-1 md:my-1" />
                                        <button onClick={(e) => { 
  e.stopPropagation(); 
  setActiveMenu(null); 
  
  // LIMPEZA CIRÚRGICA: Zera a câmera para forçar o enquadramento total!
  sessionStorage.removeItem('reino_shared_viewport');
  
  // ROTEAMENTO INTELIGENTE: Manda para o editor correto dependendo do tipo do arquivo
  if (file._itemType === 'mindmap') {
      onQuickStart('mindmap_editor', 'file', file.id); 
  } else if (file._itemType === 'note') {
      onQuickStart('editor_notes', 'file', file.id);
  } else {
      onOpenModule('studio', { mode: 'edit', type: file._itemType, fileId: file.id, fileData: file }); 
  }
}} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left cursor-pointer">
  <Edit2 size={16} /> Editar
</button>
                                        <button onClick={(e) => { handleDelete(e, file.id, 'file', file._itemType); }} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-red-50 text-sm text-red-600 rounded-xl md:rounded-lg transition-colors text-left cursor-pointer"><Trash2 size={16} /> Excluir</button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                
                {/* PASTAS */}
                {sortedFolders.length > 0 && !selectedCategory && (
                  <div className={viewMode === 'grid' ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-5" : "flex flex-col gap-3"}>
                    {sortedFolders.map(item => {
                      const isDiscipline = item.type === 'discipline';
                      const isSelected = selectedIds.includes(item.id);
                      
                      return (
                        <div key={item.id} data-item-id={item.id}
                          onTouchStart={(e) => handleItemTouchStart(e, item.id)}
                          onTouchMove={handleItemTouchMove}
                          onTouchEnd={handleItemTouchEnd}
                          onTouchCancel={handleItemTouchEnd}
                          onClick={() => { if (justFinishedDragRef.current) return; handleOpenFolder(item); }} 
                          className={`rk-folder-card bg-superficie shadow-sm flex relative group cursor-pointer transition-all overflow-visible duration-300 select-none
                       ${viewMode === 'grid' ? 'flex-col rounded-2xl min-h-[130px] md:min-h-[150px]' : 'flex-row items-center justify-between p-2 pr-3 md:pr-4 rounded-xl w-full min-w-0'}
                          border hover:shadow-md
                          border-l-[4px] ${theme === 'light' ? 'border-borda hover:border-sky-300 border-l-sky-600/40 hover:border-l-sky-600' : 'border-borda hover:border-borda-forte border-l-[#00a8e1]/30 hover:border-l-[#00a8e1]'}
                          ${isSelected ? (theme === 'light' ? 'bg-sky-50 border-l-sky-600 border-sky-300' : 'bg-[#00a8e1]/5 border-l-[#00a8e1] border-[#00a8e1]/30') : ''}
                          ${activeMenu === item.id ? 'z-50' : 'z-10'}
                        `}>
                          
                          {isSelectionMode && (
                            <div className={`absolute z-30 flex items-center justify-center rounded border transition-colors ${viewMode === 'grid' ? 'top-4 right-4 w-5 h-5' : 'left-4 w-5 h-5'} ${isSelected ? (theme === 'light' ? 'bg-sky-600 border-sky-600 text-white' : 'bg-[#00a8e1] border-[#00a8e1] text-white') : 'border-borda-forte bg-black/5 group-hover:border-opaco'}`}>
                              {isSelected && <CheckSquare size={14} />}
                            </div>
                          )}
                          
                          {/* CONTAINER ESQUERDO: ÍCONE E NOME DA PASTA */}
                          <div className={`flex items-center gap-3 flex-1 min-w-0 relative z-10 ${viewMode === 'grid' ? 'p-4 md:p-5 items-start' : 'p-2 md:p-3 items-center'} ${isSelectionMode && viewMode === 'list' ? 'pl-10 md:pl-12' : ''}`}>
                            {isDiscipline ? <Folder size={24} className={`shrink-0 transition-colors ${theme === 'light' ? 'text-sky-500' : 'text-[#00a8e1]/80'}`} /> : <FolderOpen size={24} className="text-opaco shrink-0 transition-colors" />}
                            <div className="flex-1 min-w-0 pr-2">
                              <h3 className={`font-bold text-texto transition-colors block w-full ${viewMode === 'grid' ? 'leading-snug line-clamp-2 text-sm md:text-base' : 'truncate text-sm'}`}>{item.name}</h3>
                              {isDiscipline && viewMode === 'grid' && <span className="text-[10px] uppercase tracking-wider text-opaco font-medium mt-1 block transition-colors">Pasta Principal</span>}
                            </div>
                          </div>

                          {/* CONTAINER DIREITO: BOTÕES DE AÇÃO */}
                          <div className={viewMode === 'grid' ? `mt-auto px-4 py-2.5 md:py-3 rounded-b-2xl flex items-center justify-between relative z-20 border-t border-borda transition-colors ${theme === 'light' ? 'bg-fundo' : 'bg-fundo/60'}` : "flex items-center gap-1 md:gap-2 relative z-50 shrink-0 ml-2"}>
                            
                            {viewMode === 'grid' ? (
                              <div className="flex gap-1 md:gap-2 opacity-100 md:opacity-75 md:group-hover:opacity-100 transition-opacity">
                                <button type="button" data-kind="question" onClick={(e) => handleDeepFolderPlay(e, 'questions', item)} className={`rk-folder-type-btn p-1.5 md:p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-sky-100 hover:text-sky-600 bg-white shadow-sm border border-borda md:bg-transparent md:border-transparent md:shadow-none' : 'hover:bg-[#00a8e1] hover:text-white bg-superficie border border-borda md:bg-transparent md:border-transparent'}`} title="Resolver Questões"><Target size={16} /></button>
                                <button type="button" data-kind="flashcard" onClick={(e) => handleDeepFolderPlay(e, 'flashcards', item)} className={`rk-folder-type-btn p-1.5 md:p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-orange-100 hover:text-orange-600 bg-white shadow-sm border border-borda md:bg-transparent md:border-transparent md:shadow-none' : 'hover:bg-orange-500/10 hover:text-orange-500 bg-superficie border border-borda md:bg-transparent md:border-transparent'}`} title="Estudar Flashcards"><Zap size={16} /></button>
                                <button type="button" data-kind="mindmap" onClick={(e) => handleDeepFolderPlay(e, 'mindmap_viewer', item)} className={`rk-folder-type-btn p-1.5 md:p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-amber-100 hover:text-amber-600 bg-white shadow-sm border border-borda md:bg-transparent md:border-transparent md:shadow-none' : 'hover:bg-yellow-500/10 hover:text-yellow-500 bg-superficie border border-borda md:bg-transparent md:border-transparent'}`} title="Mapas Mentais"><Network size={16} /></button>
                                <button type="button" data-kind="note" onClick={(e) => handleDeepFolderPlay(e, 'notes_viewer', item)} className={`rk-folder-type-btn p-1.5 md:p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-emerald-100 hover:text-emerald-600 bg-white shadow-sm border border-borda md:bg-transparent md:border-transparent md:shadow-none' : 'hover:bg-emerald-500/10 hover:text-emerald-500 bg-superficie border border-borda md:bg-transparent md:border-transparent'}`} title="Notas de Estudo"><BookOpen size={16} /></button>
                              </div>
                            ) : (
                              <div className={`hidden md:flex gap-1 transition-opacity ${activeMenu === item.id ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'}`}>
                                <button type="button" data-kind="question" onClick={(e) => handleDeepFolderPlay(e, 'questions', item)} className={`rk-folder-type-btn p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-sky-100 hover:text-sky-600 bg-white shadow-sm border border-borda' : 'hover:bg-[#00a8e1] hover:text-white bg-fundo border border-borda'}`} title="Resolver Questões"><Target size={16} /></button>
                                <button type="button" data-kind="flashcard" onClick={(e) => handleDeepFolderPlay(e, 'flashcards', item)} className={`rk-folder-type-btn p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-orange-100 hover:text-orange-600 bg-white shadow-sm border border-borda' : 'hover:bg-orange-500/10 hover:text-orange-500 bg-fundo border border-borda'}`} title="Estudar Flashcards"><Zap size={16} /></button>
                                <button type="button" data-kind="mindmap" onClick={(e) => handleDeepFolderPlay(e, 'mindmap_viewer', item)} className={`rk-folder-type-btn p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-amber-100 hover:text-amber-600 bg-white shadow-sm border border-borda' : 'hover:bg-yellow-500/10 hover:text-yellow-500 bg-fundo border border-borda'}`} title="Mapas Mentais"><Network size={16} /></button>
                                <button type="button" data-kind="note" onClick={(e) => handleDeepFolderPlay(e, 'notes_viewer', item)} className={`rk-folder-type-btn p-2 rounded-lg text-opaco transition-all cursor-pointer ${theme === 'light' ? 'hover:bg-emerald-100 hover:text-emerald-600 bg-white shadow-sm border border-borda' : 'hover:bg-emerald-500/10 hover:text-emerald-500 bg-fundo border border-borda'}`} title="Notas de Estudo"><BookOpen size={16} /></button>
                              </div>
                            )}

                            <div className="relative shrink-0 ml-1">
                              <button onClick={(e) => { e.stopPropagation(); setActiveMenu(activeMenu === item.id ? null : item.id); }} className="p-2 text-opaco hover:text-texto rounded-lg hover:bg-hover transition-colors cursor-pointer"><MoreVertical size={16} /></button>
                              {activeMenu === item.id && (
                                  <>
                                    <div className="fixed inset-0 bg-black/60 z-[99998] md:hidden" onClick={(e) => {e.stopPropagation(); setActiveMenu(null);}} />
                                    <div className="absolute right-0 top-full mt-2 w-48 bg-superficie border border-borda rounded-2xl shadow-[0_10px_50px_rgba(0,0,0,0.5)] z-[99999] overflow-hidden p-1 transition-all duration-300 max-md:fixed max-md:inset-x-0 max-md:bottom-[45px] max-md:top-auto max-md:w-full max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-10 max-md:pt-5 max-md:px-4 max-md:animate-in max-md:slide-in-from-bottom max-md:border-t max-md:border-borda" onClick={(e) => e.stopPropagation()}>
                                      <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-4" />
                                      <button onClick={(e) => { handleRenameFolder(e, item.id, item.type, item.name); }} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left"><Edit2 size={16} /> Renomear</button>
                                      <button onClick={(e) => openMoveCopyModal(e, "move", item)} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left"><ArrowRightLeft size={16} /> Mover</button>
                                      <button onClick={(e) => openMoveCopyModal(e, "copy", item)} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left cursor-pointer"><Copy size={16} /> Copiar</button>
                                      <div className="h-px bg-borda my-1" />
                                      <button onClick={(e) => { handleDelete(e, item.id, item.type); }} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-red-50 text-sm text-red-600 rounded-xl md:rounded-lg transition-colors text-left"><Trash2 size={16} /> Excluir</button>
                                    </div>
                                  </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ARQUIVOS */}
                {sortedFiles.length > 0 && (
                  <div className="mt-2">
                    
                    {selectedCategory && (
                      <div className="rk-control flex items-center gap-3 mb-6 bg-superficie border border-borda p-2.5 px-4 rounded-xl inline-flex shadow-sm -mt-2 transition-colors duration-300 w-full md:w-auto overflow-x-auto">
                         <button onClick={() => setSelectedCategory(null)} className="flex items-center gap-2 text-opaco hover:text-texto transition-colors cursor-pointer text-sm font-bold border-r border-borda pr-3 whitespace-nowrap"><ArrowLeft size={16}/> Voltar</button>
                         <span className={`font-bold text-sm flex items-center gap-2 pl-1 transition-colors whitespace-nowrap ${selectedCategory === 'question' ? (theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]') : selectedCategory === 'flashcard' ? (theme === 'light' ? 'text-orange-600' : 'text-orange-500') : selectedCategory === 'note' ? (theme === 'light' ? 'text-emerald-600' : 'text-emerald-500') : (theme === 'light' ? 'text-amber-600' : 'text-yellow-500')}`}>
                           {selectedCategory === 'question' ? <Target size={16}/> : selectedCategory === 'flashcard' ? <Zap size={16}/> : selectedCategory === 'note' ? <BookOpen size={16}/> : <Network size={16}/>}
                           <span className="hidden md:inline">{selectedCategory === 'question' ? 'Questões' : selectedCategory === 'flashcard' ? 'Flashcards' : selectedCategory === 'note' ? 'Notas de Estudo' : 'Mapas Mentais'}</span> ({filesToRender.length})
                         </span>
                         <button onClick={() => {
                            const sortedIds = filesToRender.map(f => f.id).join(',');
                            const targetModule = selectedCategory === 'question' ? 'questions' : selectedCategory === 'flashcard' ? 'flashcards' : selectedCategory === 'note' ? 'notes_viewer' : 'mindmap_viewer';
                            onQuickStart(targetModule, 'custom_list', sortedIds);
                         }} className={`ml-auto md:ml-3 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 shadow-sm transition-colors cursor-pointer whitespace-nowrap ${selectedCategory === 'question' ? (theme === 'light' ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400') : selectedCategory === 'flashcard' ? (theme === 'light' ? 'bg-orange-600 hover:bg-orange-700' : 'bg-orange-500 hover:bg-orange-400') : selectedCategory === 'note' ? (theme === 'light' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-500 hover:bg-emerald-400') : (theme === 'light' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-yellow-500 hover:bg-yellow-400')}`}>
                        <Play size={14} className="fill-current" /> <span className="hidden md:inline">{(selectedCategory as string) === 'mindmap' || (selectedCategory as string) === 'note' ? 'Visualizar Tudo' : 'Resolver Tudo'}</span><span className="md:hidden">Iniciar</span>
                        </button>
                      </div>
                    )}

                    {!selectedCategory ? (
                      <div>
                        <h3 className="rk-section-title text-xs font-bold text-opaco uppercase tracking-widest mb-4 flex items-center gap-2 transition-colors">Módulos de Estudo ({currentFiles.length} arquivos soltos)</h3>
                        <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                          
                          {(() => {
                            // 1. Mapeamos os módulos ativos na pasta atual
                            const studyModules = [];
                            if (qCount > 0) studyModules.push('questions');
                            if (nCount > 0) studyModules.push('notes');
                            if (fCount > 0) studyModules.push('flashcards');
                            if (mCount > 0) studyModules.push('mindmaps');
                            if (qCount > 0 || fCount > 0) studyModules.push('simulado');

                            // 2. Renderizamos com a inteligência de Grid Span (Órfão)
                            return studyModules.map((modId, index) => {
                              const isLastAndOdd = studyModules.length % 2 !== 0 && index === studyModules.length - 1;
                              const spanClass = isLastAndOdd ? 'col-span-2 md:col-span-1' : 'col-span-1';

                              if (modId === 'questions') return (
                                <div key="q" onClick={() => setSelectedCategory('question')} className={`rk-card rk-card-interactive bg-superficie rounded-2xl p-4 md:p-6 border transition-all duration-300 cursor-pointer group flex flex-col relative overflow-hidden hover:-translate-y-1 shadow-sm ${spanClass} ${theme === 'light' ? 'border-borda hover:border-sky-400 hover:shadow-md' : 'border-borda hover:border-[#00a8e1]/50 hover:shadow-[0_10px_30px_rgba(0,168,225,0.15)]'}`}>
                                  <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center mb-3 md:mb-4 transition-all duration-300 relative z-10 ${theme === 'light' ? 'bg-sky-100 text-sky-600 group-hover:bg-sky-600 group-hover:text-white' : 'bg-[#00a8e1]/10 text-[#00a8e1] group-hover:bg-[#00a8e1] group-hover:text-white'}`}><Target className="w-5 h-5 md:w-6 md:h-6" /></div>
                                  <h3 className="text-texto font-bold text-sm md:text-lg mb-0.5 md:mb-1 transition-colors relative z-10">Questões</h3>
                                  <p className="text-opaco text-[10px] md:text-sm mb-3 md:mb-4 transition-colors relative z-10">{qCount} itens</p>
                                  <button className={`w-full py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-bold flex items-center justify-center gap-2 transition-colors relative z-10 ${theme === 'light' ? 'bg-fundo border border-borda text-opaco group-hover:bg-sky-600 group-hover:text-white group-hover:border-sky-600' : 'bg-fundo border border-borda text-opaco group-hover:bg-[#00a8e1] group-hover:text-white group-hover:border-[#00a8e1]'}`}><List size={14} /> <span className="hidden md:inline">Abrir Aba</span></button>
                                </div>
                              );

                              if (modId === 'notes') return (
                                <div key="n" onClick={() => setSelectedCategory('note')} className={`rk-card rk-card-interactive bg-superficie rounded-2xl p-4 md:p-6 border transition-all duration-300 cursor-pointer group flex flex-col relative overflow-hidden hover:-translate-y-1 shadow-sm ${spanClass} ${theme === 'light' ? 'border-borda hover:border-emerald-400 hover:shadow-md' : 'border-borda hover:border-emerald-500/50 hover:shadow-[0_10px_30px_rgba(16,185,129,0.15)]'}`}>
                                  <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center mb-3 md:mb-4 transition-all duration-300 relative z-10 ${theme === 'light' ? 'bg-emerald-100 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white' : 'bg-emerald-500/10 text-emerald-500 group-hover:bg-emerald-500 group-hover:text-white'}`}><BookOpen className="w-5 h-5 md:w-6 md:h-6" /></div>
                                  <h3 className="text-texto font-bold text-sm md:text-lg mb-0.5 md:mb-1 transition-colors relative z-10 leading-tight">Notas de Estudo</h3>
                                  <p className="text-opaco text-[10px] md:text-sm mb-3 md:mb-4 transition-colors relative z-10">{nCount} itens</p>
                                  <button className={`w-full py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-bold flex items-center justify-center gap-2 transition-colors relative z-10 ${theme === 'light' ? 'bg-fundo border border-borda text-opaco group-hover:bg-emerald-600 group-hover:text-white group-hover:border-emerald-600' : 'bg-fundo border border-borda text-opaco group-hover:bg-emerald-500 group-hover:text-white group-hover:border-emerald-500'}`}><List size={14} /> <span className="hidden md:inline">Abrir Aba</span></button>
                                </div>
                              );

                              if (modId === 'flashcards') return (
                                <div key="f" onClick={() => setSelectedCategory('flashcard')} className={`rk-card rk-card-interactive bg-superficie rounded-2xl p-4 md:p-6 border transition-all duration-300 cursor-pointer group flex flex-col relative overflow-hidden hover:-translate-y-1 shadow-sm ${spanClass} ${theme === 'light' ? 'border-borda hover:border-orange-400 hover:shadow-md' : 'border-borda hover:border-orange-500/50 hover:shadow-[0_10px_30px_rgba(249,115,22,0.15)]'}`}>
                                  <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center mb-3 md:mb-4 transition-all duration-300 relative z-10 ${theme === 'light' ? 'bg-orange-100 text-orange-600 group-hover:bg-orange-600 group-hover:text-white' : 'bg-orange-500/10 text-orange-500 group-hover:bg-orange-500 group-hover:text-white'}`}><Zap className="w-5 h-5 md:w-6 md:h-6" /></div>
                                  <h3 className="text-texto font-bold text-sm md:text-lg mb-0.5 md:mb-1 transition-colors relative z-10">Flashcards</h3>
                                  <p className="text-opaco text-[10px] md:text-sm mb-3 md:mb-4 transition-colors relative z-10">{fCount} itens</p>
                                  <button className={`w-full py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-bold flex items-center justify-center gap-2 transition-colors relative z-10 ${theme === 'light' ? 'bg-fundo border border-borda text-opaco group-hover:bg-orange-600 group-hover:text-white group-hover:border-orange-600' : 'bg-fundo border border-borda text-opaco group-hover:bg-orange-500 group-hover:text-white group-hover:border-orange-500'}`}><List size={14} /> <span className="hidden md:inline">Abrir Aba</span></button>
                                </div>
                              );

                              if (modId === 'mindmaps') return (
                                <div key="m" onClick={() => setSelectedCategory('mindmap')} className={`rk-card rk-card-interactive bg-superficie rounded-2xl p-4 md:p-6 border transition-all duration-300 cursor-pointer group flex flex-col relative overflow-hidden hover:-translate-y-1 shadow-sm ${spanClass} ${theme === 'light' ? 'border-borda hover:border-amber-400 hover:shadow-md' : 'border-borda hover:border-yellow-500/50 hover:shadow-[0_10px_30px_rgba(234,179,8,0.15)]'}`}>
                                  <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center mb-3 md:mb-4 transition-all duration-300 relative z-10 ${theme === 'light' ? 'bg-amber-100 text-amber-600 group-hover:bg-amber-500 group-hover:text-white' : 'bg-yellow-500/10 text-yellow-500 group-hover:bg-yellow-500 group-hover:text-white'}`}><Network className="w-5 h-5 md:w-6 md:h-6" /></div>
                                  <h3 className="text-texto font-bold text-sm md:text-lg mb-0.5 md:mb-1 transition-colors relative z-10 leading-tight">Mapas Mentais</h3>
                                  <p className="text-opaco text-[10px] md:text-sm mb-3 md:mb-4 transition-colors relative z-10">{mCount} itens</p>
                                  <button className={`w-full py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-bold flex items-center justify-center gap-2 transition-colors relative z-10 ${theme === 'light' ? 'bg-fundo border border-borda text-opaco group-hover:bg-amber-500 group-hover:text-white group-hover:border-amber-500' : 'bg-fundo border border-borda text-opaco group-hover:bg-yellow-500 group-hover:text-white group-hover:border-yellow-500'}`}><List size={14} /> <span className="hidden md:inline">Abrir Aba</span></button>
                                </div>
                              );

                              if (modId === 'simulado') return (
                                <div key="s" onClick={() => onQuickStart('simulado_misto', folderPath.length > 0 ? folderPath[folderPath.length - 1].type : 'track', currentFolderId)} className={`rk-card rk-card-interactive rounded-2xl p-4 md:p-6 border transition-all duration-300 cursor-pointer group flex flex-col relative overflow-hidden hover:-translate-y-1 shadow-sm ${spanClass} ${theme === 'light' ? 'bg-superficie border-borda hover:border-purple-400 hover:shadow-md' : 'bg-gradient-to-br from-purple-500/10 to-fundo border-purple-500/30 hover:border-purple-500 hover:shadow-[0_10px_30px_rgba(168,85,247,0.2)]'}`}>
                                  <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center mb-3 md:mb-4 transition-all duration-300 relative z-10 ${theme === 'light' ? 'bg-purple-100 text-purple-600 group-hover:bg-purple-600 group-hover:text-white' : 'bg-purple-500/20 text-purple-400 group-hover:bg-purple-500 group-hover:text-white'}`}><Timer className="w-5 h-5 md:w-6 md:h-6" /></div>
                                  <h3 className="text-texto font-bold text-sm md:text-lg mb-0.5 md:mb-1 transition-colors relative z-10">Simulado Misto</h3>
                                  <p className={`text-[10px] md:text-sm mb-3 md:mb-4 transition-colors relative z-10 ${theme === 'light' ? 'text-opaco' : 'text-purple-400'}`}>Questões e Flashcards</p>
                                  <button className={`w-full py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-bold flex items-center justify-center gap-2 transition-colors relative z-10 shadow-sm ${theme === 'light' ? 'bg-fundo border border-borda text-opaco group-hover:bg-purple-600 group-hover:text-white group-hover:border-purple-600' : 'bg-purple-500/20 text-purple-300 border border-transparent group-hover:bg-purple-500 group-hover:text-white'}`}><Play size={14} className="fill-current"/> Iniciar</button>
                                </div>
                              );

                              return null;
                            });
                          })()}
                        </div>
                      </div>
                    ) : (
                      
                      <div className="flex flex-col gap-3">
                        {filesToRender.map(file => {
                          const isFlashcard = file._itemType === 'flashcard';
                          const isMindmap = file._itemType === 'mindmap';
                          const isNote = file._itemType === 'note';
                          const isSelected = selectedIds.includes(file.id);
                          
                          const rawTitle = isFlashcard ? (file.content?.front || file.front || 'Flashcard sem pergunta') 
                            : isMindmap ? (file.name || 'Mapa Mental Sem Título')
                            : isNote ? (file.name || file.content?.title || 'Nota de Estudo')
                            : (file.content?.prompt || file.prompt || 'Questão sem enunciado');
                          
                          const cardTitle = stripFormat(rawTitle);
                          
                          return (
                            <div key={file.id} data-item-id={file.id}
                              onTouchStart={(e) => handleItemTouchStart(e, file.id)}
                              onTouchMove={handleItemTouchMove}
                              onTouchEnd={handleItemTouchEnd}
                              onTouchCancel={handleItemTouchEnd}
                              onClick={() => { if (justFinishedDragRef.current) return; isSelectionMode && toggleSelection(file.id); }} 
                              className={`rk-file-card bg-superficie border flex relative group transition-all duration-300 overflow-visible cursor-pointer flex-row items-center justify-between p-3 pl-4 rounded-xl shadow-sm border-l-[4px] select-none ${isFlashcard ? (theme === 'light' ? 'border-borda border-l-orange-500 hover:border-orange-300' : 'border-borda border-l-orange-500/50 hover:border-orange-500') : isMindmap ? (theme === 'light' ? 'border-borda border-l-amber-500 hover:border-amber-300' : 'border-borda border-l-yellow-500/50 hover:border-yellow-500') : isNote ? (theme === 'light' ? 'border-borda border-l-emerald-500 hover:border-emerald-300' : 'border-borda border-l-emerald-500/50 hover:border-emerald-500') : (theme === 'light' ? 'border-borda border-l-sky-500 hover:border-sky-300' : 'border-borda border-l-[#00a8e1]/50 hover:border-[#00a8e1]')} ${isSelected ? (theme === 'light' ? 'bg-sky-50 border-sky-300 border-l-sky-600' : 'bg-[#00a8e1]/5 border-[#00a8e1]/30 border-l-[#00a8e1]') : ''} ${activeMenu === file.id ? 'z-50' : 'z-10'}`}>
                              
                              {isSelectionMode && (
                                <div className={`absolute z-30 flex items-center justify-center rounded border transition-colors left-4 w-5 h-5 ${isSelected ? (theme === 'light' ? 'bg-sky-600 border-sky-600 text-white' : 'bg-[#00a8e1] border-[#00a8e1] text-white') : 'border-borda-forte bg-black/5 group-hover:border-opaco'}`}>
                                  {isSelected && <CheckSquare size={14} />}
                                </div>
                              )}
                              
                              <div className={`flex items-start gap-3 md:gap-4 flex-1 min-w-0 relative z-10 pl-2 items-center ${isSelectionMode ? 'pl-10' : ''}`}>
                                <div className={`w-8 h-8 md:w-9 md:h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${isFlashcard ? (theme === 'light' ? 'bg-orange-100 text-orange-600' : 'bg-orange-500/10 text-orange-500') : isMindmap ? (theme === 'light' ? 'bg-amber-100 text-amber-600' : 'bg-yellow-500/10 text-yellow-500') : isNote ? (theme === 'light' ? 'bg-emerald-100 text-emerald-600' : 'bg-emerald-500/10 text-emerald-500') : (theme === 'light' ? 'bg-sky-100 text-sky-600' : 'bg-[#00a8e1]/10 text-[#00a8e1]')}`}>
                                  {isFlashcard ? <Zap size={16} /> : isMindmap ? <Network size={16} /> : isNote ? <BookOpen size={16} /> : <Target size={16} />}
                                </div>
                                
                                <div className="flex-1 min-w-0 pr-2 md:pr-4">
                                  <h4 className="text-texto font-bold leading-relaxed text-[12px] md:text-[14px] truncate block w-full transition-colors">
                                    {cardTitle}
                                  </h4>
                                  <span className={`text-[8px] md:text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wider mt-1.5 inline-block transition-colors ${isFlashcard ? (theme === 'light' ? 'text-orange-700 bg-orange-50 border border-orange-200' : 'text-orange-500 bg-orange-500/10') : isMindmap ? (theme === 'light' ? 'text-amber-700 bg-amber-50 border border-amber-200' : 'text-yellow-500 bg-yellow-500/10') : isNote ? (theme === 'light' ? 'text-emerald-700 bg-emerald-50 border border-emerald-200' : 'text-emerald-500 bg-emerald-500/10') : (theme === 'light' ? 'text-sky-700 bg-sky-50 border border-sky-200' : 'text-[#00a8e1] bg-[#00a8e1]/10')}`}>
                                    {isFlashcard ? 'Flashcard' : isMindmap ? 'Mapa Mental' : isNote ? 'Nota de Estudo' : (file.type === 'true_false' ? 'Certo/Errado' : 'Múltipla Escolha')}
                                  </span>
                                </div>
                              </div>
                              
                              <div className={`flex items-center gap-1 shrink-0 relative z-20 ${activeMenu === file.id ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'} transition-opacity`}>
                                
                                {!isSelectionMode && (
                                  <button onClick={(e) => {e.stopPropagation(); onQuickStart(isFlashcard ? 'flashcards' : isMindmap ? 'mindmap_viewer' : isNote ? 'notes_viewer' : 'questions', 'file', file.id);}} className={`px-3 md:px-4 py-2 text-white rounded-lg font-bold text-[10px] md:text-xs flex items-center gap-1 md:gap-2 shadow-sm cursor-pointer mr-0 md:mr-2 transition-colors ${isFlashcard ? (theme === 'light' ? 'bg-orange-600 hover:bg-orange-700' : 'bg-orange-500 hover:bg-orange-400') : isMindmap ? (theme === 'light' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-yellow-500 hover:bg-yellow-400') : isNote ? (theme === 'light' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-emerald-500 hover:bg-emerald-400') : (theme === 'light' ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400')}`}>
                                    <Play size={14} className="fill-current" /> <span className="hidden md:inline">{isFlashcard ? 'Estudar' : isMindmap ? 'Visualizar' : isNote ? 'Ler Nota' : 'Resolver'}</span>
                                  </button>
                                )}

                                {!isSelectionMode && (
                                  <>
                                    <button onClick={(e) => openMoveCopyModal(e, "move", file)} className="p-2 hidden md:block bg-fundo border border-borda text-opaco hover:text-texto rounded-lg transition-colors cursor-pointer" title="Mover"><ArrowRightLeft size={16}/></button>
                                    <button onClick={(e) => openMoveCopyModal(e, "copy", file)} className="p-2 hidden md:block bg-fundo border border-borda text-opaco hover:text-texto rounded-lg transition-colors cursor-pointer" title="Copiar"><Copy size={16}/></button>
                                  </>
                                )}

                                <div className="relative">
                                  <button onClick={(e) => { e.stopPropagation(); setActiveMenu(activeMenu === file.id ? null : file.id); }} className="p-1.5 text-opaco hover:text-texto rounded-lg hover:bg-hover transition-colors cursor-pointer"><MoreVertical size={16} /></button>
                                  {activeMenu === file.id && (
                                    <>
                                      <div className="fixed inset-0 bg-black/60 z-[99998] md:hidden" onClick={(e) => {e.stopPropagation(); setActiveMenu(null);}} />
                                      <div className={`absolute right-0 top-full mt-2 w-48 bg-superficie border border-borda rounded-2xl shadow-[0_10px_50px_rgba(0,0,0,0.5)] z-[99999] overflow-hidden p-1 transition-all duration-300 max-md:fixed max-md:inset-x-0 max-md:bottom-[55px] max-md:top-auto max-md:w-full max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-10 max-md:pt-5 max-md:px-4 max-md:animate-in max-md:slide-in-from-bottom max-md:border-t max-md:border-borda`} onClick={e => e.stopPropagation()}>
                                        <div className="md:hidden w-12 h-1.5 bg-borda rounded-full mx-auto mb-4" />
                                        <button onClick={(e) => handleLocate(e, file)} className={`w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm font-bold hover:text-texto rounded-xl md:rounded-lg transition-colors text-left cursor-pointer ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}><MapPin size={16} /> Ir para a Pasta</button>
                                        <div className="h-px bg-borda my-1 md:my-1" />
                                        <button onClick={(e) => { 
  e.stopPropagation(); 
  setActiveMenu(null); 
  // LIMPEZA CIRÚRGICA: Se abrir direto pelos 3 pontinhos, zera a câmera para forçar o enquadramento total!
  sessionStorage.removeItem('reino_shared_viewport');
  
  if (file._itemType === 'mindmap') {
      onQuickStart('mindmap_editor', 'file', file.id); 
  } else if (file._itemType === 'note') {
      onQuickStart('editor_notes', 'file', file.id);
  } else {
      onOpenModule('studio', { mode: 'edit', type: file._itemType, fileId: file.id, fileData: file }); 
  }
}} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left cursor-pointer">
  <Edit2 size={16} /> Editar
</button>
                                        <button onClick={(e) => openMoveCopyModal(e, "move", file)} className="w-full flex md:hidden items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left"><ArrowRightLeft size={16} /> Mover</button>
                                        <button onClick={(e) => openMoveCopyModal(e, "copy", file)} className="w-full flex md:hidden items-center gap-3 p-3.5 md:p-2.5 hover:bg-hover text-sm text-opaco hover:text-texto rounded-xl md:rounded-lg transition-colors text-left"><Copy size={16} /> Copiar</button>
                                        <div className="h-px bg-borda my-1" />
                                        <button onClick={(e) => { handleDelete(e, file.id, 'file', file._itemType); }} className="w-full flex items-center gap-3 p-3.5 md:p-2.5 hover:bg-red-50 text-sm text-red-600 rounded-xl md:rounded-lg transition-colors text-left"><Trash2 size={16} /> Excluir</button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                {currentFolders.length === 0 && currentFiles.length === 0 && !isLoading && (
                  <div className="col-span-full py-10 flex flex-col items-center justify-center gap-4 text-opaco bg-superficie border border-dashed border-borda rounded-xl transition-colors duration-300">
                    <FolderOpen size={48} className="opacity-30" />
                    <p className="text-sm font-medium">Pasta vazia.</p>
                    <button onClick={(e) => { e.stopPropagation(); setIsAddMenuOpen(true); }} className={`text-sm hover:underline font-bold cursor-pointer flex items-center gap-1 transition-colors ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}><Plus size={16}/> Criar novo conteúdo</button>
                  </div>
                )}

                  </>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* BARRA FLUTUANTE DE SELEÇÃO GLOBAL (Blindada para nunca vazar na Home) */}
      {(activeTrack || isAttentionMode || isNotebookMode) && !isGlobalPerformanceMode && viewMode !== 'map' && isSelectionMode && selectedIds.length > 0 && (
        <div className="rk-selection-bar fixed bottom-24 md:bottom-8 left-1/2 -translate-x-1/2 md:left-[calc(50%+135px)] bg-superficie border border-borda px-3 md:px-5 py-2 md:py-3 rounded-full shadow-[0_10px_40px_rgba(0,0,0,0.2)] z-[9999] flex items-center justify-between md:justify-start gap-1 md:gap-4 animate-in slide-in-from-bottom-10 transition-colors duration-300 w-max max-w-[95vw] md:w-auto overflow-x-auto rk-hide-scroll">
          <span className={`rk-sel-count font-black text-sm md:text-base whitespace-nowrap px-1.5 ${theme === 'light' ? 'text-sky-600' : 'text-[#00a8e1]'}`}>
            {selectedIds.length} <span className="font-semibold text-[10px] md:text-xs text-opaco">itens</span>
          </span>
          <div className="rk-sel-divider w-px h-5 md:h-6 bg-borda shrink-0 mx-0.5" />
          <button type="button" onClick={handleSelectAll} className="rk-sel-btn flex items-center justify-center w-8 h-8 md:w-auto md:h-auto md:px-2.5 md:py-1.5 md:gap-1.5 rounded-xl text-opaco hover:text-texto font-bold text-xs md:text-sm cursor-pointer transition-all whitespace-nowrap shrink-0" title="Selecionar Tudo">
            <List size={16} /> <span className="hidden md:inline">Selecionar Tudo</span>
          </button>

          <div className="rk-sel-divider w-px h-5 md:h-6 bg-borda shrink-0 mx-0.5" />
          <button type="button" onClick={handlePlaySelected} className={`rk-sel-play-btn flex items-center justify-center w-8 h-8 md:w-auto md:h-auto md:px-3 md:py-1.5 md:gap-1.5 rounded-xl font-bold text-xs md:text-sm cursor-pointer transition-all whitespace-nowrap shrink-0 ${theme === 'light' ? 'text-sky-600 hover:text-sky-700' : 'text-[#00a8e1] hover:text-sky-400'}`} title="Abrir Seleção">
            <Play size={15} className="fill-current" /> <span className="hidden md:inline">Abrir Seleção</span>
          </button>
          <div className="rk-sel-divider w-px h-5 md:h-6 bg-borda shrink-0 mx-0.5" />

          <button type="button" onClick={(e) => openMoveCopyModal(e, "move")} className="rk-sel-btn flex items-center justify-center w-8 h-8 md:w-auto md:h-auto md:px-2.5 md:py-1.5 md:gap-1.5 rounded-xl text-opaco hover:text-texto font-bold text-xs md:text-sm cursor-pointer transition-all whitespace-nowrap shrink-0" title="Mover">
            <ArrowRightLeft size={16} /> <span className="hidden md:inline">Mover</span>
          </button>
          <button type="button" onClick={(e) => openMoveCopyModal(e, "copy")} className="rk-sel-btn flex items-center justify-center w-8 h-8 md:w-auto md:h-auto md:px-2.5 md:py-1.5 md:gap-1.5 rounded-xl text-opaco hover:text-texto font-bold text-xs md:text-sm cursor-pointer transition-all whitespace-nowrap shrink-0" title="Copiar">
            <Copy size={16} /> <span className="hidden md:inline">Copiar</span>
          </button>
          <button type="button" onClick={handleBulkDelete} disabled={isProcessingAction} className="rk-sel-del-btn flex items-center justify-center w-8 h-8 md:w-auto md:h-auto md:px-2.5 md:py-1.5 md:gap-1.5 rounded-xl text-red-500 hover:text-red-600 font-bold text-xs md:text-sm cursor-pointer disabled:opacity-50 transition-all whitespace-nowrap shrink-0" title="Excluir">
            {isProcessingAction ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} <span className="hidden md:inline">Excluir</span>
          </button>
          <div className="rk-sel-divider w-px h-5 md:h-6 bg-borda shrink-0 mx-0.5" />
          <button type="button" onClick={() => { setIsSelectionMode(false); setSelectedIds([]); }} className="rk-sel-close-btn flex items-center justify-center w-8 h-8 rounded-full text-opaco hover:bg-hover hover:text-texto transition-all cursor-pointer shrink-0" title="Fechar seleção">
            <X size={16} className="md:w-[18px] md:h-[18px]" />
          </button>
        </div>
      )}
      
      <TrackPlannerModal 
        isOpen={isTrackPlannerOpen} 
        onClose={() => setIsTrackPlannerOpen(false)} 
        trackId={activeTrack} 
      />

      <TrackPerformancePanel 
        isOpen={isPerformanceModalOpen} 
        onClose={() => setIsPerformanceModalOpen(false)} 
        trackId={activeTrack} 
        folderPath={folderPath}
        onQuickStart={onQuickStart}
      />

      <NotebookPerformancePanel 
        isOpen={isNotebookPerformanceModalOpen} 
        onClose={() => setIsNotebookPerformanceModalOpen(false)} 
        notebookId={folderPath.length > 0 ? folderPath[folderPath.length - 1].id : null} 
        onQuickStart={onQuickStart}
      />

      <SettingsModal
    isOpen={isUserMenuOpen}
    onClose={() => setIsUserMenuOpen(false)}
    theme={theme}
    onSetTheme={(t) => handleSelectSystemTheme(t)}
    systemTheme={systemTheme}
    onSetSystemTheme={handleSelectSystemTheme}
  />

      {mindmapViewerConfig && (
        <div className="fixed inset-0 z-[100]">
          <MindMapViewer 
            config={mindmapViewerConfig} 
            onExit={() => setMindmapViewerConfig(null)} 
            onEdit={(id: string) => { 
               onQuickStart('mindmap_editor', 'file', id);
            }} 
          />
        </div>
      )}

      {noteViewerConfig && (
        <div className="fixed inset-0 z-[100]">
          <NotesViewer 
            config={noteViewerConfig} 
            onExit={() => setNoteViewerConfig(null)} 
            onEdit={(id: string) => { 
               onQuickStart('editor_notes', 'file', id);
            }} 
          />
        </div>
      )}

      {audioReviewConfig && (
        <NobAudioReviewModal
          config={audioReviewConfig}
          theme={theme}
          onExit={() => setAudioReviewConfig(null)}
        />
      )}

      {viewMode === 'map' && !!activeTrack && !isAttentionMode && !isNotebookMode && !isGlobalPerformanceMode && (
        <div className="fixed inset-0 z-[120]">
          <GamifiedTrackMap
            trackId={activeTrack}
            trackName={activeTrackObj?.name}
            theme={theme}
            systemTheme={systemTheme}
            onSelectSystemTheme={handleSelectSystemTheme}
            onExit={() => setViewMode('grid')}
            onQuickStart={onQuickStart}
          />
        </div>
      )}
      
      </div>
  );
}