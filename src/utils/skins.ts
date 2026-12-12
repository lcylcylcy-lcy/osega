import type {
  CustomSkinDoc,
  HitEffectId,
  NoteSkinId,
  SkinAssets,
  SkinBgMode,
  SkinThemeStyle,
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
    description: '高對比純白與琥珀色幾何鍵面，高密度譜面最清晰（初始免費）',
    price: 0,
    themeStyle: 'minimal',
    bgMode: 'follow_song',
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
    description: '飄落櫻花瓣與珍珠櫻粉鍵帽，判定框帶櫻花綴飾（初始免費）',
    price: 0,
    themeStyle: 'sakura',
    bgMode: 'follow_song',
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
    description: '斜切八角稜鏡音符、雷射軌道網格與雙層電光箭頭',
    price: 180,
    themeStyle: 'cyber',
    bgMode: 'follow_song',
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
    description: '夢幻深海氣泡漂浮、柔光圓潤水滴音符與星芒尾跡',
    price: 240,
    themeStyle: 'ocean',
    bgMode: 'follow_song',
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
    description: '紅白柺杖糖邊軌、飄雪冬夜特效、禮物緞帶音符與聖誕金星',
    price: 300,
    themeStyle: 'christmas',
    bgMode: 'follow_song',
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
    description: '階梯像素邊角音符、8-Bit 網格軌道與復古霓虹色塊',
    price: 350,
    themeStyle: 'pixel',
    bgMode: 'follow_song',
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
