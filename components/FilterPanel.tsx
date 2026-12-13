'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Target,
  Zap,
  Settings2,
  Play,
  CheckSquare,
  ChevronRight,
  Loader2,
  Shuffle,
  FolderTree,
  Search,
  BookOpen,
  Network,
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface FilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  module: 'questions' | 'flashcards' | 'mindmap' | 'notes';
  activeTrack: string | null;
  onStart: (module: string, folderType: string, folderId: string, itemIds?: string[]) => void;
}

export default function FilterPanel({
  isOpen,
  onClose,
  module,
  activeTrack,
  onStart,
}: FilterPanelProps) {
  // LEITURA DO TEMA
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [isLoading, setIsLoading] = useState(false);

  // Estrutura de Árvore e Mapeamento de Arquivos
  const [tree, setTree] = useState<any[]>([]);
  const [poolMap, setPoolMap] = useState<Record<string, string[]>>({});

  // Estados para Cadernos
  const [sourceTab, setSourceTab] = useState<'track' | 'notebooks'>('track');
  const [notebookTree, setNotebookTree] = useState<any[]>([]);

  // Estados de Interface e Seleção
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [checkedNodes, setCheckedNodes] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');

  // Modos de Distribuição
  const [distMode, setDistMode] = useState<'auto' | 'manual'>('auto');
  const [totalLimit, setTotalLimit] = useState<string>('');
  const [manualQuantities, setManualQuantities] = useState<Record<string, string>>({});

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('reino_theme') as 'dark' | 'light';
      if (savedTheme) setTheme(savedTheme);
    }
  }, [isOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleThemeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ basePolarity?: 'dark' | 'light' }>).detail;
      if (detail?.basePolarity) setTheme(detail.basePolarity);
    };
    window.addEventListener('reino_system_theme_updated', handleThemeEvent);
    return () => window.removeEventListener('reino_system_theme_updated', handleThemeEvent);
  }, []);

  // INTERCEPTA O BOTÃO VOLTAR E PROTEGE O DASHBOARD
  useEffect(() => {
    if (!isOpen) return;

    document.body.classList.add('global-modal-open');

    let nativeListener: any = null;
    const setupNativeBack = async () => {
      try {
        const { App } = await import('@capacitor/app');
        nativeListener = await App.addListener('backButton', () => {
          onClose();
        });
      } catch {}
    };
    setupNativeBack();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.classList.remove('global-modal-open');
      window.removeEventListener('keydown', handleKeyDown);
      if (nativeListener) nativeListener.remove();
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    async function loadFilterData() {
      setIsLoading(true);
      try {
        let qConditions: any[] = [];
        if (module === 'flashcards') qConditions.push(Q.where('type', 'flashcard'));
        else if (module === 'questions')
          qConditions.push(Q.where('type', Q.oneOf(['multiple_choice', 'true_false'])));
        else if (module === 'mindmap') qConditions.push(Q.where('type', 'mindmap'));
        else if (module === 'notes') qConditions.push(Q.where('type', 'note'));

        const [itemsData, tracksData, discData, topData, notebooksData, notebookItemsData] =
          await Promise.all([
            database.get('questions').query(...qConditions).fetch(),
            database.get('tracks').query(Q.sortBy('name', Q.asc)).fetch(),
            database.get('disciplines').query(Q.sortBy('name', Q.asc)).fetch(),
            database.get('topics').query(Q.sortBy('name', Q.asc)).fetch(),
            database.get('notebooks').query(Q.sortBy('name', Q.asc)).fetch(),
            database.get('notebook_items').query().fetch(),
          ]);

        const itemsRes = {
          data: itemsData.map((q: any) => ({
            id: q.id,
            discipline_id: q.disciplineId,
            topic_id: q.topicId,
          })),
        };
        const tracksRes = { data: tracksData.map((t: any) => ({ id: t.id, name: t.name })) };
        const discRes = {
          data: discData.map((d: any) => ({ id: d.id, name: d.name, track_id: d.trackId })),
        };
        const topRes = {
          data: topData.map((t: any) => ({
            id: t.id,
            name: t.name,
            discipline_id: t.disciplineId,
          })),
        };

        const tMap = new Map();
        const dMap = new Map();
        const topMap = new Map();

        tMap.set('geral', {
          id: 'geral',
          name: 'Sem Trilha Específica',
          type: 'track',
          children: [],
          totalItems: 0,
        });
        tracksRes.data?.forEach((t) =>
          tMap.set(t.id, { ...t, type: 'track', children: [], totalItems: 0 })
        );
        discRes.data?.forEach((d) =>
          dMap.set(d.id, { ...d, type: 'discipline', items: [], children: [], totalItems: 0 })
        );
        topRes.data?.forEach((t) =>
          topMap.set(t.id, { ...t, type: 'topic', items: [], children: [], totalItems: 0 })
        );

        itemsRes.data?.forEach((item) => {
          if (item.topic_id && topMap.has(item.topic_id)) {
            topMap.get(item.topic_id).items.push(item.id);
          } else if (item.discipline_id && dMap.has(item.discipline_id)) {
            dMap.get(item.discipline_id).items.push(item.id);
          }
        });

        const tempPoolMap: Record<string, string[]> = {};

        topMap.forEach((top) => {
          if (top.items.length > 0) {
            top.totalItems = top.items.length;
            tempPoolMap[top.id] = [...top.items];
            const d = dMap.get(top.discipline_id);
            if (d) d.children.push(top);
          }
        });

        dMap.forEach((d) => {
          if (d.items.length > 0) {
            const vId = `v_${d.id}`;
            d.children.unshift({
              id: vId,
              name: 'Na Raiz da Pasta',
              type: 'topic',
              items: d.items,
              children: [],
              totalItems: d.items.length,
            });
            tempPoolMap[vId] = [...d.items];
          }

          let allDiscItems: string[] = [];
          d.children.forEach((c: any) => {
            allDiscItems = allDiscItems.concat(tempPoolMap[c.id]);
          });
          d.totalItems = allDiscItems.length;

          if (d.totalItems > 0) {
            tempPoolMap[d.id] = allDiscItems;
            const t = tMap.get(d.track_id) || tMap.get('geral');
            t.children.push(d);
          }
        });

        tMap.forEach((t) => {
          let allTrackItems: string[] = [];
          t.children.forEach((c: any) => {
            allTrackItems = allTrackItems.concat(tempPoolMap[c.id]);
          });
          t.totalItems = allTrackItems.length;
          if (t.totalItems > 0) tempPoolMap[t.id] = allTrackItems;
        });

        const finalTree = Array.from(tMap.values()).filter((t) => t.totalItems > 0);

        // Árvore dos Cadernos
        const validItemIds = new Set(itemsData.map((q: any) => q.id));
        const nbItemsRes = notebookItemsData.filter((ni: any) => validItemIds.has(ni.itemId));

        const nbMap = new Map();
        const subNbMap = new Map();

        const parsedNotebooks = notebooksData.map((n: any) => ({
          id: n.id,
          name: n.name,
          parentId: n.parentId,
        }));

        parsedNotebooks.forEach((n: any) => {
          if (n.parentId)
            subNbMap.set(n.id, {
              ...n,
              type: 'subnotebook',
              items: [],
              children: [],
              totalItems: 0,
            });
          else
            nbMap.set(n.id, { ...n, type: 'notebook', items: [], children: [], totalItems: 0 });
        });

        nbItemsRes.forEach((ni: any) => {
          if (subNbMap.has(ni.notebookId)) subNbMap.get(ni.notebookId).items.push(ni.itemId);
          else if (nbMap.has(ni.notebookId)) nbMap.get(ni.notebookId).items.push(ni.itemId);
        });

        subNbMap.forEach((sub) => {
          if (sub.items.length > 0) {
            sub.totalItems = sub.items.length;
            tempPoolMap[sub.id] = [...sub.items];
            const parent = nbMap.get(sub.parentId);
            if (parent) parent.children.push(sub);
          }
        });

        nbMap.forEach((nb) => {
          if (nb.items.length > 0) {
            const vId = `v_${nb.id}`;
            nb.children.unshift({
              id: vId,
              name: 'Na Raiz do Caderno',
              type: 'subnotebook',
              items: nb.items,
              children: [],
              totalItems: nb.items.length,
            });
            tempPoolMap[vId] = [...nb.items];
          }
          let allNbItems: string[] = [];
          nb.children.forEach((c: any) => {
            allNbItems = allNbItems.concat(tempPoolMap[c.id]);
          });
          nb.totalItems = allNbItems.length;
          if (nb.totalItems > 0) tempPoolMap[nb.id] = allNbItems;
        });

        const finalNotebookTree = Array.from(nbMap.values()).filter((nb) => nb.totalItems > 0);

        const sortAlphanumeric = (a: any, b: any) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

        finalTree.sort(sortAlphanumeric);
        finalTree.forEach((track) => {
          track.children.sort(sortAlphanumeric);
          track.children.forEach((disc: any) => {
            const rootItem = disc.children.find((c: any) => c.id.startsWith('v_'));
            const otherItems = disc.children.filter((c: any) => !c.id.startsWith('v_'));
            otherItems.sort(sortAlphanumeric);
            disc.children = rootItem ? [rootItem, ...otherItems] : otherItems;
          });
        });

        finalNotebookTree.sort(sortAlphanumeric);
        finalNotebookTree.forEach((nb) => {
          const rootItem = nb.children.find((c: any) => c.id.startsWith('v_'));
          const otherItems = nb.children.filter((c: any) => !c.id.startsWith('v_'));
          otherItems.sort(sortAlphanumeric);
          nb.children = rootItem ? [rootItem, ...otherItems] : otherItems;
        });

        setTree(finalTree);
        setNotebookTree(finalNotebookTree);

        if (finalTree.length === 0 && finalNotebookTree.length > 0) {
          setSourceTab('notebooks');
        } else {
          setSourceTab('track');
        }

        setPoolMap(tempPoolMap);
        setCheckedNodes({});
        setExpandedNodes({});
        setManualQuantities({});
        setTotalLimit('');
        setSearchQuery('');
      } catch (err) {
        console.error('Erro na leitura offline do filtro:', err);
      }
      setIsLoading(false);
    }
    loadFilterData();
  }, [isOpen, module]);

  const filteredTree = useMemo(() => {
    if (!searchQuery.trim()) return tree;
    const lowerQuery = searchQuery.toLowerCase();

    return tree
      .map((track) => {
        const filteredDisciplines = track.children
          .map((disc: any) => {
            const filteredTopics = disc.children.filter((topic: any) =>
              topic.name.toLowerCase().includes(lowerQuery)
            );
            const discMatches = disc.name.toLowerCase().includes(lowerQuery);

            if (discMatches) return disc;
            if (filteredTopics.length > 0) return { ...disc, children: filteredTopics };
            return null;
          })
          .filter(Boolean);

        const trackMatches = track.name.toLowerCase().includes(lowerQuery);

        if (trackMatches) return track;
        if (filteredDisciplines.length > 0) return { ...track, children: filteredDisciplines };
        return null;
      })
      .filter(Boolean);
  }, [tree, searchQuery]);

  const filteredNotebookTree = useMemo(() => {
    if (!searchQuery.trim()) return notebookTree;
    const lowerQuery = searchQuery.toLowerCase();

    return notebookTree
      .map((nb) => {
        const filteredSubs = nb.children.filter((sub: any) =>
          sub.name.toLowerCase().includes(lowerQuery)
        );
        const nbMatches = nb.name.toLowerCase().includes(lowerQuery);

        if (nbMatches) return nb;
        if (filteredSubs.length > 0) return { ...nb, children: filteredSubs };
        return null;
      })
      .filter(Boolean);
  }, [notebookTree, searchQuery]);

  if (!isOpen) return null;

  const toggleExpand = (id: string) => {
    setExpandedNodes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleCheck = (id: string) => {
    setCheckedNodes((prev) => {
      const isChecked = !prev[id];
      const newChecked = { ...prev, [id]: isChecked };
      if (!isChecked) {
        setManualQuantities((mq) => {
          const newMq = { ...mq };
          delete newMq[id];
          return newMq;
        });
      }
      return newChecked;
    });
  };

  const shuffleArray = (array: any[]) => {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const calculateFinalItems = () => {
    let finalIds: string[] = [];
    const selectedKeys = Object.keys(checkedNodes).filter((k) => checkedNodes[k]);

    if (distMode === 'manual') {
      selectedKeys.forEach((k) => {
        const pool = poolMap[k];
        if (!pool) return;
        const strQ = manualQuantities[k];
        const q = strQ && parseInt(strQ) > 0 ? Math.min(parseInt(strQ), pool.length) : pool.length;
        finalIds = finalIds.concat(shuffleArray(pool).slice(0, q));
      });
    } else {
      let masterPool = new Set<string>();
      selectedKeys.forEach((k) => {
        if (poolMap[k]) poolMap[k].forEach((id) => masterPool.add(id));
      });
      let poolArr = shuffleArray(Array.from(masterPool));
      const limit = parseInt(totalLimit);
      if (!isNaN(limit) && limit > 0) finalIds = poolArr.slice(0, limit);
      else finalIds = poolArr;
    }
    return finalIds;
  };

  const handleStart = () => {
    const finalIds = calculateFinalItems();
    if (finalIds.length === 0)
      return alert(
        'Nenhuma pasta ou arquivo selecionado! Navegue e marque o que deseja resolver.'
      );

    const targetModule = module;
    onClose();

    setTimeout(() => {
      onStart(targetModule, 'custom_list', finalIds.join(','));
    }, 300);
  };

  const finalCount = calculateFinalItems().length;
  const isSearching = searchQuery.trim().length > 0;

  // ==========================================
  // VARIÁVEIS DE TEMA E COR SEMÂNTICA DO MÓDULO
  // ==========================================
  const isLight = theme === 'light';
  const moduleKind: 'question' | 'flashcard' | 'mindmap' | 'note' =
    module === 'flashcards'
      ? 'flashcard'
      : module === 'mindmap'
      ? 'mindmap'
      : module === 'notes'
      ? 'note'
      : 'question';

  const brandText =
    module === 'flashcards'
      ? isLight
        ? 'text-orange-600'
        : 'text-orange-500'
      : module === 'mindmap'
      ? isLight
        ? 'text-amber-600'
        : 'text-yellow-500'
      : module === 'notes'
      ? isLight
        ? 'text-emerald-600'
        : 'text-emerald-500'
      : isLight
      ? 'text-sky-600'
      : 'text-[#00a8e1]';

  const brandBg =
    module === 'flashcards'
      ? isLight
        ? 'bg-orange-600'
        : 'bg-orange-500'
      : module === 'mindmap'
      ? isLight
        ? 'bg-amber-500'
        : 'bg-yellow-500'
      : module === 'notes'
      ? isLight
        ? 'bg-emerald-600'
        : 'bg-emerald-500'
      : isLight
      ? 'bg-sky-600'
      : 'bg-[#00a8e1]';

  const brandBgHover =
    module === 'flashcards'
      ? isLight
        ? 'hover:bg-orange-700'
        : 'hover:bg-orange-400'
      : module === 'mindmap'
      ? isLight
        ? 'hover:bg-amber-600'
        : 'hover:bg-yellow-400'
      : module === 'notes'
      ? isLight
        ? 'hover:bg-emerald-700'
        : 'hover:bg-emerald-400'
      : isLight
      ? 'hover:bg-sky-700'
      : 'hover:bg-sky-400';

  const brandLightBg =
    module === 'flashcards'
      ? isLight
        ? 'bg-orange-50 text-orange-700'
        : 'bg-orange-500/10 text-orange-500'
      : module === 'mindmap'
      ? isLight
        ? 'bg-amber-50 text-amber-700'
        : 'bg-yellow-500/10 text-yellow-500'
      : module === 'notes'
      ? isLight
        ? 'bg-emerald-50 text-emerald-700'
        : 'bg-emerald-500/10 text-emerald-500'
      : isLight
      ? 'bg-sky-50 text-sky-700'
      : 'bg-[#00a8e1]/10 text-[#00a8e1]';

  const brandBorder =
    module === 'flashcards'
      ? isLight
        ? 'border-orange-600'
        : 'border-orange-500'
      : module === 'mindmap'
      ? isLight
        ? 'border-amber-500'
        : 'border-yellow-500'
      : module === 'notes'
      ? isLight
        ? 'border-emerald-600'
        : 'border-emerald-500'
      : isLight
      ? 'border-sky-600'
      : 'border-[#00a8e1]';

  const brandBorderLight =
    module === 'flashcards'
      ? isLight
        ? 'border-orange-200'
        : 'border-orange-500/30'
      : module === 'mindmap'
      ? isLight
        ? 'border-amber-200'
        : 'border-yellow-500/30'
      : module === 'notes'
      ? isLight
        ? 'border-emerald-200'
        : 'border-emerald-500/30'
      : isLight
      ? 'border-sky-200'
      : 'border-[#00a8e1]/30';

  const brandBorderFocus =
    module === 'flashcards'
      ? 'focus:border-orange-500'
      : module === 'mindmap'
      ? isLight
        ? 'focus:border-amber-500'
        : 'focus:border-yellow-500'
      : module === 'notes'
      ? 'focus:border-emerald-500'
      : isLight
      ? 'focus:border-sky-500'
      : 'focus:border-[#00a8e1]';

  const brandHeaderBg =
    module === 'flashcards'
      ? isLight
        ? 'bg-gradient-to-r from-orange-100/80 to-transparent'
        : 'bg-gradient-to-r from-orange-500/10 to-transparent'
      : module === 'mindmap'
      ? isLight
        ? 'bg-gradient-to-r from-amber-100/80 to-transparent'
        : 'bg-gradient-to-r from-yellow-500/10 to-transparent'
      : module === 'notes'
      ? isLight
        ? 'bg-gradient-to-r from-emerald-100/80 to-transparent'
        : 'bg-gradient-to-r from-emerald-500/10 to-transparent'
      : isLight
      ? 'bg-gradient-to-r from-sky-100/80 to-transparent'
      : 'bg-gradient-to-r from-[#00a8e1]/10 to-transparent';

  const brandHeaderBorder =
    module === 'flashcards'
      ? isLight
        ? 'border-orange-200/60'
        : 'border-borda'
      : module === 'mindmap'
      ? isLight
        ? 'border-amber-200/60'
        : 'border-borda'
      : module === 'notes'
      ? isLight
        ? 'border-emerald-200/60'
        : 'border-borda'
      : isLight
      ? 'border-sky-200/60'
      : 'border-borda';

  const brandIconContainer = isLight
    ? `bg-white border border-borda/50 shadow-sm ${brandText}`
    : brandLightBg;

  return (
    <div className="fixed inset-0 z-[99999] flex justify-start">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .rk-fp-modal input[type="number"]::-webkit-inner-spin-button,
            .rk-fp-modal input[type="number"]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
            .rk-fp-modal input[type="number"] { -moz-appearance: textfield; }
          `,
        }}
      />
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm transition-opacity animate-in fade-in"
        onClick={onClose}
      />

      <div className="rk-modal-shell rk-gm-shell rk-fp-modal w-full max-w-md bg-superficie h-[100dvh] shadow-[10px_0_50px_rgba(0,0,0,0.5)] flex flex-col relative z-10 overflow-hidden animate-in slide-in-from-left duration-300 transition-colors">
        {/* CABEÇALHO */}
        <div
          className={`rk-modal-header rk-gm-header p-5 md:p-6 border-b flex justify-between items-center gap-3 shrink-0 transition-colors ${brandHeaderBg} ${brandHeaderBorder}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              data-kind={moduleKind}
              className={`rk-fp-brand-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${brandIconContainer}`}
            >
              {module === 'flashcards' ? (
                <Zap size={20} />
              ) : module === 'mindmap' ? (
                <Network size={20} />
              ) : module === 'notes' ? (
                <BookOpen size={20} />
              ) : (
                <Target size={20} />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="rk-gm-header-title text-lg font-black text-texto leading-tight truncate transition-colors">
                Filtro Inteligente
              </h2>
              <span className="rk-gm-header-sub text-[11px] text-opaco font-bold uppercase tracking-wider block truncate transition-colors">
                {module === 'flashcards'
                  ? 'Flashcards'
                  : module === 'mindmap'
                  ? 'Mapas Mentais'
                  : module === 'notes'
                  ? 'Notas de Estudo'
                  : 'Questões'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rk-modal-close rk-gm-close w-9 h-9 text-opaco hover:text-texto bg-hover hover:bg-borda rounded-xl flex items-center justify-center shrink-0 transition-all cursor-pointer"
            aria-label="Fechar"
          >
            <X size={19} />
          </button>
        </div>

        {/* CORPO DO FILTRO */}
        <div className="rk-modal-body rk-gm-body rk-gm-scroll flex-1 overflow-y-auto p-5 md:p-6">
          {isLoading ? (
            <div
              className={`flex flex-col items-center justify-center h-40 gap-3 transition-colors ${brandText}`}
            >
              <Loader2 className="animate-spin" size={32} /> Escaneando arquivos...
            </div>
          ) : tree.length === 0 && notebookTree.length === 0 ? (
            <div className="text-center text-opaco py-10 text-sm font-medium transition-colors">
              Nenhum conteúdo encontrado para este módulo.
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {/* MODO DE DISTRIBUIÇÃO */}
              <div>
                <h3 className="rk-st-kicker text-xs font-black text-texto uppercase tracking-wider mb-3 flex items-center gap-2 transition-colors">
                  <Settings2 size={15} className={brandText} /> Quantidade e Distribuição
                </h3>
                <div
                  className={`rk-fp-seg-wrap flex p-1.5 rounded-xl gap-1.5 border transition-colors shadow-sm ${
                    isLight ? 'bg-black/5 border-borda' : 'bg-fundo border-borda'
                  }`}
                >
                  <button
                    type="button"
                    data-active={distMode === 'auto' ? 'true' : 'false'}
                    data-kind={moduleKind}
                    onClick={() => setDistMode('auto')}
                    className={`rk-fp-seg-btn flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      distMode === 'auto'
                        ? `${brandBg} text-white shadow`
                        : `text-opaco hover:text-texto ${isLight ? 'hover:bg-white hover:shadow-sm' : ''}`
                    }`}
                  >
                    Misto / Total Único
                  </button>
                  <button
                    type="button"
                    data-active={distMode === 'manual' ? 'true' : 'false'}
                    data-kind={moduleKind}
                    onClick={() => setDistMode('manual')}
                    className={`rk-fp-seg-btn flex-1 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      distMode === 'manual'
                        ? `${brandBg} text-white shadow`
                        : `text-opaco hover:text-texto ${isLight ? 'hover:bg-white hover:shadow-sm' : ''}`
                    }`}
                  >
                    Manual por Pasta
                  </button>
                </div>
              </div>

              {distMode === 'auto' && (
                <div
                  className={`rk-fp-card p-4 rounded-2xl border animate-in fade-in transition-colors shadow-sm ${
                    isLight ? 'bg-black/5 border-borda' : 'bg-fundo border-borda'
                  }`}
                >
                  <label className="rk-st-kicker text-[11px] font-bold text-opaco uppercase tracking-wider mb-2 block transition-colors">
                    Limite Total da Sessão
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Ex: 20 (Deixe vazio para fazer tudo)"
                    value={totalLimit}
                    onChange={(e) => setTotalLimit(e.target.value)}
                    className={`rk-gm-input w-full border rounded-xl p-3 text-texto focus:outline-none transition-colors text-sm font-semibold shadow-sm ${
                      isLight ? 'bg-white border-borda' : 'bg-transparent border-borda'
                    } ${brandBorderFocus}`}
                  />
                  <p className="text-[11px] text-opaco mt-2 flex items-center gap-1.5 transition-colors">
                    <Shuffle size={12} className="shrink-0" /> Sortearemos os itens dentro das
                    pastas marcadas abaixo.
                  </p>
                </div>
              )}

              {/* ÁRVORE DE NAVEGAÇÃO DE PASTAS E CADERNOS */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h3 className="rk-st-kicker text-xs font-black text-texto uppercase tracking-wider flex items-center gap-2 transition-colors">
                    <FolderTree size={15} className={brandText} /> Diretórios Fontes
                  </h3>

                  {/* TOGGLE TABS (Trilhas vs Cadernos) */}
                  <div
                    className={`rk-fp-seg-wrap flex p-1 rounded-xl gap-1 border shadow-sm transition-colors ${
                      isLight ? 'bg-white border-borda' : 'bg-[#0f171e] border-white/5'
                    }`}
                  >
                    <button
                      type="button"
                      data-active={sourceTab === 'track' ? 'true' : 'false'}
                      data-kind={moduleKind}
                      onClick={() => {
                        setSourceTab('track');
                        setSearchQuery('');
                      }}
                      className={`rk-fp-seg-btn px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer ${
                        sourceTab === 'track'
                          ? `${brandLightBg} shadow-sm`
                          : 'text-opaco hover:text-texto'
                      }`}
                    >
                      Sua Trilha
                    </button>
                    <button
                      type="button"
                      data-active={sourceTab === 'notebooks' ? 'true' : 'false'}
                      data-kind={moduleKind}
                      onClick={() => {
                        setSourceTab('notebooks');
                        setSearchQuery('');
                      }}
                      className={`rk-fp-seg-btn px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-all cursor-pointer ${
                        sourceTab === 'notebooks'
                          ? `${brandLightBg} shadow-sm`
                          : 'text-opaco hover:text-texto'
                      }`}
                    >
                      Cadernos
                    </button>
                  </div>
                </div>

                {/* BARRA DE PESQUISA */}
                <div
                  className={`rk-gm-search-wrap relative mb-4 flex items-center gap-2 border rounded-xl px-3 py-2.5 transition-colors shadow-sm ${
                    isLight ? 'bg-white border-borda' : 'bg-fundo border-borda'
                  }`}
                >
                  <Search size={15} className="text-opaco shrink-0 transition-colors" />
                  <input
                    type="text"
                    placeholder={
                      sourceTab === 'track'
                        ? 'Pesquisar disciplina ou assunto...'
                        : 'Pesquisar caderno ou subpasta...'
                    }
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-transparent text-texto text-xs md:text-sm font-medium focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-opaco hover:text-texto transition-colors cursor-pointer shrink-0"
                      aria-label="Limpar busca"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {sourceTab === 'track'
                  ? filteredTree.length === 0 && (
                      <div className="text-center text-opaco py-6 text-sm transition-colors">
                        Nenhuma pasta encontrada com esse nome.
                      </div>
                    )
                  : filteredNotebookTree.length === 0 && (
                      <div className="text-center text-opaco py-6 text-sm transition-colors">
                        Nenhum caderno encontrado com esse nome.
                      </div>
                    )}

                <div className="flex flex-col gap-3 pb-4">
                  {sourceTab === 'track'
                    ? filteredTree.map((track) => {
                        const isTrackExpanded = expandedNodes[track.id] || isSearching;

                        return (
                          <div key={track.id} className="flex flex-col gap-2">
                            {/* TRILHA */}
                            <button
                              type="button"
                              onClick={() => toggleExpand(track.id)}
                              className={`rk-fp-track-btn flex items-center gap-2 font-black text-xs md:text-sm uppercase tracking-wider transition-colors cursor-pointer text-texto ${
                                isLight ? 'hover:text-sky-600' : 'hover:text-[#00a8e1]'
                              }`}
                            >
                              <ChevronRight
                                size={16}
                                className={`transition-transform shrink-0 ${
                                  isTrackExpanded ? `rotate-90 ${brandText}` : 'text-opaco'
                                }`}
                              />
                              <span className="truncate">{track.name}</span>
                              <span className="rk-fp-count-pill text-opaco text-[11px] font-bold bg-hover px-2 py-0.5 rounded-md shrink-0 transition-colors">
                                {track.totalItems}
                              </span>
                            </button>

                            {/* DISCIPLINAS */}
                            {isTrackExpanded && (
                              <div className="pl-4 md:pl-5 flex flex-col gap-2.5 mt-1 mb-3 animate-in fade-in slide-in-from-top-2">
                                {track.children.map((disc: any) => {
                                  const isDiscChecked = !!checkedNodes[disc.id];
                                  const isDiscExpanded = expandedNodes[disc.id] || isSearching;

                                  return (
                                    <div
                                      key={disc.id}
                                      data-checked={isDiscChecked ? 'true' : 'false'}
                                      data-kind={moduleKind}
                                      className={`rk-fp-node-card border rounded-xl overflow-hidden transition-all shadow-sm ${
                                        isLight ? 'bg-white' : 'bg-fundo'
                                      } ${
                                        isDiscChecked
                                          ? brandBorderLight
                                          : 'border-borda hover:border-borda-forte'
                                      }`}
                                    >
                                      <div
                                        className={`rk-fp-node-head flex justify-between items-center gap-2 p-3 pr-3.5 transition-colors ${
                                          isDiscChecked ? brandLightBg : 'hover:bg-hover'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => toggleExpand(disc.id)}
                                          className="flex items-center gap-2 flex-1 min-w-0 text-sm font-bold text-texto text-left cursor-pointer transition-colors"
                                        >
                                          {disc.children.length > 0 && (
                                            <ChevronRight
                                              size={14}
                                              className={`transition-transform shrink-0 ${
                                                isDiscExpanded ? 'rotate-90' : 'text-opaco'
                                              }`}
                                            />
                                          )}
                                          <span className="truncate">{disc.name}</span>
                                          <span className={`text-xs shrink-0 ${brandText}`}>
                                            ({disc.totalItems})
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          data-checked={isDiscChecked ? 'true' : 'false'}
                                          data-kind={moduleKind}
                                          onClick={() => toggleCheck(disc.id)}
                                          className={`rk-fp-check-btn w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                                            isDiscChecked
                                              ? `${brandBg} ${brandBorder} text-white shadow-sm`
                                              : 'border-borda-forte bg-black/5 text-transparent'
                                          }`}
                                          aria-label={`Selecionar ${disc.name}`}
                                        >
                                          <CheckSquare size={14} className="fill-current" />
                                        </button>
                                      </div>

                                      {/* Qtd Manual para a Disciplina */}
                                      {isDiscChecked && distMode === 'manual' && (
                                        <div
                                          className={`rk-fp-manual-row px-3.5 py-3 border-t flex items-center gap-3 transition-colors ${
                                            isLight
                                              ? 'bg-black/5 border-borda'
                                              : 'bg-black/10 border-borda'
                                          }`}
                                        >
                                          <span
                                            className={`text-xs font-bold shrink-0 ${brandText}`}
                                          >
                                            Quantos usar?
                                          </span>
                                          <input
                                            type="number"
                                            min="1"
                                            max={disc.totalItems}
                                            placeholder={`Máx: ${disc.totalItems}`}
                                            value={manualQuantities[disc.id] || ''}
                                            onChange={(e) =>
                                              setManualQuantities((prev) => ({
                                                ...prev,
                                                [disc.id]: e.target.value,
                                              }))
                                            }
                                            className={`rk-gm-input w-full border rounded-lg p-2 text-texto text-xs font-bold focus:outline-none transition-colors shadow-sm ${
                                              isLight
                                                ? 'bg-white border-borda'
                                                : 'bg-superficie border-borda'
                                            } ${brandBorderFocus}`}
                                          />
                                        </div>
                                      )}

                                      {/* TÓPICOS (Assuntos) */}
                                      {isDiscExpanded && !isDiscChecked && (
                                        <div
                                          className={`rk-fp-leaf-list p-3 border-t flex flex-col gap-2 transition-colors ${
                                            isLight
                                              ? 'bg-fundo/50 border-borda'
                                              : 'bg-black/20 border-borda'
                                          }`}
                                        >
                                          {disc.children.map((topic: any) => {
                                            const isTopicChecked = !!checkedNodes[topic.id];
                                            return (
                                              <div
                                                key={topic.id}
                                                className="flex flex-col border-l-2 border-borda pl-3 py-1"
                                              >
                                                <div className="flex justify-between items-center gap-2">
                                                  <span className="text-xs md:text-sm font-medium text-texto transition-colors leading-snug">
                                                    {topic.name}{' '}
                                                    <span className="text-opaco text-[10px] ml-1 transition-colors">
                                                      ({topic.totalItems} unid.)
                                                    </span>
                                                  </span>
                                                  <button
                                                    type="button"
                                                    data-checked={isTopicChecked ? 'true' : 'false'}
                                                    data-kind={moduleKind}
                                                    onClick={() => toggleCheck(topic.id)}
                                                    className={`rk-fp-check-btn w-4 h-4 rounded-[4px] border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                                                      isTopicChecked
                                                        ? `${brandBg} ${brandBorder} text-white`
                                                        : 'border-borda-forte bg-transparent text-transparent'
                                                    }`}
                                                    aria-label={`Selecionar ${topic.name}`}
                                                  >
                                                    <CheckSquare
                                                      size={12}
                                                      className="fill-current"
                                                    />
                                                  </button>
                                                </div>

                                                {isTopicChecked && distMode === 'manual' && (
                                                  <div className="mt-2 flex items-center gap-2 animate-in fade-in slide-in-from-top-1">
                                                    <span className="text-[10px] text-opaco uppercase font-bold transition-colors">
                                                      Qtd:
                                                    </span>
                                                    <input
                                                      type="number"
                                                      min="1"
                                                      max={topic.totalItems}
                                                      placeholder={`Tudo (${topic.totalItems})`}
                                                      value={manualQuantities[topic.id] || ''}
                                                      onChange={(e) =>
                                                        setManualQuantities((prev) => ({
                                                          ...prev,
                                                          [topic.id]: e.target.value,
                                                        }))
                                                      }
                                                      className={`rk-gm-input w-24 border rounded-lg p-1.5 text-texto text-xs font-bold focus:outline-none transition-colors shadow-sm ${
                                                        isLight
                                                          ? 'bg-white border-borda'
                                                          : 'bg-superficie border-borda'
                                                      } ${brandBorderFocus}`}
                                                    />
                                                  </div>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })
                    : filteredNotebookTree.map((nb) => {
                        const isNbChecked = !!checkedNodes[nb.id];
                        const isNbExpanded = expandedNodes[nb.id] || isSearching;

                        return (
                          <div
                            key={nb.id}
                            data-checked={isNbChecked ? 'true' : 'false'}
                            data-kind={moduleKind}
                            className={`rk-fp-node-card border rounded-xl overflow-hidden transition-all shadow-sm ${
                              isLight ? 'bg-white' : 'bg-fundo'
                            } ${
                              isNbChecked
                                ? brandBorderLight
                                : 'border-borda hover:border-borda-forte'
                            }`}
                          >
                            <div
                              className={`rk-fp-node-head flex justify-between items-center gap-2 p-3 pr-3.5 transition-colors ${
                                isNbChecked ? brandLightBg : 'hover:bg-hover'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleExpand(nb.id)}
                                className="flex items-center gap-2 flex-1 min-w-0 text-sm font-bold text-texto text-left cursor-pointer transition-colors"
                              >
                                {nb.children.length > 0 && (
                                  <ChevronRight
                                    size={14}
                                    className={`transition-transform shrink-0 ${
                                      isNbExpanded ? 'rotate-90' : 'text-opaco'
                                    }`}
                                  />
                                )}
                                <span className="truncate">{nb.name}</span>
                                <span className={`text-xs shrink-0 ${brandText}`}>
                                  ({nb.totalItems})
                                </span>
                              </button>
                              <button
                                type="button"
                                data-checked={isNbChecked ? 'true' : 'false'}
                                data-kind={moduleKind}
                                onClick={() => toggleCheck(nb.id)}
                                className={`rk-fp-check-btn w-5 h-5 rounded-md border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                                  isNbChecked
                                    ? `${brandBg} ${brandBorder} text-white shadow-sm`
                                    : 'border-borda-forte bg-black/5 text-transparent'
                                }`}
                                aria-label={`Selecionar ${nb.name}`}
                              >
                                <CheckSquare size={14} className="fill-current" />
                              </button>
                            </div>

                            {isNbChecked && distMode === 'manual' && (
                              <div
                                className={`rk-fp-manual-row px-3.5 py-3 border-t flex items-center gap-3 transition-colors ${
                                  isLight ? 'bg-black/5 border-borda' : 'bg-black/10 border-borda'
                                }`}
                              >
                                <span className={`text-xs font-bold shrink-0 ${brandText}`}>
                                  Quantos usar?
                                </span>
                                <input
                                  type="number"
                                  min="1"
                                  max={nb.totalItems}
                                  placeholder={`Máx: ${nb.totalItems}`}
                                  value={manualQuantities[nb.id] || ''}
                                  onChange={(e) =>
                                    setManualQuantities((prev) => ({
                                      ...prev,
                                      [nb.id]: e.target.value,
                                    }))
                                  }
                                  className={`rk-gm-input w-full border rounded-lg p-2 text-texto text-xs font-bold focus:outline-none transition-colors shadow-sm ${
                                    isLight
                                      ? 'bg-white border-borda'
                                      : 'bg-superficie border-borda'
                                  } ${brandBorderFocus}`}
                                />
                              </div>
                            )}

                            {isNbExpanded && !isNbChecked && (
                              <div
                                className={`rk-fp-leaf-list p-3 border-t flex flex-col gap-2 transition-colors ${
                                  isLight
                                    ? 'bg-fundo/50 border-borda'
                                    : 'bg-black/20 border-borda'
                                }`}
                              >
                                {nb.children.map((sub: any) => {
                                  const isSubChecked = !!checkedNodes[sub.id];
                                  return (
                                    <div
                                      key={sub.id}
                                      className="flex flex-col border-l-2 border-borda pl-3 py-1"
                                    >
                                      <div className="flex justify-between items-center gap-2">
                                        <span className="text-xs md:text-sm font-medium text-texto transition-colors leading-snug">
                                          {sub.name}{' '}
                                          <span className="text-opaco text-[10px] ml-1 transition-colors">
                                            ({sub.totalItems} unid.)
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          data-checked={isSubChecked ? 'true' : 'false'}
                                          data-kind={moduleKind}
                                          onClick={() => toggleCheck(sub.id)}
                                          className={`rk-fp-check-btn w-4 h-4 rounded-[4px] border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                                            isSubChecked
                                              ? `${brandBg} ${brandBorder} text-white`
                                              : 'border-borda-forte bg-transparent text-transparent'
                                          }`}
                                          aria-label={`Selecionar ${sub.name}`}
                                        >
                                          <CheckSquare size={12} className="fill-current" />
                                        </button>
                                      </div>

                                      {isSubChecked && distMode === 'manual' && (
                                        <div className="mt-2 flex items-center gap-2 animate-in fade-in slide-in-from-top-1">
                                          <span className="text-[10px] text-opaco uppercase font-bold transition-colors">
                                            Qtd:
                                          </span>
                                          <input
                                            type="number"
                                            min="1"
                                            max={sub.totalItems}
                                            placeholder={`Tudo (${sub.totalItems})`}
                                            value={manualQuantities[sub.id] || ''}
                                            onChange={(e) =>
                                              setManualQuantities((prev) => ({
                                                ...prev,
                                                [sub.id]: e.target.value,
                                              }))
                                            }
                                            className={`rk-gm-input w-24 border rounded-lg p-1.5 text-texto text-xs font-bold focus:outline-none transition-colors shadow-sm ${
                                              isLight
                                                ? 'bg-white border-borda'
                                                : 'bg-superficie border-borda'
                                            } ${brandBorderFocus}`}
                                          />
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RODAPÉ E BOTÃO DE START */}
        <div className="rk-modal-footer rk-gm-footer p-5 pb-7 md:p-6 border-t border-borda bg-fundo shrink-0 transition-colors">
          <button
            type="button"
            data-kind={moduleKind}
            onClick={handleStart}
            disabled={isLoading}
            className={`rk-fp-start-btn rk-btn-primary w-full py-3.5 md:py-4 rounded-xl text-sm font-black flex justify-center items-center gap-2 transition-all shadow-md text-white disabled:opacity-50 cursor-pointer ${brandBg} ${brandBgHover}`}
          >
            <Play size={18} className="fill-current" />
            {module === 'notes' || module === 'mindmap' ? 'ABRIR SELEÇÃO' : 'INICIAR RESOLUÇÃO'}
            <span className="rk-fp-start-badge bg-white/20 px-2 py-0.5 rounded-md text-xs ml-1 tabular-nums">
              {finalCount} selecionados
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}