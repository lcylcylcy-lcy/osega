export type LibraryEngine = 'osu' | 'sekai';

export type PlayEngine = LibraryEngine | 'taiko';

export type SonolusServerKey = 'sekai' | 'untitled';

export type NoteSkinId = string;
export type HitEffectId = 'sekai-burst' | 'ripple-wave' | 'spark-shower' | 'minimal-flash';
export type SoundPackId = 'sekai' | 'osu' | 'synth';
export type SkinTargetGame = 'all' | 'sekai' | 'osu' | 'taiko';

export type TaikoMotifKind =
  | 'matsuri'
  | 'sakura'
  | 'snow'
  | 'cyber'
  | 'ocean'
  | 'pixel'
  | 'bamboo'
  | 'gothic'
  | 'classic';

export type SkinThemeStyle =
  | 'classic'
  | 'matsuri'
  | 'minimal'
  | 'sakura'
  | 'christmas'
  | 'cyber'
  | 'ocean'
  | 'pixel'
  | 'matcha'
  | 'galaxy'
  | 'sunset'
  | 'gothic'
  | 'crimson'
  | 'citrus'
  | 'custom';
export type SkinBgMode = 'follow_song' | 'custom';

export type ClearRankTier = 'none' | 'clear' | 'fc' | 'ap';

export interface DifficultyDiamond {
  label: string;
  tier: ClearRankTier;
}

export interface SkinUiTheme {
  bgBase: string;
  bgGradient: string;
  headerBg: string;
  surfaceBg: string;
  surfaceElevated: string;
  borderColor: string;
  accentPrimary: string;
  accentSecondary: string;
  accentOnPrimary: string;
  textMuted: string;
  radiusCard: string;
  radiusButton: string;
  cdBorderColor: string;
  cdGlowColor: string;
  fontDisplayStyle?: 'default' | 'sharp' | 'pixel' | 'soft';
}

export interface TaikoSkinColors {
  motifKind: TaikoMotifKind;
  headerTop: string;
  headerBottom: string;
  motifColor: string;
  motifAccent: string;
  stageTop: string;
  stageMid: string;
  stageBottom: string;
  rayColor: string;
  lanternColors: string[];
  ribbonColors: string[];
  scorePanelTop: string;
  scorePanelBottom: string;
  laneBg: string;
  tickerBgTop: string;
  tickerBgBottom: string;
  plaqueTitle: string;
  plaqueBg: string;
  plaqueBorder: string;
  donColor: string;
  donHighlight: string;
  katColor: string;
  katHighlight: string;
  donFlashRgb: string;
  katFlashRgb: string;
  drumShellLight: string;
  drumShellMid: string;
  drumShellDark: string;
  drumRimLight: string;
  drumRimMid: string;
  drumRimDark: string;
  drumHeadCenter: string;
  drumHeadMid: string;
  drumHeadEdge: string;
  studLight: string;
  studDark: string;
}

export interface SkinAssets {
  tap?: string;
  critical?: string;
  flick?: string;
  slide?: string;
  background?: string;
  osuCircle?: string;
  osuCursor?: string;
  don?: string;
  kat?: string;
  taikoBg?: string;
}

export interface CustomSkinDoc {
  id: string;
  name: string;
  description: string;
  price: number;
  targetGame?: SkinTargetGame;
  authorId?: string;
  authorName?: string;
  themeStyle: SkinThemeStyle;
  bgMode: SkinBgMode;
  assets: SkinAssets;
  uiTheme?: Partial<SkinUiTheme>;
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
  taiko?: Partial<TaikoSkinColors>;
  purchasesCount?: number;
  isPublic?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OsuDifficultySummary {
  id: number;
  version: string;
  stars: number;
  ar: number;
  od: number;
  cs: number;
  hp: number;
  bpm: number;
  length: number;
  modeInt: number;
}

export interface OsuBeatmapSet {
  id: number;
  title: string;
  titleAscii: string;
  artist: string;
  creator: string;
  bpm: number;
  status: string;
  favouriteCount: number;
  playCount: number;
  coverUrl: string;
  previewUrl: string;
  beatmaps: OsuDifficultySummary[];
}

export interface OsuSongGroup {
  groupKey: string;
  title: string;
  variants: OsuBeatmapSet[];
}

export interface OsuUnpackedDiff {
  filename: string;
  version: string;
  audioFilename: string;
  backgroundFilename: string;
  mode: number;
  cs: number;
  ar: number;
  od: number;
  hp: number;
  title: string;
  artist: string;
  creator: string;
}

export interface SonolusVocalOption {
  id: string;
  caption: string;
  vocalType: string;
  singers: string;
  bgmUrl: string;
}

export interface SonolusLevelItem {
  name: string;
  server: SonolusServerKey | string;
  musicId?: number;
  title: string;
  artists: string;
  author: string;
  rating: number;
  difficultyTag: string;
  coverUrl: string;
  bgmUrl: string;
  dataUrl: string;
  engineName: string;
  bgmOffsetSec?: number;
  vocals?: SonolusVocalOption[];
}

export interface SonolusSongVariant {
  variantKey: string;
  singerLabel: string;
  artist: string;
  coverUrl: string;
  bgmUrl: string;
  levels: SonolusLevelItem[];
  vocals?: SonolusVocalOption[];
}

export interface SonolusSongGroup {
  groupKey: string;
  server: SonolusServerKey | string;
  musicId?: number;
  title: string;
  artists: string;
  author: string;
  coverUrl: string;
  bgmUrl: string;
  levels: SonolusLevelItem[];
  vocals?: SonolusVocalOption[];
  variants?: SonolusSongVariant[];
}

export interface Point2D {
  x: number;
  y: number;
}

export interface OsuTimingPoint {
  time: number;
  beatLength: number;
  meter: number;
  uninherited: boolean;
  svMultiplier: number;
}

export interface OsuHitObjectBase {
  id: number;
  x: number;
  y: number;
  time: number;
  endTime: number;
  type: 'circle' | 'slider' | 'spinner';
  newCombo: boolean;
  comboColorIndex: number;
  comboNumber: number;
  hitSound: number;
}

export interface OsuCircleObject extends OsuHitObjectBase {
  type: 'circle';
}

export interface OsuSliderObject extends OsuHitObjectBase {
  type: 'slider';
  slides: number;
  pixelLength: number;
  curvePoints: Point2D[];
  ticks: { time: number; x: number; y: number }[];
  durationPerSlide: number;
}

export interface OsuSpinnerObject extends OsuHitObjectBase {
  type: 'spinner';
}

export type OsuHitObject = OsuCircleObject | OsuSliderObject | OsuSpinnerObject;

export interface ParsedOsuBeatmap {
  title: string;
  artist: string;
  creator: string;
  version: string;
  audioFilename: string;
  backgroundFilename: string;
  mode: number;
  hp: number;
  cs: number;
  ar: number;
  od: number;
  sliderMultiplier: number;
  sliderTickRate: number;
  comboColors: string[];
  timingPoints: OsuTimingPoint[];
  hitObjects: OsuHitObject[];
  durationMs: number;
}

export interface TaikoTimingPoint {
  time: number;
  beatLength: number;
  meter: number;
  uninherited: boolean;
  svMultiplier: number;
}

export type TaikoNoteKind = 'don' | 'kat' | 'big_don' | 'big_kat' | 'drumroll' | 'big_drumroll' | 'balloon';

export interface TaikoNote {
  id: number;
  timeMs: number;
  endTimeMs: number;
  kind: TaikoNoteKind;
  svMultiplier: number;
  hitsRequired?: number;
}

export interface ParsedTaikoBeatmap {
  title: string;
  artist: string;
  creator: string;
  version: string;
  audioFilename: string;
  backgroundFilename: string;
  sourceMode: number;
  hp: number;
  od: number;
  bpm: number;
  timingPoints: TaikoTimingPoint[];
  notes: TaikoNote[];
  durationMs: number;
}

export type SekaiNoteKind =
  | 'tap'
  | 'critical_tap'
  | 'flick'
  | 'critical_flick'
  | 'trace'
  | 'critical_trace'
  | 'slide_start'
  | 'critical_slide_start'
  | 'slide_tick'
  | 'critical_slide_tick'
  | 'slide_end'
  | 'critical_slide_end'
  | 'slide_end_flick'
  | 'critical_slide_end_flick'
  | 'damage';

export interface SekaiNote {
  id: string;
  timeMs: number;
  beat: number;
  lane: number; // -6 to +6 center
  size: number; // half-width in lane units
  kind: SekaiNoteKind;
  critical: boolean;
  flickDirection: number; // -1 left, 0 up, 1 right
  isHead?: boolean;
  isTail?: boolean;
  isHidden?: boolean;
  timescaleGroup?: string;
}

export interface SekaiConnector {
  headId: string;
  tailId: string;
  headTimeMs: number;
  tailTimeMs: number;
  headLane: number;
  headSize: number;
  tailLane: number;
  tailSize: number;
  ease: 'linear' | 'in' | 'out' | 'inOut';
  critical: boolean;
  isGuide?: boolean;
}

export interface SekaiSimLine {
  timeMs: number;
  leftEdge: number;
  rightEdge: number;
}

export interface ParsedSekaiChart {
  bgmOffsetMs: number;
  notes: SekaiNote[];
  connectors: SekaiConnector[];
  simLines: SekaiSimLine[];
  durationMs: number;
  bpm: number;
}

export interface GameMods {
  autoPlay: boolean;
  noFail: boolean;
  speedMultiplier: number;
  sekaiNoteSpeed: number;
  audioOffsetMs: number;
  bgDim: number;
  mirror: boolean;
  skinId: NoteSkinId;
  hitEffectId: HitEffectId;
  soundPack: SoundPackId;
  hapticsEnabled?: boolean;
}

export interface PlayResult {
  id: string;
  engine: PlayEngine;
  title: string;
  artist: string;
  difficulty: string;
  coverUrl: string;
  score: number;
  maxCombo: number;
  accuracy: number;
  grade: 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';
  perfect: number;
  great: number;
  good: number;
  bad: number;
  miss: number;
  cleared: boolean;
  autoPlay: boolean;
  playedAt: number;
  coinsEarned?: number;
  songKey?: string;
  difficultyKey?: string;
}

export interface EditorSongSource {
  title: string;
  artist: string;
  bpm: number;
  coverUrl: string;
  audioSourceType: 'osu_set' | 'sonolus_bgm' | 'url';
  audioSourceUrl: string;
  osuSetId?: string;
  osuAudioFilename?: string;
  isLocalAudio?: boolean;
}

export interface CompactChartNote {
  id: string;
  timeMs: number;
  lane: number; // Sekai: -6..+6; Osu: 0..512
  y?: number; // Osu: 0..384
  size: number;
  kind: SekaiNoteKind;
  flickDirection?: number;
}

export interface CompactChartConnector {
  headId: string;
  tailId: string;
  headTimeMs: number;
  tailTimeMs: number;
  headLane: number;
  tailLane: number;
  headSize: number;
  tailSize: number;
  critical: boolean;
}

export type LocalChartFormat = 'compact' | 'osu_raw' | 'sus_raw' | 'sonolus_raw';

export interface LocalChartRecord {
  id: string;
  songKey: string;
  source: 'imported' | 'custom' | 'generated';
  engine: LibraryEngine;
  title: string;
  artist: string;
  difficultyLabel: string;
  rating: number;
  bpm: number;
  coverUrl: string;
  durationMs: number;
  audioKey?: string;
  audioUrl?: string;
  osuSetId?: string;
  osuAudioFilename?: string;
  format: LocalChartFormat;
  notes?: CompactChartNote[];
  connectors?: CompactChartConnector[];
  rawText?: string;
  bgmOffsetSec?: number;
  createdAt: number;
}

export interface CommunityChartDoc {
  chartId: string;
  authorId: string;
  authorName: string;
  engine: LibraryEngine;
  title: string;
  artist: string;
  difficultyLabel: string;
  rating: number;
  bpm: number;
  coverUrl: string;
  audioSourceType: 'osu_set' | 'sonolus_bgm' | 'url';
  audioSourceUrl: string;
  osuSetId?: string;
  osuAudioFilename?: string;
  notes: CompactChartNote[];
  connectors: CompactChartConnector[];
  durationMs: number;
  playsCount: number;
  likesCount: number;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}
