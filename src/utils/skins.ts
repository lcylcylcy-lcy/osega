import type {
  CustomSkinDoc,
  HitEffectId,
  NoteSkinId,
  SkinAssets,
  SkinBgMode,
  SkinTargetGame,
  SkinThemeStyle,
  SkinUiTheme,
  SoundPackId,
  TaikoSkinColors,
} from '../types/rhythm';

export interface NoteSkinConfig {
  id: NoteSkinId;
  name: string;
  description: string;
  price: number;
  targetGame: SkinTargetGame;
  tag?: string;
  themeStyle: SkinThemeStyle;
  bgMode?: SkinBgMode;
  assets?: SkinAssets;
  ui?: SkinUiTheme;
  sekai: {
    tapFill: string;
    tapBorder: string;
    tapGlow: string;
    critFill: string;
    critBorder: string;
    flickFill: string;
    flickBorder: string;
    slideFill: string;
    slideBorder: string;
    connectorNormal: string;
    connectorCrit: string;
    judgeLine: string;
    laneHighlight: string;
  };
  osu: {
    comboColors: string[];
    ringBorder: string;
    sliderTrack: string;
  };
  taiko: TaikoSkinColors;
}

export const FREE_STARTER_SKIN_IDS = [
  'sekai-classic',
  'taiko-matsuri',
  'sakura-idol',
  'matcha-zen',
] as const;

export const SKIN_TARGET_GAME_OPTIONS: Array<{
  id: SkinTargetGame;
  label: string;
}> = [
  { id: 'all', label: '通用' },
  { id: 'sekai', label: 'SEKAI' },
  { id: 'osu', label: 'osu!' },
  { id: 'taiko', label: '太鼓' },
];

export function getSkinTargetGameLabel(target?: SkinTargetGame): string {
  if (target === 'sekai') return 'SEKAI 專用';
  if (target === 'osu') return 'osu! 專用';
  if (target === 'taiko') return '太鼓專用';
  return '全模式通用';
}

export const DEFAULT_TAIKO_THEME: TaikoSkinColors = {
  motifKind: 'matsuri',
  headerTop: '#7E1C1C',
  headerBottom: '#581115',
  motifColor: '#B87066',
  motifAccent: '#D99B8C',
  stageTop: '#1A0708',
  stageMid: '#7C2017',
  stageBottom: '#3B0E0B',
  rayColor: '#FDE047',
  lanternColors: ['#E11D48', '#F59E0B', '#EC4899', '#FEF3C7', '#A855F7'],
  ribbonColors: ['#E63946', '#F8F5EE', '#F59E0B', '#2EC4B6', '#F8F5EE', '#38BDF8', '#FB7185', '#EAB308'],
  scorePanelTop: '#F04E2C',
  scorePanelBottom: '#C92519',
  laneBg: '#2F3033',
  tickerBgTop: '#A3A3A8',
  tickerBgBottom: '#8C8C92',
  plaqueTitle: '太鼓神社',
  plaqueBg: '#29150E',
  plaqueBorder: '#F59E0B',
  donColor: '#F0462D',
  donHighlight: 'rgba(254, 215, 200, 0.72)',
  katColor: '#60C9D4',
  katHighlight: 'rgba(215, 248, 252, 0.78)',
  donFlashRgb: '239, 68, 68',
  katFlashRgb: '56, 189, 248',
  drumShellLight: '#8A431D',
  drumShellMid: '#5E290F',
  drumShellDark: '#240D04',
  drumRimLight: '#D4B07A',
  drumRimMid: '#A9783E',
  drumRimDark: '#4A2B0E',
  drumHeadCenter: '#FFFDF5',
  drumHeadMid: '#F2E2BE',
  drumHeadEdge: '#B3915E',
  studLight: '#FEF08A',
  studDark: '#451A03',
};

/**
 * Curated 9 high-craft, unmistakable themes (lazy color-swaps removed).
 * Unlock prices significantly lowered (4 free starters + 60–120 coins).
 */
export const NOTE_SKINS: NoteSkinConfig[] = [
  {
    id: 'sekai-classic',
    name: 'iOS 曜黑經典',
    description: '曜黑磨砂玻璃介面、高對比清透青金音符，太鼓採極簡拉絲鈦銀舞台。',
    price: 0,
    targetGame: 'all',
    tag: '經典',
    themeStyle: 'classic',
    ui: {
      bgBase: '#000000',
      bgGradient: 'linear-gradient(180deg, #000000 0%, #0A0A0D 55%, #000000 100%)',
      headerBg: 'rgba(10, 10, 12, 0.80)',
      surfaceBg: 'rgba(28, 28, 30, 0.78)',
      surfaceElevated: 'rgba(38, 38, 42, 0.96)',
      borderColor: 'rgba(255, 255, 255, 0.11)',
      accentPrimary: '#FFFFFF',
      accentSecondary: '#34C759',
      accentOnPrimary: '#000000',
      textMuted: '#8E8E93',
      radiusCard: '20px',
      radiusButton: '12px',
      cdBorderColor: 'rgba(255, 255, 255, 0.2)',
      cdGlowColor: 'rgba(255, 255, 255, 0.12)',
      fontDisplayStyle: 'default',
    },
    sekai: {
      tapFill: '#14E6D3',
      tapBorder: '#ECFEFF',
      tapGlow: 'rgba(20, 230, 211, 0.58)',
      critFill: '#FACC15',
      critBorder: '#FEF9C3',
      flickFill: '#FF3E8A',
      flickBorder: '#FCE7F3',
      slideFill: '#10B981',
      slideBorder: '#D1FAE5',
      connectorNormal: 'rgba(16, 185, 129, 0.44)',
      connectorCrit: 'rgba(250, 204, 21, 0.44)',
      judgeLine: '#00E5CC',
      laneHighlight: 'rgba(0, 229, 204, 0.26)',
    },
    osu: {
      comboColors: ['#FF4D8D', '#00D4B8', '#FACC15', '#38BDF8'],
      ringBorder: '#FFFFFF',
      sliderTrack: 'rgba(15, 23, 42, 0.92)',
    },
    taiko: {
      motifKind: 'classic',
      headerTop: '#1C1C1E',
      headerBottom: '#0E0E10',
      motifColor: '#52525B',
      motifAccent: '#A1A1AA',
      stageTop: '#09090B',
      stageMid: '#18181B',
      stageBottom: '#09090B',
      rayColor: '#E4E4E7',
      lanternColors: ['#F4F4F5', '#38BDF8', '#E4E4E7', '#FB7185', '#D4D4D8'],
      ribbonColors: ['#27272A', '#3F3F46', '#18181B', '#52525B', '#27272A', '#0A0A0C'],
      scorePanelTop: '#2C2C2E',
      scorePanelBottom: '#18181B',
      laneBg: '#1F1F22',
      tickerBgTop: '#52525B',
      tickerBgBottom: '#3F3F46',
      plaqueTitle: '音律工房',
      plaqueBg: '#18181B',
      plaqueBorder: '#A1A1AA',
      donColor: '#FF453A',
      donHighlight: 'rgba(255, 220, 216, 0.8)',
      katColor: '#32ADE6',
      katHighlight: 'rgba(218, 244, 255, 0.82)',
      donFlashRgb: '255, 69, 58',
      katFlashRgb: '50, 173, 230',
      drumShellLight: '#52525B',
      drumShellMid: '#27272A',
      drumShellDark: '#09090B',
      drumRimLight: '#D4D4D8',
      drumRimMid: '#94A3B8',
      drumRimDark: '#334155',
      drumHeadCenter: '#FAF8F5',
      drumHeadMid: '#EAE4DA',
      drumHeadEdge: '#B5ADA0',
      studLight: '#FFFFFF',
      studDark: '#3F3F46',
    },
  },
  {
    id: 'taiko-matsuri',
    name: '太鼓神社祭典',
    description: '正統街機朱紅和紙、金扇鳥居與暖光提燈祭典舞台，搭配手工櫸木牛皮大鼓。',
    price: 0,
    targetGame: 'taiko',
    tag: '街機',
    themeStyle: 'matsuri',
    ui: {
      bgBase: '#180807',
      bgGradient: 'linear-gradient(160deg, #2D0D0A 0%, #4E1510 50%, #1C0806 100%)',
      headerBg: 'rgba(42, 12, 10, 0.88)',
      surfaceBg: 'rgba(54, 16, 12, 0.82)',
      surfaceElevated: 'rgba(64, 20, 14, 0.96)',
      borderColor: 'rgba(245, 158, 11, 0.34)',
      accentPrimary: '#F59E0B',
      accentSecondary: '#EF4444',
      accentOnPrimary: '#1A0A05',
      textMuted: '#E6BDA8',
      radiusCard: '20px',
      radiusButton: '12px',
      cdBorderColor: 'rgba(250, 204, 21, 0.52)',
      cdGlowColor: 'rgba(245, 158, 11, 0.28)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#EF4444',
      tapBorder: '#FEF3C7',
      tapGlow: 'rgba(239, 68, 68, 0.6)',
      critFill: '#FACC15',
      critBorder: '#FFFBEB',
      flickFill: '#38BDF8',
      flickBorder: '#E0F2FE',
      slideFill: '#F97316',
      slideBorder: '#FFEDD5',
      connectorNormal: 'rgba(249, 115, 22, 0.45)',
      connectorCrit: 'rgba(250, 204, 21, 0.5)',
      judgeLine: '#F59E0B',
      laneHighlight: 'rgba(245, 158, 11, 0.26)',
    },
    osu: {
      comboColors: ['#EF4444', '#F59E0B', '#38BDF8', '#FEF3C7'],
      ringBorder: '#FEF3C7',
      sliderTrack: 'rgba(45, 12, 10, 0.92)',
    },
    taiko: DEFAULT_TAIKO_THEME,
  },
  {
    id: 'sakura-idol',
    name: '櫻舞祭典 Sakura',
    description: '漫天缺口櫻瓣飄落、粉金圓潤卡片，太鼓化身夜櫻鳥居與花見提燈春祭。',
    price: 0,
    targetGame: 'all',
    tag: '人氣',
    themeStyle: 'sakura',
    ui: {
      bgBase: '#180B13',
      bgGradient: 'linear-gradient(155deg, #250D1C 0%, #3E152E 52%, #1B0D18 100%)',
      headerBg: 'rgba(38, 14, 28, 0.86)',
      surfaceBg: 'rgba(54, 22, 40, 0.78)',
      surfaceElevated: 'rgba(66, 26, 48, 0.96)',
      borderColor: 'rgba(244, 114, 182, 0.34)',
      accentPrimary: '#FB7185',
      accentSecondary: '#F9A8D4',
      accentOnPrimary: '#1A0712',
      textMuted: '#F3BFD4',
      radiusCard: '24px',
      radiusButton: '16px',
      cdBorderColor: 'rgba(249, 168, 212, 0.56)',
      cdGlowColor: 'rgba(244, 114, 182, 0.3)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#FB7185',
      tapBorder: '#FFE4E6',
      tapGlow: 'rgba(251, 113, 133, 0.62)',
      critFill: '#FCD34D',
      critBorder: '#FFFBEB',
      flickFill: '#E879F9',
      flickBorder: '#FAE8FF',
      slideFill: '#F472B6',
      slideBorder: '#FCE7F3',
      connectorNormal: 'rgba(244, 114, 182, 0.44)',
      connectorCrit: 'rgba(252, 211, 77, 0.48)',
      judgeLine: '#F9A8D4',
      laneHighlight: 'rgba(244, 114, 182, 0.28)',
    },
    osu: {
      comboColors: ['#FB7185', '#F472B6', '#FCD34D', '#E879F9'],
      ringBorder: '#FFF1F2',
      sliderTrack: 'rgba(42, 16, 30, 0.92)',
    },
    taiko: {
      motifKind: 'sakura',
      headerTop: '#8C2D53',
      headerBottom: '#571A34',
      motifColor: '#F9A8D4',
      motifAccent: '#FFE4E6',
      stageTop: '#240B1A',
      stageMid: '#5E1E42',
      stageBottom: '#2B0D1D',
      rayColor: '#FBCFE8',
      lanternColors: ['#F472B6', '#FFF1F2', '#FDBA74', '#E879F9', '#FDA4AF'],
      ribbonColors: ['#FB7185', '#FFF1F2', '#F9A8D4', '#FDE68A', '#F472B6', '#FFE4E6'],
      scorePanelTop: '#EC4899',
      scorePanelBottom: '#BE185D',
      laneBg: '#301F2A',
      tickerBgTop: '#F9A8D4',
      tickerBgBottom: '#F472B6',
      plaqueTitle: '夜櫻花見',
      plaqueBg: '#4A122C',
      plaqueBorder: '#FBCFE8',
      donColor: '#FB7185',
      donHighlight: 'rgba(255, 228, 230, 0.85)',
      katColor: '#C084FC',
      katHighlight: 'rgba(243, 232, 255, 0.85)',
      donFlashRgb: '251, 113, 133',
      katFlashRgb: '192, 132, 252',
      drumShellLight: '#A44A64',
      drumShellMid: '#6E263C',
      drumShellDark: '#2E0D18',
      drumRimLight: '#F3CBD8',
      drumRimMid: '#D491A6',
      drumRimDark: '#7C3A51',
      drumHeadCenter: '#FFF9FB',
      drumHeadMid: '#FDE8EF',
      drumHeadEdge: '#DCBAC6',
      studLight: '#FEF3C7',
      studDark: '#6B2142',
    },
  },
  {
    id: 'matcha-zen',
    name: '和風竹林 Matcha',
    description: '翠綠螢火微光與靜謐竹影，太鼓呈現京都竹林庭園、障子燈籠與溫潤檜木鼓。',
    price: 0,
    targetGame: 'taiko',
    tag: '和風',
    themeStyle: 'matcha',
    ui: {
      bgBase: '#07140E',
      bgGradient: 'linear-gradient(155deg, #061810 0%, #0E2B1E 54%, #091810 100%)',
      headerBg: 'rgba(8, 24, 17, 0.88)',
      surfaceBg: 'rgba(13, 38, 26, 0.8)',
      surfaceElevated: 'rgba(16, 48, 33, 0.96)',
      borderColor: 'rgba(52, 211, 153, 0.30)',
      accentPrimary: '#34D399',
      accentSecondary: '#A3E635',
      accentOnPrimary: '#052E16',
      textMuted: '#A7D7BE',
      radiusCard: '20px',
      radiusButton: '12px',
      cdBorderColor: 'rgba(110, 231, 183, 0.45)',
      cdGlowColor: 'rgba(16, 185, 129, 0.25)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#34D399',
      tapBorder: '#ECFDF5',
      tapGlow: 'rgba(52, 211, 153, 0.56)',
      critFill: '#FDE047',
      critBorder: '#FEFCE8',
      flickFill: '#FB923C',
      flickBorder: '#FFEDD5',
      slideFill: '#A3E635',
      slideBorder: '#F7FEE7',
      connectorNormal: 'rgba(163, 230, 53, 0.4)',
      connectorCrit: 'rgba(253, 224, 71, 0.45)',
      judgeLine: '#6EE7B7',
      laneHighlight: 'rgba(52, 211, 153, 0.24)',
    },
    osu: {
      comboColors: ['#34D399', '#A3E635', '#FDE047', '#FB923C'],
      ringBorder: '#ECFDF5',
      sliderTrack: 'rgba(6, 28, 19, 0.92)',
    },
    taiko: {
      motifKind: 'bamboo',
      headerTop: '#164531',
      headerBottom: '#0B281B',
      motifColor: '#6EE7B7',
      motifAccent: '#BEF264',
      stageTop: '#04120B',
      stageMid: '#0F3824',
      stageBottom: '#061B11',
      rayColor: '#A7F3D0',
      lanternColors: ['#FEF3C7', '#A3E635', '#6EE7B7', '#FDE68A', '#34D399'],
      ribbonColors: ['#166534', '#F0FDF4', '#84CC16', '#065F46', '#FEF9C3', '#15803D'],
      scorePanelTop: '#10B981',
      scorePanelBottom: '#047857',
      laneBg: '#1C2E26',
      tickerBgTop: '#86EFAC',
      tickerBgBottom: '#4ADE80',
      plaqueTitle: '竹林茶屋',
      plaqueBg: '#062417',
      plaqueBorder: '#A3E635',
      donColor: '#EF6C3B',
      donHighlight: 'rgba(255, 228, 206, 0.8)',
      katColor: '#34D399',
      katHighlight: 'rgba(209, 250, 229, 0.82)',
      donFlashRgb: '249, 115, 22',
      katFlashRgb: '52, 211, 153',
      drumShellLight: '#3F6A47',
      drumShellMid: '#24462B',
      drumShellDark: '#0D1F12',
      drumRimLight: '#D9E2B6',
      drumRimMid: '#A5B474',
      drumRimDark: '#4D5A2C',
      drumHeadCenter: '#FBFCF2',
      drumHeadMid: '#EAEECE',
      drumHeadEdge: '#B6BC8F',
      studLight: '#FEF08A',
      studDark: '#1E3A24',
    },
  },
  {
    id: 'christmas-eve',
    name: '聖夜奇蹟 Christmas',
    description: '六角冰晶雪花飄舞與紅金拐杖糖邊框，太鼓打造雪夜松林木屋與銀釘白樺鼓。',
    price: 60,
    targetGame: 'all',
    tag: '節慶',
    themeStyle: 'christmas',
    ui: {
      bgBase: '#071410',
      bgGradient: 'linear-gradient(155deg, #071A14 0%, #102A20 48%, #280B10 100%)',
      headerBg: 'rgba(10, 28, 21, 0.88)',
      surfaceBg: 'rgba(16, 40, 31, 0.82)',
      surfaceElevated: 'rgba(22, 48, 38, 0.96)',
      borderColor: 'rgba(251, 191, 36, 0.36)',
      accentPrimary: '#EF4444',
      accentSecondary: '#FBBF24',
      accentOnPrimary: '#FFFFFF',
      textMuted: '#B8D4C8',
      radiusCard: '20px',
      radiusButton: '12px',
      cdBorderColor: 'rgba(251, 191, 36, 0.52)',
      cdGlowColor: 'rgba(239, 68, 68, 0.28)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#EF4444',
      tapBorder: '#FFFFFF',
      tapGlow: 'rgba(239, 68, 68, 0.62)',
      critFill: '#FBBF24',
      critBorder: '#FFFBEB',
      flickFill: '#38BDF8',
      flickBorder: '#E0F2FE',
      slideFill: '#16A34A',
      slideBorder: '#DCFCE7',
      connectorNormal: 'rgba(22, 163, 74, 0.48)',
      connectorCrit: 'rgba(251, 191, 36, 0.5)',
      judgeLine: '#FDE047',
      laneHighlight: 'rgba(254, 240, 138, 0.28)',
    },
    osu: {
      comboColors: ['#EF4444', '#16A34A', '#FBBF24', '#38BDF8'],
      ringBorder: '#FFFFFF',
      sliderTrack: 'rgba(10, 32, 24, 0.92)',
    },
    taiko: {
      motifKind: 'snow',
      headerTop: '#113A2D',
      headerBottom: '#0A241C',
      motifColor: '#E2E8F0',
      motifAccent: '#FDE047',
      stageTop: '#071422',
      stageMid: '#12332B',
      stageBottom: '#2B0D12',
      rayColor: '#FEF08A',
      lanternColors: ['#EF4444', '#FACC15', '#22C55E', '#38BDF8', '#FFFFFF'],
      ribbonColors: ['#DC2626', '#FFFFFF', '#16A34A', '#FFFFFF', '#F59E0B', '#FFFFFF'],
      scorePanelTop: '#DC2626',
      scorePanelBottom: '#991B1B',
      laneBg: '#1D2932',
      tickerBgTop: '#E2E8F0',
      tickerBgBottom: '#CBD5E1',
      plaqueTitle: '聖夜祭典',
      plaqueBg: '#0E2D23',
      plaqueBorder: '#FACC15',
      donColor: '#EF4444',
      donHighlight: 'rgba(254, 226, 226, 0.85)',
      katColor: '#38BDF8',
      katHighlight: 'rgba(224, 242, 254, 0.85)',
      donFlashRgb: '239, 68, 68',
      katFlashRgb: '56, 189, 248',
      drumShellLight: '#B91C1C',
      drumShellMid: '#7F1D1D',
      drumShellDark: '#3B0808',
      drumRimLight: '#F8FAFC',
      drumRimMid: '#CBD5E1',
      drumRimDark: '#64748B',
      drumHeadCenter: '#FFFFFF',
      drumHeadMid: '#F1F5F9',
      drumHeadEdge: '#CBD5E1',
      studLight: '#FFFFFF',
      studDark: '#64748B',
    },
  },
  {
    id: 'neon-prism',
    name: '賽博霓虹 Prism',
    description: '斜切稜鏡幾何音符、透視雷射網格，太鼓化身未來都市天際線與電鍍霓虹鼓。',
    price: 80,
    targetGame: 'osu',
    tag: '電競',
    themeStyle: 'cyber',
    ui: {
      bgBase: '#060312',
      bgGradient: 'linear-gradient(145deg, #060312 0%, #19093B 50%, #062135 100%)',
      headerBg: 'rgba(8, 5, 22, 0.88)',
      surfaceBg: 'rgba(18, 11, 44, 0.78)',
      surfaceElevated: 'rgba(24, 15, 58, 0.96)',
      borderColor: 'rgba(56, 189, 248, 0.42)',
      accentPrimary: '#38BDF8',
      accentSecondary: '#C084FC',
      accentOnPrimary: '#041221',
      textMuted: '#99B8E8',
      radiusCard: '10px',
      radiusButton: '6px',
      cdBorderColor: 'rgba(56, 189, 248, 0.65)',
      cdGlowColor: 'rgba(192, 132, 252, 0.34)',
      fontDisplayStyle: 'sharp',
    },
    sekai: {
      tapFill: '#38BDF8',
      tapBorder: '#E0F2FE',
      tapGlow: 'rgba(56, 189, 248, 0.65)',
      critFill: '#FDE047',
      critBorder: '#FFFFFF',
      flickFill: '#C084FC',
      flickBorder: '#F3E8FF',
      slideFill: '#22D3EE',
      slideBorder: '#ECFEFF',
      connectorNormal: 'rgba(34, 211, 238, 0.44)',
      connectorCrit: 'rgba(253, 224, 71, 0.48)',
      judgeLine: '#38BDF8',
      laneHighlight: 'rgba(56, 189, 248, 0.28)',
    },
    osu: {
      comboColors: ['#38BDF8', '#C084FC', '#22D3EE', '#F43F5E'],
      ringBorder: '#E0F2FE',
      sliderTrack: 'rgba(10, 6, 30, 0.94)',
    },
    taiko: {
      motifKind: 'cyber',
      headerTop: '#160B36',
      headerBottom: '#08182E',
      motifColor: '#38BDF8',
      motifAccent: '#E879F9',
      stageTop: '#05020F',
      stageMid: '#1C0D42',
      stageBottom: '#052236',
      rayColor: '#22D3EE',
      lanternColors: ['#38BDF8', '#E879F9', '#22D3EE', '#F43F5E', '#A855F7'],
      ribbonColors: ['#0EA5E9', '#1E1B4B', '#D946EF', '#083344', '#22D3EE', '#3B0764'],
      scorePanelTop: '#7C3AED',
      scorePanelBottom: '#2563EB',
      laneBg: '#0E1326',
      tickerBgTop: '#38BDF8',
      tickerBgBottom: '#0284C7',
      plaqueTitle: 'NEO-2099',
      plaqueBg: '#0A071E',
      plaqueBorder: '#22D3EE',
      donColor: '#F43F5E',
      donHighlight: 'rgba(255, 228, 230, 0.85)',
      katColor: '#22D3EE',
      katHighlight: 'rgba(207, 250, 254, 0.88)',
      donFlashRgb: '244, 63, 94',
      katFlashRgb: '34, 211, 238',
      drumShellLight: '#7E22CE',
      drumShellMid: '#312E81',
      drumShellDark: '#09071A',
      drumRimLight: '#67E8F9',
      drumRimMid: '#0284C7',
      drumRimDark: '#0C4A6E',
      drumHeadCenter: '#F5F3FF',
      drumHeadMid: '#DDD6FE',
      drumHeadEdge: '#7C3AED',
      studLight: '#E879F9',
      studDark: '#1E1B4B',
    },
  },
  {
    id: 'ocean-starlight',
    name: '深海琉璃 Aquarium',
    description: '水波光柱與氣泡緩升、圓潤膠囊音符，太鼓打造珊瑚水晶宮殿與珍珠釉面鼓。',
    price: 80,
    targetGame: 'sekai',
    tag: '夢幻',
    themeStyle: 'ocean',
    ui: {
      bgBase: '#03111A',
      bgGradient: 'linear-gradient(170deg, #041A29 0%, #063547 52%, #052626 100%)',
      headerBg: 'rgba(4, 24, 38, 0.85)',
      surfaceBg: 'rgba(7, 41, 56, 0.78)',
      surfaceElevated: 'rgba(10, 52, 68, 0.96)',
      borderColor: 'rgba(45, 212, 191, 0.36)',
      accentPrimary: '#2DD4BF',
      accentSecondary: '#38BDF8',
      accentOnPrimary: '#042F2E',
      textMuted: '#8DD6D2',
      radiusCard: '24px',
      radiusButton: '16px',
      cdBorderColor: 'rgba(94, 234, 212, 0.54)',
      cdGlowColor: 'rgba(45, 212, 191, 0.28)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#2DD4BF',
      tapBorder: '#CCFBF1',
      tapGlow: 'rgba(45, 212, 191, 0.6)',
      critFill: '#67E8F9',
      critBorder: '#ECFEFF',
      flickFill: '#818CF8',
      flickBorder: '#E0E7FF',
      slideFill: '#34D399',
      slideBorder: '#D1FAE5',
      connectorNormal: 'rgba(45, 212, 191, 0.42)',
      connectorCrit: 'rgba(103, 232, 249, 0.48)',
      judgeLine: '#5EEAD4',
      laneHighlight: 'rgba(45, 212, 191, 0.25)',
    },
    osu: {
      comboColors: ['#2DD4BF', '#38BDF8', '#818CF8', '#67E8F9'],
      ringBorder: '#CCFBF1',
      sliderTrack: 'rgba(6, 36, 48, 0.92)',
    },
    taiko: {
      motifKind: 'ocean',
      headerTop: '#0B4A61',
      headerBottom: '#062C3C',
      motifColor: '#5EEAD4',
      motifAccent: '#BAE6FD',
      stageTop: '#021520',
      stageMid: '#07455E',
      stageBottom: '#052A33',
      rayColor: '#99F6E4',
      lanternColors: ['#67E8F9', '#F0ABFC', '#99F6E4', '#BAE6FD', '#2DD4BF'],
      ribbonColors: ['#0284C7', '#E0F2FE', '#14B8A6', '#CCFBF1', '#6366F1', '#BAE6FD'],
      scorePanelTop: '#0891B2',
      scorePanelBottom: '#0F766E',
      laneBg: '#0E2430',
      tickerBgTop: '#67E8F9',
      tickerBgBottom: '#22D3EE',
      plaqueTitle: '深海琉璃',
      plaqueBg: '#042736',
      plaqueBorder: '#5EEAD4',
      donColor: '#FB7185',
      donHighlight: 'rgba(255, 228, 230, 0.85)',
      katColor: '#2DD4BF',
      katHighlight: 'rgba(204, 251, 241, 0.88)',
      donFlashRgb: '251, 113, 133',
      katFlashRgb: '45, 212, 191',
      drumShellLight: '#0E7490',
      drumShellMid: '#155E75',
      drumShellDark: '#082F49',
      drumRimLight: '#CCFBF1',
      drumRimMid: '#5EEAD4',
      drumRimDark: '#0F766E',
      drumHeadCenter: '#F0FDFA',
      drumHeadMid: '#CCFBF1',
      drumHeadEdge: '#5EEAD4',
      studLight: '#FFFFFF',
      studDark: '#0E7490',
    },
  },
  {
    id: 'retro-arcade',
    name: '8-Bit 像素街機',
    description: '階梯像素音符、CRT 掃描線網格，太鼓重現紅白機城堡磚塊與像素邊框鼓。',
    price: 100,
    targetGame: 'osu',
    tag: '復古',
    themeStyle: 'pixel',
    ui: {
      bgBase: '#0C091F',
      bgGradient: 'linear-gradient(180deg, #0D0924 0%, #1B1040 52%, #0B081C 100%)',
      headerBg: 'rgba(13, 9, 34, 0.92)',
      surfaceBg: 'rgba(24, 15, 56, 0.88)',
      surfaceElevated: 'rgba(30, 20, 68, 0.98)',
      borderColor: 'rgba(250, 204, 21, 0.45)',
      accentPrimary: '#FACC15',
      accentSecondary: '#22D3EE',
      accentOnPrimary: '#0F0A1E',
      textMuted: '#B8B2E8',
      radiusCard: '4px',
      radiusButton: '4px',
      cdBorderColor: 'rgba(250, 204, 21, 0.65)',
      cdGlowColor: 'rgba(250, 204, 21, 0.25)',
      fontDisplayStyle: 'pixel',
    },
    sekai: {
      tapFill: '#22D3EE',
      tapBorder: '#FFFFFF',
      tapGlow: 'rgba(34, 211, 238, 0.58)',
      critFill: '#FACC15',
      critBorder: '#FFFFFF',
      flickFill: '#FB7185',
      flickBorder: '#FFFFFF',
      slideFill: '#4ADE80',
      slideBorder: '#FFFFFF',
      connectorNormal: 'rgba(74, 222, 128, 0.42)',
      connectorCrit: 'rgba(250, 204, 21, 0.48)',
      judgeLine: '#FACC15',
      laneHighlight: 'rgba(250, 204, 21, 0.26)',
    },
    osu: {
      comboColors: ['#FACC15', '#22D3EE', '#FB7185', '#4ADE80'],
      ringBorder: '#FFFFFF',
      sliderTrack: 'rgba(14, 10, 38, 0.94)',
    },
    taiko: {
      motifKind: 'pixel',
      headerTop: '#231554',
      headerBottom: '#130B33',
      motifColor: '#FACC15',
      motifAccent: '#22D3EE',
      stageTop: '#0B0721',
      stageMid: '#1C1147',
      stageBottom: '#0F0B2E',
      rayColor: '#FACC15',
      lanternColors: ['#FACC15', '#22D3EE', '#FB7185', '#4ADE80', '#A855F7'],
      ribbonColors: ['#FACC15', '#1E1B4B', '#EF4444', '#1E1B4B', '#22D3EE', '#1E1B4B', '#4ADE80', '#1E1B4B'],
      scorePanelTop: '#4F46E5',
      scorePanelBottom: '#312E81',
      laneBg: '#161133',
      tickerBgTop: '#FDE047',
      tickerBgBottom: '#EAB308',
      plaqueTitle: 'STAGE 1-1',
      plaqueBg: '#1E1B4B',
      plaqueBorder: '#FACC15',
      donColor: '#FF3B30',
      donHighlight: 'rgba(255, 255, 255, 0.72)',
      katColor: '#22D3EE',
      katHighlight: 'rgba(255, 255, 255, 0.78)',
      donFlashRgb: '255, 59, 48',
      katFlashRgb: '34, 211, 238',
      drumShellLight: '#FACC15',
      drumShellMid: '#B45309',
      drumShellDark: '#3B0764',
      drumRimLight: '#93C5FD',
      drumRimMid: '#3B82F6',
      drumRimDark: '#1E3A8A',
      drumHeadCenter: '#FFFBEB',
      drumHeadMid: '#FEF3C7',
      drumHeadEdge: '#F59E0B',
      studLight: '#FFFFFF',
      studDark: '#1E1B4B',
    },
  },
  {
    id: 'gothic-noir',
    name: '暗夜薔薇 Gothic',
    description: '絲絨菱格與斜切紫晶音符，太鼓打造彩繪玫瑰窗大教堂、燭光與曜石玫瑰金鼓。',
    price: 120,
    targetGame: 'sekai',
    tag: '典藏',
    themeStyle: 'gothic',
    ui: {
      bgBase: '#0C0612',
      bgGradient: 'linear-gradient(155deg, #0E0517 0%, #240B33 50%, #260718 100%)',
      headerBg: 'rgba(16, 6, 26, 0.88)',
      surfaceBg: 'rgba(29, 10, 40, 0.82)',
      surfaceElevated: 'rgba(38, 12, 52, 0.96)',
      borderColor: 'rgba(192, 132, 252, 0.36)',
      accentPrimary: '#C084FC',
      accentSecondary: '#F43F5E',
      accentOnPrimary: '#1A0526',
      textMuted: '#D6B8EC',
      radiusCard: '14px',
      radiusButton: '8px',
      cdBorderColor: 'rgba(225, 29, 72, 0.5)',
      cdGlowColor: 'rgba(192, 132, 252, 0.28)',
      fontDisplayStyle: 'sharp',
    },
    sekai: {
      tapFill: '#A855F7',
      tapBorder: '#F3E8FF',
      tapGlow: 'rgba(168, 85, 247, 0.62)',
      critFill: '#FBBF24',
      critBorder: '#FEF3C7',
      flickFill: '#E11D48',
      flickBorder: '#FFE4E6',
      slideFill: '#C084FC',
      slideBorder: '#FAF5FF',
      connectorNormal: 'rgba(192, 132, 252, 0.42)',
      connectorCrit: 'rgba(251, 191, 36, 0.46)',
      judgeLine: '#E11D48',
      laneHighlight: 'rgba(225, 29, 72, 0.24)',
    },
    osu: {
      comboColors: ['#A855F7', '#E11D48', '#FBBF24', '#C084FC'],
      ringBorder: '#F3E8FF',
      sliderTrack: 'rgba(22, 6, 30, 0.94)',
    },
    taiko: {
      motifKind: 'gothic',
      headerTop: '#2E0B42',
      headerBottom: '#190524',
      motifColor: '#C084FC',
      motifAccent: '#F43F5E',
      stageTop: '#0B0312',
      stageMid: '#2D0A3B',
      stageBottom: '#2B0615',
      rayColor: '#F43F5E',
      lanternColors: ['#F43F5E', '#C084FC', '#FBBF24', '#A855F7', '#FB7185'],
      ribbonColors: ['#581C87', '#1C051C', '#9F1239', '#FBBF24', '#3B0764', '#881337'],
      scorePanelTop: '#6B21A8',
      scorePanelBottom: '#881337',
      laneBg: '#1D1026',
      tickerBgTop: '#C084FC',
      tickerBgBottom: '#9333EA',
      plaqueTitle: '暗夜聖堂',
      plaqueBg: '#1C0626',
      plaqueBorder: '#FBBF24',
      donColor: '#E11D48',
      donHighlight: 'rgba(255, 228, 230, 0.82)',
      katColor: '#A855F7',
      katHighlight: 'rgba(243, 232, 255, 0.82)',
      donFlashRgb: '225, 29, 72',
      katFlashRgb: '168, 85, 247',
      drumShellLight: '#581C87',
      drumShellMid: '#2E0B42',
      drumShellDark: '#0D0214',
      drumRimLight: '#FDE68A',
      drumRimMid: '#B45309',
      drumRimDark: '#451A03',
      drumHeadCenter: '#FDF4FF',
      drumHeadMid: '#F3E8FF',
      drumHeadEdge: '#A855F7',
      studLight: '#FDE68A',
      studDark: '#4C0519',
    },
  },
];

let dynamicCustomSkins: CustomSkinDoc[] = [];

export function setDynamicSkins(skins: CustomSkinDoc[]): void {
  dynamicCustomSkins = skins;
}

export const HIT_EFFECTS: Array<{
  id: HitEffectId;
  name: string;
  description: string;
}> = [
  { id: 'sekai-burst', name: '星光擴散', description: '經典幾何爆裂與閃亮碎片' },
  { id: 'ripple-wave', name: '清澈漣漪', description: '滑順擴散的同心音浪圓環' },
  { id: 'spark-shower', name: '流光火花', description: '高速四散的俐落火花粒子' },
  { id: 'minimal-flash', name: '極簡閃光', description: '零干擾柔和瞬閃，專注讀譜' },
];

export const SOUND_PACKS: Array<{
  id: SoundPackId;
  name: string;
  description: string;
}> = [
  { id: 'sekai', name: 'SEKAI 清脆', description: '清亮高透的點擊與上滑音' },
  { id: 'osu', name: 'osu! 鼓組', description: '經典飽滿的低頻打擊回饋' },
  { id: 'synth', name: '電子合成', description: '輕快俐落的現代合成音效' },
];

export function getSkinConfig(
  id: NoteSkinId,
  customSkins?: CustomSkinDoc[]
): NoteSkinConfig {
  const builtin = NOTE_SKINS.find((s) => s.id === id);
  if (builtin) return builtin;

  const pool = customSkins ?? dynamicCustomSkins;
  const custom = pool.find((s) => s.id === id);
  if (custom) {
    return customSkinToConfig(custom);
  }

  return NOTE_SKINS[0];
}

export function customSkinToConfig(custom: CustomSkinDoc): NoteSkinConfig {
  const baseTaiko = getTaikoColorsFromPalette(custom);
  return {
    id: custom.id,
    name: custom.name,
    description: custom.description || '玩家自製原創皮膚',
    price: custom.price || 0,
    targetGame: custom.targetGame || 'all',
    tag: '自製',
    themeStyle: custom.themeStyle || 'custom',
    bgMode: custom.bgMode,
    assets: custom.assets,
    ui: custom.uiTheme
      ? {
          ...NOTE_SKINS[0].ui!,
          ...custom.uiTheme,
        }
      : undefined,
    sekai: custom.sekai,
    osu: custom.osu,
    taiko: {
      ...baseTaiko,
      ...(custom.taiko || {}),
    },
  };
}

function getTaikoColorsFromPalette(skin: Pick<CustomSkinDoc, 'sekai' | 'osu' | 'taiko'>): TaikoSkinColors {
  const don = skin.taiko?.donColor || skin.sekai?.flickFill || '#F0462D';
  const kat = skin.taiko?.katColor || skin.sekai?.tapFill || '#60C9D4';
  return {
    ...DEFAULT_TAIKO_THEME,
    motifKind: skin.taiko?.motifKind || 'matsuri',
    headerTop: skin.taiko?.headerTop || '#2A1838',
    headerBottom: skin.taiko?.headerBottom || '#160C20',
    stageTop: skin.taiko?.stageTop || '#0D0B14',
    stageMid: skin.taiko?.stageMid || '#1D1830',
    stageBottom: skin.taiko?.stageBottom || '#0A080F',
    donColor: don,
    katColor: kat,
    scorePanelTop: skin.taiko?.scorePanelTop || don,
    scorePanelBottom: skin.taiko?.scorePanelBottom || '#18181B',
  };
}

export function getTaikoSkinTheme(skin: NoteSkinConfig | CustomSkinDoc): TaikoSkinColors {
  if ('taiko' in skin && skin.taiko && 'headerTop' in skin.taiko && skin.taiko.headerTop) {
    return {
      ...DEFAULT_TAIKO_THEME,
      ...skin.taiko,
    };
  }
  return getTaikoColorsFromPalette(skin);
}

export function getSkinUiTheme(skin: NoteSkinConfig | CustomSkinDoc): SkinUiTheme {
  const baseDefault = NOTE_SKINS[0].ui!;
  if ('ui' in skin && skin.ui) {
    return {
      ...baseDefault,
      ...skin.ui,
    };
  }
  if ('uiTheme' in skin && skin.uiTheme) {
    return {
      ...baseDefault,
      ...skin.uiTheme,
    };
  }
  const accent = skin.sekai?.tapFill || '#00E5CC';
  const accent2 = skin.sekai?.flickFill || '#FF3E8A';
  return {
    ...baseDefault,
    accentPrimary: accent,
    accentSecondary: accent2,
    borderColor: `${accent}44`,
    cdBorderColor: `${accent}77`,
    cdGlowColor: `${accent}33`,
  };
}

export function getSkinTargetGame(skin: NoteSkinConfig | CustomSkinDoc): SkinTargetGame {
  return skin.targetGame || 'all';
}

export function matchesSkinGameFilter(
  skin: NoteSkinConfig | CustomSkinDoc,
  gameFilter: 'all' | SkinTargetGame
): boolean {
  if (gameFilter === 'all') return true;
  const target = getSkinTargetGame(skin);
  return target === 'all' || target === gameFilter;
}
