'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  BarChart3,
  Filter,
  Search,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  Target,
  CheckCircle2,
  XCircle,
  TrendingUp,
  Crown,
  Folder,
  FolderOpen,
  Play,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  ArrowUpDown,
  ArrowLeft,
} from 'lucide-react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../database';

interface HomePerformanceDashboardProps {
  theme: 'dark' | 'light';
  tracks: { id: string; name: string }[];
  pinnedTrackId: string | null;
  refreshTrigger?: number;
  onBack?: () => void;
  onOpenModule: (module: string, context?: any) => void;
  onQuickStart: (module: string, folderType: string, folderId: string) => void;
}

type PeriodKey = 'today' | '7d' | '30d' | 'all';
type QuestionTypeFilter = 'all' | 'multiple_choice' | 'true_false';
type BreakdownSort = 'volume' | 'weakest' | 'az';
type MobileFilterTab = 'tracks' | 'disciplines' | 'topics';

interface RawTrack {
  id: string;
  name: string;
}

interface RawDiscipline {
  id: string;
  name: string;
  trackId: string | null;
}

interface RawTopic {
  id: string;
  name: string;
  disciplineId: string | null;
  parentId: string | null;
}

interface EnrichedAttempt {
  id: string;
  itemId: string | null;
  isCorrect: boolean;
  timestamp: number;
  trackId: string | null;
  disciplineId: string | null;
  topicId: string | null;
  ancestorTopicIds: string[];
  questionType: 'multiple_choice' | 'true_false';
}

interface ChartBucket {
  key: string;
  label: string;
  fullLabel: string;
  total: number;
  correct: number;
  wrong: number;
}

interface TopicMetric {
  id: string;
  name: string;
  total: number;
  correct: number;
  wrong: number;
  rate: number;
}

interface DisciplineMetric {
  id: string;
  name: string;
  trackName: string;
  total: number;
  correct: number;
  wrong: number;
  rate: number;
  topics: TopicMetric[];
}

const toTimestamp = (val: any): number => {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
};

const getLocalDayKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const buildSmoothAreaPaths = (
  points: { x: number; y: number }[],
  baselineY: number,
  minY: number
) => {
  if (points.length === 0) return { line: '', area: '' };
  if (points.length === 1) {
    const p = points[0];
    return {
      line: `M ${p.x} ${p.y}`,
      area: `M ${p.x} ${baselineY} L ${p.x} ${p.y} L ${p.x} ${baselineY} Z`,
    };
  }

  let line = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.max(minY, Math.min(baselineY, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.max(minY, Math.min(baselineY, p2.y - (p3.y - p1.y) / 6));

    line += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }

  const last = points[points.length - 1];
  const first = points[0];
  const area = `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
  return { line, area };
};

export default function HomePerformanceDashboard({
  theme,
  tracks: externalTracks,
  pinnedTrackId,
  refreshTrigger = 0,
  onBack,
  onOpenModule,
  onQuickStart,
}: HomePerformanceDashboardProps) {
  const isLight = theme === 'light';

  // === DADOS BRUTOS DO BANCO LOCAL ===
  const [isLoading, setIsLoading] = useState(true);
  const [allTracks, setAllTracks] = useState<RawTrack[]>([]);
  const [allDisciplines, setAllDisciplines] = useState<RawDiscipline[]>([]);
  const [allTopics, setAllTopics] = useState<RawTopic[]>([]);
  const [allAttempts, setAllAttempts] = useState<EnrichedAttempt[]>([]);

  // === CONTROLES DE FILTRO ===
  const [period, setPeriod] = useState<PeriodKey>('today');
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [selectedDisciplineIds, setSelectedDisciplineIds] = useState<string[]>([]);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [questionTypeFilter, setQuestionTypeFilter] = useState<QuestionTypeFilter>('all');
  const [hasUserTouchedTrackFilter, setHasUserTouchedTrackFilter] = useState(false);

  // === UI DO PAINEL DE FILTROS & DETALHAMENTO ===
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [mobileFilterTab, setMobileFilterTab] = useState<MobileFilterTab>('tracks');
  const [discSearch, setDiscSearch] = useState('');
  const [topicSearch, setTopicSearch] = useState('');
  const [selectedBucketIdx, setSelectedBucketIdx] = useState<number | null>(null);
  const [breakdownSort, setBreakdownSort] = useState<BreakdownSort>('volume');
  const [expandedDisciplines, setExpandedDisciplines] = useState<Record<string, boolean>>({});
  const [isLaunchingPlay, setIsLaunchingPlay] = useState<string | null>(null);

  const hourlyScrollRef = useRef<HTMLDivElement>(null);

  // Trilha padrão (fixada ou 1ª da lista)
  const primaryTrackId = useMemo(() => {
    const source = externalTracks.length > 0 ? externalTracks : allTracks;
    if (source.length === 0) return null;
    if (pinnedTrackId && source.some((t) => t.id === pinnedTrackId)) return pinnedTrackId;
    return source[0].id;
  }, [externalTracks, allTracks, pinnedTrackId]);

  const primaryTrackName = useMemo(() => {
    const source = externalTracks.length > 0 ? externalTracks : allTracks;
    return source.find((t) => t.id === primaryTrackId)?.name || 'Trilha Principal';
  }, [externalTracks, allTracks, primaryTrackId]);

  // Define a trilha padrão automaticamente na carga inicial ou ao trocar trilha fixada (se usuário não filtrou manualmente)
  useEffect(() => {
    if (!hasUserTouchedTrackFilter && primaryTrackId) {
      setSelectedTrackIds([primaryTrackId]);
    }
  }, [primaryTrackId, hasUserTouchedTrackFilter]);

  // === CARREGAMENTO OTIMIZADO DO WATERMELONDB ===
  useEffect(() => {
    let isCancelled = false;

    async function loadPerformanceData() {
      setIsLoading(true);
      try {
        const [tracksRecs, discRecs, topicRecs, attemptRecs] = await Promise.all([
          database.get('tracks').query(Q.sortBy('created_at', Q.asc)).fetch(),
          database.get('disciplines').query().fetch(),
          database.get('topics').query().fetch(),
          database.get('question_attempts').query().fetch(),
        ]);

        const mappedTracks: RawTrack[] = tracksRecs.map((t: any) => ({
          id: t.id,
          name: t.name || t._raw?.name || 'Trilha',
        }));

        const mappedDiscs: RawDiscipline[] = discRecs
          .map((d: any) => ({
            id: d.id,
            name: d.name || d._raw?.name || 'Disciplina',
            trackId: d.trackId || d._raw?.track_id || null,
          }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

        const mappedTopics: RawTopic[] = topicRecs
          .map((tp: any) => ({
            id: tp.id,
            name: tp.name || tp._raw?.name || 'Assunto',
            disciplineId: tp.disciplineId || tp._raw?.discipline_id || null,
            parentId: tp.parentId || tp._raw?.parent_id || null,
          }))
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

        // Busca apenas as questões vinculadas às tentativas (em lotes de 400 para respeitar o limite do SQLite Android)
        const attemptItemIds = Array.from(
          new Set(
            attemptRecs
              .map((a: any) => a.itemId || a._raw?.item_id || a.questionId || a._raw?.question_id)
              .filter(Boolean) as string[]
          )
        );

        const questionMap = new Map<
          string,
          { disciplineId: string | null; topicId: string | null; trackId: string | null; type: string }
        >();

        for (let i = 0; i < attemptItemIds.length; i += 400) {
          const chunk = attemptItemIds.slice(i, i + 400);
          const qChunk = await database.get('questions').query(Q.where('id', Q.oneOf(chunk))).fetch();
          for (const q of qChunk as any[]) {
            questionMap.set(q.id, {
              disciplineId: q.disciplineId || q._raw?.discipline_id || null,
              topicId: q.topicId || q._raw?.topic_id || null,
              trackId: q.trackId || q._raw?.track_id || null,
              type: q.type || q._raw?.type || 'multiple_choice',
            });
          }
        }

        const discMap = new Map<string, RawDiscipline>(mappedDiscs.map((d) => [d.id, d]));
        const topicMap = new Map<string, RawTopic>(mappedTopics.map((t) => [t.id, t]));

        const getAncestorIds = (topicId: string | null): string[] => {
          const ancestors: string[] = [];
          let currId = topicId;
          const visited = new Set<string>();
          while (currId && !visited.has(currId)) {
            visited.add(currId);
            ancestors.push(currId);
            const node = topicMap.get(currId);
            currId = node?.parentId || null;
          }
          return ancestors;
        };

        const enriched: EnrichedAttempt[] = attemptRecs.map((a: any) => {
          const raw = a._raw || {};
          const itemId = a.itemId || raw.item_id || a.questionId || raw.question_id || null;
          const q = itemId ? questionMap.get(itemId) : null;

          const topicId = q?.topicId || raw.topic_id || a.topicId || null;
          const topicObj = topicId ? topicMap.get(topicId) : null;
          const disciplineId =
            q?.disciplineId || topicObj?.disciplineId || raw.discipline_id || a.disciplineId || null;
          const discObj = disciplineId ? discMap.get(disciplineId) : null;
          const trackId = discObj?.trackId || q?.trackId || raw.track_id || a.trackId || null;

          const rawCorrect =
            typeof a.isCorrect === 'boolean'
              ? a.isCorrect
              : typeof raw.is_correct === 'boolean'
              ? raw.is_correct
              : raw.is_correct === 1 || raw.is_correct === 'true';

          const ts = toTimestamp(raw.created_at || a.createdAt || raw.updated_at || a.updatedAt);

          return {
            id: a.id,
            itemId,
            isCorrect: Boolean(rawCorrect),
            timestamp: ts,
            trackId,
            disciplineId,
            topicId,
            ancestorTopicIds: getAncestorIds(topicId),
            questionType: q?.type === 'true_false' ? 'true_false' : 'multiple_choice',
          };
        });

        if (!isCancelled) {
          setAllTracks(mappedTracks);
          setAllDisciplines(mappedDiscs);
          setAllTopics(mappedTopics);
          setAllAttempts(enriched);
        }
      } catch (err) {
        console.error('Erro ao carregar painel de desempenho:', err);
      } finally {
        if (!isCancelled) setIsLoading(false);
      }
    }

    loadPerformanceData();
    return () => {
      isCancelled = true;
    };
  }, [refreshTrigger]);

  // Ordenação das trilhas respeitando a fixada em 1º
  const orderedTracks = useMemo(() => {
    const base = externalTracks.length > 0 ? externalTracks : allTracks;
    return [...base].sort((a, b) => {
      if (a.id === pinnedTrackId) return -1;
      if (b.id === pinnedTrackId) return 1;
      return 0;
    });
  }, [externalTracks, allTracks, pinnedTrackId]);

  // === LISTAS DISPONÍVEIS EM CASCATA PARA O PAINEL DE FILTROS ===
  const availableDisciplines = useMemo(() => {
    const byTrack =
      selectedTrackIds.length === 0
        ? allDisciplines
        : allDisciplines.filter((d) => d.trackId && selectedTrackIds.includes(d.trackId));

    if (!discSearch.trim()) return byTrack;
    const q = discSearch.toLowerCase();
    return byTrack.filter((d) => d.name.toLowerCase().includes(q));
  }, [allDisciplines, selectedTrackIds, discSearch]);

  const availableTopics = useMemo(() => {
    const validDiscIds = new Set(
      selectedDisciplineIds.length > 0
        ? selectedDisciplineIds
        : selectedTrackIds.length > 0
        ? allDisciplines
            .filter((d) => d.trackId && selectedTrackIds.includes(d.trackId))
            .map((d) => d.id)
        : allDisciplines.map((d) => d.id)
    );

    const byDisc = allTopics.filter((tp) => tp.disciplineId && validDiscIds.has(tp.disciplineId));
    if (!topicSearch.trim()) return byDisc;
    const q = topicSearch.toLowerCase();
    return byDisc.filter((tp) => tp.name.toLowerCase().includes(q));
  }, [allTopics, allDisciplines, selectedTrackIds, selectedDisciplineIds, topicSearch]);

  const discMap = useMemo(() => new Map(allDisciplines.map((d) => [d.id, d])), [allDisciplines]);
  const trackMap = useMemo(() => new Map(orderedTracks.map((t) => [t.id, t])), [orderedTracks]);
  const topicMap = useMemo(() => new Map(allTopics.map((t) => [t.id, t])), [allTopics]);

  // === HANDLERS DE FILTRO ===
  const toggleTrackFilter = (id: string) => {
    setHasUserTouchedTrackFilter(true);
    setSelectedTrackIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      // Limpa disciplinas e tópicos que não pertencem mais às trilhas selecionadas
      if (next.length > 0) {
        const validDiscs = new Set(
          allDisciplines.filter((d) => d.trackId && next.includes(d.trackId)).map((d) => d.id)
        );
        setSelectedDisciplineIds((prevD) => prevD.filter((dId) => validDiscs.has(dId)));
        setSelectedTopicIds((prevT) =>
          prevT.filter((tId) => {
            const tp = topicMap.get(tId);
            return tp?.disciplineId && validDiscs.has(tp.disciplineId);
          })
        );
      }
      return next;
    });
  };

  const toggleDisciplineFilter = (id: string) => {
    setSelectedDisciplineIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (next.length > 0) {
        setSelectedTopicIds((prevT) =>
          prevT.filter((tId) => {
            const tp = topicMap.get(tId);
            return tp?.disciplineId && next.includes(tp.disciplineId);
          })
        );
      }
      return next;
    });
  };

  const toggleTopicFilter = (id: string) => {
    setSelectedTopicIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSelectAllTracksScope = () => {
    setHasUserTouchedTrackFilter(true);
    setSelectedTrackIds([]);
    setSelectedDisciplineIds([]);
    setSelectedTopicIds([]);
  };

  const handleSelectPrimaryTrackScope = () => {
    setHasUserTouchedTrackFilter(true);
    if (primaryTrackId) {
      setSelectedTrackIds([primaryTrackId]);
      setSelectedDisciplineIds([]);
      setSelectedTopicIds([]);
    }
  };

  const handleResetFilters = () => {
    setHasUserTouchedTrackFilter(true);
    setSelectedTrackIds(primaryTrackId ? [primaryTrackId] : []);
    setSelectedDisciplineIds([]);
    setSelectedTopicIds([]);
    setQuestionTypeFilter('all');
    setDiscSearch('');
    setTopicSearch('');
  };

  // === FILTRAGEM DAS TENTATIVAS POR PERÍODO + ESCOPO ===
  const filteredAttempts = useMemo(() => {
    const now = new Date();
    let minTimestamp = 0;

    if (period === 'today') {
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      minTimestamp = startToday.getTime();
    } else if (period === '7d') {
      const start7d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      minTimestamp = start7d.getTime();
    } else if (period === '30d') {
      const start30d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
      minTimestamp = start30d.getTime();
    }

    return allAttempts.filter((a) => {
      if (minTimestamp > 0 && a.timestamp < minTimestamp) return false;

      if (selectedTrackIds.length > 0) {
        if (!a.trackId || !selectedTrackIds.includes(a.trackId)) return false;
      }

      if (selectedDisciplineIds.length > 0) {
        if (!a.disciplineId || !selectedDisciplineIds.includes(a.disciplineId)) return false;
      }

      if (selectedTopicIds.length > 0) {
        const matchesTopic = a.ancestorTopicIds.some((ancId) => selectedTopicIds.includes(ancId));
        if (!matchesTopic) return false;
      }

      if (questionTypeFilter !== 'all' && a.questionType !== questionTypeFilter) {
        return false;
      }

      return true;
    });
  }, [allAttempts, period, selectedTrackIds, selectedDisciplineIds, selectedTopicIds, questionTypeFilter]);

  // === MÉTRICAS GERAIS ===
  const stats = useMemo(() => {
    const total = filteredAttempts.length;
    const correct = filteredAttempts.filter((a) => a.isCorrect).length;
    const wrong = total - correct;
    const rate = total > 0 ? Math.round((correct / total) * 100) : 0;
    return { total, correct, wrong, rate };
  }, [filteredAttempts]);

  // === BUCKETS DO GRÁFICO DE EVOLUÇÃO ===
  const chartBuckets = useMemo<ChartBucket[]>(() => {
    const now = new Date();

    if (period === 'today') {
      const hours: ChartBucket[] = Array.from({ length: 24 }, (_, h) => {
        const hh = String(h).padStart(2, '0');
        return {
          key: hh,
          label: `${hh}h`,
          fullLabel: `Hoje · ${hh}:00 às ${hh}:59`,
          total: 0,
          correct: 0,
          wrong: 0,
        };
      });

      for (const a of filteredAttempts) {
        const h = new Date(a.timestamp).getHours();
        if (hours[h]) {
          hours[h].total++;
          if (a.isCorrect) hours[h].correct++;
          else hours[h].wrong++;
        }
      }
      return hours;
    }

    if (period === '7d' || period === '30d') {
      const daysCount = period === '7d' ? 7 : 30;
      const map = new Map<string, ChartBucket>();
      const list: ChartBucket[] = [];

      for (let i = daysCount - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = getLocalDayKey(d);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const weekday = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
        const bucket: ChartBucket = {
          key,
          label: period === '7d' ? `${dd}/${mm}` : dd,
          fullLabel: `${weekday}, ${dd}/${mm}/${d.getFullYear()}`,
          total: 0,
          correct: 0,
          wrong: 0,
        };
        map.set(key, bucket);
        list.push(bucket);
      }

      for (const a of filteredAttempts) {
        const key = getLocalDayKey(new Date(a.timestamp));
        const b = map.get(key);
        if (b) {
          b.total++;
          if (a.isCorrect) b.correct++;
          else b.wrong++;
        }
      }
      return list;
    }

    // Período: SEMPRE
    const validAttempts = filteredAttempts.filter((a) => a.timestamp > 0);
    if (validAttempts.length === 0) {
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        return {
          key: getLocalDayKey(d),
          label: `${dd}/${mm}`,
          fullLabel: `${dd}/${mm}/${d.getFullYear()}`,
          total: 0,
          correct: 0,
          wrong: 0,
        };
      });
    }

    const timestamps = validAttempts.map((a) => a.timestamp);
    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps, now.getTime());
    const spanDays = Math.max(1, Math.ceil((maxTs - minTs) / (1000 * 60 * 60 * 24)));

    if (spanDays <= 31) {
      const start = new Date(minTs);
      const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const map = new Map<string, ChartBucket>();
      const list: ChartBucket[] = [];

      const cursor = new Date(startDay);
      while (cursor <= endDay) {
        const key = getLocalDayKey(cursor);
        const dd = String(cursor.getDate()).padStart(2, '0');
        const mm = String(cursor.getMonth() + 1).padStart(2, '0');
        const bucket: ChartBucket = {
          key,
          label: `${dd}/${mm}`,
          fullLabel: `${dd}/${mm}/${cursor.getFullYear()}`,
          total: 0,
          correct: 0,
          wrong: 0,
        };
        map.set(key, bucket);
        list.push(bucket);
        cursor.setDate(cursor.getDate() + 1);
      }

      for (const a of validAttempts) {
        const b = map.get(getLocalDayKey(new Date(a.timestamp)));
        if (b) {
          b.total++;
          if (a.isCorrect) b.correct++;
          else b.wrong++;
        }
      }
      return list;
    }

    // Agrupamento mensal para históricos longos
    const start = new Date(minTs);
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    const endMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const map = new Map<string, ChartBucket>();
    const list: ChartBucket[] = [];

    while (cursor <= endMonth) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
      const shortMonth = cursor.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
      const fullMonth = cursor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      const bucket: ChartBucket = {
        key,
        label: `${shortMonth}/${String(cursor.getFullYear()).slice(-2)}`,
        fullLabel: fullMonth.charAt(0).toUpperCase() + fullMonth.slice(1),
        total: 0,
        correct: 0,
        wrong: 0,
      };
      map.set(key, bucket);
      list.push(bucket);
      cursor.setMonth(cursor.getMonth() + 1);
    }

    for (const a of validAttempts) {
      const d = new Date(a.timestamp);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const b = map.get(key);
      if (b) {
        b.total++;
        if (a.isCorrect) b.correct++;
        else b.wrong++;
      }
    }
    return list;
  }, [filteredAttempts, period]);

  // Seleciona automaticamente o ponto mais relevante do gráfico ao mudar de período/filtros
  useEffect(() => {
    if (chartBuckets.length === 0) {
      setSelectedBucketIdx(null);
      return;
    }

    let lastActiveIdx = -1;
    for (let i = chartBuckets.length - 1; i >= 0; i--) {
      if (chartBuckets[i].total > 0) {
        lastActiveIdx = i;
        break;
      }
    }

    if (lastActiveIdx !== -1) {
      setSelectedBucketIdx(lastActiveIdx);
    } else if (period === 'today') {
      setSelectedBucketIdx(new Date().getHours());
    } else {
      setSelectedBucketIdx(chartBuckets.length - 1);
    }
  }, [chartBuckets, period]);

  // Centraliza o scroll das horas no período "Hoje"
  useEffect(() => {
    if (period !== 'today' || selectedBucketIdx === null || !hourlyScrollRef.current) return;
    const container = hourlyScrollRef.current;
    const btn = container.children[selectedBucketIdx] as HTMLElement | undefined;
    if (btn) {
      const targetLeft = btn.offsetLeft - container.clientWidth / 2 + btn.clientWidth / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }, [period, selectedBucketIdx]);

  // === DESEMPENHO POR DISCIPLINA E TÓPICOS ===
  const disciplineBreakdown = useMemo<DisciplineMetric[]>(() => {
    const byDisc = new Map<
      string,
      {
        id: string;
        name: string;
        trackName: string;
        total: number;
        correct: number;
        wrong: number;
        topicsMap: Map<string, { id: string; name: string; total: number; correct: number; wrong: number }>;
      }
    >();

    for (const a of filteredAttempts) {
      const dId = a.disciplineId || 'unassigned';
      const discObj = a.disciplineId ? discMap.get(a.disciplineId) : null;
      const trObj = a.trackId ? trackMap.get(a.trackId) : null;

      if (!byDisc.has(dId)) {
        byDisc.set(dId, {
          id: dId,
          name: discObj?.name || 'Sem Disciplina',
          trackName: trObj?.name || 'Geral',
          total: 0,
          correct: 0,
          wrong: 0,
          topicsMap: new Map(),
        });
      }

      const entry = byDisc.get(dId)!;
      entry.total++;
      if (a.isCorrect) entry.correct++;
      else entry.wrong++;

      const tId = a.topicId || 'direct';
      const topicObj = a.topicId ? topicMap.get(a.topicId) : null;
      if (!entry.topicsMap.has(tId)) {
        entry.topicsMap.set(tId, {
          id: tId,
          name: topicObj?.name || 'Questões Gerais da Disciplina',
          total: 0,
          correct: 0,
          wrong: 0,
        });
      }
      const tEntry = entry.topicsMap.get(tId)!;
      tEntry.total++;
      if (a.isCorrect) tEntry.correct++;
      else tEntry.wrong++;
    }

    const list: DisciplineMetric[] = Array.from(byDisc.values()).map((d) => ({
      id: d.id,
      name: d.name,
      trackName: d.trackName,
      total: d.total,
      correct: d.correct,
      wrong: d.wrong,
      rate: d.total > 0 ? Math.round((d.correct / d.total) * 100) : 0,
      topics: Array.from(d.topicsMap.values())
        .map((t) => ({
          ...t,
          rate: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
        }))
        .sort((a, b) => (breakdownSort === 'weakest' ? a.rate - b.rate : b.total - a.total)),
    }));

    if (breakdownSort === 'weakest') {
      list.sort((a, b) => a.rate - b.rate || b.total - a.total);
    } else if (breakdownSort === 'az') {
      list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    } else {
      list.sort((a, b) => b.total - a.total || b.rate - a.rate);
    }

    return list;
  }, [filteredAttempts, discMap, trackMap, topicMap, breakdownSort]);

  // === PLAY RÁPIDO NA DISCIPLINA OU TÓPICO ===
  const handleQuickPracticeFolder = async (e: React.MouseEvent, type: 'discipline' | 'topic', id: string) => {
    e.stopPropagation();
    if (id === 'unassigned' || id === 'direct') {
      onOpenModule('questions');
      return;
    }
    setIsLaunchingPlay(id);
    try {
      let questions: any[] = [];
      if (type === 'discipline') {
        questions = await database
          .get('questions')
          .query(Q.where('discipline_id', id), Q.where('type', Q.notIn(['flashcard', 'mindmap', 'note'])))
          .fetch();
      } else {
        // Inclui subtópicos descendentes
        const getDesc = (pid: string): string[] => {
          const children = allTopics.filter((t) => t.parentId === pid).map((t) => t.id);
          return children.reduce<string[]>((acc, cid) => [...acc, cid, ...getDesc(cid)], []);
        };
        const idsToScan = [id, ...getDesc(id)];
        questions = await database
          .get('questions')
          .query(Q.where('topic_id', Q.oneOf(idsToScan)), Q.where('type', Q.notIn(['flashcard', 'mindmap', 'note'])))
          .fetch();
      }

      if (questions.length === 0) {
        alert('Nenhuma questão encontrada nesta pasta.');
      } else {
        onQuickStart('questions', 'custom_list', questions.map((q) => q.id).join(','));
      }
    } catch (err) {
      console.error('Erro ao abrir questões:', err);
    } finally {
      setIsLaunchingPlay(null);
    }
  };

  // === CONTAGEM DE FILTROS ATIVOS ===
  const activeFilterCount =
    selectedTrackIds.length +
    selectedDisciplineIds.length +
    selectedTopicIds.length +
    (questionTypeFilter !== 'all' ? 1 : 0);

  const isPrimaryOnlyScope =
    primaryTrackId !== null &&
    selectedTrackIds.length === 1 &&
    selectedTrackIds[0] === primaryTrackId &&
    selectedDisciplineIds.length === 0 &&
    selectedTopicIds.length === 0;

  const isAllTracksScope =
    selectedTrackIds.length === 0 &&
    selectedDisciplineIds.length === 0 &&
    selectedTopicIds.length === 0;

  const activeBucket =
    selectedBucketIdx !== null && chartBuckets[selectedBucketIdx]
      ? chartBuckets[selectedBucketIdx]
      : null;

  const activeBucketRate =
    activeBucket && activeBucket.total > 0
      ? Math.round((activeBucket.correct / activeBucket.total) * 100)
      : 0;

  // === MÉTRICAS DE CORES SEMÂNTICAS ===
  const getRateColorClass = (rate: number, total: number) => {
    if (total === 0) return 'text-opaco';
    if (rate >= 80) return isLight ? 'text-emerald-600' : 'text-emerald-400';
    if (rate >= 60) return isLight ? 'text-sky-600' : 'text-[#00a8e1]';
    return isLight ? 'text-rose-600' : 'text-rose-400';
  };

  // === GEOMETRIA DO DONUT SVG ===
  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const correctArcLen = stats.total > 0 ? (stats.correct / stats.total) * donutCircumference : 0;
  const wrongArcLen = stats.total > 0 ? (stats.wrong / stats.total) * donutCircumference : 0;

  // === GEOMETRIA DO GRÁFICO DE ÁREA SVG (7d / 30d / all) ===
  const svgW = 640;
  const svgH = 210;
  const padL = 32;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const baselineY = padT + plotH;

  const maxBucketVal = Math.max(
    1,
    ...chartBuckets.map((b) => Math.max(b.correct, b.wrong, b.total))
  );
  const maxCurveVal = Math.max(
    1,
    ...chartBuckets.map((b) => Math.max(b.correct, b.wrong))
  );
  const yCeiling = Math.ceil(maxCurveVal * 1.15);

  const areaChartCoords = useMemo(() => {
    const count = chartBuckets.length;
    if (count === 0) return { correctPts: [], wrongPts: [] };

    const getX = (i: number) =>
      count === 1 ? padL + plotW / 2 : padL + (i / (count - 1)) * plotW;
    const getY = (val: number) => baselineY - (val / yCeiling) * plotH;

    return {
      correctPts: chartBuckets.map((b, i) => ({ x: getX(i), y: getY(b.correct) })),
      wrongPts: chartBuckets.map((b, i) => ({ x: getX(i), y: getY(b.wrong) })),
    };
  }, [chartBuckets, yCeiling, padL, plotW, baselineY, plotH]);

  const correctPaths = useMemo(
    () => buildSmoothAreaPaths(areaChartCoords.correctPts, baselineY, padT),
    [areaChartCoords.correctPts, baselineY, padT]
  );
  const wrongPaths = useMemo(
    () => buildSmoothAreaPaths(areaChartCoords.wrongPts, baselineY, padT),
    [areaChartCoords.wrongPts, baselineY, padT]
  );

  const periodLabels: Record<PeriodKey, { label: string; chartTitle: string; subtitle: string }> = {
    today: { label: 'Hoje', chartTitle: 'Sua evolução hoje', subtitle: '00h – 23h · toque em um horário para detalhar' },
    '7d': { label: '7 dias', chartTitle: 'Evolução nos últimos 7 dias', subtitle: 'Acertos e erros por dia no período selecionado' },
    '30d': { label: '30 dias', chartTitle: 'Evolução nos últimos 30 dias', subtitle: 'Ritmo diário de prática no último mês' },
    all: { label: 'Sempre', chartTitle: 'Evolução histórica', subtitle: 'Todo o histórico registrado para os filtros atuais' },
  };

  return (
    <section className="relative pt-16 md:pt-24 px-6 md:px-16 pb-32 md:pb-16 flex flex-col flex-1 w-full max-w-[100vw] z-20 animate-in fade-in duration-300">
      {/* BOTÃO VOLTAR PADRONIZADO (rola junto no mobile; fixo alinhado ao topo no desktop) */}
      {onBack && (
        <button
          onClick={onBack}
          className={`rk-back-top absolute top-4 left-6 md:fixed md:top-6 md:left-[294px] z-[25] flex items-center gap-1.5 h-8 md:h-10 px-3 md:px-4 rounded-full border shadow-lg transition-colors cursor-pointer font-bold text-xs md:text-sm ${isLight ? 'bg-white/95 border-slate-200 text-texto hover:bg-white' : 'bg-[#0f171e]/85 border-white/10 text-white hover:bg-[#19222c]'}`}
        >
          <ArrowLeft size={15} className="md:w-4 md:h-4" /> <span>Voltar</span>
        </button>
      )}

      {/* ========================================================= */}
      {/* CABEÇALHO + SELETOR RÁPIDO DE ESCOPO                      */}
      {/* ========================================================= */}
      <div className="rk-perf-header flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6 pb-4 border-b border-borda">
        <div className="flex flex-col gap-2">
          <div>
            <h2 className="text-xl md:text-2xl font-black text-texto flex items-center gap-2.5 drop-shadow-sm transition-colors">
              <BarChart3 className={isLight ? 'text-sky-600' : 'text-[#00a8e1]'} size={24} />
              Meu Desempenho
            </h2>
            <p className="text-xs md:text-sm text-opaco mt-1">
              Acompanhe sua evolução nas questões e identifique rapidamente onde focar.
            </p>
          </div>
        </div>

        {/* Chave Rápida: Trilha Principal vs Todas as Trilhas (estilo Desktop QConcursos) */}
        {orderedTracks.length > 0 && (
          <div className="rk-control flex items-center p-1 rounded-xl border border-borda bg-superficie shadow-sm w-full sm:w-fit">
            <button
 type="button"
 data-active={isPrimaryOnlyScope ? 'true' : 'false'}
 onClick={handleSelectPrimaryTrackScope}
 className={`rk-hp-seg-btn flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer max-w-[220px] ${
                isPrimaryOnlyScope
                  ? isLight
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'bg-[#00a8e1] text-white shadow-sm'
                  : 'text-opaco hover:text-texto'
              }`}
              title={primaryTrackName}
            >
              <Crown size={13} className="shrink-0" />
              <span className="truncate">{primaryTrackName}</span>
            </button>
            <button
 type="button"
 data-active={isAllTracksScope ? 'true' : 'false'}
 onClick={handleSelectAllTracksScope}
 className={`rk-hp-seg-btn flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                isAllTracksScope
                  ? isLight
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'bg-[#00a8e1] text-white shadow-sm'
                  : 'text-opaco hover:text-texto'
              }`}
            >
              Todas as trilhas
            </button>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* BARRA DE CONTROLES: PERÍODOS + BOTÃO FILTRAR              */}
      {/* ========================================================= */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
        {/* Períodos (Hoje | 7 dias | 30 dias | Sempre) */}
        <div className="rk-control grid grid-cols-4 md:inline-flex p-1 rounded-2xl border border-borda bg-superficie shadow-sm">
          {(['today', '7d', '30d', 'all'] as PeriodKey[]).map((pKey) => {
            const active = period === pKey;
            return (
              <button
 key={pKey}
 type="button"
 data-active={active ? 'true' : 'false'}
 onClick={() => setPeriod(pKey)}
 className={`rk-hp-seg-btn px-3 md:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? isLight
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-[#00a8e1] text-white shadow-sm'
                    : 'text-opaco hover:text-texto hover:bg-hover'
                }`}
              >
                {periodLabels[pKey].label}
              </button>
            );
          })}
        </div>

        {/* Botão Filtrar + Limpar */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsFilterOpen((v) => !v)}
            className={`rk-control flex-1 md:flex-none flex items-center justify-between md:justify-center gap-2.5 px-4 py-2.5 rounded-2xl border text-xs font-bold transition-all cursor-pointer shadow-sm ${
              isFilterOpen
                ? isLight
                  ? 'bg-sky-50 border-sky-400 text-sky-700'
                  : 'bg-[#00a8e1]/15 border-[#00a8e1]/60 text-[#00a8e1]'
                : 'bg-superficie border-borda text-texto hover:border-borda-forte'
            }`}
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal size={14} />
              Filtrar desempenho
              {activeFilterCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                    isLight ? 'bg-sky-600 text-white' : 'bg-[#00a8e1] text-white'
                  }`}
                >
                  {activeFilterCount}
                </span>
              )}
            </span>
            <ChevronDown
              size={15}
              className={`transition-transform duration-200 ${isFilterOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {(!isPrimaryOnlyScope || questionTypeFilter !== 'all') && (
            <button
 type="button"
 onClick={handleResetFilters}
 className="rk-control p-2.5 rounded-2xl border border-borda bg-superficie text-opaco hover:text-texto hover:bg-hover transition-colors cursor-pointer shadow-sm"
 title="Restaurar filtro padrão"
>
 <RotateCcw size={15} />
</button>
          )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* CHIPS DE FILTROS ATIVOS                                   */}
      {/* ========================================================= */}
      {(selectedTrackIds.length > 0 ||
        selectedDisciplineIds.length > 0 ||
        selectedTopicIds.length > 0 ||
        questionTypeFilter !== 'all') && (
        <div className="flex flex-wrap items-center gap-1.5 mb-4">
          {selectedTrackIds.map((id) => (
            <span
              key={`tr-${id}`}
              className={`rk-filter-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                isLight
                  ? 'bg-sky-50 border-sky-200 text-sky-700'
                  : 'bg-[#00a8e1]/10 border-[#00a8e1]/30 text-[#00a8e1]'
              }`}
            >
              <Crown size={11} />
              <span className="max-w-[160px] truncate">{trackMap.get(id)?.name || 'Trilha'}</span>
              <button
                onClick={() => toggleTrackFilter(id)}
                className="hover:opacity-70 cursor-pointer"
                title="Remover filtro"
              >
                <X size={11} />
              </button>
            </span>
          ))}

          {selectedDisciplineIds.map((id) => (
            <span
              key={`ds-${id}`}
              className={`rk-filter-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                isLight
                  ? 'bg-purple-50 border-purple-200 text-purple-700'
                  : 'bg-purple-500/15 border-purple-500/30 text-purple-300'
              }`}
            >
              <Folder size={11} />
              <span className="max-w-[170px] truncate">{discMap.get(id)?.name || 'Disciplina'}</span>
              <button
                onClick={() => toggleDisciplineFilter(id)}
                className="hover:opacity-70 cursor-pointer"
              >
                <X size={11} />
              </button>
            </span>
          ))}

          {selectedTopicIds.map((id) => (
            <span
              key={`tp-${id}`}
              className={`rk-filter-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                isLight
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              }`}
            >
              <FolderOpen size={11} />
              <span className="max-w-[170px] truncate">{topicMap.get(id)?.name || 'Assunto'}</span>
              <button
                onClick={() => toggleTopicFilter(id)}
                className="hover:opacity-70 cursor-pointer"
              >
                <X size={11} />
              </button>
            </span>
          ))}

          {questionTypeFilter !== 'all' && (
            <span className="rk-filter-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border bg-superficie border-borda text-texto">
              <Filter size={10} />
              {questionTypeFilter === 'multiple_choice' ? 'Múltipla Escolha' : 'Certo / Errado'}
              <button onClick={() => setQuestionTypeFilter('all')} className="hover:opacity-70 cursor-pointer">
                <X size={11} />
              </button>
            </span>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* CAIXA DE FILTROS AVANÇADOS (EXPANSÍVEL)                   */}
      {/* ========================================================= */}
      {isFilterOpen && (
        <div className="rk-card rk-hp-filter-box mb-6 rounded-2xl border border-borda bg-superficie shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          {/* Topo do Filtro: Tipo de Questão + Ações */}
          <div className="rk-hp-filter-top px-4 py-3 md:px-5 border-b border-borda bg-fundo/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="rk-st-kicker text-[10px] font-black uppercase tracking-widest text-opaco mr-1">Tipo:</span>
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'multiple_choice', label: 'Múltipla Escolha' },
                  { id: 'true_false', label: 'Certo / Errado' },
                ] as { id: QuestionTypeFilter; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-active={questionTypeFilter === t.id ? 'true' : 'false'}
                  onClick={() => setQuestionTypeFilter(t.id)}
                  className={`rk-hp-seg-btn rk-hp-type-pill px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                    questionTypeFilter === t.id
                      ? isLight
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-[#00a8e1] text-white border-[#00a8e1]'
                      : 'bg-superficie border-borda text-opaco hover:text-texto'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={handleSelectAllTracksScope}
                className="font-bold text-opaco hover:text-texto transition-colors cursor-pointer"
              >
                Limpar tudo
              </button>
              <button
                type="button"
                onClick={() => setIsFilterOpen(false)}
                className={`rk-gm-btn-primary px-3.5 py-1.5 rounded-lg font-bold text-white cursor-pointer transition-all ${
                  isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'
                }`}
              >
                Aplicar
              </button>
            </div>
          </div>

          {/* Abas Mobile dentro da caixa de filtros */}
          <div className="rk-hp-filter-mtabs grid grid-cols-3 md:hidden border-b border-borda bg-fundo/40 p-1.5 gap-1">
            {(
              [
                { id: 'tracks', label: `Trilhas (${selectedTrackIds.length || 'Todas'})` },
                { id: 'disciplines', label: `Disciplinas (${selectedDisciplineIds.length || 'Todas'})` },
                { id: 'topics', label: `Tópicos (${selectedTopicIds.length || 'Todos'})` },
              ] as { id: MobileFilterTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-active={mobileFilterTab === tab.id ? 'true' : 'false'}
                onClick={() => setMobileFilterTab(tab.id)}
                className={`rk-hp-seg-btn py-2 px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer truncate ${
                  mobileFilterTab === tab.id
                    ? isLight
                      ? 'bg-white text-sky-700 shadow-sm border border-borda'
                      : 'bg-superficie text-[#00a8e1] border border-[#00a8e1]/30'
                    : 'text-opaco'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Matriz de 3 colunas no Desktop / Aba ativa no Mobile */}
          <div className="rk-hp-filter-cols grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-borda">
            {/* COLUNA 1: TRILHAS */}
            <div className={`p-4 flex flex-col gap-2.5 ${mobileFilterTab !== 'tracks' ? 'hidden md:flex' : 'flex'}`}>
              <div className="flex items-center justify-between">
                <span className="rk-st-kicker text-[11px] font-black uppercase tracking-wider text-opaco flex items-center gap-1.5">
                  <Crown size={13} className={isLight ? 'text-sky-600' : 'text-[#00a8e1]'} /> Trilhas
                </span>
                {selectedTrackIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHasUserTouchedTrackFilter(true);
                      setSelectedTrackIds([]);
                    }}
                    className="text-[10px] font-bold text-opaco hover:text-texto cursor-pointer"
                  >
                    Todas
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2 max-h-[220px] overflow-y-auto rk-gm-scroll pr-1">
                <button
                  type="button"
                  data-active={selectedTrackIds.length === 0 ? 'true' : 'false'}
                  data-tone="sky"
                  onClick={handleSelectAllTracksScope}
                  className={`rk-hp-opt-btn w-full text-left px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-between transition-all cursor-pointer ${
                    selectedTrackIds.length === 0
                      ? isLight
                        ? 'bg-sky-50 border-sky-400 text-sky-700 border-l-[3px] border-l-sky-600'
                        : 'bg-[#00a8e1]/15 border-[#00a8e1]/50 text-[#00a8e1] border-l-[3px] border-l-[#00a8e1]'
                      : 'bg-fundo border-borda text-opaco hover:text-texto'
                  }`}
                >
                  <span>Todas as trilhas</span>
                  {selectedTrackIds.length === 0 && <Check size={14} />}
                </button>

                {orderedTracks.map((tr) => {
                  const active = selectedTrackIds.includes(tr.id);
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      data-active={active ? 'true' : 'false'}
                      data-tone="sky"
                      onClick={() => toggleTrackFilter(tr.id)}
                      className={`rk-hp-opt-btn w-full text-left px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 transition-all cursor-pointer ${
                        active
                          ? isLight
                            ? 'bg-sky-50 border-sky-400 text-sky-700'
                            : 'bg-[#00a8e1]/15 border-[#00a8e1]/50 text-texto'
                          : 'bg-fundo border-borda text-opaco hover:text-texto'
                      }`}
                    >
                      <span className="truncate">{tr.name}</span>
                      <span
                        data-active={active ? 'true' : 'false'}
                        data-tone="sky"
                        className={`rk-hp-opt-check w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          active
                            ? isLight
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : 'bg-[#00a8e1] border-[#00a8e1] text-white'
                            : 'border-borda-forte'
                        }`}
                      >
                        {active && <Check size={11} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* COLUNA 2: DISCIPLINAS */}
            <div className={`p-4 flex flex-col gap-2.5 ${mobileFilterTab !== 'disciplines' ? 'hidden md:flex' : 'flex'}`}>
              <div className="flex items-center justify-between">
                <span className="rk-st-kicker text-[11px] font-black uppercase tracking-wider text-opaco flex items-center gap-1.5">
                  <Folder size={13} className={isLight ? 'text-purple-600' : 'text-purple-400'} /> Disciplinas
                </span>
                {selectedDisciplineIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDisciplineIds([]);
                      setSelectedTopicIds([]);
                    }}
                    className="text-[10px] font-bold text-opaco hover:text-texto cursor-pointer"
                  >
                    Limpar ({selectedDisciplineIds.length})
                  </button>
                )}
              </div>

              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-opaco" />
                <input
                  type="text"
                  value={discSearch}
                  onChange={(e) => setDiscSearch(e.target.value)}
                  placeholder="Pesquisar disciplina..."
                  className="rk-gm-input w-full bg-fundo border border-borda rounded-xl pl-8 pr-7 py-2 text-xs text-texto focus:outline-none focus:border-[#00a8e1]"
                />
                {discSearch && (
                  <button
                    type="button"
                    onClick={() => setDiscSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-opaco hover:text-texto cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2 max-h-[185px] overflow-y-auto rk-gm-scroll pr-1">
                {!discSearch && (
                  <button
                    type="button"
                    data-active={selectedDisciplineIds.length === 0 ? 'true' : 'false'}
                    data-tone="purple"
                    onClick={() => {
                      setSelectedDisciplineIds([]);
                      setSelectedTopicIds([]);
                    }}
                    className={`rk-hp-opt-btn w-full text-left px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-between transition-all cursor-pointer ${
                      selectedDisciplineIds.length === 0
                        ? isLight
                          ? 'bg-purple-50 border-purple-300 text-purple-700 border-l-[3px] border-l-purple-600'
                          : 'bg-purple-500/15 border-purple-500/40 text-purple-300 border-l-[3px] border-l-purple-400'
                        : 'bg-fundo border-borda text-opaco hover:text-texto'
                    }`}
                  >
                    <span>Todas as disciplinas</span>
                    {selectedDisciplineIds.length === 0 && <Check size={14} />}
                  </button>
                )}

                {availableDisciplines.length === 0 ? (
                  <p className="text-xs text-opaco text-center py-6">Nenhuma disciplina encontrada.</p>
                ) : (
                  availableDisciplines.map((d) => {
                    const active = selectedDisciplineIds.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        data-tone="purple"
                        onClick={() => toggleDisciplineFilter(d.id)}
                        className={`rk-hp-opt-btn w-full text-left px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          active
                            ? isLight
                              ? 'bg-purple-50 border-purple-400 text-purple-800'
                              : 'bg-purple-500/15 border-purple-500/40 text-texto'
                            : 'bg-fundo border-borda text-opaco hover:text-texto'
                        }`}
                      >
                        <span className="truncate">{d.name}</span>
                        <span
                          data-active={active ? 'true' : 'false'}
                          data-tone="purple"
                          className={`rk-hp-opt-check w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            active
                              ? isLight
                                ? 'bg-purple-600 border-purple-600 text-white'
                                : 'bg-purple-500 border-purple-500 text-white'
                              : 'border-borda-forte'
                          }`}
                        >
                          {active && <Check size={11} />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* COLUNA 3: TÓPICOS / ASSUNTOS */}
            <div className={`p-4 flex flex-col gap-2.5 ${mobileFilterTab !== 'topics' ? 'hidden md:flex' : 'flex'}`}>
              <div className="flex items-center justify-between">
                <span className="rk-st-kicker text-[11px] font-black uppercase tracking-wider text-opaco flex items-center gap-1.5">
                  <FolderOpen size={13} className={isLight ? 'text-emerald-600' : 'text-emerald-400'} /> Tópicos / Assuntos
                </span>
                {selectedTopicIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTopicIds([])}
                    className="text-[10px] font-bold text-opaco hover:text-texto cursor-pointer"
                  >
                    Limpar ({selectedTopicIds.length})
                  </button>
                )}
              </div>

              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-opaco" />
                <input
                  type="text"
                  value={topicSearch}
                  onChange={(e) => setTopicSearch(e.target.value)}
                  placeholder="Pesquisar assunto..."
                  className="rk-gm-input w-full bg-fundo border border-borda rounded-xl pl-8 pr-7 py-2 text-xs text-texto focus:outline-none focus:border-[#00a8e1]"
                />
                {topicSearch && (
                  <button
                    type="button"
                    onClick={() => setTopicSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-opaco hover:text-texto cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-2 max-h-[185px] overflow-y-auto rk-gm-scroll pr-1">
                {!topicSearch && (
                  <button
                    type="button"
                    data-active={selectedTopicIds.length === 0 ? 'true' : 'false'}
                    data-tone="emerald"
                    onClick={() => setSelectedTopicIds([])}
                    className={`rk-hp-opt-btn w-full text-left px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-between transition-all cursor-pointer ${
                      selectedTopicIds.length === 0
                        ? isLight
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700 border-l-[3px] border-l-emerald-600'
                          : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 border-l-[3px] border-l-emerald-400'
                        : 'bg-fundo border-borda text-opaco hover:text-texto'
                    }`}
                  >
                    <span>Todos os tópicos</span>
                    {selectedTopicIds.length === 0 && <Check size={14} />}
                  </button>
                )}

                {availableTopics.length === 0 ? (
                  <p className="text-xs text-opaco text-center py-6">Nenhum tópico encontrado.</p>
                ) : (
                  availableTopics.slice(0, 120).map((tp) => {
                    const active = selectedTopicIds.includes(tp.id);
                    const dName = tp.disciplineId ? discMap.get(tp.disciplineId)?.name : '';
                    return (
                      <button
                        key={tp.id}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        data-tone="emerald"
                        onClick={() => toggleTopicFilter(tp.id)}
                        className={`rk-hp-opt-btn w-full text-left px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          active
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                              : 'bg-emerald-500/15 border-emerald-500/40 text-texto'
                            : 'bg-fundo border-borda text-opaco hover:text-texto'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="block truncate">{tp.name}</span>
                          {selectedDisciplineIds.length !== 1 && dName && (
                            <span className="block text-[9px] text-opaco truncate font-medium">{dName}</span>
                          )}
                        </div>
                        <span
                          data-active={active ? 'true' : 'false'}
                          data-tone="emerald"
                          className={`rk-hp-opt-check w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            active
                              ? isLight
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-emerald-500 border-emerald-500 text-white'
                              : 'border-borda-forte'
                          }`}
                        >
                          {active && <Check size={11} />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* CONTEÚDO PRINCIPAL DO DASHBOARD                           */}
      {/* ========================================================= */}
      {isLoading ? (
        <div className="rounded-2xl border border-borda bg-superficie p-12 flex items-center justify-center gap-3 text-opaco">
          <Loader2 size={22} className={`animate-spin ${isLight ? 'text-sky-600' : 'text-[#00a8e1]'}`} />
          <span className="text-sm font-bold">Calculando seu desempenho...</span>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* 4 CARDS DE KPI NO TOPO (2x2 no Mobile | 4 em linha no Desktop) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
            <div className="rk-card bg-superficie border border-borda rounded-2xl p-4 md:p-5 shadow-sm flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-sky-100 text-sky-600' : 'bg-[#00a8e1]/15 text-[#00a8e1]'
                }`}
              >
                <Target size={19} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-opaco block truncate">Resolvidas</span>
                <span className="text-xl md:text-2xl font-black text-texto leading-tight">{stats.total}</span>
              </div>
            </div>

            <div className="rk-card bg-superficie border border-borda rounded-2xl p-4 md:p-5 shadow-sm flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-purple-100 text-purple-600' : 'bg-purple-500/15 text-purple-400'
                }`}
              >
                <TrendingUp size={19} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-opaco block truncate">Taxa de acerto</span>
                <span className={`text-xl md:text-2xl font-black leading-tight ${getRateColorClass(stats.rate, stats.total)}`}>
                  {stats.rate}%
                </span>
              </div>
            </div>

            <div className="rk-card bg-superficie border border-borda rounded-2xl p-4 md:p-5 shadow-sm flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-emerald-100 text-emerald-600' : 'bg-emerald-500/15 text-emerald-400'
                }`}
              >
                <CheckCircle2 size={19} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-opaco block truncate">Acertos</span>
                <span className={`text-xl md:text-2xl font-black leading-tight ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}>
                  {stats.correct}
                </span>
              </div>
            </div>

            <div className="rk-card bg-superficie border border-borda rounded-2xl p-4 md:p-5 shadow-sm flex items-center gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-rose-100 text-rose-600' : 'bg-rose-500/15 text-rose-400'
                }`}
              >
                <XCircle size={19} />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-semibold text-opaco block truncate">Erros</span>
                <span className={`text-xl md:text-2xl font-black leading-tight ${isLight ? 'text-rose-600' : 'text-rose-400'}`}>
                  {stats.wrong}
                </span>
              </div>
            </div>
          </div>

          {/* GRID CENTRAL: EVOLUÇÃO (8 cols) + DONUT DE DISTRIBUIÇÃO (4 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
            {/* CARD DIREITO NO DESKTOP / PRIMEIRO NO MOBILE? Mantemos Evolução + Distribuição equilibrados */}
            <div className="rk-card lg:col-span-8 bg-superficie border border-borda rounded-2xl p-5 md:p-6 shadow-sm flex flex-col justify-between">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-base font-black text-texto">{periodLabels[period].chartTitle}</h3>
                  <p className="text-xs text-opaco mt-0.5">{periodLabels[period].subtitle}</p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-bold">
                  <span className="flex items-center gap-1.5 text-opaco">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Certas
                  </span>
                  <span className="flex items-center gap-1.5 text-opaco">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Erradas
                  </span>
                </div>
              </div>

              {/* GRÁFICO: BARRAS HORÁRIAS PARA "HOJE" | CURVA SUAVE SVG PARA 7d / 30d / SEMPRE */}
              {period === 'today' ? (
                <div
                  ref={hourlyScrollRef}
                  className="flex items-end gap-2.5 overflow-x-auto pb-2 pt-3 hide-scrollbar md:custom-scrollbar"
                >
                  {chartBuckets.map((b, idx) => {
                    const isSelected = selectedBucketIdx === idx;
                    const heightPct = b.total > 0 ? Math.max(12, Math.round((b.total / maxBucketVal) * 100)) : 0;
                    const correctPctOfBar = b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0;

                    return (
                      <button
                        key={b.key}
                        onClick={() => setSelectedBucketIdx(idx)}
                        className="flex flex-col items-center gap-2 shrink-0 w-9 group cursor-pointer focus:outline-none"
                        title={`${b.fullLabel}: ${b.total} resolvidas`}
                      >
                        <div
                          className={`relative w-2.5 md:w-3 h-36 rounded-full overflow-hidden flex flex-col justify-end transition-all ${
                            isLight ? 'bg-slate-200/80' : 'bg-white/10'
                          } ${isSelected ? 'ring-2 ring-offset-2 ring-[#00a8e1] ring-offset-superficie' : ''}`}
                        >
                          {b.total > 0 && (
                            <div
                              className="w-full rounded-full overflow-hidden flex flex-col justify-end transition-all duration-300"
                              style={{ height: `${heightPct}%` }}
                            >
                              {b.wrong > 0 && (
                                <div
                                  className="w-full bg-rose-500"
                                  style={{ height: `${100 - correctPctOfBar}%` }}
                                />
                              )}
                              {b.correct > 0 && (
                                <div
                                  className="w-full bg-emerald-500"
                                  style={{ height: `${correctPctOfBar}%` }}
                                />
                              )}
                            </div>
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-bold transition-colors ${
                            isSelected
                              ? isLight
                                ? 'text-sky-600'
                                : 'text-[#00a8e1]'
                              : 'text-opaco group-hover:text-texto'
                          }`}
                        >
                          {b.label}
                        </span>
                        <span
                          className={`w-1.5 h-1.5 rounded-full transition-opacity ${
                            isSelected
                              ? isLight
                                ? 'bg-sky-600 opacity-100'
                                : 'bg-[#00a8e1] opacity-100'
                              : 'opacity-0'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="w-full overflow-hidden">
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-[185px] md:h-[215px] select-none">
                    <defs>
                      <linearGradient id="rkGradCorrect" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
                      </linearGradient>
                      <linearGradient id="rkGradWrong" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {/* Linhas de grade horizontais */}
                    {[0, 0.5, 1].map((frac) => {
                      const y = baselineY - frac * plotH;
                      const labelVal = Math.round(yCeiling * frac);
                      return (
                        <g key={frac}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke={isLight ? '#e2e8f0' : 'rgba(255,255,255,0.08)'}
                            strokeDasharray={frac === 0 ? undefined : '4 4'}
                          />
                          <text
                            x={padL - 8}
                            y={y + 3}
                            textAnchor="end"
                            fontSize="10"
                            fill={isLight ? '#64748b' : '#8197a4'}
                          >
                            {labelVal}
                          </text>
                        </g>
                      );
                    })}

                    {/* Áreas e Curvas Suaves */}
                    {correctPaths.area && <path d={correctPaths.area} fill="url(#rkGradCorrect)" />}
                    {wrongPaths.area && <path d={wrongPaths.area} fill="url(#rkGradWrong)" />}
                    {correctPaths.line && (
                      <path
                        d={correctPaths.line}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                    )}
                    {wrongPaths.line && (
                      <path
                        d={wrongPaths.line}
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    )}

                    {/* Indicador vertical + pontos do bucket selecionado */}
                    {selectedBucketIdx !== null && areaChartCoords.correctPts[selectedBucketIdx] && (
                      <g>
                        <line
                          x1={areaChartCoords.correctPts[selectedBucketIdx].x}
                          y1={padT}
                          x2={areaChartCoords.correctPts[selectedBucketIdx].x}
                          y2={baselineY}
                          stroke={isLight ? '#0284c7' : '#00a8e1'}
                          strokeWidth="1.2"
                          strokeDasharray="3 3"
                          opacity="0.7"
                        />
                        <circle
                          cx={areaChartCoords.correctPts[selectedBucketIdx].x}
                          cy={areaChartCoords.correctPts[selectedBucketIdx].y}
                          r="4.5"
                          fill="#10b981"
                          stroke="var(--color-superficie)"
                          strokeWidth="2"
                        />
                        <circle
                          cx={areaChartCoords.wrongPts[selectedBucketIdx].x}
                          cy={areaChartCoords.wrongPts[selectedBucketIdx].y}
                          r="4"
                          fill="#f43f5e"
                          stroke={isLight ? '#ffffff' : '#19222c'}
                          strokeWidth="2"
                        />
                      </g>
                    )}

                    {/* Labels do Eixo X + Áreas Clicáveis/Hover */}
                    {chartBuckets.map((b, idx) => {
                      const pt = areaChartCoords.correctPts[idx];
                      if (!pt) return null;
                      const step =
                        chartBuckets.length <= 8
                          ? 1
                          : chartBuckets.length <= 16
                          ? 2
                          : Math.ceil(chartBuckets.length / 8);
                      const showLabel =
                        idx === 0 || idx === chartBuckets.length - 1 || idx % step === 0;
                      const colW = plotW / Math.max(1, chartBuckets.length);

                      return (
                        <g key={b.key}>
                          {showLabel && (
                            <text
                              x={pt.x}
                              y={svgH - 8}
                              textAnchor="middle"
                              fontSize="10"
                              fontWeight={selectedBucketIdx === idx ? '700' : '500'}
                              fill={
                                selectedBucketIdx === idx
                                  ? isLight
                                    ? '#0284c7'
                                    : '#00a8e1'
                                  : isLight
                                  ? '#64748b'
                                  : '#8197a4'
                              }
                            >
                              {b.label}
                            </text>
                          )}
                          <rect
                            x={pt.x - colW / 2}
                            y={padT}
                            width={Math.max(14, colW)}
                            height={plotH + padB}
                            fill="transparent"
                            className="cursor-pointer"
                            onMouseEnter={() => setSelectedBucketIdx(idx)}
                            onClick={() => setSelectedBucketIdx(idx)}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}

              {/* RODAPÉ INTERATIVO DO PONTO SELECIONADO (igual referência Mobile QConcursos) */}
              {activeBucket && (
                <div className="mt-4 pt-3.5 border-t border-borda flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs font-bold text-opaco">{activeBucket.fullLabel}</span>
                  <div className="grid grid-cols-4 gap-3 sm:gap-6">
                    <div>
                      <span className="text-[10px] text-opaco block">Resolvidas</span>
                      <span className="text-sm font-black text-texto">{activeBucket.total}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-opaco block">Certas</span>
                      <span className={`text-sm font-black ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}>
                        {activeBucket.correct}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-opaco block">Erradas</span>
                      <span className={`text-sm font-black ${isLight ? 'text-rose-600' : 'text-rose-400'}`}>
                        {activeBucket.wrong}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-opaco block">Rendimento</span>
                      <span className={`text-sm font-black ${getRateColorClass(activeBucketRate, activeBucket.total)}`}>
                        {activeBucketRate}%
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* CARD DIREITO: DISTRIBUIÇÃO (DONUT INTERATIVO) */}
            <div className="rk-card lg:col-span-4 bg-superficie border border-borda rounded-2xl p-5 md:p-6 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="text-base font-black text-texto">Distribuição</h3>
                <p className="text-xs text-opaco mt-0.5">Acertos e erros no período selecionado</p>
              </div>

              <div className="my-5 flex flex-row sm:flex-col items-center justify-around sm:justify-center gap-5">
                {/* Anel SVG */}
                <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
                    <circle
                      cx="70"
                      cy="70"
                      r={donutRadius}
                      fill="none"
                      stroke={isLight ? '#e2e8f0' : 'rgba(255,255,255,0.08)'}
                      strokeWidth="13"
                    />
                    {stats.total > 0 && correctArcLen > 0 && (
                      <circle
                        cx="70"
                        cy="70"
                        r={donutRadius}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="13"
                        strokeDasharray={`${correctArcLen} ${donutCircumference}`}
                        strokeDashoffset={0}
                        strokeLinecap="butt"
                        className="transition-all duration-500"
                      />
                    )}
                    {stats.total > 0 && wrongArcLen > 0 && (
                      <circle
                        cx="70"
                        cy="70"
                        r={donutRadius}
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="13"
                        strokeDasharray={`${wrongArcLen} ${donutCircumference}`}
                        strokeDashoffset={-correctArcLen}
                        strokeLinecap="butt"
                        className="transition-all duration-500"
                      />
                    )}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className={`text-2xl font-black leading-none ${getRateColorClass(stats.rate, stats.total)}`}>
                      {stats.rate}%
                    </span>
                    <span className="text-[10px] font-bold text-opaco mt-1">
                      {stats.total} {stats.total === 1 ? 'questão' : 'questões'}
                    </span>
                  </div>
                </div>

                {/* Legenda */}
                <div className="flex flex-col gap-2.5 w-full max-w-[200px] sm:max-w-full">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-opaco font-semibold">
                      <span className={`w-2.5 h-2.5 rounded-full ${isLight ? 'bg-slate-400' : 'bg-white/40'}`} />
                      Resolvidas
                    </span>
                    <span className="font-black text-texto">{stats.total}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-opaco font-semibold">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      Certas
                    </span>
                    <span className={`font-black ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}>
                      {stats.correct}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-opaco font-semibold">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                      Erradas
                    </span>
                    <span className={`font-black ${isLight ? 'text-rose-600' : 'text-rose-400'}`}>
                      {stats.wrong}
                    </span>
                  </div>
                </div>
              </div>

              {stats.total === 0 ? (
                <div className="pt-3 border-t border-borda flex flex-col gap-2.5 text-center">
                  <p className="text-xs text-opaco">
                    Você ainda não resolveu questões neste período/filtro.
                  </p>
                  <button
                    onClick={() => onOpenModule('questions')}
                    className={`rk-btn-primary w-full py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm ${
                      isLight ? 'bg-sky-600 hover:bg-sky-700' : 'bg-[#00a8e1] hover:bg-sky-400'
                    }`}
                  >
                    <Play size={13} className="fill-current" /> Praticar Questões Agora
                  </button>
                </div>
              ) : (
                <div className="pt-3 border-t border-borda flex items-center justify-between text-[11px] text-opaco">
                  <span>Aproveitamento geral</span>
                  <span className={`font-black ${getRateColorClass(stats.rate, stats.total)}`}>
                    {stats.rate >= 80
                      ? 'Excelente ritmo'
                      : stats.rate >= 60
                      ? 'Bom avanço'
                      : 'Ponto de reforço'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* ========================================================= */}
          {/* TABELA EXPANSÍVEL: DESEMPENHO POR DISCIPLINA E TÓPICOS    */}
          {/* ========================================================= */}
          <div className="rk-card bg-superficie border border-borda rounded-2xl shadow-sm overflow-hidden">
            <div className="p-5 md:px-6 border-b border-borda flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-texto">Desempenho por disciplina</h3>
                <p className="text-xs text-opaco mt-0.5">
                  Toque em uma disciplina para abrir os assuntos praticados neste período.
                </p>
              </div>

              {disciplineBreakdown.length > 1 && (
                <div className="rk-hp-sort-wrap flex items-center gap-1.5 bg-fundo border border-borda p-1 rounded-xl w-fit">
                  <ArrowUpDown size={12} className="text-opaco ml-1.5" />
                  {(
                    [
                      { id: 'volume', label: 'Mais resolvidas' },
                      { id: 'weakest', label: 'Menor acerto' },
                      { id: 'az', label: 'A–Z' },
                    ] as { id: BreakdownSort; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-active={breakdownSort === opt.id ? 'true' : 'false'}
                      onClick={() => setBreakdownSort(opt.id)}
                      className={`rk-hp-seg-btn px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        breakdownSort === opt.id
                          ? isLight
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'bg-[#00a8e1] text-white'
                          : 'text-opaco hover:text-texto'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {disciplineBreakdown.length === 0 ? (
              <div className="p-8 text-center text-xs md:text-sm text-opaco">
                Nenhuma disciplina registrada com questões resolvidas nos filtros atuais.
              </div>
            ) : (
              <div className="divide-y divide-borda">
                {/* Cabeçalho Desktop */}
                <div className="rk-hp-table-head hidden md:grid grid-cols-12 gap-3 px-6 py-2.5 bg-fundo/60 text-[10px] font-black uppercase tracking-wider text-opaco">
                  <div className="col-span-5">Disciplina</div>
                  <div className="col-span-2 text-center">Resolvidas</div>
                  <div className="col-span-1 text-center">Acertos</div>
                  <div className="col-span-1 text-center">Erros</div>
                  <div className="col-span-3 text-right pr-8">Desempenho</div>
                </div>

                {disciplineBreakdown.map((disc) => {
                  const isExpanded = Boolean(expandedDisciplines[disc.id]);
                  return (
                    <div key={disc.id} className="transition-colors">
                      {/* Linha da Disciplina */}
                      <div
                        onClick={() =>
                          setExpandedDisciplines((prev) => ({ ...prev, [disc.id]: !prev[disc.id] }))
                        }
                        className="px-4 md:px-6 py-3.5 md:py-4 hover:bg-hover/60 transition-colors cursor-pointer grid grid-cols-12 items-center gap-2 md:gap-3"
                      >
                        <div className="col-span-8 md:col-span-5 flex items-center gap-2.5 min-w-0">
                          <ChevronRight
                            size={15}
                            className={`text-opaco shrink-0 transition-transform duration-200 ${
                              isExpanded ? 'rotate-90 text-[#00a8e1]' : ''
                            }`}
                          />
                          <div className="min-w-0">
                            <span className="font-bold text-xs md:text-sm text-texto block truncate">
                              {disc.name}
                            </span>
                            <span className="text-[10px] text-opaco md:hidden block mt-0.5">
                              {disc.total} res. · <span className="text-emerald-500 font-bold">{disc.correct}C</span> ·{' '}
                              <span className="text-rose-500 font-bold">{disc.wrong}E</span>
                            </span>
                          </div>
                        </div>

                        <div className="hidden md:block col-span-2 text-center text-sm font-bold text-texto">
                          {disc.total}
                        </div>
                        <div
                          className={`hidden md:block col-span-1 text-center text-sm font-bold ${
                            isLight ? 'text-emerald-600' : 'text-emerald-400'
                          }`}
                        >
                          {disc.correct}
                        </div>
                        <div
                          className={`hidden md:block col-span-1 text-center text-sm font-bold ${
                            isLight ? 'text-rose-600' : 'text-rose-400'
                          }`}
                        >
                          {disc.wrong}
                        </div>

                        <div className="col-span-4 md:col-span-3 flex items-center justify-end gap-2.5">
                          <div className="hidden sm:flex flex-1 max-w-[90px] h-2 rounded-full bg-rose-500/25 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                              style={{ width: `${disc.rate}%` }}
                            />
                          </div>
                          <span className={`text-xs md:text-sm font-black min-w-[38px] text-right ${getRateColorClass(disc.rate, disc.total)}`}>
                            {disc.rate}%
                          </span>
                          <button
                            onClick={(e) => handleQuickPracticeFolder(e, 'discipline', disc.id)}
                            disabled={isLaunchingPlay === disc.id}
                            className={`rk-hp-play-btn p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                              isLight
                                ? 'bg-white border-borda text-opaco hover:text-sky-600 hover:border-sky-300'
                                : 'bg-fundo border-borda text-opaco hover:text-[#00a8e1] hover:border-[#00a8e1]/40'
                            }`}
                            title={`Praticar questões de ${disc.name}`}
                          >
                            {isLaunchingPlay === disc.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Play size={12} className="fill-current" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Tópicos expandidos */}
                      {isExpanded && disc.topics.length > 0 && (
                        <div className="rk-hp-topics-wrap bg-fundo/70 border-t border-borda px-4 md:px-6 py-2.5 flex flex-col gap-1.5 animate-in fade-in">
                          {disc.topics.map((tp) => (
                            <div
                              key={tp.id}
                              className="rk-hp-topic-row flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-superficie border border-borda/70"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="text-xs font-semibold text-texto block truncate">{tp.name}</span>
                                <span className="text-[10px] text-opaco">
                                  {tp.total} {tp.total === 1 ? 'resolvida' : 'resolvidas'} ·{' '}
                                  <strong className={isLight ? 'text-emerald-600' : 'text-emerald-400'}>
                                    {tp.correct}C
                                  </strong>{' '}
                                  /{' '}
                                  <strong className={isLight ? 'text-rose-600' : 'text-rose-400'}>
                                    {tp.wrong}E
                                  </strong>
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className={`text-xs font-black ${getRateColorClass(tp.rate, tp.total)}`}>
                                  {tp.rate}%
                                </span>
                                {tp.id !== 'direct' && (
                                  <button
                                    onClick={(e) => handleQuickPracticeFolder(e, 'topic', tp.id)}
                                    disabled={isLaunchingPlay === tp.id}
                                    className="rk-hp-play-btn p-1.5 rounded-lg bg-fundo border border-borda text-opaco hover:text-[#00a8e1] transition-colors cursor-pointer"
                                    title={`Praticar ${tp.name}`}
                                  >
                                    {isLaunchingPlay === tp.id ? (
                                      <Loader2 size={11} className="animate-spin" />
                                    ) : (
                                      <Play size={11} className="fill-current" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}