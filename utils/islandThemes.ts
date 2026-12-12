// utils/islandThemes.ts

export type IslandArchetype =
  | 'metropolis'
  | 'acropolis'
  | 'fortress'
  | 'archipelago_inner'
  | 'highlands'
  | 'heritage';

export type SurfaceMode =
  | 'urban_city'
  | 'cyber_grid'
  | 'stone_citadel'
  | 'marble_plaza'
  | 'colonial_stone'
  | 'desert_sand'
  | 'nordic_snow'
  | 'nature_green';

export type RiverVariant =
  | 'none'
  | 'classic_east'
  | 'west_meander'
  | 'central_cascade'
  | 'urban_canal'
  | 'oasis_stream';

export type IslandThemeId =
  | 'banking'
  | 'social_security'
  | 'constitutional_law'
  | 'administrative_law'
  | 'criminal_law'
  | 'portuguese'
  | 'math'
  | 'financial_math'
  | 'it_tech'
  | 'logical_reasoning'
  | 'physics'
  | 'chemistry'
  | 'traffic_law'
  | 'english'
  | 'ethics'
  | 'geography'
  | 'brazil_history'
  | 'maranhao_history'
  | 'world_history'
  | 'generic_law'
  | 'generic_finance'
  | 'generic_police'
  | 'generic_tropical'
  | 'generic_desert'
  | 'generic_nordic';

export type LegacyBiomeId =
  | 'finance'
  | 'social'
  | 'law'
  | 'language'
  | 'math'
  | 'tech'
  | 'world'
  | 'royal'
  | 'emerald';

export type BiomeIconKey =
  | 'finance'
  | 'social'
  | 'law'
  | 'language'
  | 'math'
  | 'tech'
  | 'world'
  | 'crown';

export type RoadStyle =
  | 'dirt_trail'
  | 'stone_cobble'
  | 'marble_avenue'
  | 'asphalt_road'
  | 'neon_circuit'
  | 'sand_track'
  | 'snow_path';

export type VegetationStyle =
  | 'tropical_palm'
  | 'pine_alpine'
  | 'cypress_olive'
  | 'urban_trees'
  | 'desert_oasis'
  | 'nordic_spruce'
  | 'babassu_colonial';

export type MonumentKind =
  | 'bank_vault'
  | 'shield_citadel'
  | 'constitution_temple'
  | 'civic_palace'
  | 'justice_fortress'
  | 'grand_library'
  | 'math_observatory'
  | 'exchange_tower'
  | 'cyber_core'
  | 'logic_labyrinth'
  | 'physics_coil'
  | 'alchemy_lab'
  | 'traffic_tower'
  | 'clock_bridge'
  | 'agora_plaza'
  | 'cartography_lighthouse'
  | 'colonial_mansion'
  | 'maranhao_tiles_fort'
  | 'world_acropolis'
  | 'law_scales_sanctuary'
  | 'finance_tower'
  | 'tactical_hq'
  | 'emerald_falls'
  | 'desert_pyramid'
  | 'nordic_citadel';

export interface IslandPalette {
  primary: string;
  secondary: string;
  glow: string;
  pathActive: string;
  pathLocked: string;
  bgGradient: string;
  oceanDeep: string;
  oceanShallow: string;
  oceanFoam: string;
  shoreSand: string;
  cliffLight: string;
  cliffDark: string;
  landBase: string;
  landMid: string;
  landHigh: string;
  waterInner: string;
  roadBase: string;
  roadBorder: string;
  roadStripe: string;
  roofAccent: string;
}

export interface IslandTerrainProfile {
  surfaceMode: SurfaceMode;
  riverVariant: RiverVariant;
  hasRiver: boolean;
  hasAlpineLake: boolean;
  hasHarbor: boolean;
  hasCityGrid: boolean;
  hasFortWalls: boolean;
  elevationLevels: 1 | 2 | 3;
  coastRoughness: number;
  detourBias: number;
  roadStyle: RoadStyle;
  vegetation: VegetationStyle;
}

export interface IslandThemeConfig {
  id: IslandThemeId;
  order: number;
  name: string;
  archetype: IslandArchetype;
  legacyBiomeId: LegacyBiomeId;
  label: string;
  badge: string;
  iconKey: BiomeIconKey;
  monument: MonumentKind;
  palette: IslandPalette;
  terrain: IslandTerrainProfile;
  isFallback?: boolean;
}

export const ARCHETYPE_DEFAULTS: Record<IslandArchetype, IslandTerrainProfile> = {
  metropolis: {
    surfaceMode: 'urban_city',
    riverVariant: 'none',
    hasRiver: false,
    hasAlpineLake: false,
    hasHarbor: true,
    hasCityGrid: true,
    hasFortWalls: false,
    elevationLevels: 2,
    coastRoughness: 0.35,
    detourBias: 0.35,
    roadStyle: 'asphalt_road',
    vegetation: 'urban_trees',
  },
  acropolis: {
    surfaceMode: 'marble_plaza',
    riverVariant: 'classic_east',
    hasRiver: true,
    hasAlpineLake: true,
    hasHarbor: true,
    hasCityGrid: false,
    hasFortWalls: false,
    elevationLevels: 3,
    coastRoughness: 0.55,
    detourBias: 0.55,
    roadStyle: 'marble_avenue',
    vegetation: 'cypress_olive',
  },
  fortress: {
    surfaceMode: 'stone_citadel',
    riverVariant: 'none',
    hasRiver: false,
    hasAlpineLake: false,
    hasHarbor: true,
    hasCityGrid: false,
    hasFortWalls: true,
    elevationLevels: 3,
    coastRoughness: 0.65,
    detourBias: 0.5,
    roadStyle: 'stone_cobble',
    vegetation: 'pine_alpine',
  },
  archipelago_inner: {
    surfaceMode: 'nature_green',
    riverVariant: 'west_meander',
    hasRiver: true,
    hasAlpineLake: true,
    hasHarbor: true,
    hasCityGrid: false,
    hasFortWalls: false,
    elevationLevels: 2,
    coastRoughness: 0.9,
    detourBias: 0.78,
    roadStyle: 'dirt_trail',
    vegetation: 'tropical_palm',
  },
  highlands: {
    surfaceMode: 'nature_green',
    riverVariant: 'central_cascade',
    hasRiver: true,
    hasAlpineLake: true,
    hasHarbor: false,
    hasCityGrid: false,
    hasFortWalls: false,
    elevationLevels: 3,
    coastRoughness: 0.75,
    detourBias: 0.7,
    roadStyle: 'dirt_trail',
    vegetation: 'pine_alpine',
  },
  heritage: {
    surfaceMode: 'colonial_stone',
    riverVariant: 'west_meander',
    hasRiver: true,
    hasAlpineLake: true,
    hasHarbor: true,
    hasCityGrid: false,
    hasFortWalls: true,
    elevationLevels: 2,
    coastRoughness: 0.68,
    detourBias: 0.62,
    roadStyle: 'stone_cobble',
    vegetation: 'babassu_colonial',
  },
};

function withTerrain(
  archetype: IslandArchetype,
  overrides: Partial<IslandTerrainProfile> = {}
): IslandTerrainProfile {
  const merged = { ...ARCHETYPE_DEFAULTS[archetype], ...overrides };
  if (merged.riverVariant === 'none') {
    merged.hasRiver = false;
    merged.hasAlpineLake = false;
  } else if (merged.riverVariant === 'urban_canal') {
    merged.hasRiver = true;
    merged.hasAlpineLake = false;
  } else {
    merged.hasRiver = true;
  }
  return merged;
}

// =========================================================
// CATÁLOGO OFICIAL DOS 25 MAPAS
// =========================================================
export const ISLAND_THEMES: Record<IslandThemeId, IslandThemeConfig> = {
  // 1. Conhecimentos Bancários — Ilha Metrópole Financeira (Concreto Urbano + Canal Portuário Reto)
  banking: {
    id: 'banking',
    order: 1,
    name: 'Conhecimentos Bancários',
    archetype: 'metropolis',
    legacyBiomeId: 'finance',
    label: 'Metrópole do Cofre Central',
    badge: 'Sistema Financeiro',
    iconKey: 'finance',
    monument: 'bank_vault',
    palette: {
      primary: '#f59e0b',
      secondary: '#b45309',
      glow: 'rgba(245, 158, 11, 0.45)',
      pathActive: '#fbbf24',
      pathLocked: 'rgba(251, 191, 36, 0.24)',
      bgGradient: 'linear-gradient(135deg, #1f1708 0%, #3a260a 52%, #17120a 100%)',
      oceanDeep: '#091f38',
      oceanShallow: '#13496b',
      oceanFoam: '#bae6fd',
      shoreSand: '#cbd5e1',
      cliffLight: '#64748b',
      cliffDark: '#334155',
      landBase: '#6e7b8a',
      landMid: '#808e9e',
      landHigh: '#93a1b2',
      waterInner: '#1e88b5',
      roadBase: '#1e293b',
      roadBorder: '#e2e8f0',
      roadStripe: '#facc15',
      roofAccent: '#d97706',
    },
    terrain: withTerrain('metropolis', {
      surfaceMode: 'urban_city',
      riverVariant: 'none',
      hasCityGrid: true,
      roadStyle: 'asphalt_road',
    }),
  },

  // 2. Direito Previdenciário — Fortaleza Costeira de Pedra + Rio Oeste
  social_security: {
    id: 'social_security',
    order: 2,
    name: 'Direito Previdenciário',
    archetype: 'fortress',
    legacyBiomeId: 'social',
    label: 'Fortaleza Previdenciária',
    badge: 'Escudo Social',
    iconKey: 'social',
    monument: 'shield_citadel',
    palette: {
      primary: '#0ea5e9',
      secondary: '#0369a1',
      glow: 'rgba(14, 165, 233, 0.45)',
      pathActive: '#38bdf8',
      pathLocked: 'rgba(56, 189, 248, 0.24)',
      bgGradient: 'linear-gradient(135deg, #081b2e 0%, #0d3252 52%, #091524 100%)',
      oceanDeep: '#082038',
      oceanShallow: '#0e4c75',
      oceanFoam: '#bae6fd',
      shoreSand: '#cbd5e1',
      cliffLight: '#64748b',
      cliffDark: '#334155',
      landBase: '#5b6c78',
      landMid: '#6d7f8c',
      landHigh: '#8295a3',
      waterInner: '#2998c9',
      roadBase: '#475569',
      roadBorder: '#cbd5e1',
      roadStripe: '#e0f2fe',
      roofAccent: '#0284c7',
    },
    terrain: withTerrain('fortress', {
      surfaceMode: 'stone_citadel',
      riverVariant: 'west_meander',
      hasAlpineLake: true,
      roadStyle: 'stone_cobble',
    }),
  },

  // 3. Direito Constitucional — Acrópole de Mármore & Travertino
  constitutional_law: {
    id: 'constitutional_law',
    order: 3,
    name: 'Direito Constitucional',
    archetype: 'acropolis',
    legacyBiomeId: 'law',
    label: 'Acrópole da Carta Magna',
    badge: 'Ordem Constitucional',
    iconKey: 'law',
    monument: 'constitution_temple',
    palette: {
      primary: '#8b5cf6',
      secondary: '#5b21b6',
      glow: 'rgba(139, 92, 246, 0.45)',
      pathActive: '#a78bfa',
      pathLocked: 'rgba(167, 139, 250, 0.24)',
      bgGradient: 'linear-gradient(135deg, #191030 0%, #2d1b59 52%, #130c24 100%)',
      oceanDeep: '#0c2344',
      oceanShallow: '#1b4f7a',
      oceanFoam: '#ddd6fe',
      shoreSand: '#ebe2cc',
      cliffLight: '#9ca3af',
      cliffDark: '#52525b',
      landBase: '#9c9689',
      landMid: '#afa89a',
      landHigh: '#c2bcae',
      waterInner: '#38bdf8',
      roadBase: '#e5e7eb',
      roadBorder: '#9ca3af',
      roadStripe: '#8b5cf6',
      roofAccent: '#7c3aed',
    },
    terrain: withTerrain('acropolis', {
      surfaceMode: 'marble_plaza',
      riverVariant: 'classic_east',
      roadStyle: 'marble_avenue',
    }),
  },

  // 4. Direito Administrativo — Esplanada Cívica Urbana (Sem rio florestal!)
  administrative_law: {
    id: 'administrative_law',
    order: 4,
    name: 'Direito Administrativo',
    archetype: 'metropolis',
    legacyBiomeId: 'law',
    label: 'Esplanada dos Poderes',
    badge: 'Gestão Pública',
    iconKey: 'law',
    monument: 'civic_palace',
    palette: {
      primary: '#6366f1',
      secondary: '#3730a3',
      glow: 'rgba(99, 102, 241, 0.45)',
      pathActive: '#818cf8',
      pathLocked: 'rgba(129, 140, 248, 0.24)',
      bgGradient: 'linear-gradient(135deg, #121330 0%, #242761 52%, #0e1026 100%)',
      oceanDeep: '#0b2242',
      oceanShallow: '#174978',
      oceanFoam: '#c7d2fe',
      shoreSand: '#d6d3ce',
      cliffLight: '#7c8798',
      cliffDark: '#475569',
      landBase: '#788291',
      landMid: '#8a95a6',
      landHigh: '#9da8ba',
      waterInner: '#2bb3d6',
      roadBase: '#334155',
      roadBorder: '#e2e8f0',
      roadStripe: '#c7d2fe',
      roofAccent: '#4f46e5',
    },
    terrain: withTerrain('metropolis', {
      surfaceMode: 'urban_city',
      riverVariant: 'none',
      roadStyle: 'marble_avenue',
    }),
  },

  // 5. Direito Penal — Bastião de Pedra Escura (Sem rio!)
  criminal_law: {
    id: 'criminal_law',
    order: 5,
    name: 'Direito Penal',
    archetype: 'fortress',
    legacyBiomeId: 'law',
    label: 'Bastião da Justiça Penal',
    badge: 'Vigilância & Lei',
    iconKey: 'law',
    monument: 'justice_fortress',
    palette: {
      primary: '#ef4444',
      secondary: '#991b1b',
      glow: 'rgba(239, 68, 68, 0.45)',
      pathActive: '#f87171',
      pathLocked: 'rgba(248, 113, 113, 0.24)',
      bgGradient: 'linear-gradient(135deg, #240b0d 0%, #471419 52%, #18080a 100%)',
      oceanDeep: '#0f172a',
      oceanShallow: '#1e3a5f',
      oceanFoam: '#cbd5e1',
      shoreSand: '#a8a29e',
      cliffLight: '#57534e',
      cliffDark: '#292524',
      landBase: '#52525b',
      landMid: '#63636e',
      landHigh: '#757582',
      waterInner: '#2c7da0',
      roadBase: '#27272a',
      roadBorder: '#a1a1aa',
      roadStripe: '#fca5a5',
      roofAccent: '#b91c1c',
    },
    terrain: withTerrain('fortress', {
      surfaceMode: 'stone_citadel',
      riverVariant: 'none',
      roadStyle: 'stone_cobble',
    }),
  },

  // 6. Português — Vila Literária de Pedra & Rio Oeste
  portuguese: {
    id: 'portuguese',
    order: 6,
    name: 'Português',
    archetype: 'heritage',
    legacyBiomeId: 'language',
    label: 'Vale dos Pergaminhos',
    badge: 'Linguagem & Escrita',
    iconKey: 'language',
    monument: 'grand_library',
    palette: {
      primary: '#10b981',
      secondary: '#047857',
      glow: 'rgba(16, 185, 129, 0.45)',
      pathActive: '#34d399',
      pathLocked: 'rgba(52, 211, 153, 0.24)',
      bgGradient: 'linear-gradient(135deg, #072219 0%, #0d4030 52%, #071913 100%)',
      oceanDeep: '#092e3b',
      oceanShallow: '#115e6d',
      oceanFoam: '#a7f3d0',
      shoreSand: '#ead9b0',
      cliffLight: '#9c8364',
      cliffDark: '#69533a',
      landBase: '#7c8c72',
      landMid: '#8fa184',
      landHigh: '#a3b598',
      waterInner: '#2dd4bf',
      roadBase: '#b89f74',
      roadBorder: '#7d6746',
      roadStripe: '#fef3c7',
      roofAccent: '#c2410c',
    },
    terrain: withTerrain('heritage', {
      surfaceMode: 'colonial_stone',
      riverVariant: 'west_meander',
      hasFortWalls: false,
      roadStyle: 'stone_cobble',
      vegetation: 'cypress_olive',
    }),
  },

  // 7. Matemática — Terras Altas Pitagóricas (Natureza + Rio Clássico Leste)
  math: {
    id: 'math',
    order: 7,
    name: 'Matemática',
    archetype: 'highlands',
    legacyBiomeId: 'math',
    label: 'Platô Pitagórico',
    badge: 'Precisão & Cálculo',
    iconKey: 'math',
    monument: 'math_observatory',
    palette: {
      primary: '#f97316',
      secondary: '#c2410c',
      glow: 'rgba(249, 115, 22, 0.45)',
      pathActive: '#fb923c',
      pathLocked: 'rgba(251, 146, 60, 0.24)',
      bgGradient: 'linear-gradient(135deg, #241108 0%, #47200c 52%, #1a0d07 100%)',
      oceanDeep: '#0b2540',
      oceanShallow: '#164d73',
      oceanFoam: '#fed7aa',
      shoreSand: '#e3cfa6',
      cliffLight: '#9a7b5c',
      cliffDark: '#634a34',
      landBase: '#5d8a55',
      landMid: '#72a167',
      landHigh: '#8ab87d',
      waterInner: '#38bdf8',
      roadBase: '#c9a673',
      roadBorder: '#8c6c42',
      roadStripe: '#ffedd5',
      roofAccent: '#ea580c',
    },
    terrain: withTerrain('highlands', {
      surfaceMode: 'nature_green',
      riverVariant: 'classic_east',
      roadStyle: 'stone_cobble',
    }),
  },

  // 8. Matemática Financeira — Centro Financeiro 100% Urbano (Sem rio!)
  financial_math: {
    id: 'financial_math',
    order: 8,
    name: 'Matemática Financeira',
    archetype: 'metropolis',
    legacyBiomeId: 'finance',
    label: 'Distrito de Juros & Câmbio',
    badge: 'Cálculo Financeiro',
    iconKey: 'finance',
    monument: 'exchange_tower',
    palette: {
      primary: '#eab308',
      secondary: '#a16207',
      glow: 'rgba(234, 179, 8, 0.45)',
      pathActive: '#facc15',
      pathLocked: 'rgba(250, 204, 21, 0.24)',
      bgGradient: 'linear-gradient(135deg, #211a06 0%, #42330b 52%, #171206 100%)',
      oceanDeep: '#09233d',
      oceanShallow: '#134b6b',
      oceanFoam: '#fef08a',
      shoreSand: '#d6d0c4',
      cliffLight: '#78716c',
      cliffDark: '#44403c',
      landBase: '#78756c',
      landMid: '#8a867c',
      landHigh: '#9e9a8f',
      waterInner: '#22b8cf',
      roadBase: '#1e293b',
      roadBorder: '#e2e8f0',
      roadStripe: '#facc15',
      roofAccent: '#ca8a04',
    },
    terrain: withTerrain('metropolis', {
      surfaceMode: 'urban_city',
      riverVariant: 'none',
      roadStyle: 'asphalt_road',
    }),
  },

  // 9. Informática — Ilha Placa-Mãe / Núcleo Cibernético (Sem mato e sem rio!)
  it_tech: {
    id: 'it_tech',
    order: 9,
    name: 'Informática',
    archetype: 'metropolis',
    legacyBiomeId: 'tech',
    label: 'Núcleo Cibernético',
    badge: 'Sistemas & Redes',
    iconKey: 'tech',
    monument: 'cyber_core',
    palette: {
      primary: '#06b6d4',
      secondary: '#0e7490',
      glow: 'rgba(6, 182, 212, 0.48)',
      pathActive: '#22d3ee',
      pathLocked: 'rgba(34, 211, 238, 0.24)',
      bgGradient: 'linear-gradient(135deg, #061c24 0%, #0c3947 52%, #05141a 100%)',
      oceanDeep: '#041421',
      oceanShallow: '#09344a',
      oceanFoam: '#67e8f9',
      shoreSand: '#334155',
      cliffLight: '#334155',
      cliffDark: '#0f172a',
      landBase: '#142436',
      landMid: '#1c324a',
      landHigh: '#254261',
      waterInner: '#06b6d4',
      roadBase: '#0b1320',
      roadBorder: '#38bdf8',
      roadStripe: '#22d3ee',
      roofAccent: '#0891b2',
    },
    terrain: withTerrain('metropolis', {
      surfaceMode: 'cyber_grid',
      riverVariant: 'none',
      roadStyle: 'neon_circuit',
      coastRoughness: 0.25,
    }),
  },

  // 10. Raciocínio Lógico — Arquipélago com Cascata Central Sul
  logical_reasoning: {
    id: 'logical_reasoning',
    order: 10,
    name: 'Raciocínio Lógico',
    archetype: 'archipelago_inner',
    legacyBiomeId: 'math',
    label: 'Arquipélago dos Enigmas',
    badge: 'Dedução & Lógica',
    iconKey: 'math',
    monument: 'logic_labyrinth',
    palette: {
      primary: '#a855f7',
      secondary: '#7e22ce',
      glow: 'rgba(168, 85, 247, 0.45)',
      pathActive: '#c084fc',
      pathLocked: 'rgba(192, 132, 252, 0.24)',
      bgGradient: 'linear-gradient(135deg, #1b0d2e 0%, #341759 52%, #130921 100%)',
      oceanDeep: '#101d42',
      oceanShallow: '#1e4273',
      oceanFoam: '#e9d5ff',
      shoreSand: '#dfd5c5',
      cliffLight: '#7c748c',
      cliffDark: '#4a4359',
      landBase: '#4c806a',
      landMid: '#5e967e',
      landHigh: '#75ad95',
      waterInner: '#38bdf8',
      roadBase: '#cbd5e1',
      roadBorder: '#64748b',
      roadStripe: '#c084fc',
      roofAccent: '#9333ea',
    },
    terrain: withTerrain('archipelago_inner', {
      surfaceMode: 'nature_green',
      riverVariant: 'central_cascade',
      roadStyle: 'stone_cobble',
      vegetation: 'cypress_olive',
    }),
  },

  // 11. Física — Pico Eletromagnético com Cascata Central
  physics: {
    id: 'physics',
    order: 11,
    name: 'Física',
    archetype: 'highlands',
    legacyBiomeId: 'math',
    label: 'Pico Eletromagnético',
    badge: 'Forças & Energia',
    iconKey: 'math',
    monument: 'physics_coil',
    palette: {
      primary: '#3b82f6',
      secondary: '#1d4ed8',
      glow: 'rgba(59, 130, 246, 0.45)',
      pathActive: '#60a5fa',
      pathLocked: 'rgba(96, 165, 250, 0.24)',
      bgGradient: 'linear-gradient(135deg, #091730 0%, #132e5e 52%, #071224 100%)',
      oceanDeep: '#071b36',
      oceanShallow: '#103e6b',
      oceanFoam: '#bfdbfe',
      shoreSand: '#cfd4dc',
      cliffLight: '#6b7c93',
      cliffDark: '#3c4a5e',
      landBase: '#457668',
      landMid: '#558a7b',
      landHigh: '#6ba191',
      waterInner: '#38bdf8',
      roadBase: '#334155',
      roadBorder: '#cbd5e1',
      roadStripe: '#93c5fd',
      roofAccent: '#2563eb',
    },
    terrain: withTerrain('highlands', {
      surfaceMode: 'nature_green',
      riverVariant: 'central_cascade',
      roadStyle: 'asphalt_road',
      vegetation: 'pine_alpine',
    }),
  },

  // 12. Química — Lagoa Alquímica com Rio Oeste
  chemistry: {
    id: 'chemistry',
    order: 12,
    name: 'Química',
    archetype: 'archipelago_inner',
    legacyBiomeId: 'tech',
    label: 'Lagoa Alquímica',
    badge: 'Matéria & Reações',
    iconKey: 'tech',
    monument: 'alchemy_lab',
    palette: {
      primary: '#14b8a6',
      secondary: '#0f766e',
      glow: 'rgba(20, 184, 166, 0.45)',
      pathActive: '#2dd4bf',
      pathLocked: 'rgba(45, 212, 191, 0.24)',
      bgGradient: 'linear-gradient(135deg, #062121 0%, #0d403f 52%, #051717 100%)',
      oceanDeep: '#062b36',
      oceanShallow: '#0d5e66',
      oceanFoam: '#99f6e4',
      shoreSand: '#dfd7bd',
      cliffLight: '#6b8280',
      cliffDark: '#3f5250',
      landBase: '#3c856b',
      landMid: '#4f9c80',
      landHigh: '#67b598',
      waterInner: '#2dd4bf',
      roadBase: '#b7c4be',
      roadBorder: '#647870',
      roadStripe: '#5eead4',
      roofAccent: '#0d9488',
    },
    terrain: withTerrain('archipelago_inner', {
      surfaceMode: 'nature_green',
      riverVariant: 'west_meander',
      roadStyle: 'stone_cobble',
      vegetation: 'tropical_palm',
    }),
  },

  // 13. Legislação de Trânsito — Ilha Rodoviária & Cidade Viária (100% Urbana, Sem Rio!)
  traffic_law: {
    id: 'traffic_law',
    order: 13,
    name: 'Legislação de Trânsito',
    archetype: 'metropolis',
    legacyBiomeId: 'world',
    label: 'Ilha Viária & CTB',
    badge: 'Vias & Sinalização',
    iconKey: 'world',
    monument: 'traffic_tower',
    palette: {
      primary: '#fbbf24',
      secondary: '#d97706',
      glow: 'rgba(251, 191, 36, 0.45)',
      pathActive: '#fde047',
      pathLocked: 'rgba(253, 224, 71, 0.24)',
      bgGradient: 'linear-gradient(135deg, #1f1907 0%, #3d300c 52%, #171307 100%)',
      oceanDeep: '#09243d',
      oceanShallow: '#145073',
      oceanFoam: '#bae6fd',
      shoreSand: '#cbd5e1',
      cliffLight: '#6b7280',
      cliffDark: '#374151',
      landBase: '#6f7c87',
      landMid: '#808e9a',
      landHigh: '#94a2ae',
      waterInner: '#26a9cc',
      roadBase: '#1e293b',
      roadBorder: '#f8fafc',
      roadStripe: '#facc15',
      roofAccent: '#dc2626',
    },
    terrain: withTerrain('metropolis', {
      surfaceMode: 'urban_city',
      riverVariant: 'none',
      roadStyle: 'asphalt_road',
      detourBias: 0.42,
    }),
  },

  // 14. Língua Inglesa — Baía Atlântica com Rio Oeste
  english: {
    id: 'english',
    order: 14,
    name: 'Língua Inglesa',
    archetype: 'archipelago_inner',
    legacyBiomeId: 'language',
    label: 'Baía Atlântica',
    badge: 'Global & Fluency',
    iconKey: 'language',
    monument: 'clock_bridge',
    palette: {
      primary: '#2563eb',
      secondary: '#1e40af',
      glow: 'rgba(37, 99, 235, 0.45)',
      pathActive: '#60a5fa',
      pathLocked: 'rgba(96, 165, 250, 0.24)',
      bgGradient: 'linear-gradient(135deg, #0b1633 0%, #172d63 52%, #081024 100%)',
      oceanDeep: '#0a2244',
      oceanShallow: '#164d7d',
      oceanFoam: '#dbeafe',
      shoreSand: '#dfd4be',
      cliffLight: '#838b96',
      cliffDark: '#4f5661',
      landBase: '#4c805d',
      landMid: '#5e9670',
      landHigh: '#73ab84',
      waterInner: '#3b82f6',
      roadBase: '#94a3b8',
      roadBorder: '#475569',
      roadStripe: '#f8fafc',
      roofAccent: '#dc2626',
    },
    terrain: withTerrain('archipelago_inner', {
      surfaceMode: 'nature_green',
      riverVariant: 'west_meander',
      roadStyle: 'stone_cobble',
      vegetation: 'urban_trees',
    }),
  },

  // 15. Ética e Cidadania — Ágora de Mármore Seca (Sem rio!)
  ethics: {
    id: 'ethics',
    order: 15,
    name: 'Ética e Cidadania',
    archetype: 'acropolis',
    legacyBiomeId: 'law',
    label: 'Ágora da Cidadania',
    badge: 'Valores & Conduta',
    iconKey: 'law',
    monument: 'agora_plaza',
    palette: {
      primary: '#22c55e',
      secondary: '#15803d',
      glow: 'rgba(34, 197, 94, 0.45)',
      pathActive: '#4ade80',
      pathLocked: 'rgba(74, 222, 128, 0.24)',
      bgGradient: 'linear-gradient(135deg, #082112 0%, #104023 52%, #06170d 100%)',
      oceanDeep: '#0a2b42',
      oceanShallow: '#145b78',
      oceanFoam: '#bbf7d0',
      shoreSand: '#eee3c8',
      cliffLight: '#a69d8b',
      cliffDark: '#6e6658',
      landBase: '#a49e8f',
      landMid: '#b5afa0',
      landHigh: '#c7c1b2',
      waterInner: '#38bdf8',
      roadBase: '#f1ede4',
      roadBorder: '#a89f8d',
      roadStripe: '#16a34a',
      roofAccent: '#16a34a',
    },
    terrain: withTerrain('acropolis', {
      surfaceMode: 'marble_plaza',
      riverVariant: 'none',
      roadStyle: 'marble_avenue',
      vegetation: 'cypress_olive',
    }),
  },

  // 16. Geografia / Geopolítica — Arquipélago Cartográfico Natural
  geography: {
    id: 'geography',
    order: 16,
    name: 'Geografia / Geopolítica',
    archetype: 'archipelago_inner',
    legacyBiomeId: 'world',
    label: 'Arquipélago Cartográfico',
    badge: 'Território & Mundo',
    iconKey: 'world',
    monument: 'cartography_lighthouse',
    palette: {
      primary: '#0284c7',
      secondary: '#0369a1',
      glow: 'rgba(2, 132, 199, 0.45)',
      pathActive: '#38bdf8',
      pathLocked: 'rgba(56, 189, 248, 0.24)',
      bgGradient: 'linear-gradient(135deg, #071c2e 0%, #0e3859 52%, #061421 100%)',
      oceanDeep: '#072440',
      oceanShallow: '#115880',
      oceanFoam: '#bae6fd',
      shoreSand: '#ecd8a8',
      cliffLight: '#947e62',
      cliffDark: '#614e39',
      landBase: '#4b8f5c',
      landMid: '#60a66f',
      landHigh: '#79bd85',
      waterInner: '#29b6f6',
      roadBase: '#d4bc91',
      roadBorder: '#917a53',
      roadStripe: '#fef3c7',
      roofAccent: '#e11d48',
    },
    terrain: withTerrain('archipelago_inner', {
      surfaceMode: 'nature_green',
      riverVariant: 'classic_east',
      roadStyle: 'dirt_trail',
      vegetation: 'tropical_palm',
    }),
  },

  // 17. História do Brasil — Vila Histórica & Baía de Vera Cruz
  brazil_history: {
    id: 'brazil_history',
    order: 17,
    name: 'História do Brasil',
    archetype: 'heritage',
    legacyBiomeId: 'world',
    label: 'Baía de Vera Cruz',
    badge: 'Raízes do Brasil',
    iconKey: 'world',
    monument: 'colonial_mansion',
    palette: {
      primary: '#16a34a',
      secondary: '#ca8a04',
      glow: 'rgba(22, 163, 74, 0.45)',
      pathActive: '#4ade80',
      pathLocked: 'rgba(74, 222, 128, 0.24)',
      bgGradient: 'linear-gradient(135deg, #092112 0%, #163d1e 52%, #1d1a08 100%)',
      oceanDeep: '#072b42',
      oceanShallow: '#0f627d',
      oceanFoam: '#bae6fd',
      shoreSand: '#f0dba8',
      cliffLight: '#a6825b',
      cliffDark: '#6e5134',
      landBase: '#87836e',
      landMid: '#99957f',
      landHigh: '#aba790',
      waterInner: '#26b0cf',
      roadBase: '#cbb48c',
      roadBorder: '#8a724d',
      roadStripe: '#fef08a',
      roofAccent: '#c2410c',
    },
    terrain: withTerrain('heritage', {
      surfaceMode: 'colonial_stone',
      riverVariant: 'classic_east',
      roadStyle: 'stone_cobble',
      vegetation: 'tropical_palm',
    }),
  },

  // 18. História do Maranhão — Centro Histórico de Pedra, Azulejos Azuis & Rio Oeste
  maranhao_history: {
    id: 'maranhao_history',
    order: 18,
    name: 'História do Maranhão',
    archetype: 'heritage',
    legacyBiomeId: 'world',
    label: 'Ilha dos Azulejos & Babaçu',
    badge: 'Patrimônio Maranhense',
    iconKey: 'world',
    monument: 'maranhao_tiles_fort',
    palette: {
      primary: '#e11d48',
      secondary: '#1d4ed8',
      glow: 'rgba(225, 29, 72, 0.45)',
      pathActive: '#fb7185',
      pathLocked: 'rgba(251, 113, 133, 0.24)',
      bgGradient: 'linear-gradient(135deg, #240b16 0%, #3b142c 48%, #0e1e3d 100%)',
      oceanDeep: '#082742',
      oceanShallow: '#135f82',
      oceanFoam: '#e0f2fe',
      shoreSand: '#f5e4be',
      cliffLight: '#b08660',
      cliffDark: '#755336',
      landBase: '#918778',
      landMid: '#a39988',
      landHigh: '#b5ab9a',
      waterInner: '#22b8cf',
      roadBase: '#d6c4a3',
      roadBorder: '#8c7758',
      roadStripe: '#2563eb',
      roofAccent: '#b91c1c',
    },
    terrain: withTerrain('heritage', {
      surfaceMode: 'colonial_stone',
      riverVariant: 'west_meander',
      hasFortWalls: true,
      hasHarbor: true,
      roadStyle: 'stone_cobble',
      vegetation: 'babassu_colonial',
    }),
  },

  // 19. História do Mundo — Acrópole das Civilizações (Mármore + Cascata Central)
  world_history: {
    id: 'world_history',
    order: 19,
    name: 'História do Mundo',
    archetype: 'acropolis',
    legacyBiomeId: 'world',
    label: 'Acrópole das Civilizações',
    badge: 'Eras & Impérios',
    iconKey: 'world',
    monument: 'world_acropolis',
    palette: {
      primary: '#d97706',
      secondary: '#92400e',
      glow: 'rgba(217, 119, 6, 0.45)',
      pathActive: '#f59e0b',
      pathLocked: 'rgba(245, 158, 11, 0.24)',
      bgGradient: 'linear-gradient(135deg, #241608 0%, #45280d 52%, #1a1007 100%)',
      oceanDeep: '#0a243d',
      oceanShallow: '#155075',
      oceanFoam: '#fde68a',
      shoreSand: '#ebd6ab',
      cliffLight: '#a38968',
      cliffDark: '#6b553b',
      landBase: '#a8977d',
      landMid: '#baa98e',
      landHigh: '#ccbba0',
      waterInner: '#38bdf8',
      roadBase: '#dfd2b8',
      roadBorder: '#9c8a6b',
      roadStripe: '#fde68a',
      roofAccent: '#b45309',
    },
    terrain: withTerrain('acropolis', {
      surfaceMode: 'marble_plaza',
      riverVariant: 'central_cascade',
      roadStyle: 'marble_avenue',
      vegetation: 'cypress_olive',
    }),
  },

  // 20. Mapa Genérico de Direito — Santuário de Mármore + Cascata Central
  generic_law: {
    id: 'generic_law',
    order: 20,
    name: 'Mapa Genérico de Direito',
    archetype: 'acropolis',
    legacyBiomeId: 'law',
    label: 'Santuário das Leis',
    badge: 'Ordem & Justiça',
    iconKey: 'law',
    monument: 'law_scales_sanctuary',
    palette: {
      primary: '#8b5cf6',
      secondary: '#5b21b6',
      glow: 'rgba(139, 92, 246, 0.45)',
      pathActive: '#a78bfa',
      pathLocked: 'rgba(167, 139, 250, 0.24)',
      bgGradient: 'linear-gradient(135deg, #191030 0%, #2d1b59 52%, #130c24 100%)',
      oceanDeep: '#0c2242',
      oceanShallow: '#194d78',
      oceanFoam: '#ddd6fe',
      shoreSand: '#e8dec8',
      cliffLight: '#949aa6',
      cliffDark: '#575d6b',
      landBase: '#95929c',
      landMid: '#a7a4ae',
      landHigh: '#bab7c2',
      waterInner: '#38bdf8',
      roadBase: '#e2e5ec',
      roadBorder: '#9ca3af',
      roadStripe: '#8b5cf6',
      roofAccent: '#6d28d9',
    },
    terrain: withTerrain('acropolis', {
      surfaceMode: 'marble_plaza',
      riverVariant: 'central_cascade',
      roadStyle: 'marble_avenue',
    }),
  },

  // 21. Mapa Genérico Financeiro — Cidade Financeira com Canal Urbano
  generic_finance: {
    id: 'generic_finance',
    order: 21,
    name: 'Mapa Genérico Financeiro',
    archetype: 'metropolis',
    legacyBiomeId: 'finance',
    label: 'Cidadela Financeira',
    badge: 'Cofre & Mercado',
    iconKey: 'finance',
    monument: 'finance_tower',
    palette: {
      primary: '#f59e0b',
      secondary: '#b45309',
      glow: 'rgba(245, 158, 11, 0.45)',
      pathActive: '#fbbf24',
      pathLocked: 'rgba(251, 191, 36, 0.24)',
      bgGradient: 'linear-gradient(135deg, #1f1708 0%, #3a260a 52%, #17120a 100%)',
      oceanDeep: '#0a243d',
      oceanShallow: '#144c6e',
      oceanFoam: '#fde68a',
      shoreSand: '#cbd5e1',
      cliffLight: '#64748b',
      cliffDark: '#334155',
      landBase: '#6e7b8a',
      landMid: '#808e9e',
      landHigh: '#93a1b2',
      waterInner: '#1e88b5',
      roadBase: '#1e293b',
      roadBorder: '#e2e8f0',
      roadStripe: '#fbbf24',
      roofAccent: '#d97706',
    },
    terrain: withTerrain('metropolis', {
      surfaceMode: 'urban_city',
      riverVariant: 'none',
      hasCityGrid: true,
      roadStyle: 'asphalt_road',
    }),
  },

  // 22. Mapa Genérico Carreira Policial — Base Tática de Pedra/Asfalto (Sem Rio!)
  generic_police: {
    id: 'generic_police',
    order: 22,
    name: 'Mapa Genérico Carreira Policial',
    archetype: 'fortress',
    legacyBiomeId: 'social',
    label: 'Quartel-General Tático',
    badge: 'Carreira Policial',
    iconKey: 'social',
    monument: 'tactical_hq',
    palette: {
      primary: '#38bdf8',
      secondary: '#1e3a8a',
      glow: 'rgba(56, 189, 248, 0.45)',
      pathActive: '#60a5fa',
      pathLocked: 'rgba(96, 165, 250, 0.24)',
      bgGradient: 'linear-gradient(135deg, #091326 0%, #15294d 52%, #070e1c 100%)',
      oceanDeep: '#09182e',
      oceanShallow: '#14385c',
      oceanFoam: '#bae6fd',
      shoreSand: '#94a3b8',
      cliffLight: '#5c6673',
      cliffDark: '#313842',
      landBase: '#53606e',
      landMid: '#647282',
      landHigh: '#768596',
      waterInner: '#2e86ab',
      roadBase: '#1e293b',
      roadBorder: '#cbd5e1',
      roadStripe: '#facc15',
      roofAccent: '#1d4ed8',
    },
    terrain: withTerrain('fortress', {
      surfaceMode: 'stone_citadel',
      riverVariant: 'none',
      roadStyle: 'asphalt_road',
      vegetation: 'pine_alpine',
    }),
  },

  // 23. Mapa Genérico Avulso 1 (Tropical / Esmeralda)
  generic_tropical: {
    id: 'generic_tropical',
    order: 23,
    name: 'Ilha Tropical Esmeralda',
    archetype: 'archipelago_inner',
    legacyBiomeId: 'emerald',
    label: 'Ilha Esmeralda Tropical',
    badge: 'Domínio Progressivo',
    iconKey: 'world',
    monument: 'emerald_falls',
    palette: {
      primary: '#10b981',
      secondary: '#059669',
      glow: 'rgba(16, 185, 129, 0.45)',
      pathActive: '#34d399',
      pathLocked: 'rgba(52, 211, 153, 0.24)',
      bgGradient: 'linear-gradient(135deg, #08201a 0%, #113b30 52%, #071713 100%)',
      oceanDeep: '#063247',
      oceanShallow: '#0d738a',
      oceanFoam: '#a7f3d0',
      shoreSand: '#f5e1ad',
      cliffLight: '#8c7a5b',
      cliffDark: '#594b34',
      landBase: '#339458',
      landMid: '#46ad6b',
      landHigh: '#5ec782',
      waterInner: '#2dd4bf',
      roadBase: '#d4bc91',
      roadBorder: '#967c52',
      roadStripe: '#fef3c7',
      roofAccent: '#059669',
    },
    terrain: withTerrain('archipelago_inner', {
      surfaceMode: 'nature_green',
      riverVariant: 'classic_east',
      roadStyle: 'dirt_trail',
      vegetation: 'tropical_palm',
    }),
    isFallback: true,
  },

  // 24. Mapa Genérico Avulso 2 (Oásis Dourado / Deserto)
  generic_desert: {
    id: 'generic_desert',
    order: 24,
    name: 'Oásis Dourado',
    archetype: 'highlands',
    legacyBiomeId: 'finance',
    label: 'Oásis das Dunas Douradas',
    badge: 'Expedição Solar',
    iconKey: 'crown',
    monument: 'desert_pyramid',
    palette: {
      primary: '#f59e0b',
      secondary: '#c2410c',
      glow: 'rgba(245, 158, 11, 0.45)',
      pathActive: '#fbbf24',
      pathLocked: 'rgba(251, 191, 36, 0.24)',
      bgGradient: 'linear-gradient(135deg, #261607 0%, #4d2c0e 52%, #1c1006 100%)',
      oceanDeep: '#0c2c47',
      oceanShallow: '#1a6482',
      oceanFoam: '#fef3c7',
      shoreSand: '#f3d494',
      cliffLight: '#c28b52',
      cliffDark: '#87582c',
      landBase: '#d9a75f',
      landMid: '#e3b874',
      landHigh: '#edc88a',
      waterInner: '#14b8a6',
      roadBase: '#b88346',
      roadBorder: '#7d5224',
      roadStripe: '#fef3c7',
      roofAccent: '#b45309',
    },
    terrain: withTerrain('highlands', {
      surfaceMode: 'desert_sand',
      riverVariant: 'oasis_stream',
      roadStyle: 'sand_track',
      vegetation: 'desert_oasis',
    }),
    isFallback: true,
  },

  // 25. Mapa Genérico Avulso 3 (Fiorde Nórdico / Neve)
  generic_nordic: {
    id: 'generic_nordic',
    order: 25,
    name: 'Fiorde Nórdico',
    archetype: 'highlands',
    legacyBiomeId: 'royal',
    label: 'Fiorde das Montanhas Nevadas',
    badge: 'Trilha Boreal',
    iconKey: 'crown',
    monument: 'nordic_citadel',
    palette: {
      primary: '#38bdf8',
      secondary: '#0284c7',
      glow: 'rgba(56, 189, 248, 0.45)',
      pathActive: '#7dd3fc',
      pathLocked: 'rgba(125, 211, 252, 0.24)',
      bgGradient: 'linear-gradient(135deg, #0c192c 0%, #152b4a 52%, #0a1424 100%)',
      oceanDeep: '#081e36',
      oceanShallow: '#15486e',
      oceanFoam: '#e0f2fe',
      shoreSand: '#cfdbe6',
      cliffLight: '#7b8c9e',
      cliffDark: '#475666',
      landBase: '#b9ccd9',
      landMid: '#d4e2ec',
      landHigh: '#edf4f9',
      waterInner: '#38bdf8',
      roadBase: '#94a3b8',
      roadBorder: '#64748b',
      roadStripe: '#f8fafc',
      roofAccent: '#0369a1',
    },
    terrain: withTerrain('highlands', {
      surfaceMode: 'nordic_snow',
      riverVariant: 'central_cascade',
      hasHarbor: true,
      roadStyle: 'snow_path',
      vegetation: 'nordic_spruce',
    }),
    isFallback: true,
  },
};

export const ISLAND_THEME_LIST: IslandThemeConfig[] = Object.values(ISLAND_THEMES).sort(
  (a, b) => a.order - b.order
);

export const FALLBACK_THEME_IDS: IslandThemeId[] = [
  'generic_tropical',
  'generic_desert',
  'generic_nordic',
];

export function getIslandThemeById(id?: string | null): IslandThemeConfig | null {
  if (!id) return null;
  return (ISLAND_THEMES as Record<string, IslandThemeConfig>)[id] || null;
}

function normalizeLabel(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function hashStringSeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

const DETECTION_RULES: Array<{ themeId: IslandThemeId; pattern: RegExp }> = [
  {
    themeId: 'maranhao_history',
    pattern: /(maranhao|maranhense|sao luis|balaiada|historia do ma\b)/,
  },
  {
    themeId: 'financial_math',
    pattern: /(matematica financ|mat\.?\s*financ|juros compostos|capitalizacao|amortizacao|sistemas de amortizacao|vpl|tir)/,
  },
  {
    themeId: 'banking',
    pattern: /(conhecimentos? bancar|sistema financeiro|\bsfn\b|mercado financeiro|mercado de capitais|operacoes bancar|produtos bancar|servicos bancar|\bbnb\b|banco do nordeste|banco do brasil|caixa economica|bacen|\bcmn\b|credito rural|pronaf|lavagem de dinheiro|atendimento bancar)/,
  },
  {
    themeId: 'social_security',
    pattern: /(previdenciari|seguridade social|\binss\b|\brgps\b|\brpps\b|beneficios previdenc|custeio previdenc|assistencia social|\bloas\b)/,
  },
  {
    themeId: 'constitutional_law',
    pattern: /(constitucional|constituicao federal|direitos fundamentais|controle de constitucionalidade|poder constituinte)/,
  },
  {
    themeId: 'administrative_law',
    pattern: /(direito administrat|administrativo|licitac|improbidade|atos administrativos|agentes publicos|poderes da administracao|servicos publicos|responsabilidade civil do estado)/,
  },
  {
    themeId: 'criminal_law',
    pattern: /(direito penal|processo penal|processual penal|codigo penal|criminologia|penal militar|lei de drogas|execucao penal|crimes contra)/,
  },
  {
    themeId: 'traffic_law',
    pattern: /(transito|\bctb\b|contran|detran|direcao defensiva|sinalizacao viaria|infracoes de transito|normas de circulacao)/,
  },
  {
    themeId: 'generic_police',
    pattern: /(carreira policial|policial|policia|\bprf\b|\bpf\b|\bpm\b|\bgcm\b|guarda municipal|seguranca publica|investigacao|pericia|criminalistica|armamento|operacoes especiais|legislacao especial|extravagante)/,
  },
  {
    themeId: 'ethics',
    pattern: /(etica|cidadania|deontologia|conduta publica|moralidade|direitos humanos|estatuto da igualdade)/,
  },
  {
    themeId: 'brazil_history',
    pattern: /(historia do brasil|brasil colonia|brasil imperio|brasil republica|era vargas|ditadura militar|historia brasileira)/,
  },
  {
    themeId: 'world_history',
    pattern: /(historia do mundo|historia geral|historia mundial|antiguidade|idade media|idade moderna|idade contemporanea|guerra fria|revolucao industrial|revolucao francesa|\bhistoria\b)/,
  },
  {
    themeId: 'geography',
    pattern: /(geografia|geopolitica|cartografia|climatologia|biomas|urbanizacao|demografia|atualidades|relacoes internacionais)/,
  },
  {
    themeId: 'portuguese',
    pattern: /(portugues|lingua portuguesa|gramatica|interpretacao de texto|compreensao de texto|redacao|ortografia|sintaxe|morfologia|literatura)/,
  },
  {
    themeId: 'english',
    pattern: /(ingles|lingua inglesa|english|lingua estrangeira|espanhol|idiomas)/,
  },
  {
    themeId: 'logical_reasoning',
    pattern: /(raciocinio logico|\brlm\b|logica|proposicoes|tabela verdade|silogismo|combinatoria|probabilidade|estatistica)/,
  },
  {
    themeId: 'math',
    pattern: /(matematica|algebra|geometria|trigonometria|calculo|aritmetica|funcoes|equacoes|matrizes)/,
  },
  {
    themeId: 'physics',
    pattern: /(fisica|mecanica|cinematica|dinamica|termodinamica|eletromagnetismo|optica|ondulatoria|astronomia)/,
  },
  {
    themeId: 'chemistry',
    pattern: /(quimica|estequiometria|atomistica|organica|inorganica|termoquimica|solucoes|eletroquimica|bioquimica)/,
  },
  {
    themeId: 'it_tech',
    pattern: /(informatica|tecnologia da informacao|computacao|sistemas operacionais|redes de computadores|seguranca da informacao|banco de dados|programacao|algoritmos|software|hardware|excel|word|planilhas|inteligencia artificial|ciencia de dados|\bti\b)/,
  },
  {
    themeId: 'generic_law',
    pattern: /(direito|legislacao|leis|normas|juridic|civil|processual|tributario|trabalhista|trabalho|empresarial|eleitoral|ambiental|consumidor|estatuto|regimento)/,
  },
  {
    themeId: 'generic_finance',
    pattern: /(financ|econom|contabil|auditoria|orcamento|\bafo\b|tesouro|investiment|tributos|fiscal|vendas|negociacao|gestao|administracao)/,
  },
  {
    themeId: 'generic_tropical',
    pattern: /(tropical|esmeralda|praia|selva|amazonia)/,
  },
  {
    themeId: 'generic_desert',
    pattern: /(deserto|oasis|dunas|egito|sahara|dourado)/,
  },
  {
    themeId: 'generic_nordic',
    pattern: /(nordico|fiorde|neve|gelo|boreal|alpino|artico)/,
  },
];

export function detectIslandTheme(
  name: string,
  fallbackSeed?: number,
  explicitThemeId?: IslandThemeId | null
): IslandThemeConfig {
  if (explicitThemeId && ISLAND_THEMES[explicitThemeId]) {
    return ISLAND_THEMES[explicitThemeId];
  }

  const normalized = normalizeLabel(name);

  for (const rule of DETECTION_RULES) {
    if (rule.pattern.test(normalized)) {
      return ISLAND_THEMES[rule.themeId];
    }
  }

  const seed =
    typeof fallbackSeed === 'number' && Number.isFinite(fallbackSeed)
      ? Math.abs(Math.floor(fallbackSeed))
      : hashStringSeed(normalized || 'reino');

  const fallbackId = FALLBACK_THEME_IDS[seed % FALLBACK_THEME_IDS.length];
  return ISLAND_THEMES[fallbackId];
}