import type {
  CustomSkinDoc,
  HitEffectId,
  NoteSkinId,
  SkinAssets,
  SkinBgMode,
  SkinThemeStyle,
  SkinUiTheme,
  SoundPackId,
} from '../types/rhythm';

export interface NoteSkinConfig {
  id: NoteSkinId;
  name: string;
  description: string;
  price: number;
  themeStyle: SkinThemeStyle;
  bgMode: SkinBgMode;
  assets?: SkinAssets;
  authorName?: string;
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
}

export const FREE_STARTER_SKIN_IDS = ['sekai-classic', 'minimal-pro', 'sakura-idol'];

export const NOTE_SKINS: NoteSkinConfig[] = [
  {
    id: 'sekai-classic',
    name: 'SEKAI 經典青金',
    description: '原汁原味世界企劃青藍、金色與桃紅配色（初始免費）',
    price: 0,
    themeStyle: 'classic',
    bgMode: 'follow_song',
    ui: {
      bgBase: '#05080D',
      bgGradient:
        'radial-gradient(circle at 12% 18%, rgba(20, 184, 166, 0.22) 0%, rgba(5, 8, 13, 0) 52%), radial-gradient(circle at 88% 82%, rgba(236, 72, 153, 0.18) 0%, rgba(5, 8, 13, 0) 54%), linear-gradient(165deg, #070D14 0%, #05060A 100%)',
      headerBg: 'rgba(8, 12, 18, 0.88)',
      surfaceBg: 'rgba(20, 184, 166, 0.05)',
      surfaceElevated: 'rgba(13, 21, 32, 0.94)',
      borderColor: 'rgba(45, 212, 191, 0.16)',
      accentPrimary: '#2DD4BF',
      accentSecondary: '#F472B6',
      accentOnPrimary: '#042F2E',
      textMuted: '#94A3B8',
      radiusCard: '16px',
      radiusButton: '13px',
      cdBorderColor: 'rgba(45, 212, 191, 0.72)',
      cdGlowColor: 'rgba(45, 212, 191, 0.25)',
      fontDisplayStyle: 'default',
    },
    sekai: {
      tapFill: '#14E6D3',
      tapBorder: '#ECFEFF',
      tapGlow: 'rgba(20, 230, 211, 0.55)',
      critFill: '#FACC15',
      critBorder: '#FEF9C3',
      flickFill: '#FF3E8A',
      flickBorder: '#FCE7F3',
      slideFill: '#10B981',
      slideBorder: '#D1FAE5',
      connectorNormal: 'rgba(16, 185, 129, 0.44)',
      connectorCrit: 'rgba(250, 204, 21, 0.44)',
      judgeLine: '#00E5CC',
      laneHighlight: 'rgba(0, 229, 204, 0.25)',
    },
    osu: {
      comboColors: ['#FF4D8D', '#00D4B8', '#FACC15', '#38BDF8'],
      ringBorder: '#FFFFFF',
      sliderTrack: 'rgba(15, 23, 42, 0.92)',
    },
  },
  {
    id: 'minimal-pro',
    name: '極簡競技 Pro',
    description: '高對比純白與琥珀色幾何鍵面，主介面極簡銳利無干擾（初始免費）',
    price: 0,
    themeStyle: 'minimal',
    bgMode: 'follow_song',
    ui: {
      bgBase: '#050506',
      bgGradient:
        'linear-gradient(180deg, #09090B 0%, #040405 100%)',
      headerBg: 'rgba(9, 9, 11, 0.94)',
      surfaceBg: 'rgba(255, 255, 255, 0.035)',
      surfaceElevated: 'rgba(20, 20, 24, 0.96)',
      borderColor: 'rgba(255, 255, 255, 0.14)',
      accentPrimary: '#F8FAFC',
      accentSecondary: '#F59E0B',
      accentOnPrimary: '#09090B',
      textMuted: '#A1A1AA',
      radiusCard: '10px',
      radiusButton: '8px',
      cdBorderColor: 'rgba(248, 250, 252, 0.72)',
      cdGlowColor: 'rgba(255, 255, 255, 0.14)',
      fontDisplayStyle: 'sharp',
    },
    sekai: {
      tapFill: '#E2E8F0',
      tapBorder: '#FFFFFF',
      tapGlow: 'rgba(255, 255, 255, 0.45)',
      critFill: '#F59E0B',
      critBorder: '#FEF3C7',
      flickFill: '#F43F5E',
      flickBorder: '#FFE4E6',
      slideFill: '#94A3B8',
      slideBorder: '#F1F5F9',
      connectorNormal: 'rgba(148, 163, 184, 0.36)',
      connectorCrit: 'rgba(245, 158, 11, 0.42)',
      judgeLine: '#F8FAFC',
      laneHighlight: 'rgba(255, 255, 255, 0.18)',
    },
    osu: {
      comboColors: ['#F8FAFC', '#F59E0B', '#38BDF8', '#94A3B8'],
      ringBorder: '#FFFFFF',
      sliderTrack: 'rgba(10, 12, 18, 0.94)',
    },
  },
  {
    id: 'sakura-idol',
    name: '櫻色舞台 Sakura',
    description: '飄落櫻花瓣與珍珠櫻粉鍵帽，主介面渲染夢幻春櫻舞台（初始免費）',
    price: 0,
    themeStyle: 'sakura',
    bgMode: 'follow_song',
    ui: {
      bgBase: '#140812',
      bgGradient:
        'radial-gradient(circle at 18% 20%, rgba(251, 113, 133, 0.30) 0%, rgba(20, 8, 18, 0) 54%), radial-gradient(circle at 86% 80%, rgba(236, 72, 153, 0.22) 0%, rgba(20, 8, 18, 0) 56%), linear-gradient(160deg, #1E0B1A 0%, #0E050D 100%)',
      headerBg: 'rgba(24, 10, 21, 0.90)',
      surfaceBg: 'rgba(251, 113, 133, 0.085)',
      surfaceElevated: 'rgba(38, 14, 34, 0.94)',
      borderColor: 'rgba(253, 164, 175, 0.24)',
      accentPrimary: '#FB7185',
      accentSecondary: '#FBBF24',
      accentOnPrimary: '#FFF1F2',
      textMuted: '#F9A8D4',
      radiusCard: '20px',
      radiusButton: '16px',
      cdBorderColor: 'rgba(251, 113, 133, 0.78)',
      cdGlowColor: 'rgba(251, 113, 133, 0.3)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#FB7185',
      tapBorder: '#FFF1F2',
      tapGlow: 'rgba(251, 113, 133, 0.55)',
      critFill: '#FBBF24',
      critBorder: '#FFFBEB',
      flickFill: '#E879F9',
      flickBorder: '#FDF4FF',
      slideFill: '#F472B6',
      slideBorder: '#FCE7F3',
      connectorNormal: 'rgba(244, 114, 182, 0.40)',
      connectorCrit: 'rgba(251, 191, 36, 0.45)',
      judgeLine: '#FDA4AF',
      laneHighlight: 'rgba(251, 113, 133, 0.24)',
    },
    osu: {
      comboColors: ['#FB7185', '#F472B6', '#FBBF24', '#FDA4AF'],
      ringBorder: '#FFF1F2',
      sliderTrack: 'rgba(35, 14, 26, 0.92)',
    },
  },
  {
    id: 'neon-prism',
    name: '霓虹賽博 Prism',
    description: '斜切八角稜鏡音符、電光賽博網格主介面與雙層電光箭頭',
    price: 180,
    themeStyle: 'cyber',
    bgMode: 'follow_song',
    ui: {
      bgBase: '#07051A',
      bgGradient:
        'radial-gradient(circle at 14% 25%, rgba(56, 189, 248, 0.28) 0%, rgba(7, 5, 26, 0) 52%), radial-gradient(circle at 86% 75%, rgba(168, 85, 247, 0.28) 0%, rgba(7, 5, 26, 0) 54%), linear-gradient(155deg, #0E0929 0%, #050814 100%)',
      headerBg: 'rgba(10, 7, 28, 0.90)',
      surfaceBg: 'rgba(56, 189, 248, 0.07)',
      surfaceElevated: 'rgba(16, 13, 42, 0.94)',
      borderColor: 'rgba(56, 189, 248, 0.28)',
      accentPrimary: '#38BDF8',
      accentSecondary: '#C084FC',
      accentOnPrimary: '#082F49',
      textMuted: '#A5B4FC',
      radiusCard: '12px',
      radiusButton: '10px',
      cdBorderColor: 'rgba(56, 189, 248, 0.85)',
      cdGlowColor: 'rgba(168, 85, 247, 0.34)',
      fontDisplayStyle: 'sharp',
    },
    sekai: {
      tapFill: '#38BDF8',
      tapBorder: '#F0F9FF',
      tapGlow: 'rgba(56, 189, 248, 0.65)',
      critFill: '#FDE047',
      critBorder: '#FFFFFF',
      flickFill: '#C084FC',
      flickBorder: '#FAF5FF',
      slideFill: '#22D3EE',
      slideBorder: '#ECFEFF',
      connectorNormal: 'rgba(34, 211, 238, 0.42)',
      connectorCrit: 'rgba(253, 224, 71, 0.44)',
      judgeLine: '#38BDF8',
      laneHighlight: 'rgba(56, 189, 248, 0.26)',
    },
    osu: {
      comboColors: ['#A855F7', '#38BDF8', '#22D3EE', '#F472B6'],
      ringBorder: '#F8FAFC',
      sliderTrack: 'rgba(24, 16, 46, 0.92)',
    },
  },
  {
    id: 'ocean-starlight',
    name: '深海星辰 Aquarium',
    description: '夢幻深海氣泡漂浮、柔光水滴音符與極光琉璃介面',
    price: 240,
    themeStyle: 'ocean',
    bgMode: 'follow_song',
    ui: {
      bgBase: '#03111B',
      bgGradient:
        'radial-gradient(circle at 20% 24%, rgba(45, 212, 191, 0.28) 0%, rgba(3, 17, 27, 0) 54%), radial-gradient(circle at 82% 82%, rgba(59, 130, 246, 0.24) 0%, rgba(3, 17, 27, 0) 56%), linear-gradient(180deg, #051D2E 0%, #020C14 100%)',
      headerBg: 'rgba(4, 21, 33, 0.90)',
      surfaceBg: 'rgba(45, 212, 191, 0.065)',
      surfaceElevated: 'rgba(7, 33, 49, 0.94)',
      borderColor: 'rgba(94, 234, 212, 0.26)',
      accentPrimary: '#2DD4BF',
      accentSecondary: '#60A5FA',
      accentOnPrimary: '#042F2E',
      textMuted: '#7DD3FC',
      radiusCard: '22px',
      radiusButton: '18px',
      cdBorderColor: 'rgba(94, 234, 212, 0.78)',
      cdGlowColor: 'rgba(45, 212, 191, 0.30)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#2DD4BF',
      tapBorder: '#CCFBF1',
      tapGlow: 'rgba(45, 212, 191, 0.58)',
      critFill: '#FDE68A',
      critBorder: '#FFFBEB',
      flickFill: '#60A5FA',
      flickBorder: '#EFF6FF',
      slideFill: '#34D399',
      slideBorder: '#ECFDF5',
      connectorNormal: 'rgba(45, 212, 191, 0.38)',
      connectorCrit: 'rgba(253, 230, 138, 0.44)',
      judgeLine: '#5EEAD4',
      laneHighlight: 'rgba(45, 212, 191, 0.24)',
    },
    osu: {
      comboColors: ['#2DD4BF', '#60A5FA', '#A7F3D0', '#FDE68A'],
      ringBorder: '#ECFEFF',
      sliderTrack: 'rgba(8, 30, 44, 0.92)',
    },
  },
  {
    id: 'christmas-eve',
    name: '聖誕奇蹟冬夜 Christmas',
    description: '紅白柺杖糖邊軌、主介面飄雪冬夜、禮物緞帶音符與聖誕金星',
    price: 300,
    themeStyle: 'christmas',
    bgMode: 'follow_song',
    ui: {
      bgBase: '#0A1712',
      bgGradient:
        'radial-gradient(circle at 16% 20%, rgba(22, 163, 74, 0.30) 0%, rgba(10, 23, 18, 0) 54%), radial-gradient(circle at 86% 80%, rgba(220, 38, 38, 0.28) 0%, rgba(10, 23, 18, 0) 56%), linear-gradient(165deg, #0C2119 0%, #1B090D 100%)',
      headerBg: 'rgba(11, 26, 20, 0.90)',
      surfaceBg: 'rgba(22, 163, 74, 0.08)',
      surfaceElevated: 'rgba(19, 36, 29, 0.94)',
      borderColor: 'rgba(251, 191, 36, 0.28)',
      accentPrimary: '#FBBF24',
      accentSecondary: '#EF4444',
      accentOnPrimary: '#1C1917',
      textMuted: '#BBF7D0',
      radiusCard: '18px',
      radiusButton: '14px',
      cdBorderColor: 'rgba(251, 191, 36, 0.82)',
      cdGlowColor: 'rgba(239, 68, 68, 0.28)',
      fontDisplayStyle: 'soft',
    },
    sekai: {
      tapFill: '#EF4444',
      tapBorder: '#FEF2F2',
      tapGlow: 'rgba(239, 68, 68, 0.58)',
      critFill: '#FBBF24',
      critBorder: '#FFFBEB',
      flickFill: '#38BDF8',
      flickBorder: '#F0F9FF',
      slideFill: '#16A34A',
      slideBorder: '#DCFCE7',
      connectorNormal: 'rgba(22, 163, 74, 0.46)',
      connectorCrit: 'rgba(251, 191, 36, 0.5)',
      judgeLine: '#FDE047',
      laneHighlight: 'rgba(239, 68, 68, 0.24)',
    },
    osu: {
      comboColors: ['#EF4444', '#16A34A', '#FBBF24', '#E0F2FE'],
      ringBorder: '#FEF9C3',
      sliderTrack: 'rgba(18, 28, 24, 0.92)',
    },
  },
  {
    id: 'retro-arcade',
    name: '復古像素街機 8-Bit',
    description: '階梯像素邊角音符、8-Bit 霓虹街機主介面與復古色塊',
    price: 350,
    themeStyle: 'pixel',
    bgMode: 'follow_song',
    ui: {
      bgBase: '#0B061D',
      bgGradient:
        'radial-gradient(circle at 18% 20%, rgba(34, 211, 238, 0.26) 0%, rgba(11, 6, 29, 0) 52%), radial-gradient(circle at 82% 82%, rgba(250, 204, 21, 0.18) 0%, rgba(11, 6, 29, 0) 54%), linear-gradient(180deg, #130B32 0%, #070516 100%)',
      headerBg: 'rgba(13, 9, 36, 0.92)',
      surfaceBg: 'rgba(34, 211, 238, 0.065)',
      surfaceElevated: 'rgba(20, 14, 50, 0.95)',
      borderColor: 'rgba(250, 204, 21, 0.34)',
      accentPrimary: '#FACC15',
      accentSecondary: '#22D3EE',
      accentOnPrimary: '#0F172A',
      textMuted: '#67E8F9',
      radiusCard: '6px',
      radiusButton: '6px',
      cdBorderColor: 'rgba(250, 204, 21, 0.85)',
      cdGlowColor: 'rgba(34, 211, 238, 0.3)',
      fontDisplayStyle: 'pixel',
    },
    sekai: {
      tapFill: '#22D3EE',
      tapBorder: '#FFFFFF',
      tapGlow: 'rgba(34, 211, 238, 0.55)',
      critFill: '#FACC15',
      critBorder: '#FFFFFF',
      flickFill: '#F43F5E',
      flickBorder: '#FFFFFF',
      slideFill: '#4ADE80',
      slideBorder: '#FFFFFF',
      connectorNormal: 'rgba(74, 222, 128, 0.42)',
      connectorCrit: 'rgba(250, 204, 21, 0.45)',
      judgeLine: '#FACC15',
      laneHighlight: 'rgba(34, 211, 238, 0.25)',
    },
    osu: {
      comboColors: ['#22D3EE', '#F43F5E', '#FACC15', '#4ADE80'],
      ringBorder: '#FFFFFF',
      sliderTrack: 'rgba(12, 10, 28, 0.94)',
    },
  },
];

export interface HitEffectConfig {
  id: HitEffectId;
  name: string;
  description: string;
}

export const HIT_EFFECTS: HitEffectConfig[] = [
  { id: 'sekai-burst', name: '星芒爆裂', description: '世界企劃招牌光環 + 四角星芒擴散' },
  { id: 'ripple-wave', name: '聲波擴散', description: '雙層同心震波與乾淨光暈' },
  { id: 'spark-shower', name: '流星火花', description: '向上飛濺的細碎光粒火花' },
  { id: 'minimal-flash', name: '純淨微光', description: '低遮擋極速閃光，適合高速 Master 譜' },
];

export interface SoundPackConfig {
  id: SoundPackId;
  name: string;
  description: string;
}

export const SOUND_PACKS: SoundPackConfig[] = [
  { id: 'sekai', name: 'SEKAI 清脆打擊', description: '清亮節奏點擊與金鍵星輝音效' },
  { id: 'osu', name: 'osu! 鼓點打擊', description: '經典低頻鼓點與拍手脆響' },
  { id: 'synth', name: '電子合成 Synth', description: '未來感電子脈衝音色' },
];

let dynamicSkinRegistry: CustomSkinDoc[] = [];

export function setDynamicSkins(skins: CustomSkinDoc[]) {
  dynamicSkinRegistry = skins;
}

export function getSkinConfig(id: NoteSkinId, extraSkins?: CustomSkinDoc[]): NoteSkinConfig {
  const builtin = NOTE_SKINS.find((s) => s.id === id);
  if (builtin) return builtin;
  const pool = extraSkins ? [...extraSkins, ...dynamicSkinRegistry] : dynamicSkinRegistry;
  const custom = pool.find((s) => s.id === id);
  if (custom) return custom;
  return NOTE_SKINS[0];
}

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return [45, 212, 191];
}

function getRelativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function getSkinUiTheme(skin: NoteSkinConfig | CustomSkinDoc): SkinUiTheme {
  const baseDefault = NOTE_SKINS[0].ui!;
  if ('ui' in skin && skin.ui) return skin.ui;

  const customUi = (skin as CustomSkinDoc).uiTheme;
  const [tr, tg, tb] = parseHexToRgb(skin.sekai.tapFill);
  const [fr, fg, fb] = parseHexToRgb(skin.sekai.flickFill);
  const lum = getRelativeLuminance([tr, tg, tb]);
  const accentOnPrimary = lum > 0.38 ? '#09090B' : '#FFFFFF';
  const baseR = Math.min(26, Math.max(5, Math.round(tr * 0.08)));
  const baseG = Math.min(26, Math.max(6, Math.round(tg * 0.08)));
  const baseB = Math.min(30, Math.max(10, Math.round(tb * 0.08)));
  const deepHex = `#${baseR.toString(16).padStart(2, '0')}${baseG.toString(16).padStart(2, '0')}${baseB.toString(16).padStart(2, '0')}`;

  const derived: SkinUiTheme = {
    bgBase: deepHex,
    bgGradient: `radial-gradient(circle at 15% 20%, rgba(${tr}, ${tg}, ${tb}, 0.28) 0%, rgba(${baseR}, ${baseG}, ${baseB}, 0) 54%), radial-gradient(circle at 85% 80%, rgba(${fr}, ${fg}, ${fb}, 0.22) 0%, rgba(${baseR}, ${baseG}, ${baseB}, 0) 56%), ${deepHex}`,
    headerBg: `rgba(${baseR}, ${baseG}, ${baseB}, 0.90)`,
    surfaceBg: `rgba(${tr}, ${tg}, ${tb}, 0.065)`,
    surfaceElevated: `rgba(${Math.round(tr * 0.11)}, ${Math.round(tg * 0.11)}, ${Math.round(tb * 0.11)}, 0.94)`,
    borderColor: `rgba(${tr}, ${tg}, ${tb}, 0.28)`,
    accentPrimary: skin.sekai.tapFill,
    accentSecondary: skin.sekai.flickFill,
    accentOnPrimary,
    textMuted: baseDefault.textMuted,
    radiusCard: baseDefault.radiusCard,
    radiusButton: baseDefault.radiusButton,
    cdBorderColor: `rgba(${tr}, ${tg}, ${tb}, 0.80)`,
    cdGlowColor: `rgba(${tr}, ${tg}, ${tb}, 0.30)`,
    fontDisplayStyle: 'default',
  };

  return customUi ? { ...derived, ...customUi } : derived;
}
