import { ComputedStage } from './gamificationEngine';
import {
  ARCHETYPE_DEFAULTS,
  detectIslandTheme,
  getIslandThemeById,
  type IslandArchetype,
  type IslandThemeConfig,
  type IslandThemeId,
  type RiverVariant,
  type RoadStyle,
  type SurfaceMode,
} from './islandThemes';

export interface MapNodeLayout {
  stage: ComputedStage;
  index: number;
  x: number;
  y: number;
  elevation: 1 | 2 | 3;
  isBranch: boolean;
  isSubStage: boolean;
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

export interface MapBridgeLayout {
  id: string;
  x: number;
  y: number;
  angleDeg: number;
  isBranch: boolean;
}

export interface MapStaircaseLayout {
  id: string;
  kind: 'cliff_stairs' | 'stone_pass';
  bottom: { x: number; y: number };
  top: { x: number; y: number };
  tau: { x: number; y: number };
  nOut: { x: number; y: number };
  cliffH: number;
  angleDeg: number;
  isBranch: boolean;
  isDone: boolean;
  isSpecialist: boolean;
  plateau: 'summit' | 'west' | 'east';
}

export type UrbanBlockKind =
  | 'shopping'
  | 'cinema'
  | 'sports_court'
  | 'central_park'
  | 'commercial_plaza'
  | 'corporate_towers'
  | 'bank_branch'
  | 'residential_condo'
  | 'mixed_midrise'
  | 'corner_cafe_plaza'
  | 'cyber_datacenter'
  | 'ctb_driving_school';

export interface UrbanBlockLayout {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: UrbanBlockKind;
  variant: number;
}

export interface UrbanIntersectionLayout {
  id: string;
  x: number;
  y: number;
  hasNorth: boolean;
  hasSouth: boolean;
  hasWest: boolean;
  hasEast: boolean;
  isOnRoute: boolean;
  hasTrafficLight: boolean;
}

export interface UrbanCityLayout {
  ringRoadPath: string;
  gridRoads: string[];
  intersections: UrbanIntersectionLayout[];
  blocks: UrbanBlockLayout[];
  boulevardTrees: Array<{ x: number; y: number; r: number }>;
  ambientCars: Array<{ x: number; y: number; angleDeg: number; color: string }>;
  roadWidth: number;
}

export interface IslandTerrainGeometry {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  summitCy: number;
  deepLagoonPath: string;
  reefPath: string;
  foamPath: string;
  shorePath: string;
  innerGrassPath: string;
  westHighlandPath: string;
  eastRidgePath: string;
  summitPlateauPath: string;
  lagoonCenter: { x: number; y: number };
  lagoonWithOutletPath: string;
  lagoonDeepPath: string;
  riverMouth: { x: number; y: number; dx: number; dy: number } | null;
  islets: Array<{
    path: string;
    x: number;
    y: number;
    r: number;
    hasSand: boolean;
    trees: number;
  }>;
  boats: Array<{ x: number; y: number; flip: boolean; scale: number }>;
  lighthousePos: { x: number; y: number };
  archetype: IslandArchetype;
  themeId: IslandThemeId;
  surfaceMode: SurfaceMode;
  riverVariant: RiverVariant;
  roadStyle: RoadStyle;
  hasRiver: boolean;
  hasWaterfall: boolean;
  hasAlpineLake: boolean;
  hasHarbor: boolean;
  hasCityGrid: boolean;
  hasFortWalls: boolean;
  hasSidePlateaus: boolean;
  fortWallPath: string | null;
  cityAvenues: string[];
  urbanLayout: UrbanCityLayout | null;
  summitCliffH: number;
  westCliffH: number;
  eastCliffH: number;
}

export interface IslandMapLayout {
  worldWidth: number;
  worldHeight: number;
  nodes: MapNodeLayout[];
  edges: MapEdgeLayout[];
  bridges: MapBridgeLayout[];
  stairs: MapStaircaseLayout[];
  riverPoints: Array<{ x: number; y: number }>;
  riverPath: string;
  waterfall: { x: number; topY: number; bottomY: number };
  harborPos: { x: number; y: number };
  islandCenterX: number;
  summitY: number;
  coastY: number;
  terrain: IslandTerrainGeometry;
  archetype: IslandArchetype;
  themeId: IslandThemeId;
}

export interface IslandLayoutOptions {
  theme?: IslandThemeConfig | null;
  themeId?: IslandThemeId | null;
  archetype?: IslandArchetype | null;
  disciplineName?: string;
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

// =========================================================
// PERFIS DE LAYOUT POR ARQUÉTIPO
// =========================================================

interface ArchetypeLayoutProfile {
  superExpX: number;
  superExpY: number;
  coastRoughnessScale: number;
  bastionHarmonic: number;
  summitRx: number;
  summitRy: number;
  westScaleX: number;
  westScaleY: number;
  eastScaleX: number;
  eastScaleY: number;
  westOffsetX: number;
  eastOffsetX: number;
  plateauCornerExp: number;
  plateauNoise: number;
  riverSwingA: number;
  riverSwingB: number;
  waterfallOffsetX: number;
  harborAngle: number;
  lighthouseAngle: number;
  wobbleAmp: number;
  curveBulge: number;
  curveBend: number;
  cycle: Array<{ xOff: number; dy: number }>;
}

const ARCHETYPE_PROFILES: Record<IslandArchetype, ArchetypeLayoutProfile> = {
  metropolis: {
    superExpX: 0.56,
    superExpY: 0.58,
    coastRoughnessScale: 0.22,
    bastionHarmonic: 0,
    summitRx: 460,
    summitRy: 175,
    westScaleX: 0.25,
    westScaleY: 0.22,
    eastScaleX: 0.23,
    eastScaleY: 0.21,
    westOffsetX: 0.47,
    eastOffsetX: 0.5,
    plateauCornerExp: 0.24,
    plateauNoise: 0,
    riverSwingA: -10,
    riverSwingB: 230,
    waterfallOffsetX: 120,
    harborAngle: 2.38,
    lighthouseAngle: 1.05,
    wobbleAmp: 0,
    curveBulge: 80,
    curveBend: 0,
    cycle: [
      { xOff: -420, dy: 240 },
      { xOff: 0, dy: 0 },
      { xOff: 420, dy: 0 },
      { xOff: 420, dy: 240 },
      { xOff: 0, dy: 0 },
      { xOff: -420, dy: 0 },
    ],
  },
  acropolis: {
    superExpX: 0.86,
    superExpY: 0.84,
    coastRoughnessScale: 0.75,
    bastionHarmonic: 0,
    summitRx: 475,
    summitRy: 228,
    westScaleX: 0.26,
    westScaleY: 0.23,
    eastScaleX: 0.26,
    eastScaleY: 0.23,
    westOffsetX: 0.46,
    eastOffsetX: 0.48,
    plateauCornerExp: 0.94,
    plateauNoise: 0.045,
    riverSwingA: -26,
    riverSwingB: 290,
    waterfallOffsetX: 126,
    harborAngle: 2.3,
    lighthouseAngle: 1.18,
    wobbleAmp: 36,
    curveBulge: 150,
    curveBend: 38,
    cycle: [
      { xOff: -460, dy: 176 },
      { xOff: -120, dy: 62 },
      { xOff: 280, dy: 74 },
      { xOff: 490, dy: 168 },
      { xOff: 165, dy: 66 },
      { xOff: -260, dy: 72 },
    ],
  },
  fortress: {
    superExpX: 0.74,
    superExpY: 0.76,
    coastRoughnessScale: 0.72,
    bastionHarmonic: 0.042,
    summitRx: 455,
    summitRy: 224,
    westScaleX: 0.27,
    westScaleY: 0.24,
    eastScaleX: 0.25,
    eastScaleY: 0.22,
    westOffsetX: 0.45,
    eastOffsetX: 0.49,
    plateauCornerExp: 0.78,
    plateauNoise: 0.036,
    riverSwingA: -34,
    riverSwingB: 285,
    waterfallOffsetX: 112,
    harborAngle: 2.36,
    lighthouseAngle: 1.1,
    wobbleAmp: 28,
    curveBulge: 135,
    curveBend: 30,
    cycle: [
      { xOff: -490, dy: 175 },
      { xOff: 260, dy: 72 },
      { xOff: -300, dy: 145 },
      { xOff: 470, dy: 96 },
      { xOff: -160, dy: 112 },
      { xOff: 310, dy: 82 },
    ],
  },
  archipelago_inner: {
    superExpX: 0.84,
    superExpY: 0.82,
    coastRoughnessScale: 1.28,
    bastionHarmonic: 0,
    summitRx: 425,
    summitRy: 210,
    westScaleX: 0.24,
    westScaleY: 0.22,
    eastScaleX: 0.22,
    eastScaleY: 0.2,
    westOffsetX: 0.44,
    eastOffsetX: 0.49,
    plateauCornerExp: 1.0,
    plateauNoise: 0.088,
    riverSwingA: -58,
    riverSwingB: 350,
    waterfallOffsetX: 108,
    harborAngle: 2.28,
    lighthouseAngle: 1.16,
    wobbleAmp: 68,
    curveBulge: 178,
    curveBend: 56,
    cycle: [
      { xOff: -500, dy: 182 },
      { xOff: 90, dy: 64 },
      { xOff: 480, dy: 78 },
      { xOff: -140, dy: 158 },
      { xOff: 390, dy: 74 },
      { xOff: -420, dy: 76 },
    ],
  },
  highlands: {
    superExpX: 0.82,
    superExpY: 0.8,
    coastRoughnessScale: 1.0,
    bastionHarmonic: 0,
    summitRx: 465,
    summitRy: 228,
    westScaleX: 0.29,
    westScaleY: 0.25,
    eastScaleX: 0.26,
    eastScaleY: 0.23,
    westOffsetX: 0.44,
    eastOffsetX: 0.48,
    plateauCornerExp: 1.0,
    plateauNoise: 0.085,
    riverSwingA: -22,
    riverSwingB: 310,
    waterfallOffsetX: 114,
    harborAngle: 2.34,
    lighthouseAngle: 1.14,
    wobbleAmp: 58,
    curveBulge: 160,
    curveBend: 44,
    cycle: [
      { xOff: -480, dy: 180 },
      { xOff: -60, dy: 58 },
      { xOff: 430, dy: 76 },
      { xOff: 550, dy: 165 },
      { xOff: 110, dy: 68 },
      { xOff: -360, dy: 72 },
    ],
  },
  heritage: {
    superExpX: 0.82,
    superExpY: 0.81,
    coastRoughnessScale: 0.92,
    bastionHarmonic: 0,
    summitRx: 445,
    summitRy: 218,
    westScaleX: 0.26,
    westScaleY: 0.23,
    eastScaleX: 0.24,
    eastScaleY: 0.21,
    westOffsetX: 0.45,
    eastOffsetX: 0.5,
    plateauCornerExp: 0.92,
    plateauNoise: 0.068,
    riverSwingA: -28,
    riverSwingB: 300,
    waterfallOffsetX: 116,
    harborAngle: 2.32,
    lighthouseAngle: 1.12,
    wobbleAmp: 46,
    curveBulge: 152,
    curveBend: 42,
    cycle: [
      { xOff: -440, dy: 176 },
      { xOff: -95, dy: 62 },
      { xOff: 365, dy: 78 },
      { xOff: 500, dy: 162 },
      { xOff: 135, dy: 66 },
      { xOff: -330, dy: 74 },
    ],
  },
};

function resolveLayoutTheme(
  seedKey: string,
  options?: IslandLayoutOptions | IslandThemeConfig | IslandArchetype
): {
  theme: IslandThemeConfig;
  archetype: IslandArchetype;
  terrainProfile: IslandThemeConfig['terrain'];
} {
  let theme: IslandThemeConfig | null = null;
  let forcedArchetype: IslandArchetype | null = null;

  if (typeof options === 'string') {
    forcedArchetype = options;
  } else if (options && 'palette' in options && 'terrain' in options) {
    theme = options;
  } else if (options) {
    if (options.theme) {
      theme = options.theme;
    } else if (options.themeId) {
      theme = getIslandThemeById(options.themeId);
    } else if (options.disciplineName) {
      theme = detectIslandTheme(options.disciplineName);
    }
    if (options.archetype) {
      forcedArchetype = options.archetype;
    }
  }

  if (!theme) {
    theme = detectIslandTheme(seedKey || 'default');
  }

  const archetype = forcedArchetype || theme.archetype;
  const terrainProfile =
    forcedArchetype && forcedArchetype !== theme.archetype
      ? { ...ARCHETYPE_DEFAULTS[forcedArchetype] }
      : theme.terrain;

  return { theme, archetype, terrainProfile };
}

// === GEOMETRIA COMPARTILHADA ===

function sampleCubic(
  p0: { x: number; y: number },
  c1: { x: number; y: number },
  c2: { x: number; y: number },
  p3: { x: number; y: number },
  steps = 30
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push({
      x:
        mt * mt * mt * p0.x +
        3 * mt * mt * t * c1.x +
        3 * mt * t * t * c2.x +
        t * t * t * p3.x,
      y:
        mt * mt * mt * p0.y +
        3 * mt * mt * t * c1.y +
        3 * mt * t * t * c2.y +
        t * t * t * p3.y,
    });
  }
  return pts;
}

function samplePolyline(
  vertices: Array<{ x: number; y: number }>,
  stepPx = 28
): Array<{ x: number; y: number }> {
  if (vertices.length < 2) return vertices;
  const out: Array<{ x: number; y: number }> = [vertices[0]];
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i];
    const b = vertices[i + 1];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / stepPx));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function verticesToRoundedCornerPath(
  vertices: Array<{ x: number; y: number }>,
  cornerRadius = 22
): string {
  if (vertices.length < 2) return '';
  if (vertices.length === 2) {
    return `M ${Math.round(vertices[0].x)} ${Math.round(vertices[0].y)} L ${Math.round(
      vertices[1].x
    )} ${Math.round(vertices[1].y)}`;
  }

  let d = `M ${Math.round(vertices[0].x * 10) / 10} ${Math.round(vertices[0].y * 10) / 10}`;
  for (let i = 1; i < vertices.length - 1; i++) {
    const prev = vertices[i - 1];
    const curr = vertices[i];
    const next = vertices[i + 1];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l2 = Math.hypot(v2x, v2y) || 1;

    const r = Math.min(cornerRadius, l1 * 0.4, l2 * 0.4);
    const p1x = curr.x + (v1x / l1) * r;
    const p1y = curr.y + (v1y / l1) * r;
    const p2x = curr.x + (v2x / l2) * r;
    const p2y = curr.y + (v2y / l2) * r;

    d += ` L ${Math.round(p1x * 10) / 10} ${Math.round(p1y * 10) / 10}`;
    d += ` Q ${Math.round(curr.x * 10) / 10} ${Math.round(curr.y * 10) / 10}, ${
      Math.round(p2x * 10) / 10
    } ${Math.round(p2y * 10) / 10}`;
  }
  const last = vertices[vertices.length - 1];
  d += ` L ${Math.round(last.x * 10) / 10} ${Math.round(last.y * 10) / 10}`;
  return d;
}

function pointsToSvgPath(pts: Array<{ x: number; y: number }>): string {
  if (!pts.length) return '';
  const cmds: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const px = Math.round(pts[i].x * 10) / 10;
    const py = Math.round(pts[i].y * 10) / 10;
    if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
    cmds.push((cmds.length === 0 ? 'M ' : 'L ') + px + ' ' + py);
  }
  return cmds.join(' ');
}

function closedPointsToSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 3) return '';
  let d = '';
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    const midX = (p0.x + p1.x) / 2;
    const midY = (p0.y + p1.y) / 2;
    if (i === 0) {
      const prev = pts[pts.length - 1];
      d += `M ${(prev.x + p0.x) / 2} ${(prev.y + p0.y) / 2} `;
    }
    d += `Q ${p0.x} ${p0.y}, ${midX} ${midY} `;
  }
  return d + 'Z';
}

function getAsymmetricCoastPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  scaleMod = 1,
  profile: ArchetypeLayoutProfile = ARCHETYPE_PROFILES.highlands
): Array<{ x: number; y: number }> {
  const steps = 52;
  const pts: Array<{ x: number; y: number }> = [];
  const rScale = profile.coastRoughnessScale;

  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const swCove =
      Math.exp(-Math.pow(angle - 2.38, 2) * 5.5) *
      -0.095 *
      Math.min(1.15, Math.max(0.35, rScale));
    const seCape = Math.exp(-Math.pow(angle - 0.72, 2) * 6.0) * 0.08 * rScale;
    const nwHeadland = Math.exp(-Math.pow(angle - 3.92, 2) * 5.0) * 0.072 * rScale;
    const neBay = Math.exp(-Math.pow(angle - 5.58, 2) * 5.5) * -0.082 * rScale;
    const bastion = profile.bastionHarmonic
      ? Math.cos(angle * 6) * profile.bastionHarmonic
      : 0;

    const wobble =
      1 +
      swCove +
      seCape +
      nwHeadland +
      neBay +
      bastion +
      Math.sin(angle * 3 + seed) * 0.048 * rScale +
      Math.cos(angle * 5 - seed * 0.9) * 0.03 * rScale +
      Math.sin(angle * 9 + seed * 1.4) * 0.014 * rScale;

    const superCos = Math.sign(cosA) * Math.pow(Math.abs(cosA), profile.superExpX);
    const superSin = Math.sign(sinA) * Math.pow(Math.abs(sinA), profile.superExpY);

    pts.push({
      x: cx + superCos * rx * scaleMod * wobble,
      y: cy + superSin * ry * scaleMod * wobble,
    });
  }
  return pts;
}

function getOrganicBlobPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  steps = 40,
  cornerExp = 1.0,
  noiseAmp = 0.085,
  bastionAmp = 0
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    const w =
      1 +
      Math.sin(a * 3 + seed) * noiseAmp +
      Math.cos(a * 5 - seed) * (noiseAmp * 0.58) +
      (bastionAmp ? Math.cos(a * 6) * bastionAmp : 0);

    const sx = cornerExp === 1 ? cosA : Math.sign(cosA) * Math.pow(Math.abs(cosA), cornerExp);
    const sy = cornerExp === 1 ? sinA : Math.sign(sinA) * Math.pow(Math.abs(sinA), cornerExp);

    pts.push({
      x: cx + sx * rx * w,
      y: cy + sy * ry * w,
    });
  }
  return pts;
}

function scalePolygonAround(
  pts: Array<{ x: number; y: number }>,
  cx: number,
  cy: number,
  scale: number
): Array<{ x: number; y: number }> {
  return pts.map((p) => ({
    x: cx + (p.x - cx) * scale,
    y: cy + (p.y - cy) * scale,
  }));
}

function getSegmentIntersection(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number }
): { x: number; y: number; t: number } | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;

  const u = ((c.x - a.x) * rY - (c.y - a.y) * rX) / denom;
  const t = ((c.x - a.x) * sY - (c.y - a.y) * sX) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: a.x + t * rX, y: a.y + t * rY, t };
  }
  return null;
}

function isPointInPolygon(
  pt: { x: number; y: number },
  poly: Array<{ x: number; y: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function minDistToPolygon(
  pt: { x: number; y: number },
  poly: Array<{ x: number; y: number }>
): number {
  let best = Infinity;
  for (const p of poly) {
    const d = Math.hypot(pt.x - p.x, pt.y - p.y);
    if (d < best) best = d;
  }
  return best;
}

function clampNodeInsideLand(
  x: number,
  y: number,
  cx: number,
  cy: number,
  innerGrassPts: Array<{ x: number; y: number }>,
  margin = 68
): { x: number; y: number } {
  let cur = { x, y };
  for (let iter = 0; iter < 8; iter++) {
    const inside = isPointInPolygon(cur, innerGrassPts);
    const dist = minDistToPolygon(cur, innerGrassPts);
    if (inside && dist >= margin) return cur;
    cur = {
      x: cur.x + (cx - cur.x) * 0.12,
      y: cur.y + (cy - cur.y) * 0.12,
    };
  }
  return cur;
}

function findSouthRimY(poly: Array<{ x: number; y: number }>, targetX: number): number {
  let maxY = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((a.x <= targetX && b.x >= targetX) || (b.x <= targetX && a.x >= targetX)) {
      const dx = b.x - a.x;
      if (Math.abs(dx) < 1e-6) continue;
      const t = (targetX - a.x) / dx;
      if (t >= 0 && t <= 1) {
        const y = a.y + t * (b.y - a.y);
        if (y > maxY) maxY = y;
      }
    }
  }
  return Number.isFinite(maxY) ? maxY : 610;
}

function findRiverCoastMouth(
  riverPoints: Array<{ x: number; y: number }>,
  coastPts: Array<{ x: number; y: number }>
): { x: number; y: number; dx: number; dy: number } | null {
  for (let i = 0; i < riverPoints.length - 1; i++) {
    const a = riverPoints[i];
    const b = riverPoints[i + 1];
    for (let j = 0; j < coastPts.length; j++) {
      const c = coastPts[j];
      const d = coastPts[(j + 1) % coastPts.length];
      const hit = getSegmentIntersection(a, b, c, d);
      if (hit) {
        const rX = b.x - a.x;
        const rY = b.y - a.y;
        const len = Math.hypot(rX, rY) || 1;
        return { x: hit.x, y: hit.y, dx: rX / len, dy: rY / len };
      }
    }
  }
  return null;
}

function getCoastPointAtAngle(
  cx: number,
  cy: number,
  shorePts: Array<{ x: number; y: number }>,
  targetAngle: number
): { x: number; y: number } {
  const norm = ((targetAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  let best = shorePts[0];
  let bestDiff = Infinity;
  for (const p of shorePts) {
    const a = ((Math.atan2(p.y - cy, p.x - cx) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const diff = Math.min(Math.abs(a - norm), Math.PI * 2 - Math.abs(a - norm));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = p;
    }
  }
  return best;
}

// =========================================================
// MOTOR DE GRADE URBANA (METROPOLIS: BEIRA-MAR, QUARTEIRÕES 2.5D & BAIRROS ÚNICOS)
// =========================================================
function buildUrbanCityLayout(params: {
  cx: number;
  cy: number;
  xCols: number[];
  yRows: number[];
  innerGrassPts: Array<{ x: number; y: number }>;
  summitPts: Array<{ x: number; y: number }>;
  lighthousePos: { x: number; y: number };
  harborPos: { x: number; y: number };
  theme: IslandThemeConfig;
  activeNodeCoords: Array<{ x: number; y: number }>;
  routePoints: Array<{ x: number; y: number }>;
}): UrbanCityLayout {
  const {
    cx,
    cy,
    xCols,
    yRows,
    innerGrassPts,
    summitPts,
    lighthousePos,
    harborPos,
    theme,
    activeNodeCoords,
    routePoints,
  } = params;

  // Avenida Beira-Mar fechada acompanhando o contorno interno da ilha
  const ringRoadPts = scalePolygonAround(innerGrassPts, cx, cy, 0.93);
  const ringRoadPath = closedPointsToSmoothPath(ringRoadPts);

  const isInsideRing = (x: number, y: number, margin = 4) => {
    const pt = { x, y };
    if (!isPointInPolygon(pt, ringRoadPts)) return false;
    if (margin > 0 && minDistToPolygon(pt, ringRoadPts) < margin) return false;
    if (isPointInPolygon(pt, summitPts)) return false;
    if (isPointInPolygon({ x, y: y - 34 }, summitPts)) return false;
    return true;
  };

  const isPointOnActiveRoute = (x: number, y: number, tol = 28) =>
    routePoints.some((rp) => Math.hypot(rp.x - x, rp.y - y) <= tol) ||
    activeNodeCoords.some((n) => Math.hypot(n.x - x, n.y - y) <= tol);

  const gridRoads: string[] = [];
  const ambientCars: Array<{ x: number; y: number; angleDeg: number; color: string }> = [];
  const carColors = ['#f8fafc', '#f59e0b', '#38bdf8', '#ef4444', '#e2e8f0'];

  // Ruas horizontais fundidas na linha central da Avenida Beira-Mar (recorte limpo sem emendas)
  const minX = xCols[0] - 280;
  const maxX = xCols[xCols.length - 1] + 280;
  const pushHorizontalRoad = (sX: number, eX: number, y: number) => {
    if (eX - sX < 140) return;
    const extStart = !isPointInPolygon({ x: sX - 24, y }, ringRoadPts) ? sX - 24 : sX;
    const extEnd = !isPointInPolygon({ x: eX + 24, y }, ringRoadPts) ? eX + 24 : eX;
    gridRoads.push(
      `M ${Math.round(extStart)} ${Math.round(y)} L ${Math.round(extEnd)} ${Math.round(y)}`
    );
  };

  for (let rIdx = 0; rIdx < yRows.length; rIdx++) {
    const y = yRows[rIdx];
    let segStart: number | null = null;
    let lastValid = minX;
    for (let x = minX; x <= maxX; x += 12) {
      if (isInsideRing(x, y, 0)) {
        if (segStart === null) segStart = x;
        lastValid = x;
      } else if (segStart !== null) {
        pushHorizontalRoad(segStart, lastValid, y);
        segStart = null;
      }
    }
    if (segStart !== null) pushHorizontalRoad(segStart, lastValid, y);
  }

  // Avenidas verticais fundidas na linha central da Avenida Beira-Mar
  const minY = Math.min(...yRows) - 280;
  const maxY = Math.max(...yRows) + 280;
  const pushVerticalRoad = (x: number, sY: number, eY: number) => {
    if (eY - sY < 120) return;
    const extStart = !isPointInPolygon({ x, y: sY - 24 }, ringRoadPts) ? sY - 24 : sY;
    const extEnd = !isPointInPolygon({ x, y: eY + 24 }, ringRoadPts) ? eY + 24 : eY;
    gridRoads.push(
      `M ${Math.round(x)} ${Math.round(extStart)} L ${Math.round(x)} ${Math.round(extEnd)}`
    );
  };

  for (let cIdx = 0; cIdx < xCols.length; cIdx++) {
    const x = xCols[cIdx];
    let segStart: number | null = null;
    let lastValid = minY;
    for (let y = minY; y <= maxY; y += 12) {
      if (isInsideRing(x, y, 0)) {
        if (segStart === null) segStart = y;
        lastValid = y;
      } else if (segStart !== null) {
        pushVerticalRoad(x, segStart, lastValid);
        segStart = null;
      }
    }
    if (segStart !== null) pushVerticalRoad(x, segStart, lastValid);
  }

  // Cruzamentos (faixas de pedestres e semáforos APENAS onde a rota principal passa!)
  const intersections: UrbanIntersectionLayout[] = [];
  for (let r = 0; r < yRows.length; r++) {
    for (let c = 0; c < xCols.length; c++) {
      const ix = xCols[c];
      const iy = yRows[r];
      if (!isInsideRing(ix, iy, 12)) continue;

      const hasNorth = isInsideRing(ix, iy - 64, 4);
      const hasSouth = isInsideRing(ix, iy + 64, 4);
      const hasWest = isInsideRing(ix - 64, iy, 4);
      const hasEast = isInsideRing(ix + 64, iy, 4);

      const ways = [hasNorth, hasSouth, hasWest, hasEast].filter(Boolean).length;
      if (ways < 2) continue;

      const isOnRoute = isPointOnActiveRoute(ix, iy, 32);
      const isNodeSpot = activeNodeCoords.some((n) => Math.hypot(n.x - ix, n.y - iy) < 28);

      intersections.push({
        id: `int-${r}-${c}`,
        x: ix,
        y: iy,
        hasNorth,
        hasSouth,
        hasWest,
        hasEast,
        isOnRoute,
        hasTrafficLight: isOnRoute && (ways >= 3 || isNodeSpot),
      });
    }
  }

  // Carros sutis circulando nas ruas de bairro (longe de nós e cruzamentos)
  const sortedY = [...yRows].sort((a, b) => a - b);
  let carSeed = 17 + theme.order * 13;
  for (let r = 0; r < sortedY.length; r++) {
    for (let c = 0; c < xCols.length - 1; c++) {
      carSeed = (carSeed * 1664525 + 1013904223) >>> 0;
      if (carSeed % 3 !== 0) continue;
      const mx = (xCols[c] + xCols[c + 1]) / 2 + ((carSeed % 60) - 30);
      const my = sortedY[r] + (carSeed % 2 === 0 ? -6 : 6);
      if (!isInsideRing(mx, my, 24)) continue;
      if (isPointOnActiveRoute(mx, my, 46)) continue;
      ambientCars.push({
        x: mx,
        y: my,
        angleDeg: carSeed % 2 === 0 ? 0 : 180,
        color: carColors[carSeed % carColors.length],
      });
    }
  }

  // Coleta todos os lotes disponíveis com coordenadas (linha, coluna) para distribuir sem repetição
  interface RawSlot {
    id: string;
    row: number;
    col: number;
    x: number;
    y: number;
    w: number;
    h: number;
    isSide: boolean;
  }

  const slots: RawSlot[] = [];
  const padX = 38;
  const padY = 34;

  for (let r = 0; r < sortedY.length - 1; r++) {
    const y1 = sortedY[r] + padY;
    const y2 = sortedY[r + 1] - padY;
    const h = y2 - y1;
    if (h < 95) continue;

    for (let c = 0; c < xCols.length - 1; c++) {
      const x1 = xCols[c] + padX;
      const x2 = xCols[c + 1] - padX;
      const w = x2 - x1;
      if (w < 140) continue;

      const corners = [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
        { x: x1, y: y2 },
        { x: x2, y: y2 },
        { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
      ];

      const valid = corners.every(
        (pt) =>
          isPointInPolygon(pt, ringRoadPts) &&
          minDistToPolygon(pt, ringRoadPts) >= 24 &&
          !isPointInPolygon(pt, summitPts) &&
          !isPointInPolygon({ x: pt.x, y: pt.y - 32 }, summitPts)
      );
      if (!valid) continue;

      const bcx = (x1 + x2) / 2;
      const bcy = (y1 + y2) / 2;
      if (Math.hypot(bcx - lighthousePos.x, bcy - lighthousePos.y) < 120) continue;
      const hitsNode = activeNodeCoords.some(
        (n) => n.x > x1 - 16 && n.x < x2 + 16 && n.y > y1 - 16 && n.y < y2 + 16
      );
      if (hitsNode) continue;

      slots.push({ id: `blk-${r}-${c}`, row: r, col: c + 1, x: x1, y: y1, w, h, isSide: false });
    }

    // Lotes laterais compactos encostados na Avenida Beira-Mar
    const sidePairs: Array<{ x1: number; x2: number; col: number; sIdx: number }> = [
      { x1: xCols[0] - 210, x2: xCols[0] - padX, col: 0, sIdx: 0 },
      { x1: xCols[xCols.length - 1] + padX, x2: xCols[xCols.length - 1] + 210, col: xCols.length, sIdx: 1 },
    ];
    for (const sp of sidePairs) {
      const w = sp.x2 - sp.x1;
      if (w < 120) continue;
      const corners = [
        { x: sp.x1, y: y1 },
        { x: sp.x2, y: y1 },
        { x: sp.x1, y: y2 },
        { x: sp.x2, y: y2 },
      ];
      const valid = corners.every(
        (pt) =>
          isPointInPolygon(pt, ringRoadPts) &&
          minDistToPolygon(pt, ringRoadPts) >= 24 &&
          !isPointInPolygon(pt, summitPts)
      );
      if (!valid) continue;
      const hitsNode = activeNodeCoords.some(
        (n) => n.x > sp.x1 - 16 && n.x < sp.x2 + 16 && n.y > y1 - 16 && n.y < y2 + 16
      );
      if (hitsNode) continue;
      slots.push({
        id: `blk-side-${r}-${sp.sIdx}`,
        row: r,
        col: sp.col,
        x: sp.x1,
        y: y1,
        w,
        h,
        isSide: true,
      });
    }
  }

  // Atribui MARCOS ÚNICOS (máx 1 Shopping, 1 Cinema, 1 Quadra, 1 Parque Central) em posições espalhadas
  const kindByCoord = new Map<string, UrbanBlockKind>();
  const assignedById = new Map<string, UrbanBlockKind>();

  const mainSlots = slots.filter((s) => !s.isSide);
  const uniqueLandmarks: UrbanBlockKind[] =
    theme.id === 'it_tech'
      ? ['central_park']
      : theme.id === 'traffic_law'
      ? ['ctb_driving_school', 'central_park', 'shopping', 'sports_court']
      : ['central_park', 'shopping', 'cinema', 'sports_court'];

  if (mainSlots.length > 0) {
    const stride = Math.max(2, Math.floor(mainSlots.length / uniqueLandmarks.length));
    for (let i = 0; i < uniqueLandmarks.length; i++) {
      const target = mainSlots[(i * stride + (i % 2)) % mainSlots.length];
      if (target && !assignedById.has(target.id)) {
        assignedById.set(target.id, uniqueLandmarks[i]);
        kindByCoord.set(`${target.row}:${target.col}`, uniqueLandmarks[i]);
      }
    }
  }

  // Preenche demais quarteirões com bairros variados SEM repetir vizinho (esquerda ou cima)
  const fillerPool: UrbanBlockKind[] =
    theme.id === 'it_tech'
      ? ['cyber_datacenter', 'corporate_towers', 'mixed_midrise', 'commercial_plaza']
      : [
          'corporate_towers',
          'mixed_midrise',
          'corner_cafe_plaza',
          'commercial_plaza',
          'residential_condo',
          'bank_branch',
        ];

  const sidePool: UrbanBlockKind[] =
    theme.id === 'it_tech'
      ? ['cyber_datacenter', 'corporate_towers']
      : ['corner_cafe_plaza', 'mixed_midrise', 'bank_branch', 'corporate_towers'];

  let pickSeed = 91 + theme.order * 37;
  const blocks: UrbanBlockLayout[] = slots.map((slot, idx) => {
    let kind = assignedById.get(slot.id);
    if (!kind) {
      const pool = slot.isSide ? sidePool : fillerPool;
      const leftKind = kindByCoord.get(`${slot.row}:${slot.col - 1}`);
      const topKind = kindByCoord.get(`${slot.row - 1}:${slot.col}`);
      const diagKind = kindByCoord.get(`${slot.row - 1}:${slot.col - 1}`);

      pickSeed = (pickSeed * 1664525 + 1013904223) >>> 0;
      const start = pickSeed % pool.length;
      kind = pool[start];
      for (let off = 0; off < pool.length; off++) {
        const cand = pool[(start + off) % pool.length];
        if (cand !== leftKind && cand !== topKind && cand !== diagKind) {
          kind = cand;
          break;
        }
      }
      kindByCoord.set(`${slot.row}:${slot.col}`, kind);
    }

    return {
      id: slot.id,
      x: slot.x,
      y: slot.y,
      w: slot.w,
      h: slot.h,
      kind,
      variant: idx + theme.order,
    };
  });

  // Árvores arborizando a calçada externa da Avenida Beira-Mar
  const outerTreeRing = scalePolygonAround(innerGrassPts, cx, cy, 0.962);
  const boulevardTrees: Array<{ x: number; y: number; r: number }> = [];
  for (let i = 0; i < outerTreeRing.length; i += 2) {
    const pt = outerTreeRing[i];
    if (isPointInPolygon(pt, summitPts)) continue;
    if (Math.hypot(pt.x - cx, pt.y - (summitPts[0]?.y || 400)) < 210 && pt.y < cy - 280) continue;
    if (Math.hypot(pt.x - lighthousePos.x, pt.y - lighthousePos.y) < 110) continue;
    if (Math.hypot(pt.x - harborPos.x, pt.y - harborPos.y) < 130) continue;
    boulevardTrees.push({
      x: pt.x,
      y: pt.y,
      r: 13 + (i % 3) * 2.5,
    });
  }

  return {
    ringRoadPath,
    gridRoads,
    intersections,
    blocks,
    boulevardTrees,
    ambientCars,
    roadWidth: 26,
  };
}

function buildRiverGeometry(
  cx: number,
  summitPts: Array<{ x: number; y: number }>,
  worldHeight: number,
  worldWidth: number,
  profile: ArchetypeLayoutProfile,
  riverVariant: RiverVariant
): {
  riverPoints: Array<{ x: number; y: number }>;
  riverPath: string;
  waterfall: { x: number; topY: number; bottomY: number };
  lagoonCenter: { x: number; y: number };
  lagoonWithOutletPath: string;
  lagoonDeepPath: string;
  hasRiver: boolean;
  hasWaterfall: boolean;
  hasLagoon: boolean;
} {
  if (riverVariant === 'none') {
    return {
      riverPoints: [],
      riverPath: '',
      waterfall: { x: cx, topY: 0, bottomY: 0 },
      lagoonCenter: { x: cx, y: 0 },
      lagoonWithOutletPath: '',
      lagoonDeepPath: '',
      hasRiver: false,
      hasWaterfall: false,
      hasLagoon: false,
    };
  }

  if (riverVariant === 'urban_canal') {
    const startX = cx + 240;
    const rimY = findSouthRimY(summitPts, startX);
    const topY = rimY + 46;
    const spanY = Math.max(600, worldHeight - topY);

    const p0 = { x: startX, y: topY };
    const p1 = { x: startX + 75, y: topY + spanY * 0.42 };
    const p2 = { x: startX + 260, y: topY + spanY * 0.72 };
    const pEnd = {
      x: worldWidth - 80,
      y: Math.min(worldHeight - 260, topY + spanY * 0.84),
    };

    const seg1 = sampleCubic(
      p0,
      { x: p0.x + 15, y: p0.y + spanY * 0.14 },
      { x: p1.x - 15, y: p1.y - spanY * 0.14 },
      p1,
      16
    );
    const seg2 = sampleCubic(
      p1,
      { x: p1.x + 55, y: p1.y + spanY * 0.1 },
      { x: p2.x - 55, y: p2.y - spanY * 0.1 },
      p2,
      16
    );
    const seg3 = sampleCubic(
      p2,
      { x: p2.x + 110, y: p2.y + spanY * 0.04 },
      { x: pEnd.x - 120, y: pEnd.y - spanY * 0.03 },
      pEnd,
      16
    );

    const riverPoints = [...seg1, ...seg2.slice(1), ...seg3.slice(1)];
    return {
      riverPoints,
      riverPath: pointsToSvgPath(riverPoints),
      waterfall: { x: startX, topY: topY - 4, bottomY: topY },
      lagoonCenter: { x: startX, y: topY - 6 },
      lagoonWithOutletPath: '',
      lagoonDeepPath: '',
      hasRiver: true,
      hasWaterfall: false,
      hasLagoon: false,
    };
  }

  if (riverVariant === 'west_meander' || riverVariant === 'oasis_stream') {
    const wfX = cx - profile.waterfallOffsetX;
    const rimY = findSouthRimY(summitPts, wfX);
    const wfTopY = rimY - 2;
    const wfBottomY = rimY + 28;

    const lx = wfX - 64;
    const ly = rimY - 122;
    const lagoonCenter = { x: lx, y: ly };

    const lagoonWithOutletPath = `
      M ${wfX + 13} ${rimY + 2}
      C ${wfX + 16} ${rimY - 30}, ${lx + 82} ${ly + 58}, ${lx + 78} ${ly + 8}
      C ${lx + 74} ${ly - 42}, ${lx + 18} ${ly - 58}, ${lx - 28} ${ly - 46}
      C ${lx - 80} ${ly - 34}, ${lx - 98} ${ly + 4}, ${lx - 76} ${ly + 36}
      C ${lx - 54} ${ly + 64}, ${wfX - 28} ${rimY - 52}, ${wfX - 16} ${rimY - 22}
      C ${wfX - 14} ${rimY - 10}, ${wfX - 13} ${rimY - 2}, ${wfX - 13} ${rimY + 2}
      Z
    `;

    const lagoonDeepPath = `
      M ${lx + 46} ${ly + 4}
      C ${lx + 44} ${ly - 26}, ${lx + 8} ${ly - 34}, ${lx - 24} ${ly - 26}
      C ${lx - 56} ${ly - 18}, ${lx - 64} ${ly + 6}, ${lx - 48} ${ly + 24}
      C ${lx - 30} ${ly + 40}, ${lx + 18} ${ly + 36}, ${lx + 38} ${ly + 24}
      C ${lx + 46} ${ly + 18}, ${lx + 47} ${ly + 12}, ${lx + 46} ${ly + 4}
      Z
    `;

    const spanY = Math.max(600, worldHeight - wfBottomY);
    const p0 = { x: wfX, y: wfBottomY };
    const p1 = { x: cx + 28, y: wfBottomY + spanY * 0.34 };
    const p2 = { x: cx - 320, y: wfBottomY + spanY * 0.64 };
    const pEnd = {
      x: 90,
      y: Math.min(worldHeight - 300, wfBottomY + spanY * 0.8),
    };

    const seg1 = sampleCubic(
      p0,
      { x: wfX + 22, y: wfBottomY + spanY * 0.14 },
      { x: p1.x + 18, y: p1.y - spanY * 0.12 },
      p1,
      18
    );
    const seg2 = sampleCubic(
      p1,
      { x: p1.x - 18, y: p1.y + spanY * 0.12 },
      { x: p2.x + 115, y: p2.y - spanY * 0.1 },
      p2,
      18
    );
    const seg3 = sampleCubic(
      p2,
      { x: p2.x - 115, y: p2.y + spanY * 0.1 },
      { x: pEnd.x + 180, y: pEnd.y - spanY * 0.04 },
      pEnd,
      18
    );

    const riverPoints = [...seg1, ...seg2.slice(1), ...seg3.slice(1)];
    return {
      riverPoints,
      riverPath: pointsToSvgPath(riverPoints),
      waterfall: { x: wfX, topY: wfTopY, bottomY: wfBottomY },
      lagoonCenter,
      lagoonWithOutletPath,
      lagoonDeepPath,
      hasRiver: true,
      hasWaterfall: true,
      hasLagoon: true,
    };
  }

  if (riverVariant === 'central_cascade') {
    const wfX = cx + 72;
    const rimY = findSouthRimY(summitPts, wfX);
    const wfTopY = rimY - 2;
    const wfBottomY = rimY + 28;

    const lx = wfX + 58;
    const ly = rimY - 120;
    const lagoonCenter = { x: lx, y: ly };

    const lagoonWithOutletPath = `
      M ${wfX - 13} ${rimY + 2}
      C ${wfX - 16} ${rimY - 30}, ${lx - 82} ${ly + 58}, ${lx - 78} ${ly + 8}
      C ${lx - 74} ${ly - 42}, ${lx - 18} ${ly - 58}, ${lx + 28} ${ly - 46}
      C ${lx + 80} ${ly - 34}, ${lx + 98} ${ly + 4}, ${lx + 76} ${ly + 36}
      C ${lx + 54} ${ly + 64}, ${wfX + 28} ${rimY - 52}, ${wfX + 16} ${rimY - 22}
      C ${wfX + 14} ${rimY - 10}, ${wfX + 13} ${rimY - 2}, ${wfX + 13} ${rimY + 2}
      Z
    `;

    const lagoonDeepPath = `
      M ${lx - 46} ${ly + 4}
      C ${lx - 44} ${ly - 26}, ${lx - 8} ${ly - 34}, ${lx + 24} ${ly - 26}
      C ${lx + 56} ${ly - 18}, ${lx + 64} ${ly + 6}, ${lx + 48} ${ly + 24}
      C ${lx + 30} ${ly + 40}, ${lx - 18} ${ly + 36}, ${lx - 38} ${ly + 24}
      C ${lx - 46} ${ly + 18}, ${lx - 47} ${ly + 12}, ${lx - 46} ${ly + 4}
      Z
    `;

    const spanY = Math.max(600, worldHeight - wfBottomY);
    const p0 = { x: wfX, y: wfBottomY };
    const p1 = { x: cx - 125, y: wfBottomY + spanY * 0.36 };
    const p2 = { x: cx + 120, y: wfBottomY + spanY * 0.7 };
    const pEnd = { x: cx + 30, y: worldHeight - 35 };

    const seg1 = sampleCubic(
      p0,
      { x: wfX - 40, y: wfBottomY + spanY * 0.14 },
      { x: p1.x - 10, y: p1.y - spanY * 0.12 },
      p1,
      18
    );
    const seg2 = sampleCubic(
      p1,
      { x: p1.x + 25, y: p1.y + spanY * 0.14 },
      { x: p2.x - 45, y: p2.y - spanY * 0.12 },
      p2,
      18
    );
    const seg3 = sampleCubic(
      p2,
      { x: p2.x + 25, y: p2.y + spanY * 0.12 },
      { x: pEnd.x + 30, y: pEnd.y - spanY * 0.08 },
      pEnd,
      16
    );

    const riverPoints = [...seg1, ...seg2.slice(1), ...seg3.slice(1)];
    return {
      riverPoints,
      riverPath: pointsToSvgPath(riverPoints),
      waterfall: { x: wfX, topY: wfTopY, bottomY: wfBottomY },
      lagoonCenter,
      lagoonWithOutletPath,
      lagoonDeepPath,
      hasRiver: true,
      hasWaterfall: true,
      hasLagoon: true,
    };
  }

  const wfX = cx + profile.waterfallOffsetX;
  const rimY = findSouthRimY(summitPts, wfX);
  const wfTopY = rimY - 2;
  const wfBottomY = rimY + 28;

  const lx = wfX + 64;
  const ly = rimY - 122;
  const lagoonCenter = { x: lx, y: ly };

  const lagoonWithOutletPath = `
    M ${wfX - 13} ${rimY + 2}
    C ${wfX - 16} ${rimY - 30}, ${lx - 82} ${ly + 58}, ${lx - 78} ${ly + 8}
    C ${lx - 74} ${ly - 42}, ${lx - 18} ${ly - 58}, ${lx + 28} ${ly - 46}
    C ${lx + 80} ${ly - 34}, ${lx + 98} ${ly + 4}, ${lx + 76} ${ly + 36}
    C ${lx + 54} ${ly + 64}, ${wfX + 28} ${rimY - 52}, ${wfX + 16} ${rimY - 22}
    C ${wfX + 14} ${rimY - 10}, ${wfX + 13} ${rimY - 2}, ${wfX + 13} ${rimY + 2}
    Z
  `;

  const lagoonDeepPath = `
    M ${lx - 46} ${ly + 4}
    C ${lx - 44} ${ly - 26}, ${lx - 8} ${ly - 34}, ${lx + 24} ${ly - 26}
    C ${lx + 56} ${ly - 18}, ${lx + 64} ${ly + 6}, ${lx + 48} ${ly + 24}
    C ${lx + 30} ${ly + 40}, ${lx - 18} ${ly + 36}, ${lx - 38} ${ly + 24}
    C ${lx - 46} ${ly + 18}, ${lx - 47} ${ly + 12}, ${lx - 46} ${ly + 4}
    Z
  `;

  const spanY = Math.max(600, worldHeight - wfBottomY);
  const p0 = { x: wfX, y: wfBottomY };
  const p1 = { x: cx + profile.riverSwingA, y: wfBottomY + spanY * 0.34 };
  const p2 = { x: cx + profile.riverSwingB, y: wfBottomY + spanY * 0.64 };
  const pEnd = {
    x: worldWidth - 90,
    y: Math.min(worldHeight - 285, wfBottomY + spanY * 0.82),
  };

  const seg1 = sampleCubic(
    p0,
    { x: wfX - 20, y: wfBottomY + spanY * 0.14 },
    { x: p1.x - 16, y: p1.y - spanY * 0.12 },
    p1,
    18
  );
  const seg2 = sampleCubic(
    p1,
    { x: p1.x + 16, y: p1.y + spanY * 0.12 },
    { x: p2.x - 110, y: p2.y - spanY * 0.1 },
    p2,
    18
  );
  const seg3 = sampleCubic(
    p2,
    { x: p2.x + 110, y: p2.y + spanY * 0.1 },
    { x: pEnd.x - 180, y: pEnd.y - spanY * 0.04 },
    pEnd,
    18
  );
  const riverPoints = [...seg1, ...seg2.slice(1), ...seg3.slice(1)];

  return {
    riverPoints,
    riverPath: pointsToSvgPath(riverPoints),
    waterfall: { x: wfX, topY: wfTopY, bottomY: wfBottomY },
    lagoonCenter,
    lagoonWithOutletPath,
    lagoonDeepPath,
    hasRiver: true,
    hasWaterfall: true,
    hasLagoon: true,
  };
}

function getNearestRiverPoint(
  x: number,
  y: number,
  riverPoints: Array<{ x: number; y: number }>
): { dist: number; rx: number; ry: number } {
  let bestDist = Infinity;
  let rx = x;
  let ry = y;
  for (const pt of riverPoints) {
    const d = Math.hypot(x - pt.x, y - pt.y);
    if (d < bestDist) {
      bestDist = d;
      rx = pt.x;
      ry = pt.y;
    }
  }
  return { dist: bestDist, rx, ry };
}

interface PlateauDef {
  name: 'summit' | 'west' | 'east';
  cx: number;
  cy: number;
  pts: Array<{ x: number; y: number }>;
  cliffH: number;
}

function routeEdgeWithTerrain(
  edgeId: string,
  prev: { x: number; y: number },
  curr: { x: number; y: number },
  defaultC1: { x: number; y: number },
  defaultC2: { x: number; y: number },
  isBranch: boolean,
  isDone: boolean,
  isSpecialist: boolean,
  plateauDefs: PlateauDef[],
  riverPoints: Array<{ x: number; y: number }>,
  existingStairs: MapStaircaseLayout[]
): {
  segments: Array<Array<{ x: number; y: number }>>;
  newStairs: MapStaircaseLayout[];
} {
  for (const pl of plateauDefs) {
    const prevIn = isPointInPolygon(prev, pl.pts);
    const currIn = isPointInPolygon(curr, pl.pts);
    if (prevIn === currIn) continue;

    const lowNode = prevIn ? curr : prev;
    const highNode = prevIn ? prev : curr;
    const directDist = Math.hypot(highNode.x - lowNode.x, highNode.y - lowNode.y) || 1;

    let bestFront: {
      T: { x: number; y: number };
      B: { x: number; y: number };
      tau: { x: number; y: number };
      nOut: { x: number; y: number };
      score: number;
      totalDist: number;
    } | null = null;

    for (let j = 0; j < pl.pts.length; j++) {
      const c = pl.pts[j];
      const d = pl.pts[(j + 1) % pl.pts.length];
      const ex = d.x - c.x;
      const ey = d.y - c.y;
      const eLen = Math.hypot(ex, ey) || 1;

      const nOut = { x: ey / eLen, y: -ex / eLen };
      if (nOut.y < 0.44) continue;

      let tau = { x: ex / eLen, y: ey / eLen };
      if (tau.x < 0) tau = { x: -tau.x, y: -tau.y };

      const T = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
      const B = { x: T.x, y: T.y + pl.cliffH };

      if (getNearestRiverPoint(T.x, T.y, riverPoints).dist < 76) continue;
      if (getNearestRiverPoint(B.x, B.y, riverPoints).dist < 76) continue;
      if (Math.hypot(highNode.x - T.x, highNode.y - T.y) < 52) continue;
      if (Math.hypot(lowNode.x - B.x, lowNode.y - B.y) < 56) continue;

      const tooCloseStair = existingStairs.some(
        (st) => Math.hypot(st.top.x - T.x, st.top.y - T.y) < 92
      );
      if (tooCloseStair) continue;

      const distLow = Math.hypot(lowNode.x - B.x, lowNode.y - B.y);
      const distHigh = Math.hypot(highNode.x - T.x, highNode.y - T.y);

      const dotLow =
        ((lowNode.x - B.x) * nOut.x + (lowNode.y - B.y) * nOut.y) / Math.max(1, distLow);
      if (dotLow < -0.1) continue;

      const totalDist = distLow + distHigh;
      const score = totalDist - dotLow * 36;

      if (!bestFront || score < bestFront.score) {
        bestFront = { T, B, tau, nOut, score, totalDist };
      }
    }

    if (bestFront && bestFront.totalDist <= directDist * 1.52) {
      const { T, B, tau, nOut } = bestFront;
      const nIn = { x: -nOut.x, y: -nOut.y };

      const bJoin = { x: B.x - nOut.x * 1.5, y: B.y - nOut.y * 1.5 };
      const tJoin = { x: T.x - nIn.x * 1.5, y: T.y - nIn.y * 1.5 };

      const distLow = Math.hypot(bJoin.x - lowNode.x, bJoin.y - lowNode.y);
      const hL = Math.min(115, Math.max(38, distLow * 0.42));
      const cL2 = { x: bJoin.x + nOut.x * hL, y: bJoin.y + nOut.y * hL };
      const cL1 = {
        x: lowNode.x + (cL2.x - lowNode.x) * 0.46,
        y: lowNode.y + (cL2.y - lowNode.y) * 0.46,
      };
      const lowerPts = sampleCubic(lowNode, cL1, cL2, bJoin, 24);

      const distHigh = Math.hypot(highNode.x - tJoin.x, highNode.y - tJoin.y);
      const hU = Math.min(100, Math.max(32, distHigh * 0.44));
      const cU1 = { x: tJoin.x + nIn.x * hU, y: tJoin.y + nIn.y * hU };
      const cU2 = {
        x: highNode.x + (cU1.x - highNode.x) * 0.44,
        y: highNode.y + (cU1.y - highNode.y) * 0.44,
      };
      const upperPts = sampleCubic(tJoin, cU1, cU2, highNode, 20);

      const segments = prevIn
        ? [[...upperPts].reverse(), [...lowerPts].reverse()]
        : [lowerPts, upperPts];

      return {
        segments,
        newStairs: [
          {
            id: `stair-${pl.name}-${edgeId}`,
            kind: 'cliff_stairs',
            top: T,
            bottom: B,
            tau,
            nOut,
            cliffH: pl.cliffH,
            angleDeg: (Math.atan2(nOut.y, nOut.x) * 180) / Math.PI,
            isBranch,
            isDone,
            isSpecialist,
            plateau: pl.name,
          },
        ],
      };
    }

    const rawPts = sampleCubic(prev, defaultC1, defaultC2, curr, 32);
    for (let i = 0; i < rawPts.length - 1; i++) {
      const a = rawPts[i];
      const b = rawPts[i + 1];
      for (let j = 0; j < pl.pts.length; j++) {
        const c = pl.pts[j];
        const d = pl.pts[(j + 1) % pl.pts.length];
        const hit = getSegmentIntersection(a, b, c, d);
        if (!hit) continue;

        const nearNode =
          Math.hypot(hit.x - prev.x, hit.y - prev.y) < 48 ||
          Math.hypot(hit.x - curr.x, hit.y - curr.y) < 48;
        const nearRiver = getNearestRiverPoint(hit.x, hit.y, riverPoints).dist < 72;
        if (nearNode || nearRiver) break;

        const ex = d.x - c.x;
        const ey = d.y - c.y;
        const eLen = Math.hypot(ex, ey) || 1;
        const nOut = { x: ey / eLen, y: -ex / eLen };
        let tau = { x: ex / eLen, y: ey / eLen };
        if (tau.x < 0) tau = { x: -tau.x, y: -tau.y };

        return {
          segments: [rawPts],
          newStairs: [
            {
              id: `pass-${pl.name}-${edgeId}`,
              kind: 'stone_pass',
              top: { x: hit.x, y: hit.y },
              bottom: { x: hit.x, y: hit.y },
              tau,
              nOut,
              cliffH: pl.cliffH,
              angleDeg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
              isBranch,
              isDone,
              isSpecialist,
              plateau: pl.name,
            },
          ],
        };
      }
    }

    return { segments: [rawPts], newStairs: [] };
  }

  let c1 = { ...defaultC1 };
  let c2 = { ...defaultC2 };
  let rawPts = sampleCubic(prev, c1, c2, curr, 30);

  for (const pl of plateauDefs) {
    if (isPointInPolygon(prev, pl.pts) || isPointInPolygon(curr, pl.pts)) continue;
    for (let iter = 0; iter < 2; iter++) {
      const clips = rawPts.some((pt) => isPointInPolygon(pt, pl.pts));
      if (!clips) break;
      const midX = (prev.x + curr.x) / 2;
      const midY = (prev.y + curr.y) / 2;
      const vx = midX - pl.cx;
      const vy = midY - pl.cy;
      const vLen = Math.hypot(vx, vy) || 1;
      c1 = { x: c1.x + (vx / vLen) * 115, y: c1.y + (vy / vLen) * 115 };
      c2 = { x: c2.x + (vx / vLen) * 115, y: c2.y + (vy / vLen) * 115 };
      rawPts = sampleCubic(prev, c1, c2, curr, 30);
    }
  }

  return { segments: [rawPts], newStairs: [] };
}

export function computeIslandLayout(
  stages: ComputedStage[],
  seedKey = 'default',
  options?: IslandLayoutOptions | IslandThemeConfig | IslandArchetype
): IslandMapLayout {
  const { theme, archetype, terrainProfile } = resolveLayoutTheme(seedKey, options);
  const profile = ARCHETYPE_PROFILES[archetype];
  const isMetropolis = archetype === 'metropolis';

  const WORLD_WIDTH = 2560;
  const CENTER_X = WORLD_WIDTH / 2;
  const SUMMIT_Y = 440;
  const seed = seedKey.length * 1.9 + 2.3 + theme.order * 0.37;

  const classified: Array<{
    stage: ComputedStage;
    index: number;
    parentLabel: string | null;
    shortTitle: string;
    isBranch: boolean;
    isSubStage: boolean;
    anchorMainOrder: number;
    branchOrder: number;
  }> = [];

  let mainOrderCount = 0;
  let lastMainRootGroup = '';
  let lastMainWasSubtopic = false;
  let prevRootGroup = '';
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

    // 1º assunto/nível de um tópico (e o Boss) = módulo grande; divisões/subtópicos do mesmo tópico = subfase menor
    const isSubStage =
      !stage.isBoss &&
      (stage.levelIndex > 1 ||
        isBranch ||
        (rootGroup !== '' && rootGroup === prevRootGroup));

    if (isBranch) {
      branchRunCount += 1;
      classified.push({
        stage,
        index: i,
        parentLabel,
        shortTitle,
        isBranch: true,
        isSubStage: true,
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
        isSubStage,
        anchorMainOrder: mainOrderCount,
        branchOrder: 0,
      });
      mainOrderCount += 1;
      lastMainRootGroup = rootGroup;
      lastMainWasSubtopic = isSubtopic;
    }

    if (!stage.isBoss && rootGroup) {
      prevRootGroup = rootGroup;
    }
  }

  const hasBossAtEnd =
    classified.length > 0 &&
    !classified[classified.length - 1].isBranch &&
    classified[classified.length - 1].stage.isBoss;

  const regularMainCount = hasBossAtEnd ? Math.max(0, mainOrderCount - 1) : mainOrderCount;

  // =========================================================
  // CAMINHO A: MOTOR URBANO ORTOGONAL (METROPOLIS — RUAS RETAS & QUARTEIRÕES)
  // =========================================================
  if (isMetropolis) {
    const COL_W = 420;
    const ROW_H = 240;
    const xCols = [
      CENTER_X - COL_W * 2,
      CENTER_X - COL_W,
      CENTER_X,
      CENTER_X + COL_W,
      CENTER_X + COL_W * 2,
    ];
    // Fileiras de 3 nós por avenida horizontal (alternando esquerda->direita e direita->esquerda)
    const rowColsEven = [CENTER_X - COL_W, CENTER_X, CENTER_X + COL_W];
    const rowColsOdd = [CENTER_X + COL_W, CENTER_X, CENTER_X - COL_W];

    const neededRows = Math.max(3, Math.ceil(Math.max(1, regularMainCount) / 3));
    const topRegularY = hasBossAtEnd ? SUMMIT_Y + 300 : 580;
    const coastY = Math.max(topRegularY + (neededRows - 1) * ROW_H, 1340);
    const WORLD_HEIGHT = Math.max(2060, coastY + 600);

    const cy = WORLD_HEIGHT / 2 + 25;
    const rx = WORLD_WIDTH * 0.445;
    const ry = WORLD_HEIGHT * 0.445;
    const summitCy = Math.max(295, SUMMIT_Y - 35);

    const shorePts = getAsymmetricCoastPoints(CENTER_X, cy, rx, ry, seed, 1.0, profile);
    const deepLagoonPts = getAsymmetricCoastPoints(CENTER_X, cy + 12, rx, ry, seed, 1.13, profile);
    const reefPts = getAsymmetricCoastPoints(CENTER_X, cy + 8, rx, ry, seed, 1.065, profile);
    const foamPts = getAsymmetricCoastPoints(CENTER_X, cy + 4, rx, ry, seed, 1.024, profile);
    const innerGrassPts = getAsymmetricCoastPoints(CENTER_X, cy - 6, rx, ry, seed, 0.968, profile);

    const summitPlateauPts = getOrganicBlobPoints(
      CENTER_X,
      summitCy,
      profile.summitRx,
      profile.summitRy,
      seed + 3.4,
      44,
      profile.plateauCornerExp,
      0,
      0
    );
    const summitCliffH = 28;
    const summitRimY = findSouthRimY(summitPlateauPts, CENTER_X);

    // Todas as ruas horizontais da grade (incluindo borda sul e norte para formar quarteirões fechados)
    const yRowsSet = new Set<number>();
    for (let r = -1; r <= neededRows; r++) {
      const yr = coastY - r * ROW_H;
      if (yr > summitRimY + 52 && yr < cy + ry * 0.88) {
        yRowsSet.add(yr);
      }
    }
    const yRows = Array.from(yRowsSet).sort((a, b) => b - a);

    // Posiciona nós exatamente nas interseções ortogonais da grade
    const nodes: MapNodeLayout[] = [];
    const edges: MapEdgeLayout[] = [];
    const stairs: MapStaircaseLayout[] = [];
    const mainOrderToNodeIdx = new Map<number, number>();
    let lastMainNodeIdx = -1;
    let lastBranchNodeIdx = -1;

    for (const item of classified) {
      let x = CENTER_X;
      let y = coastY;
      let elevation: 1 | 2 | 3 = 1;
      let branchSide: 'left' | 'right' | 'center' = 'left';

      if (!item.isBranch) {
        const mIdx = item.anchorMainOrder;

        if (hasBossAtEnd && mIdx === mainOrderCount - 1) {
          x = CENTER_X;
          y = SUMMIT_Y;
          elevation = 3;
          branchSide = 'left';
        } else {
          const rowIdx = Math.floor(mIdx / 3);
          const colInRow = mIdx % 3;
          const cols = rowIdx % 2 === 0 ? rowColsEven : rowColsOdd;
          x = cols[colInRow];
          y = coastY - rowIdx * ROW_H;
          elevation = rowIdx >= neededRows - 1 ? 2 : 1;
          branchSide = x > CENTER_X + 100 ? 'right' : 'left';
        }

        const nodeIdx = nodes.length;
        mainOrderToNodeIdx.set(mIdx, nodeIdx);

        if (lastMainNodeIdx >= 0) {
          const prev = nodes[lastMainNodeIdx];
          const edgeId = `edge-m-${prev.stage.stageKey}-${item.stage.stageKey}`;
          const isDone =
            prev.stage.status === 'completed' || prev.stage.status === 'specialist';
          const isSpecialist = prev.stage.status === 'specialist';
          const isActive =
            isDone &&
            (item.stage.status === 'available' || item.stage.status === 'in_progress');

          if (hasBossAtEnd && mIdx === mainOrderCount - 1) {
            // Subida retilínea para a Esplanada Cívica do Boss com escadaria 2.5D encaixada no paredão sul!
            const stairX = CENTER_X;
            const T = { x: stairX, y: summitRimY };
            const B = { x: stairX, y: summitRimY + summitCliffH };

            const lowerVerts: Array<{ x: number; y: number }> =
              Math.abs(prev.x - stairX) > 4
                ? [
                    { x: prev.x, y: prev.y },
                    { x: stairX, y: prev.y },
                    { x: stairX, y: B.y - 1.5 },
                  ]
                : [
                    { x: prev.x, y: prev.y },
                    { x: stairX, y: B.y - 1.5 },
                  ];

            const upperVerts: Array<{ x: number; y: number }> = [
              { x: stairX, y: T.y + 1.5 },
              { x, y },
            ];

            stairs.push({
              id: `stair-summit-${edgeId}`,
              kind: 'cliff_stairs',
              top: T,
              bottom: B,
              tau: { x: 1, y: 0 },
              nOut: { x: 0, y: 1 },
              cliffH: summitCliffH,
              angleDeg: 90,
              isBranch: false,
              isDone,
              isSpecialist,
              plateau: 'summit',
            });

            const pathD = [
              verticesToRoundedCornerPath(lowerVerts, 22),
              verticesToRoundedCornerPath(upperVerts, 14),
            ].join(' ');

            edges.push({
              id: edgeId,
              fromIndex: lastMainNodeIdx,
              toIndex: nodeIdx,
              pathD,
              samplePoints: [...samplePolyline(lowerVerts), ...samplePolyline(upperVerts)],
              isBranch: false,
              isDone,
              isSpecialist,
              isActive,
            });
          } else {
            // Rua 100% ortogonal (reta horizontal ou vertical, ou esquina de 90°)
            const verts: Array<{ x: number; y: number }> =
              Math.abs(prev.x - x) < 2 || Math.abs(prev.y - y) < 2
                ? [
                    { x: prev.x, y: prev.y },
                    { x, y },
                  ]
                : [
                    { x: prev.x, y: prev.y },
                    { x, y: prev.y },
                    { x, y },
                  ];

            edges.push({
              id: edgeId,
              fromIndex: lastMainNodeIdx,
              toIndex: nodeIdx,
              pathD: verticesToRoundedCornerPath(verts, 20),
              samplePoints: samplePolyline(verts),
              isBranch: false,
              isDone,
              isSpecialist,
              isActive,
            });
          }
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
        isSubStage: item.isSubStage,
        branchSide,
          parentLabel: item.parentLabel,
          shortTitle: item.shortTitle,
        });
      } else {
        // Subtópico (Ramo): travessa ortogonal em L para a avenida lateral (xCols externos)
        const anchorIdx = mainOrderToNodeIdx.get(item.anchorMainOrder) ?? lastMainNodeIdx;
        const anchor = nodes[anchorIdx];
        const fromIdx = item.branchOrder === 1 ? anchorIdx : lastBranchNodeIdx;
        const fromNode = nodes[fromIdx] || anchor;

        const goRight = anchor.x >= CENTER_X;
        const dirX = goRight ? 1 : -1;
        branchSide = goRight ? 'right' : 'left';

        const targetX = Math.max(
          xCols[0],
          Math.min(xCols[xCols.length - 1], anchor.x + dirX * COL_W)
        );
        const targetY =
          item.branchOrder === 1 ? anchor.y : Math.max(summitRimY + 80, anchor.y - ROW_H * 0.5);

        const safePos = clampNodeInsideLand(targetX, targetY, CENTER_X, cy, innerGrassPts, 62);
        x = safePos.x;
        y = safePos.y;
        elevation = anchor.elevation;

        const nodeIdx = nodes.length;
        const edgeId = `edge-b-${fromNode.stage.stageKey}-${item.stage.stageKey}`;
        const isDone =
          fromNode.stage.status === 'completed' || fromNode.stage.status === 'specialist';
        const isSpecialist = fromNode.stage.status === 'specialist';
        const isActive =
          isDone &&
          (item.stage.status === 'available' || item.stage.status === 'in_progress');

        const verts: Array<{ x: number; y: number }> =
          Math.abs(fromNode.x - x) < 2 || Math.abs(fromNode.y - y) < 2
            ? [
                { x: fromNode.x, y: fromNode.y },
                { x, y },
              ]
            : [
                { x: fromNode.x, y: fromNode.y },
                { x, y: fromNode.y },
                { x, y },
              ];

        edges.push({
          id: edgeId,
          fromIndex: fromIdx,
          toIndex: nodeIdx,
          pathD: verticesToRoundedCornerPath(verts, 18),
          samplePoints: samplePolyline(verts),
          isBranch: true,
          isDone,
          isSpecialist,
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
        isSubStage: true,
        branchSide,
          parentLabel: item.parentLabel,
          shortTitle: item.shortTitle,
        });
      }
    }

    const islets = [
      {
        path: closedPointsToSmoothPath(getOrganicBlobPoints(220, 290, 124, 64, seed + 4.1, 24)),
        x: 220,
        y: 290,
        r: 130,
        hasSand: false,
        trees: 2,
      },
      {
        path: closedPointsToSmoothPath(
          getOrganicBlobPoints(WORLD_WIDTH - 235, 225, 88, 50, seed + 5.6, 24)
        ),
        x: WORLD_WIDTH - 235,
        y: 225,
        r: 92,
        hasSand: false,
        trees: 2,
      },
      {
        path: closedPointsToSmoothPath(
          getOrganicBlobPoints(300, WORLD_HEIGHT - 155, 76, 42, seed + 8.9, 24)
        ),
        x: 300,
        y: WORLD_HEIGHT - 155,
        r: 82,
        hasSand: false,
        trees: 1,
      },
    ];

    const boatAngles = [
      { angle: 2.04, flip: false, scale: 1.04 },
      { angle: 5.22, flip: true, scale: 0.86 },
      { angle: 2.66, flip: false, scale: 0.82 },
    ];
    const boats: Array<{ x: number; y: number; flip: boolean; scale: number }> = [];
    for (const cfg of boatAngles) {
      let placed: { x: number; y: number } | null = null;
      for (let step = 0; step < 12; step++) {
        const a = cfg.angle + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 0.14;
        const reefPt = getCoastPointAtAngle(CENTER_X, cy, reefPts, a);
        const vx = reefPt.x - CENTER_X;
        const vy = reefPt.y - cy;
        const len = Math.hypot(vx, vy) || 1;
        const cand = {
          x: reefPt.x + (vx / len) * 115,
          y: reefPt.y + (vy / len) * 115,
        };
        if (
          cand.x < -80 ||
          cand.x > WORLD_WIDTH + 80 ||
          cand.y < -40 ||
          cand.y > WORLD_HEIGHT + 40
        ) {
          continue;
        }
        const insideReef = isPointInPolygon(cand, reefPts);
        const distReef = minDistToPolygon(cand, reefPts);
        const distShore = minDistToPolygon(cand, shorePts);
        const hitsIslet = islets.some(
          (isl) => Math.hypot(cand.x - isl.x, cand.y - isl.y) < isl.r + 88
        );
        if (!insideReef && distReef >= 68 && distShore >= 135 && !hitsIslet) {
          placed = cand;
          break;
        }
      }
      if (placed) boats.push({ ...placed, flip: cfg.flip, scale: cfg.scale });
    }

    const cpLh = getCoastPointAtAngle(CENTER_X, cy, shorePts, profile.lighthouseAngle);
    const lighthousePos = {
      x: CENTER_X + (cpLh.x - CENTER_X) * 0.91,
      y: cy + (cpLh.y - cy) * 0.91,
    };

    const harborCoast = getCoastPointAtAngle(CENTER_X, cy, shorePts, profile.harborAngle);
    const hVx = harborCoast.x - CENTER_X;
    const hVy = harborCoast.y - cy;
    const hLen = Math.hypot(hVx, hVy) || 1;
    const harborPos = {
      x: harborCoast.x + (hVx / hLen) * 18,
      y: harborCoast.y + (hVy / hLen) * 18,
    };

    const urbanLayout = buildUrbanCityLayout({
      cx: CENTER_X,
      cy,
      xCols,
      yRows,
      innerGrassPts,
      summitPts: summitPlateauPts,
      lighthousePos,
      harborPos,
      theme,
      activeNodeCoords: nodes.map((n) => ({ x: n.x, y: n.y })),
      routePoints: edges.flatMap((e) => e.samplePoints),
    });

    const terrain: IslandTerrainGeometry = {
      cx: CENTER_X,
      cy,
      rx,
      ry,
      summitCy,
      deepLagoonPath: closedPointsToSmoothPath(deepLagoonPts),
      reefPath: closedPointsToSmoothPath(reefPts),
      foamPath: closedPointsToSmoothPath(foamPts),
      shorePath: closedPointsToSmoothPath(shorePts),
      innerGrassPath: closedPointsToSmoothPath(innerGrassPts),
      westHighlandPath: '',
      eastRidgePath: '',
      summitPlateauPath: closedPointsToSmoothPath(summitPlateauPts),
      lagoonCenter: { x: CENTER_X, y: 0 },
      lagoonWithOutletPath: '',
      lagoonDeepPath: '',
      riverMouth: null,
      islets,
      boats,
      lighthousePos,
      archetype,
      themeId: theme.id,
      surfaceMode: terrainProfile.surfaceMode,
      riverVariant: 'none',
      roadStyle: terrainProfile.roadStyle,
      hasRiver: false,
      hasWaterfall: false,
      hasAlpineLake: false,
      hasHarbor: true,
      hasCityGrid: true,
      hasFortWalls: false,
      hasSidePlateaus: false,
      fortWallPath: null,
      cityAvenues: [],
      urbanLayout,
      summitCliffH,
      westCliffH: 0,
      eastCliffH: 0,
    };

    return {
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      nodes,
      edges,
      bridges: [],
      stairs,
      riverPoints: [],
      riverPath: '',
      waterfall: { x: CENTER_X, topY: 0, bottomY: 0 },
      harborPos,
      islandCenterX: CENTER_X,
      summitY: SUMMIT_Y,
      coastY,
      terrain,
      archetype,
      themeId: theme.id,
    };
  }

  // =========================================================
  // CAMINHO B: MOTOR ORGÂNICO / HISTÓRICO / FORTALEZA / ACRÓPOLE / HIGHLANDS
  // =========================================================
  const organicCycle = profile.cycle;
  const rawMainOffsets: Array<{ x: number; climbY: number }> = [];
  let accClimb = 0;
  for (let m = 0; m < regularMainCount; m++) {
    const step = organicCycle[m % organicCycle.length];
    if (m > 0) accClimb += step.dy;
    const wobbleX = Math.sin((m + 1) * 1.85 + theme.order * 0.4) * profile.wobbleAmp;
    const x = Math.max(520, Math.min(WORLD_WIDTH - 520, CENTER_X + step.xOff + wobbleX));
    rawMainOffsets.push({ x, climbY: accClimb });
  }

  const totalClimb = accClimb;
  const topRegularY = hasBossAtEnd ? SUMMIT_Y + 250 : 540;
  const coastY = Math.max(topRegularY + totalClimb, 1260);
  const WORLD_HEIGHT = Math.max(1820, coastY + 560);

  const cy = WORLD_HEIGHT / 2 + 25;
  const rx = WORLD_WIDTH * 0.435;
  const ry = WORLD_HEIGHT * 0.435;
  const summitCy = Math.max(295, SUMMIT_Y - 35);

  const shorePts = getAsymmetricCoastPoints(CENTER_X, cy, rx, ry, seed, 1.0, profile);
  const deepLagoonPts = getAsymmetricCoastPoints(CENTER_X, cy + 12, rx, ry, seed, 1.13, profile);
  const reefPts = getAsymmetricCoastPoints(CENTER_X, cy + 8, rx, ry, seed, 1.065, profile);
  const foamPts = getAsymmetricCoastPoints(CENTER_X, cy + 4, rx, ry, seed, 1.024, profile);
  const innerGrassPts = getAsymmetricCoastPoints(CENTER_X, cy - 6, rx, ry, seed, 0.968, profile);

  const westCx = CENTER_X - rx * profile.westOffsetX;
  const westCy = cy + ry * 0.02;
  const eastCx = CENTER_X + rx * profile.eastOffsetX;
  const eastCy = cy - ry * 0.06;

  const westHighlandPts = getOrganicBlobPoints(
    westCx,
    westCy,
    rx * profile.westScaleX,
    ry * profile.westScaleY,
    seed + 1.2,
    40,
    profile.plateauCornerExp,
    profile.plateauNoise,
    profile.bastionHarmonic * 0.75
  );
  const eastRidgePts = getOrganicBlobPoints(
    eastCx,
    eastCy,
    rx * profile.eastScaleX,
    ry * profile.eastScaleY,
    seed + 2.7,
    40,
    profile.plateauCornerExp,
    profile.plateauNoise,
    profile.bastionHarmonic * 0.75
  );
  const summitPlateauPts = getOrganicBlobPoints(
    CENTER_X,
    summitCy,
    profile.summitRx,
    profile.summitRy,
    seed + 3.4,
    44,
    profile.plateauCornerExp,
    profile.plateauNoise,
    profile.bastionHarmonic * 0.85
  );

  const summitCliffH = 28;
  const westCliffH = 22;
  const eastCliffH = 20;

  const plateauDefs: PlateauDef[] = [
    { name: 'summit', cx: CENTER_X, cy: summitCy, pts: summitPlateauPts, cliffH: summitCliffH },
    { name: 'west', cx: westCx, cy: westCy, pts: westHighlandPts, cliffH: westCliffH },
    { name: 'east', cx: eastCx, cy: eastCy, pts: eastRidgePts, cliffH: eastCliffH },
  ];

  const river = buildRiverGeometry(
    CENTER_X,
    summitPlateauPts,
    WORLD_HEIGHT,
    WORLD_WIDTH,
    profile,
    terrainProfile.riverVariant
  );
  const riverMouth = river.hasRiver ? findRiverCoastMouth(river.riverPoints, shorePts) : null;

  const fortWallPath = terrainProfile.hasFortWalls
    ? closedPointsToSmoothPath(scalePolygonAround(summitPlateauPts, CENTER_X, summitCy, 0.93))
    : null;

  const baseIslets = [
    {
      path: closedPointsToSmoothPath(getOrganicBlobPoints(235, 315, 134, 70, seed + 4.1, 24)),
      x: 235,
      y: 315,
      r: 140,
      hasSand: true,
      trees: 3,
    },
    {
      path: closedPointsToSmoothPath(
        getOrganicBlobPoints(WORLD_WIDTH - 265, 235, 90, 52, seed + 5.6, 24)
      ),
      x: WORLD_WIDTH - 265,
      y: 235,
      r: 95,
      hasSand: false,
      trees: 2,
    },
    {
      path: closedPointsToSmoothPath(
        getOrganicBlobPoints(WORLD_WIDTH - 195, WORLD_HEIGHT * 0.62, 122, 72, seed + 7.2, 24)
      ),
      x: WORLD_WIDTH - 195,
      y: WORLD_HEIGHT * 0.62,
      r: 130,
      hasSand: true,
      trees: 3,
    },
    {
      path: closedPointsToSmoothPath(
        getOrganicBlobPoints(330, WORLD_HEIGHT - 165, 76, 42, seed + 8.9, 24)
      ),
      x: 330,
      y: WORLD_HEIGHT - 165,
      r: 82,
      hasSand: true,
      trees: 1,
    },
  ];

  if (archetype === 'archipelago_inner') {
    const extraCandidates = [
      { x: 185, y: WORLD_HEIGHT * 0.66, rxI: 92, ryI: 52, r: 98, hasSand: true, trees: 2, s: 10.4 },
      {
        x: WORLD_WIDTH - 255,
        y: WORLD_HEIGHT - 185,
        rxI: 96,
        ryI: 56,
        r: 104,
        hasSand: true,
        trees: 2,
        s: 11.7,
      },
    ];
    for (const cand of extraCandidates) {
      const pt = { x: cand.x, y: cand.y };
      const safe = !isPointInPolygon(pt, reefPts) && minDistToPolygon(pt, reefPts) >= 95;
      if (safe) {
        baseIslets.push({
          path: closedPointsToSmoothPath(
            getOrganicBlobPoints(cand.x, cand.y, cand.rxI, cand.ryI, seed + cand.s, 24)
          ),
          x: cand.x,
          y: cand.y,
          r: cand.r,
          hasSand: cand.hasSand,
          trees: cand.trees,
        });
      }
    }
  }

  const islets = baseIslets;

  const boatAngles = [
    { angle: 2.04, flip: false, scale: 1.04 },
    { angle: 5.22, flip: true, scale: 0.86 },
    { angle: 2.66, flip: false, scale: 0.82 },
  ];
  const boats: Array<{ x: number; y: number; flip: boolean; scale: number }> = [];
  for (const cfg of boatAngles) {
    let placed: { x: number; y: number } | null = null;
    for (let step = 0; step < 12; step++) {
      const a = cfg.angle + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 0.14;
      const reefPt = getCoastPointAtAngle(CENTER_X, cy, reefPts, a);
      const vx = reefPt.x - CENTER_X;
      const vy = reefPt.y - cy;
      const len = Math.hypot(vx, vy) || 1;
      const cand = {
        x: reefPt.x + (vx / len) * 115,
        y: reefPt.y + (vy / len) * 115,
      };
      if (cand.x < -80 || cand.x > WORLD_WIDTH + 80 || cand.y < -40 || cand.y > WORLD_HEIGHT + 40) {
        continue;
      }
      const insideReef = isPointInPolygon(cand, reefPts);
      const distReef = minDistToPolygon(cand, reefPts);
      const distShore = minDistToPolygon(cand, shorePts);
      const hitsIslet = islets.some(
        (isl) => Math.hypot(cand.x - isl.x, cand.y - isl.y) < isl.r + 88
      );
      if (!insideReef && distReef >= 68 && distShore >= 135 && !hitsIslet) {
        placed = cand;
        break;
      }
    }
    if (placed) {
      boats.push({ ...placed, flip: cfg.flip, scale: cfg.scale });
    }
  }

  let lhAngle = profile.lighthouseAngle;
  let lighthousePos = { x: CENTER_X + rx * 0.34, y: cy + ry * 0.85 };
  for (let attempt = 0; attempt < 4; attempt++) {
    const cp = getCoastPointAtAngle(CENTER_X, cy, shorePts, lhAngle);
    const cand = {
      x: CENTER_X + (cp.x - CENTER_X) * 0.9,
      y: cy + (cp.y - cy) * 0.9,
    };
    const farFromMouth =
      !riverMouth || Math.hypot(cand.x - riverMouth.x, cand.y - riverMouth.y) > 210;
    if (farFromMouth) {
      lighthousePos = cand;
      break;
    }
    lhAngle += 0.18;
  }

  const harborCoast = getCoastPointAtAngle(CENTER_X, cy, shorePts, profile.harborAngle);
  const hVx = harborCoast.x - CENTER_X;
  const hVy = harborCoast.y - cy;
  const hLen = Math.hypot(hVx, hVy) || 1;
  const harborPos = {
    x: harborCoast.x + (hVx / hLen) * 18,
    y: harborCoast.y + (hVy / hLen) * 18,
  };

  const terrain: IslandTerrainGeometry = {
    cx: CENTER_X,
    cy,
    rx,
    ry,
    summitCy,
    deepLagoonPath: closedPointsToSmoothPath(deepLagoonPts),
    reefPath: closedPointsToSmoothPath(reefPts),
    foamPath: closedPointsToSmoothPath(foamPts),
    shorePath: closedPointsToSmoothPath(shorePts),
    innerGrassPath: closedPointsToSmoothPath(innerGrassPts),
    westHighlandPath: closedPointsToSmoothPath(westHighlandPts),
    eastRidgePath: closedPointsToSmoothPath(eastRidgePts),
    summitPlateauPath: closedPointsToSmoothPath(summitPlateauPts),
    lagoonCenter: river.lagoonCenter,
    lagoonWithOutletPath: river.lagoonWithOutletPath,
    lagoonDeepPath: river.lagoonDeepPath,
    riverMouth,
    islets,
    boats,
    lighthousePos,
    archetype,
    themeId: theme.id,
    surfaceMode: terrainProfile.surfaceMode,
    riverVariant: terrainProfile.riverVariant,
    roadStyle: terrainProfile.roadStyle,
    hasRiver: river.hasRiver,
    hasWaterfall: river.hasWaterfall,
    hasAlpineLake: river.hasLagoon,
    hasHarbor: terrainProfile.hasHarbor,
    hasCityGrid: false,
    hasFortWalls: terrainProfile.hasFortWalls,
    hasSidePlateaus: true,
    fortWallPath,
    cityAvenues: [],
    urbanLayout: null,
    summitCliffH,
    westCliffH,
    eastCliffH,
  };

  if (stages.length === 0) {
    return {
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      nodes: [],
      edges: [],
      bridges: [],
      stairs: [],
      riverPoints: river.riverPoints,
      riverPath: river.riverPath,
      waterfall: river.waterfall,
      harborPos,
      islandCenterX: CENTER_X,
      summitY: SUMMIT_Y,
      coastY,
      terrain,
      archetype,
      themeId: theme.id,
    };
  }

  const nodes: MapNodeLayout[] = [];
  const edges: MapEdgeLayout[] = [];
  const edgeSegmentsList: Array<{ edge: MapEdgeLayout; segments: Array<Array<{ x: number; y: number }>> }> = [];
  const stairs: MapStaircaseLayout[] = [];
  const mainOrderToNodeIdx = new Map<number, number>();

  let lastMainNodeIdx = -1;
  let lastBranchNodeIdx = -1;

  for (const item of classified) {
    let x = CENTER_X;
    let y = coastY;
    let elevation: 1 | 2 | 3 = 1;
    let branchSide: 'left' | 'right' | 'center' = 'left';

    if (!item.isBranch) {
      const mIdx = item.anchorMainOrder;

      if (hasBossAtEnd && mIdx === mainOrderCount - 1) {
        x = CENTER_X - 24;
        y = SUMMIT_Y;
        elevation = 3;
      } else {
        const raw = rawMainOffsets[mIdx] || { x: CENTER_X, climbY: 0 };
        x = raw.x;
        y = coastY - raw.climbY;

        const nearRiver = getNearestRiverPoint(x, y, river.riverPoints);
        if (nearRiver.dist < 108) {
          x = x < nearRiver.rx ? nearRiver.rx - 122 : nearRiver.rx + 122;
          x = Math.max(500, Math.min(WORLD_WIDTH - 500, x));
        }

        const safePos = clampNodeInsideLand(x, y, CENTER_X, cy, innerGrassPts, 68);
        x = safePos.x;
        y = safePos.y;

        const ratio = totalClimb > 0 ? raw.climbY / totalClimb : 0.5;
        elevation = ratio >= 0.72 ? 3 : ratio >= 0.34 ? 2 : 1;
      }

      const rightClear = getNearestRiverPoint(x + 150, y, river.riverPoints).dist;
      const leftClear = getNearestRiverPoint(x - 150, y, river.riverPoints).dist;
      if (x > WORLD_WIDTH - 660) {
        branchSide = 'right';
      } else if (x < 660) {
        branchSide = 'left';
      } else {
        branchSide = rightClear >= leftClear ? 'left' : 'right';
      }

      const nodeIdx = nodes.length;
      mainOrderToNodeIdx.set(mIdx, nodeIdx);

      if (lastMainNodeIdx >= 0) {
        const prev = nodes[lastMainNodeIdx];
        const dx = x - prev.x;
        const dy = prev.y - y;

        let c1: { x: number; y: number };
        let c2: { x: number; y: number };

        if (Math.abs(dx) < 280) {
          const bulge = prev.x >= CENTER_X ? profile.curveBulge : -profile.curveBulge;
          c1 = { x: prev.x + bulge, y: prev.y - dy * 0.22 };
          c2 = { x: x + bulge, y: y + dy * 0.22 };
        } else {
          const bend = Math.sin((mIdx + 1) * 1.4) * profile.curveBend;
          c1 = { x: prev.x + dx * 0.36, y: prev.y - dy * 0.12 + bend };
          c2 = { x: prev.x + dx * 0.68, y: y + dy * 0.14 - bend };
        }

        const edgeId = `edge-m-${prev.stage.stageKey}-${item.stage.stageKey}`;
        const isDone =
          prev.stage.status === 'completed' || prev.stage.status === 'specialist';
        const isSpecialist = prev.stage.status === 'specialist';
        const isActive =
          isDone && (item.stage.status === 'available' || item.stage.status === 'in_progress');

        const routed = routeEdgeWithTerrain(
          edgeId,
          prev,
          { x, y },
          c1,
          c2,
          false,
          isDone,
          isSpecialist,
          plateauDefs,
          river.riverPoints,
          stairs
        );

        stairs.push(...routed.newStairs);
        const pathD = routed.segments.map(pointsToSvgPath).filter(Boolean).join(' ');
        const flatPoints = routed.segments.flat();

        const edgeObj: MapEdgeLayout = {
          id: edgeId,
          fromIndex: lastMainNodeIdx,
          toIndex: nodeIdx,
          pathD,
          samplePoints: flatPoints,
          isBranch: false,
          isDone,
          isSpecialist,
          isActive,
        };
        edges.push(edgeObj);
        edgeSegmentsList.push({ edge: edgeObj, segments: routed.segments });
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
        isSubStage: item.isSubStage,
        branchSide,
        parentLabel: item.parentLabel,
        shortTitle: item.shortTitle,
      });
    } else {
      const anchorIdx = mainOrderToNodeIdx.get(item.anchorMainOrder) ?? lastMainNodeIdx;
      const anchor = nodes[anchorIdx];
      const fromIdx = item.branchOrder === 1 ? anchorIdx : lastBranchNodeIdx;
      const fromNode = nodes[fromIdx] || anchor;

      const pushRight = anchor.x <= CENTER_X;
      branchSide = pushRight ? 'right' : 'left';
      const dirX = pushRight ? 1 : -1;

      let candX = anchor.x + dirX * (220 + (item.branchOrder - 1) * 160);
      let candY = anchor.y + (item.branchOrder === 1 ? 128 : 205);

      for (let attempt = 0; attempt < 5; attempt++) {
        const collidesNode = nodes.some((n) => Math.hypot(n.x - candX, n.y - candY) < 190);
        const tooCloseRiver = getNearestRiverPoint(candX, candY, river.riverPoints).dist < 95;
        if (!collidesNode && !tooCloseRiver) break;
        candX += dirX * 95;
        candY -= 65;
      }

      x = Math.max(460, Math.min(WORLD_WIDTH - 460, candX));
      y = Math.max(SUMMIT_Y + 110, Math.min(WORLD_HEIGHT - 380, candY));
      const safeBranch = clampNodeInsideLand(x, y, CENTER_X, cy, innerGrassPts, 62);
      x = safeBranch.x;
      y = safeBranch.y;
      elevation = anchor.elevation;

      const nodeIdx = nodes.length;
      const c1 = { x: (fromNode.x + x) / 2, y: fromNode.y + (y - fromNode.y) * 0.25 };
      const c2 = { x: (fromNode.x + x) / 2, y: y - (y - fromNode.y) * 0.15 };

      const edgeId = `edge-b-${fromNode.stage.stageKey}-${item.stage.stageKey}`;
      const isDone =
        fromNode.stage.status === 'completed' || fromNode.stage.status === 'specialist';
      const isSpecialist = fromNode.stage.status === 'specialist';
      const isActive =
        isDone && (item.stage.status === 'available' || item.stage.status === 'in_progress');

      const routed = routeEdgeWithTerrain(
        edgeId,
        fromNode,
        { x, y },
        c1,
        c2,
        true,
        isDone,
        isSpecialist,
        plateauDefs,
        river.riverPoints,
        stairs
      );

      stairs.push(...routed.newStairs);
      const pathD = routed.segments.map(pointsToSvgPath).filter(Boolean).join(' ');
      const flatPoints = routed.segments.flat();

      const edgeObj: MapEdgeLayout = {
        id: edgeId,
        fromIndex: fromIdx,
        toIndex: nodeIdx,
        pathD,
        samplePoints: flatPoints,
        isBranch: true,
        isDone,
        isSpecialist,
        isActive,
      };
      edges.push(edgeObj);
      edgeSegmentsList.push({ edge: edgeObj, segments: routed.segments });

      lastBranchNodeIdx = nodeIdx;

      nodes.push({
        stage: item.stage,
        index: item.index,
        x,
        y,
        elevation,
        isBranch: true,
        isSubStage: true,
        branchSide,
        parentLabel: item.parentLabel,
        shortTitle: item.shortTitle,
      });
    }
  }

  const bridges: MapBridgeLayout[] = [];
  for (const { edge, segments } of edgeSegmentsList) {
    for (const pts of segments) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        for (let j = 0; j < river.riverPoints.length - 1; j++) {
          const c = river.riverPoints[j];
          const d = river.riverPoints[j + 1];
          const hit = getSegmentIntersection(a, b, c, d);
          if (!hit) continue;

          const alreadyNear = bridges.some((br) => Math.hypot(br.x - hit.x, br.y - hit.y) < 95);
          if (!alreadyNear) {
            const angleDeg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
            bridges.push({
              id: `bridge-${edge.id}-${bridges.length}`,
              x: hit.x,
              y: hit.y,
              angleDeg,
              isBranch: edge.isBranch,
            });
          }
        }
      }
    }
  }

  return {
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    nodes,
    edges,
    bridges,
    stairs,
    riverPoints: river.riverPoints,
    riverPath: river.riverPath,
    waterfall: river.waterfall,
    harborPos,
    islandCenterX: CENTER_X,
    summitY: SUMMIT_Y,
    coastY,
    terrain,
    archetype,
    themeId: theme.id,
  };
}