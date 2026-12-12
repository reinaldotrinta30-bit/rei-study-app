import { ComputedStage } from './gamificationEngine';

export interface MapNodeLayout {
  stage: ComputedStage;
  index: number;
  x: number;
  y: number;
  elevation: 1 | 2 | 3;
  isBranch: boolean;
  branchSide: 'left' | 'right' | 'center';
  parentLabel: string | null;
  shortTitle: string;
}

export interface MapEdgeLayout {
  id: string;
  fromIndex: number;
  toIndex: number;
  pathD: string;
  samplePoints: Array<{ x: number; y: number }>;
  isBranch: boolean;
  isDone: boolean;
  isSpecialist: boolean;
  isActive: boolean;
}

export interface IslandMapLayout {
  worldWidth: number;
  worldHeight: number;
  nodes: MapNodeLayout[];
  edges: MapEdgeLayout[];
  islandCenterX: number;
  summitY: number;
  coastY: number;
}

export function parseStageLabels(title: string): {
  parentLabel: string | null;
  shortTitle: string;
  isSubtopic: boolean;
  rootGroup: string;
} {
  const cleanTitle = title.trim();
  const sep = cleanTitle.includes('›') ? '›' : cleanTitle.includes('>') ? '>' : null;

  if (!sep) {
    const rootGroup = cleanTitle
      .replace(/\s*[—–-]\s*N[ií]vel\s+[IVX0-9]+$/i, '')
      .trim()
      .toLowerCase();
    return { parentLabel: null, shortTitle: cleanTitle, isSubtopic: false, rootGroup };
  }

  const parts = cleanTitle
    .split(sep)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    return {
      parentLabel: null,
      shortTitle: cleanTitle,
      isSubtopic: false,
      rootGroup: cleanTitle.toLowerCase(),
    };
  }

  const shortTitle = parts[parts.length - 1];
  const parentLabel = parts.slice(0, -1).join(' › ');
  const rootGroup = parts[0]
    .replace(/\s*[—–-]\s*N[ií]vel\s+[IVX0-9]+$/i, '')
    .trim()
    .toLowerCase();
  return { parentLabel, shortTitle, isSubtopic: true, rootGroup };
}

// Amostra pontos ao longo de uma curva cúbica para o sistema anti-colisão de árvores e prédios
function sampleCubic(
  p0: { x: number; y: number },
  c1: { x: number; y: number },
  c2: { x: number; y: number },
  p3: { x: number; y: number }
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (const t of [0.2, 0.4, 0.5, 0.6, 0.8]) {
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0.x +
      3 * mt * mt * t * c1.x +
      3 * mt * t * t * c2.x +
      t * t * t * p3.x;
    const y =
      mt * mt * mt * p0.y +
      3 * mt * mt * t * c1.y +
      3 * mt * t * t * c2.y +
      t * t * t * p3.y;
    pts.push({ x, y });
  }
  return pts;
}

/**
 * Gera uma ilha panorâmica larga com percurso não-linear em ascensão:
 * - Começa na costa sul-oeste e sobe em terraços largos (Oeste ↔ Leste) com curvas orgânicas.
 * - Subpastas do mesmo assunto-pai nascem como desvios laterais no terreno.
 * - O Boss (ou fase final) coroa o Pico Norte no platô mais alto.
 */
export function computeIslandLayout(stages: ComputedStage[]): IslandMapLayout {
  const WORLD_WIDTH = 2480;
  const CENTER_X = WORLD_WIDTH / 2;

  if (stages.length === 0) {
    return {
      worldWidth: WORLD_WIDTH,
      worldHeight: 1660,
      nodes: [],
      edges: [],
      islandCenterX: CENTER_X,
      summitY: 420,
      coastY: 1320,
    };
  }

  // 1. Classifica quem é nó principal e quem é bifurcação lateral (subpasta do mesmo assunto)
  const classified: Array<{
    stage: ComputedStage;
    index: number;
    parentLabel: string | null;
    shortTitle: string;
    isBranch: boolean;
    anchorMainOrder: number;
    branchOrder: number;
  }> = [];

  let mainOrderCount = 0;
  let lastMainRootGroup = '';
  let lastMainWasSubtopic = false;
  let branchRunCount = 0;

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i];
    const { parentLabel, shortTitle, isSubtopic, rootGroup } = parseStageLabels(stage.title);

    const isBranch =
      isSubtopic &&
      !stage.isBoss &&
      mainOrderCount > 0 &&
      !lastMainWasSubtopic &&
      rootGroup === lastMainRootGroup &&
      branchRunCount < 2;

    if (isBranch) {
      branchRunCount += 1;
      classified.push({
        stage,
        index: i,
        parentLabel,
        shortTitle,
        isBranch: true,
        anchorMainOrder: mainOrderCount - 1,
        branchOrder: branchRunCount,
      });
    } else {
      branchRunCount = 0;
      classified.push({
        stage,
        index: i,
        parentLabel,
        shortTitle,
        isBranch: false,
        anchorMainOrder: mainOrderCount,
        branchOrder: 0,
      });
      mainOrderCount += 1;
      lastMainRootGroup = rootGroup;
      lastMainWasSubtopic = isSubtopic;
    }
  }

  const hasBossAtEnd =
    classified.length > 0 &&
    !classified[classified.length - 1].isBranch &&
    classified[classified.length - 1].stage.isBoss;

  const regularMainCount = hasBossAtEnd ? Math.max(0, mainOrderCount - 1) : mainOrderCount;
  const NODES_PER_TERRACE = 3;
  const numTerraces = Math.max(1, Math.ceil(regularMainCount / NODES_PER_TERRACE));

  const TERRACE_STEP_Y = 315;
  const SUMMIT_Y = 445;
  const TOP_TERRACE_Y = hasBossAtEnd ? SUMMIT_Y + 295 : 510;
  const BOTTOM_TERRACE_Y = TOP_TERRACE_Y + Math.max(0, numTerraces - 1) * TERRACE_STEP_Y;
  const WORLD_HEIGHT = Math.max(1660, BOTTOM_TERRACE_Y + 410);

  // Colunas panorâmicas (Oeste, Centro, Leste) com ondulação natural por terraço
  const eastColumns = [650, 1235, 1825];
  const westColumns = [1835, 1245, 655];
  const waveY = [36, -34, 24];

  const nodes: MapNodeLayout[] = [];
  const edges: MapEdgeLayout[] = [];
  const mainOrderToNodeIdx = new Map<number, number>();

  let lastMainNodeIdx = -1;
  let lastBranchNodeIdx = -1;

  for (const item of classified) {
    let x = CENTER_X;
    let y = BOTTOM_TERRACE_Y;
    let elevation: 1 | 2 | 3 = 1;
    let branchSide: 'left' | 'right' | 'center' = 'left';

    if (!item.isBranch) {
      const mIdx = item.anchorMainOrder;

      if (hasBossAtEnd && mIdx === mainOrderCount - 1) {
        // Boss coroa o Pico Norte
        x = CENTER_X;
        y = SUMMIT_Y;
        elevation = 3;
        branchSide = 'left';
      } else {
        const terraceIdx = Math.floor(mIdx / NODES_PER_TERRACE);
        const colIdx = mIdx % NODES_PER_TERRACE;
        const goingEast = terraceIdx % 2 === 0;

        // Se o último terraço tiver menos de 3 fases, centraliza melhor os pontos
        const remainingInTerrace = Math.min(
          NODES_PER_TERRACE,
          regularMainCount - terraceIdx * NODES_PER_TERRACE
        );

        let baseCols = goingEast ? eastColumns : westColumns;
        if (remainingInTerrace === 1) {
          baseCols = [CENTER_X];
        } else if (remainingInTerrace === 2) {
          baseCols = goingEast ? [910, 1570] : [1570, 910];
        }

        // Leve deslocamento orgânico para nunca ficar mecânico
        const jitterX = Math.sin((mIdx + 1) * 2.15) * 62;
        const jitterY = waveY[colIdx % waveY.length] * (goingEast ? 1 : -0.85);

        x = Math.max(460, Math.min(WORLD_WIDTH - 460, baseCols[colIdx] + jitterX));
        y = BOTTOM_TERRACE_Y - terraceIdx * TERRACE_STEP_Y + jitterY;

        const progressRatio = numTerraces <= 1 ? 0.5 : terraceIdx / (numTerraces - 1);
        elevation = progressRatio >= 0.72 ? 3 : progressRatio >= 0.34 ? 2 : 1;
        branchSide = x <= CENTER_X ? 'left' : 'right';
      }

      const nodeIdx = nodes.length;
      mainOrderToNodeIdx.set(mIdx, nodeIdx);

      // Conecta ao nó principal anterior com curva orgânica (horizontal ou retorno panorâmico)
      if (lastMainNodeIdx >= 0) {
        const prev = nodes[lastMainNodeIdx];
        const dy = Math.abs(prev.y - y);
        const dx = Math.abs(prev.x - x);

        let c1: { x: number; y: number };
        let c2: { x: number; y: number };

        if (dy < 130 && dx > 180) {
          // Trecho horizontal no mesmo terraço
          const midX = (prev.x + x) / 2;
          c1 = { x: midX, y: prev.y - 24 };
          c2 = { x: midX, y: y + 24 };
        } else if (dx < 260) {
          // Curva de retorno panorâmica na lateral da ilha (sobe para o próximo terraço)
          const bulge = prev.x >= CENTER_X ? 155 : -155;
          c1 = { x: prev.x + bulge, y: prev.y - dy * 0.25 };
          c2 = { x: x + bulge, y: y + dy * 0.25 };
        } else {
          // Ascensão diagonal suave (ex.: subida final até o Pico Boss)
          const midY = (prev.y + y) / 2;
          c1 = { x: prev.x, y: midY };
          c2 = { x: x, y: midY };
        }

        const pathD = `M ${prev.x} ${prev.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${x} ${y}`;
        const isDone =
          prev.stage.status === 'completed' || prev.stage.status === 'specialist';
        const isActive =
          isDone && (item.stage.status === 'available' || item.stage.status === 'in_progress');

        edges.push({
          id: `edge-m-${prev.stage.stageKey}-${item.stage.stageKey}`,
          fromIndex: lastMainNodeIdx,
          toIndex: nodeIdx,
          pathD,
          samplePoints: sampleCubic(prev, c1, c2, { x, y }),
          isBranch: false,
          isDone,
          isSpecialist: prev.stage.status === 'specialist',
          isActive,
        });
      }

      lastMainNodeIdx = nodeIdx;
      lastBranchNodeIdx = -1;

      nodes.push({
        stage: item.stage,
        index: item.index,
        x,
        y,
        elevation,
        isBranch: false,
        branchSide,
        parentLabel: item.parentLabel,
        shortTitle: item.shortTitle,
      });
    } else {
      // Bifurcação lateral (subpasta secundária do mesmo assunto)
      const anchorIdx = mainOrderToNodeIdx.get(item.anchorMainOrder) ?? lastMainNodeIdx;
      const anchor = nodes[anchorIdx];
      const fromIdx = item.branchOrder === 1 ? anchorIdx : lastBranchNodeIdx;
      const fromNode = nodes[fromIdx] || anchor;

      const pushRight = anchor.x <= CENTER_X;
      branchSide = pushRight ? 'right' : 'left';
      const dirX = pushRight ? 1 : -1;

      // Posiciona o desvio num bolsão livre próximo ao nó âncora
      let candX = anchor.x + dirX * (215 + (item.branchOrder - 1) * 165);
      let candY = anchor.y + (item.branchOrder === 1 ? 132 : 210);

      // Evita sobrepor qualquer nó já posicionado
      for (let attempt = 0; attempt < 4; attempt++) {
        const collides = nodes.some((n) => Math.hypot(n.x - candX, n.y - candY) < 195);
        if (!collides) break;
        candX += dirX * 95;
        candY -= 70;
      }

      x = Math.max(410, Math.min(WORLD_WIDTH - 410, candX));
      y = Math.max(SUMMIT_Y + 90, Math.min(WORLD_HEIGHT - 290, candY));
      elevation = anchor.elevation;

      const nodeIdx = nodes.length;
      const c1 = { x: (fromNode.x + x) / 2, y: fromNode.y + (y - fromNode.y) * 0.25 };
      const c2 = { x: (fromNode.x + x) / 2, y: y - (y - fromNode.y) * 0.15 };
      const pathD = `M ${fromNode.x} ${fromNode.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${x} ${y}`;

      const isDone =
        fromNode.stage.status === 'completed' || fromNode.stage.status === 'specialist';
      const isActive =
        isDone && (item.stage.status === 'available' || item.stage.status === 'in_progress');

      edges.push({
        id: `edge-b-${fromNode.stage.stageKey}-${item.stage.stageKey}`,
        fromIndex: fromIdx,
        toIndex: nodeIdx,
        pathD,
        samplePoints: sampleCubic(fromNode, c1, c2, { x, y }),
        isBranch: true,
        isDone,
        isSpecialist: fromNode.stage.status === 'specialist',
        isActive,
      });

      lastBranchNodeIdx = nodeIdx;

      nodes.push({
        stage: item.stage,
        index: item.index,
        x,
        y,
        elevation,
        isBranch: true,
        branchSide,
        parentLabel: item.parentLabel,
        shortTitle: item.shortTitle,
      });
    }
  }

  return {
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    nodes,
    edges,
    islandCenterX: CENTER_X,
    summitY: SUMMIT_Y,
    coastY: BOTTOM_TERRACE_Y,
  };
}